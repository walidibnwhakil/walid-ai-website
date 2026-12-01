import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");

test("the learn form keeps its name field when the language changes", () => {
  assert.match(html, /id="learn-name"/);
  assert.match(html, /id="learn-name-text"/);
  assert.match(html, /id="learn-photo"/);
  assert.doesNotMatch(app, /learn-name-label"\)\.textContent/);
  assert.doesNotMatch(app, /learn-photo-label"\)\.textContent/);
  assert.match(app, /learn-name-text"\)\.textContent/);
});

test("a failed or empty teach shows a message and does not hide the form", () => {
  assert.match(html, /app\.js\?v=riddlex-public-marriage-20261202/);
  assert.match(html, /<form id="learn" hidden novalidate>/);
  assert.match(app, /learnForm\.hidden = false;\s*\$\("learn-save"\)\.disabled = false;/);
  assert.match(app, /needName/);
  assert.match(app, /showLearnMessage\("failedSave"\)/);
  const failure = app.slice(app.indexOf('showLearnMessage("failedSave")'));
  assert.doesNotMatch(failure, /learnForm\.hidden = true/);
});

test("phone choices sit under the bubble in compact rows", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /--under-bubble/);
  assert.match(css, /\.answer-row \{ display: contents; \}/);
  assert.match(html, /class="answer-row"/);
  assert.match(html, /id="answer-yes"/);
  assert.match(app, /placeUnderBubble/);
  assert.match(css, /width: fit-content/);
  assert.match(css, /gap: 14px/);
  assert.match(app, /copy\.previous/);
  assert.match(app, /learn\.js\?v=[\w-]+/);
});

test("a saved name ends on a short thank-you in both languages", () => {
  const i18n = readFileSync(new URL("./i18n.js", import.meta.url), "utf8");
  assert.match(app, /learnForm\.hidden = true/);
  assert.match(i18n, /saved: "Thank you\."/);
  assert.match(i18n, /saved: "ধন্যবাদ।"/);
  assert.doesNotMatch(i18n, /approv|review|pending|মালিক|অনুমোদন/i);
});

 test("language switching re-renders learn status and note even after submission", () => {
  assert.match(app,/let learnStatusKey = "defeat"/);
  assert.match(app,/setStatus\(text\(\)\[learnStatusKey\]\)/);
  assert.match(app,/note\.textContent = learnNoteKey \? text\(\)\[learnNoteKey\] : ""/);
  assert.match(app,/else if \(mode === "learn"\) \{[\s\S]*?renderLearnMessage\(\)/);
  assert.doesNotMatch(app,/mode === "learn" && !learnForm\.hidden && !\$\("learn-note"\)\.textContent/);
});
