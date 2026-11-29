#!/usr/bin/env python3
"""Apply the reviewed, source-backed taxonomy snapshot to the existing shipped corpus.
No wholesale repack, no invented translations, and no deletions of distinct identities.
The Object choice includes plants/fungi (non-animal nature).
"""
import collections, json, pathlib, struct, sys
from curated import curated_entities
ROOT=pathlib.Path(__file__).resolve().parent.parent
KB=ROOT/"kb"
MANIFEST=KB/"manifest.json"
source=json.loads(pathlib.Path(sys.argv[1]).read_text())
assert source["source"]=="Wikidata P171 taxonomic ancestry via QLever"
assert source["packed_count"]==20387 and source["matched"]==20226
members=source["memberships"]
assert len(members)==20226
manifest=json.loads(MANIFEST.read_text())
qindex={q["id"]:i for i,q in enumerate(manifest["questions"])}
CLASSES=("mammal","bird","fish","reptile","insect")
EXTRA=("amphibian","arachnid","mollusc","crustacean","annelid")
curated=curated_entities()
curated_ids={r["id"] for r in curated}
curated_animals={r["en"].strip().casefold() for r in curated if r["kind"]=="animal"}
def read(path):
    data=path.read_bytes()
    magic,version,width,count=struct.unpack_from("<4sHHI",data)
    assert magic==b"RXKB" and version==1, path
    p=12
    rows=[]
    for _ in range(count):
        start=p
        qid,=struct.unpack_from("<I",data,p);p+=4
        if qid: ident="Q"+str(qid)
        else:
            n=data[p];p+=1;ident=data[p:p+n].decode();p+=n
        _,flags,n=struct.unpack_from("<HBH",data,p)
        flagpos=p+2-start;p+=5
        en=data[p:p+n].decode("utf-8","replace");p+=n
        n,=struct.unpack_from("<H",data,p);p+=2+n
        attrpos=p-start;p+=width
        if flags&2:
            for _field in range(2):
                n,=struct.unpack_from("<H",data,p);p+=2+n
        rows.append((ident,en,bytearray(data[start:p]),flagpos,attrpos))
    assert p==len(data),path
    return width,rows
def write(path,width,rows):
    path.write_bytes(b"RXKB"+struct.pack("<HHI",1,width,len(rows))+b"".join(row[2] for row in rows))
def setbit(row,q,val):
    i=qindex[q]
    b=row[2];p=row[4]+i//4;s=(i%4)*2
    b[p]=(b[p]&~(3<<s))|(val<<s)
def getbit(row,q):
    i=qindex[q];return (row[2][row[4]+i//4]>>((i%4)*2))&3
width,animals=read(KB/"animals.bin")
assert len(animals)==source["packed_count"],"Source snapshot does not match input"
assert len({r[0] for r in animals})==len(animals)
object_names=[f for f in manifest["groups"]["object"] if f!="curated-extra.bin"]
object_ids=set()
for f in manifest["groups"]["object"]:
    w,rows=read(KB/f)
    assert w==width
    object_ids.update(r[0] for r in rows if getbit(r,"object")==2)
kept=[];moved=[];extra_facts={};stats=collections.Counter()
for row in animals:
    ident,en,blob,flagpos,attrpos=row
    tags=set(members.get(ident,[]))
    trusted=ident in curated_ids or en.casefold().strip() in curated_animals or ident in {"Q144","Q146"}
    if tags & {"plant","fungus"}:
        assert "animalia" not in tags and len(tags&{"plant","fungus"})==1,ident
        kind=next(iter(tags&{"plant","fungus"}))
        # Keep names, aliases, popularity and licensed images. Old animal
        # attributes must not leak into a new non-animal object.
        blob[attrpos:attrpos+width]=bytes(width)
        for q,val in {"object":2,"animal":1,"real":1,"fictional":1,"named":1,"adult_ent":1}.items():
            setbit(row,q,val)
        extra_facts[ident]=kind
        stats["reclassified_"+kind]+=1
        if ident not in object_ids:
            moved.append(row);object_ids.add(ident)
        else:stats["already_present_in_object"]+=1
        continue
    if "animalia" in tags:
        stats["confirmed_animal"]+=1
        if "bird" in tags:tags.discard("reptile")
        hits=tags.intersection(CLASSES+EXTRA)
        if len(hits)==1:
            kind=next(iter(hits))
            for q in CLASSES:setbit(row,q,2 if q==kind else 1)
            if kind in EXTRA:extra_facts[ident]=kind
        elif not trusted:
            for q in CLASSES:setbit(row,q,0)
            stats["animal_class_unresolved"]+=1
        # The former harvester incorrectly marked ALL birds as flyers.
        # Preserve independently curated values, not blanket assumptions.
        if "bird" in tags and not trusted:setbit(row,"can_fly",0)
    elif trusted:
        stats["unmatched_curated_retained"]+=1
    else:
        # Unmatched source is not proof the entity is an animal.
        # Keep its ID visible to the owner, exclude it from guesses.
        blob[flagpos]|=4
        stats["unmatched_quarantined"]+=1
    hits=[q for q in CLASSES if getbit(row,q)==2]
    if len(hits)>1:
        if set(hits)=={"bird","reptile"}:setbit(row,"reptile",1)
        else:
            for q in CLASSES:setbit(row,q,0)
    kept.append(row)
assert stats["reclassified_plant"]==4094 and stats["reclassified_fungus"]==457
assert len(kept)+len(moved)+stats["already_present_in_object"]==len(animals)
assert all(sum(getbit(r,q)==2 for q in CLASSES)<=1 for r in kept)
assert all(getbit(r,"animal")==2 for r in kept)
assert all(getbit(r,"object")==2 and getbit(r,"animal")==1 for r in moved)
write(KB/"animals.bin",width,kept)
# Dedicated small shard, no change to other object records.
name="objects-nature.bin"
write(KB/name,width,moved)
if name not in manifest["shards"]:manifest["shards"].append(name)
if name not in manifest["groups"]["object"]:manifest["groups"]["object"].append(name)
manifest["counts"]["animal"]-=4551
manifest["counts"]["object"]+=len(moved)
manifest["total"]-=stats["already_present_in_object"]
manifest["sources"].append("Taxonomy reconciliation: Wikidata P171 via QLever, 2026-11-29; source audit run 46278088300")
manifest["taxonomyReconciliation"]={**stats,"moved_into_new_shard":len(moved),"retained_animal_rows":len(kept),"source_run":46278088300}
MANIFEST.write_text(json.dumps(manifest,ensure_ascii=False,separators=(",",":"))+"\n")
# These positive, mutually exclusive classes are question-bank extensions;
# absent source facts stay unknown. Keep the original packed bit width.
(ROOT/"source-taxonomy-facts.js").write_text("// Generated from verified Wikidata taxonomic ancestry; see source run 46278088300.\nexport const SOURCE_TAXONOMY = Object.freeze("+json.dumps(extra_facts,sort_keys=True,separators=(",",":"))+");\n")
print("PACKED_TAXONOMY_REPAIR",json.dumps(manifest["taxonomyReconciliation"],sort_keys=True))
