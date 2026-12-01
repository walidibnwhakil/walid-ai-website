#!/usr/bin/env python3
"""Add only exact-label, positive Wikidata occupation matches to packed humans.

Reads records already present in the shipped corpus and checks direct Wikidata
claims. Occupation mode adds exact-label positive P106 matches only. Optional
identity mode adds real=YES only for direct P31=Q5 matches. It never writes a
NO or infers life status. Generated shards and a per-bit source ledger are
written outside the repo.
"""
import argparse
import collections
import hashlib
import json
import pathlib
import time

from harvest import qlever, qid_of, unquote
from repair_historical_source_subset import BASE, unpack

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST = json.loads((BASE / "manifest.json").read_text(encoding="utf-8"))
INDEX = json.loads((BASE / "index.json").read_text(encoding="utf-8"))
POS = {q["id"]: i for i, q in enumerate(MANIFEST["questions"])}
LABELS = {
    "actor": {"actor", "actress", "film actor", "television actor", "stage actor"},
    "singer": {"singer", "vocalist", "rapper", "playback singer"},
    "musician": {"musician", "composer", "guitarist", "pianist", "drummer", "violinist", "sitarist"},
    "politician": {"politician", "statesperson", "head of state", "head of government", "minister", "prime minister"},
    "writer": {"writer", "author", "poet", "novelist", "playwright", "essayist", "screenwriter", "lyricist", "columnist"},
    "all_rounder": {"cricket all-rounder", "cricket all rounder", "all-rounder", "all rounder"},
    "cricketer": {"cricketer", "cricket player"},
    "footballer": {"association football player", "footballer", "soccer player"},
    "athlete": {"athlete", "swimmer", "tennis player", "sprinter", "basketball player", "golfer", "boxer", "wrestler", "badminton player", "hockey player", "chess player"},
    "scientist": {"scientist", "physicist", "chemist", "biologist", "mathematician", "astronomer", "geologist", "economist"},
    "director": {"film director", "television director", "director", "filmmaker", "film maker"},
    "business": {"businessperson", "entrepreneur", "business executive", "merchant"},
    "youtube": {"youtuber", "youtube personality", "video blogger", "vlogger", "internet personality"},
    "adult_ent": {"pornographic actor", "pornographic actress", "pornographic film actor", "adult film actor", "porn star"},
}
BN = {
    "actor": {"অভিনেতা", "অভিনেত্রী", "চলচ্চিত্র অভিনেতা", "চলচ্চিত্র অভিনেত্রী"},
    "singer": {"গায়ক", "গায়িকা", "গায়িকা", "কণ্ঠশিল্পী"},
    "musician": {"সঙ্গীতজ্ঞ", "সুরকার", "গিটারবাদক", "পিয়ানোবাদক", "বেহালাবাদক"},
    "politician": {"রাজনীতিবিদ", "মন্ত্রী", "রাষ্ট্রনায়ক", "প্রধানমন্ত্রী"},
    "writer": {"লেখক", "সাহিত্যিক", "কবি", "ঔপন্যাসিক", "নাট্যকার"},
    "all_rounder": {"অলরাউন্ডার", "অল-রাউন্ডার"},
    "cricketer": {"ক্রিকেটার"}, "footballer": {"ফুটবলার"},
    "athlete": {"ক্রীড়াবিদ", "সাঁতারু", "দৌড়বিদ"},
    "scientist": {"বিজ্ঞানী", "পদার্থবিজ্ঞানী", "রসায়নবিদ", "জীববিজ্ঞানী", "গণিতবিদ"},
    "director": {"চলচ্চিত্র পরিচালক", "টেলিভিশন পরিচালক"},
    "business": {"ব্যবসায়ী", "উদ্যোক্তা"}, "youtube": {"ইউটিউবার"},
}
LABEL_MAP = {}
for question, labels in LABELS.items():
    for label in labels:
        LABEL_MAP[label.casefold().strip()] = {question}
        if question == "all_rounder":
            LABEL_MAP[label.casefold().strip()].add("cricketer")
        if question in {"cricketer", "footballer", "all_rounder"}:
            LABEL_MAP[label.casefold().strip()].add("athlete")
for question, labels in BN.items():
    for label in labels:
        LABEL_MAP[label.strip()] = {question}
        if question == "all_rounder":
            LABEL_MAP[label.strip()].add("cricketer")
        if question in {"cricketer", "footballer", "all_rounder"}:
            LABEL_MAP[label.strip()].add("athlete")

def read_qid(cell):
    return qid_of(cell)

def id_query(ids):
    values = " ".join("wd:" + q for q in ids)
    return f'''SELECT DISTINCT ?item ?occ ?en ?bn WHERE {{
      VALUES ?item {{ {values} }}
      ?item wdt:P31 wd:Q5 .
      OPTIONAL {{ ?item wdt:P106 ?occ .
        OPTIONAL {{ ?occ rdfs:label ?en . FILTER(LANG(?en)="en") }}
        OPTIONAL {{ ?occ rdfs:label ?bn . FILTER(LANG(?bn)="bn") }}
      }}
    }} LIMIT {len(ids) * 200}'''

def batches(seq, size=64):
    for start in range(0, len(seq), size):
        yield seq[start:start + size]

def run(output, limit, identities=False, offset=0):
    assert offset >= 0 and limit >= 0
    names = sorted(set(MANIFEST["shards"]) | {b["file"] for b in INDEX["buckets"]} | {INDEX["top"], INDEX["fiction"]})
    blobs, row_map, identity_map, popularity = {}, collections.defaultdict(list), collections.defaultdict(list), collections.defaultdict(int)
    conflicting_categories = set()
    for name in names:
        blob, rows, bit = unpack(BASE / name, POS)
        blobs[name] = (blob, rows, bit)
        for ident, _, off in rows:
            # unpack() already omits quarantined (flagged) and invalid IDs.
            if bit(off, "real") == 2:
                row_map[ident].append((name, off, bit))
                popularity[ident] = max(popularity[ident], _)
            if any(bit(off, key) == 2 for key in ("fictional", "animal", "object")):
                conflicting_categories.add(ident)
            if (bit(off, "real") == 0 and
                not any(bit(off, key) == 2 for key in ("fictional", "animal", "object"))):
                identity_map[ident].append((name, off, bit))
                popularity[ident] = max(popularity[ident], _)
    if identities:
        identity_map = {q: rows for q, rows in identity_map.items()
                        if q not in conflicting_categories and q not in row_map}
        candidates = identity_map
    else:
        candidates = row_map
    ids = sorted(candidates, key=lambda q: (-popularity[q], int(q[1:])))
    all_candidates = len(ids)
    ids = ids[offset:offset+limit] if limit else ids[offset:]
    facts, proofs = collections.defaultdict(set), collections.defaultdict(list)
    for batch_i, batch in enumerate(batches(ids), 1):
        body = qlever(id_query(batch), timeout=180).decode("utf-8", "strict").splitlines()
        if not body or body[0].split("\t") != ["?item", "?occ", "?en", "?bn"]:
            raise ValueError("Unexpected Wikidata response columns")
        allowed = set(batch)
        for line in body[1:]:
            cells = line.split("\t")
            if len(cells) != 4:
                raise ValueError("Malformed Wikidata response row")
            ident, occ = read_qid(cells[0]), read_qid(cells[1])
            if ident not in allowed:
                raise ValueError("Wikidata returned an unrequested ID")
            en, bn = unquote(cells[2]).strip(), unquote(cells[3]).strip()
            if identities:
                facts[ident].add("real")
                proofs[(ident, "real")].append({"P31": "Q5"})
            if not occ:
                continue
            matched = set(LABEL_MAP.get(en.casefold(), set())) | set(LABEL_MAP.get(bn, set()))
            for key in matched:
                if key in POS and POS[key] < int.from_bytes(blobs[candidates[ident][0][0]][0][6:8], "little") * 4:
                    facts[ident].add(key)
                    proof = {"P31": "Q5", "P106": occ, "occupation_label_en": en, "occupation_label_bn": bn}
                    if proof not in proofs[(ident, key)]:
                        proofs[(ident, key)].append(proof)
        if batch_i % 20 == 0:
            print(f"source batches {batch_i}/{(len(ids) + 63) // 64}", flush=True)
        time.sleep(0.25)
    counts = collections.Counter()
    before = {name: hashlib.sha256(data[0]).hexdigest() for name, data in blobs.items()}
    output.mkdir(parents=True, exist_ok=True)
    with (output / "changes.jsonl").open("w", encoding="utf-8") as ledger:
        for ident, keys in facts.items():
            for name, off, bit in candidates[ident]:
                blob, _, _ = blobs[name]
                for key in keys:
                    q = POS[key]
                    if q >= int.from_bytes(blob[6:8], "little") * 4:
                        continue
                    old = bit(off, key)
                    if old != 0:  # Preserve curated/owner values and conflicts.
                        counts["already_known_or_conflicting"] += 1
                        continue
                    shift = (q % 4) * 2
                    blob[off + q // 4] = (blob[off + q // 4] & ~(3 << shift)) | (2 << shift)
                    for proof in proofs[(ident, key)]:
                        ledger.write(json.dumps({"shard": name, "id": ident, "question": key,
                            "old": old, "new": 2, "evidence": proof}, ensure_ascii=False) + "\n")
                    counts["changed_bits"] += 1
                    counts["changed_rows"] += old == 0
    changed_shards = {}
    for name, (blob, _, _) in blobs.items():
        after = hashlib.sha256(blob).hexdigest()
        if after != before[name]:
            dest = output / "patched" / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(blob)
            changed_shards[name] = {"before_sha256": before[name], "after_sha256": after}
    report = {"mode": "P31 human identity and positive occupations" if identities else "positive occupations",
        "source": "Wikidata P31=Q5; direct P106 with exact English/Bengali labels",
        "candidate_unique_ids": len(ids), "candidate_total": all_candidates, "offset": offset,
        "next_offset": offset+len(ids), "matched_unique_ids": len(facts), "counts": counts,
        "changed_shards": changed_shards, "complete_factual_validation": False,
        "scope": ("positive P31 human identity and mapped occupation labels only; other facts remain unknown"
                  if identities else "positive occupation label matches only; unmapped and missing claims remain unknown")}
    (output / "summary.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False), flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=pathlib.Path, required=True)
    parser.add_argument("--limit", type=int, default=0, help="zero scans all distinct candidate IDs")
    parser.add_argument("--offset", type=int, default=0, help="resume at a previously completed population offset")
    parser.add_argument("--identities", action="store_true", help="add only verified P31 human identity positives to unclassified rows")
    args = parser.parse_args()
    run(args.output, args.limit, args.identities, args.offset)
