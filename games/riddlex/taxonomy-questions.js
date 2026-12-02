import { SOURCE_TAXONOMY } from "./source-taxonomy-facts.js?v=source-20261130";
import { SOURCE_ANIMAL_ECOLOGY } from "./animal-ecology-facts.js?v=ecology-20261202";
import { SOURCE_ANIMAL_CONSERVATION } from "./animal-conservation-facts.js?v=iucn-detail-20261202";
export const TAXONOMY_QUESTIONS = Object.freeze([
  {id:"animal_amphibian",group:"animal",en:"Is it an amphibian, like a frog or salamander?",bn:"এটি কি ব্যাঙ বা স্যালামান্ডারের মতো উভচর প্রাণী?"},
  {id:"animal_arachnid",group:"animal",en:"Is it an arachnid, like a spider or scorpion?",bn:"এটি কি মাকড়সা বা বিচ্ছুর মতো অ্যারাকনিড প্রাণী?"},
  {id:"animal_mollusc",group:"animal",en:"Is it a mollusc, like a snail, clam or octopus?",bn:"এটি কি শামুক, ঝিনুক বা অক্টোপাসের মতো মলাস্ক প্রাণী?"},
  {id:"animal_crustacean",group:"animal",en:"Is it a crustacean, like a crab or shrimp?",bn:"এটি কি কাঁকড়া বা চিংড়ির মতো ক্রাস্টেশিয়ান প্রাণী?"},
  {id:"animal_annelid",group:"animal",en:"Is it a segmented worm, like an earthworm or leech?",bn:"এটি কি কেঁচো বা জোঁকের মতো খণ্ডিত দেহের কৃমি?"},
  {id:"animal_habitat_aquatic",group:"animal",en:"Does it live in or around a body of water or wetland?",bn:"এটি কি জলাশয় বা জলাভূমিতে কিংবা তার আশপাশে থাকে?"},
  {id:"animal_habitat_forest",group:"animal",en:"Does it live in forest habitats?",bn:"এটি কি বনের পরিবেশে থাকে?"},
  {id:"animal_habitat_grassland",group:"animal",en:"Does it live in grassland or savanna habitats?",bn:"এটি কি তৃণভূমি বা সাভানায় থাকে?"},
  {id:"animal_habitat_shrubland",group:"animal",en:"Does it live in shrubland habitats?",bn:"এটি কি ঝোপঝাড়ের প্রাকৃতিক আবাসে থাকে?"},
  {id:"animal_habitat_desert",group:"animal",en:"Does it live in desert habitats?",bn:"এটি কি মরুভূমির পরিবেশে থাকে?"},
  {id:"animal_habitat_mountain",group:"animal",en:"Does it live in mountain habitats?",bn:"এটি কি পাহাড়ি পরিবেশে থাকে?"},
  {id:"animal_iucn_threatened",group:"animal",en:"Is it listed by the IUCN as Vulnerable, Endangered, or Critically Endangered?",bn:"IUCN-এর তালিকায় এটি কি ঝুঁকিপূর্ণ, বিপন্ন বা মহাবিপন্ন হিসেবে চিহ্নিত?"},
  {id:"animal_iucn_vulnerable",group:"animal",en:"Is it listed by the IUCN as Vulnerable?",bn:"IUCN-এর তালিকায় এটি কি ঝুঁকিপূর্ণ (Vulnerable) হিসেবে চিহ্নিত?"},
  {id:"animal_iucn_endangered",group:"animal",en:"Is it listed by the IUCN as Endangered?",bn:"IUCN-এর তালিকায় এটি কি বিপন্ন (Endangered) হিসেবে চিহ্নিত?"},
  {id:"animal_iucn_critically_endangered",group:"animal",en:"Is it listed by the IUCN as Critically Endangered?",bn:"IUCN-এর তালিকায় এটি কি মহাবিপন্ন (Critically Endangered) হিসেবে চিহ্নিত?"},
  {id:"animal_main_food_includes_animals",group:"animal",en:"Are animals among its main food sources?",bn:"এর প্রধান খাদ্যের মধ্যে কি অন্য প্রাণীও আছে?"},
  {id:"obj_plant",group:"object",en:"Is it a plant or part of a plant?",bn:"এটি কি কোনো উদ্ভিদ বা উদ্ভিদের অংশ?"},
  {id:"obj_fungus",group:"object",en:"Is it a fungus, like a mushroom?",bn:"এটি কি মাশরুমের মতো ছত্রাক?"}
]);
const types={animal_amphibian:"amphibian",animal_arachnid:"arachnid",animal_mollusc:"mollusc",animal_crustacean:"crustacean",animal_annelid:"annelid",obj_plant:"plant",obj_fungus:"fungus"};
const curated={"c-frog":"amphibian","c-snail":"mollusc","c-earthworm":"annelid","c-kathgolap":"plant","c-jasmine-flower":"plant","c-hibiscus-flower":"plant"};
export function sourceTaxonomyBit(id,qid){
  const type=types[qid];
  if(type){
    const known=SOURCE_TAXONOMY[id]||curated[id];
    if(!known)return 0;
    return known===type?2:1;
  }
  if(Object.hasOwn(SOURCE_ANIMAL_ECOLOGY,qid))
    return SOURCE_ANIMAL_ECOLOGY[qid].includes(id)?2:0;
  if(Object.hasOwn(SOURCE_ANIMAL_CONSERVATION,qid))
    return SOURCE_ANIMAL_CONSERVATION[qid].includes(id)?2:0;
  return undefined;
}
