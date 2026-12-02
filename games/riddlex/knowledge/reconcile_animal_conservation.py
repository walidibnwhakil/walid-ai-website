#!/usr/bin/env python3
"""Build positive-only, status-specific IUCN facts for eligible Riddlex animals.

Wikidata P141 is open-world and can be stale. Only explicit Vulnerable,
Endangered, and Critically Endangered claims are emitted. Missing statements
and other statuses remain unknown; this is not complete factual validation.
"""
from __future__ import annotations

import collections
import argparse
import datetime
import json
from pathlib import Path

from harvest import qid_of
from reconcile_animal_ecology import animal_ids, tsv

BASE = Path(__file__).resolve().parents[1]
EVIDENCE = BASE / "knowledge/evidence/animal-conservation-2026-12-02"
QUESTION = "animal_iucn_threatened"
STATUS_QUESTION_IDS = {
    "Q278113": "animal_iucn_vulnerable",
    "Q719675": "animal_iucn_endangered",
    "Q219127": "animal_iucn_critically_endangered",
}
STATUS_LABELS = {
    "Q278113": "Vulnerable (VU)",
    "Q719675": "Endangered (EN)",
    "Q219127": "Critically Endangered (CR)",
}
THREATENED = set(STATUS_QUESTION_IDS)


def read_snapshot(path: Path, eligible_ids: set[str]) -> dict[str, set[str]]:
    """Read either the durable direct.json mapping or a {facts: mapping} wrapper."""
    saved = json.loads(path.read_text(encoding="utf-8"))
    claims = saved.get("facts") if isinstance(saved, dict) and isinstance(saved.get("facts"), dict) else saved
    if not isinstance(claims, dict):
        raise ValueError("Snapshot must contain a direct P141 mapping")
    raw: dict[str, set[str]] = {}
    for ident, values in claims.items():
        if ident not in eligible_ids or not isinstance(values, list):
            raise ValueError("Snapshot contains an unexpected Animal or status row")
        if any(not isinstance(value, str) or not value.startswith("Q") or not value[1:].isdigit()
               for value in values):
            raise ValueError("Snapshot contains a malformed status item")
        raw[ident] = set(values)
    return raw


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--snapshot", type=Path,
                        help="reuse a complete direct P141 snapshot (raw mapping or {facts: mapping)")
    args = parser.parse_args()
    ids = animal_ids()
    source_retrieved_utc = None
    raw: dict[str, set[str]] = collections.defaultdict(set)
    if args.snapshot:
        raw.update(read_snapshot(args.snapshot, set(ids)))
        prior_summary = args.snapshot.with_name("summary.json")
        if prior_summary.exists():
            try:
                source_retrieved_utc = json.loads(prior_summary.read_text(encoding="utf-8")).get("retrieved_utc")
            except (OSError, json.JSONDecodeError, AttributeError):
                source_retrieved_utc = None
    else:
        for start in range(0, len(ids), 512):
            batch = ids[start : start + 512]
            entities = " ".join("wd:" + ident for ident in batch)
            query = (
                "SELECT DISTINCT ?item ?status WHERE { VALUES ?item { "
                + entities
                + " } ?item wdt:P141 ?status . } LIMIT "
                + str(len(batch) * 16 + 1)
            )
            for item, status in tsv(query, ["?item", "?status"]):
                ident, value = qid_of(item), qid_of(status)
                if ident not in batch or not value:
                    raise ValueError("Unexpected entity or value in source result")
                raw[ident].add(value)
        source_retrieved_utc = datetime.datetime.now(datetime.timezone.utc).isoformat()

    EVIDENCE.mkdir(parents=True, exist_ok=True)
    direct = {ident: sorted(values, key=lambda x: int(x[1:]))
              for ident, values in sorted(raw.items(), key=lambda x: int(x[0][1:]))}
    qids_by_question: dict[str, set[str]] = {QUESTION: set()}
    for question in STATUS_QUESTION_IDS.values():
        qids_by_question[question] = set()
    ledger = []
    for ident, values in direct.items():
        for status in sorted(set(values) & THREATENED, key=lambda x: int(x[1:])):
            question = STATUS_QUESTION_IDS[status]
            qids_by_question[QUESTION].add(ident)
            qids_by_question[question].add(ident)
            ledger.append({
                "id": ident,
                "question": QUESTION,
                "status_question": question,
                "source": "Wikidata",
                "property": "P141",
                "value": status,
                "interpretation": STATUS_LABELS[status],
                "claim": "positive only",
            })
    facts = {
        question: sorted(identifiers, key=lambda x: int(x[1:]))
        for question, identifiers in qids_by_question.items()
    }
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    summary = {
        "retrieved_utc": source_retrieved_utc or now,
        "derived_utc": now,
        "source": "Wikidata direct P141 (IUCN conservation status) via QLever",
        "source_snapshot_reused": bool(args.snapshot),
        "source_snapshot": args.snapshot.name if args.snapshot else None,
        "property_definition": "conservation status assigned by the International Union for Conservation of Nature",
        "eligible_animal_ids": len(ids),
        "matched_status_ids": len(direct),
        "matched_status_values": sorted({v for row in direct.values() for v in row},
                                         key=lambda x: int(x[1:])),
        "direct_status_claims": sum(len(row) for row in direct.values()),
        "threatened_question": QUESTION,
        "threatened_status_values": sorted(THREATENED, key=lambda x: int(x[1:])),
        "positive_animal_ids": len(facts[QUESTION]),
        "positive_question_rows": {question: len(items) for question, items in facts.items()},
        "status_specific_question_values": {
            STATUS_QUESTION_IDS[status]: status for status in sorted(THREATENED, key=lambda x: int(x[1:]))
        },
        "negative_facts_written": 0,
        "missing_status_means_no": False,
        "complete_factual_validation": False,
    }
    (EVIDENCE / "direct.json").write_text(json.dumps(direct, ensure_ascii=False,
        sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    (EVIDENCE / "facts.json").write_text(json.dumps(facts, ensure_ascii=False,
        sort_keys=True, indent=2) + "\n", encoding="utf-8")
    (EVIDENCE / "ledger.jsonl").write_text("".join(json.dumps(row, ensure_ascii=False,
        sort_keys=True, separators=(",", ":")) + "\n" for row in ledger), encoding="utf-8")
    (EVIDENCE / "summary.json").write_text(json.dumps(summary, ensure_ascii=False,
        indent=2, sort_keys=True) + "\n", encoding="utf-8")
    (BASE / "animal-conservation-facts.js").write_text(
        "// Generated from the existing direct Wikidata P141 snapshot; positive-only, 2026-12-02.\n"
        + "export const SOURCE_ANIMAL_CONSERVATION = Object.freeze("
        + json.dumps(facts, ensure_ascii=False, separators=(",", ":"))
        + ");\n", encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
