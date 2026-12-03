import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {auditQuestion} from "../sections/education/question-content.mjs";
import {questionPool} from "../sections/education/question-pool.mjs";
import {selectQuestions,selectBcsQuestions,updatedHistory,distinct} from "../sections/education/quiz-selection.mjs";
const questions=JSON.parse(await readFile(new URL("../sections/education/questions.json",import.meta.url),"utf8")).questions;
const authored=questions.filter(q=>String(q.id).startsWith("r4-"));
const scopes=[["6",null],["7",null],["8",null],["bcs",null]];
for(const g of ["9","10","11","12","admission"])for(const s of ["science","commerce","arts"])scopes.push([g,s]);
const key=s=>s.replace(/[‘’"']/g,"").trim().replace(/\s+/g," ").replace(/[?？।.]$/,"").toLocaleLowerCase();
function rng(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}

test("authored concept batch is large, unique and explained",()=>{
  assert(authored.length>=600,"expected a substantial authored batch, got "+authored.length);
  const others=new Set(questions.filter(q=>!String(q.id).startsWith("r4-")).map(q=>key(q.q)));
  const own=new Set();
  for(const q of authored){
    assert(auditQuestion(q),q.id);
    const k=key(q.q);
    assert(!others.has(k),"duplicates an existing stem: "+q.q);
    assert(!own.has(k),"duplicated inside batch: "+q.q);own.add(k);
    assert(q.why.length>=40,"explanation too thin: "+q.id);
    assert(!/[\u09AF\u09A1\u09A2]\u09BC/.test(q.q+q.options.join("")+q.why),"use precomposed য়/ড়/ঢ়: "+q.id);
    if(q.subject!=="ইংরেজি"&&!/[A-Za-z]/.test(q.q+q.options[q.answer]))
      assert(!/[0-9]/.test(q.q+q.options.join("")+q.why),"Bengali text must use Bengali digits: "+q.id);
  }
  const slots=[0,1,2,3].map(i=>authored.filter(q=>q.answer===i).length);
  assert(Math.min(...slots)>authored.length*0.18,"answer positions should be balanced: "+slots);
});

test("every authored row is reachable from at least one quiz scope",()=>{
  const reach=new Set();
  for(const [l,s] of scopes)for(const q of questionPool(l,s,questions))if(/r4-/.test(q.id))reach.add(q.id.replace(/^(base|admission|bcs)-/,""));
  const missing=authored.filter(q=>!reach.has(String(q.id)));
  assert.equal(missing.length,0,"unreachable: "+missing.slice(0,5).map(q=>q.id+" "+q.subject).join(", "));
  const bcs=questionPool("bcs",null,questions).filter(q=>/^bcs-r4-bcs-/.test(q.id));
  assert(bcs.length>=100);
});

test("repeat attempts: unseen concepts first, generated variants capped",()=>{
  for(const [l,s] of scopes){
    if(l==="bcs")continue;
    const pool=questionPool(l,s,questions).filter(auditQuestion);
    const concepts=distinct(pool).filter(q=>!q.generated).length;
    let history=[];const seen=new Set();const r=rng(7);let served=0;
    for(let round=0;round<6;round++){
      const paper=selectQuestions(pool,20,history,r);
      assert.equal(new Set(paper.map(q=>q.id)).size,20);
      const gen=paper.filter(q=>q.generated);
      assert(gen.length<=3,`${l}:${s} round ${round} has ${gen.length} generated items`);
      const fam={};for(const q of gen){const f=q.family||q.topic;fam[f]=(fam[f]||0)+1}
      assert(Object.values(fam).every(n=>n<=1),"one variant per family per short paper");
      const repeats=paper.filter(q=>!q.generated&&seen.has(key(q.q))).length;
      if(served+20<=concepts*0.9)assert.equal(repeats,0,`${l}:${s} round ${round} repeated concepts while unseen remain`);
      for(const q of paper)seen.add(key(q.q));served+=paper.length-gen.length;
      history=updatedHistory(pool,20,history,paper);
    }
    let h=[];const r2=rng(11);
    for(let round=0;round<2;round++){
      const paper=selectQuestions(pool,100,h,r2);
      assert(paper.filter(q=>q.generated).length<=30,`${l}:${s} 100-question paper exceeds variant cap`);
      h=updatedHistory(pool,100,h,paper);
    }
  }
});

test("BCS repeat papers stay mostly authored and avoid repeats for four attempts",()=>{
  const pool=questionPool("bcs",null,questions).filter(auditQuestion);
  let history=[];const seen=new Set();const r=rng(5);
  for(let round=0;round<4;round++){
    const paper=selectBcsQuestions(pool,100,history,r);
    assert.equal(paper.length,100);
    assert(paper.filter(q=>q.generated).length<=5);
    assert.equal(paper.filter(q=>!q.generated&&seen.has(key(q.q))).length,0,"round "+round);
    for(const q of paper)seen.add(key(q.q));
    history=updatedHistory(pool,100,history,paper);
  }
});
