import assert from "node:assert/strict";
import test from "node:test";

import { readFileSync } from "node:fs";
import { poolFromEntries } from "./kb.js";
import { createState, questionBlocked } from "./engine.js";

test("a source-backed habitat question is available to Animal rounds", () => {
  const manifest = JSON.parse(readFileSync(new URL("./kb/manifest.json", import.meta.url), "utf8"));
  const questions = [...manifest.questions, ...TAXONOMY_QUESTIONS];
  const target = SOURCE_ANIMAL_ECOLOGY.animal_habitat_forest[0];
  const pool = poolFromEntries(questions, [
    { id: target, en: "Forest animal", yes: ["animal"] },
    { id: "Q999999999", en: "Unknown animal", yes: ["animal"] },
  ]);
  const state = createState(pool, { category: "animal" });
  assert.equal(questionBlocked(state, "animal_habitat_forest"), false);
});
import { SOURCE_ANIMAL_ECOLOGY } from "./animal-ecology-facts.js";
import { SOURCE_ANIMAL_CONSERVATION } from "./animal-conservation-facts.js";
import { sourceTaxonomyBit, TAXONOMY_QUESTIONS } from "./taxonomy-questions.js";

const ecologyQuestions = [
  "animal_habitat_aquatic",
  "animal_habitat_forest",
  "animal_habitat_grassland",
  "animal_habitat_shrubland",
  "animal_habitat_desert",
  "animal_habitat_mountain",
  "animal_main_food_includes_animals",
];

test("Animal habitat and diet questions are bilingual and category-specific", () => {
  const byId = new Map(TAXONOMY_QUESTIONS.map((question) => [question.id, question]));
  for (const id of ecologyQuestions) {
    const question = byId.get(id);
    assert.ok(question, id);
    assert.equal(question.group, "animal", id);
    assert.ok(question.en.trim(), id);
    assert.ok(question.bn.trim(), id);
  }
});

test("ecology evidence contains only positive source-backed facts", () => {
  for (const id of ecologyQuestions) {
    const animalIds = SOURCE_ANIMAL_ECOLOGY[id];
    assert.ok(Array.isArray(animalIds), id);
    assert.ok(animalIds.length > 0, id);
    assert.equal(new Set(animalIds).size, animalIds.length, id);
    assert.ok(animalIds.every((item) => /^Q\d+$/.test(item)), id);
    assert.equal(sourceTaxonomyBit(animalIds[0], id), 2, id);
    assert.equal(sourceTaxonomyBit("Q999999999", id), 0, id);
  }
  assert.equal(sourceTaxonomyBit("Q146", "animal_habitat_forest"), 0);
});

test("IUCN threatened question uses only explicit VU, EN, and CR statuses", () => {
  const question = TAXONOMY_QUESTIONS.find((row) => row.id === "animal_iucn_threatened");
  assert.ok(question);
  assert.equal(question.group, "animal");
  assert.ok(question.en && question.bn);
  const ids = SOURCE_ANIMAL_CONSERVATION.animal_iucn_threatened;
  assert.equal(ids.length, 2647);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every((id) => /^Q\d+$/.test(id)));
  assert.equal(sourceTaxonomyBit(ids[0], "animal_iucn_threatened"), 2);
  assert.equal(sourceTaxonomyBit("Q999999999", "animal_iucn_threatened"), 0);

  const manifest = JSON.parse(readFileSync(new URL("./kb/manifest.json", import.meta.url), "utf8"));
  const questions = [...manifest.questions, ...TAXONOMY_QUESTIONS];
  const pool = poolFromEntries(questions, [
    { id: ids[0], en: "Threatened animal", yes: ["animal"] },
    { id: "Q999999999", en: "Unknown animal", yes: ["animal"] },
  ]);
  assert.equal(questionBlocked(createState(pool, { category: "animal" }), "animal_iucn_threatened"), false);
});
