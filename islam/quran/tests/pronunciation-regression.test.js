const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const dataDir = path.join(__dirname, "..", "data");
const forbidden = ["ইরজিআী", "আল-াম", "আল-ায়", "আল-া ", "আল-ইনসানু"];

for (let n = 50; n <= 89; n += 1) {
  const file = path.join(dataDir, `surah-${String(n).padStart(3, "0")}.json`);
  const surah = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(surah.surah, n);
  assert.ok(Array.isArray(surah.verses) && surah.verses.length > 0);

  for (const ayah of surah.verses) {
    assert.equal(typeof ayah.arabic, "string");
    assert.equal(typeof ayah.translation, "string");
    assert.equal(typeof ayah.pronunciation, "string");
    assert.ok(ayah.pronunciation.trim(), `${n}:${ayah.verse} has empty pronunciation`);
    for (const bad of forbidden) {
      assert.equal(ayah.pronunciation.includes(bad), false, `${n}:${ayah.verse} contains corrupted form ${bad}`);
    }
  }
}

// Connected reading: the article must join the previous word (e.g. "ইয়া আইয়ুহাল ইনসানু"),
// never appear as a detached " আল-" in the middle of a sentence.
for (let n = 2; n <= 114; n += 1) {
  const name = n < 49 ? `pronunciation-${String(n).padStart(3, "0")}.json` : `surah-${String(n).padStart(3, "0")}.json`;
  const surah = JSON.parse(fs.readFileSync(path.join(dataDir, name), "utf8"));
  for (const ayah of surah.verses) {
    assert.ok(typeof ayah.pronunciation === "string" && ayah.pronunciation.trim(), `${n}:${ayah.verse} has empty pronunciation`);
    assert.equal(/[\u0980-\u09FF] আল-/.test(ayah.pronunciation), false, `${n}:${ayah.verse} has a detached article`);
  }
}
console.log("Quran pronunciation regression checks passed for surahs 2-114.");
