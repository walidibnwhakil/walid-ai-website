#!/usr/bin/env python3
"""Data-level gameplay simulation (no browser needed).

Plays Akinator-style games against the packed + extension facts using the same
principles as the live engine: Bayesian weights, Unknown never treated as No,
information gain discounted by how many entities can actually answer.
The simulated player answers truthfully; where the data says Unknown the
player says "don't know".

  python knowledge/ext/sim_ext.py --kb kb --scope animal --games 300 --seed 7 --out reports/sim-animal.json
  python knowledge/ext/sim_ext.py --kb kb --scope animal --compare-packed-only   # shows what the extension adds
"""
from __future__ import annotations

import argparse
import json
import math
import random
import sys
from pathlib import Path

import numpy as np

import ext_lib as L

GROUPS = {"animal": {"animal", "look", "size"}, "object": {"object", "look", "size"}}
LIKE = np.array([[1.0, 0.04, 0.5],    # player said yes: entity yes / no / unknown
                 [0.04, 1.0, 0.5]])   # player said no
KIND_IDS = {"real", "fictional", "animal", "object", "named"}


def load_matrix(kb: Path, scope: str, use_ext=True):
    manifest = json.loads((kb / "manifest.json").read_text(encoding="utf-8"))
    questions = manifest["questions"]
    legacy_cols = [i for i, q in enumerate(questions) if q["group"] in GROUPS[scope] and q["id"] not in KIND_IDS]
    legacy_ids = [questions[i]["id"] for i in legacy_cols]
    qindex = {q["id"]: i for i, q in enumerate(questions)}
    ids, names, pops, rows = [], [], [], []
    for path in sorted(kb.rglob("*.bin")):
        if "ext" in path.parts:
            continue
        for rec in L.iter_main_shard(path):
            def bit(n):
                return L.get_bit(rec["attrs"], qindex[n]) if n in qindex else 0
            if bit("real") == 2 or bit("fictional") == 2 or bit(scope) != 2:
                continue
            ids.append(rec["id"]); names.append(rec["en"]); pops.append(max(1, rec["pop"]))
            rows.append([L.get_bit(rec["attrs"], c) for c in legacy_cols])
    M = np.array(rows, dtype=np.int8).reshape(len(ids), len(legacy_cols))
    cols = list(legacy_ids)
    if use_ext and (kb / "ext" / "index.json").exists():
        index = json.loads((kb / "ext" / "index.json").read_text(encoding="utf-8"))
        info = index["scopes"].get(scope)
        if info:
            _, _, data = L.read_ext(kb / "ext" / info["shard"])
            row_of = {e: i for i, e in enumerate(ids)}
            extra = np.zeros((len(ids), len(info["questions"])), dtype=np.int8)
            for eid, attrs in data.items():
                r = row_of.get(eid)
                if r is None:
                    continue
                for s in range(len(info["questions"])):
                    extra[r, s] = L.get_bit(attrs, s)
            for s, qid in enumerate(info["questions"]):
                if qid in cols:                         # override of a legacy question
                    c = cols.index(qid)
                    M[:, c] = np.where(extra[:, s] > 0, extra[:, s], M[:, c])
                else:
                    cols.append(qid)
                    M = np.concatenate([M, extra[:, s:s + 1]], axis=1)
    return ids, names, np.array(pops, dtype=np.float64), M, cols


def pick(M, w, asked, parents, yes_set):
    Y = (M == 2).astype(np.float64).T @ w
    N = (M == 1).astype(np.float64).T @ w
    tot = w.sum()
    known = Y + N
    with np.errstate(divide="ignore", invalid="ignore"):
        p = np.where(known > 0, Y / known, 0.5)
        H = -(p * np.log2(np.clip(p, 1e-9, 1)) + (1 - p) * np.log2(np.clip(1 - p, 1e-9, 1)))
    score = H * (known / tot)
    score[score < 1e-4] = -1
    for c in asked:
        score[c] = -1
    for c, parent in parents.items():
        if parent is not None and parent not in yes_set:   # strict parent must be answered Yes first
            score[c] = -1
    c = int(np.argmax(score))
    return c if score[c] > 0 else None


def play(M, pops, target, cols, parents, max_q, min_q=10, conf=0.6, packed_cols=0):
    n = len(pops)
    w = np.log1p(pops).copy()
    asked, yes_set = set(), set()
    for step in range(1, max_q + 1):
        c = pick(M, w, asked, parents, yes_set)
        if c is None:
            break
        asked.add(c)
        truth = M[target, c]
        if truth == 0:
            continue                                         # "don't know": no information, no penalty
        ans = 0 if truth == 2 else 1
        if truth == 2:
            yes_set.add(cols[c])
        w = w * LIKE[ans][np.where(M[:, c] == 2, 0, np.where(M[:, c] == 1, 1, 2))]
        w[w < 1e-12] = 1e-12
        if step >= min_q and w[target] / w.sum() > conf and int(np.argmax(w)) == target:
            return step, True
    top = int(np.argmax(w))
    return len(asked), top == target


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--kb", default="kb")
    ap.add_argument("--scope", choices=["animal", "object"], required=True)
    ap.add_argument("--games", type=int, default=200)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--max-questions", type=int, default=60)
    ap.add_argument("--compare-packed-only", action="store_true")
    ap.add_argument("--min-solved", type=float, default=0.0, help="fail if solved%% (<= max-questions) is below this")
    ap.add_argument("--out")
    args = ap.parse_args(argv)
    kb = Path(args.kb)
    report = {}
    for label, use_ext in ([("packed_only", False)] if args.compare_packed_only else []) + [("with_ext", True)]:
        ids, names, pops, M, cols = load_matrix(kb, args.scope, use_ext)
        parent_of = {}
        if use_ext and (kb / "ext" / "questions-x.json").exists():
            for q in json.load(open(kb / "ext" / "questions-x.json", encoding="utf-8"))["questions"]:
                if q.get("parent") and q["id"] in cols:
                    parent_of[cols.index(q["id"])] = q["parent"]
        parents = {c: p for c, p in parent_of.items()}
        rng = random.Random(args.seed)
        # sample targets weighted towards popular entities, as real players do
        order = np.argsort(-pops)
        pool = order[: max(50, len(order) // 2)]
        targets = [int(pool[rng.randrange(len(pool))]) for _ in range(args.games)]
        solved, qs, fails = 0, [], []
        for t in targets:
            steps, ok = play(M, pops, t, cols, parents, args.max_questions)
            qs.append(steps)
            if ok:
                solved += 1
            elif len(fails) < 15:
                fails.append({"id": ids[t], "name": names[t], "asked": steps})
        sig = {}
        for i in range(len(ids)):
            sig.setdefault(M[i].tobytes(), []).append(i)
        twins = sum(len(g) for g in sig.values() if len(g) > 1 and any(M[g[0]]))
        report[label] = {"entities": len(ids), "questions": len(cols), "games": args.games,
                         "solved_pct": round(100 * solved / args.games, 1),
                         "avg_questions": round(sum(qs) / len(qs), 1),
                         "entities_with_identical_answers_to_another": twins,
                         "sample_failures": fails}
        print(label, json.dumps({k: v for k, v in report[label].items() if k != "sample_failures"}))
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    final = report["with_ext"]["solved_pct"]
    if final < args.min_solved:
        print(f"FAIL: solved {final}% < required {args.min_solved}%", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
