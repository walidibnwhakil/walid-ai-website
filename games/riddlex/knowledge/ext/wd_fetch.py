#!/usr/bin/env python3
"""Fetch taxonomy / class evidence from the public QLever Wikidata mirror.

Free, stdlib only, resumable (every batch is cached on disk).

  python wd_fetch.py resolve --out cache/resolved.json
  python wd_fetch.py fetch --scope animal --ids ids-animal.txt --resolved cache/resolved.json --cache cache

`resolve` verifies every hard-coded Wikidata id against its English label, so a
wrong id stops the run instead of silently producing wrong answers.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import rules_def as R

ENDPOINT = os.environ.get("QLEVER_ENDPOINT", "https://qlever.dev/api/wikidata")
UA = "RiddlexKB/1.0 (https://walid-ai.com/games/riddlex/; free open-data build)"
PFX = ("PREFIX wd: <http://www.wikidata.org/entity/>\nPREFIX wdt: <http://www.wikidata.org/prop/direct/>\n"
       "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\nPREFIX skos: <http://www.w3.org/2004/02/skos/core#>\n")


class Sparql:
    def __init__(self, run=None, pause=0.3):
        self._run = run or self._http
        self.pause = pause

    def _http(self, query):
        data = urllib.parse.urlencode({"query": query}).encode()
        req = urllib.request.Request(ENDPOINT, data=data, headers={
            "Accept": "application/sparql-results+json", "User-Agent": UA})
        last = None
        for attempt in range(12):
            try:
                with urllib.request.urlopen(req, timeout=180) as resp:
                    return json.load(resp)["results"]["bindings"]
            except urllib.error.HTTPError as exc:
                last = exc
                if exc.code != 429 and exc.code < 500:   # redirects / bad query / forbidden never fix themselves
                    raise RuntimeError(f"QLever refused the request: HTTP {exc.code} {exc.reason} at {ENDPOINT}") from exc
                time.sleep(min(120, 2 ** attempt * 3))
            except Exception as exc:  # network errors: back off and retry
                last = exc
                time.sleep(min(120, 2 ** attempt * 3))
        raise RuntimeError(f"QLever request failed after retries: {last}")

    def run(self, query):
        rows = self._run(PFX + query)
        if self.pause:
            time.sleep(self.pause)
        return rows


def qid(binding):
    return binding["value"].rsplit("/", 1)[-1]


def values(prefix, items):
    return " ".join(f"{prefix}{i}" for i in items)


def q_str(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def pick_by_descendants(sp, candidates):
    """Wikidata sometimes holds a duplicate item for one clade. The real clade has by far the most
    sub-taxa pointing at it through P171. Returns a qid only when one candidate has >= 3x the next."""
    counts = {c: 0 for c in candidates}
    for row in sp.run("# riddlex:amb\nSELECT ?c (COUNT(?d) AS ?n) WHERE { VALUES ?c { %s } ?d wdt:P171+ ?c . } GROUP BY ?c"
                      % values("wd:", candidates)):
        counts[qid(row["c"])] = int(float(row["n"]["value"]))
    ranked = sorted(counts.items(), key=lambda kv: -kv[1])
    if ranked[0][1] > 0 and ranked[0][1] >= 3 * max(1, ranked[1][1]):
        return ranked[0][0]
    return None


# ------------------------------------------------------------------ resolve

def resolve_label(sp, labels, out):
    """Wikidata id of a sport club / league / position found by English label or alias: the candidate that most
    players, clubs or positions point at (P54 member of team, P118 league, P413 position). Never fatal:
    when nothing convincing is found the key is dropped (its question just gets fewer answers)."""
    rows = sp.run("# riddlex:label\nSELECT ?c (COUNT(?x) AS ?n) WHERE { VALUES ?l { %s } ?c rdfs:label|skos:altLabel ?l . "
                  "?x wdt:P54|wdt:P118|wdt:P413 ?c . } GROUP BY ?c ORDER BY DESC(?n) LIMIT 3"
                  % " ".join(q_str(l) + "@en" for l in labels))
    best = [(qid(r["c"]), int(r["n"]["value"])) for r in rows]
    if not best or best[0][1] < 5:
        out["warnings"].append(f"label {labels}: no club/league/position item found (got {best}); question dropped")
        return None
    if len(best) > 1 and best[1][1] * 3 > best[0][1]:
        out["warnings"].append(f"label {labels}: ambiguous {best}; question dropped")
        return None
    return best[0][0]


def resolve(sp, scopes=("animal", "object", "person"), pins=None):
    pins = pins or {}
    taxa, classes = set(), set()
    for scope in scopes:
        t, c = R.split_tokens(R.all_tokens(scope))
        taxa |= set(t)
        classes |= set(c)
    out = {"taxa": {}, "classes": {}, "ranks": {}, "iucn": {}, "depth": {}, "facets": {}, "warnings": [], "errors": []}

    # 1. scientific names -> qids, restricted to Animalia/Plantae/Fungi
    cands = {}
    alias_of = {}                       # alternative spelling -> the token name used in rules
    for token, alts in R.TAXON_ALIASES.items():
        for alt in alts:
            alias_of[alt] = token
    names = sorted(taxa)
    lookup = sorted(set(names) | {a for t, alts in R.TAXON_ALIASES.items() if t in taxa for a in alts})
    for i in range(0, len(lookup), 80):
        chunk = lookup[i:i + 80]
        for row in sp.run("# riddlex:names\nSELECT ?name ?c WHERE { VALUES ?name { %s } ?c wdt:P225 ?name . }"
                          % " ".join(q_str(n) for n in chunk)):
            token = alias_of.get(row["name"]["value"], row["name"]["value"])
            cands.setdefault(token, set()).add(qid(row["c"]))
    all_c = sorted({c for s in cands.values() for c in s})
    in_realm = set()
    for i in range(0, len(all_c), 200):
        chunk = all_c[i:i + 200]
        for row in sp.run("# riddlex:realm\nSELECT DISTINCT ?c WHERE { VALUES ?c { %s } VALUES ?k { %s } ?c wdt:P171* ?k . }"
                          % (values("wd:", chunk), values("wd:", R.REALM_QIDS))):
            in_realm.add(qid(row["c"]))
    for name in names:
        if name in pins:
            out["taxa"][name] = pins[name]
            continue
        ok = sorted(c for c in cands.get(name, ()) if c in in_realm)
        if len(ok) == 1:
            out["taxa"][name] = ok[0]
        elif not ok:
            out["warnings"].append(f"taxon '{name}' not found (its questions get fewer answers)")
        else:
            best = pick_by_descendants(sp, ok)
            if best:
                out["taxa"][name] = best
                out["warnings"].append(f"taxon '{name}' had duplicates {ok}; chose {best} (far more sub-taxa)")
            else:
                out["errors"].append(f"taxon '{name}' is ambiguous {ok}; add it to pins.json")

    # 2. verify hard-coded ids by English label
    expect = {v[0]: v[1] for k, v in R.CLASS_TOKENS.items() if k in classes}
    expect.update({q: (R.RANK_LABELS[k]) for k, q in R.RANK_QIDS.items()})
    expect.update({q: v[1] for q, v in R.IUCN_QIDS.items()})
    expect.update({q: v for q, v in R.REALM_QIDS.items()})
    if "person" in scopes:
        for facet, (vals, _) in R.PERSON_FACETS.items():
            out["facets"][facet] = {}
            for k, (q, labs) in vals.items():
                if facet in R.SPORT_FACETS:   # never fatal: a wrong or unknown id only drops that question
                    if q.startswith("label:"):
                        q = resolve_label(sp, q[6:].split("|"), out)
                    else:
                        found = {r["l"]["value"].lower() for r in sp.run(
                            "# riddlex:sportlabel\nSELECT ?l WHERE { wd:%s rdfs:label|skos:altLabel ?l . FILTER(LANG(?l) = \"en\") }" % q)}
                        if not found & {a.lower() for a in labs}:
                            out["warnings"].append(f"{q} ({k}): labels {sorted(found)[:6]} do not match {list(labs)}; dropped")
                            q = None
                    if q:
                        out["facets"][facet][k] = q
                    continue
                out["facets"][facet][k] = q
                if q in expect and set(expect[q]) != set(labs):
                    out["errors"].append(f"{q}: used with two different label sets")
                expect[q] = labs
        for facet, by_key in R.FACET_EXCLUDE.items():
            pairs = []
            for key, items in by_key.items():
                for q, labs in items:
                    expect.setdefault(q, labs)
                    pairs.append([out["facets"][facet][key], q])
            out.setdefault("facet_exclude", {})[facet] = pairs
    labels = {}
    ids = sorted(expect)
    for i in range(0, len(ids), 100):
        for row in sp.run("# riddlex:labels\nSELECT ?c ?l WHERE { VALUES ?c { %s } ?c rdfs:label ?l . FILTER(LANG(?l) = \"en\") }"
                          % values("wd:", ids[i:i + 100])):
            labels.setdefault(qid(row["c"]), set()).add(row["l"]["value"].lower())
    for q, accepted in expect.items():
        if not (labels.get(q, set()) & {a.lower() for a in accepted}):
            out["errors"].append(f"{q}: expected label {accepted} but Wikidata says {sorted(labels.get(q, []))}")
    for k, (q, _) in R.CLASS_TOKENS.items():
        if k in classes:
            out["classes"][k] = q
    out["ranks"] = dict(R.RANK_QIDS)
    out["iucn"] = {q: v[0] for q, v in R.IUCN_QIDS.items()}

    # 3. specificity: how many other known tokens are ancestors of each token
    def depth(token_map, path):
        inv = {}
        for name, q in token_map.items():
            inv.setdefault(q, []).append(name)
        qs = sorted(inv)
        count = {n: 0 for n in token_map}
        for i in range(0, len(qs), 60):
            chunk = qs[i:i + 60]
            for row in sp.run("# riddlex:depth\nSELECT DISTINCT ?a ?b WHERE { VALUES ?a { %s } VALUES ?b { %s } ?a %s ?b . FILTER(?a != ?b) }"
                              % (values("wd:", chunk), values("wd:", qs), path)):
                for n in inv.get(qid(row["a"]), []):
                    count[n] += 1
        return count
    out["depth"].update(depth(out["taxa"], "wdt:P171+"))
    out["depth"].update(depth(out["classes"], "wdt:P279+"))
    return out


# -------------------------------------------------------------------- fetch

def batch_queries(scope, ids, resolved):
    ids = list(ids)
    v = values("wd:", ids)
    qs = {}
    if resolved["taxa"]:
        qs["taxa"] = ("# riddlex:taxa\nSELECT ?e ?c WHERE { VALUES ?e { %s } ?e wdt:P171* ?c . VALUES ?c { %s } }"
                      % (v, values("wd:", sorted(set(resolved["taxa"].values())))))
        qs["ranks"] = ("# riddlex:ranks\nSELECT ?e ?r ?n WHERE { VALUES ?e { %s } VALUES ?r { %s } "
                       "?e wdt:P171* ?a . ?a wdt:P105 ?r . ?a wdt:P225 ?n . }" % (v, values("wd:", resolved["ranks"].values())))
    if resolved["classes"]:
        qs["classes"] = ("# riddlex:classes\nSELECT DISTINCT ?e ?c WHERE { VALUES ?e { %s } ?e wdt:P31?/wdt:P279* ?c . VALUES ?c { %s } }"
                         % (v, values("wd:", sorted(set(resolved["classes"].values())))))
    if scope == "person":
        for facet, (_, pattern) in R.PERSON_FACETS.items():
            targets = sorted(set(resolved.get("facets", {}).get(facet, {}).values()))
            if targets:
                minus = ""
                pairs = resolved.get("facet_exclude", {}).get(facet, [])
                if pairs:
                    # Drop a match whose occupation ?o reaches the key only through an
                    # excluded subclass (e.g. "memoirist" -> "scientist"). Needs ?o in the pattern.
                    minus = (" MINUS { %s VALUES (?c ?x) { %s } ?o wdt:P279* ?x . }"
                             % (pattern, " ".join("(wd:%s wd:%s)" % (c, x) for c, x in pairs)))
                qs["f:" + facet] = ("# riddlex:facet:%s\nSELECT DISTINCT ?e ?c WHERE { VALUES ?e { %s } VALUES ?c { %s } %s%s }"
                                    % (facet, v, values("wd:", targets), pattern, minus))
    if scope == "animal":
        qs["iucn"] = ("# riddlex:iucn\nSELECT ?e ?s WHERE { VALUES ?e { %s } ?e wdt:P141 ?s . VALUES ?s { %s } }"
                      % (v, values("wd:", resolved["iucn"])))
    return qs


def assemble(scope, ids, resolved, rows_by_kind):
    inv = {}
    for name, q in resolved["taxa"].items():
        inv.setdefault(q, []).append(name)
    cls = {}
    for name, q in resolved["classes"].items():
        cls.setdefault(q, []).append(name)
    rank_name = {q: k for k, q in resolved["ranks"].items()}
    recs = {i: {"tokens": set(), "ranks": {}, "props": {}} for i in ids}
    for row in rows_by_kind.get("taxa", []):
        for n in inv.get(qid(row["c"]), []):
            recs[qid(row["e"])]["tokens"].add(n)
    for row in rows_by_kind.get("classes", []):
        for n in cls.get(qid(row["c"]), []):
            recs[qid(row["e"])]["tokens"].add(n)
    for row in rows_by_kind.get("ranks", []):
        rk = rank_name.get(qid(row["r"]))
        if rk:
            recs[qid(row["e"])]["ranks"].setdefault(rk, set()).add(row["n"]["value"])
    for kind, rows in rows_by_kind.items():
        if not kind.startswith("f:"):
            continue
        source = kind[2:]
        facet = R.FACET_INTO.get(source, source)
        keys = {}
        for k, q in resolved.get("facets", {}).get(source, {}).items():
            keys.setdefault(q, []).append(k)
        for row in rows:
            for k in keys.get(qid(row["c"]), []):
                recs[qid(row["e"])]["props"].setdefault(facet, set()).add(k)
    for row in rows_by_kind.get("iucn", []):
        code = resolved["iucn"].get(qid(row["s"]))
        if code:
            recs[qid(row["e"])]["props"].setdefault("iucn", set()).add(code)
    return recs


def _jsonable(rec):
    return {"tokens": sorted(rec["tokens"]), "ranks": {k: sorted(v) for k, v in rec["ranks"].items()},
            "props": {k: sorted(v) for k, v in rec["props"].items()}}


def _from_json(d):
    return {"tokens": set(d["tokens"]), "ranks": {k: set(v) for k, v in d["ranks"].items()},
            "props": {k: set(v) for k, v in d["props"].items()}}


def fetch_records(sp, scope, ids, resolved, cache_dir, batch=250, log=print):
    """Returns {entity_id: record}. Each batch is cached; re-runs skip finished work."""
    cache = Path(cache_dir) / scope
    cache.mkdir(parents=True, exist_ok=True)
    stamp = hashlib.sha1(json.dumps([resolved["taxa"], resolved["classes"], resolved.get("facets", {}),
                                     resolved.get("facet_exclude", {})],
                                    sort_keys=True).encode()).hexdigest()[:8]
    ids = [i for i in ids if i.startswith("Q") and i[1:].isdigit()]
    result = {}
    for n, start in enumerate(range(0, len(ids), batch)):
        chunk = ids[start:start + batch]
        key = hashlib.sha1((stamp + ",".join(chunk)).encode()).hexdigest()[:16]
        file = cache / f"{key}.json"
        if file.exists():
            data = json.loads(file.read_text(encoding="utf-8"))
            result.update({k: _from_json(v) for k, v in data.items()})
            continue
        rows = {kind: sp.run(query) for kind, query in batch_queries(scope, chunk, resolved).items()}
        recs = assemble(scope, chunk, resolved, rows)
        file.write_text(json.dumps({k: _jsonable(v) for k, v in recs.items()}, ensure_ascii=False), encoding="utf-8")
        result.update(recs)
        log(f"[{scope}] batch {n + 1}/{(len(ids) + batch - 1) // batch} done")
    return result


def main(argv=None):
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("resolve")
    r.add_argument("--out", required=True)
    r.add_argument("--pins")
    r.add_argument("--scopes", default="animal,object,person", help="only resolve what these scopes need (fewer queries)")
    f = sub.add_parser("fetch")
    f.add_argument("--scope", required=True, choices=list(R.SCOPES))
    f.add_argument("--ids", required=True)
    f.add_argument("--resolved", required=True)
    f.add_argument("--cache", default="cache")
    args = ap.parse_args(argv)
    sp = Sparql()
    if args.cmd == "resolve":
        pins = json.loads(Path(args.pins).read_text()) if args.pins and Path(args.pins).exists() else {}
        res = resolve(sp, scopes=tuple(x for x in args.scopes.split(",") if x), pins=pins)
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
        for w in res["warnings"]:
            print("warning:", w, file=sys.stderr)
        for e in res["errors"]:
            print("ERROR:", e, file=sys.stderr)
        return 1 if res["errors"] else 0
    resolved = json.loads(Path(args.resolved).read_text(encoding="utf-8"))
    ids = [x.strip() for x in Path(args.ids).read_text().splitlines() if x.strip()]
    fetch_records(sp, args.scope, ids, resolved, args.cache)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
