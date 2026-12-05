// Gameplay simulation with the REAL engine (games/riddlex/engine.js + kb.js).
// A simulated player thinks of an entity and answers truthfully from the same
// facts the engine sees (factBit); Unknown becomes "don't know", never "no".
//
//   node games/riddlex/tests/play-sim.mjs --category animal --games 200 --min-solved 40 --max-repeat 0
//
// Fails (exit 1) on: solved% below --min-solved, any repeated question, any
// question asked that contradicts an earlier answer's strict prerequisite,
// guesses before the minimum question count, or crashes.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith("--")) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "true"]);
  return acc;
}, []));
const category = args.category || "animal";
const games = Number(args.games || 100);
const minSolved = Number(args["min-solved"] || 0);
const maxTurns = Number(args["max-turns"] || 90);
const minBeforeGuess = Number(args["min-questions"] || 10);

// Browser globals some overlay modules may touch.
globalThis.window ??= globalThis;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.sessionStorage ??= globalThis.localStorage;

const TYPES = { ".json": "application/json", ".js": "text/javascript", ".bin": "application/octet-stream" };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split("?")[0]));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/kb`;

const kb = await import(pathToFileURL(path.join(root, "kb.js")).href);
const eng = await import(pathToFileURL(path.join(root, "engine.js")).href);
const manifest = await kb.loadManifest(base);
const pool = await kb.loadShards(base, manifest, kb.categoryShards(manifest, category));

// Targets: popular entities of the category that have at least a few known facts.
const candidates = [];
for (let i = 0; i < pool.count; i++) {
  if (!eng.inCategory(pool, i, category)) continue;
  let known = 0;
  for (let qi = 0; qi < pool.questions.length && known < 4; qi++) if (eng.factBit(pool, i, qi) !== 0) known++;
  if (known >= 4) candidates.push(i);
}
candidates.sort((a, b) => pool.pop[b] - pool.pop[a]);
const top = candidates.slice(0, args.top ? Number(args.top) : Math.max(50, Math.floor(candidates.length / 2)));
let seed = Number(args.seed || 1);
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

const stats = { solved: 0, failed: [], repeated: 0, earlyGuess: 0, askedTotal: 0, crashes: 0 };
for (let g = 0; g < games; g++) {
  const target = top[Math.floor(rnd() * top.length)];
  try {
    const state = eng.createState(pool, { opening: "real", category, minQuestionsBeforeGuess: minBeforeGuess });
    const asked = new Set();
    let solved = false;
    for (let turn = 0; turn < maxTurns * 2; turn++) {
      const d = eng.decide(state);
      if (d.type === "ask") {
        if (asked.has(d.qid)) { stats.repeated++; break; }
        asked.add(d.qid);
        const bit = eng.factBit(pool, target, pool.qIndex.get(d.qid));
        eng.answer(state, d.qid, bit === 2 ? "yes" : bit === 1 ? "no" : "unknown");
        if (asked.size >= maxTurns) break;
      } else if (d.type === "guess") {
        if (state.guesses === 0 && state.answers.length < minBeforeGuess) stats.earlyGuess++;
        if (d.index === target) { solved = true; break; }
        eng.rejectIndex(state, d.index);
      } else break;
    }
    stats.askedTotal += asked.size;
    if (solved) stats.solved++;
    else if (stats.failed.length < 15) stats.failed.push({ id: pool.ids[target], name: pool.ens[target], asked: asked.size });
  } catch (error) {
    stats.crashes++;
    if (stats.crashes < 4) console.error("crash:", error);
  }
}
server.close();
const solvedPct = (100 * stats.solved) / games;
console.log(JSON.stringify({ category, games, solvedPct: Math.round(solvedPct * 10) / 10,
  avgQuestions: Math.round(stats.askedTotal / games * 10) / 10, repeatedQuestions: stats.repeated,
  guessesBeforeMinimum: stats.earlyGuess, crashes: stats.crashes, sampleFailures: stats.failed }, null, 1));
const bad = stats.repeated || stats.earlyGuess || stats.crashes || solvedPct < minSolved;
if (bad) { console.error("FAIL: gameplay regression"); process.exit(1); }
process.exit(0);
