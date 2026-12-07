import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {subjectFor,subjectsFor} from "../sections/education/subject-map.mjs";
import {bankRows,authoredSchoolQuestions,authoredSchoolNotes,shuffleOptions} from "../sections/education/school-bank.mjs";
import {questionPool} from "../sections/education/question-pool.mjs";
import {auditQuestion} from "../sections/education/question-content.mjs";
import {selectQuestions,updatedHistory} from "../sections/education/quiz-selection.mjs";

const n=s=>s==null?s:String(s).normalize("NFC");
const sf=(...a)=>n(subjectFor(...a));
const bank=JSON.parse(await readFile(new URL("../sections/education/questions.json",import.meta.url),"utf8")).questions;

test("each class and group sees only the subjects of its board syllabus",()=>{
  assert.equal(sf("9","science","বিজ্ঞান"),null,"SSC science group does not study general science");
  assert.equal(sf("9","arts","বিজ্ঞান"),n("বিজ্ঞান"));
  assert.equal(sf("10","commerce","বিজ্ঞান"),n("বিজ্ঞান"));
  assert.equal(sf("10","science","বাংলাদেশ ও বিশ্বপরিচয়"),n("বাংলাদেশ ও বিশ্বপরিচয়"));
  assert.equal(sf("10","arts","বাংলাদেশ ও বিশ্বপরিচয়"),null);
  assert.equal(sf("9","arts","যুক্তিবিদ্যা"),null,"logic is an HSC subject");
  assert.equal(sf("12","science","গণিত"),n("উচ্চতর গণিত"));
  assert.equal(sf("12","science","বিজ্ঞান"),null);
  assert.equal(sf("11","arts","গণিত"),null);
  assert.equal(sf("9","commerce","ব্যবসায় সংগঠন"),n("ব্যবসায় উদ্যোগ"));
  assert.equal(sf("6",null,"ইংরেজি"),n("ইংরেজি ২য় পত্র"));
  for(const level of ["6","9","10"])
    assert(subjectsFor(level,"arts").map(n).includes(n("ইসলাম ও নৈতিক শিক্ষা")),level+" religion");
});

test("every school pool only contains syllabus subjects",()=>{
  for(const level of ["6","7","8","9","10","11","12"])
    for(const stream of Number(level)>=9?["science","commerce","arts"]:[null]){
      const allowed=new Set(subjectsFor(level,stream).map(n));
      for(const q of questionPool(level,stream,bank))assert(allowed.has(n(q.subject)),level+" "+stream+" "+q.subject);
    }
});

test("added MCQs are well formed and unique",()=>{
  const rows=bankRows();
  assert(rows.length>=900,"added MCQ bank present");
  assert.equal(new Set(rows.map(r=>r.q)).size,rows.length,"no repeated question text");
  for(const r of rows){
    assert.equal(new Set([r.correct,...r.wrong]).size,4,r.q);
    assert(r.why&&r.why.length>8,r.q);
  }
  for(const level of ["6","9","11"])
    assert(authoredSchoolQuestions(level,"science").every(auditQuestion));
  assert(authoredSchoolNotes("9").every(n=>n.title&&n.concept&&n.example&&n.steps&&n.solution));
});

test("answer positions are reshuffled but the answer stays correct",()=>{
  const q={id:"x",q:"?",subject:"গণিত",options:["ক","খ","গ","ঘ"],answer:2,why:"."};
  const seen=new Set();
  for(let i=0;i<40;i++){const s=shuffleOptions(q);assert.equal(s.options[s.answer],"গ");seen.add(s.answer)}
  assert(seen.size>1,"position should change between attempts");
  const fixed={...q,options:["i ও ii","i ও iii","ii ও iii","i, ii ও iii"].map(n)};
  assert.deepEqual(shuffleOptions(fixed),fixed,"combination options keep their order");
});

test("repeat 100-question attempts show no repeated question for several attempts",()=>{
  let seed=7;const rand=()=>((seed=(seed*1103515245+12345)%2147483648)/2147483648);
  for(const [level,stream,minimum] of [["6",null,5],["9","science",7],["9","commerce",5],["10","arts",5],["11","commerce",4],["12","arts",4]]){
    const pool=questionPool(level,stream,bank).filter(auditQuestion);
    let history=[];const shown=new Set();
    for(let attempt=1;attempt<=minimum;attempt++){
      const paper=selectQuestions(pool,100,history,rand);
      for(const q of paper)assert(!shown.has(q.q),level+" "+stream+" attempt "+attempt+" repeated: "+q.q);
      paper.forEach(q=>shown.add(q.q));
      history=updatedHistory(pool,100,history,paper);
    }
  }
});
