// Documented public-biography clues; missing evidence always stays unknown.
// The sparse source file is generated from direct Wikidata spouse statements
// for well-known public people; no spouse names or private relationship data
// are exposed. A single documented spouse never proves "married only once".
import { SCREEN_CAREER_DETAILS } from "./career-facts.js?v=riddlex-73";
import { PUBLIC_MARRIAGE_SOURCE } from "./public-marriage-source.js";
export const PUBLIC_MARRIAGE_QUESTIONS = Object.freeze([
  { id:"public_ever_married", group:"person", en:"Have they ever been married?", bn:"তিনি কি জীবনে কখনো বিয়ে করেছেন?" },
  { id:"public_multiple_marriages", group:"person", en:"Have they married more than once?", bn:"তিনি কি একাধিকবার বিয়ে করেছেন?" },
]);
export const PUBLIC_MARRIAGE_IDS=new Set(PUBLIC_MARRIAGE_QUESTIONS.map(q=>q.id));
export function publicMarriageBit(entity,id) {
  if(!PUBLIC_MARRIAGE_IDS.has(id))return undefined;
  // Independently documented public career facts take precedence over
  // incomplete Wikidata entries. Existing verified negatives are explicit.
  const never=SCREEN_CAREER_DETAILS.screen_india_unmarried?.[entity];
  if(never===2)return 1;
  const multi=SCREEN_CAREER_DETAILS.screen_known_multiple_marriages?.[entity]===2 ||
    SCREEN_CAREER_DETAILS.screen_india_third_marriage?.[entity]===2 ||
    PUBLIC_MARRIAGE_SOURCE[entity]===2;
  if(id==="public_multiple_marriages")return multi?2:0;
  if(never===1||multi||PUBLIC_MARRIAGE_SOURCE[entity]===1)return 2;
  return 0;
}
