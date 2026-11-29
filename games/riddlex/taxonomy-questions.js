import { SOURCE_TAXONOMY } from "./source-taxonomy-facts.js?v=source-20261130";
export const TAXONOMY_QUESTIONS = Object.freeze([
  {id:"animal_amphibian",group:"animal",en:"Is it an amphibian, like a frog or salamander?",bn:"এটি কি ব্যাঙ বা স্যালামান্ডারের মতো উভচর প্রাণী?"},
  {id:"animal_arachnid",group:"animal",en:"Is it an arachnid, like a spider or scorpion?",bn:"এটি কি মাকড়সা বা বিচ্ছুর মতো অ্যারাকনিড প্রাণী?"},
  {id:"animal_mollusc",group:"animal",en:"Is it a mollusc, like a snail, clam or octopus?",bn:"এটি কি শামুক, ঝিনুক বা অক্টোপাসের মতো মলাস্ক প্রাণী?"},
  {id:"animal_crustacean",group:"animal",en:"Is it a crustacean, like a crab or shrimp?",bn:"এটি কি কাঁকড়া বা চিংড়ির মতো ক্রাস্টেশিয়ান প্রাণী?"},
  {id:"animal_annelid",group:"animal",en:"Is it a segmented worm, like an earthworm or leech?",bn:"এটি কি কেঁচো বা জোঁকের মতো খণ্ডিত দেহের কৃমি?"},
  {id:"obj_plant",group:"object",en:"Is it a plant or part of a plant?",bn:"এটি কি কোনো উদ্ভিদ বা উদ্ভিদের অংশ?"},
  {id:"obj_fungus",group:"object",en:"Is it a fungus, like a mushroom?",bn:"এটি কি মাশরুমের মতো ছত্রাক?"}
]);
const types={animal_amphibian:"amphibian",animal_arachnid:"arachnid",animal_mollusc:"mollusc",animal_crustacean:"crustacean",animal_annelid:"annelid",obj_plant:"plant",obj_fungus:"fungus"};
const curated={"c-frog":"amphibian","c-snail":"mollusc","c-earthworm":"annelid","c-kathgolap":"plant","c-jasmine-flower":"plant","c-hibiscus-flower":"plant"};
export function sourceTaxonomyBit(id,qid){
  const type=types[qid];if(!type)return undefined;
  const known=SOURCE_TAXONOMY[id]||curated[id];
  if(!known)return 0;
  return known===type?2:1;
}
