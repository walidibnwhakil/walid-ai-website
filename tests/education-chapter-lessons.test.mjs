import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {SCHOOL_ROWS} from "../sections/education/grade-chapters.mjs";
import {BCS_ROWS} from "../sections/education/bcs-chapters.mjs";
import {ADMISSION_ROWS} from "../sections/education/admission-chapters.mjs";
import {makeLesson,makeChapterOverviews,registerChapterLessons,rowKey,groupKey} from "../sections/education/chapter-utils.mjs";
const data=JSON.parse(await readFile(new URL("../sections/education/chapter-lessons.json",import.meta.url),"utf8"));
const ROWS=[...SCHOOL_ROWS,...ADMISSION_ROWS,...BCS_ROWS];
const STOCK=/বিষয়টির পরিভাষা, প্রয়োগ এবং কাছাকাছি ধারণার পার্থক্য|প্রতিটি ধারণার সংজ্ঞা, প্রয়োগ ও মূল পার্থক্য|বিষয়টির মূল তথ্য, সময়কাল/;
test("generating every chapter lesson and overview never throws, even before lessons load",()=>{
  assert.doesNotThrow(()=>{ROWS.forEach((r,i)=>makeLesson(r,i));makeChapterOverviews(ROWS)});
  registerChapterLessons(data);
  assert.doesNotThrow(()=>{ROWS.forEach((r,i)=>makeLesson(r,i));makeChapterOverviews(ROWS)});
});
test("every chapter row has a full authored lesson and every group an introduction",()=>{
  registerChapterLessons(data);
  const lessons=ROWS.map((r,i)=>makeLesson(r,i));
  const missing=lessons.filter(n=>!n.authored).map(n=>n.title);
  assert.deepEqual(missing,[],"rows without an authored lesson");
  for(const n of lessons){
    for(const k of ["concept","explanation","example","steps","practice","solution"])assert(n[k]&&n[k].trim(),n.title+" missing "+k);
    assert.match(n.steps,/১\)/,n.title);
    assert.notEqual(n.practice.trim(),n.example.trim(),n.title);
    assert.doesNotMatch([n.explanation,n.steps,n.solution].join("\n"),STOCK,n.title);
  }
  const groups=new Set(ROWS.map(groupKey));
  const noIntro=[...groups].filter(k=>!data.groups[k]);
  assert.deepEqual(noIntro,[],"groups without an introduction");
});
