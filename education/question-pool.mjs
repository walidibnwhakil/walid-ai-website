/* Pure quiz-pool builder (no DOM), shared by the page and the repeat-attempt tests. */
import {createExamExtras} from "./question-content.mjs";
import {isAllowedSubject,createWorkedPractice} from "./extended-practice.mjs";
import {makeQuestion} from "./chapter-utils.mjs?v=20261203-edu-steps";
import {SCHOOL_ROWS} from "./grade-chapters.mjs";
import {BCS_ROWS} from "./bcs-chapters.mjs";
import {ADMISSION_ROWS} from "./admission-chapters.mjs";
import {createSkillPractice} from "./skill-practice.mjs";
import {createFactQuestions} from "./factual-bank.mjs";
import {mapSubjects} from "./subject-map.mjs?v=20261207-edu";
import {authoredSchoolQuestions} from "./school-bank.mjs?v=20261207-arts";
const normalized=(q,id,subject)=>({id:String(id),q:q.q,grade:q.grade,subject:subject||q.subject,
    options:q.options.map(String),answer:q.answer,why:q.why||"সংশ্লিষ্ট পাঠের ব্যাখ্যা পর্যালোচনা করুন।"});

export function chapterRowsFor(level,stream){
  const rows=level==="bcs"?BCS_ROWS:level==="admission"?ADMISSION_ROWS:SCHOOL_ROWS;
  return rows.filter(row=>row.level===level&&(!row.stream||row.stream===stream));
}
function chapterQuestions(level,stream){
  return chapterRowsFor(level,stream).map((row,i)=>makeQuestion(row,i));
}
export function questionPool(level,stream,questions){
  if(["6","7","8"].includes(level))
    return mapSubjects(level,stream,questions.filter(q=>q.grade===Number(level)).map(q=>normalized(q,"base-"+q.id))
      .concat(chapterQuestions(level,stream),createWorkedPractice(level,null,160),createSkillPractice(level,stream),
        authoredSchoolQuestions(level,stream)));
  if(["9","10","11","12"].includes(level)){
    const base=questions.filter(q=>q.grade===Number(level)&&isAllowedSubject(level,stream,q.subject))
      .map(q=>normalized(q,"base-"+q.id));
    return mapSubjects(level,stream,base.concat(chapterQuestions(level,stream),createWorkedPractice(level,stream,160),
      createSkillPractice(level,stream),authoredSchoolQuestions(level,stream)));
  }
  if(level==="admission"){
    const common=new Set(["বাংলা","ইংরেজি","বাংলাদেশ ও বিশ্বপরিচয়","তথ্য ও যোগাযোগ প্রযুক্তি"]);
    const base=questions.filter(q=>(q.grade===11||q.grade===12)&&
      (common.has(q.subject)||(stream==="science"&&["গণিত","পদার্থবিজ্ঞান","রসায়ন","জীববিজ্ঞান","বিজ্ঞান"].includes(q.subject))||
      (stream==="commerce"&&["হিসাববিজ্ঞান","ফিন্যান্স ও ব্যাংকিং","ব্যবসায় সংগঠন","অর্থনীতি"].includes(q.subject))||
      (stream==="arts"&&["ইতিহাস","পৌরনীতি ও সুশাসন","ভূগোল","যুক্তিবিদ্যা","অর্থনীতি"].includes(q.subject))))
      .map(q=>normalized(q,"admission-"+q.id,({
        গণিত:"গণিত ও যুক্তি",পদার্থবিজ্ঞান:"পদার্থবিজ্ঞান",রসায়ন:"রসায়ন",জীববিজ্ঞান:"জীববিজ্ঞান",বিজ্ঞান:"সাধারণ বিজ্ঞান",
        "বাংলাদেশ ও বিশ্বপরিচয়":"সাধারণ জ্ঞান"
      })[q.subject]||q.subject));
    return base.concat(chapterQuestions(level,stream),createWorkedPractice(level,stream,170),createSkillPractice(level,stream));
  }
  if(level==="bcs"){
    const general={বাংলা:"বাংলা ভাষা ও সাহিত্য",ইংরেজি:"ইংরেজি ভাষা ও সাহিত্য",
      গণিত:"গাণিতিক যুক্তি",বিজ্ঞান:"সাধারণ বিজ্ঞান",পদার্থবিজ্ঞান:"সাধারণ বিজ্ঞান",রসায়ন:"সাধারণ বিজ্ঞান",জীববিজ্ঞান:"সাধারণ বিজ্ঞান",
      "বাংলাদেশ ও বিশ্বপরিচয়":"বাংলাদেশ বিষয়াবলি",
      "তথ্য ও যোগাযোগ প্রযুক্তি":"কম্পিউটার ও তথ্যপ্রযুক্তি",
      ভূগোল:"ভূগোল ও পরিবেশ","পৌরনীতি ও সুশাসন":"বাংলাদেশ বিষয়াবলি",অর্থনীতি:"বাংলাদেশ বিষয়াবলি"};
    return questions.filter(q=>q.grade>=9&&q.grade<=12&&general[q.subject])
      .map(q=>normalized(q,"bcs-"+q.id,general[q.subject]))
      .concat(questions.filter(q=>q.scope==="bcs").map(q=>normalized(q,"bcs-"+q.id)))
      .concat(chapterQuestions(level,stream),createExamExtras(),createFactQuestions(level),createWorkedPractice(level,null,180),createSkillPractice(level,stream));
  }
  return [];
}
