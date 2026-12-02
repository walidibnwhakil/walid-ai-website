#!/usr/bin/env python3
"""Generate positive-only habitat and main-food facts for packed Riddlex animals.

Wikidata's P2974 (habitat) and P1034 (main food source) are sparse and
open-world. Only affirmative facts with a matching taxonomy relation are
emitted; a missing statement is always unknown. This is predicate reconciliation,
not complete factual certification.
"""
from __future__ import annotations

import argparse
import collections
import datetime
import hashlib
import json
import pathlib
import re
import sys
import time

from harvest import qlever, qid_of, unquote
from repair_historical_source_subset import BASE, unpack

# Question key -> Wikidata habitat class(es). Aquatic includes a body of water
# or wetland. These are positive habitat facts only.
# Exact Wikidata P2974 values observed in the 15,679-row Animal snapshot.
# Only habitat value IDs with explicit, reviewed labels are mapped. No
# ancestor or absent-value inference is used.
HABITAT_VALUE_CLASSES = {
    "Q4421": ["animal_habitat_forest"],       # forest
    "Q820419": ["animal_habitat_forest", "animal_habitat_mountain"],  # mountain forest
    "Q158579": ["animal_habitat_forest"],     # tropical/subtropical moist broadleaf forest
    "Q3748035": ["animal_habitat_forest"],    # lowland forest
    "Q208478": ["animal_habitat_forest"],     # old-growth forest
    "Q2140056": ["animal_habitat_forest"],    # secondary forest
    "Q199403": ["animal_habitat_forest"],     # tropical forest
    "Q1817834": ["animal_habitat_forest"],    # mangrove forest
    "Q214469": ["animal_habitat_forest"],     # cloud forest
    "Q16237489": ["animal_habitat_forest"],   # coniferous forest
    "Q1006733": ["animal_habitat_grassland"], # grassland
    "Q42320": ["animal_habitat_grassland"],   # savanna
    "Q7777019": ["animal_habitat_grassland"], # meadow
    "Q879641": ["animal_habitat_shrubland"],  # shrubland
    "Q8514": ["animal_habitat_desert"],       # desert
    "Q8502": ["animal_habitat_mountain"],     # mountain
    "Q170321": ["animal_habitat_aquatic"],    # wetland
    "Q166735": ["animal_habitat_aquatic"],    # swamp
    "Q4022": ["animal_habitat_aquatic"],      # river
    "Q23397": ["animal_habitat_aquatic"],     # lake
    "Q102192": ["animal_habitat_aquatic"],    # fresh water
    "Q9430": ["animal_habitat_aquatic"],      # ocean
    "Q12353254": ["animal_habitat_aquatic"],  # North Pacific Ocean
    "Q187223": ["animal_habitat_aquatic"],    # lagoon
    "Q3253281": ["animal_habitat_aquatic"],   # artificial pond
    "Q93352": ["animal_habitat_aquatic"],     # coast
}
# Direct P1034 values with explicit animal-taxon labels from the source
# response; extra values must match the already-verified P171 taxonomy data.
DIET_ANIMAL_QIDS = {
    "Q1390", "Q152", "Q5113", "Q22671", "Q10850", "Q2934", "Q308841",
    "Q43806", "Q36396", "Q81900", "Q15629245", "Q26838", "Q58697",
    "Q830", "Q122069", "Q47253", "Q10908", "Q10811", "Q39624", "Q7368",
    "Q9394", "Q124378", "Q202994", "Q1655856", "Q27465", "Q30092",
    "Q31694",
}
ANIMAL_VALUE_CLASSES = {
    "mammal", "bird", "fish", "reptile", "insect", "amphibian",
    "arachnid", "mollusc", "crustacean", "annelid",
}


def tsv(query: str, columns: list[str], timeout: int = 180):
    body = qlever(query, timeout=timeout)
    lines = body.decode("utf-8", "strict").splitlines()
    if not lines or lines[0].split("\t") != columns:
        raise ValueError(f"Unexpected source columns: {lines[:2]!r}")
    for line in lines[1:]:
        if not line.strip():
            continue
        row = line.split("\t")
        if len(row) != len(columns):
            raise ValueError("Malformed/truncated source row")
        yield row


def animal_ids():
    manifest = json.loads((BASE / "manifest.json").read_text(encoding="utf-8"))
    pos = {q["id"]: i for i, q in enumerate(manifest["questions"])}
    found = set()
    for name in manifest["groups"]["animal"]:
        _, rows, bit = unpack(BASE / name, pos)
        for ident, _, offset in rows:
            if bit(offset, "animal") == 2 and re.fullmatch(r"Q\d+", ident):
                found.add(ident)
    if len(found) != 15679:
        raise ValueError(f"Animal corpus changed: {len(found)} IDs, expected 15679")
    return sorted(found, key=lambda x: int(x[1:]))


def direct_facts(ids):
    evidence = collections.defaultdict(set)
    values = {"habitat": set(), "food": set()}
    for start in range(0, len(ids), 1024):
        batch = ids[start:start + 1024]
        entities = " ".join("wd:" + ident for ident in batch)
        query = (
            "SELECT DISTINCT ?item ?p ?value WHERE { VALUES ?item { " + entities +
            " } VALUES ?p { wdt:P2974 wdt:P1034 } ?item ?p ?value . } LIMIT " +
            str(len(batch) * 64 + 1)
        )
        for item, prop, value in tsv(query, ["?item", "?p", "?value"]):
            ident, value_id = qid_of(item), qid_of(value)
            kind = "habitat" if "P2974" in prop else "food" if "P1034" in prop else None
            if ident not in batch or not value_id or not kind:
                raise ValueError("Unexpected entity/property/value in source result")
            evidence[kind, ident].add(value_id)
            values[kind].add(value_id)
        time.sleep(1.2)
    return evidence, values


def habitat_classes(values):
    # Exact source value matching only; see HABITAT_VALUE_CLASSES above.
    return {value: set(HABITAT_VALUE_CLASSES[value])
            for value in values if value in HABITAT_VALUE_CLASSES}


def animal_food_values(values):
    # Reuse the independently verified P171 class snapshot for additional
    # food-source items; absence from that snapshot remains unknown.
    source_path = BASE.parent / "source-taxonomy-facts.js"
    source = source_path.read_text(encoding="utf-8")
    marker = "export const SOURCE_TAXONOMY = Object.freeze("
    start = source.find(marker)
    if start < 0:
        raise ValueError("Missing verified source taxonomy snapshot")
    start += len(marker)
    end = source.find(");", start)
    taxonomy = json.loads(source[start:end])
    return {
        value for value in values
        if value in DIET_ANIMAL_QIDS or taxonomy.get(value) in ANIMAL_VALUE_CLASSES
    }


def run(output: pathlib.Path, module: pathlib.Path | None, reuse_direct: bool = False):
    output.mkdir(parents=True, exist_ok=True)
    if reuse_direct:
        saved = json.loads((output / "direct.json").read_text(encoding="utf-8"))
        direct = collections.defaultdict(set)
        for row in saved["records"]:
            direct[row["kind"], row["id"]].update(row["values"])
        values = {kind: set(saved[kind + "_values"]) for kind in ("habitat", "food")}
        eligible_count = saved["eligible_animal_ids"]
        if eligible_count != 15679:
            raise ValueError("Direct source snapshot has the wrong eligible row scope")
    else:
        ids = animal_ids()
        eligible_count = len(ids)
        direct, values = direct_facts(ids)
        records = [
            {"kind": kind, "id": ident, "values": sorted(vals, key=lambda x: int(x[1:]))}
            for (kind, ident), vals in sorted(direct.items())
        ]
        (output / "direct.json").write_text(json.dumps({
            "eligible_animal_ids": eligible_count,
            "source": "Wikidata direct P2974/P1034 claims via QLever",
            "habitat_values": sorted(values["habitat"], key=lambda x: int(x[1:])),
            "food_values": sorted(values["food"], key=lambda x: int(x[1:])),
            "records": records,
        }, separators=(",", ":")) + "\n", encoding="utf-8")
    habitat_map = habitat_classes(values["habitat"])
    animal_food = animal_food_values(values["food"])
    facts = {qid: [] for qids in HABITAT_VALUE_CLASSES.values() for qid in qids}
    facts["animal_main_food_includes_animals"] = []
    ledger = []
    for (kind, ident), vals in sorted(direct.items()):
        if kind == "habitat":
            for value in sorted(vals, key=lambda x: int(x[1:])):
                for qid in sorted(habitat_map.get(value, set())):
                    facts[qid].append(ident)
                    ledger.append({
                        "id": ident, "question": qid, "property": "P2974",
                        "value": value, "matched_classes": [qid],
                    })
        elif kind == "food":
            for value in sorted(vals, key=lambda x: int(x[1:])):
                if value in animal_food:
                    facts["animal_main_food_includes_animals"].append(ident)
                    ledger.append({
                        "id": ident, "question": "animal_main_food_includes_animals",
                        "property": "P1034", "value": value,
                        "matched_classes": ["carrion"] if value == "Q202994" else ["animal"],
                    })
    facts = {qid: sorted(set(items), key=lambda x: int(x[1:])) for qid, items in facts.items()}
    output.mkdir(parents=True, exist_ok=True)
    (output / "facts.json").write_text(json.dumps(facts, indent=2) + "\n", encoding="utf-8")
    (output / "ledger.jsonl").write_text(
        "".join(json.dumps(row, separators=(",", ":")) + "\n" for row in ledger),
        encoding="utf-8",
    )
    summary = {
        "retrieved_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "source": "Wikidata direct P2974 habitat and P1034 main food source via QLever",
        "eligible_animal_ids": eligible_count,
        "matched_habitat_ids": len({ident for kind, ident in direct if kind == "habitat"}),
        "matched_food_ids": len({ident for kind, ident in direct if kind == "food"}),
        "matched_unique_habitat_values": len(values["habitat"]),
        "matched_unique_food_values": len(values["food"]),
        "positive_question_rows": {qid: len(items) for qid, items in facts.items()},
        "complete_factual_validation": False,
        "missing_source_means_no": False,
        "negative_facts_written": 0,
    }
    (output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    if module:
        source = (
            "// Generated by games/riddlex/knowledge/reconcile_animal_ecology.py; "
            "positive-only Wikidata claims, 2026-12-02.\n"
            "export const SOURCE_ANIMAL_ECOLOGY = Object.freeze(" +
            json.dumps(facts, separators=(",", ":")) + ");\n"
        )
        module.write_text(source, encoding="utf-8")
    print("ANIMAL_ECOLOGY_SOURCE_BATCH", json.dumps(summary, sort_keys=True), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=pathlib.Path, required=True)
    parser.add_argument("--module", type=pathlib.Path)
    parser.add_argument("--reuse-direct", action="store_true")
    args = parser.parse_args()
    run(args.output, args.module, args.reuse_direct)
