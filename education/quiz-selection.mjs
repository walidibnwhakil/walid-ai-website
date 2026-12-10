/* Local-only variety control: store recently shown question identifiers by
   grade/group. No names, accounts, results or personal data are sent anywhere. */
export function shuffle(items,rand=Math.random){
  const a=items.slice();
  for(let i=a.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a;
}
export function distinct(pool){
  const seen=new Set();
  return pool.filter(q=>{
    const k=q.q.trim().replace(/\s+/g," ").toLocaleLowerCase();
    if(!k||seen.has(k))return false;
    seen.add(k);return true;
  });
}
function balanced(items,count,rand){
  const groups=new Map();
  for(const q of shuffle(items,rand)){
    if(!groups.has(q.subject))groups.set(q.subject,[]);
    groups.get(q.subject).push(q);
  }
  const subjects=shuffle([...groups.keys()],rand);
  const output=[];
  while(output.length<count){
    let progressed=false;
    for(const subject of subjects){
      const next=groups.get(subject).pop();
      if(!next)continue;
      output.push(next);
      progressed=true;
      if(output.length===count)break;
    }
    if(!progressed)break;
  }
  return output;
}
/* Repeat-attempt policy (all local to this browser):
   1. unseen authored concept questions come first;
   2. calculated number problems are a small share of the paper, at most one
      per template family while unseen concepts remain, so one formula with new
      numbers never fills the paper;
   3. once unseen concepts run out, the oldest-seen concepts return first,
      and number problems are still capped instead of filling the paper. */
export const isVariant=q=>Boolean(q.generated);
const familyOf=q=>q.family||q.topic||q.subject;
function spreadFamilies(items,count,rand,perFamily=Infinity){
  const families=new Map();
  for(const q of shuffle(items,rand)){
    const key=familyOf(q);
    if(!families.has(key))families.set(key,[]);
    families.get(key).push(q);
  }
  const keys=shuffle([...families.keys()],rand);
  const output=[];
  for(let round=0;round<perFamily&&output.length<count;round++){
    let progressed=false;
    for(const key of keys){
      const next=families.get(key)[round];
      if(!next)continue;
      output.push(next);progressed=true;
      if(output.length===count)break;
    }
    if(!progressed)break;
  }
  return output;
}
function oldestFirst(items,order,count,rand){
  // Items never shown sort first; otherwise the least recently shown first.
  return shuffle(items,rand).sort((a,b)=>(order.get(a.id)??-1)-(order.get(b.id)??-1)).slice(0,count);
}
export function selectQuestions(pool,count,history=[],rand=Math.random,options={}){
  const unique=distinct(pool);
  if(unique.length<count)throw Error("Insufficient questions for selected level");
  const order=new Map(history.map((id,i)=>[id,i]));
  const seen=q=>order.has(q.id);
  const concepts=unique.filter(q=>!isVariant(q));
  const variants=unique.filter(isVariant);
  const freshConcepts=concepts.filter(q=>!seen(q));
  const freshVariants=variants.filter(q=>!seen(q));
  const share=options.variantShare??0.1;
  const cap=options.variantCap??0.3;
  // A few number problems for calculation practice, one per family.
  const enoughConcepts=freshConcepts.length>=count-Math.round(count*share);
  const starter=Math.min(Math.round(count*share),enoughConcepts?count:Math.round(count*cap));
  const chosen=spreadFamilies(freshVariants,starter,rand,1);
  // About 40% come from unseen chapter-linked concepts, which open a matching
  // lesson; the rest from all unseen concepts, balanced by subject.
  const linked=freshConcepts.filter(q=>q.chapter);
  chosen.push(...balanced(linked,Math.min(linked.length,Math.ceil(count*0.4),count-chosen.length),rand));
  const picked=new Set(chosen.map(q=>q.id));
  chosen.push(...balanced(freshConcepts.filter(q=>!picked.has(q.id)),count-chosen.length,rand));
  const taken=new Set(chosen.map(q=>q.id));
  const add=items=>{for(const q of items){if(chosen.length>=count)break;if(!taken.has(q.id)){taken.add(q.id);chosen.push(q)}}};
  // Unseen concepts exhausted: allow number problems up to the cap, spread
  // across families, then bring back the concepts seen longest ago.
  const variantRoom=()=>Math.max(0,Math.round(count*cap)-chosen.filter(isVariant).length);
  if(chosen.length<count)add(spreadFamilies(freshVariants.filter(q=>!taken.has(q.id)),Math.min(variantRoom(),count-chosen.length),rand));
  if(chosen.length<count)add(oldestFirst(concepts.filter(q=>!taken.has(q.id)),order,count-chosen.length,rand));
  // Pools made mostly of number problems (or tiny concept pools) still fill.
  if(chosen.length<count)add(spreadFamilies(freshVariants.filter(q=>!taken.has(q.id)),count-chosen.length,rand));
  if(chosen.length<count)add(oldestFirst(unique.filter(q=>!taken.has(q.id)),order,count-chosen.length,rand));
  return shuffle(chosen,rand);
}
export const HISTORY_LIMIT=4000;
export function updatedHistory(pool,count,history,selected){
  const merged=history.filter(id=>!selected.some(q=>q.id===id));
  merged.push(...selected.map(q=>q.id));
  return merged.slice(-HISTORY_LIMIT);
}

/* The 50th BCS preliminary syllabus allocation, 200 marks; different BCS
   examinations (e.g. special BCS) can use a different published syllabus.
   This is a preparation-topic distribution, not an official examination. */
export const BCS_PRELIM_50_WEIGHTS=Object.freeze([
 ["বাংলা ভাষা ও সাহিত্য",30],
 ["ইংরেজি ভাষা ও সাহিত্য",30],
 ["বাংলাদেশ বিষয়াবলি",25],
 ["আন্তর্জাতিক বিষয়াবলি",25],
 ["ভূগোল ও পরিবেশ",10],
 ["সাধারণ বিজ্ঞান",15],
 ["কম্পিউটার ও তথ্যপ্রযুক্তি",15],
 ["গাণিতিক যুক্তি",20],
 ["মানসিক দক্ষতা",15],
 ["নৈতিকতা ও সুশাসন",15]
]);
export function bcsQuotas(count){
  if(!Number.isInteger(count)||count<10)throw Error("BCS test count must be at least 10");
  const total=BCS_PRELIM_50_WEIGHTS.reduce((sum,[,weight])=>sum+weight,0);
  if(total!==200)throw Error("BCS marks must total 200");
  const weighted=BCS_PRELIM_50_WEIGHTS.map(([subject,weight],i)=>{
    const exact=count*weight/total;
    return {subject,quantity:Math.floor(exact),fraction:exact-Math.floor(exact),index:i};
  });
  let left=count-weighted.reduce((sum,item)=>sum+item.quantity,0);
  const order=[...weighted].sort((a,b)=>b.fraction-a.fraction||a.index-b.index);
  for(let i=0;i<left;i++)order[i].quantity++;
  return weighted.map(({subject,quantity})=>({subject,quantity}));
}
export function selectBcsQuestions(pool,count,history=[],rand=Math.random){
  const quotas=bcsQuotas(count);
  const all=distinct(pool);
  const recent=new Set(history);
  const output=[];
  for(const {subject,quantity} of quotas){
    const bySubject=all.filter(q=>q.subject===subject);
    if(bySubject.length<quantity)throw Error("Insufficient BCS "+subject+" questions");
    // One calculated exercise in mathematical reasoning keeps worked practice
    // in every paper; the rest of each syllabus quota prefers unseen concepts.
    const variants=subject==="গাণিতিক যুক্তি"&&quantity>0?bySubject.filter(q=>q.generated&&q.topic):[];
    const fresh=variants.filter(q=>!recent.has(q.id));
    const worked=(fresh.length?shuffle(fresh,rand):shuffle(variants,rand))[0];
    const rest=worked?bySubject.filter(q=>q.id!==worked.id):bySubject;
    const required=quantity-(worked?1:0);
    if(required>0)output.push(...selectQuestions(rest,required,history,rand,{variantShare:0,variantCap:0.25}));
    if(worked)output.push(worked);
  }
  if(output.length!==count)throw Error("BCS weight allocation mismatch");
  return shuffle(output,rand);
}
