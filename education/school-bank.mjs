/* Authored school MCQs and notes added in December 2026.
   Each bank line is: question|correct answer|wrong|wrong|wrong|explanation
   scope "jr" serves classes 6-8, "ssc" serves classes 9 and 10 (same board textbooks), "hsc" serves 11
   and 12, and a class number serves only that class. Subjects are syllabus
   names; subject-map.mjs keeps each one inside the right group. */
import {SSC_SCIENCE} from "./bank-ssc-science.mjs?v=20261207-edu";
import {SSC_GROUPS} from "./bank-ssc-groups.mjs?v=20261207-edu";
import {HSC_BANK} from "./bank-hsc.mjs?v=20261207-edu";
import {HSC_BANK_2} from "./bank-hsc-2.mjs?v=20261207-edu";
import {HSC_BANK_3} from "./bank-hsc-3.mjs?v=20261207-edu";
import {ARTS_BANK} from "./bank-arts.mjs?v=20261207-arts";
import {RELIGION_BANK,RELIGION_NOTES} from "./bank-religion.mjs?v=20261207-edu";
import {SCHOOL_NOTES} from "./bank-school-notes.mjs?v=20261207-edu";

const BANKS=[...SSC_SCIENCE,...SSC_GROUPS,...HSC_BANK,...HSC_BANK_2,...HSC_BANK_3,...ARTS_BANK,...RELIGION_BANK];
const scopeLevels=scope=>scope==="jr"?["6","7","8"]:scope==="ssc"?["9","10"]:scope==="hsc"?["11","12"]:[String(scope)];
function hash(text){let h=2166136261;for(const ch of text){h^=ch.codePointAt(0);h=Math.imul(h,16777619)}return h>>>0}

export function parseBank(block){
  return block.text.trim().split("\n").map(line=>line.trim()).filter(Boolean).map(line=>{
    const parts=line.split("|").map(s=>s.trim());
    if(parts.length!==6)throw Error("Bad bank line ("+block.subject+"): "+line);
    const [q,correct,...rest]=parts;
    return {q,correct,wrong:rest.slice(0,3),why:rest[3]};
  });
}
let cache=null;
function allRows(){
  if(cache)return cache;
  cache=[];
  for(const block of BANKS){
    parseBank(block).forEach((row,i)=>cache.push({...row,scope:block.scope,subject:block.subject,
      key:block.scope+"|"+block.subject+"|"+i}));
  }
  return cache;
}
export function bankRows(){return allRows()}
export function authoredSchoolQuestions(level,stream){
  level=String(level);
  return allRows().filter(r=>scopeLevels(r.scope).includes(level)).map(r=>{
    const slot=hash(r.q)%4,options=r.wrong.slice();
    options.splice(slot,0,r.correct);
    return {id:"school-"+level+"-"+hash(r.key+"|"+r.q).toString(36),grade:Number(level),
      subject:r.subject,q:r.q,options,answer:slot,why:r.why};
  });
}
export function authoredSchoolNotes(level){
  level=String(level);
  return [...SCHOOL_NOTES,...RELIGION_NOTES].filter(n=>scopeLevels(n.scope).includes(level))
    .map((n,i)=>({id:"school-note-"+level+"-"+hash(n.subject+n.title).toString(36),scope:level,...n}));
}
/* Answer positions change on every attempt. Options that refer to each other
   (“সবগুলো”, “i ও ii”, “উভয়”) keep their printed order. */
const FIXED=/সবগুলো|সবকটি|কোনোটিই নয়|কোনটিই নয়|উভয়|ওপরের|উপরের|all of|none of|both|^\s*(i|ii|iii|iv)(\s*(ও|,)\s*(i|ii|iii|iv))*\s*$/i;
export function shuffleOptions(q,rand=Math.random){
  if(!q||q.options.length!==4||q.options.some(o=>FIXED.test(String(o))))return q;
  const order=[0,1,2,3];
  for(let i=3;i>0;i--){const j=Math.floor(rand()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
  return {...q,options:order.map(i=>q.options[i]),answer:order.indexOf(q.answer)};
}
