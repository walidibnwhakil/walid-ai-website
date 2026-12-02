// Documented public-biography clues; missing evidence always stays unknown.
// The source overlay contains only verified multiple-marriage positives; one spouse
// never proves "married only once" and no spouse names are exposed.
import { SCREEN_CAREER_DETAILS } from "./career-facts.js?v=riddlex-73";
import { PUBLIC_MARRIAGE_SOURCE } from "./public-marriage-source.js";
export const PUBLIC_MARRIAGE_QUESTIONS = Object.freeze([
  { id:"public_ever_married", group:"person", en:"Have they ever been married?", bn:"তিনি কি জীবনে কখনো বিয়ে করেছেন?" },
  { id:"public_multiple_marriages", group:"person", en:"Have they married more than once?", bn:"তিনি কি একাধিকবার বিয়ে করেছেন?" },
]);
export const PUBLIC_MARRIAGE_IDS=new Set(PUBLIC_MARRIAGE_QUESTIONS.map(q=>q.id));
export function publicMarriageBit(entity,id) {
  if(!PUBLIC_MARRIAGE_IDS.has(id))return undefined;
  // The existing screen_india_unmarried bit means someone publicly said they
  // had never married; it is not proof of their actual marriage history.
  // Only independently supported multiple-marriage evidence yields a positive.
  const multi=SCREEN_CAREER_DETAILS.screen_known_multiple_marriages?.[entity]===2 ||
    SCREEN_CAREER_DETAILS.screen_india_third_marriage?.[entity]===2 ||
    PUBLIC_MARRIAGE_SOURCE[entity]===2;
  if(id==="public_multiple_marriages")return multi?2:0;
  if(multi)return 2;
  return 0;
}
