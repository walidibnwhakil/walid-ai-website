import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { answer, createState, decide, rejectIndex } from "./engine.js";
import { loadManifest, loadShards, appendShard, poolFromEntries, decodeShard, normalizeAnimalTaxonomy } from "./kb.js";
import { EXTRA_HYPOTHESIS_ENTRIES } from "./hypothesis-facts.js";
import { RECOGNITION_ANIMALS } from "./recognition-facts.js";

// Use real shipped animal shards and the same runtime overlays as the UI.
// The snake answers below are independent of the engine's factBit scoring.
test("packed casebook identifies generic snake without premature defeat", async () => {
  const oldFetch=globalThis.fetch;
  globalThis.fetch=async (url)=>{
    const file=String(url).split("?")[0];
    return new Response(readFileSync(new URL(file,import.meta.url)));
  };
  try {
    const manifest=await loadManifest("./kb");
    let pool=await loadShards("./kb",manifest,manifest.groups.animal);
    const extra=[...EXTRA_HYPOTHESIS_ENTRIES.animal,...RECOGNITION_ANIMALS]
      .filter(row=>!pool.ids.includes(row.id));
    pool=appendShard(pool,poolFromEntries(manifest.questions,extra));
    const state=createState(pool,{category:"animal",opening:"real",minQuestionsBeforeGuess:10});
    const known={
      mammal:"no",bird:"no",fish:"no",reptile:"yes",insect:"no",
      pet:"probably_not",wild:"yes",farm:"no",can_fly:"no",
      is_cat:"no",is_dog:"no",is_mouse:"no",
      animal_long_limbless_body:"yes",animal_dry_scales:"yes",
      animal_hard_shell:"no",animal_swallow_whole:"yes",
      animal_visits_flowers:"no",animal_patterned_wings:"no",
      animal_makes_honey:"no",animal_pollen_baskets:"no",
    };
    const asked=new Set(),trace=[];
    for(let turn=0;turn<90;turn++){
      const d=decide(state);
      if(d.type==="guess"){
        assert.ok(state.answers.length>=10,JSON.stringify(trace));
        const name=pool.ens[d.index];
        trace.push({guess:name});
        if(/^snake$/i.test(name)){
          assert.ok(asked.has("animal_long_limbless_body")&&asked.has("animal_dry_scales"),JSON.stringify(trace));
          return;
        }
        rejectIndex(state,d.index);
        continue;
      }
      assert.equal(d.type,"ask",JSON.stringify(trace));
      assert.ok(!asked.has(d.qid),"duplicate question: "+d.qid);
      const q=pool.questions[pool.qIndex.get(d.qid)];
      assert.ok(q.en&&q.bn,"missing bilingual question "+d.qid);
      asked.add(d.qid);
      const value=known[d.qid]||"unknown";
      trace.push([d.qid,value]);
      answer(state,d.qid,value);
    }
    assert.fail(JSON.stringify(trace));
  } finally {globalThis.fetch=oldFetch;}
});

test("normalize the actual legacy animal corpus and count every repaired overlap",()=>{
  const manifest=JSON.parse(readFileSync(new URL("./kb/manifest.json",import.meta.url),"utf8"));
  const file=readFileSync(new URL("./kb/animals.bin",import.meta.url));
  const shard=decodeShard(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),manifest.questions);
  const groups=["mammal","bird","fish","reptile","insect"];
  const read=(i,id)=>{const qi=shard.qIndex.get(id);
    return (shard.attrs[i*shard.attrBytes+(qi>>2)]>>((qi&3)*2))&3;};
  let original=0;
  const combinations={};
  for(let i=0;i<shard.count;i++){
    const yes=groups.filter(id=>read(i,id)===2);
    if(yes.length>1){original++;const key=yes.join("+");combinations[key]=(combinations[key]||0)+1;}
  }
  // Before the binary repair this is 8868; after it the original count is zero.
  assert.ok(original===8868||original===0);
  const stats=normalizeAnimalTaxonomy(shard);
  assert.equal(stats.overlap,original);
  assert.equal(stats.birdReptile+stats.unresolved,original);
  let remaining=0,unknown=0;
  for(let i=0;i<shard.count;i++){
    const yes=groups.filter(id=>read(i,id)===2);
    if(yes.length>1)remaining++;
    if(groups.every(id=>read(i,id)===0))unknown++;
  }
  assert.equal(remaining,0);
  console.log("ANIMAL_TAXONOMY_AUDIT",JSON.stringify({combinations,...stats,remaining,unknown}));
});

test("source-reclassified nature records are in the Object shard, with bilingual taxonomy questions",async()=>{
  const raw=JSON.parse(readFileSync(new URL("./kb/manifest.json",import.meta.url),"utf8"));
  assert.equal(raw.taxonomyReconciliation.reclassified_plant,4094);
  assert.equal(raw.taxonomyReconciliation.reclassified_fungus,457);
  assert.equal(raw.counts.animal,15836);
  assert.ok(raw.groups.object.includes("objects-nature.bin"));
  const {TAXONOMY_QUESTIONS,sourceTaxonomyBit}=await import("./taxonomy-questions.js");
  assert.equal(TAXONOMY_QUESTIONS.length,18);
  assert.ok(TAXONOMY_QUESTIONS.every(q=>q.en&&q.bn));
  const {SOURCE_TAXONOMY}=await import("./source-taxonomy-facts.js");
  const file=readFileSync(new URL("./kb/objects-nature.bin",import.meta.url));
  const shard=decodeShard(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),raw.questions);
  assert.equal(shard.count,4551);
  const read=(i,id)=>{const qi=shard.qIndex.get(id);return (shard.attrs[i*shard.attrBytes+(qi>>2)]>>((qi&3)*2))&3;};
  for(let i=0;i<shard.count;i++){
    assert.equal(read(i,"object"),2);
    assert.equal(read(i,"animal"),1);
    assert.ok(["plant","fungus"].includes(SOURCE_TAXONOMY[shard.ids[i]]));
    assert.equal(sourceTaxonomyBit(shard.ids[i],SOURCE_TAXONOMY[shard.ids[i]]==="plant"?"obj_plant":"obj_fungus"),2);
  }
});


test("the 12 source-confirmed edible plants have their food attributes in the shipped binary",()=>{
  const manifest=JSON.parse(readFileSync(new URL("./kb/manifest.json",import.meta.url),"utf8"));
  const file=readFileSync(new URL("./kb/objects-nature.bin",import.meta.url));
  const shard=decodeShard(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),manifest.questions);
  const sourceIds=["Q23400","Q12104","Q38859","Q83124","Q227997","Q41611",
    "Q23425","Q43511","Q83193","Q80024","Q81464","Q37937"];
  assert.equal(shard.count,4551);
  for(const id of sourceIds){
    const i=shard.ids.indexOf(id);
    assert.ok(i>=0,id);
    const bit=qid=>{
      const qi=shard.qIndex.get(qid);
      return (shard.attrs[i*shard.attrBytes+(qi>>2)]>>((qi&3)*2))&3;
    };
    assert.equal(bit("food"),2,id);
    assert.equal(bit("object"),2,id);
    assert.equal(bit("animal"),1,id);
  }
});
