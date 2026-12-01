#!/usr/bin/env python3
"""Reconcile shipped Riddlex rows against bulk positive Wikidata evidence.

Read only: output patched shard copies and a machine-readable evidence ledger.
A successful source pass is NOT complete factual validation of each question.
No missing statement is interpreted as a NO. Never patch ambiguous categories
or quarantined records. Existing production files are untouched by this tool.
"""
import argparse
import collections
import datetime
import hashlib
import io
import json
import pathlib
import re
import time
from harvest import qlever, qid_of, unquote, FICTION_TYPES, TYPE_FLAGS
from repair_historical_source_subset import BASE, ANIMAL_ROOTS, CLASSES, unpack
from harvest_objects import ROOTS

def sha256(blob):
    return hashlib.sha256(blob).hexdigest()

def tsv(query, columns, timeout=240):
    body = qlever(query, timeout=timeout)
    stream = io.TextIOWrapper(io.BytesIO(body), encoding="utf-8", errors="strict")
    header = stream.readline().rstrip("\r\n").split("\t")
    if header != columns:
        raise ValueError(f"Unexpected source columns: {header!r}")
    for line in stream:
        if not line.strip():
            continue
        row = line.rstrip("\r\n").split("\t")
        if len(row) != len(columns):
            raise ValueError("Truncated or malformed source row")
        yield row

def parse_date(value):
    match = re.match(r'^"?\+?(\d{4}-\d{2}-\d{2})(?:T|Z|"|$)', unquote(value))
    if not match:
        return None
    try:
        return datetime.date.fromisoformat(match.group(1))
    except ValueError:
        return None

def human_dates(prop):
    assert prop in ('P569', 'P570')
    pattern = f"?item wdt:P31 wd:Q5 ; wdt:{prop} ?date ."
    count_rows = list(tsv("SELECT (COUNT(DISTINCT ?item) AS ?count) WHERE { " + pattern + " }", ["?count"]))
    if len(count_rows) != 1:
        raise ValueError("Missing human death source count")
    m = re.match(r'^"?(\d+)(?:"|$)', count_rows[0][0])
    if not m:
        raise ValueError("Bad human date source count")
    count = int(m.group(1))
    if count < 100000:
        raise ValueError("Unexpectedly small global human-date source")
    # Explicit limit and count check prevent silently treating a truncated
    # public endpoint response as complete source coverage.
    query = ("SELECT ?item (MIN(?date) AS ?first) (MAX(?date) AS ?last) WHERE { "
             + pattern + " } GROUP BY ?item LIMIT " + str(count+1))
    seen = set()
    valid = {}
    today = datetime.datetime.now(datetime.timezone.utc).date()
    for item, first, last in tsv(query, ["?item", "?first", "?last"]):
        ident = qid_of(item)
        if not ident or ident in seen:
            raise ValueError("Duplicate or invalid human ID in grouped source")
        seen.add(ident)
        a, b = parse_date(first), parse_date(last)
        if a and b and a <= b <= today:
            valid[ident] = [str(a), str(b)]
    if len(seen) != count:
        raise ValueError(f"Incomplete human date snapshot: {len(seen)} != {count}")
    return valid, {"property":prop,"source_count":count,"valid_past_dates":len(valid)}

def human_deaths():
    return human_dates("P570")

BIRTH_BUCKETS = ("born_pre1900", "born_1900_1949", "born_1950_1969",
                 "born_1970_1979", "born_1980_1989", "born_1990_1999", "born_2000_plus")

def birth_bucket(date):
    year = datetime.date.fromisoformat(date).year
    if year < 1900: return BIRTH_BUCKETS[0]
    if year < 1950: return BIRTH_BUCKETS[1]
    if year < 1970: return BIRTH_BUCKETS[2]
    if year < 1980: return BIRTH_BUCKETS[3]
    if year < 1990: return BIRTH_BUCKETS[4]
    if year < 2000: return BIRTH_BUCKETS[5]
    # The question says after 2000. Do not infer a positive for 2000.
    if year == 2000: return None
    return BIRTH_BUCKETS[6]

def birth_facts(evidence, bit, off):
    a, b = map(birth_bucket, evidence)
    if not a or a != b: return {}
    # Preserve existing contradictory answers for separate review rather than
    # making two mutually exclusive birth ranges positive.
    if bit(off, a) == 1 or any(bit(off,k)==2 for k in BIRTH_BUCKETS if k!=a):
        return {}
    return {a:2}

def membership(ids, relation, roots):
    ids = sorted(set(ids), key=lambda s:int(s[1:]))
    root_values = " ".join("wd:"+q for q in roots)
    evidence = collections.defaultdict(set)
    for start in range(0,len(ids),1024):
        group = ids[start:start+1024]
        item_values = " ".join("wd:"+q for q in group)
        allowed = set(group)
        # The result cannot exceed this finite product of VALUES lists.
        query = ("SELECT DISTINCT ?item ?root WHERE { VALUES ?item { "+item_values+
                 " } VALUES ?root { "+root_values+" } ?item "+relation+
                 " ?root . } LIMIT "+str(len(group)*len(roots)+1))
        for item, root in tsv(query,["?item","?root"],timeout=120):
            ident, tag = qid_of(item), qid_of(root)
            if ident not in allowed or tag not in roots:
                raise ValueError("Unrequested membership in source result")
            evidence[ident].add(tag)
        time.sleep(0.3)
    return evidence

def category(bit,off):
    kinds={q for q in ("real","fictional","animal","object") if bit(off,q)==2}
    if kinds=={"real"}: return "human"
    if kinds in ({"fictional"},{"fictional","animal"}): return "fiction"
    if kinds=={"animal"}: return "animal"
    if kinds=={"object"}: return "object"
    return "ambiguous"

def classify_animal(tags):
    kinds={ANIMAL_ROOTS[q] for q in tags}
    if "animalia" not in kinds or kinds & {"plant","fungus"}:
        return {}
    if "bird" in kinds:
        kinds.discard("reptile")
    present=kinds.intersection(CLASSES)
    if len(present)!=1:
        return {}
    return {k:2 if k in present else 1 for k in CLASSES}

def run(kind,out):
    manifest=json.loads((BASE/"manifest.json").read_text())
    index=json.loads((BASE/"index.json").read_text())
    pos={q["id"]:i for i,q in enumerate(manifest["questions"])}
    names=sorted(set(manifest["shards"])|{b["file"] for b in index["buckets"]}|{index["top"],index["fiction"]})
    if kind not in ("human","birth"):
        # Real-only index shards need not be downloaded again for the
        # nonhuman pass; inspect all other shards including the mixed top.
        names=[n for n in names if not n.startswith("ix/r-")]
    ids=collections.defaultdict(set)
    if kind in ("human","birth"):
        dates,meta=human_dates("P570" if kind=="human" else "P569")
        source={"human":dates}
    else:
        for name in names:
            _,rows,bit=unpack(BASE/name,pos)
            for ident,_,off in rows:
                cat=category(bit,off)
                if cat in ("animal","object","fiction"):ids[cat].add(ident)
        animal=membership(ids["animal"],"wdt:P171*",ANIMAL_ROOTS)
        roots={k:v for k,v in ROOTS.items() if v}
        objects=membership(ids["object"],"wdt:P279+",roots)
        fiction=membership(ids["fiction"],"wdt:P31/wdt:P279*",FICTION_TYPES)
        source={"animal":animal,"object":objects,"fiction":fiction}
        meta={"queried_unique_ids":{k:len(v) for k,v in ids.items()},
              "matched_unique_ids":{k:len(v) for k,v in source.items()}}
    out.mkdir(parents=True,exist_ok=True)
    counts=collections.defaultdict(collections.Counter)
    report={"mode":kind,"source":"public Wikidata direct properties via QLever",
            "retrieved_utc":datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "scope":"specified source predicates only; not full factual certification",
            "source_meta":meta,"shards":{}}
    with (out/"changes.jsonl").open("w") as ledger:
        for name in names:
            blob,rows,bit=unpack(BASE/name,pos)
            before=sha256(blob)
            width=int.from_bytes(blob[6:8],"little")
            changes=0
            for ident,_,off in rows:
                cat=category(bit,off)
                if cat not in source:continue
                counts[cat]["eligible_rows"]+=1
                evidence=source[cat].get(ident)
                if not evidence:continue
                counts[cat]["matched_source_rows"]+=1
                if cat=="human":
                    if kind=="birth":
                        facts=birth_facts(evidence,bit,off)
                        proof={"P31":"Q5","P569_min_max":evidence}
                        if not facts: counts[cat]["ambiguous_or_conflicting_birth_rows"]+=1
                    else:
                        facts={"alive":1,"dead":2}
                        proof={"P31":"Q5","P570_min_max":evidence}
                elif cat=="animal":
                    facts=classify_animal(evidence)
                    proof={"P171*":sorted(evidence)}
                    if not facts:counts[cat]["no_unambiguous_primary_class"]+=1
                elif cat=="fiction":
                    # A positive fictional type confirms the existing class;
                    # missing type ancestry never proves the category wrong.
                    counts[cat]["confirmed_category_rows"]+=1
                    continue
                else:
                    facts={key:2 for root in evidence for key in ROOTS[root]}
                    proof={"P279+":sorted(evidence)}
                row_changed=False
                for key,new in facts.items():
                    if key not in pos or pos[key]>=width*4:continue
                    old=bit(off,key)
                    counts[cat]["source_backed_bit_checks"]+=1
                    if old==new:continue
                    i=pos[key]; p=off+i//4; shift=(i%4)*2
                    blob[p]=(blob[p]&~(3<<shift))|(new<<shift)
                    ledger.write(json.dumps({"shard":name,"id":ident,"category":cat,
                        "question":key,"old":old,"new":new,"evidence":proof},ensure_ascii=False)+"\n")
                    changes+=1
                    counts[cat]["changed_bits"]+=1
                    row_changed=True
                if row_changed:counts[cat]["changed_rows"]+=1
            if changes:
                dest=out/"patched"/name
                dest.parent.mkdir(parents=True,exist_ok=True)
                dest.write_bytes(blob)
                report["shards"][name]={"before_sha256":before,"after_sha256":sha256(blob),"changed_bits":changes}
    report["counts"]=counts
    report["scanned_shards"]=len(names)
    report["complete_factual_validation"]=False
    (out/"summary.json").write_text(json.dumps(report,indent=2,ensure_ascii=False))
    print("CORPUS_SOURCE_BATCH",json.dumps({"mode":kind,"scanned_shards":len(names),
          "source_meta":meta,"counts":counts,"changed_shards":len(report["shards"])}),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--kind",choices=["human","nonhuman","birth"],required=True)
    p.add_argument("--output",type=pathlib.Path,required=True)
    a=p.parse_args()
    run(a.kind,a.output)
