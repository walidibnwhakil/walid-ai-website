import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { answer, createState, decide, rejectIndex } from "./engine.js";
import { loadManifest, loadShards, appendShard, poolFromEntries } from "./kb.js";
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
