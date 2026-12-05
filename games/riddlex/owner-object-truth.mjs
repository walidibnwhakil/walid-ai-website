// Browser QA personas: plain everyday answers for hand-written objects (generated from the
// curated data by knowledge/ext/gen_owner_truth.py). Returns "yes" | "no" | null.
import { readFileSync } from "node:fs";
const truth = JSON.parse(readFileSync(new URL("./owner-object-truth.json", import.meta.url), "utf8"));
export function objectTruth(person, qid) {
  const names = [person.canonical, person.name, ...(person.matches || []), ...(person.aliases || [])]
    .filter(Boolean).map((n) => String(n).replace(/\s*#\d+$/, "").trim().toLowerCase());
  for (const n of names) if (truth[n] && truth[n][qid]) return truth[n][qid];
  return null;
}
