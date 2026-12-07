/* Board-syllabus subject map for school levels (NCTB, 2012-curriculum books
   in use again from 2025). Every school-level question and note passes through
   subjectFor(): it returns the subject name a student of that class and group
   actually studies, or null when that group does not study the subject.

   SSC (9-10)  all groups: বাংলা, ইংরেজি, গণিত, তথ্য ও যোগাযোগ প্রযুক্তি, ধর্ম
               science   : পদার্থবিজ্ঞান, রসায়ন, জীববিজ্ঞান, উচ্চতর গণিত, বাংলাদেশ ও বিশ্বপরিচয়
               commerce  : হিসাববিজ্ঞান, ফিন্যান্স ও ব্যাংকিং, ব্যবসায় উদ্যোগ, বিজ্ঞান
               arts      : বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা, ভূগোল ও পরিবেশ,
                           পৌরনীতি ও নাগরিকতা, অর্থনীতি, বিজ্ঞান
   HSC (11-12) all groups: বাংলা, ইংরেজি, তথ্য ও যোগাযোগ প্রযুক্তি
               science   : পদার্থবিজ্ঞান, রসায়ন, জীববিজ্ঞান, উচ্চতর গণিত
               commerce  : হিসাববিজ্ঞান, ব্যবসায় সংগঠন ও ব্যবস্থাপনা,
                           ফিন্যান্স, ব্যাংকিং ও বিমা, অর্থনীতি
               arts      : ইতিহাস, পৌরনীতি ও সুশাসন, অর্থনীতি, ভূগোল, যুক্তিবিদ্যা
   Classes 6-8 have no groups; বাংলাদেশ ও বিশ্বপরিচয় and বিজ্ঞান are for everyone. */
export const RELIGION="ইসলাম ও নৈতিক শিক্ষা";
export const ENGLISH_GRAMMAR="ইংরেজি ২য় পত্র";
const SSC_RENAME={"ইতিহাস":"বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা","ভূগোল":"ভূগোল ও পরিবেশ",
  "পৌরনীতি ও সুশাসন":"পৌরনীতি ও নাগরিকতা","ব্যবসায় সংগঠন":"ব্যবসায় উদ্যোগ","সাধারণ বিজ্ঞান":"বিজ্ঞান"};
const HSC_RENAME={"গণিত":"উচ্চতর গণিত","ব্যবসায় সংগঠন":"ব্যবসায় সংগঠন ও ব্যবস্থাপনা",
  "ফিন্যান্স ও ব্যাংকিং":"ফিন্যান্স, ব্যাংকিং ও বিমা","ভূগোল ও পরিবেশ":"ভূগোল"};
const SSC={
  common:["বাংলা","ইংরেজি ১ম পত্র",ENGLISH_GRAMMAR,"গণিত","তথ্য ও যোগাযোগ প্রযুক্তি",RELIGION],
  science:["পদার্থবিজ্ঞান","রসায়ন","জীববিজ্ঞান","উচ্চতর গণিত","বাংলাদেশ ও বিশ্বপরিচয়"],
  commerce:["হিসাববিজ্ঞান","ফিন্যান্স ও ব্যাংকিং","ব্যবসায় উদ্যোগ","বিজ্ঞান"],
  arts:["বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা","ভূগোল ও পরিবেশ","পৌরনীতি ও নাগরিকতা","অর্থনীতি","বিজ্ঞান"]
};
const HSC={
  common:["বাংলা","ইংরেজি ১ম পত্র",ENGLISH_GRAMMAR,"তথ্য ও যোগাযোগ প্রযুক্তি"],
  science:["পদার্থবিজ্ঞান","রসায়ন","জীববিজ্ঞান","উচ্চতর গণিত"],
  commerce:["হিসাববিজ্ঞান","ব্যবসায় সংগঠন ও ব্যবস্থাপনা","ফিন্যান্স, ব্যাংকিং ও বিমা","অর্থনীতি"],
  arts:["ইতিহাস","পৌরনীতি ও সুশাসন","অর্থনীতি","ভূগোল","যুক্তিবিদ্যা"]
};
const JUNIOR=["বাংলা","ইংরেজি ১ম পত্র",ENGLISH_GRAMMAR,"গণিত","বিজ্ঞান","বাংলাদেশ ও বিশ্বপরিচয়","তথ্য ও যোগাযোগ প্রযুক্তি",RELIGION];
const SCHOOL=new Set(["6","7","8","9","10","11","12"]);
export function isSchoolLevel(level){return SCHOOL.has(String(level))}
/* Returns the syllabus name of subject for this class/group, or null. */
/* Bangla য় can be stored precomposed (U+09DF) or as য + nukta; banks use both,
   so names are compared in NFC and the syllabus spelling below is returned. */
const key=s=>String(s||"").normalize("NFC");
const CANON=new Map();
for(const name of [...JUNIOR,...Object.values(SSC).flat(),...Object.values(HSC).flat(),
  ...Object.keys(SSC_RENAME),...Object.keys(HSC_RENAME),"ইংরেজি","সাধারণ বিজ্ঞান"])CANON.set(key(name),name);
export function subjectFor(level,stream,subject){
  level=String(level);
  if(!SCHOOL.has(level))return subject;
  subject=CANON.get(key(subject))||subject;
  // "ইংরেজি" in the school banks is grammar and usage, i.e. the second paper.
  if(subject==="ইংরেজি")subject=ENGLISH_GRAMMAR;
  if(["6","7","8"].includes(level)){
    if(subject==="সাধারণ বিজ্ঞান")subject="বিজ্ঞান";
    return JUNIOR.includes(subject)?subject:null;
  }
  const ssc=["9","10"].includes(level);
  const name=(ssc?SSC_RENAME:HSC_RENAME)[subject]||subject;
  const table=ssc?SSC:HSC;
  if(table.common.includes(name))return name;
  return table[stream]?.includes(name)?name:null;
}
export function subjectsFor(level,stream){
  level=String(level);
  if(["6","7","8"].includes(level))return JUNIOR.slice();
  const table=["9","10"].includes(level)?SSC:["11","12"].includes(level)?HSC:null;
  return table&&table[stream]?table.common.concat(table[stream]):[];
}
/* Apply to a list of questions or notes: rename, and drop rows the group does not study. */
export function mapSubjects(level,stream,rows){
  if(!SCHOOL.has(String(level)))return rows;
  const out=[];
  for(const row of rows){
    const subject=subjectFor(level,stream,row.subject);
    if(subject)out.push(subject===row.subject?row:{...row,subject});
  }
  return out;
}
