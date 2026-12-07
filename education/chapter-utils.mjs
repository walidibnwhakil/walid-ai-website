import {GUIDED_WORKED_EXAMPLES} from "./curated-worked-examples.mjs";
/* Supplementary subject-and-chapter preparation. These are original practice
   explanations, NOT official or exhaustive NCTB textbook chapter transcripts. */
export function rowGroup(level,stream,chapter,body){
  return body.trim().split("\n").map((line,index)=>{
    const fields=line.split("|").map(v=>v.trim());
    if(fields.length!==7||fields.some(x=>!x))throw Error("Invalid "+level+"/"+chapter+" line "+index);
    const [subject,q,correct,d1,d2,d3,why]=fields;
    if(new Set([correct,d1,d2,d3]).size!==4)throw Error("Duplicate choices "+level+"/"+q);
    return {level:String(level),stream:stream||null,chapter,subject,q,correct,wrong:[d1,d2,d3],why};
  });
}
export function makeQuestion(row,index){
  const slot=(index+row.q.length)%4,options=row.wrong.slice();
  options.splice(slot,0,row.correct);
  return {id:"chapter-"+row.level+"-"+(row.stream||"common")+"-"+index,
    grade:Number(row.level)||null,stream:row.stream||null,subject:row.subject,chapter:row.chapter,
    q:row.q,answer:slot,options,why:row.why};
}
/* Authored lesson text for each chapter row and an introduction for each
   chapter group, loaded with the study notes (chapter-lessons.json). */
const AUTHORED={rows:{},groups:{}};
export function registerChapterLessons(data){
  if(data&&typeof data==="object"){AUTHORED.rows=data.rows||{};AUTHORED.groups=data.groups||{}}
}
export const rowKey=row=>[row.level,row.stream||"common",row.q].join("|");
export const groupKey=row=>[row.level,row.stream||"common",row.chapter,row.subject].join("|");
const BN="০১২৩৪৫৬৭৮৯";
const bnNum=v=>String(v).replace(/[0-9]/g,d=>BN[d]);
const numbered=list=>list.map((s,i)=>bnNum(i+1)+") "+s).join("\n");
const optionLine=row=>{const q=makeQuestion(row,0);return q.options.map((o,i)=>"কখগঘ"[i]+") "+o).join("  ")};
const statement=row=>row.why.includes(row.correct)?row.why:row.correct+" — "+row.why;
export function lessonTitle(row){return AUTHORED.rows[rowKey(row)]?.t||row.q.replace(/[?？]$/,"")}
export function makeLesson(row,index){
  const a=AUTHORED.rows[rowKey(row)];
  const lesson={id:"lesson-"+row.level+"-"+(row.stream||"common")+"-"+index,
    scope:String(row.level),stream:row.stream||null,subject:row.subject,chapter:row.chapter,
    title:row.chapter+" — "+lessonTitle(row),
    concept:statement(row),
    explanation:a&&a.x?a.x:row.why,
    example:"প্রশ্ন: "+row.q+"\nবিকল্প: "+optionLine(row)+"\nসমাধান: "+row.why+" তাই সঠিক উত্তর ‘"+row.correct+"’।",
    steps:a&&Array.isArray(a.s)&&a.s.length?numbered(a.s):numbered(["প্রশ্নে কী জানতে চাওয়া হয়েছে তা চিহ্নিত করুন: "+row.q,"মূল তথ্যটি মনে করুন: "+row.why,"বিকল্পগুলোর মধ্যে ‘"+row.correct+"’ এই তথ্যের সঙ্গে মেলে; ‘"+row.wrong[0]+"’ মেলে না।"]),
    practice:a&&a.p?a.p:row.q,
    solution:a&&a.a?a.a:row.correct+"। "+row.why,
    authored:Boolean(a&&a.x&&a.s&&a.p&&a.a)};
  const guided=GUIDED_WORKED_EXAMPLES[row.q];
  return guided?{...lesson,...guided,authored:true}:lesson;
}

/* One review lesson per chapter and subject: key points, an introduction,
   a worked example, self-check prompts and a short test of the chapter. */
function overviewTitle(chapter,subject){
  const ch=String(chapter||"").trim(), sub=String(subject||"").trim();
  const tail=": অধ্যায় পুনরালোচনা";
  if(!sub || ch===sub || ch.startsWith(sub+" — ")) return ch+tail;
  return ch+" — "+sub+tail;
}
export function makeChapterOverviews(rows){
  const grouped=new Map();
  for(const row of rows){
    const key=[row.level,row.stream||"common",row.chapter,row.subject].join("::");
    if(!grouped.has(key))grouped.set(key,[]);
    grouped.get(key).push(row);
  }
  return [...grouped.entries()].map(([key,items],index)=>{
    const first=items[0],test=(items.length>1?items.slice(1):items).slice(0,6);
    const intro=AUTHORED.groups[groupKey(first)];
    return {
      id:"overview-"+index+"-"+key,scope:first.level,stream:first.stream,subject:first.subject,
      chapter:first.chapter,title:overviewTitle(first.chapter,first.subject),
      concept:numbered(items.map(item=>statement(item))),
      explanation:intro||items.map(item=>item.why).join(" "),
      example:"প্রশ্ন: "+first.q+"\nবিকল্প: "+optionLine(first)+"\nসমাধান: "+first.why+" তাই সঠিক উত্তর ‘"+first.correct+"’।",
      steps:numbered(items.map(item=>"‘"+lessonTitle(item)+"’ — উত্তর না দেখে বলুন: "+item.q)),
      practice:test.map((item,i)=>bnNum(i+1)+". "+item.q+"\n   "+optionLine(item)).join("\n"),
      solution:test.map((item,i)=>bnNum(i+1)+". "+item.correct+" — "+item.why).join("\n")
    };
  });
}
