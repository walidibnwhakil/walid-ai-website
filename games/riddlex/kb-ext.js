// Riddlex extension layer loader (RXEX sidecar shards).
//
// Purely additive: if kb/ext/* is missing, corrupt or stale, every function
// degrades to "no extra facts" and the game behaves exactly as before.
// Answers are 2-bit: 0 unknown, 1 no, 2 yes. Unknown is never turned into No.

const MAGIC = "RXEX";

let CRC_TABLE = null;
export function crc32(text) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of new TextEncoder().encode(text)) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Pure decoder (also used by the Node regression test).
export function decodeExt(buffer, questionIds) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (buffer.byteLength < 16 || String.fromCharCode(...bytes.subarray(0, 4)) !== MAGIC) throw new Error("not an RXEX shard");
  const version = view.getUint16(4, true);
  const width = view.getUint16(6, true);
  const count = view.getUint32(8, true);
  const crc = view.getUint32(12, true);
  if (version !== 1) throw new Error("unsupported RXEX version " + version);
  if (crc !== crc32(questionIds.join("\n"))) throw new Error("RXEX schema mismatch (stale shard or question list)");
  if (width !== Math.ceil(questionIds.length / 4)) throw new Error("RXEX width does not fit the question list");
  const decoder = new TextDecoder();
  const rows = new Map();
  let off = 16;
  for (let i = 0; i < count; i++) {
    const number = view.getUint32(off, true);
    off += 4;
    let id;
    if (number) id = "Q" + number;
    else {
      const n = bytes[off];
      id = decoder.decode(bytes.subarray(off + 1, off + 1 + n));
      off += 1 + n;
    }
    rows.set(id, bytes.subarray(off, off + width));
    off += width;
  }
  if (off !== buffer.byteLength) throw new Error("RXEX trailing bytes");
  return rows;
}

const state = {
  slots: new Map(),      // question id -> { scope, slot, override }
  popular: new Map(),    // entity id -> popularity of hand-written entities
  shards: new Map(),     // scope -> Map(entity id -> Uint8Array)
  index: null,
  questions: [],
  manifestPromise: null,
  scopePromises: new Map(),
};

async function getJson(url, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: "no-cache" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

// Returns the extension questions to append to the manifest (never throws).
export function loadExtManifest(base = "./kb") {
  state.manifestPromise ||= (async () => {
    try {
      const [index, list] = await Promise.all([
        getJson(`${base}/ext/index.json`), getJson(`${base}/ext/questions-x.json`)]);
      state.index = index;
      for (const info of Object.values(index.scopes || {}))
        for (const [id, pop] of Object.entries(info.popular || {})) state.popular.set(id, pop);
      const meta = new Map(list.questions.map((q) => [q.id, q]));
      for (const [scope, qids] of Object.entries(index.questions || {})) {
        qids.forEach((id, slot) => state.slots.set(id, { scope, slot, override: !!meta.get(id)?.override }));
      }
      state.questions = list.questions.filter((q) => !q.override && q.en && q.bn).map((q) => {
        const copy = { id: q.id, group: q.group, en: q.en, bn: q.bn };
        if (q.parent) copy.extParent = q.parent;   // consumed by prerequisitesFor() in engine.js
        return copy;
      });
    } catch (error) {
      state.questions = [];
      state.slots.clear();
    }
    return state.questions;
  })();
  return state.manifestPromise;
}

// Loads one scope's shard ("animal" | "object" | "person"). Failure leaves the scope unloaded.
export function loadExtScope(base = "./kb", scope) {
  if (!state.scopePromises.has(scope)) {
    state.scopePromises.set(scope, (async () => {
      await loadExtManifest(base);
      const info = state.index?.scopes?.[scope];
      if (!info) return false;
      try {
        const response = await fetch(`${base}/ext/${info.shard}`, { cache: "no-cache" });
        if (!response.ok) throw new Error("HTTP " + response.status);
        state.shards.set(scope, decodeExt(await response.arrayBuffer(), info.questions)); extVer++;
        return true;
      } catch (error) {
        state.shards.delete(scope); extVer++;
        return false;
      }
    })());
  }
  return state.scopePromises.get(scope);
}

// factBit() hook. undefined = "not managed here, fall through to the packed data".
let extVer = 0;
export function extVersion() { return extVer; }

export function extBit(entityId, qid) {
  const slot = state.slots.get(qid);
  if (!slot) return undefined;
  const rows = state.shards.get(slot.scope);
  if (!rows) return slot.override ? undefined : 0;
  const attrs = rows.get(entityId);
  const value = attrs ? (attrs[slot.slot >> 2] >> ((slot.slot & 3) << 1)) & 3 : 0;
  if (slot.override) return value === 1 || value === 2 ? value : undefined;
  return value === 3 ? 0 : value;
}

// Popularity of hand-written everyday animals/objects (0 = no opinion).
export function extPop(entityId) {
  return state.popular.get(entityId) || 0;
}

export function extQuestionList() {
  return state.questions;
}

// Test helper: install a decoded shard without network access.
export function _installForTest(index, questionsFile, scope, rows) {
  state.index = index;
  const meta = new Map(questionsFile.questions.map((q) => [q.id, q]));
  for (const [s, qids] of Object.entries(index.questions)) {
    qids.forEach((id, slot) => state.slots.set(id, { scope: s, slot, override: !!meta.get(id)?.override }));
  }
  state.shards.set(scope, rows); extVer++;
}
