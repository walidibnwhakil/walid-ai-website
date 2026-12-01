#!/usr/bin/env python3
"""Build sparse, positive-only, public-figure spouse evidence.

No private individuals, spouse names, exact marriage count or present-day
marital status is exported. At least 20 Wikimedia sitelinks restricts this
batch to well-documented public entities. Two distinct direct P26 values
support the multiple-marriage clue; one value never implies only once.
"""
import argparse
import collections
import hashlib
import json
import pathlib
from reconcile_corpus_sources import tsv, category
from repair_historical_source_subset import BASE, unpack
from harvest import qid_of

def collect():
    manifest=json.loads((BASE/"manifest.json").read_text())
    pos={q["id"]:i for i,q in enumerate(manifest["questions"])}
    # The shipped popularity index is small enough to use in the browser
    # without downloading a giant relationship lookup for millions of rows.
    _,rows,bit=unpack(BASE/"ix/top.bin",pos)
    ids={q for q,_,off in rows if category(bit,off)=="human"}
    result={}
    ordered=sorted(ids,key=lambda q:int(q[1:]))
    evidence=collections.defaultdict(set)
    import time
    for start in range(0,len(ordered),1024):
        part=ordered[start:start+1024]
        allowed=set(part)
        values=" ".join("wd:"+x for x in part)
        query=("SELECT DISTINCT ?item ?spouse WHERE { VALUES ?item { "+values+
            " } ?item wdt:P31 wd:Q5 ; wikibase:sitelinks ?links ; wdt:P26 ?spouse . "
            "?spouse wdt:P31 wd:Q5 . FILTER(?links >= 20 && ?item != ?spouse) }")
        for item,spouse in tsv(query,["?item","?spouse"],timeout=120):
            q,s=qid_of(item),qid_of(spouse)
            if q not in allowed or not s or q==s:
                raise ValueError("Unexpected source row")
            evidence[q].add(s)
        time.sleep(1)
    for q,spouses in evidence.items():
        result[q]=2 if len(spouses)>=2 else 1
    return result,len(ids)

def main(out):
    data,count=collect()
    out.mkdir(parents=True,exist_ok=True)
    code=("// Direct public Wikidata P26 evidence; absent means unknown.\n"
          "export const PUBLIC_MARRIAGE_SOURCE=Object.freeze("+
          json.dumps(data,sort_keys=True,separators=(",",":"))+");\n")
    (out/"public-marriage-source.js").write_text(code)
    report={"source":"Wikidata P31=Q5, direct P26, subject has >=20 sitelinks, spouse P31=Q5",
            "checked_top_index_humans":count,"ever_married_positive":len(data),
            "multiple_marriages_positive":sum(v==2 for v in data.values()),
            "sha256":hashlib.sha256(code.encode()).hexdigest(),
            "not_full_factual_validation":True}
    (out/"summary.json").write_text(json.dumps(report,indent=2))
    print("PUBLIC_MARRIAGE_BATCH",json.dumps(report),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--output",type=pathlib.Path,required=True)
    main(p.parse_args().output)
