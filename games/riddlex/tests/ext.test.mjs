// Regression test for kb-ext.js against a shard written by the Python builder.
// Run: node --test games/riddlex/tests/ext.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, decodeExt, extBit, _installForTest } from "../kb-ext.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const read = (n) => fs.readFileSync(path.join(dir, n));
const json = (n) => JSON.parse(read(n).toString("utf8"));
const buf = () => { const b = read("animals-x.bin"); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const index = json("index.json");
const qids = index.questions.animal;

test("crc32 matches the Python builder", () => {
  assert.equal(crc32(qids.join("\n")), json("crc.json").crc);
});

test("decodes ids, slots and keeps untouched slots Unknown (never No)", () => {
  const rows = decodeExt(buf(), qids);
  assert.deepEqual([...rows.keys()].sort(), ["Q11", "Q7", "c-pikachu"].sort());
  const bit = (id, q) => (rows.get(id)[qids.indexOf(q) >> 2] >> ((qids.indexOf(q) & 3) << 1)) & 3;
  assert.equal(bit("Q7", "xa_primate"), 2);
  assert.equal(bit("Q7", "xa_bat"), 1);
  assert.equal(bit("Q7", "xa_rodent"), 0);
  assert.equal(bit("c-pikachu", "xa_rodent"), 2);
});

test("rejects stale schema and trailing bytes instead of misreading", () => {
  assert.throws(() => decodeExt(buf(), [...qids].reverse()), /schema mismatch/);
  const extra = new Uint8Array(buf().byteLength + 1); extra.set(new Uint8Array(buf()));
  assert.throws(() => decodeExt(extra.buffer, qids), /trailing/);
});

test("extBit: ext question unknown for absent entity; override falls through when not set", () => {
  _installForTest(index, json("questions-x.json"), "animal", decodeExt(buf(), qids));
  assert.equal(extBit("Q7", "xa_primate"), 2);
  assert.equal(extBit("Q999", "xa_primate"), 0);        // entity absent -> Unknown
  assert.equal(extBit("Q7", "mammal"), 2);              // override set
  assert.equal(extBit("Q11", "mammal"), undefined);     // override not set -> use packed value
  assert.equal(extBit("Q7", "from_bd"), undefined);     // not an ext question at all
});
