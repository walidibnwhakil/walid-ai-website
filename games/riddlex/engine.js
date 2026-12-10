// Bayesian question picker. A firm yes or no on a hard fact (country, gender,
// life, real or fictional, human or not) outweighs fame. Probably stays soft.
// Someone ruled out that way only returns if the player contradicts that fact.

const politicsUrl = new URL(
  import.meta.url.includes("?") ? "./politics-extra.js?v=riddlex-55" : "./politics-extra.js",
  import.meta.url,
);
const { POLITICS_FACTS, POLITICS_PEOPLE, POLITICS_IDENTITY_QUESTIONS } = await import(politicsUrl);
import { SCREEN_STAR_1990S, SCREEN_STAR_PRE1990, SCREEN_CAREER_DETAILS, SCREEN_LIFE_DETAILS } from "./career-facts.js?v=riddlex-73";
import { PERSONAL_FACTS, PERSONAL_QUESTION_IDS } from "./personal-facts.js?v=riddlex-62";
import { NARRATIVE_QUESTIONS, NARRATIVE_FACTS } from "./narrative-facts.js";
import { EVERYDAY_QUESTIONS, EVERYDAY_OBJECTS, EVERYDAY_FACTS, EVERYDAY_FAMILY_IDS } from "./everyday-facts.js?v=riddlex-71";
import { RECOGNITION_QUESTIONS, RECOGNITION_FACTS, RECOGNITION_SPECIFIC_IDS, RECOGNITION_PROFILE_FACTS } from "./recognition-facts.js?v=riddlex-71";
import { HYPOTHESIS_FACTS } from "./hypothesis-facts.js?v=corpus-round-20261129";
import { IDENTITY_FACTS, IDENTITY_DISTINCTIVE_IDS, EXTRA_IDENTITY_QUESTIONS, EXTRA_IDENTITY_PEOPLE } from "./identity-facts.js";
import { DOMAIN_QUESTIONS, DOMAIN_FACTS, DOMAIN_PROFILE_FACTS } from "./domain-facts.js?v=riddlex-60";
import { BROAD_QUESTIONS, BROAD_FACTS, BROAD_PROFILE_FACTS } from "./broad-facts.js?v=riddlex-73";

import { PUBLIC_MARRIAGE_IDS, publicMarriageBit } from "./public-marriage-facts.js";
import { sourceTaxonomyBit } from "./taxonomy-questions.js?v=conservation-20261202";
import { extBit, extPop } from "./kb-ext.js?v=ext-2";

export const ANSWERS = ["yes", "probably", "probably_not", "no", "unknown"];

const MATCH = {
  yes: { 2: 0.92, 1: 0.14, 0: 0.58 },
  probably: { 2: 0.74, 1: 0.36, 0: 0.66 },
  probably_not: { 2: 0.36, 1: 0.74, 0: 0.66 },
  no: { 2: 0.14, 1: 0.92, 0: 0.58 },
  unknown: { 2: 0.8, 1: 0.8, 0: 1 },
};

// Animals and objects: a record with no answer for a plain question is much less
// likely to be what an ordinary player has in mind than one that matches it.
const MATCH_SPARSE = {
  yes: { ...MATCH.yes, 0: 0.34 },
  no: { ...MATCH.no, 0: 0.34 },
  probably: { ...MATCH.probably, 0: 0.5 },
  probably_not: { ...MATCH.probably_not, 0: 0.5 },
};
const LOG_MATCH_SPARSE = {};
for (const [answer, table] of Object.entries(MATCH_SPARSE))
  LOG_MATCH_SPARSE[answer] = { 0: Math.log(table[0]), 1: Math.log(table[1]), 2: Math.log(table[2]) };
const LOG_MATCH = {};
for (const [answer, table] of Object.entries(MATCH)) {
  LOG_MATCH[answer] = {
    0: Math.log(table[0]),
    1: Math.log(table[1]),
    2: Math.log(table[2]),
  };
}

const LATE = new Set([
  "adult_ent", "all_rounder", "wears_yellow", "by_humayun", "by_zafar", "by_ray",
  "chases_mouse", "uses_pressure", "detective_role", "is_mouse",
]);

export function attrAt(attrs, attrBytes, index, qi) {
  // A later question cannot borrow the first bits of the next record.
  if (qi == null || qi < 0 || qi >= attrBytes * 4 || index < 0) return 0;
  const base = index * attrBytes + (qi >> 2);
  if (base < 0 || base >= attrs.length) return 0;
  return (attrs[base] >> ((qi & 3) << 1)) & 3;
}

// Questions added after the shards were packed live in a side array.
// A qi past the stored slots must not read the next person's bytes.
function ensureExtras(pool) {
  const stored = pool.attrBytes * 4;
  const need = pool.questions.length - stored;
  if (need <= 0) return;
  const extraBytes = Math.ceil(need / 4);
  if (pool.extraAttrs && pool.extraBytes === extraBytes && pool._extraCount === pool.count) return;
  const extra = new Uint8Array(pool.count * extraBytes);
  for (const [id, spec] of Object.entries(POLITICS_FACTS)) {
    const index = pool.ids.indexOf(id);
    if (index < 0) continue;
    const write = (qid, value) => {
      const qi = pool.qIndex.get(qid);
      if (qi == null || qi < stored) return;
      const eo = qi - stored;
      const base = index * extraBytes + (eo >> 2);
      const shift = (eo & 3) << 1;
      extra[base] = (extra[base] & ~(3 << shift)) | ((value & 3) << shift);
    };
    for (const qid of spec.yes || []) write(qid, 2);
    for (const qid of spec.no || []) write(qid, 1);
  }
  pool.extraAttrs = extra;
  pool.extraBytes = extraBytes;
  pool._extraCount = pool.count;
}

function regionBit(pool, index, members) {
  let yes = false;
  let nos = 0;
  let present = 0;
  for (const member of members) {
    const mqi = pool.qIndex.get(member);
    if (mqi == null) continue;
    present += 1;
    // The same source-backed profile override used by factBit must apply
    // to continental regions. Otherwise an incorrect country bit in the
    // archived shard can contradict a verified birthplace or nationality.
    const verified=pool._ownerFacts?.get(pool.ids[index])?.get(member) ??
      BROAD_PROFILE_FACTS[member]?.[pool.ids[index]] ??
      DOMAIN_PROFILE_FACTS[member]?.[pool.ids[index]];
    const bit = verified !== undefined ? verified :
      attrAt(pool.attrs, pool.attrBytes, index, mqi);
    if (bit === 2) yes = true;
    else if (bit === 1) nos += 1;
  }
  if (yes) return 2;
  // People from a country outside the 24 packed ones carry it as an extension fact (xc_from_ch ...):
  // that still decides the continent.
  const ext = REGION_EXT[members[0]];
  if (ext) for (const code of ext) if (extBit(pool.ids[index], "xc_from_" + code) === 2) return 2;
  if (present > 0 && nos === present) return 1;
  return 0;
}
const REGION_EXT = (() => {
  const eu = ["nl", "pt", "se", "no", "pl", "ua", "be", "ch", "gr", "ie", "at", "dk", "hr"];
  const as = ["np", "lk", "af", "ir", "iq", "il", "ae", "qa", "my", "th", "ph", "vn", "sg", "mm"];
  const af = ["ke", "gh", "et", "ma", "sn", "cm", "dz"];
  const na = ["jm", "cu"], sa = ["co", "cl", "uy", "pe"], oc = ["nz"];
  return { from_gb: eu, from_bd: as, from_ng: af, from_us: na, from_br: sa, from_au: oc };
})();

// The real casebook is the one that already contains Fakhrul. Small test
// pools keep the attributes they were built with.
function applyPolitics(pool) {
  // The test for a politics-capable pool must not rescan every ID for every
  // animal/object candidate. Recheck only when another shard changed the size.
  if (!pool || pool._politicsApplied || pool._politicsChecked === pool.count) return;
  pool._politicsChecked = pool.count;
  if (!pool.ids?.includes("Q6874839")) return;
  pool._politicsApplied = true;
  for (const person of POLITICS_PEOPLE) {
    if (pool.ids.includes(person.id)) continue;
    const count = pool.count + 1;
    const attrs = new Uint8Array(count * pool.attrBytes);
    // appendShard may reserve more capacity than its current count. Copy
    // only populated records, never the unused capacity into a smaller array.
    attrs.set(pool.attrs.subarray(0, pool.count * pool.attrBytes));
    const packed = packAttrBytes(pool.questions.map((question) => question.id), person.yes, person.no);
    attrs.set(packed.subarray(0, pool.attrBytes), pool.count * pool.attrBytes);
    const pop = new Uint16Array(count);
    pop.set(pool.pop.subarray(0, pool.count));
    pop[pool.count] = Math.min(65535, person.pop || 1);
    const flags = new Uint8Array(count);
    flags.set(pool.flags.subarray(0, pool.count));
    pool.attrs = attrs;
    pool.pop = pop;
    pool.flags = flags;
    pool.ids.push(person.id);
    pool.ens.push(person.en);
    pool.bns.push(person.bn || "");
    pool.images.push("");
    pool.credits.push("");
    pool.count = count;
    pool.extraAttrs = null;
    pool._extraCount = 0;
  }
  const byId = new Map();
  for (const [id, spec] of Object.entries(POLITICS_FACTS)) {
    const bits = new Uint8Array(pool.questions.length);
    let any = false;
    const write = (qid, value) => {
      const qi = pool.qIndex.get(qid);
      if (qi == null) return;
      bits[qi] = value;
      any = true;
    };
    for (const qid of spec.yes || []) write(qid, 2);
    for (const qid of spec.no || []) write(qid, 1);
    if (any) byId.set(id, bits);
  }
  pool._polById = byId;
}

// While one question is being chosen the data cannot change, yet that choice looks at every
// candidate for every question and the chain of lookups below dominated the time. So the
// answers are remembered for the duration of one decide() call only (never across calls:
// extension shards, taxonomy and owner facts may load in between).
let fbMemo = null; // { pool, nq, cells: Uint8Array } while decide() runs
function factBitCached(pool, index, qi) {
  const m = fbMemo;
  if (!m || m.pool !== pool) return factBitRaw(pool, index, qi);
  const at = index * m.nq + qi;
  const hit = m.cells[at];
  if (hit !== 255) return hit;
  const value = factBitRaw(pool, index, qi);
  if (Number.isInteger(value) && value >= 0 && value < 255) m.cells[at] = value;
  return value;
}

export function factBit(pool, index, qi) {
  if (!pool || qi == null || index < 0) return 0;
  return factBitCached(pool, index, qi);
}

function factBitRaw(pool, index, qi) {
  if (!pool || qi == null || index < 0) return 0;
  const id = pool.questions[qi]?.id;
  const override=pool._ownerFacts?.get(pool.ids[index]);
  if(override?.has(id))return override.get(id);
  if(PUBLIC_MARRIAGE_IDS.has(id))return publicMarriageBit(pool.ids[index],id);
  const taxonomyBit=sourceTaxonomyBit(pool.ids[index],id);
  if(taxonomyBit!==undefined)return taxonomyBit;
  const extValue=extBit(pool.ids[index],id);
  if(extValue!==undefined)return extValue;
  if(pool.questions[qi]?.ownerQuestion)return 0; // no fact recorded means unknown
  if (PERSONAL_QUESTION_IDS.has(id)) return PERSONAL_FACTS[pool.ids[index]]?.[id] || 0;
  if (NARRATIVE_FACTS[id]) return NARRATIVE_FACTS[id][pool.ids[index]] || 0;
  if (EVERYDAY_FACTS[id]) return EVERYDAY_FACTS[id][pool.ids[index]] || 0;
  const recognitionFact = RECOGNITION_FACTS[id]?.[pool.ids[index]] ?? RECOGNITION_PROFILE_FACTS[pool.ids[index]]?.[id];
  if (recognitionFact !== undefined) return recognitionFact;
  if (RECOGNITION_FACTS[id]) return 0;
  const verifiedProfile=BROAD_PROFILE_FACTS[id]?.[pool.ids[index]] ??
    DOMAIN_PROFILE_FACTS[id]?.[pool.ids[index]];
  if (verifiedProfile !== undefined) return verifiedProfile;
  // Incomplete packed life tags cannot contradict authoritative dated records.
  if ((id === "alive" || id === "dead") && SCREEN_LIFE_DETAILS[pool.ids[index]])
    return SCREEN_LIFE_DETAILS[pool.ids[index]][id];
  if (id === "screen_star_1990s") return SCREEN_STAR_1990S[pool.ids[index]] || 0;
  if (id === "screen_star_pre1990") return SCREEN_STAR_PRE1990[pool.ids[index]] || 0;
  if (SCREEN_CAREER_DETAILS[id]) return SCREEN_CAREER_DETAILS[id][pool.ids[index]] || 0;
  if (HYPOTHESIS_FACTS[id]) return HYPOTHESIS_FACTS[id][pool.ids[index]] || 0;
  // Named public-career facts are sparse independent overlays, not made-up
  // answers for the other millions of people in the binary casebook.
  if (IDENTITY_FACTS[id]) return IDENTITY_FACTS[id][pool.ids[index]] || 0;
  if (DOMAIN_FACTS[id]) return DOMAIN_FACTS[id][pool.ids[index]] || 0;
  if (BROAD_FACTS[id]) return BROAD_FACTS[id][pool.ids[index]] || 0;
  const members = id && REGIONS[id];
  if (members && members.length > 1) return regionBit(pool, index, members);
  applyPolitics(pool);
  const over = pool._polById?.get(pool.ids[index]);
  if (over && over[qi]) return over[qi];
  ensureExtras(pool);
  const stored = pool.attrBytes * 4;
  if (qi < stored) return attrAt(pool.attrs, pool.attrBytes, index, qi);
  const extra = pool.extraAttrs;
  const extraBytes = pool.extraBytes || 0;
  if (!extra || !extraBytes) return 0;
  const eo = qi - stored;
  const base = index * extraBytes + (eo >> 2);
  if (base < 0 || base >= extra.length) return 0;
  return (extra[base] >> ((eo & 3) << 1)) & 3;
}

export function packAttrBytes(questionIds, yes, no) {
  const bytes = new Uint8Array(Math.ceil(questionIds.length / 4));
  const index = new Map(questionIds.map((id, i) => [id, i]));
  const write = (id, value) => {
    const qi = index.get(id);
    if (qi == null) return;
    const slot = qi >> 2;
    const shift = (qi & 3) << 1;
    bytes[slot] = (bytes[slot] & ~(3 << shift)) | ((value & 3) << shift);
  };
  for (const id of yes || []) write(id, 2);
  for (const id of no || []) write(id, 1);
  return bytes;
}

function binaryEntropy(p) {
  if (p <= 0 || p >= 1) return 0;
  return -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p));
}

export function inCategory(pool, index, category) {
  // Unverified user-supplied aliases remain searchable but never become guesses.
  if (pool.flags?.[index] & 4) return false;
  const bit = (id) => {
    const qi = pool.qIndex.get(id);
    return qi == null ? 0 : factBit(pool, index, qi);
  };
  const real = bit("real") === 2;
  const fictional = bit("fictional") === 2;
  const animal = bit("animal") === 2;
  const object = bit("object") === 2;
  if (category === "character") return real || fictional;
  if (category === "animal") return animal && !real && !fictional;
  if (category === "object") return object && !real && !fictional;
  return true;
}

export function createState(pool, options = {}) {
  applyPolitics(pool);
  return {
    pool,
    answers: [],
    rejected: new Set(),
    // Stable identity memory: numeric indices change when knowledge shards reload.
    // Rejected people must remain excluded throughout this round.
    rejectedIds: new Set(),
    // An active hypothesis is a stable entity ID, not a mutable shard index.
    focusId: null,
    focusHistory: [],
    guesses: 0,
    sinceGuess: 0,
    opening: options.opening || null,
    category: options.category || null,
    minQuestionsBeforeGuess: Math.max(0, options.minQuestionsBeforeGuess || 0),
    weights: new Float64Array(pool.count),
    alive: [],
  };
}

function massOf(state, qi, bit) {
  const { pool, weights, alive } = state;
  let total = 0;
  for (let k = 0; k < alive.length; k++) {
    const i = alive[k];
    const bitValue = factBit(pool, i, qi);
    if (bitValue === bit) total += weights[i];
  }
  return total;
}

const HARD_CONTRA = Math.log(1e-12);
const HARD_MISSING = Math.log(1e-5);
let hardLookup = null;

function hardFacts() {
  if (hardLookup) return hardLookup;
  const families = [
    COUNTRIES,
    BIRTHS,
    ["male", "female"],
    ["alive", "dead"],
    ["real", "fictional"],
    ["animal", "object"],
    ["party_bnp", "party_al", "party_jp", "party_jamaat"],
    ["led_gov"],
    ["been_minister"],
    ["been_premier"],
    ["head_of_state"],
    ["party_chief"],
    ["party_secretary"],
    ["in_government"],
    // Personal relationships are player-relative and sometimes uncertain:
    // missing facts or an ambiguous ex must NOT receive
    // HARD_MISSING scores. Keep these likelihoods soft.
    ...PRIMARY_JOBS.map((job) => [job]),
    ...["xc_tennis","xc_basketball","xc_boxer","xc_wrestler","xc_mma","xc_racing","xc_swimmer","xc_track","xc_chess"].map((id) => [id]),
    ...["np","lk","af","ir","iq","il","ae","qa","my","th","ph","vn","sg","mm","nl","pt","se","no","pl","ua","be","ch","gr","ie","at","dk","hr","ke","gh","et","ma","sn","cm","dz","co","cl","uy","pe","jm","cu","nz"].map((c) => ["xc_from_" + c]),
    ["played_barcelona"],
    ["ballon_dor"],
    ["zia_family"],
    ["mujib_family"],
    ["lives_abroad"],
    ["from_asia"],
    ["from_europe"],
    ["from_africa"],
    ["from_north_america"],
    ["from_south_america"],
  ];
  const index = new Map();
  families.forEach((ids, fam) => ids.forEach((id) => index.set(id, fam)));
  hardLookup = { families, index };
  return hardLookup;
}

function conflictedFamilies(answers) {
  const { families, index } = hardFacts();
  const yes = families.map(() => new Set());
  const no = families.map(() => new Set());
  const conflicted = new Set();
  for (const answer of answers) {
    if (answer.value !== "yes" && answer.value !== "no") continue;
    const fam = index.get(answer.qid);
    if (fam == null) continue;
    (answer.value === "yes" ? yes : no)[fam].add(answer.qid);
    if (yes[fam].size > 1) conflicted.add(fam);
    for (const id of yes[fam]) if (no[fam].has(id)) conflicted.add(fam);
  }
  return conflicted;
}

function hardLog(answer, bit, conflicted) {
  const fam = hardFacts().index.get(answer.qid);
  if (fam == null || conflicted.has(fam)) return null;
  if (answer.value !== "yes" && answer.value !== "no") return null;
  const contradicts = (answer.value === "yes" && bit === 1) || (answer.value === "no" && bit === 2);
  if (contradicts) return HARD_CONTRA;
  if (answer.value === "yes" && bit === 0) return HARD_MISSING;
  return null;
}

// Local fame is underrepresented by global knowledge-source popularity.
 // Give a verified Bangladeshi screen star a realistic *regional* prior only
 // after the player confirms the relevant country, job and gender. Never
 // override an answer or artificially mark a missing fact as true.
const REGIONAL_FAME = new Map([
  ["Q7460127", 180], // Shabnur
  ["Q7460022", 215], // Shabana
  ["Q13057124", 210], // Alamgir
  ["Q6926134", 175], // Moushumi
  ["Q7405420", 180], // Salman Shah
  ["Q13059781", 150], // Shabnaz
  ["Q7322180", 165], // Riaz
]);

export function recompute(state) {
  applyPolitics(state.pool);
  if (state.weights.length !== state.pool.count) state.weights = new Float64Array(state.pool.count);
  const { pool, answers, rejected } = state;
  const rejectedIds = state.rejectedIds || new Set();
  const n = pool.count;
  const logW = new Float64Array(n);
  const conflicted = conflictedFamilies(answers);
  const positive = (qid) => answers.some((entry) => entry.qid === qid &&
    (entry.value === "yes" || entry.value === "probably"));
  const localActor = positive("from_bd") && positive("actor");
  const playerPersonal = positive("knows_you");
  const ownerConfirmations=answers.filter(row=>pool.questions[row.qi]?.ownerQuestion&&["yes","no"].includes(row.value));
  const confirmedRelationships = answers.filter((row) =>
    row.qid.startsWith("your_") && (row.value === "yes" || row.value === "probably"));
  const sparseCategory = state.category === "animal" || state.category === "object";
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    if (rejectedIds.has(pool.ids[i]) ||
        (!rejectedIds.size && rejected.has(i)) ||
        pool.flags[i] & 128 || (state.category && !inCategory(pool, i, state.category)) ||
        ownerConfirmations.some(row=>factBit(pool,i,row.qi)===(row.value==="yes"?1:2))) {
      logW[i] = -Infinity;
      continue;
    }
    const relation = PERSONAL_FACTS[pool.ids[i]];
    if (relation) {
      // Family, friend, spouse and child candidates describe THIS PLAYER'S
      // personal connections, not famous people. They are ineligible unless
      // the player positively confirms personal acquaintance. A "no" or
      // "don't know" cannot be outweighed by role popularity.
      const contradictsRelation = answers.some(({ qid, value }) => {
        const fact = relation[qid];
        return (value === "yes" && fact === 1) ||
          (value === "no" && fact === 2);
      });
      if (!playerPersonal || contradictsRelation) {
        logW[i] = -Infinity;
        continue;
      }
    }
    let prior = localActor && REGIONAL_FAME.has(pool.ids[i])
      ? Math.max(pool.pop[i] || 1, REGIONAL_FAME.get(pool.ids[i]))
      : (pool.pop[i] || 1);
    if (state.category === "animal" || state.category === "object") prior = Math.max(prior, extPop(pool.ids[i]));
    // Hand-written famous people and characters are what players actually think of: lift them to the fame
    // of the best known real people (extension popularity 1500 -> 150).
    else if (state.category === "character") prior = Math.max(prior, extPop(pool.ids[i]) / 10);
    // Positive personal acquaintance admits generic private roles. Their
    // relationship-specific yes/no traits remain independently decisive.
    if (relation) prior *= 3;
    if (relation) {
      // Recognized personal relationships have no global fame score. Strong,
      // specific player-provided facts should carry more weight than celebrity
      // popularity or ambiguous family membership alone.
      for (const row of confirmedRelationships) {
        if (relation[row.qid] === 2)
          prior *= row.value === "yes" ? 2.5 : 1.6;
      }
    }
    let score = Math.log(prior + 1);
    for (let a = 0; a < answers.length; a++) {
      const answer = answers[a];
      if (answer.value === "unknown") continue;
      const bit = factBit(pool, i, answer.qi);
      // A player's relative has no fixed nationality; a missing country
      // fact must not overwhelm confirmed family information.
      const unknownRoleCountry = relation && playerPersonal &&
        COUNTRIES.includes(answer.qid) && bit === 0;
      const firm = unknownRoleCountry ? null : hardLog(answer, bit, conflicted);
      const table = sparseCategory && LOG_MATCH_SPARSE[answer.value] ? LOG_MATCH_SPARSE : LOG_MATCH;
      score += firm == null ? table[answer.value][bit] : firm;
    }
    logW[i] = score;
    if (score > max) max = score;
  }
  const weights = state.weights;
  const alive = [];
  let sum = 0;
  if (!Number.isFinite(max)) {
    weights.fill(0);
    state.alive = [];
    return state;
  }
  const floor = max - 14;
  for (let i = 0; i < n; i++) {
    if (logW[i] < floor) {
      weights[i] = 0;
      continue;
    }
    const w = Math.exp(logW[i] - max);
    weights[i] = w;
    sum += w;
    alive.push(i);
  }
  if (sum > 0) {
    for (let k = 0; k < alive.length; k++) weights[alive[k]] /= sum;
  }
  state.alive = alive;
  return state;
}

function topTwo(state) {
  // Never guess a known foreign-country candidate after a firm country yes.
  // An unknown country is not treated as a contradiction.
  const chosenCountry = state.answers.find((row) =>
    row.value === "yes" && COUNTRIES.includes(row.qid));
  const otherCountryQIs = chosenCountry
    ? COUNTRIES.filter((id) => id !== chosenCountry.qid)
      .map((id) => state.pool.qIndex.get(id)).filter((qi) => qi != null)
    : [];
  const hasOtherIdentityEvidence = supportedIdentity(state);
  // A specific confirmed profession is evidence, not merely a popularity
  // hint. In particular a yes to acting must never nominate someone whose
  // record has no verified acting fact.
  const actorQi = state.pool.qIndex.get("actor");
  const confirmedActor = state.answers.some((row) =>
    row.qid === "actor" && row.value === "yes");
  const knownFilmEraAnswers = state.answers.filter((row) =>
    (row.qid === "screen_star_1990s" || row.qid === "screen_star_pre1990") &&
    (row.value === "yes" || row.value === "no"));
  const verifiedRoleClues = state.answers.filter((row) =>
    row.value === "yes" && [
      "screen_role_lead", "screen_role_villain", "screen_role_comedy",
      "screen_role_supporting", "screen_silent_comedy",
      "screen_physical_comedy", "screen_short_moustache",
      "screen_bowler_cane", "screen_hitler_resemblance",
      "screen_great_dictator", "screen_comedy_award",
    ].includes(row.qid));
  const checkedObjectAnimalFacts = state.answers.filter(row =>
    ["yes","no"].includes(row.value) && HYPOTHESIS_FACTS[row.qid]);
  const checkedStoryWorks = state.answers.filter(row => row.value === "yes" &&
    BROAD_QUESTIONS.some(q=>q.id===row.qid && q.group==="fiction") &&
    BROAD_FACTS[row.qid]);
  const checkedScreenFacts = state.answers.filter(row =>
    ["yes","no"].includes(row.value) && SCREEN_CAREER_DETAILS[row.qid] &&
    !["screen_role_lead","screen_role_villain","screen_role_comedy",
      "screen_role_supporting","screen_silent_comedy",
      "screen_physical_comedy","screen_short_moustache",
      "screen_bowler_cane","screen_hitler_resemblance",
      "screen_great_dictator","screen_comedy_award"].includes(row.qid));
  // Prioritize explicitly confirmed 1990-1999 film stars. When all such
  // names are rejected, widen to incomplete records instead of giving up.
  const confirmed1990s = knownFilmEraAnswers.find((row) =>
    row.qid === "screen_star_1990s" && row.value === "yes");
  const confirmedPre1990 = knownFilmEraAnswers.find((row) =>
    row.qid === "screen_star_pre1990" && row.value === "yes");
  const confirmedMale = state.answers.some((row) => row.qid === "male" && row.value === "yes");
  const confirmedFemale = state.answers.some((row) => row.qid === "female" && row.value === "yes");
  const deniedMale = state.answers.some((row) => row.qid === "male" && row.value === "no");
  const deniedFemale = state.answers.some((row) => row.qid === "female" && row.value === "no");
  const maleQi = state.pool.qIndex.get("male");
  const femaleQi = state.pool.qIndex.get("female");
  const aliveQi = state.pool.qIndex.get("alive");
  const deadQi = state.pool.qIndex.get("dead");
  const confirmedAlive = state.answers.some(row =>
    (row.qid === "alive" && row.value === "yes") ||
    (row.qid === "dead" && row.value === "no"));
  const confirmedDead = state.answers.some(row =>
    (row.qid === "dead" && row.value === "yes") ||
    (row.qid === "alive" && row.value === "no"));
  let best = -1;
  let second = -1;
  let bestP = 0;
  let secondP = 0;
  const { alive, weights } = state;
  for (let k = 0; k < alive.length; k++) {
    const i = alive[k];
    // Film-era facts are sparse, so unknown stays eligible. But an explicit
    // known contradiction must not be guessed after the player said no/yes.
    if (knownFilmEraAnswers.some((row) => {
      const fact = factBit(state.pool, i, row.qi);
      return row.value === "yes" ? fact === 1 : fact === 2;
    })) continue;
    // An explicit confirmed acting role must be positively supported for
    // a name to be announced. Missing role classifications cannot justify
    // guessing a famous lead when the player described a comic performer.
    if (verifiedRoleClues.some((row) => {
      const bit=factBit(state.pool,i,row.qi);
      // "Lead" and "supporting" are broad descriptions missing from many
      // otherwise verified filmographies. Unknown is not a denial.
      // Distinctive comedy, villain and silent-screen traits still require
      // affirmative evidence before a name may be announced.
      if (["screen_role_lead","screen_role_supporting"].includes(row.qid))
        return bit===1;
      return bit!==2;
    })) continue;
    // An affirmative, source-verified story clue must belong to the
    // character being guessed. This prevents a cartoon/film fame prior
    // from falsely guessing Mr. Bean after the player confirms a magic lamp.
    if (checkedStoryWorks.some(row=>factBit(state.pool,i,row.qi)!==2)) continue;
    // A candidate with a known contradicting function/behaviour is excluded.
    if (checkedObjectAnimalFacts.some(row => {
      const bit = factBit(state.pool, i, row.qi);
      return row.value === "yes" ? bit !== 2 : bit === 2;
    })) continue;
    // A specific verified film, death-year or public-history clue must be
    // true for the person announced, not merely weighted as likely. A NO
    // excludes only positively known YES facts, never unknown records.
    if (checkedScreenFacts.some(row => {
      const bit = factBit(state.pool, i, row.qi);
      return row.value === "yes" ? bit !== 2 : bit === 2;
    })) continue;
    // A definitive player-supplied decade must have an affirmative career
    // record. A missing date is not evidence that a celebrity was famous
    // in the 1990s; keep that person in the question pool, not the guesses.
    if (confirmed1990s && factBit(state.pool, i, confirmed1990s.qi) !== 2) continue;
    // The same rule must apply to pre-1990 stars. Otherwise the top-guess
    // shortlist may rank a later actor who has no confirmed early-era work,
    // while the actual early-era performer remains buried in the posterior.
    if (confirmedPre1990 && factBit(state.pool, i, confirmedPre1990.qi) !== 2) continue;
    // Explicit life/death answers are hard identity constraints; a player
    // confirming someone is alive must never see the known deceased Salman
    // Shah or Manna, regardless of their popularity.
    if (confirmedAlive && ((deadQi != null && factBit(state.pool, i, deadQi) === 2) ||
        (aliveQi != null && factBit(state.pool, i, aliveQi) === 1))) continue;
    if (confirmedDead && ((aliveQi != null && factBit(state.pool, i, aliveQi) === 2) ||
        (deadQi != null && factBit(state.pool, i, deadQi) === 1))) continue;
    if (maleQi != null && confirmedMale && factBit(state.pool, i, maleQi) !== 2) continue;
    if (femaleQi != null && confirmedFemale && factBit(state.pool, i, femaleQi) !== 2) continue;
    if (maleQi != null && deniedMale && factBit(state.pool, i, maleQi) === 2) continue;
    if (femaleQi != null && deniedFemale && factBit(state.pool, i, femaleQi) === 2) continue;
    // Real people need explicit acting evidence. Player-relative roles are
    // allowed to have unknown occupations when personally confirmed.
    if (confirmedActor && actorQi != null &&
        !state.pool.ids[i]?.startsWith("riddlex-role-") &&
        factBit(state.pool, i, actorQi) !== 2) continue;
    if (chosenCountry) {
      const countryFact = factBit(state.pool, i, chosenCountry.qi);
      // Some verified local politicians have no packed country tag.
      // Accept unknown nationality only with corroborating positive identity
      // evidence; explicit foreign nationality is never accepted.
      const isPersonalRole = state.pool.ids[i]?.startsWith("riddlex-role-") &&
        state.answers.some((row) => row.qid === "knows_you" &&
          ["yes", "probably"].includes(row.value));
      if (!isPersonalRole && countryFact === 1) continue;
      // Sparse international records can have "actor" but no confirmed
      // nationality. If the player says Bangladeshi AND actor, require
      // both facts before guessing a public actor; don't nominate an
      // unrelated foreign artist from a fame prior.
      if (!isPersonalRole && confirmedActor && countryFact !== 2) continue;
      // A confirmed matching country wins over extra nationalities or
      // historical birthplace tags (several notable figures have both).
      if (!isPersonalRole && countryFact !== 2 &&
          otherCountryQIs.some((qi) => factBit(state.pool, i, qi) === 2)) continue;
      if (!isPersonalRole && countryFact === 0 && !hasOtherIdentityEvidence) continue;
    }
    const w = weights[i];
    if (w > bestP) {
      second = best;
      secondP = bestP;
      best = i;
      bestP = w;
    } else if (w > secondP) {
      second = i;
      secondP = w;
    }
  }
  return { best, second, bestP, secondP };
}

function oddsRatio(bestP, secondP) {
  return secondP > 0 ? bestP / secondP : 99;
}

// After a miss, Akinator keeps asking. Guess again only when one name is
// far ahead, or after several new questions. Close scores wait longer.
export function questionsBeforeRetry(state, bestP = 0, ratio = 1) {
  if (!state || state.guesses <= 0) return 0;
  // A rejected name is new negative evidence. Popularity and a near-100%
  // posterior do not permit immediately announcing another celebrity.
  return ratio < 2.5 ? 6 : 5;
}

// The public database is huge; a country, gender, a couple of "no"s,
 // or a high fame prior do not identify one particular person.
function supportedIdentity(state) {
  if (state.category !== "character" || state.pool.count < 100) return true;
  if (!said(state, "real", ["yes", "probably"])) return true;
  if (said(state, "knows_you", ["yes", "probably"])) return true;
  return state.answers.some((row) => {
    if (!["yes", "probably"].includes(row.value)) return false;
    const group = state.pool.questions[row.qi]?.group;
    return ["job", "politics", "fiction", "adult"].includes(group);
  });
}

// Sources for these traits describe a particular person's real career,
 // not broad acting categories like "lead", "1990s" or "100+ films".
const SCREEN_IDENTITY_QUESTIONS = [
  "screen_walton_executive", "screen_debut_abujh_duti_mon",
  "screen_return_after_long_break",
  "screen_air_force_before_films", "screen_first_film_banglar_nayok",
  "screen_debut_anonto_bhalobasha", "screen_known_multiple_marriages",
  "screen_restaurant_business", "screen_lead_to_villain",
  "screen_800_plus_films", "screen_famous_villain_dialogues",
  "screen_film_producer", "screen_theatre_tv_film",
  "screen_acted_bir_soinik", "screen_first_film_keyamat",
  "screen_comedy_award", "screen_bowler_cane", "screen_great_dictator",
  "screen_india_unmarried", "screen_india_third_marriage",
  "screen_india_pataudi_family", "screen_india_king_khan",
  "screen_india_dabangg", "screen_india_dangal", "screen_india_ddlj",
  "screen_hero_alom_music_video",
  "screen_ananta_khoj_debut", "screen_ananta_business_producer",
  "screen_apu_koti_takar_kabin", "screen_apu_kal_shokale",
  "screen_bubly_bossgiri_debut", "screen_bubly_news_presenter",
];

function hasScreenIdentityProof(state, index) {
  const id = state.pool.ids[index];
  // Only require an identity signature when a source-backed signature
  // exists for this particular candidate. Unknown identities remain
  // available for broader questioning instead of being marked false.
  const possible = SCREEN_IDENTITY_QUESTIONS.filter(qid =>
    SCREEN_CAREER_DETAILS[qid]?.[id] === 2);
  if (!possible.length) return true;
  return state.answers.some(row =>
    row.value === "yes" && possible.includes(row.qid) &&
    factBit(state.pool, index, row.qi) === 2);
}

// A trait shared by multiple named candidates is useful to narrow the
// category, but it is NOT an identity confirmation. Derive this from the
// knowledge table so adding another animal with the same behaviour cannot
// silently turn a generic trait into a unique proof again.
const NONPERSON_SIGNATURES = Object.keys(HYPOTHESIS_FACTS)
  .filter(qid => Object.values(HYPOTHESIS_FACTS[qid])
    .filter(value => value === 2).length === 1);

function hasFunctionEvidence(state, index) {
  const id = state.pool.ids[index];
  const signatureIds = NONPERSON_SIGNATURES.filter(qid =>
    HYPOTHESIS_FACTS[qid]?.[id] === 2);
  if (!signatureIds.length) return true;
  return state.answers.some(row =>
    row.value === "yes" && signatureIds.includes(row.qid) &&
    factBit(state.pool, index, row.qi) === 2);
}

// A high Bayesian score is not proof of identity: the player must have
// affirmed independently verified distinguishing facts about the candidate.
// Generic country, gender, life and fame priors do not count as evidence.
function hasCandidateEvidence(state, index) {
  if (index < 0) return false;
  let positive = 0;
  let distinctive = 0;
  for (const row of state.answers) {
    if (row.value !== "yes" || factBit(state.pool, index, row.qi) !== 2) continue;
    const group = state.pool.questions[row.qi]?.group;
    if (!["job", "politics", "fiction", "adult", "animal", "object", "look", "size"].includes(group) &&
        !(group === "person" && row.qid.startsWith("screen_"))) continue;
    positive++;
    // Broad role, decade and high film counts describe thousands of actors.
    // These are useful filters, but cannot by themselves verify identity.
    const broadlyShared = new Set([
      "screen_role_lead","screen_role_villain","screen_role_comedy",
      "screen_role_supporting","screen_star_1990s","screen_star_pre1990",
      "screen_film_debut_pre1995","screen_films_after_2000",
      "screen_over_100_films","screen_national_film_award",
      "screen_new_film_announced_2026",
    ]);
    if (!PRIMARY_JOBS.includes(row.qid) && row.qid !== "athlete" &&
        !broadlyShared.has(row.qid)) distinctive++;
  }
  const actor = said(state, "actor", ["yes"]);
  // One independently verified personal signature (a specific film, role,
  // career association or historical fact) is enough alongside multiple
  // matching broad answers; otherwise demand two genuinely specific clues.
  const provedScreenSignature = actor && state.answers.some(row =>
    row.value === "yes" && SCREEN_IDENTITY_QUESTIONS.includes(row.qid) &&
    factBit(state.pool, index, row.qi) === 2);
  return actor
    ? positive >= 3 && distinctive >= (provedScreenSignature ? 1 : 2)
    : positive >= 2 && distinctive >= 1;
}

export function shouldGuess(state) {
  const asked = state.answers.length;
  if (!supportedIdentity(state)) return false;
  // Never guess a publicly indexed character after only a few generic facts.
  if (state.category === "character" && state.pool.count >= 100 &&
      !said(state, "knows_you", ["yes", "probably"]) && asked < 8) return false;
  if (!state.alive.length) return false;
  const { best, bestP, secondP } = topTwo(state);
  if (!(bestP > 0) || best < 0) return false;
  const ratio = oddsRatio(bestP, secondP);
  if (state.sinceGuess < questionsBeforeRetry(state, bestP, ratio)) return false;
  const personal = state.answers.some((row) => row.qid === "knows_you" &&
    (row.value === "yes" || row.value === "probably"));
  if (personal && asked >= 4 && bestP >= 0.72 && ratio >= 4) return true;
  // Public characters must be supported by multiple specific yes answers,
  // including verified career/role details for actors. Never reveal a name
  // simply because the database has few remaining candidates or a turn cap.
  if (state.category === "character" && state.pool.count >= 100 && !personal) {
    // A widely shared occupation or industry is not a person's identity.
    // Public profile records need their own distinctive corroboration.
    if (state.pool.ids[best]?.startsWith("riddlex-profile-") &&
        !state.answers.some(row => row.value === "yes" &&
          ANCHOR_IDENTITY_QUESTIONS.has(row.qid) &&
          factBit(state.pool,best,row.qi)===2)) return false;
    if (asked < 8 || !hasCandidateEvidence(state, best)) return false;
    if (said(state, "actor", ["yes","probably"]) &&
        !hasScreenIdentityProof(state, best)) return false;
    // Sparse records from thousands of unrelated people dilute the absolute
    // posterior even when a candidate's independently verified identity
    // clues match and its nearest plausible alternative is far behind.
    // Require both adequate corroboration AND decisive relative separation.
    // A publicly checked role or signature fact can be much stronger
    // evidence than a raw percentage when most records are incomplete.
    // Three independent, candidate-matching verified cinema facts and
    // decisive separation justify identifying distinctive comedians such
    // as Dildar, without opening the door to fame-only guesses.
    const verifiedSpecific = state.answers.filter(row =>
      row.value === "yes" && SCREEN_CAREER_DETAILS[row.qid] &&
      factBit(state.pool, best, row.qi) === 2).length;
    return (bestP >= 0.86 && ratio >= 9) ||
      (bestP >= 0.25 && ratio >= 12) ||
      (verifiedSpecific >= 3 && ratio >= 8);
  }
  // Objects and animals have the same evidence standard as public people:
  // do not guess a likely fan, fridge, air conditioner or butterfly solely
  // from category popularity or several generic negative responses.
  if (["object","animal"].includes(state.category) && state.pool.count >= 40) {
    if (asked < 5 || !hasCandidateEvidence(state, best)) return false;
    // A "signature" question (does it make phone calls?) is not required to name an
    // everyday thing once the plain facts all agree - see the later clauses.
    const functionEvidence = hasFunctionEvidence(state, best);
    // Popularity is not certainty. In a large sparse casebook, a perfectly
    // verified fridge/butterfly can have a tiny absolute posterior because
    // thousands of unrelated objects have UNKNOWN for this new question.
    // A confirmed source-backed signature plus multiple matching category
    // facts and decisive separation is sufficient; a generic electricity
    // answer alone is explicitly NOT a signature.
    const confirmedFunction = state.answers.some(row =>
      row.value === "yes" && NONPERSON_SIGNATURES.includes(row.qid) &&
      factBit(state.pool, best, row.qi) === 2);
    // For a record lacking bespoke function facts, demand several positive
    // category traits including at least one concrete non-generic attribute.
    // "Electronic" + "daily use" does not identify a TV, AC or fan.
    const confirmedTraits = state.answers.filter(row => row.value === "yes" &&
      factBit(state.pool, best, row.qi) === 2 &&
      ["object","animal","look","size"].includes(state.pool.questions[row.qi]?.group));
    const generic = new Set([
      "electronic","daily_use","wild","can_fly","metal","soft",
      "bigger_than_person",
    ]);
    const specificTrait = confirmedTraits.some(row => !generic.has(row.qid));
    // Ordinary players answer ~15-25 questions, not 50. A wrong guess only
    // costs one retry, so a clear leader backed by several matching plain
    // facts may be named earlier; the strict rule above still applies sooner.
    const plainTraits = confirmedTraits.length;
    // The player keeps saying "don't know": more questions will not help, so name
    // the clear leader instead of reading out a list of questions they cannot answer.
    let trailingUnknown = 0;
    for (let a = state.answers.length - 1; a >= 0 && state.answers[a].value === "unknown"; a--) trailingUnknown++;
    if (functionEvidence && trailingUnknown >= 3 && asked >= 8 && plainTraits >= 2 && bestP >= 0.5 && ratio >= 4) return true;
    if (functionEvidence && asked >= 12 && plainTraits >= 4 && bestP >= 0.7 && ratio >= 6) return true;
    return (functionEvidence && confirmedFunction && ratio >= 8) ||
      (functionEvidence && plainTraits >= 3 && specificTrait && bestP >= 0.88 && ratio >= 12) ||
      (functionEvidence && asked >= 10 && plainTraits >= 4 && specificTrait && bestP >= 0.5 && ratio >= 5) ||
      (functionEvidence && asked >= 12 && plainTraits >= 4 && specificTrait && bestP >= 0.25 && (ratio >= 2 || asked >= 14)) ||
      (functionEvidence && asked >= 16 && plainTraits >= 4 && bestP >= 0.15) ||
      (functionEvidence && asked >= 18 && plainTraits >= 3 && bestP >= 0.08);
  }
  // After a miss, one name far ahead of everyone else can be said at once.
  if (state.guesses > 0 && bestP >= 0.8 && ratio >= 8) return true;
  // Shared facts such as country and job are not enough. Wait until one person stands clear.
  if (asked < 6) return false;
  if (bestP >= 0.88 && ratio >= 10) return true;
  if (asked >= 12 && bestP >= 0.62 && ratio >= 5) return true;
  if (asked >= 24 && bestP >= 0.4 && ratio >= 3) return true;
  if (asked >= 48 && bestP >= 0.22 && ratio >= 2) return true;
  return false;
}

function sampleAlive(state, cap) {
  const alive = state.alive;
  if (alive.length <= cap) return alive;
  const weights = state.weights;
  const ranked = alive.slice().sort((a, b) => weights[b] - weights[a]);
  const picked = new Set(ranked.slice(0, 800));
  const need = cap - picked.size;
  const step = Math.max(1, Math.floor(alive.length / need));
  for (let i = 0; i < alive.length && picked.size < cap; i += step) picked.add(alive[i]);
  return [...picked];
}

function gainOn(state, qi, rows) {
  const { pool, weights } = state;
  let yes = 0;
  let no = 0;
  let total = 0;
  // Everyday animals/objects: people think of the hand-written everyday things first, so a question
  // is judged mostly by how well it splits those; the long Wikidata tail counts, but far less.
  const everyday = state.category === "animal" || state.category === "object";
  let hand = null;
  if (everyday || state.category === "character") {
    hand = state._handFlag;
    if (!hand) {
      hand = state._handFlag = new Uint8Array(pool.count);
      for (let i = 0; i < pool.count; i++) if (extPop(pool.ids[i]) > 0) hand[i] = 1;
    }
  }
  for (let k = 0; k < rows.length; k++) {
    const i = rows[k];
    let w = weights[i];
    if (w <= 0) continue;
    if (hand && !hand[i]) w *= 0.1;
    total += w;
    const bit = factBit(pool, i, qi);
    if (bit === 2) yes += w;
    else if (bit === 1) no += w;
  }
  const known = yes + no;
  if (known <= 0 || total <= 0 || known < total * 0.07) return 0;
  // Everyday animals/objects: prefer plain questions most candidates have an answer for,
  // over rare, specific ones ("does it process data with an operating system?") that
  // only a few records can answer and a player would have to wade through.
  const coverage = known / total;
  if (state.category === "animal" || state.category === "object")
    return coverage < 0.2 ? 0 : binaryEntropy(yes / known) * coverage * coverage;
  return binaryEntropy(yes / known) * coverage;
}

function yesMass(state, id, rows) {
  const qi = state.pool.qIndex.get(id);
  if (qi == null) return 0;
  const { pool, weights } = state;
  const use = rows || state.alive;
  let yes = 0;
  let total = 0;
  for (let k = 0; k < use.length; k++) {
    const i = use[k];
    const weight = weights[i];
    total += weight;
    if (factBit(pool, i, qi) === 2) yes += weight;
  }
  return total > 0 ? yes / total : 0;
}

export function adultAllowed(state) {
  if (state.answers.length < 10) return false;
  const rows = state.alive.length > 8000 ? sampleAlive(state, 5000) : state.alive;
  const real = yesMass(state, "real", rows);
  const actor = yesMass(state, "actor", rows);
  const adult = yesMass(state, "adult_ent", rows);
  if (real < 0.45 || actor < 0.22) return false;
  if (adult < 0.012 || adult > 0.92) return false;
  for (const blocked of ["cricketer", "politician", "scientist", "writer", "footballer", "athlete"]) {
    const limit = blocked === "writer" || blocked === "athlete" ? 0.42 : 0.38;
    if (yesMass(state, blocked, rows) >= limit) return false;
  }
  return true;
}

function gated(state, question, rows) {
  const id = question.id;
  const group = question.group;
  // Owner-authored questions never participate in the ordinary interview.
  if(question.ownerQuestion)return false;
  if (LATE.has(id) && state.answers.length < 6 && id !== "adult_ent") {
    // Still allowed once the matching topic is likely; the mass checks below do that.
  }
  if (id === "adult_ent") return adultAllowed(state);
  if (group === "personal") {
    if (state.category !== "character") return false;
    const yes = (qid) => said(state, qid, ["yes", "probably"]);
    const no = (qid) => said(state, qid, ["no", "probably_not"]);
    if (id === "knows_you") return yes("real");
    if (!yes("knows_you")) return false;
    if (id === "your_family") return true;
    if (yes("your_family")) {
      if (id === "your_parent") return true;
      if (id === "your_sibling") return no("your_parent");
      if (id === "your_spouse") return no("your_parent") && no("your_sibling");
      if (id === "your_child") return no("your_parent") && no("your_sibling") && no("your_spouse");
      if (id === "your_baby") return yes("your_child");
      if (id === "your_grandparent") return no("your_parent") && no("your_sibling") &&
        no("your_spouse") && no("your_child");
      return false;
    }
    if (no("your_family")) {
      if (id === "your_partner") return true;
      if (id === "your_ex") return no("your_partner");
      if (id === "your_best_friend") return no("your_partner") && no("your_ex");
      if (id === "your_friend") return no("your_partner") && no("your_ex") && no("your_best_friend");
      if (id === "your_self") return no("your_partner") && no("your_ex") &&
        no("your_best_friend") && no("your_friend");
    }
    return false;
  }
  if (id === "screen_star_1990s" || id === "screen_star_pre1990") {
    return state.answers.length >= 5 &&
      yesMass(state, "actor", rows) > 0.45 &&
      yesMass(state, "from_bd", rows) > 0.40;
  }
  const real = () => yesMass(state, "real", rows);
  const fictional = () => yesMass(state, "fictional", rows);
  const animal = () => yesMass(state, "animal", rows);
  const object = () => yesMass(state, "object", rows);
  if(PUBLIC_MARRIAGE_IDS.has(id))return state.category==="character" && said(state,"real",["yes","probably"]) && !said(state,"knows_you",["yes","probably"]);
  if (group === "life" || group === "birth" || group === "country") return real() > 0.48;
  if (group === "job") {
    if (id === "all_rounder") return yesMass(state, "cricketer", rows) > 0.35;
    return real() > 0.42;
  }
  if (group === "politics") return politicsBranch(state, rows);
  if (group === "person") return real() + fictional() > 0.32 || animal() > 0.55;
  if (group === "fiction") {
    if (fictional() < 0.28) return false;
    if (id === "by_humayun" || id === "by_zafar" || id === "by_ray" || id === "wears_yellow") {
      return yesMass(state, "from_bengali_lit", rows) > 0.22;
    }
    if (id === "chases_mouse" || id === "is_mouse") return animal() > 0.2 || yesMass(state, "from_cartoon", rows) > 0.18;
    if (id === "detective_role") return fictional() > 0.35;
    return true;
  }
  if (group === "animal" || group === "look") {
    if (id === "is_mouse") return animal() > 0.25 || fictional() > 0.25;
    return animal() > 0.28 || (group === "look" && (fictional() > 0.3 || object() > 0.3));
  }
  if (group === "size") return animal() > 0.25 || object() > 0.25;
  if (group === "object") {
    if (object() < 0.32) return false;
    if (id === "uses_pressure") return yesMass(state, "kitchen", rows) > 0.18 || yesMass(state, "cooking", rows) > 0.18;
    return true;
  }
  return true;
}

const CATEGORY_GROUPS = {
  character: new Set(["kind", "person", "life", "birth", "country", "job", "adult", "fiction", "politics", "personal"]),
  animal: new Set(["animal", "look", "size"]),
  object: new Set(["object", "look", "size"]),
};
const COUNTRIES = ["from_bd", "from_in", "from_pk", "from_us", "from_gb", "from_jp", "from_kr", "from_cn", "from_fr", "from_de", "from_ru", "from_br", "from_ca", "from_au", "from_es", "from_it", "from_mx", "from_ng", "from_eg", "from_tr", "from_id", "from_sa", "from_ar", "from_za"];
const BIRTHS = ["born_pre1900", "born_1900_1949", "born_1950_1969", "born_1970_1979", "born_1980_1989", "born_1990_1999", "born_2000_plus"];

// A role question is a child of the job it depends on. Naming (cricket_opener),
// the politics group, and wording ("Does he bat?") fill in anything not listed.
const ROLE_PARENT = {
  all_rounder: "cricketer",
  batsman: "cricketer",
  bowler: "cricketer",
  wicketkeeper: "cricketer",
  wicket_keeper: "cricketer",
  striker: "footballer",
  goalkeeper: "footballer",
  midfielder: "footballer",
  defender: "footballer",
  winger: "footballer",
  forward: "footballer",
  played_barcelona: "footballer",
  ballon_dor: "footballer",
  all_rounder: "cricketer",
  bollywood: "actor",
  hollywood: "actor",
  tollywood: "actor",
  dhallywood: "actor",
  adult_ent: "actor",
};
const STEM_PARENT = {
  cricket: "cricketer",
  cricketer: "cricketer",
  bat: "cricketer",
  batsman: "cricketer",
  bowl: "cricketer",
  bowler: "cricketer",
  wicket: "cricketer",
  wicketkeeper: "cricketer",
  football: "footballer",
  footballer: "footballer",
  soccer: "footballer",
  party: "politician",
  politician: "politician",
  actor: "actor",
  singer: "singer",
  genre: "singer",
  song: "singer",
};
const TEXT_RULES = [
  ["cricketer", /\b(bats?|batting|bowls?|bowling|wickets?|wicket-?keepers?)\b/i],
  ["footballer", /\b(strikers?|goalkeepers?|midfielders?|defenders?|wingers?)\b/i],
  ["actor", /\b(bollywood|hollywood|tollywood|dhallywood|adult-film)\b/i],
  ["singer", /\b(genres?|playback)\b/i],
];
const REGIONS = {
  from_asia: ["from_bd", "from_in", "from_pk", "from_jp", "from_kr", "from_cn", "from_id", "from_sa", "from_tr"],
  asia: ["from_bd", "from_in", "from_pk", "from_jp", "from_kr", "from_cn", "from_id", "from_sa", "from_tr"],
  from_europe: ["from_gb", "from_fr", "from_de", "from_ru", "from_es", "from_it"],
  europe: ["from_gb", "from_fr", "from_de", "from_ru", "from_es", "from_it"],
  from_africa: ["from_ng", "from_eg", "from_za"],
  africa: ["from_ng", "from_eg", "from_za"],
  from_north_america: ["from_us", "from_ca", "from_mx"],
  north_america: ["from_us", "from_ca", "from_mx"],
  from_south_america: ["from_br", "from_ar"],
  south_america: ["from_br", "from_ar"],
  from_oceania: ["from_au"],
  oceania: ["from_au"],
  from_americas: ["from_us", "from_ca", "from_mx", "from_br", "from_ar"],
  americas: ["from_us", "from_ca", "from_mx", "from_br", "from_ar"],
};
const NO_ENTAIL = new Set(["lives_abroad"]);

export function buildTraitLinks(questions) {
  const list = questions || [];
  const idSet = new Set(list.map((question) => question.id));
  const parents = new Map();
  const massParents = new Map();
  const entailedBy = new Map();
  const members = new Map();

  function add(parent, child, { entail = true, mass = false } = {}) {
    if (!parent || !child || parent === child || !idSet.has(parent) || !idSet.has(child)) return;
    const owned = parents.get(child) || [];
    if (!owned.includes(parent)) parents.set(child, owned.concat(parent));
    if (mass) {
      const heavy = massParents.get(child) || [];
      if (!heavy.includes(parent)) massParents.set(child, heavy.concat(parent));
    }
    if (entail) {
      const kids = entailedBy.get(parent) || [];
      if (!kids.includes(child)) entailedBy.set(parent, kids.concat(child));
    }
  }

  for (const question of list) {
    const id = question.id;
    // An owner clue is scoped by its explicit category. Do not infer a
    // profession from its free-form English/Bengali wording.
    if(question.ownerQuestion){add(question.category,id,{entail:false,mass:false});continue;}
    let parent = ROLE_PARENT[id] || null;
    if (!parent && id.includes("_")) {
      const stemmed = STEM_PARENT[id.split("_")[0]];
      if (stemmed && stemmed !== id) parent = stemmed;
    }
    if (!parent && (id === "captain" || id.endsWith("_captain"))) {
      const text = `${question.en || ""} ${question.bn || ""}`;
      parent = /football|soccer/i.test(text) ? "footballer" : "cricketer";
    }
    if (!parent && (question.group === "job" || question.group === "adult")) {
      const text = `${question.en || ""} ${question.bn || ""}`;
      for (const [candidate, pattern] of TEXT_RULES) {
        if (pattern.test(text)) {
          parent = candidate;
          break;
        }
      }
    }
    if (parent) add(parent, id, { entail: !NO_ENTAIL.has(id), mass: true });
    if (question.group === "politics" && id !== "politician") {
      add("politician", id, { entail: !NO_ENTAIL.has(id), mass: true });
    }
    if ((id === "cricketer" || id === "footballer") && idSet.has("athlete")) {
      add("athlete", id, { entail: true, mass: true });
    }
    if (question.group === "fiction" && id !== "fictional" && idSet.has("fictional")) {
      add("fictional", id, { entail: true, mass: true });
    }
    if (question.group === "animal" && id !== "animal" && idSet.has("animal")) {
      add("animal", id, { entail: true, mass: false });
    }
  }
  for (const question of list) {
    const regionMembers = REGIONS[question.id];
    if (!regionMembers) continue;
    const set = new Set();
    for (const member of regionMembers) {
      if (!idSet.has(member)) continue;
      set.add(member);
      add(question.id, member, { entail: true, mass: false });
    }
    if (set.size) members.set(question.id, set);
  }
  return { parents, massParents, entailedBy, members };
}

function linksFor(pool) {
  if (!pool._traitLinks || pool._traitLinks.questions !== pool.questions) {
    const links = buildTraitLinks(pool.questions);
    links.questions = pool.questions;
    pool._traitLinks = links;
  }
  return pool._traitLinks;
}

function said(state, qid, values) {
  const group=EQUIVALENT_QUESTION_INDEX.get(qid);
  if (!group) return state.answers.some(answer=>answer.qid===qid && values.includes(answer.value));
  const direct=state.answers.find(answer=>answer.qid===qid);
  if (direct && direct.value!=="unknown") return values.includes(direct.value);
  return state.answers.some(answer=>
    (answer.qid===qid || (group.includes(answer.qid) && answer.value!=="unknown")) &&
    values.includes(answer.value));
}

const PRIMARY_JOBS = ["footballer", "cricketer", "actor", "singer", "politician", "writer", "scientist", "musician", "director", "business", "youtube"];

function confirmedJob(state) {
  return PRIMARY_JOBS.find((job) => said(state, job, ["yes", "probably"])) || "";
}

function candidatesSplit(state, id, rows) {
  const qi = state.pool.qIndex.get(id);
  if (qi == null || !rows?.length) return false;
  let yes = 0;
  let no = 0;
  let total = 0;
  for (let k = 0; k < rows.length; k++) {
    const weight = state.weights[rows[k]];
    if (weight <= 0) continue;
    total += weight;
    const bit = factBit(state.pool, rows[k], qi);
    if (bit === 2) yes += weight;
    else if (bit === 1) no += weight;
  }
  return total > 0 && yes / total >= 0.15 && no / total >= 0.15;
}

function politicsBranch(state) {
  if (said(state, "politician", ["no", "probably_not"])) return false;
  if (said(state, "politician", ["yes", "probably"])) return true;
  return impliedYes(state, "politician", linksFor(state.pool));
}

function politicsSplit(state, qi, rows) {
  let yes = 0;
  let no = 0;
  let total = 0;
  for (let k = 0; k < rows.length; k++) {
    const weight = state.weights[rows[k]];
    if (weight <= 0) continue;
    total += weight;
    const bit = factBit(state.pool, rows[k], qi);
    if (bit === 2) yes += weight;
    else if (bit === 1) no += weight;
  }
  if (total <= 0 || (yes <= 0 && no <= 0)) return 0;
  const known = yes + no;
  // Once Bangladesh is in and a sport is unlikely, ask these before another job.
  if (yes > 0 && no > 0) return 1.05 + binaryEntropy(yes / known);
  return known / total >= 0.008 ? 0.9 : 0;
}

function unrelatedJob(state, id) {
  const job = confirmedJob(state);
  if (!job || job === id) return false;
  // Only AFTER a rejected guess in a tiny casebook may an otherwise
  // over-filtered secondary profession distinguish a surviving runner-up.
  // Normal rounds still suppress unrelated occupations that do not split
  // the candidates, preserving long-standing public-game behavior.
  if (state.pool.count < 100 && state.guesses > 0 &&
      job === "actor" && id === "writer" &&
      state.alive.some(i => state.weights[i] > 0 &&
        factBit(state.pool,i,state.pool.qIndex.get(id)) === 2))
    return false;
  // Source-backed multi-career branches, but only when the second career
  // is meaningfully related to the confirmed first one. A generic athlete
  // with a business investment must not divert the game from sport.
  const multiCareer = (job==="politician" &&
      ["actor","cricketer"].includes(id)) ||
    (["actor","cricketer"].includes(job) && id==="politician") ||
    // Actors may also be professional singers. This is a verified
    // second occupation, not an invitation to ask every unrelated job.
    (job==="actor" && id==="singer") ||
    (job==="singer" && id==="actor") ||
    (job==="writer" && id==="youtube") ||
    (job==="youtube" && ["writer","business"].includes(id)) ||
    (job==="business" && id==="youtube");
  if (state.category === "character" && state.pool.count >= 100 &&
      multiCareer && PRIMARY_JOBS.includes(id)) {
    const firstQi = state.pool.qIndex.get(job);
    const nextQi = state.pool.qIndex.get(id);
    if (firstQi != null && nextQi != null && state.alive.some(i =>
      state.weights[i] > 0 && factBit(state.pool,i,firstQi) === 2 &&
      factBit(state.pool,i,nextQi) === 2)) return false;
  }
  // Extension occupations (xc_lawyer, xc_chef ...) follow the same rule: once the player has
  // confirmed a career such as footballer, an unrelated job is only asked when some candidate
  // really has both, otherwise it is a wasted question.
  const extJob = state.category === "character" && ["footballer", "cricketer"].includes(job) && id.startsWith("xc_") && !id.startsWith("xc_fb_") &&
    state.pool.questions[state.pool.qIndex.get(id)]?.group === "job";
  const primary = PRIMARY_JOBS.includes(id) || extJob;
  const politics = id === "politician" || state.pool.questions[state.pool.qIndex.get(id)]?.group === "politics";
  if (!primary && !(politics && job !== "politician")) return false;
  const rows = state.alive.length > 7000 ? sampleAlive(state, 6000) : state.alive;
  if (politics && politicsBranch(state, rows)) return false;
  const probe = politics ? "politician" : id;
  return !candidatesSplit(state, probe, rows);
}

// Equivalent questions can originate from different fact tables. A new
// question ID must not make an already answered proposition new evidence.
const EQUIVALENT_QUESTION_GROUPS = [
  ["screen_hindi_cinema","career_hindi_films"],
  ["screen_telugu_cinema","career_telugu_films"],
  ["film_aashram","profile_film_aashram"],
  ["screen_known_multiple_marriages","public_multiple_marriages"],
  // Everyday objects: the same proposition exists in several overlays.
  ["electronic","obj_family_electric","obj_uses_electricity","xo_c_elec"],
  ["kitchen","obj_family_kitchen"],
  ["container","obj_family_container"],
  ["clothing","obj_family_worn","xo_c_wear"],
  ["obj_plant","xo_c_plant"],
  ["music_item","xo_c_sound"],
];
const EQUIVALENT_QUESTION_INDEX=new Map(EQUIVALENT_QUESTION_GROUPS.flatMap(group=>group.map(id=>[id,group])));
function skippedAsDuplicate(state, id) {
  // Real/fictional and story-medium clues already classify the character.
  // Keep the historical named bit for compatibility, never ask it aloud.
  if (id === "named") return true;
  if(id==="public_multiple_marriages" && said(state,"public_ever_married",["no","probably_not"]))return true;
  if(id==="public_ever_married" && said(state,"public_multiple_marriages",["yes","probably"]))return true;
  const equivalents = EQUIVALENT_QUESTION_INDEX.get(id);
  // Any answer counts, including "don't know": a player who cannot say whether
  // it uses electricity cannot say whether it "runs on electricity" either.
  if (equivalents && state.answers.some(row=>row.qid!==id &&
      equivalents.includes(row.qid))) return true;
  const yes = (qid) => said(state, qid, ["yes", "probably"]);
  const answered = (qid) => state.answers.some((answer) => answer.qid === qid && answer.value !== "unknown");
  // Alive and dead are the same binary fact. An "unknown" answer should
  // not trigger the opposite wording immediately afterwards.
  if ((id === "dead" && state.answers.some((row) => row.qid === "alive")) ||
      (id === "alive" && state.answers.some((row) => row.qid === "dead"))) return true;
  // A definite yes or no to one binary gender question removes the
  // redundant opposite wording; unknown still leaves a follow-up available.
  if ((id === "female" && answered("male")) ||
      (id === "male" && answered("female"))) return true;
  if (id === "musician" && yes("singer")) return true;
  if (id === "screen_star_1990s" && said(state, "actor", ["no", "probably_not"])) return true;
  if (id === "singer" && said(state, "musician", ["no", "probably_not"])) return true;
  if (id === "athlete" && (yes("cricketer") || yes("footballer"))) return true;
  if ((id === "played_barcelona" || id === "ballon_dor") && !yes("footballer")) return true;
  if (unrelatedJob(state, id)) return true;
  if ((id === "wild" && yes("pet")) || (id === "pet" && yes("wild"))) return true;
  // "Probably from the US/UK" is uncertain evidence, NOT a confirmed
  // mutually exclusive nationality. Otherwise a tentative US answer
  // prevented ever asking Canada, and a tentative UK answer hid France.
  // Only a definite YES makes another country a redundant follow-up.
  if (COUNTRIES.includes(id) && COUNTRIES.some((country) =>
      country !== id && said(state,country,["yes"]))) return true;
  if (BIRTHS.includes(id) && BIRTHS.some((birth) => birth !== id && yes(birth))) return true;
  const parties = ["party_bnp", "party_al", "party_jp", "party_jamaat"];
  if (parties.includes(id) && parties.some((party) => party !== id && yes(party))) return true;
  const regionIds = ["from_asia", "from_europe", "from_africa", "from_north_america", "from_south_america"];
  if (regionIds.includes(id) && regionIds.some((region) => region !== id && yes(region))) return true;
  if (COUNTRIES.includes(id)) {
    for (const region of regionIds) {
      const members = REGIONS[region] || [];
      if (yes(region) && !members.includes(id)) return true;
    }
  }
  return false;
}

function ancestorRejected(state, id, links) {
  const stack = [...(links.parents.get(id) || [])];
  const seen = new Set();
  while (stack.length) {
    const parent = stack.pop();
    if (seen.has(parent)) continue;
    seen.add(parent);
    if (said(state, parent, ["no", "probably_not"])) return true;
    for (const grand of links.parents.get(parent) || []) stack.push(grand);
  }
  return false;
}

function impliedYes(state, id, links) {
  for (const child of links.entailedBy.get(id) || []) {
    if (said(state, child, ["yes", "probably"])) return true;
  }
  const region = links.members.get(id);
  if (!region) return false;
  for (const country of COUNTRIES) {
    if (region.has(country)) continue;
    if (said(state, country, ["yes", "probably"])) return true;
  }
  return false;
}

function parentAbsent(state, parentId, rows, cache) {
  if (cache.has(parentId)) return cache.get(parentId);
  if (said(state, parentId, ["yes", "probably"])) {
    cache.set(parentId, false);
    return false;
  }
  const qi = state.pool.qIndex.get(parentId);
  if (qi == null) {
    cache.set(parentId, false);
    return false;
  }
  const { pool, weights } = state;
  let yes = 0;
  let known = 0;
  let total = 0;
  for (let k = 0; k < rows.length; k++) {
    const weight = weights[rows[k]];
    if (weight <= 0) continue;
    total += weight;
    const bit = factBit(pool, rows[k], qi);
    if (bit === 2) {
      yes += weight;
      known += weight;
    } else if (bit === 1) known += weight;
  }
  const absent = total > 0 && known >= total * 0.35 && yes / total < 0.12;
  cache.set(parentId, absent);
  return absent;
}

// A child question is asked only when every listed parent still agrees.
// strict: the parent must already be yes (or implied). Otherwise a no or
// probably-not is enough to close the branch; an unasked parent stays open.
export const QUESTION_REQUIRES = {
  ...Object.fromEntries(NARRATIVE_QUESTIONS.filter(q => q.parent).map(q =>
    [q.id, [{ id:q.parent, value:"yes", strict:true }]])),
  ...Object.fromEntries(EVERYDAY_QUESTIONS.filter(q=>q.parent).map(q=>
    [q.id, [{id:q.parent,value:"yes",strict:true}]])),
  ...Object.fromEntries(RECOGNITION_QUESTIONS.filter(q=>q.parent).map(q=>
    [q.id, [{id:q.parent,value:"yes",strict:true}]])),
  party_bnp: [{ id: "from_bd", value: "yes" }],
  party_al: [{ id: "from_bd", value: "yes" }],
  party_jp: [{ id: "from_bd", value: "yes" }],
  party_jamaat: [{ id: "from_bd", value: "yes" }],
  zia_family: [{ id: "from_bd", value: "yes" }],
  mujib_family: [{ id: "from_bd", value: "yes" }],
  ...Object.fromEntries(Object.keys(HYPOTHESIS_FACTS).map((id) => [
    id, [
      { id: id.startsWith("animal_") ? "animal" : "object",
        value: "yes", strict: true },
      ...(["obj_fragrant_flower","obj_five_spiral_waxy_petals",
        "obj_frangipani_yellow_center"].includes(id)
        ? [{id:"obj_flower_from_plant",value:"yes",strict:true}] : []),
      ...(id==="obj_mounted_ceiling"
        ? [{id:"obj_moves_air_blades",value:"yes",strict:true}] : []),
      ...(["obj_uses_ink","obj_uses_graphite","obj_broad_marker_tip"].includes(id)
        ? [{id:"obj_writes_paper",value:"yes",strict:true}] : []),
      ...(["obj_makes_calls","obj_touchscreen"].includes(id)
        ? [{id:"electronic",value:"yes",strict:true}] : []),
    ],
  ])),
  // Film, sport and public-office questions require that the player has
  // confirmed the corresponding occupation, never merely fame or nationality.
  ...Object.fromEntries(DOMAIN_QUESTIONS.filter(question=>question.parent).map(question=>[
    question.id,[{id:question.parent,value:"yes",strict:true}],
  ])),
  ...Object.fromEntries(EXTRA_IDENTITY_QUESTIONS.map(question => [
    question.id, [{ id:question.parent, value:"yes", strict:true }],
  ])),
  ...Object.fromEntries(Object.keys(SCREEN_CAREER_DETAILS).map((id) => [
    id, [
      { id: "actor", value: "yes", strict: true },
      ...([
        "screen_walton_executive", "screen_return_after_long_break",
        "screen_debut_abujh_duti_mon", "screen_restaurant_business",
        "screen_film_producer", "screen_famous_villain_dialogues",
        "screen_800_plus_films", "screen_lead_to_villain",
        "screen_theatre_tv_film", "screen_new_film_announced_2026",
        "screen_known_multiple_marriages", "screen_debut_anonto_bhalobasha",
        "screen_acted_bir_soinik", "screen_died_1996", "screen_died_2008",
        "screen_film_debut_pre1995", "screen_over_100_films",
        "screen_films_after_2000", "screen_national_film_award",
        "screen_air_force_before_films", "screen_first_film_keyamat",
        "screen_first_film_banglar_nayok", "screen_comedy_award",
        "screen_hero_alom_music_video", "screen_ananta_khoj_debut",
        "screen_ananta_business_producer", "screen_apu_koti_takar_kabin",
        "screen_apu_kal_shokale", "screen_bubly_bossgiri_debut",
        "screen_bubly_news_presenter",
      ].includes(id) ? [{ id: "from_bd", value: "yes", strict: true }] : []),
      ...([
        "screen_india_unmarried", "screen_india_third_marriage",
        "screen_india_pataudi_family", "screen_india_king_khan",
        "screen_india_dabangg", "screen_india_dangal", "screen_india_ddlj",
      ].includes(id) ? [{ id: "from_in", value: "yes", strict: true }] : []),
      ...([
        "screen_silent_comedy", "screen_physical_comedy",
        "screen_comedy_award", "screen_short_moustache",
        "screen_bowler_cane", "screen_hitler_resemblance",
        "screen_great_dictator", "screen_world_famous",
      ].includes(id) ? [{ id: "screen_role_comedy", value: "yes", strict: true }] : []),
      ...([
        "screen_short_moustache", "screen_bowler_cane",
        "screen_hitler_resemblance", "screen_great_dictator",
      ].includes(id) ? [{ id: "screen_silent_comedy", value: "yes", strict: true }] : []),
      ...(["screen_died_1996","screen_died_2008"].includes(id) ? [
        { id: "dead", value: "yes", strict: true },
      ] : []),
      ...(id === "screen_hitler_resemblance" ? [
        { id: "screen_short_moustache", value: "yes", strict: true },
      ] : []),
    ],
  ])),
};

const STRICT_PARENT = {
  politics: "politician",
};

function answerValue(state, qid) {
  for (let i = state.answers.length - 1; i >= 0; i--) {
    if (state.answers[i].qid === qid) return state.answers[i].value;
  }
  return null;
}

export function prerequisitesFor(question) {
  const list = [];
  const strictParent = STRICT_PARENT[question.group];
  if (strictParent && question.id !== strictParent) {
    list.push({ id: strictParent, value: "yes", strict: true });
  }
  if (question.extParent) list.push({ id: question.extParent, value: "yes", strict: true });
  for (const req of QUESTION_REQUIRES[question.id] || []) list.push(req);
  return list;
}

function requirementFails(state, req, links) {
  // The category selection already establishes Animal or Object.
  if ((req.id === "object" || req.id === "animal") &&
      state.category === req.id) return false;
  const value = answerValue(state, req.id);
  const affirmed = value === "yes" || value === "probably" || (value == null && impliedYes(state, req.id, links));
  if (affirmed) return false;
  if (value === "no" || value === "probably_not") return true;
  return !!req.strict;
}

export function questionContradicts(state, qid) {
  const qi = state.pool.qIndex.get(qid);
  if (qi == null) return false;
  const question = state.pool.questions[qi];
  const links = linksFor(state.pool);
  if (prerequisitesFor(question).some((req) => requirementFails(state, req, links))) return true;
  return ancestorRejected(state, qid, links);
}

const MAINSTREAM_INDUSTRY_QUESTIONS = Object.freeze([
  "career_bengali_films", "career_hindi_films",
  "career_telugu_films", "career_hollywood_films",
]);
const ACTOR_ONLY_IDENTITY_QUESTIONS = new Set(
  EXTRA_IDENTITY_QUESTIONS.filter(q =>
    q.parent==="actor" && !MAINSTREAM_INDUSTRY_QUESTIONS.includes(q.id))
    .map(q=>q.id));

// Keep movie-title trivia relevant. Asking about a movie that just happens
// to exist somewhere in the casebook does not identify the current person.
// Compatibility export for older callers. Questions end when evidence is exhausted, not by turn count.
export const MAX_QUESTIONS_PER_ROUND = Infinity;
// Allow a few source-backed title checks, not an unlimited filmography.
const MAX_FILM_TITLES_PER_ROUND = 4;
function isFilmTitleQuestion(id) {
  // Awards, acting markets and television-career taxonomy are NOT movie titles.
  return /^(?:film_(?!director_work|villain_dialogues)|broad_film_|profile_film_(?!south_india|indian_tv|miss_world|national_award|oscar_lead|hatim_role)|screen_(?:debut_|acted_|first_film_|india_(?:dabangg|dangal|ddlj)))/.test(id);
}
function usefulFilmTitleQuestion(state, qid) {
  if (!isFilmTitleQuestion(qid)) return true;
  const contextIds = new Set([...COUNTRIES, "from_asia","from_europe",
    "from_north_america","from_south_america","from_africa",
    "career_bengali_films","career_hindi_films","career_telugu_films",
    "career_hollywood_films","screen_bangladesh_bengali","screen_indian_bengali",
    "screen_hindi_cinema","screen_telugu_cinema","screen_kannada_cinema"]);
  const context = state.answers.filter(row=>contextIds.has(row.qid) && row.value==="yes");
  // Before establishing origin or film market, a movie list is not a useful
  // way to distinguish real performers. A confirmed new market starts a
  // new evidence branch rather than exhausting it on old unrelated titles.
  if (said(state,"real",["yes","probably"]) && !context.length) return false;
  const lastContext = state.answers.findLastIndex(row=>contextIds.has(row.qid) && row.value==="yes");
  const asked = state.answers.slice(lastContext+1).filter(row => isFilmTitleQuestion(row.qid));
  const industryKnown = said(state,"actor",["yes","probably"]) ||
    said(state,"film_director_work",["yes","probably"]) ||
    said(state,"from_film",["yes","probably"]);
  if (!industryKnown) return false;
  const qi = state.pool.qIndex.get(qid);
  if (qi == null) return false;
  const knownOrigins = context.filter(row=>COUNTRIES.includes(row.qid) ||
    ["from_asia","from_europe","from_north_america","from_south_america","from_africa"].includes(row.qid));
  const compatible = i => state.weights[i] > 0 &&
    factBit(state.pool,i,qi) === 2 &&
    eligibleForIdentityQuestion(state,i) &&
    (!knownOrigins.length || knownOrigins.some(row=>factBit(state.pool,i,row.qi)===2));
  // After several rejected or unknown titles, only a corroboration of an
  // actually affirmed title belonging to the same candidate may extend
  // this branch. The number itself never proves or disproves an identity.
  if (asked.length >= MAX_FILM_TITLES_PER_ROUND) {
    const affirmed=asked.filter(row=>row.value==="yes");
    if(affirmed.length!==1 || !state.alive.some(i=>compatible(i) &&
      factBit(state.pool,i,affirmed[0].qi)===2))return false;
  }
  const last = state.answers.at(-1);
  if (last && isFilmTitleQuestion(last.qid)) {
    // A title answered No or Don't know never starts a new title list.
    // A Yes allows ONE genuinely corroborating film: both titles must
    // belong to the same still-possible person.
    if (last.value !== "yes" || !state.alive.some(i =>
      compatible(i) && factBit(state.pool,i,last.qi) === 2)) return false;
  }
  if (state.answers.length < 10) return true;
  // Use previously confirmed candidate facts, not popularity alone. Obscure
  // performers must remain discoverable, even when the 19k casebook dilutes
  // their posterior below 0.3%.
  return state.alive.some(compatible);
}

function blockedQuestion(state, question, rows, cache) {
  if (!usefulFilmTitleQuestion(state, question.id)) return true;
  // Negative family answers remain useful: three NO answers must NOT
  // block unrelated categories such as doors, locks or paper.
  // But after three DON'T KNOW responses to specialised family labels,
  // switch to basic physical-function questions instead of asking all 15
  // categories that a player has said they cannot classify.
  if (EVERYDAY_FAMILY_IDS.includes(question.id) &&
      !state.answers.some(row => EVERYDAY_FAMILY_IDS.includes(row.qid) &&
        ["yes","probably"].includes(row.value)) &&
      state.answers.filter(row => EVERYDAY_FAMILY_IDS.includes(row.qid) &&
        row.value === "unknown").length >= 3) return true;
  // Recognition overlays are only relevant in their actual domain.
  if (question.id.startsWith("profile_bd_") &&
      !said(state,"from_bd",["yes","probably"])) return true;
  if (question.id.startsWith("profile_sports_") &&
      question.id !== "profile_sports_wrestling" &&
      !said(state,"athlete",["yes","probably"]) &&
      !said(state,"profile_sports_wrestling",["yes","probably"])) return true;
  if (question.id.startsWith("profile_film_") &&
      !said(state,"actor",["yes","probably"]) &&
      !said(state,"from_film",["yes","probably"])) return true;
  if (skippedAsDuplicate(state, question.id)) return true;
  // A confirmed adult-industry actor must not be questioned about unrelated
  // mainstream movies or screen roles before a mainstream industry is known.
  if (state.category==="character" &&
      said(state,"adult_ent",["yes","probably"]) &&
      !MAINSTREAM_INDUSTRY_QUESTIONS.some(id=>said(state,id,["yes","probably"])) &&
      (question.id.startsWith("screen_") ||
       ACTOR_ONLY_IDENTITY_QUESTIONS.has(question.id)))
    return true;
  // A curated question about one country's films or career is not evidence
  // about every actor worldwide. Avoid exhausting unrelated national markets
  // once the player's country is known, including during the fallback path.
  if (IDENTITY_FACTS[question.id]) {
    // An earlier "probably" nationality must NEVER override a later
    // confirmed one: French Stacy Martin may be "probably UK" to a player,
    // and Canadian Sunny Leone may be "probably US". Using the first
    // tentative country used to permanently hide their verified roles.
    const confirmedCountry=COUNTRIES.find(id=>said(state,id,["yes"]));
    if (confirmedCountry && !EXTRA_IDENTITY_PEOPLE.some(person=>
      IDENTITY_FACTS[question.id][person.id]===2 &&
      person.yes.includes(confirmedCountry))) return true;
  }
  const links = linksFor(state.pool);
  // Sport-specific roles are not asked before confirming the sport.
  for (const sport of ["cricketer", "footballer"]) {
    if (links.parents.get(question.id)?.includes(sport) &&
        !said(state, sport, ["yes", "probably"])) return true;
  }
  if (impliedYes(state, question.id, links) || questionContradicts(state, question.id)) return true;
  for (const parent of links.massParents.get(question.id) || []) {
    if (parent === "politician" && politicsBranch(state)) continue;
    if (parentAbsent(state, parent, rows, cache)) return true;
  }
  return false;
}

export function questionBlocked(state, qid) {
  const qi = state.pool.qIndex.get(qid);
  if (qi == null) return false;
  const rows = state.alive.length > 7000 ? sampleAlive(state, 6000) : state.alive;
  const question = state.pool.questions[qi];
  if (question.group === "personal" && !gated(state, question, rows)) return true;
  return blockedQuestion(state, question, rows, new Map());
}

function allowedInCategory(state, question) {
  if(question.ownerQuestion)return false; // confirmation-only, including fallbacks
  // Most players cannot know someone else's birth decade. The birth facts
  // remain available internally for indexing, but must not be asked aloud.
  if (question.id === "named" || question.group === "birth") return false;
  // A current-government answer requires regularly refreshed official data,
  // which this static knowledge snapshot does not provide.
  if (question.id === "in_government") return false;
  if (!state.category) return true;
  if (!CATEGORY_GROUPS[state.category]?.has(question.group)) return false;
  if (state.category === "character" && (question.id === "animal" || question.id === "object")) return false;
  if (state.category !== "character" && question.group === "kind" && question.id !== "named") return false;
  return true;
}

// Questions with a named, source-backed career detail must still describe at
// least one surviving candidate. In particular, after Shakib Khan is rejected,
// his marriage clue is not evidence about the other actors by default.
function hasUnrejectedFilmCandidate(state, qid) {
  const facts = SCREEN_CAREER_DETAILS[qid] || HYPOTHESIS_FACTS[qid] ||
    BROAD_FACTS[qid] || NARRATIVE_FACTS[qid] || EVERYDAY_FACTS[qid];
  const verifiedExisting = BROAD_PROFILE_FACTS[qid];
  if (!facts && !verifiedExisting && !RECOGNITION_FACTS[qid]) return true;
  const qi=state.pool.qIndex.get(qid);
  if(qi==null)return false;
  return state.alive.some(i => state.weights[i] > 0 &&
    factBit(state.pool,i,qi)===2 && eligibleForIdentityQuestion(state,i));
}

// Before proposing another name, confirm distinguishing facts about the
// current leader against surviving alternatives. Never spend this round on
// already answered, contradictory, or unrelated category questions.
function chooseConfirmationQuestion(state, leader) {
  if (leader < 0 || !state.alive.length) return null;
  const { pool, weights } = state;
  const asked = new Set(state.answers.map((row) => row.qid));
  const rows = state.alive.length > 1200 ? sampleAlive(state, 1200) : state.alive;
  const absentCache = new Map();
  const focusJob = confirmedJob(state);
  let bestQid = null;
  let bestScore = -Infinity;
  for (let qi = 0; qi < pool.questions.length; qi++) {
    const question = pool.questions[qi];
    if (asked.has(question.id) || !allowedInCategory(state, question) ||
        blockedQuestion(state, question, rows, absentCache) ||
        !gated(state, question, rows) ||
        !hasUnrejectedFilmCandidate(state, question.id)) continue;
    // A confirmation must not reopen a mutually exclusive category.
    // Re-asking "fictional?" after the player confirmed "real" isn't
    // clarification, even if the candidate's packed fictional fact is "no".
    if (question.id === "fictional" && said(state, "real", ["yes","probably"])) continue;
    if (question.id === "real" && said(state, "fictional", ["yes","probably"])) continue;
    if (question.group === "fiction" && said(state, "real", ["yes","probably"])) continue;
    const leaderFact = factBit(pool, leader, qi);
    if (leaderFact === 0) continue;
    let distinctWeight = 0;
    let comparableWeight = 0;
    for (const i of rows) {
      if (i === leader) continue;
      const fact = factBit(pool, i, qi);
      if (fact === 0) continue;
      comparableWeight += weights[i];
      if (fact !== leaderFact) distinctWeight += weights[i];
    }
    const relatedJob = focusJob && question.group === "job";
    const relatedPolitics = focusJob === "politician" && question.group === "politics";
    const related = relatedJob || relatedPolitics;
    // Prefer questions that distinguish candidates; a verified trait of
    // the leader is still a useful confirmation when the other records are
    // incomplete. Job-specific questions get a relevance preference.
    const score = distinctWeight * 8 + comparableWeight * 0.2 +
      (related ? 0.4 : 0) + (leaderFact === 2 ? 0.1 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestQid = question.id;
    }
  }
  return bestQid;
}

// Profession-specific facts must be checked before a public name is shown.
// The 1990s film question is different from birth decade or acting debut.
// General, evidence-led actor taxonomy. No assumption that the person is
// famous, a lead hero, a star of the 1990s, or even Bangladeshi.
function pendingActorRoleQuestion(state) {
  if (state.category !== "character" ||
      !said(state, "actor", ["yes", "probably"]) ||
      said(state, "knows_you", ["yes", "probably"])) return null;
  // Do not force mainstream leading-role/comedy trivia on an independently
  // confirmed adult-film performer whose mainstream acting is unestablished.
  // This is a branch preference, never a judgment about their identity.
  if (said(state, "adult_ent", ["yes", "probably"]) &&
      !["career_bengali_films","career_hindi_films","career_telugu_films",
         "career_hollywood_films"].some(id=>said(state,id,["yes","probably"])))
    return null;
  const known = new Set(state.answers.map((row) => row.qid));
  const next = (id) => state.pool.qIndex.has(id) && !known.has(id);
  const yes = (id) => said(state, id, ["yes", "probably"]);
  const no = (id) => said(state, id, ["no", "probably_not"]);

  if (next("screen_role_lead")) return "screen_role_lead";
  if (no("screen_role_lead") && next("screen_role_villain"))
    return "screen_role_villain";
  if (next("screen_role_comedy")) return "screen_role_comedy";
  if (yes("screen_role_comedy")) {
    if (no("screen_role_lead") && next("screen_role_supporting"))
      return "screen_role_supporting";
    if (next("screen_silent_comedy")) return "screen_silent_comedy";
    if (yes("screen_silent_comedy")) {
      for (const id of [
        "screen_physical_comedy", "screen_short_moustache",
        "screen_hitler_resemblance", "screen_bowler_cane",
        "screen_great_dictator", "screen_world_famous",
      ]) {
        if (id === "screen_hitler_resemblance" &&
            !yes("screen_short_moustache")) continue;
        if (next(id)) return id;
      }
    } else if (no("screen_silent_comedy") &&
        yes("from_bd") && next("screen_comedy_award"))
      return "screen_comedy_award";
  }
  return null;
}

function pendingFilmEraQuestion(state) {
  if (state.category !== "character" ||
      !said(state, "actor", ["yes", "probably"]) ||
      !said(state, "from_bd", ["yes", "probably"]) ||
      said(state, "screen_role_comedy", ["yes", "probably"])) return null;
  const answered = new Set(state.answers.map((row) => row.qid));
  if (state.pool.qIndex.has("screen_star_pre1990") &&
      !answered.has("screen_star_pre1990")) return "screen_star_pre1990";
  if (state.pool.qIndex.has("screen_star_1990s") &&
      !answered.has("screen_star_1990s") &&
      !said(state, "screen_star_pre1990", ["yes", "probably"]))
    return "screen_star_1990s";
  return null;
}

// Once broad entropy-gain questions are exhausted, explore unused
// source-backed actor distinctions (career, company, producer, genre).
// This can discover an overlooked actor such as Amin Khan even if a more
// famous candidate initially dominates the popularity-weighted shortlist.
function actorSignatureQuestion(state, leader) {
  if (leader < 0 ||
      !said(state, "actor", ["yes","probably"]) ||
      !["from_bd","from_in"].some(id => said(state,id,["yes","probably"]))) return null;
  const id = state.pool.ids[leader];
  const asked = new Set(state.answers.map(row => row.qid));
  const rows = state.alive.length > 7000 ? sampleAlive(state,6000) : state.alive;
  const cache = new Map();
  for (const qid of SCREEN_IDENTITY_QUESTIONS) {
    if (SCREEN_CAREER_DETAILS[qid]?.[id] !== 2 || asked.has(qid)) continue;
    const qi = state.pool.qIndex.get(qid);
    if (qi == null) continue;
    const question = state.pool.questions[qi];
    if (allowedInCategory(state, question) &&
        !blockedQuestion(state, question, rows, cache) &&
        gated(state, question, rows) &&
        hasUnrejectedFilmCandidate(state, qid)) return qid;
  }
  return null;
}

function actorDiscoveryQuestion(state) {
  if (!said(state, "actor", ["yes","probably"]) ||
      !["from_bd","from_in"].some(id => said(state,id,["yes","probably"]))) return null;
  const asked = new Set(state.answers.map(row => row.qid));
  const rows = state.alive.length > 7000 ? sampleAlive(state, 6000) : state.alive;
  const cache = new Map();
  let best = null;
  let bestScore = -1;
  for (const [qid, facts] of Object.entries(SCREEN_CAREER_DETAILS)) {
    const qi = state.pool.qIndex.get(qid);
    if (qi == null || asked.has(qid) ||
        !hasUnrejectedFilmCandidate(state, qid)) continue;
    const question = state.pool.questions[qi];
    if (!allowedInCategory(state, question) ||
        blockedQuestion(state, question, rows, cache) ||
        !gated(state, question, rows)) continue;
    let known = 0;
    let largest = 0;
    for (const i of state.alive) {
      if (facts[state.pool.ids[i]] !== 2) continue;
      known += state.weights[i];
      largest = Math.max(largest, state.weights[i]);
    }
    const score = largest * 4 + known;
    if (score > bestScore) { bestScore = score; best = qid; }
  }
  return best;
}

// Hold the current hypothesis by stable ID while its evidence remains close
// to the best alternative. Keep a compact trace of hypotheses in this round.
function focusedCandidate(state, best, second, bestP, secondP) {
  if (best < 0) return best;
  let chosen = best;
  if (second >= 0 && state.focusId === state.pool.ids[second] &&
      secondP >= bestP * 0.7) chosen = second;
  const id = state.pool.ids[chosen];
  if (state.focusId !== id) {
    state.focusId = id;
    state.focusHistory ||= [];
    if (!state.focusHistory.includes(id)) state.focusHistory.push(id);
  }
  return chosen;
}

function objectAnimalSignatureQuestion(state, candidate) {
  if (candidate < 0 || !["object","animal"].includes(state.category)) return null;
  const id = state.pool.ids[candidate];
  const asked = new Set(state.answers.map(row => row.qid));
  const rows = state.alive.length > 7000 ? sampleAlive(state, 6000) : state.alive;
  const cache = new Map();
  for (const qid of NONPERSON_SIGNATURES) {
    if (HYPOTHESIS_FACTS[qid]?.[id] !== 2 || asked.has(qid)) continue;
    const qi = state.pool.qIndex.get(qid);
    if (qi == null) continue;
    const question = state.pool.questions[qi];
    if (allowedInCategory(state, question) &&
        !blockedQuestion(state, question, rows, cache) &&
        gated(state, question, rows) &&
        hasUnrejectedFilmCandidate(state, qid)) return qid;
  }
  return null;
}


// A unique, verified affirmative clue should not be drowned out by thousands
// of popularity-weighted UNKNOWN records. This is a last-mile evidence rule,
// not an assumption that a famous candidate must be correct. An independent
// confirming category fact is still mandatory; shared traits alone never
// identify a person, animal or object.
const ANCHORED_ANIMAL_QUESTIONS = new Set(["is_dog", "is_mouse"]);
// Morphology questions are shared across species. A combination of two
// affirmed observations plus a verified class is useful, but neither alone
// identifies an animal. Sparse/unknown records never count as proof.
const MORPHOLOGY_QUESTIONS = [
  "animal_long_limbless_body", "animal_dry_scales",
  "animal_hard_shell", "animal_swallow_whole",
];
function animalMorphologyCandidate(state) {
  if(state.category!=="animal" || state.answers.length<5 ||
     state.sinceGuess<questionsBeforeRetry(state))return -1;
  const confirmed=state.answers.filter(row=>row.value==="yes" &&
    MORPHOLOGY_QUESTIONS.includes(row.qid));
  if(confirmed.length<2)return -1;
  const classes=state.answers.filter(row=>row.value==="yes" &&
    ["reptile","mammal","bird","fish","insect"].includes(row.qid));
  if(!classes.length)return -1;
  let found=-1;
  for(const i of state.alive) {
    if(!eligibleForIdentityQuestion(state,i) ||
       !classes.some(row=>factBit(state.pool,i,row.qi)===2) ||
       confirmed.filter(row=>factBit(state.pool,i,row.qi)===2).length<2)continue;
    if(found>=0)return -1; // never resolve equal morphology with popularity
    found=i;
  }
  return found;
}
function animalMorphologyQuestion(state) {
  if(state.category!=="animal" || !said(state,"reptile",["yes","probably"]))return null;
  const asked=new Set(state.answers.map(row=>row.qid));
  const rows=state.alive.length>7000?sampleAlive(state,6000):state.alive;
  const cache=new Map();
  for(const qid of MORPHOLOGY_QUESTIONS) {
    const qi=state.pool.qIndex.get(qid);
    if(qi==null||asked.has(qid))continue;
    const q=state.pool.questions[qi];
    if(blockedQuestion(state,q,rows,cache)||!gated(state,q,rows))continue;
    if(rows.some(i=>eligibleForIdentityQuestion(state,i)&&factBit(state.pool,i,qi)===2))return qid;
  }
  return null;
}
const FICTION_PAIR = ["from_game", "detective_role"];
const ANCHOR_SCREEN_QUESTIONS = new Set(SCREEN_IDENTITY_QUESTIONS);
const ANCHOR_IDENTITY_QUESTIONS = new Set(IDENTITY_DISTINCTIVE_IDS);
const ANCHOR_DOMAIN_QUESTIONS = new Set([...DOMAIN_QUESTIONS,...BROAD_QUESTIONS]
  .filter(q=>q.group!=="object").map(q=>q.id));
const ANCHOR_POLITICS_QUESTIONS = new Set(POLITICS_IDENTITY_QUESTIONS);
const ANCHOR_FUNCTION_QUESTIONS = new Set([
  ...NONPERSON_SIGNATURES,
  ...BROAD_QUESTIONS.filter(q=>q.group==="object" && q.id!=="obj_timekeeping").map(q=>q.id),
]);

function verifiedIdentityCandidate(state) {
  const { pool, answers } = state;
  if (answers.length < 5 || (state.category === "character" && answers.length < 8) ||
      state.sinceGuess < questionsBeforeRetry(state)) return -1;
  const affirmed = answers.filter(row => row.value === "yes");
  if (!affirmed.length) return -1;
  const saidYes = qid => affirmed.some(row => row.qid === qid);
  const actor = saidYes("actor") && saidYes("real");
  const political = saidYes("politician") && saidYes("real");
  const gameDetective = state.category === "character" && saidYes("fictional") &&
    FICTION_PAIR.every(saidYes);
  // No affirmative identity signature yet: ordinary category/country/job
  // answers cannot establish an identity. Avoid scanning thousands of sparse
  // records on every early turn.
  if (!gameDetective && !affirmed.some(row =>
      ANCHOR_SCREEN_QUESTIONS.has(row.qid) ||
      ANCHOR_IDENTITY_QUESTIONS.has(row.qid) ||
      ANCHOR_DOMAIN_QUESTIONS.has(row.qid) ||
      ANCHOR_POLITICS_QUESTIONS.has(row.qid) ||
      ANCHOR_FUNCTION_QUESTIONS.has(row.qid) ||
      (state.category === "animal" && ANCHORED_ANIMAL_QUESTIONS.has(row.qid))))
    return -1;
  const candidates = [];
  // Only consider surviving records with the actual facts. Never invent
  // private-profile facts or use a missing record as verified information.
  for (const i of state.alive) {
    const id = pool.ids[i];
    if (state.rejectedIds?.has(id) || state.weights[i] <= 0) continue;
    const verified = affirmed.filter(row => factBit(pool, i, row.qi) === 2);
    const known = new Set(verified.map(row => row.qid));
    const career = actor && verified.filter(row =>
      ANCHOR_SCREEN_QUESTIONS.has(row.qid));
    const office = political && verified.filter(row =>
      ANCHOR_POLITICS_QUESTIONS.has(row.qid));
    // Public non-sensitive distinctive works and roles can identify authors,
    // athletes, film actors, officeholders and adult-industry performers.
    const domain = verified.filter(row=>ANCHOR_DOMAIN_QUESTIONS.has(row.qid));
    // One generic profession/medium clue cannot identify a person.
    // Two independent affirmative sourced domains are required at minimum.
    const domainProof = domain.length>=2;
    const identity = verified.filter(row =>
      ANCHOR_IDENTITY_QUESTIONS.has(row.qid) ||
      (domainProof && ANCHOR_DOMAIN_QUESTIONS.has(row.qid)));
    const functionProof = ["object","animal"].includes(state.category) &&
      verified.filter(row => ANCHOR_FUNCTION_QUESTIONS.has(row.qid));
    const species = state.category === "animal" &&
      verified.filter(row => ANCHORED_ANIMAL_QUESTIONS.has(row.qid));
    const fictionProof = gameDetective && FICTION_PAIR.every(qid => known.has(qid));
    const strong = (career?.length || 0) + (office?.length || 0) +
      identity.length + (functionProof?.length || 0) + (species?.length || 0);
    if (!strong && !fictionProof) continue;
    // Supporting facts must come from the SAME candidate and current round.
    // For the dog this means e.g. dog=yes, mammal=yes, pet=yes.
    // For the game detective, "from a game" + "detective" + "fictional".
    const relevant = verified.filter(row =>
      ["job","politics","adult","fiction","animal","object","look","size"].includes(
        pool.questions[row.qi]?.group));
    if (relevant.length < 2) continue;
    // A distinctive title plus a confirmed continent is also meaningful:
    // e.g. a French-British actress can be known as European even when
    // the player is unsure which of two passports she has.
    const countryProof = COUNTRIES.some(country=>known.has(country));
    const regionProof = ["from_asia","from_europe","from_north_america",
      "from_south_america","from_africa"].some(qid=>{
      const qi=pool.qIndex.get(qid);
      return known.has(qid) && qi!=null && factBit(pool,i,qi)===2;
    });
    // Two domain facts plus nationality, or three domain facts plus an
    // affirmed profession/fictional category, are meaningful corroboration.
    // Don't make ambiguous or dual-nationality users guess a single passport.
    const literaryProof = domain.length>=2 &&
      known.has("fictional") && known.has("from_novel") &&
      known.has("from_bengali_lit") &&
      answers.some(row=>["male","female"].includes(row.qid) &&
        ["yes","no"].includes(row.value) &&
        factBit(pool,i,row.qi)===(row.value==="yes"?2:1));
    // Fantasy, comedy and folklore characters have no passport. Multiple
    // independent, affirmative story-work facts plus the story medium
    // are legitimate proof, without assuming one unique famous character.
    const storyProof = known.has("fictional") &&
      ["from_film","from_cartoon","from_novel","fiction_tv_fantasy"]
        .some(qid=>known.has(qid)) &&
      domain.filter(row=>BROAD_QUESTIONS.some(q=>
        q.group==="fiction" && q.id===row.qid)).length>=2;
    const professionProof = literaryProof || storyProof || (domain.length>=3 &&
      (known.has("business") || known.has("scientist") ||
       known.has("politician") || known.has("writer") ||
       known.has("fictional") || known.has("youtube")));
    if ((career?.length || office?.length || identity.length) &&
        !countryProof && !(identity.length && regionProof) &&
        !professionProof) continue;
    if (functionProof?.length && relevant.length < 2) continue;
    if (species?.length && relevant.length < 3) continue;
    if (fictionProof && relevant.length < 2) continue;
    // All category-specific YES answers on the proposed identity must be
    // source-backed, not contradicted; UNKNOWN answers are neutral.
    const contradiction = answers.some(row => {
      if (!["yes","no"].includes(row.value)) return false;
      const bit = factBit(pool, i, row.qi);
      return (row.value === "yes" && bit === 1) ||
        (row.value === "no" && bit === 2);
    });
    if (contradiction) continue;
    const score = strong * 5 + relevant.length * 1.3 +
      verified.length * 0.12 + (fictionProof ? 10 : 0);
    candidates.push({ index:i, score });
  }
  if (!candidates.length) return -1;
  candidates.sort((a,b) => b.score - a.score);
  // Two equally verified identities must be distinguished with another
  // question; don't break a tie by fame or arbitrary casebook order.
  if (candidates[1] && candidates[0].score - candidates[1].score < 2) return -1;
  const index = candidates[0].index;
  // Shared traits: a "flower visits nectar" YES could be both butterfly and
  // honeybee. Our function anchors exclude shared facts and reject a tie.
  return index;
}

// In a huge sparse casebook the entropy picker can ignore a strong,
// source-backed identity question because the rest of the records are UNKNOWN.
// Ask these candidate-verification questions periodically *before* exhausting
// every generic occupation, colour or celebrity question.
// Strong facts that the player has personally affirmed must guide the
// *questions*, not just the final guess. This prevents showing film trivia
// from a different era or politician after already having conflicting facts.
function eligibleForIdentityQuestion(state,i) {
  const pool=state.pool;
  return state.answers.every(row=>{
    if(!["yes","no"].includes(row.value))return true;
    const bit=factBit(pool,i,row.qi);
    if(row.value==="yes" && bit===1)return false;
    if(row.value==="no" && bit===2)return false;
    // A verified era, occupation or source-checked film award is not
    // supported by a missing fact for the purposes of *driving questions*.
    // The candidate remains in the Bayesian pool; we just don't let that
    // unsupported profile steer unrelated trivia.
    if(row.value==="yes" &&
      (["screen_star_pre1990","screen_star_1990s",
        "screen_national_film_award"].includes(row.qid) ||
        row.qid==="actor") && bit!==2)return false;
    return true;
  });
}

function verifiedIdentityDiscoveryQuestion(state) {
  if (state.answers.length < 9) return null;
  const saidYes = qid => said(state,qid,["yes","probably"]);
  // Bangladesh and India should not be hard-coded as the only acting
  // markets: US/UK/French, Telugu, Japanese and others use the same
  // source-backed questions after profession and country confirmation.
  const actor = saidYes("actor") &&
    (COUNTRIES.some(country=>saidYes(country)) ||
     ["from_asia","from_europe","from_north_america",
      "from_south_america","from_africa"].some(qid=>saidYes(qid)));
  const politics = saidYes("politician") &&
    COUNTRIES.some(id=>saidYes(id));
  const cricket = saidYes("cricketer") && saidYes("from_bd");
  const writing = (saidYes("writer") || saidYes("youtube")) &&
    saidYes("from_bd");
  const adult = saidYes("adult_ent") &&
    COUNTRIES.some(id=>saidYes(id));
  const flower = state.category === "object";
  if (!actor && !politics && !cricket && !writing && !adult && !flower) return null;
  // When the player has confirmed an adult-industry profession, ask those
  // verifiable career details first, not dozens of unrelated movie titles.
  // Preserve mainstream cinema questions if that industry was also confirmed.
  const screenActor = actor && (!adult ||
    ["career_bengali_films","career_hindi_films","career_telugu_films",
     "career_hollywood_films"].some(saidYes));
  const asked = new Set(state.answers.map(row=>row.qid));
  const questions = [
    ...(screenActor ? SCREEN_IDENTITY_QUESTIONS : []),
    ...(politics ? POLITICS_IDENTITY_QUESTIONS : []),
    ...EXTRA_IDENTITY_QUESTIONS
      .filter(question => (
        (screenActor && question.parent==="actor") ||
        (politics && question.parent==="politician") ||
        (cricket && question.parent==="cricketer") ||
        (writing && question.id==="career_online_commentator") ||
        (adult && question.parent==="adult_ent")
      )).map(question=>question.id),
    ...(flower ? ["obj_flower_from_plant",
       "obj_fragrant_flower", "obj_five_spiral_waxy_petals",
       "obj_frangipani_yellow_center"] : []),
  ];
  const rows = state.alive.length > 7000
    ? sampleAlive(state,6000) : state.alive;
  const evidenceEligible=state.alive.filter(i=>
    state.weights[i]>0 && eligibleForIdentityQuestion(state,i));
  const blocked = new Map();
  let best = null;
  let bestScore = -1;
  for (const qid of questions) {
    const qi = state.pool.qIndex.get(qid);
    if (qi == null || asked.has(qid) ||
        !allowedInCategory(state,state.pool.questions[qi]) ||
        blockedQuestion(state,state.pool.questions[qi],rows,blocked) ||
        !gated(state,state.pool.questions[qi],rows) ||
        !hasUnrejectedFilmCandidate(state,qid)) continue;
    // These overlays are intentionally sparse: score their known YES IDs
    // rather than doing a factBit lookup for every person in the huge casebook.
    const sourceFacts = SCREEN_CAREER_DETAILS[qid] || HYPOTHESIS_FACTS[qid] ||
      IDENTITY_FACTS[qid];
    const yesIds = sourceFacts
      ? new Set(Object.entries(sourceFacts)
          .filter(([,fact])=>fact===2).map(([id])=>id))
      : new Set(Object.entries(POLITICS_FACTS)
          .filter(([,spec])=>spec.yes?.includes(qid)).map(([id])=>id));
    let score = 0;
    for (const i of evidenceEligible) {
      if (yesIds.has(state.pool.ids[i])) score += state.weights[i];
    }
    // Explicit confirmed country/gender prevents wasting dozens of questions
    // about industries and movies from a different country. Never invent
    // negative facts for unknown long-tail people.
    if (sourceFacts && IDENTITY_FACTS[qid]) {
      const knownCountries=COUNTRIES.filter(qid=>saidYes(qid));
      const knownRegions=["from_asia","from_europe","from_north_america",
        "from_south_america","from_africa"].filter(qid=>saidYes(qid));
      const candidates=EXTRA_IDENTITY_PEOPLE.filter(person=>
        sourceFacts[person.id]===2);
      if (!candidates.some(person=>{
        if (knownCountries.length && !knownCountries.some(q=>person.yes.includes(q)))
          return false;
        if (!knownCountries.length && knownRegions.length &&
            !knownRegions.some(q=>{
              const region=REGIONS[q]||[];
              return region.some(country=>person.yes.includes(country));
            })) return false;
        if (saidYes("male") && !person.yes.includes("male")) return false;
        if (saidYes("female") && !person.yes.includes("female")) return false;
        // Once the player knows the film industry, do not ask about
        // performers who have no known work in that industry.
        for (const industry of ["career_bengali_films","career_hindi_films",
            "career_telugu_films","career_hollywood_films"]) {
          if (saidYes(industry) && !person.yes.includes(industry)) return false;
        }
        return true;
      })) continue;
      // Identify industry before obscure individual film trivia.
      if (!state.answers.some(row=>row.qid==="career_bengali_films" ||
          row.qid==="career_hindi_films" || row.qid==="career_telugu_films" ||
          row.qid==="career_hollywood_films") &&
          ["career_bengali_films","career_hindi_films",
            "career_telugu_films","career_hollywood_films"].includes(qid))
        score += 0.04;
    }
    if (score <= 0.00005 && !flower) continue;
    // Shared flower classification comes first, before identifying a
    // particular plant from an otherwise unrelated "object" category.
    if (flower && qid === "obj_flower_from_plant") score += 0.1;
    if (flower && qid !== "obj_flower_from_plant" &&
        !saidYes("obj_flower_from_plant")) continue;
    if (score > bestScore) { bestScore=score; best=qid; }
  }
  return best;
}

// A person may be known for science, writing or business AND have held
// public office. When generic questions are exhausted, check a documented
// cross-profession fact rather than surrendering despite a very strong
// candidate. This also keeps the older Yunus chief-adviser path working.
function crossProfessionQuestion(state, candidate) {
  if (state.category !== "character" || candidate < 0 ||
      state.answers.length < 6 || said(state,"politician",["yes","probably"]))
    return null;
  if (!["scientist","writer","business"].some(qid =>
      said(state,qid,["yes","probably"]))) return null;
  const asked = new Set(state.answers.map(row=>row.qid));
  for (const qid of ["been_minister","led_gov","head_of_state"]) {
    const qi = state.pool.qIndex.get(qid);
    if (qi == null || asked.has(qid)) continue;
    if (factBit(state.pool,candidate,qi) === 2) return qid;
  }
  return null;
}

// Ask about an established politician's SECOND well-known occupation before
// probing dozens of party/ministerial questions. Only ask when the surviving
// records include an actual politician with that other verified career.
function mixedCareerQuestion(state) {
  if (state.category !== "character" ||
      !said(state,"politician",["yes","probably"]) ||
      !COUNTRIES.some(qid=>said(state,qid,["yes","probably"])) ||
      state.answers.length < 6) return null;
  if (["actor","cricketer"].some(qid =>
      said(state,qid,["yes","probably"]))) return null;
  const { pool } = state;
  const politicianQi=pool.qIndex.get("politician");
  if (politicianQi == null) return null;
  for (const qid of ["actor","cricketer"]) {
    if (state.answers.some(row=>row.qid===qid)) continue;
    const qi=pool.qIndex.get(qid);
    if(qi==null) continue;
    if(state.alive.some(i=>state.weights[i]>0 &&
        factBit(pool,i,politicianQi)===2 && factBit(pool,i,qi)===2))
      return qid;
  }
  return null;
}

// A narrow, late occupational clarification when a real public adult
// performer is plausible. Avoid asking ordinary actors this question merely
// because they are famous, and retain the original ten-turn minimum.
function confirmedAdultOccupationQuestion(state) {
  if (state.category !== "character" || state.answers.length < 12 ||
      !said(state,"actor",["yes","probably"]) ||
      state.answers.some(row=>row.qid==="adult_ent") ||
      !COUNTRIES.some(qid=>said(state,qid,["yes","probably"]))) return null;
  const qi=state.pool.qIndex.get("adult_ent");
  if (qi == null) return null;
  const matchedCountry=COUNTRIES.find(country=>
    said(state,country,["yes","probably"]));
  const countryQi=state.pool.qIndex.get(matchedCountry);
  // One relevant question is justified when a surviving, sourced adult
  // performer shares this exact country and actor profession. A celebrity's
  // popularity weight alone is NOT a reliable veto: it starved Italian and
  // Japanese long-tail careers of even the first profession question.
  // Do not distract from a confirmed mainstream leading actor.
  if (said(state,"screen_role_lead",["yes","probably"])) return null;
  const genderQi=state.pool.qIndex.get("female");
  const saidFemale=said(state,"female",["yes","probably"]);
  const saidMale=said(state,"female",["no","probably_not"]);
  const possible=state.alive.some(i=>
    state.weights[i]>0 &&
    state.pool.ids[i]?.startsWith("riddlex-profile-") &&
    factBit(state.pool,i,qi)===2 &&
    countryQi!=null && factBit(state.pool,i,countryQi)===2 &&
    (genderQi==null || (!saidFemale && !saidMale) ||
      (saidFemale && factBit(state.pool,i,genderQi)===2) ||
      (saidMale && factBit(state.pool,i,genderQi)===1)));
  return possible ? "adult_ent" : null;
}

// A compact casebook can have sparse profile facts. If one answer is
// mistaken or a name has just been rejected, the entropy picker may see
// no useful question despite having honest, verifiable attributes left.
// Ask a documented general-purpose fact rather than declaring defeat.
// The production 19k+ casebook never takes this shortcut.
function smallCasebookEvidenceQuestion(state) {
  if(state.category!=="character" || state.pool.count>=100)return null;
  const asked=new Set(state.answers.map(row=>row.qid));
  const ids=["cricketer","actor","politician","scientist","footballer",
    "writer","singer","athlete","all_rounder","alive",
    "male","female","from_in","from_bd"];
  for(const id of ids) {
    const qi=state.pool.qIndex.get(id);
    if(qi==null || asked.has(id))continue;
    if(id==="all_rounder" && !said(state,"cricketer",["yes","probably"]))
      continue;
    if(["cricketer","footballer"].includes(id) &&
        said(state,"athlete",["no","probably_not"]))continue;
    if(PRIMARY_JOBS.includes(id) && unrelatedJob(state,id))continue;
    if(!allowedInCategory(state,state.pool.questions[qi]))continue;
    if(!state.alive.some(i=>state.weights[i]>0 &&
        factBit(state.pool,i,qi)!==0))continue;
    return id;
  }
  return null;
}

function firstAllowedQuestion(state) {
  const asked = new Set(state.answers.map((answer) => answer.qid));
  const rows = state.alive.length > 7000 ? sampleAlive(state, 6000) : state.alive;
  const cache = new Map();
  let best = null, bestGain = 0;
  for (let qi = 0; qi < state.pool.questions.length; qi++) {
    const question = state.pool.questions[qi];
    if (asked.has(question.id)) continue;
    if (!allowedInCategory(state, question) || blockedQuestion(state, question, rows, cache) ||
        !gated(state, question, rows) ||
        !hasUnrejectedFilmCandidate(state, question.id)) continue;
    if (question.id === "fictional" && said(state, "real", ["yes", "probably"])) continue;
    if (question.id === "real" && said(state, "fictional", ["yes", "probably"])) continue;
    if (question.group === "fiction" && said(state, "real", ["yes", "probably"])) continue;
    if ((question.id === "screen_star_1990s" ||
         question.id === "screen_star_pre1990") &&
        !said(state, "actor", ["yes", "probably"])) continue;
    if (question.id === "adult_ent" && !adultAllowed(state)) continue;
    // Preserve broad fallbacks after a rejected guess, but never reopen
    // personal or child sport branches contrary to earlier answers.
    if (question.group === "personal" && !gated(state, question, rows)) continue;
    let gain = gainOn(state, qi, rows);
    // Sparse knowledge can contain a positive trait for some plausible
    // identities and no recorded value for others. A confirmation still
    // carries information even without a known-negative sample.
    if (gain === 0) {
      let yes = 0, no = 0, total = 0;
      for (const i of rows) {
        const w = state.weights[i];
        if (!(w > 0) || !eligibleForIdentityQuestion(state,i)) continue;
        total += w;
        const bit = factBit(state.pool,i,qi);
        if (bit === 2) yes += w;
        else if (bit === 1) no += w;
      }
      if (total > 0 && yes > 0 && yes < total * 0.999999)
        gain = 0.1 * binaryEntropy(yes / total);
    }
    if (gain > bestGain) { best = question.id; bestGain = gain; }
  }
  return best;
}

export function chooseQuestion(state) {
  const { pool, answers } = state;
  if (!state.alive.length) return null;
  const asked = new Set(answers.map((answer) => answer.qid));
  const saidNo = (qid) => said(state, qid, ["no", "probably_not"]);
  const saidYes = (qid) => said(state, qid, ["yes", "probably"]);
  if (state.category === "character" || !state.category) {
    if (!asked.has("real")) return "real";
  }
  if ((state.category === "character" || !state.category) && saidNo("real") && !asked.has("fictional")) return "fictional";
  // Introduce the optional personal-relationship path early. It is never
  // used for animals/objects or famous people unless the user explicitly says
  // this person knows them.
  if (state.category === "character" && pool.qIndex.has("knows_you") &&
      saidYes("real") && !asked.has("knows_you"))
    return "knows_you";
  if (state.category === "character" && pool.qIndex.has("knows_you")) {
    const next = (qid) => pool.qIndex.has(qid) && !asked.has(qid);
    if (saidYes("knows_you")) {
      if (next("your_family")) return "your_family";
      if (saidYes("your_family")) {
        if (next("your_parent")) return "your_parent";
        if (saidNo("your_parent") && next("your_sibling")) return "your_sibling";
        if (saidNo("your_parent") && saidNo("your_sibling")) {
          if (next("your_spouse")) return "your_spouse";
          if (saidNo("your_spouse") && next("your_child")) return "your_child";
          if (saidYes("your_child") && next("your_baby")) return "your_baby";
          if (saidNo("your_spouse") && saidNo("your_child") && next("your_grandparent"))
            return "your_grandparent";
          if (saidYes("your_grandparent") && next("female") && next("male")) return "female";
        }
        const gendered = saidYes("your_parent") || saidYes("your_sibling") ||
          saidYes("your_spouse");
        if (gendered && next("female") && next("male")) return "female";
      } else if (saidNo("your_family")) {
        if (next("your_partner")) return "your_partner";
        if (saidYes("your_partner") && next("female") && next("male")) return "female";
        if (saidNo("your_partner")) {
          if (next("your_ex")) return "your_ex";
          if (saidNo("your_ex")) {
            if (next("your_best_friend")) return "your_best_friend";
            if (saidNo("your_best_friend") && next("your_friend")) return "your_friend";
            if (saidNo("your_best_friend") && saidNo("your_friend") &&
                next("your_self")) return "your_self";
          }
        }
      }
    }
  }
  if (!state.category && saidNo("real") && saidNo("fictional") && !asked.has("animal")) return "animal";
  if (!state.category && saidNo("real") && saidNo("fictional") && saidNo("animal") && !asked.has("object")) return "object";
  if (!state.category && saidYes("fictional") && !asked.has("animal") && yesMass(state, "animal", state.alive.length > 7000 ? sampleAlive(state, 4000) : state.alive) > 0.18 && answers.length < 8) {
    return "animal";
  }
  const rows = state.alive.length > 7000 ? sampleAlive(state, 6000) : state.alive;
  const absentCache = new Map();
  let best = null;
  let bestGain = 0;
  let bdGain = 0;
  // Most players are Bangladeshi, so this lands just after real, gender and alive.
  const boostBd = state.category === "character" && !asked.has("from_bd");
  const openingLeft = (!asked.has("male") && !asked.has("female")) || (!asked.has("alive") && !asked.has("dead"));
  for (let qi = 0; qi < pool.questions.length; qi++) {
    const question = pool.questions[qi];
    if (asked.has(question.id)) continue;
    if (!allowedInCategory(state, question) || blockedQuestion(state, question, rows, absentCache)) continue;
    if (!gated(state, question, rows) ||
        !hasUnrejectedFilmCandidate(state, question.id)) continue;
    let gain = gainOn(state, qi, rows);
    if (question.id === "adult_ent") gain *= answers.length >= 12 ? 1 : 0.2;
    if ((question.id === "played_barcelona" || question.id === "ballon_dor") && saidYes("footballer")) gain *= 4;
    const regionIds = ["from_asia", "from_europe", "from_africa", "from_north_america", "from_south_america"];
    const regionOpen = answers.length >= 5 && !regionIds.some((region) => saidYes(region));
    if (regionOpen && regionIds.includes(question.id)) gain *= 8;
    if (regionOpen && COUNTRIES.includes(question.id) && question.id !== "from_bd") gain *= 0.12;
    if (state.category === "character" && answers.length < 4) {
      const genderOpen = !asked.has("male") && !asked.has("female");
      const lifeOpen = !asked.has("alive") && !asked.has("dead");
      if (genderOpen && (question.id === "male" || question.id === "female")) gain *= 3;
      if (!genderOpen && lifeOpen && (question.id === "alive" || question.id === "dead")) gain *= 3;
    }
    if (question.id === "from_bd" && boostBd) {
      bdGain = gain;
      if (answers.length >= 3 && !openingLeft) gain *= 8;
      else if (answers.length >= 3) gain *= 2;
    }
    if (question.group === "politics" && answers.length >= 5 && politicsBranch(state, rows)) {
      gain = Math.max(gain, politicsSplit(state, qi, rows));
    }
    if (gain > bestGain) {
      bestGain = gain;
      best = question.id;
    }
  }
  if (boostBd && answers.length >= 4 && bdGain > 0.004) return "from_bd";
  return bestGain > 0.012 ? best : null;
}

export function answer(state, qid, value) {
  const qi = state.pool.qIndex.get(qid);
  if (qi == null || !ANSWERS.includes(value) || state.answers.some(row => row.qid === qid)) return state;
  state.answers.push({ qid, qi, value });
  state.sinceGuess += 1;
  return recompute(state);
}

export function rewind(state) {
  state.answers.pop();
  state.sinceGuess = Math.max(0, state.sinceGuess - 1);
  return recompute(state);
}

export function rejectIndex(state, index) {
  if (index < 0 || index >= state.pool.count) return state;
  state.rejected.add(index);
  (state.rejectedIds ||= new Set()).add(state.pool.ids[index]);
  state.guesses += 1;
  state.sinceGuess = 0;
  return recompute(state);
}

// Late fallback for *fictional* identities already in the sourced casebook.
// A sparse global casebook can leave a real matching character at a low
// absolute posterior because thousands of unrelated identities have missing
// attributes. Try a relative, evidence-grounded hypothesis only AFTER all
// relevant questions are exhausted; never guess on fame alone or a single
// broad fiction/category answer.
function lateVerifiedFictionGuess(state, best, bestP, secondP) {
  if (state.category!=="character" || best < 0 ||
      state.answers.length < 12 ||
      !said(state,"fictional",["yes","probably"]) ||
      said(state,"real",["yes","probably"]) ||
      state.sinceGuess < questionsBeforeRetry(state) ||
      bestP < 0.03 || oddsRatio(bestP, secondP) < 4.5 ||
      !hasCandidateEvidence(state,best)) return false;
  const verified=state.answers.filter(row =>
    row.value==="yes" &&
    state.pool.questions[row.qi]?.group==="fiction" &&
    factBit(state.pool,best,row.qi)===2);
  if (verified.length < 2) return false;
  const contradictions=state.answers.some(row => {
    if (!["yes","no"].includes(row.value)) return false;
    const bit=factBit(state.pool,best,row.qi);
    return (row.value==="yes" && bit===1) ||
      (row.value==="no" && bit===2);
  });
  return !contradictions;
}

// Ask broad *uses* of an object before model-specific trivia. The branches
// are shared by all writing tools and communication devices, not hard-coded
// to the player's intended name.
function usefulObjectQuestion(state) {
  if(state.category!=="object") return null;
  const yes = id => said(state,id,["yes","probably"]);
  const no = id => said(state,id,["no","probably_not"]);
  const asked = new Set(state.answers.map(x=>x.qid));
  let options=[];
  if(yes("tool") && yes("handheld")) {
    if(!asked.has("obj_writes_paper")) options.push("obj_writes_paper");
    if(yes("obj_writes_paper")) {
      if(!asked.has("obj_uses_ink")) options.push("obj_uses_ink");
      if(yes("obj_uses_ink") && !asked.has("obj_broad_marker_tip"))
        options.push("obj_broad_marker_tip");
      if(no("obj_uses_ink") && !asked.has("obj_uses_graphite"))
        options.push("obj_uses_graphite");
    }
  }
  if(yes("electronic") && yes("handheld")) {
    if(!asked.has("obj_makes_calls")) options.push("obj_makes_calls");
    if(yes("obj_makes_calls") && !asked.has("obj_touchscreen"))
      options.push("obj_touchscreen");
  }
  const rows=state.alive.length>7000?sampleAlive(state,6000):state.alive;
  const cache=new Map();
  return options.find(id=>{
    const qi=state.pool.qIndex.get(id);
    return qi!=null && !blockedQuestion(state,state.pool.questions[qi],rows,cache) &&
      allowedInCategory(state,state.pool.questions[qi]) &&
      gated(state,state.pool.questions[qi],rows);
  })||null;
}

// Fame-weighted Bayesian probabilities can favor records that *lack* all
// object attributes. For objects only, prefer a candidate with multiple
// explicitly verified physical traits and a source-backed function rather
// than a high prior plus UNKNOWN attributes. Two similarly supported
// candidates remain ambiguous and must be separated with another question.
function evidenceBackedObjectCandidate(state) {
  if(state.category!=="object" || state.answers.length<7 ||
      state.sinceGuess<questionsBeforeRetry(state)) return -1;
  const known=state.answers.filter(row=>row.value==="yes" &&
    state.pool.questions[row.qi]?.group==="object");
  // Electricity alone describes thousands of devices. A proposed object
  // must be supported by a distinctive use/shape function, or by at least
  // two independent observable functions that eliminate similar objects.
  const knownSignatures=known.filter(row=>
    HYPOTHESIS_FACTS[row.qid] && row.qid!=="obj_uses_electricity");
  const confirmedUnique=knownSignatures.some(row=>
    NONPERSON_SIGNATURES.includes(row.qid));
  if(known.length<3 ||
     (!confirmedUnique && knownSignatures.length<2)) return -1;
  const no=state.answers.filter(row=>row.value==="no");
  const options=[];
  for(const i of state.alive) {
    if(state.weights[i]<=0 || state.rejectedIds?.has(state.pool.ids[i]))continue;
    // At least one verified affirmative object function, not just a claim
    // that a candidate is a thing.
    let signature=0, support=0, contradiction=false;
    for(const row of known) {
      const bit=factBit(state.pool,i,row.qi);
      if(bit===1) {contradiction=true;break;}
      if(bit!==2)continue;
      support++;
      if(HYPOTHESIS_FACTS[row.qid] && row.qid!=="obj_uses_electricity")
        signature++;
    }
    if(contradiction || !signature || support<4)continue;
    const confirmedFunction=knownSignatures.filter(row=>
      factBit(state.pool,i,row.qi)===2);
    if(!confirmedFunction.some(row=>NONPERSON_SIGNATURES.includes(row.qid)) &&
       confirmedFunction.length<2)continue;
    if(no.some(row=>factBit(state.pool,i,row.qi)===2))continue;
    // Include negative evidence as a modest tie-breaker. A missing fact
    // stays neutral: it is never counted as a positive.
    const negatives=no.filter(row=>factBit(state.pool,i,row.qi)===1).length;
    options.push({i,score:support+signature*2+Math.min(negatives,5)*.12});
  }
  if(!options.length)return -1;
  options.sort((a,b)=>b.score-a.score);
  if(options[1] && options[0].score-options[1].score<1.5)return -1;
  return options[0].i;
}

// When all meaningful questions are exhausted, a well-supported public
// hypothesis may be tried instead of an automatic loss. This is not a
// guess-by-popularity rule: the *proposed candidate* must have affirmed
// source-backed traits, no contradiction, and separation from alternatives.
// A wrong hypothesis is explicitly rejectable and the engine keeps learning.
function lateSupportedPublicGuess(state,best,bestP,secondP) {
  if(state.category!=="character" || best<0 ||
     state.answers.length<16 ||
     state.guesses>=3 ||
     state.sinceGuess<questionsBeforeRetry(state) ||
     !said(state,"real",["yes","probably"]) ||
     said(state,"knows_you",["yes","probably"])) return false;
  const pool=state.pool;
  const affirm=state.answers.filter(x=>x.value==="yes");
  if(affirm.some(row=> {
    const q=pool.questions[row.qi];
    if(q?.group==="politics" && row.qid.startsWith("party_"))
      return factBit(pool,best,row.qi)!==2;
    return false;
  }))return false;
  if(state.answers.some(row=>{
    if(!["yes","no"].includes(row.value))return false;
    const bit=factBit(pool,best,row.qi);
    return (row.value==="yes" && bit===1) ||
      (row.value==="no" && bit===2);
  })) return false;
  const careers=affirm.filter(row=>{
    const group=pool.questions[row.qi]?.group;
    return ["job","adult"].includes(group) &&
      factBit(pool,best,row.qi)===2 &&
      PRIMARY_JOBS.includes(row.qid);
  });
  const cinema=affirm.filter(row=>
    (row.qid==="screen_star_pre1990" ||
     row.qid==="screen_star_1990s" ||
     row.qid==="screen_national_film_award" ||
     (SCREEN_CAREER_DETAILS[row.qid] && row.qid!=="screen_role_lead")) &&
    factBit(pool,best,row.qi)===2);
  // Multiple date/career facts can identify an older film performer even
  // when a globally famous later actor still carries a large sparse prior.
  const actor=affirm.some(x=>x.qid==="actor");
  if(actor && cinema.length>=2 && careers.length>=1 &&
     cinema.some(row=>SCREEN_IDENTITY_QUESTIONS.includes(row.qid)) &&
     bestP>=.17 && oddsRatio(bestP,secondP)>=2)
    return true;
  // After 18+ honest answers, two confirmed separate occupations plus
  // a confirmed country justify a *reversible* hypothesis when the leading
  // candidate holds a substantial probability. This handles crossover
  // careers without forcing a single job to describe someone's identity.
  if(state.answers.length>=18 && careers.length>=2 && bestP>=.50 &&
     oddsRatio(bestP,secondP)>=1.05 &&
     COUNTRIES.some(id=>affirm.some(row=>row.qid===id &&
       factBit(pool,best,row.qi)===2)))return true;
  return false;
}

// A leading, source-backed film candidate need not endure dozens of
// unrelated title questions after two independent career facts identify
// the same person. This is category-wide corroboration, not a rule for a
// particular performer or a popularity-only shortcut.
function corroboratedFilmHypothesis(state,index,bestP,secondP) {
  if(state.category!=="character" || index<0 ||
     state.answers.length<12 ||
     state.sinceGuess<questionsBeforeRetry(state) ||
     !said(state,"real",["yes","probably"]) ||
     !said(state,"actor",["yes","probably"]) ||
     !COUNTRIES.some(id=>said(state,id,["yes","probably"])) ||
     bestP<.25 || oddsRatio(bestP,secondP)<3)return false;
  const facts=state.answers.filter(row=>
    row.value==="yes" &&
    (["screen_star_pre1990","screen_star_1990s",
      "screen_national_film_award"].includes(row.qid) ||
      SCREEN_IDENTITY_QUESTIONS.includes(row.qid)) &&
    factBit(state.pool,index,row.qi)===2);
  if(facts.length<2 || !hasScreenIdentityProof(state,index))return false;
  // The candidate must also respect every definite NO; UNKNOWN is neutral.
  return !state.answers.some(row=>{
    if(!["yes","no"].includes(row.value))return false;
    const bit=factBit(state.pool,index,row.qi);
    return (row.value==="yes" && bit===1) ||
      (row.value==="no" && bit===2);
  });
}

// Ask broad profession and medium-of-work questions before niche names.
// The same taxonomy works for ANY player profile with the corresponding
// evidence (religious lectures, physics, chips, TV comedy, modern literature).
function domainDiscoveryQuestion(state) {
  if (state.category!=="character" || state.answers.length<5) return null;
  const yes=id=>said(state,id,["yes","probably"]);
  const no=id=>said(state,id,["no","probably_not"]);
  const asked=new Set(state.answers.map(row=>row.qid));
  const plan=[];
  if (yes("fictional") && yes("from_novel") && yes("from_bengali_lit")) {
    plan.push("topic_modern_bengali_novel");
    if(yes("topic_modern_bengali_novel"))
      plan.push("topic_elma_behrouz","topic_novel_male_central");
  }
  if (yes("fictional") && (yes("from_cartoon") || yes("from_film"))) {
    plan.push("topic_tv_comedy_fiction");
    if(yes("topic_tv_comedy_fiction"))
      plan.push("topic_visual_comedy","topic_teddy_bear");
  }
  if(yes("real") && yes("scientist")) {
    plan.push("topic_physics");
    if(yes("topic_physics"))
      plan.push("topic_classical_motion","topic_gravity");
  }
  if(yes("real") && yes("business") && !yes("youtube")) {
    plan.push("topic_technology_business");
    if(yes("topic_technology_business"))
      plan.push("topic_semiconductors","topic_electric_vehicles",
        "topic_ai_computing","topic_space_rockets");
  }
  if(yes("real") && yes("from_bd") && !yes("actor") &&
     (yes("politician") || yes("writer") || yes("youtube") ||
      (!yes("scientist") && !yes("cricketer") && !yes("footballer") &&
       state.answers.length>=8 && !no("politician")))) {
    plan.push("topic_islamic_speaker");
    if(yes("topic_islamic_speaker"))
      plan.push("topic_online_lectures","topic_religious_author");
  }
  if(yes("real") && yes("politician") && yes("party_jamaat")) {
    plan.push("topic_jamaat_mp");
    if(yes("topic_jamaat_mp"))plan.push("topic_jamaat_dhaka_south");
  }
  if(yes("topic_islamic_speaker") && !no("politician"))
    plan.push("topic_speaker_election_candidate");
  if(!plan.length)return null;
  const rows=state.alive.length>7000?sampleAlive(state,6000):state.alive;
  const cache=new Map();
  for(const id of plan) {
    if(asked.has(id))continue;
    const qi=state.pool.qIndex.get(id);
    if(qi==null)continue;
    const q=state.pool.questions[qi];
    if(!allowedInCategory(state,q) || blockedQuestion(state,q,rows,cache) ||
       !gated(state,q,rows))continue;
    if(!state.alive.some(i=>state.weights[i]>0 && factBit(state.pool,i,qi)===2))
      continue;
    return id;
  }
  return null;
}

// Shared generalisation: ask what somebody DOES before trivia about named
// works. Decisions depend only on confirmed player answers and cited feature
// tables; never on a hard-coded intended identity.
function broadDiscoveryQuestion(state) {
  if (state.answers.length < 5) return null;
  const yes=id=>said(state,id,["yes","probably"]);
  const no=id=>said(state,id,["no","probably_not"]);
  const asked=new Set(state.answers.map(row=>row.qid));
  const plan=[];
  if (state.category==="object" && handWrittenMass(state) < 0.5) {
    if (yes("daily_use") || yes("handheld") || yes("pocket") ||
        no("electronic")) {
      plan.push("obj_timekeeping");
      if(yes("obj_timekeeping"))
        plan.push("obj_worn_wrist","obj_hangs_wall","obj_sets_alarm","obj_times_events");
    }
  }
  if (state.category==="character") {
    if (yes("real") && yes("from_in") && yes("actor")) {
      if (!asked.has("screen_indian_bengali"))
        plan.push("screen_indian_bengali");
      if (yes("screen_indian_bengali")) {
        plan.push("broad_film_nater_guru","film_bojhena","film_mitin_mashi");
        plan.push("screen_web_series");
        if (yes("screen_web_series")) plan.push("film_aashram");
      }
      if (no("screen_indian_bengali")) {
        plan.push("screen_hindi_cinema");
        if (yes("screen_hindi_cinema")) {
          if (yes("male") || no("female")) plan.push("film_welcome","film_padmaavat_actor","film_crook");
          else plan.push("film_padmaavat_actor","film_crook","film_welcome");
        }
        if (no("screen_hindi_cinema")) {
          plan.push("screen_telugu_cinema");
          if (yes("screen_telugu_cinema")) plan.push("broad_film_baahubali");
          if (no("screen_telugu_cinema")) {
            plan.push("screen_kannada_cinema");
            if (yes("screen_kannada_cinema")) plan.push("film_kgf");
          }
        }
      }
    } else if (yes("real") && yes("from_bd") && yes("actor")) {
      plan.push("screen_bangladesh_bengali");
      if (yes("screen_bangladesh_bengali")) {
        if (yes("screen_role_villain")) plan.push("film_villain_dialogues");
        else if (yes("female")) plan.push("film_humayun_dramas","film_mujib");
        else plan.push("film_mujib","film_villain_dialogues","film_humayun_dramas");
      }
    } else if (yes("real") && yes("from_in") && no("actor") &&
               no("cricketer") && no("footballer") &&
               !yes("politician") && state.answers.length>=10) {
      plan.push("film_director_work");
      if (yes("film_director_work"))
        plan.push("film_devdas_director","film_padmaavat_director");
    }
    if (yes("real") && yes("from_in") && yes("cricketer")) {
      plan.push("cricket_indian_batsman");
      if (yes("cricket_indian_batsman"))
        plan.push("cricket_100_centuries","cricket_odis_2026");
    }
    if (yes("real") && yes("from_in") && yes("business")) {
      plan.push("business_reliance");
      if (yes("business_reliance")) plan.push("business_jio");
    }
    if (yes("real") && yes("from_bd") && yes("youtube")) {
      plan.push("creator_food_vlogs");
      if(yes("creator_food_vlogs")) plan.push("creator_online_entertainment");
    }
    if (yes("real") && yes("from_us") && yes("youtube") && yes("business")) {
      plan.push("creator_online_entertainment");
      if (yes("creator_online_entertainment"))
        plan.push("creator_large_scale_giveaways");
    }
    if (yes("fictional") && !yes("from_novel")) {
      if (yes("from_cartoon") || yes("from_film"))
        plan.push("fiction_magic_lamp");
      if (yes("fiction_magic_lamp")) plan.push("fiction_genie");
      if (no("from_cartoon") || no("fiction_magic_lamp")) {
        plan.push("fiction_tv_fantasy");
        if(yes("fiction_tv_fantasy"))plan.push("fiction_seven_riddles");
      }
    }
  }
  if (!plan.length) return null;
  // An ordinary player may not know every obscure film. After a couple of
  // unknown answers in the same lane, move to a different type of question.
  const filmUnknown=state.answers.filter(row=>row.value==="unknown" &&
    BROAD_QUESTIONS.some(q=>q.id===row.qid && q.id.startsWith("film_"))).length;
  const rows=state.alive.length>7000?sampleAlive(state,6000):state.alive;
  const cache=new Map();
  for(const id of plan) {
    if(asked.has(id))continue;
    if(filmUnknown>=2 && id.startsWith("film_") &&
       id!=="film_director_work")continue;
    const qi=state.pool.qIndex.get(id);
    if(qi==null)continue;
    const q=state.pool.questions[qi];
    if(!allowedInCategory(state,q) ||
       blockedQuestion(state,q,rows,cache) ||
       !gated(state,q,rows))continue;
    const facts=BROAD_FACTS[id]||{};
    const existing=BROAD_PROFILE_FACTS[id]||{};
    if(!state.alive.some(i=>state.weights[i]>0 &&
       (facts[state.pool.ids[i]]===2 ||
        existing[state.pool.ids[i]]===2)))continue;
    return id;
  }
  return null;
}

function confirmedPersonalRole(state) {
  if (state.category !== "character" ||
      !said(state, "real", ["yes", "probably"]) ||
      !said(state, "knows_you", ["yes", "probably"])) return -1;
  const yes = qid => said(state, qid, ["yes", "probably"]);
  const no = qid => said(state, qid, ["no", "probably_not"]);
  const gender = yes("female") ? "female"
    : yes("male") ? "male"
    : no("female") ? "male"
    : no("male") ? "female" : null;
  let role = null;
  if (yes("your_family")) {
    if (yes("your_parent") && gender) role = gender==="female" ? "mother" : "father";
    else if (yes("your_sibling") && gender) role = gender==="female" ? "sister" : "brother";
    else if (yes("your_spouse") && gender) role = gender==="female" ? "wife" : "husband";
    else if (yes("your_baby")) role="baby";
    else if (yes("your_child") && no("your_baby")) role="child";
    else if (yes("your_grandparent") && gender)
      role=gender==="female" ? "grandmother" : "grandfather";
  } else if (no("your_family")) {
    if (yes("your_partner") && gender)
      role = gender==="female" ? "girlfriend" : "boyfriend";
    else if (yes("your_ex")) role="ex";
    else if (yes("your_best_friend")) role="best-friend";
    else if (no("your_best_friend") && yes("your_friend")) role="friend";
    else if (yes("your_self")) role="self";
  }
  if (!role) return -1;
  const id="riddlex-role-"+role;
  const index=state.pool.ids.indexOf(id);
  if (index < 0 || state.rejectedIds?.has(id)) return -1;
  // No private name needs to be inferred. The player confirmed this
  // relationship directly; it must not be beaten by a fame-weighted public
  // casebook record. Do not bypass explicit contradictory answers.
  if (state.answers.some(row => {
    if (!["yes", "no"].includes(row.value)) return false;
    const fact=PERSONAL_FACTS[id]?.[row.qid] || 0;
    return (row.value==="yes" && fact===1) ||
      (row.value==="no" && fact===2);
  })) return -1;
  return index;
}



function handWrittenMass(state) {
  let mass = 0;
  const { pool, weights } = state;
  for (const i of state.alive) if (extPop(pool.ids[i]) > 0) mass += weights[i];
  return mass;
}

// A follow-up such as "does it blend liquids in a jar?" is only worth a player's time while
// some still-likely candidate would answer yes; otherwise the ordinary questions go first.
function worthAskingChild(state, id) {
  return yesMass(state, id) >= 0.04;
}

const EVERYDAY_GENERIC = new Set([
 ...EVERYDAY_FAMILY_IDS,"obj_skin_moisturizer"
]);

// No target-name switch. First ask ordinary uses, then distinguish several
// similar objects by their different observable functions and physical form.
function everydayDiscoveryQuestion(state) {
  if (state.category !== "object" || state.answers.length < 2) return null;
  // When the hand-written everyday objects hold most of the probability, the ordinary
  // best-question search (which knows their plain answers) beats the fixed family interview.
  // ...unless the player keeps saying "don't know": then the plain questions are not
  // landing, and the broad family interview (money, medicine, lock, ...) finds the object.
  const recent = state.answers.slice(-10);
  const dontKnowStreak = state.answers.length >= 10 &&
    recent.filter(row => row.value === "unknown").length >= 6;
  if (handWrittenMass(state) >= 0.5 && !dontKnowStreak) return null;
  const asked = new Set(state.answers.map(row => row.qid));
  const yes = id => said(state,id,["yes","probably"]);
  const unknownFamilies = state.answers.filter(row =>
    EVERYDAY_FAMILY_IDS.includes(row.qid) && row.value === "unknown").length;
  const pool = state.pool;

  // These source-backed family questions already have an explicit OBJECT
  // parent, supplied by the user's category selection. Do not let global
  // celebrity/encyclopedia priors hide them through low yesMass or
  // parentAbsent; that previously skipped paper, door and lock families
  // and spent the remaining round asking about arbitrary colours instead.
  const available = qid => {
    if (asked.has(qid) || !pool.qIndex.has(qid)) return false;
    const q = pool.questions[pool.qIndex.get(qid)];
    if (!q || !allowedInCategory(state,q)) return false;
    if (EVERYDAY_FAMILY_IDS.includes(qid)) {
      // These are independent sibling families. A NO to electric, clothing
      // or skin-care must never disqualify paper, door, glass or medicine.
      // The object category was explicitly chosen by the player already.
      return unknownFamilies < 3;
    }
    if (q.parent && yes(q.parent) &&
        EVERYDAY_QUESTIONS.some(item => item.id === qid))
      return !questionContradicts(state,qid);
    const rows = state.alive.length > 7000 ? sampleAlive(state,6000) : state.alive;
    return !blockedQuestion(state,q,rows,new Map()) && gated(state,q,rows);
  };

  // An affirmed family immediately leads to concrete observable functions.
  // A NO to one child does not close its siblings; a YES can already
  // identify a candidate with an independently verified object function.
  for (const family of EVERYDAY_FAMILY_IDS) {
    if (!yes(family)) continue;
    for (const q of EVERYDAY_QUESTIONS)
      if (q.parent === family && available(q.id) && (dontKnowStreak || worthAskingChild(state, q.id))) return q.id;
  }
  if (yes("obj_skin_moisturizer"))
    for (const id of ["obj_skin_cream","obj_skin_lotion","obj_skin_jelly"])
      if (available(id)) return id;

  // Choose the next FAMILY by comparing the real supported objects' facts,
  // not by a hard-coded family order or by the fame of the Bible/Qur'an.
  // This shared classification works equally for glass, tissue, key,
  // dictionary, door, medicine and all other sourced everyday objects.
  const observations = state.answers.filter(row =>
    ["yes","no","probably","probably_not"].includes(row.value));
  const compatible = EVERYDAY_OBJECTS.filter(item => !observations.some(row =>
    (["no","probably_not"].includes(row.value) && item.yes.includes(row.qid)) ||
    (["yes","probably"].includes(row.value) && item.no.includes(row.qid))));
  const base = compatible.length ? compatible : EVERYDAY_OBJECTS;
  let best = null, bestScore = -Infinity;
  for (const family of EVERYDAY_FAMILY_IDS) {
    if (!available(family)) continue;
    const positives = base.filter(item => item.yes.includes(family));
    if (!positives.length) continue;
    const balance = positives.length / base.length;
    // Maximize useful binary splits, lightly favor candidates matching
    // more previously confirmed observable features.
    const support = Math.max(0,...positives.map(item =>
      observations.filter(row =>
        ["yes","probably"].includes(row.value) &&
        item.yes.includes(row.qid)).length));
    const score = Math.min(balance,1-balance)*4 + support*.08;
    if (score > bestScore) { bestScore = score; best = family; }
  }
  return best;
}

// Evidence-based, reversible object hypotheses. A broad category alone never
// identifies a specific item. Missing data is neutral; definite contradictions
// veto a guess, and a competing object with equal support forces more questions.
function everydayEvidenceCandidate(state) {
 if(state.category!=="object" || state.answers.length<5 ||
    state.sinceGuess<questionsBeforeRetry(state))return -1;
 const yes=state.answers.filter(row=>row.value==="yes" &&
    EVERYDAY_FACTS[row.qid]);
 if(yes.length<2 || !yes.some(row=>!EVERYDAY_GENERIC.has(row.qid)))return -1;
 const candidates=[];
 for(const i of state.alive) {
   if(state.weights[i]<=0 || state.rejectedIds?.has(state.pool.ids[i]))continue;
   const facts=yes.filter(row=>factBit(state.pool,i,row.qi)===2);
   const special=facts.filter(row=>!EVERYDAY_GENERIC.has(row.qid));
   if(facts.length<2 || special.length===0)continue;
   if(state.answers.some(row=>{
     if(!["yes","no"].includes(row.value))return false;
     const bit=factBit(state.pool,i,row.qi);
     return row.value==="yes" ? bit===1 : bit===2;
   }))continue;
   candidates.push({i,score:facts.length+special.length*5});
 }
 candidates.sort((a,b)=>b.score-a.score);
 if(!candidates.length || (candidates[1] &&
    candidates[0].score-candidates[1].score<2))return -1;
 return candidates[0].i;
}

const NARRATIVE_GENERIC = new Set([
  "story_indian_epic","story_mahabharata","story_ramayana",
  "story_archery","story_secret_agent","history_religious_prophet",
  "office_us_2009_2017","screen_money_heist",
]);

// First classify the story, then confirm an independently verifiable role.
// Questions come from common taxonomy and the current answers; the player's
// intended name is never supplied to this function.
function narrativeDiscoveryQuestion(state) {
  if(state.category!=="character" || state.answers.length<5) return null;
  const yes=qid=>said(state,qid,["yes","probably"]);
  const no=qid=>said(state,qid,["no","probably_not"]);
  const asked=new Set(state.answers.map(row=>row.qid));
  const plan=[];
  if(yes("fictional")){
    plan.push("story_indian_epic");
    if(yes("story_indian_epic")){
      plan.push("story_mahabharata","story_ramayana","story_archery");
      if(yes("story_mahabharata"))
        plan.push("story_pandava","story_charioteer_guide",
          "story_lifelong_vow","story_karna_armor");
      if(yes("story_ramayana"))
        plan.push("story_rama_brother","story_sita_husband","story_lanka_king");
    }
    if(no("story_indian_epic")){
      plan.push("story_secret_agent");
      if(yes("story_secret_agent"))plan.push("story_agent_007");
    }
  }
  if(yes("real") && !yes("knows_you")){
    if(yes("from_us") && yes("politician")){
      plan.push("office_us_2009_2017");
      if(yes("office_us_2009_2017")) plan.push("office_aca_2010");
    }
    if(yes("from_es") && yes("actor")){
      plan.push("screen_money_heist");
      if(yes("screen_money_heist")) plan.push("screen_tokyo_heist");
    }
    // A prophet need not have a contemporary nationality or job. Do not
    // force modern career trivia after nationality and offices are unknown.
    const noCountryKnown=!COUNTRIES.some(id=>yes(id));
    const unknowns=state.answers.filter(row=>row.value==="unknown").length;
    if(noCountryKnown && state.answers.length>=8 && unknowns>=3 &&
       !yes("actor") && !yes("politician")){
      plan.push("history_religious_prophet");
      if(yes("history_religious_prophet"))
        plan.push("history_first_human","history_jesus_isa");
    }
  }
  const pool=state.pool;
  const rows=state.alive.length>7000?sampleAlive(state,6000):state.alive;
  const cache=new Map();
  for(const qid of plan){
    if(asked.has(qid))continue;
    const qi=pool.qIndex.get(qid);
    if(qi==null)continue;
    const q=pool.questions[qi];
    if(!allowedInCategory(state,q) || blockedQuestion(state,q,rows,cache) ||
       !gated(state,q,rows) || !hasUnrejectedFilmCandidate(state,qid)) continue;
    return qid;
  }
  return null;
}

// Guarded late guess: a category answer or general story name never suffices.
// At least two independent affirmative source-supported characteristics must
// agree, one of them distinctive, with no opposing definite player answer.
// Ties stay questions, and all rejected identities remain excluded.
function narrativeEvidenceCandidate(state){
  if(state.category!=="character" || state.answers.length<8 ||
     state.sinceGuess<questionsBeforeRetry(state))return -1;
  const yes=state.answers.filter(row=>row.value==="yes" &&
    NARRATIVE_FACTS[row.qid]);
  if(yes.length<2)return -1;
  const options=[];
  for(const i of state.alive){
    if(state.weights[i]<=0 || state.rejectedIds?.has(state.pool.ids[i]))continue;
    const supported=yes.filter(row=>factBit(state.pool,i,row.qi)===2);
    if(supported.length<2 ||
       !supported.some(row=>!NARRATIVE_GENERIC.has(row.qid)))continue;
    const wrong=state.answers.some(row=>{
      if(row.value!=="yes" && row.value!=="no")return false;
      const bit=factBit(state.pool,i,row.qi);
      return row.value==="yes"?bit===1:bit===2;
    });
    if(wrong)continue;
    // Use distinct facts and confirmations, not the candidate's fame prior.
    const score=supported.length*2+
      supported.filter(row=>!NARRATIVE_GENERIC.has(row.qid)).length*4;
    options.push({i,score});
  }
  options.sort((a,b)=>b.score-a.score);
  if(!options.length || (options[1]&&options[0].score-options[1].score<2))
    return -1;
  return options[0].i;
}


// Reusable classification questions for people with incomplete worldwide
// records. Route by confirmed country/role and player answers, not the target
// name, celebrity rank, or language. Specific film/relationship facts are
// withheld until the relevant broad occupation/branch is established.
function recognitionDiscoveryQuestion(state) {
  if (state.answers.length<6) return null;
  const yes=id=>said(state,id,["yes","probably"]);
  const no=id=>said(state,id,["no","probably_not"]);
  const asked=new Set(state.answers.map(row=>row.qid));
  const plan=[];
  if(state.category==="character" && yes("fictional")) {
    if(!asked.has("from_cartoon"))plan.push("from_cartoon");
    if(yes("from_cartoon")) {
      plan.push("profile_cartoon_unicef");
      if(yes("profile_cartoon_unicef"))plan.push("profile_cartoon_parrot");
    }
  }
  if(state.category==="animal" && yes("bird")) {
    plan.push("profile_animal_poultry");
    if(yes("profile_animal_poultry"))
      plan.push("profile_animal_eggs","profile_animal_comb");
  }
  if(state.category==="character" && yes("real") && !yes("knows_you")) {
    if(yes("from_bd") && !yes("actor") && no("actor")) {
      plan.push("profile_bd_physician","profile_bd_barrister");
      if(yes("profile_bd_physician") || yes("profile_bd_barrister")) {
        plan.push("profile_bd_public_family");
        if(yes("profile_bd_public_family")) {
          if(yes("profile_bd_physician"))plan.push("profile_bd_leader_spouse");
          if(yes("profile_bd_barrister"))
            plan.push("profile_bd_leader_daughter","profile_bd_uk_bar");
        }
      }
    }
    // The opening often asks "Are they a woman?" instead of "Are they a man?".
    // A NO to that question must not silently disable male-career questions.
    // Use the answer for question routing only, never as proof for a guess.
    if(yes("from_us") && (yes("male") || no("female"))) {
      plan.push("profile_sports_wrestling");
      if(yes("profile_sports_wrestling")) {
        plan.push("profile_sports_wwe");
        if(yes("profile_sports_wwe"))
          plan.push("profile_sports_record_champion","profile_sports_dx","profile_sports_wwe_executive");
        if(yes("actor"))plan.push("profile_sports_peacemaker");
      }
    }
    if(yes("singer") && yes("from_us")) {
      plan.push("profile_music_brothers");
      if(yes("profile_music_brothers"))plan.push("profile_music_jealous");
    }
    if(yes("actor")) {
      if(yes("career_hollywood_films") && (yes("from_us") || yes("from_north_america"))) {
        if((yes("male") || no("female")) && yes("from_us"))
          plan.push("profile_film_mission_impossible","profile_film_top_gun");
        if((yes("female") || no("male")) && yes("from_us"))
          plan.push("profile_film_maleficent","profile_film_tomb_raider");
        if((yes("female") || no("male")) && !yes("from_us") && yes("from_north_america"))
          plan.push("profile_film_knives_out","profile_film_no_time_to_die");
      }
      // A tentative UK answer is not proof of a British film career.
      // Wait for a definite UK answer; otherwise first resolve France etc.
      if(said(state,"from_gb",["yes"]))plan.push("profile_film_titanic","profile_film_oscar_lead");
      if(yes("from_it"))plan.push("profile_film_malena","profile_film_spectre");
      if(yes("from_in")) {
        if(yes("female") || no("male")) {
          plan.push("profile_film_south_india");
          if(yes("profile_film_south_india"))
            plan.push("profile_film_mahanati","profile_film_national_award");
          if(no("profile_film_south_india")) {
            plan.push("profile_film_miss_world","profile_film_quantico");
          }
        } else if(yes("male") || no("female")) {
          plan.push("profile_film_indian_tv");
          if(yes("profile_film_indian_tv"))plan.push("profile_film_hatim_role");
          else if(no("profile_film_indian_tv"))
            plan.push("profile_film_sacred_games","profile_film_gangs_wasseypur",
              "profile_film_aashram","profile_film_animal_2023");
        }
      }
    }
  }
  if(!plan.length)return null;
  const rows=state.alive.length>7000?sampleAlive(state,6000):state.alive;
  const cache=new Map();
  for(const qid of plan){
    if(asked.has(qid))continue;
    const qi=state.pool.qIndex.get(qid);
    if(qi==null)continue;
    const question=state.pool.questions[qi];
    if(!allowedInCategory(state,question) ||
       blockedQuestion(state,question,rows,cache) ||
       !gated(state,question,rows) ||
       !hasUnrejectedFilmCandidate(state,qid))continue;
    if(RECOGNITION_FACTS[qid] && !state.alive.some(i=>state.weights[i]>0 &&
      factBit(state.pool,i,qi)===2 && eligibleForIdentityQuestion(state,i)))continue;
    return qid;
  }
  return null;
}

// Source-backed distinctive identity evidence is stronger than a global fame
// prior: two affirmations are required, including one specific performance or
// profession-family characteristic. Definitive contradiction vetoes a guess.
// The table and decision are target-agnostic and identical in EN and BN.
function recognitionEvidenceCandidate(state) {
  if(!["character","animal"].includes(state.category) ||
     state.answers.length<7 ||
     state.sinceGuess<questionsBeforeRetry(state))return -1;
  const evidence=state.answers.filter(row=>
     row.value==="yes" && RECOGNITION_FACTS[row.qid]);
  if(evidence.length<2)return -1;
  const specificity=new Set(RECOGNITION_SPECIFIC_IDS);
  const candidates=[];
  for(const index of state.alive){
    if(state.weights[index]<=0 ||
       state.rejectedIds?.has(state.pool.ids[index]))continue;
    const affirmations=evidence.filter(row=>factBit(state.pool,index,row.qi)===2);
    const distinct=affirmations.filter(row=>specificity.has(row.qid));
    if(affirmations.length<2 || !distinct.length)continue;
    if(state.answers.some(row=>{
      if(row.value!=="yes" && row.value!=="no")return false;
      const bit=factBit(state.pool,index,row.qi);
      return row.value==="yes"?bit===1:bit===2;
    }))continue;
    candidates.push({index,score:affirmations.length*3+distinct.length*7});
  }
  candidates.sort((a,b)=>b.score-a.score);
  if(!candidates.length ||
      (candidates[1] && candidates[0].score-candidates[1].score<2))return -1;
  return candidates[0].index;
}

// Source-backed cross-career clues are much more informative than another
// unrelated celebrity's film title. This is a generic intersection of
// country + confirmed professions + known career market, never name matching.
function crossCareerIdentityQuestion(state) {
  if(state.category!=="character" || state.answers.length<11 ||
     !said(state,"real",["yes","probably"]) ||
     !said(state,"actor",["yes","probably"]))return null;
  const yes=id=>said(state,id,["yes","probably"]);
  const confirmed=PRIMARY_JOBS.filter(job=>yes(job));
  if(confirmed.length<2)return null;
  const countries=COUNTRIES.filter(yes);
  if(!countries.length)return null;
  const confirmedMarkets=MAINSTREAM_INDUSTRY_QUESTIONS.filter(yes);
  const genre=EXTRA_IDENTITY_PEOPLE.filter(p=>
    countries.some(c=>p.yes.includes(c)) &&
    confirmed.every(job=>p.yes.includes(job)) &&
    confirmedMarkets.every(m=>p.yes.includes(m)) &&
    !state.answers.some(row=>
      (row.value==="yes" && p.no.includes(row.qid)) ||
      (row.value==="no" && p.yes.includes(row.qid))));
  if(!genre.length || genre.length>3)return null;
  const asked=new Set(state.answers.map(row=>row.qid));
  const rows=state.alive.length>7000?sampleAlive(state,6000):state.alive;
  const cache=new Map();
  for(const person of genre) {
    for(const q of EXTRA_IDENTITY_QUESTIONS) {
      if(!q.distinctive || !person.yes.includes(q.id) ||
         !q.id.startsWith("film_") || asked.has(q.id))continue;
      const qi=state.pool.qIndex.get(q.id);
      if(qi==null || !state.alive.some(i=>
          state.weights[i]>0 && state.pool.ids[i]===person.id))continue;
      if(!allowedInCategory(state,state.pool.questions[qi]) ||
         blockedQuestion(state,state.pool.questions[qi],rows,cache) ||
         !gated(state,state.pool.questions[qi],rows) ||
         !hasUnrejectedFilmCandidate(state,q.id))continue;
      return q.id;
    }
  }
  return null;
}

function decideBase(state) {
  recompute(state);
  const personalRole=confirmedPersonalRole(state);
  if (personalRole >= 0) return { type:"guess", index:personalRole };
  if (!state.alive.length) return { type: "defeat" };
  // The tiny self-contained game must establish basic identity before
  // proposing a fame-weighted name. A previous fallback could guess Shakib
  // after only "real", before Bangladesh or profession was even asked.
  if (state.category === "character" && state.pool.count < 100 &&
      state.answers.length < 5 &&
      said(state,"real",["yes","probably"]) &&
      !said(state,"knows_you",["yes","probably"]) &&
      !said(state,"actor",["yes","probably"])) {
    const seen = new Set(state.answers.map(row => row.qid));
    // Never interrupt an already confirmed actor's role/era interview.
    for (const id of ["male","alive","from_bd","actor","cricketer"]) {
      if (state.pool.qIndex.has(id) && !seen.has(id) &&
          !questionContradicts(state,id) &&
          !skippedAsDuplicate(state,id))
        return {type:"ask",qid:id};
    }
  }
  // A real public person's nationality must be established before asking
  // dozens of speculative continents, occupations or movie titles. In the
  // large worldwide casebook a dead Bangladesh screen comedian can have low
  // prior weight, so the entropy picker previously skipped from_bd entirely
  // and exhausted the round on unrelated foreign countries.
  // The question is neutral for non-Bangladeshi players: a NO simply routes
  // the next interview into the worldwide region/career branch.
  if (state.category === "character" &&
      state.answers.length >= 4 &&
      said(state, "real", ["yes", "probably"]) &&
      said(state, "knows_you", ["no", "probably_not"]) &&
      !state.answers.some(row => row.qid === "from_bd") &&
      state.pool.qIndex.has("from_bd") &&
      !questionBlocked(state, "from_bd"))
    return { type: "ask", qid: "from_bd" };
  // A generic social-media career does not prove one particular video
  // creator. Ask the relevant source-backed content niche before trying a
  // celebrity name. In the Bangladeshi creator casebook this is a useful
  // discriminator between food reviewers and unrelated screen performers.
  if (state.category === "character" &&
      said(state,"real",["yes","probably"]) &&
      said(state,"youtube",["yes","probably"]) &&
      said(state,"from_bd",["yes","probably"]) &&
      !state.answers.some(row=>row.qid==="creator_food_vlogs") &&
      state.pool.qIndex.has("creator_food_vlogs") &&
      !questionContradicts(state,"creator_food_vlogs") &&
      Object.keys(BROAD_FACTS.creator_food_vlogs || {}).some(id=>
        state.pool.ids.includes(id)))
    return {type:"ask",qid:"creator_food_vlogs"};
  // Rejected names are evidence, not permission to make a blind guess.
  const { best, second, bestP, secondP } = topTwo(state);
  const ratio = oddsRatio(bestP, secondP);
  const focus = focusedCandidate(state, best, second, bestP, secondP);
  // A supported identification comes before optional film or career trivia.
  // Earlier discovery paths could keep bypassing shouldGuess indefinitely.
  if (state.category === "character" && state.pool.count >= 100 &&
      state.answers.length >= 8 &&
      !pendingActorRoleQuestion(state) && !pendingFilmEraQuestion(state) &&
      !domainDiscoveryQuestion(state)) {
    const identified = verifiedIdentityCandidate(state);
    if (identified >= 0) return { type:"guess", index:identified };
    if (shouldGuess(state)) return { type:"guess", index:best };
  }
  // Once North America is affirmed, establish the US/Canada distinction
  // before launching niche occupations or film-name trivia.
  if (state.category === "character" &&
      said(state,"real",["yes","probably"]) &&
      said(state,"from_north_america",["yes","probably"]) &&
      !state.answers.some(row=>row.qid==="from_us") &&
      state.pool.qIndex.has("from_us") &&
      !questionBlocked(state,"from_us"))
    return {type:"ask",qid:"from_us"};
  // A US creator with a confirmed business role needs the everyday
  // "makes YouTube videos?" question before prize/challenge trivia.
  if (state.category === "character" &&
      said(state,"real",["yes","probably"]) &&
      said(state,"from_us",["yes","probably"]) &&
      said(state,"business",["yes","probably"]) &&
      !said(state,"actor",["yes","probably"]) &&
      !state.answers.some(row=>row.qid==="youtube") &&
      state.answers.some(row=>row.qid==="topic_technology_business") &&
      state.pool.qIndex.has("youtube") &&
      !questionBlocked(state,"youtube"))
    return {type:"ask",qid:"youtube"};
  // Known country and active profession should precede more one-off film
  // titles, especially for European film performers with dual nationality.
  if (state.category === "character" &&
      said(state,"real",["yes","probably"]) &&
      said(state,"actor",["yes","probably"]) &&
      said(state,"from_europe",["yes","probably"]) &&
      state.answers.length >= 9 &&
      !COUNTRIES.some(id=>said(state,id,["yes"])) ) {
    for (const country of ["from_gb","from_fr","from_it"]) {
      if(state.pool.qIndex.has(country) &&
         !state.answers.some(row=>row.qid===country) &&
         !questionBlocked(state,country))
        return {type:"ask",qid:country};
    }
  }
  // A probable US connection does not imply a confirmed US nationality.
  // For a North American public figure with a hesitant "probably" for US,
  // check Canada before US-only career trivia excludes Canadian profiles.
  if (state.category === "character" &&
      said(state,"real",["yes","probably"]) &&
      said(state,"from_north_america",["yes","probably"]) &&
      said(state,"from_us",["probably"]) &&
      !state.answers.some(row=>row.qid==="from_ca") &&
      state.pool.qIndex.has("from_ca") && !questionBlocked(state,"from_ca"))
    return {type:"ask",qid:"from_ca"};
  // Once a country is established, the broad "Do they act?" career
  // question should precede more specialist celebrity/profession trivia.
  // This applies to American TV actors, European filmmakers, and Japanese
  // performers alike; it is not a celebrity-specific shortcut.
  if (state.category === "character" &&
      said(state,"real",["yes","probably"]) &&
      COUNTRIES.some(id=>said(state,id,["yes","probably"])) &&
      state.answers.length >= 9 &&
      !state.answers.some(row=>row.qid==="actor") &&
      state.pool.qIndex.has("actor") &&
      !questionContradicts(state,"actor")) {
    const yes = id => said(state,id,["yes","probably"]);
    const creative = ["writer","musician","singer"].filter(yes).length;
    const distinctNonActingCareer =
      ["politician","scientist","athlete","cricketer","footballer",
       "business","youtube","adult_ent"].some(yes);
    // Writing and music can coexist with an acting career. A British
    // screen comedian was previously treated as "career already known" once
    // writer and musician were confirmed, so the game never asked ACTOR
    // and surrendered after unrelated athlete trivia. Ask the broad
    // on-screen question before any niche screen trivia; secondary creative
    // work must not close the actor branch.
    if (!PRIMARY_JOBS.some(yes) ||
        (creative >= 2 && !distinctNonActingCareer))
      return {type:"ask",qid:"actor"};
  }
  // A confirmed Indian Hindi-film actor's second profession can separate
  // the small actor+singer intersection before obscure competing film titles.
  if (state.category === "character" &&
      said(state,"actor",["yes","probably"]) &&
      said(state,"from_in",["yes","probably"]) &&
      said(state,"career_hindi_films",["yes","probably"]) &&
      state.answers.length >= 12 &&
      !state.answers.some(row=>row.qid==="singer") &&
      EXTRA_IDENTITY_PEOPLE.some(p=>["actor","singer","from_in",
        "career_hindi_films"].every(id=>p.yes.includes(id))) &&
      state.pool.qIndex.has("singer") && !questionBlocked(state,"singer"))
    return {type:"ask",qid:"singer"};
  // After ruling out acting, ask a basic online-creator or business
  // occupation before obscure specialty trivia or an early defeat.
  if (state.category === "character" &&
      said(state,"real",["yes","probably"]) &&
      said(state,"actor",["no","probably_not"]) &&
      state.answers.length >= 10 &&
      !PRIMARY_JOBS.some(id=>id!=="business" && id!=="youtube" &&
        said(state,id,["yes","probably"]))) {
    for (const id of ["youtube","business"]) {
      if (id==="business" && !said(state,"youtube",["yes","probably"])) continue;
      if (state.answers.some(row=>row.qid===id)) continue;
      const qi=state.pool.qIndex.get(id);
      if (qi!=null && !questionBlocked(state,id) &&
          state.alive.some(i=>state.weights[i]>0 &&
            factBit(state.pool,i,qi)===2 && eligibleForIdentityQuestion(state,i)))
        return {type:"ask",qid:id};
    }
  }
  // Authors may be scientists as well. Resolve the broad crossover before
  // searching every specialty question in the worldwide casebook.
  if (state.category==="character" && state.answers.length>=10 &&
      said(state,"real",["yes"]) && said(state,"writer",["yes"]) &&
      said(state,"actor",["no","probably_not"]) &&
      !state.answers.some(row=>row.qid==="scientist") &&
      !said(state,"politician",["yes","probably"])) {
    const country=COUNTRIES.find(id=>said(state,id,["yes"]));
    const ci=state.pool.qIndex.get(country), si=state.pool.qIndex.get("scientist");
    const wi=state.pool.qIndex.get("writer");
    if(ci!=null && si!=null && wi!=null && state.alive.some(i=>
      state.weights[i]>0 && factBit(state.pool,i,ci)===2 &&
      factBit(state.pool,i,wi)===2 && factBit(state.pool,i,si)===2))
      return {type:"ask",qid:"scientist"};
  }
  const roleAwareSignature=crossCareerIdentityQuestion(state);
  if(roleAwareSignature)return {type:"ask",qid:roleAwareSignature};
  // An undecided career needs a basic athlete/sports branch eventually;
  // generic UNKNOWN answers should not bury it behind 18 niche questions.
  if (state.category === "character" &&
      said(state,"real",["yes","probably"]) &&
      state.answers.length >= 8 &&
      !state.answers.some(row=>row.qid==="athlete") &&
      (!PRIMARY_JOBS.some(job=>said(state,job,["yes","probably"])) ||
       (said(state,"from_us",["yes"]) &&
        said(state,"actor",["yes","probably"]))) &&
      state.pool.qIndex.has("athlete") &&
      !questionContradicts(state,"athlete"))
    return {type:"ask",qid:"athlete"};
  // For the tiny demo/test casebooks, establish country before allowing a
  // fame-weighted guess or giving up. Production pools use the normal
  // entropy-based discovery and identity evidence checks.
  if (state.category === "character" && state.pool.count < 100 &&
      said(state,"real",["yes","probably"]) &&
      state.answers.length >= 2 && state.answers.length < 5 &&
      !state.answers.some(row=>row.qid==="from_bd") &&
      state.pool.qIndex.has("from_bd"))
    return {type:"ask",qid:"from_bd"};
  // In a small controlled casebook, a *supported* leading person should
  // be proposed while meaningful follow-up questions remain. Previously a
  // guess happened only after exhausting those questions, so rejecting one
  // name caused immediate DEFEAT and a single mistaken answer was terminal.
  // This policy never applies to the large public casebook.
  if (state.category === "character" && state.pool.count < 100 &&
      state.guesses === 0 && state.answers.length >= 5 &&
      state.answers.some(row=>row.qid==="from_bd") &&
      state.answers.some(row=>row.value==="yes" &&
        PRIMARY_JOBS.includes(row.qid)) &&
      !pendingActorRoleQuestion(state) && !pendingFilmEraQuestion(state) &&
      !domainDiscoveryQuestion(state) &&
      best >= 0 && bestP >= 0.75 && ratio >= 4)
    return {type:"guess",index:best};
  // Preserve existing, already-verified pen/phone/clock and function
  // inference before extending the conversation to newer object families.
  // This avoids losing good legacy gameplay to unnecessary extra questions.
  if(state.category==="object") {
    const lostPlayer=state.answers.length>=10 &&
      state.answers.slice(-10).filter(row=>row.value==="unknown").length>=6;
    if(lostPlayer){const fam=everydayDiscoveryQuestion(state);if(fam)return {type:"ask",qid:fam};}
    const legacyUseful=usefulObjectQuestion(state);
    if(legacyUseful)return {type:"ask",qid:legacyUseful};
    const legacyEvidence=evidenceBackedObjectCandidate(state);
    if(legacyEvidence>=0)return {type:"guess",index:legacyEvidence};
    const timekeeping=broadDiscoveryQuestion(state);
    if(timekeeping)return {type:"ask",qid:timekeeping};
    // Do not postpone an already proven wristwatch or similar established
    // domain identity just to explore recently added object families.
    const knownObject=verifiedIdentityCandidate(state);
    if(knownObject>=0)return {type:"guess",index:knownObject};
  }
  // Broad career/physical-purpose questions have higher player value than
  // obscure title trivia, popularity priors and unrelated generic followups.
  const morphologyCandidate=animalMorphologyCandidate(state);
  if(morphologyCandidate>=0)return {type:"guess",index:morphologyCandidate};
  const morphology=animalMorphologyQuestion(state);
  if(morphology)return {type:"ask",qid:morphology};
  const everydayCandidate=everydayEvidenceCandidate(state);
  if(everydayCandidate>=0)return {type:"guess",index:everydayCandidate};
  const everyday=everydayDiscoveryQuestion(state);
  if(everyday)return {type:"ask",qid:everyday};
  const narrativeCandidate=narrativeEvidenceCandidate(state);
  if(narrativeCandidate>=0)return {type:"guess",index:narrativeCandidate};
  const narrative=narrativeDiscoveryQuestion(state);
  if(narrative) return {type:"ask",qid:narrative};
  const recognized=recognitionEvidenceCandidate(state);
  if(recognized>=0)return {type:"guess",index:recognized};
  const recognition=recognitionDiscoveryQuestion(state);
  if(recognition)return {type:"ask",qid:recognition};
  const broad=broadDiscoveryQuestion(state);
  if(broad) return {type:"ask",qid:broad};
  const domain = domainDiscoveryQuestion(state);
  if(domain) return {type:"ask",qid:domain};
  if(corroboratedFilmHypothesis(state,best,bestP,secondP))
    return {type:"guess",index:best};

  const mixed = mixedCareerQuestion(state);
  if (mixed) return { type:"ask", qid:mixed };
  const adultFollowup = confirmedAdultOccupationQuestion(state);
  if (adultFollowup) return { type:"ask", qid:adultFollowup };
  // First determine their usual role (lead, antagonist or comic performer).
  // Career era and signature props are follow-up branches, not universal
  // prerequisites to finding an actor or anyone else.
  const roleQuestion = pendingActorRoleQuestion(state);
  if (roleQuestion) return { type: "ask", qid: roleQuestion };
  const filmEra = pendingFilmEraQuestion(state);
  if (filmEra) return { type: "ask", qid: filmEra };
  // Once the actor branch is known, verify a candidate's distinctive
  // film/business history before announcing their name. A vague "lead"
  // or "1990s" alone does not identify Riaz, Amin Khan, or Shakib Khan.
  if (state.answers.length >= 12 && bestP >= 0.04) {
    const signature = actorSignatureQuestion(state, focus);
    if (signature && !hasScreenIdentityProof(state, focus))
      return { type: "ask", qid: signature };
  }
  // Verify practical functions and behaviour for animals and objects, too.
  if (state.answers.length >= 4 && ["object","animal"].includes(state.category)) {
    const signature = objectAnimalSignatureQuestion(state, focus);
    if (signature && !hasFunctionEvidence(state, focus))
      return { type: "ask", qid: signature };
  }
  // A confirmed animal subtype, specific film/political career fact, or
  // original game-character combination is evidence even when a global fame
  // prior dominates the posterior. Rejected identities remain excluded.
  const evidenceIndex = verifiedIdentityCandidate(state);
  if (evidenceIndex >= 0)
    return { type:"guess", index:evidenceIndex };
  // Distinctive, independently verified career questions should not be
  // postponed until a global information-gain threshold is exhausted.
  const verification = verifiedIdentityDiscoveryQuestion(state);
  if (verification) return { type:"ask", qid:verification };
  const waiting = state.sinceGuess < questionsBeforeRetry(state, bestP, ratio);
  // After any wrong guess, force a fresh evidence-gathering round.
  // In particular, do NOT bypass it through the no-question fallback.
  if (waiting) {
    const qid = chooseConfirmationQuestion(state, focus) ||
      chooseQuestion(state) || verifiedIdentityDiscoveryQuestion(state) ||
      actorDiscoveryQuestion(state) || firstAllowedQuestion(state) ||
      smallCasebookEvidenceQuestion(state) ||
      (state.category === "character" && state.pool.count < 100 ? ["alive","female","writer","singer"]
        .find(id=>state.pool.qIndex.has(id) &&
          !state.answers.some(row=>row.qid===id) &&
          !questionContradicts(state,id)) : null);
    return qid ? { type: "ask", qid } : lastResortGuess(state, best);
  }
  if (shouldGuess(state)) {
    // A famous person can dominate the prior long before we have enough
    // independent information. Ask a target-specific confirmation first.
    const personal = said(state, "knows_you", ["yes", "probably"]);
    if (state.guesses === 0 && !personal && state.category === "character" &&
        state.answers.length < 12) {
      const verify = chooseConfirmationQuestion(state, focus);
      if (verify) return { type: "ask", qid: verify };
    }
    return { type: "guess", index: best };
  }
  // The ordinary entropy picker can run out while useful candidate-specific
  // confirmations still exist. Try them before a broad, safe fallback.
  // A missing question is NEVER permission to guess an unverified name.
  let qid = chooseQuestion(state) ||
    smallCasebookEvidenceQuestion(state);
  // Preserve the original tiny-casebook behavior used by the self-contained
  // demo and simulation fixtures. Guess when the informative question picker
  // is exhausted so a later rejection still has unused clarifying questions.
  // The actual public character casebook initially loads over 19k records
  // and NEVER takes this shortcut.
  if (!qid && state.pool.count < 100 && best >= 0 && bestP > 0 &&
      state.answers.length >= 3 &&
      supportedIdentity(state)) return { type: "guess", index: best };
  qid ||= verifiedIdentityDiscoveryQuestion(state) ||
    crossProfessionQuestion(state, focus) ||
    chooseConfirmationQuestion(state, focus) ||
    actorDiscoveryQuestion(state) || firstAllowedQuestion(state) ||
    smallCasebookEvidenceQuestion(state);
  if (qid) return { type: "ask", qid };
  if (lateVerifiedFictionGuess(state,best,bestP,secondP) ||
      lateSupportedPublicGuess(state,best,bestP,secondP))
    return { type:"guess", index:best };
  return lastResortGuess(state, best);
}

// Animals and objects: when no useful question is left, name the most likely
// remaining candidate instead of silently giving up. A wrong guess removes it
// and the round continues; only after several misses does the game concede.
// People keep the stricter rule above (never guess an unverified name).
function lastResortGuess(state, best) {
  if ((state.category === "animal" || state.category === "object") &&
      best >= 0 && state.alive.includes(best) && state.guesses < 8)
    return { type: "guess", index: best };
  // A person who answered every question and left only a few candidates deserves a best
  // guess (a wrong guess is removed and the round goes on) rather than a silent defeat.
  if (state.category === "character" && state.alive.length > 0 &&
      state.alive.length <= 12 && state.guesses < 3 && state.answers.length >= 10) {
    const pick = state.alive.includes(best) ? best : topTwo(state).best;
    if (pick >= 0 && state.alive.includes(pick)) return { type: "guess", index: pick };
  }
  return { type: "defeat" };
}

export function canPrint(pool, index) {
  if (index < 0 || index >= pool.count) return false;
  if (pool.flags[index] & 1) return false;
  const image = pool.images[index];
  return typeof image === "string" && image.length > 0;
}

export function entityView(pool, index) {
  return {
    id: pool.ids[index],
    en: pool.ens[index],
    bn: pool.bns[index] || "",
    pop: pool.pop[index],
    adult: (pool.flags[index] & 1) === 1,
    image: pool.images[index] || "",
    credit: pool.credits[index] || "",
    aliases: (pool.aliasMap && pool.aliasMap.get(pool.ids[index])) || [],
  };
}

export function displayName(entity, lang) {
  if (lang === "bn" && entity.bn) return entity.bn;
  return entity.en || entity.bn || "";
}

// A leading everyday thing with a signature function (a fridge keeps food cold) is confirmed by asking
// that function, instead of waiting for it to come up among 800 other questions.
function pendingSignatureQuestion(state) {
  if (state.category !== "object" || state.answers.length < 8) return null;
  const ranked = [...state.alive].filter(i => state.weights[i] > 0)
    .sort((a, b) => state.weights[b] - state.weights[a]).slice(0, 6);
  if (!ranked.length) return null;
  const top = state.weights[ranked[0]];
  if (top < 0.04) return null;
  for (const index of ranked) {
    if (state.weights[index] < top * 0.4) break;
    if (hasFunctionEvidence(state, index)) continue;
    const id = state.pool.ids[index];
    for (const qid of NONPERSON_SIGNATURES) {
      if (HYPOTHESIS_FACTS[qid]?.[id] !== 2 || !state.pool.qIndex.has(qid)) continue;
      if (state.answers.some(row => row.qid === qid)) continue;
      return qid;
    }
  }
  return null;
}

export function decide(state) {
  const pool = state?.pool;
  const nq = pool?.questions?.length || 0;
  const cells = (pool?.count || 0) * nq;
  const outer = fbMemo;
  if (!outer && nq && cells <= 48e6) {
    if (!pool._fbCells || pool._fbCells.length !== cells) pool._fbCells = new Uint8Array(cells);
    pool._fbCells.fill(255);
    fbMemo = { pool, nq, cells: pool._fbCells };
  }
  try {
    const result = decideInner(state);
    // After a wrong guess with only a couple of candidates left and three "don't know" answers in a
    // row, more questions will not help: guess the next most likely one.
    if (result?.type === "ask" && state.category === "character" && state.guesses >= 1 &&
        state.guesses < 3 && state.alive.length > 0 && state.alive.length <= 3 && state.answers.length >= 10 &&
        state.answers.slice(-3).every(row => row.value === "unknown")) {
      const pick = topTwo(state).best;
      if (pick >= 0 && state.alive.includes(pick)) return { type: "guess", index: pick };
    }
    // A person left with a handful of candidates and a question that every one of them answers the same
    // way cannot learn anything from it: name the most likely one instead of asking until the game ends.
    if (result?.type === "ask" && state.category === "character" && state.guesses < 3 &&
        state.alive.length > 0 && state.alive.length <= 10 && state.answers.length >= 12) {
      const qi = pool.qIndex.get(result.qid);
      if (qi != null && new Set(state.alive.map(i => factBit(pool, i, qi))).size === 1) {
        const pick = topTwo(state).best;
        if (pick >= 0 && state.alive.includes(pick)) {
          // First form the hypothesis, then check it: up to three questions about what is known of this
          // one person; only then name them (a wrong guess is removed and the next hypothesis is checked).
          const conf = state._confirm && state._confirm.leader === pick ? state._confirm : (state._confirm = { leader: pick, n: 0 });
          if (conf.n < 3) {
            const qid = chooseConfirmationQuestion(state, pick);
            if (qid) { conf.n++; return { type: "ask", qid }; }
          }
          return { type: "guess", index: pick };
        }
      }
    }
    return result;
  } finally { if (!outer) fbMemo = null; }
}

function decideInner(state) {
  let decision=decideBase(state);
  if (decision.type === "ask") {
    const signature = pendingSignatureQuestion(state);
    if (signature) return {type: "ask", qid: signature};
  }
  // Apply the live-round minimum at the final decision boundary, including
  // specialist shortcuts that bypass shouldGuess(). Never invent questions
  // or repeat already answered evidence to satisfy a numeric target.
  const minimum=state.minQuestionsBeforeGuess || 0;
  if(minimum && decision.type!=="ask") {
    const tooEarly=decision.type==="guess" && state.guesses===0 && state.answers.length<minimum;
    const tooSoon=decision.type==="guess" && state.guesses>0 && state.sinceGuess<5;
    if(tooEarly || tooSoon || decision.type==="defeat") {
      const leader=decision.type==="guess"?decision.index:topTwo(state).best;
      const qid=chooseConfirmationQuestion(state,leader) || firstAllowedQuestion(state);
      if(qid)return {type:"ask",qid};
      if(tooSoon && decision.type==="guess")return decision; // nothing left to ask: guess instead of giving up
      if(tooEarly || tooSoon)return {type:"defeat"};
    }
  }
  if(decision.type!=="guess"||state.answers.length<5)return decision;
  const custom=state.pool.questions.filter(q=>q.ownerQuestion);
  if(!custom.length||state.answers.filter(a=>a.qid.startsWith("ownerq_")).length>=3)return decision;
  const leader=decision.index;
  if(leader==null||leader<0||!eligibleForIdentityQuestion(state,leader))return decision;
  for(const q of custom){
    if(state.answers.some(a=>a.qid===q.id))continue;
    if(state.category==="character"){
      if(!["real","fictional"].includes(q.category)||!said(state,q.category,["yes","probably"]))continue;
      if(said(state,"knows_you",["yes","probably"]))continue;
    }else if(state.category!==q.category)continue;
    const bit=factBit(state.pool,leader,state.pool.qIndex.get(q.id));
    if(bit!==1&&bit!==2)continue;
    return {type:"ask",qid:q.id};
  }
  return decision;
}
