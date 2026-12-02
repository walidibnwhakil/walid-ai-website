#!/usr/bin/env python3
"""Build positive-only IUCN threatened-status facts for eligible Riddlex animals.

Wikidata P141 (IUCN conservation status) is open-world and can be stale. Only
explicit Vulnerable, Endangered, and Critically Endangered claims are emitted.
Other statuses and missing statements remain unknown for this question.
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
THREATENED = {"Q278113", "Q719675", "Q219127"}  # VU, EN, CR


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--snapshot", type=Path,
                        help="reuse a complete direct P141 snapshot instead of querying")
    args = parser.parse_args()
    ids = animal_ids()
    raw: dict[str, set[str]] = collections.defaultdict(set)
    if args.snapshot:
        saved = json.loads(args.snapshot.read_text(encoding="utf-8"))
        claims = saved.get("facts") if isinstance(saved, dict) else None
        if not isinstance(claims, dict):
            raise ValueError("Snapshot must contain a direct facts mapping")
        for ident, values in claims.items():
            if ident not in ids or not isinstance(values, list):
                raise ValueError("Snapshot contains an unexpected Animal or status row")
            for value in values:
                if not isinstance(value, str) or not value.startswith("Q"):
                    raise ValueError("Snapshot contains a malformed status item")
                raw[ident].add(value)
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

    EVIDENCE.mkdir(parents=True, exist_ok=True)
    direct = {ident: sorted(values, key=lambda x: int(x[1:]))
              for ident, values in sorted(raw.items(), key=lambda x: int(x[0][1:]))}
    facts = sorted((ident for ident, values in direct.items()
                    if set(values) & THREATENED), key=lambda x: int(x[1:]))
    ledger = []
    for ident in facts:
        for status in direct[ident]:
            if status in THREATENED:
                ledger.append({
                    "id": ident,
                    "question": QUESTION,
                    "source": "Wikidata",
                    "property": "P141",
                    "value": status,
                    "interpretation": {
                        "Q278113": "Vulnerable (VU)",
                        "Q719675": "Endangered (EN)",
                        "Q219127": "Critically Endangered (CR)",
                    }[status],
                    "claim": "positive only",
                })
    snapshot = {
        "retrieved_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "source": "Wikidata direct P141 (IUCN conservation status) via QLever",
        "property_definition": "conservation status assigned by the International Union for Conservation of Nature",
        "eligible_animal_ids": len(ids),
        "matched_status_ids": len(direct),
        "matched_status_values": sorted({v for row in direct.values() for v in row},
                                         key=lambda x: int(x[1:])),
        "direct_status_claims": sum(len(row) for row in direct.values()),
        "threatened_question": QUESTION,
        "threatened_status_values": sorted(THREATENED, key=lambda x: int(x[1:])),
        "positive_animal_ids": len(facts),
        "negative_facts_written": 0,
        "missing_status_means_no": False,
        "complete_factual_validation": False,
    }
    (EVIDENCE / "direct.json").write_text(json.dumps(direct, ensure_ascii=False,
        sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    (EVIDENCE / "facts.json").write_text(json.dumps({QUESTION: facts}, ensure_ascii=False,
        sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    (EVIDENCE / "ledger.jsonl").write_text("".join(json.dumps(row, ensure_ascii=False,
        sort_keys=True, separators=(",", ":")) + "\n" for row in ledger), encoding="utf-8")
    (EVIDENCE / "summary.json").write_text(json.dumps(snapshot, ensure_ascii=False,
        indent=2, sort_keys=True) + "\n", encoding="utf-8")
    (BASE / "animal-conservation-facts.js").write_text(
        "// Generated from direct Wikidata P141 status claims; positive-only, 2026-12-02.\n"
        + "export const SOURCE_ANIMAL_CONSERVATION = Object.freeze("
        + json.dumps({QUESTION: facts}, ensure_ascii=False, separators=(",", ":"))
        + ");\n", encoding="utf-8")
    print(json.dumps(snapshot, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
