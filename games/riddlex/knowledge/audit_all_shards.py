#!/usr/bin/env python3
"""Read every shipped binary record, including all indexed long-tail shards.
Structural coverage only: unknown is not false, and this is not a factual
certification of the underlying entities. Prints aggregates, not player data.
"""
import collections
import json
import re
import struct
from pathlib import Path

root = Path(__file__).resolve().parent.parent / "kb"
manifest = json.loads((root / "manifest.json").read_text())
index = json.loads((root / "index.json").read_text())
questions = manifest["questions"]
ids = [q["id"] for q in questions]
assert len(ids) == len(set(ids)), "duplicate question IDs"
assert all(q.get("en") and q.get("bn") and q.get("group") for q in questions), "missing bilingual question metadata"
positions = {q: i for i, q in enumerate(ids)}
names = sorted(set(manifest["shards"]) | {r["file"] for r in index["buckets"]} | {index["top"], index["fiction"]})
# kb/ext holds RXEX sidecar shards (a different format, never RXKB), checked by tests/ext.test.mjs
disk = {str(p.relative_to(root)) for p in root.rglob("*.bin") if "ext" not in p.relative_to(root).parts}
assert set(names) == disk, f"unindexed/missing shards: {sorted(set(names) ^ disk)[:20]}"
report = collections.defaultdict(collections.Counter)
coverage = collections.defaultdict(collections.Counter)
# The generated file is a positive-only taxonomy subset, not the full
# upstream snapshot nor a source for human/ordinary-object attributes.
source_text = (root.parent / "source-taxonomy-facts.js").read_text()
source_match = re.search(r"Object\.freeze\((\{.*\})\);", source_text, re.S)
assert source_match, "missing source taxonomy JSON"
source_taxonomy = json.loads(source_match.group(1))
source_types = {"plant", "fungus", "amphibian", "arachnid", "mollusc", "crustacean", "annelid"}
assert set(source_taxonomy.values()) <= source_types
category_rows = collections.Counter()
category_bits = collections.defaultdict(lambda: [[0] * len(ids) for _ in range(3)])
source_seen = set()
source_agree = set()
source_conflicts = set()
source_quarantined = set()
source_rows = collections.defaultdict(collections.Counter)

for filename in names:
    data = (root / filename).read_bytes()
    magic, version, width, count = struct.unpack_from("<4sHHI", data)
    assert magic == b"RXKB" and version == 1 and width > 0, filename
    assert width * 4 <= len(ids), filename
    p = 12
    seen = set()
    shard_group = ("animal" if filename.startswith("animal") else
                   "object" if filename.startswith("object") else
                   "real" if filename.startswith("ix/r-") else
                   "fiction" if filename == index["fiction"] else
                   "top" if filename == index["top"] else "mixed")
    stat = report[shard_group]
    stat["shards"] += 1
    stat["records"] += count
    def decode_text(blob, field):
        try:
            return blob.decode("utf-8")
        except UnicodeDecodeError:
            stat["invalid_utf8_" + field] += 1
            return blob.decode("utf-8", "replace")
    for _ in range(count):
        qid, = struct.unpack_from("<I", data, p)
        p += 4
        if qid:
            entity = qid
        else:
            size = data[p]
            p += 1
            entity = decode_text(data[p:p+size], "id")
            p += size
        if entity in seen: stat["duplicate_id_within_shard"] += 1
        seen.add(entity)
        pop, flags, en_len = struct.unpack_from("<HBH", data, p)
        p += 5
        en = decode_text(data[p:p+en_len], "en")
        p += en_len
        bn_len, = struct.unpack_from("<H", data, p)
        p += 2
        bn = decode_text(data[p:p+bn_len], "bn")
        p += bn_len
        attrs = data[p:p+width]
        assert len(attrs) == width, filename
        p += width
        if flags & 2:
            for _field in range(2):
                size, = struct.unpack_from("<H", data, p)
                p += 2
                decode_text(data[p:p+size], "image" if _field == 0 else "credit")
                p += size
        if not en.strip(): stat["missing_en"] += 1
        if not bn.strip(): stat["missing_bn"] += 1
        def bit(q):
            qi = positions.get(q, width*4)
            return (attrs[qi//4] >> (2*(qi%4))) & 3 if qi < width*4 else 0
        kinds = [q for q in ("real","fictional","animal","object") if bit(q) == 2]
        if not kinds: stat["no_category"] += 1
        # Fictional animals legitimately carry both traits but belong
        # to Character, so do not mistake this overlap for corrupt data.
        if len(kinds)>1 and set(kinds)!={"fictional","animal"}:
            stat["multiple_categories"] += 1
        if shard_group in ("real","fiction","animal","object"):
            expected = "fictional" if shard_group == "fiction" else shard_group
            if kinds != [expected] and not (expected=="fictional" and set(kinds)=={"fictional","animal"}):
                stat["category_mismatch"] += 1
        # Group by actual gameplay category, not shard filename: top and
        # curated shards can mix categories. Count physical rows, not unique
        # entities; the top index intentionally overlaps long-tail records.
        kind_set = set(kinds)
        if kind_set in ({"real"}, {"fictional"}, {"fictional", "animal"}):
            category = "character"
        elif kind_set == {"animal"}:
            category = "animal"
        elif kind_set == {"object"}:
            category = "object"
        else:
            category = "ambiguous"
        category_rows[category] += 1
        category_counts = category_bits[category]
        source_id = "Q" + str(entity) if isinstance(entity, int) else entity
        source_type = source_taxonomy.get(source_id)
        if source_type:
            expected_category = "object" if source_type in {"plant", "fungus"} else "animal"
            source_seen.add(source_id)
            source_rows[source_type]["rows"] += 1
            if flags & 4:
                source_quarantined.add(source_id)
                source_rows[source_type]["quarantined_rows"] += 1
            if category == expected_category:
                source_agree.add(source_id)
                source_rows[source_type]["category_agrees"] += 1
            else:
                source_conflicts.add(source_id)
                source_rows[source_type]["category_conflicts"] += 1
        if bit("alive")==2 and bit("dead")==2: stat["life_conflict"] += 1
        if bit("male")==2 and bit("female")==2: stat["gender_conflict"] += 1
        if "animal" in kinds:
            if sum(bit(q)==2 for q in ("mammal","bird","fish","reptile","insect"))>1:
                stat["animal_taxonomy_conflict"] += 1
            if all(bit(q)==0 for q in ("mammal","bird","fish","reptile","insect")):
                stat["animal_taxonomy_unknown"] += 1
        # Record coverage of every packed question, not just a sample.
        for qi in range(width*4):
            val = (attrs[qi//4] >> (2*(qi%4))) & 3
            if val == 3: stat["invalid_attribute_encoding"] += 1
            if val in (1,2): coverage[shard_group][ids[qi]] += 1
            if val:
                category_counts[val-1][qi] += 1
    assert p == len(data), f"{filename}: trailing or truncated bytes"

question_coverage = {}
for category in ("character", "animal", "object", "ambiguous"):
    total = category_rows[category]
    no, yes, invalid = category_bits[category]
    question_coverage[category] = {
        qid: {"yes": yes[i], "no": no[i], "unknown_or_not_encoded": total-yes[i]-no[i]-invalid[i],
              "invalid": invalid[i]}
        for i, qid in enumerate(ids)
    }
assert sum(category_rows.values()) == sum(s["records"] for s in report.values())
source_coverage = {
    "scope": "targeted generated positive taxonomy subset; category agreement only",
    "source_run": 46278088300,
    "source_unique_ids": len(source_taxonomy),
    "present_unique_ids": len(source_seen),
    "absent_unique_ids": len(set(source_taxonomy) - source_seen),
    "category_agrees_without_conflicts": len(source_agree - source_conflicts),
    "category_conflict_unique_ids": len(source_conflicts),
    "quarantined_unique_ids": len(source_quarantined),
    "conflict_examples": sorted(source_conflicts)[:20],
    "by_source_type": source_rows,
    "complete_factual_verification": False,
    "character_source_verification": "not covered by this taxonomy subset",
    "ordinary_object_source_verification": "not covered by this taxonomy subset",
    "animal_source_verification": "targeted taxonomy subset only",
}
print(json.dumps({"scope":{"shards":len(names),"manifest_records":manifest["total"],"packed_question_count":len(ids),
                           "physical_rows":sum(category_rows.values()),
                           "counting_unit":"physical packed rows; duplicates across index/shards are possible",
                           "structural_coverage":"all packed rows; not factual certification"},
                  "structural_findings":report,"known_fact_coverage":coverage,
                  "category_rows":category_rows,"category_question_coverage":question_coverage,
                  "targeted_source_coverage":source_coverage}, ensure_ascii=False,indent=2))
# Report legacy encoding defects without stopping before scanning the rest.
assert not any(r["invalid_attribute_encoding"] for r in report.values()), "reserved attribute value"
