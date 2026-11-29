import assert from "node:assert/strict";
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root=fileURLToPath(new URL("../../",import.meta.url));
const server=spawn("python3",["-m","http.server","8768","--bind","127.0.0.1"],{cwd:root,stdio:"ignore"});
let browser;
try{
  for(let n=0;n<50;n++){try{if((await fetch("http://127.0.0.1:8768/games/riddlex/")).ok)break}catch{}await new Promise(r=>setTimeout(r,100))}
  browser=await chromium.launch({headless:true});
  const ctx=await browser.newContext({serviceWorkers:"block"});
  const p=await ctx.newPage();
  // Exercise real UI, not real Firebase writes: force a deterministic loss
  // and use a controlled submission adapter. Actual Firebase is tested separately.
  await p.route("**/games/riddlex/engine.js?*",async route=>{
    const source=await readFile(new URL("./engine.js",import.meta.url),"utf8");
    await route.fulfill({contentType:"text/javascript",body:source.replace("export function decide(state) {","export function decide(state) { if(state.answers.length) return {type:'defeat'};")});
  });
  await p.route("**/games/riddlex/learn.js?*",async route=>{
    await route.fulfill({contentType:"text/javascript",body:`
      export const answersImplyAdult=()=>false;
      export const nameMatchesAdult=()=>false;
      export const loadLearned=async()=>[];
      export const loadOwnerRecords=async()=>[];
      export async function submitLearning(payload){
        window.__lastLearningPayload=payload;
        if(window.__qaSubmissionMode==="success")return {status:"pending",stored:true};
        if(window.__qaSubmissionMode==="invalid")return {stored:false};
        throw Object.assign(new Error("permission-denied"),{code:"permission-denied"});
      }
    `});
  });
  await p.goto("http://127.0.0.1:8768/games/riddlex/?autotest=1");
  await p.waitForFunction(()=>window.__riddlex);
  await p.evaluate(()=>window.__riddlex.start("animal"));
  await p.waitForFunction(()=>window.__riddlex.state()?.mode==="ask");
  await p.evaluate(()=>window.__riddlex.answer("no"));
  await p.waitForFunction(()=>window.__riddlex.state()?.mode==="learn");
  const note=p.locator("#learn-note");
  const speech=p.locator("#status");
  const name=p.locator("#learn-name");
  const lang=async l=>{await p.locator('[data-set-lang="'+l+'"]').click();};
  await lang("bn");
  await name.fill("Snake");
  const before=await p.evaluate(()=>window.__riddlex.state().answers);
  await p.locator("#learn-save").click();
  await note.waitFor({state:"visible"});
  await p.waitForFunction(()=>document.getElementById("learn-note").textContent.includes("পরে"));
  assert.match(await note.textContent(),/[\u0980-\u09ff]/);
  await lang("en");
  assert.match(await note.textContent(),/Saving is currently unavailable/i);
  assert.equal(await name.inputValue(),"Snake");
  assert.deepEqual(await p.evaluate(()=>window.__riddlex.state().answers),before);
  await lang("bn");
  assert.match(await note.textContent(),/[\u0980-\u09ff]/);
  assert.equal(await name.inputValue(),"Snake");
  await p.evaluate(()=>window.__qaSubmissionMode="invalid");
  await p.locator("#learn-save").click();
  await p.waitForFunction(()=>document.getElementById("learn-note").textContent.includes("নামটি"));
  assert.equal(await name.isVisible(),true);
  await p.evaluate(()=>window.__qaSubmissionMode="success");
  await p.locator("#learn-save").click();
  await p.waitForFunction(()=>document.getElementById("learn-form").hidden);
  await lang("en");
  assert.equal(await p.evaluate(()=>window.__riddlex.state().status),"Thank you.");
  await lang("bn");
  assert.equal(await p.evaluate(()=>window.__riddlex.state().status),"ধন্যবাদ।");
  const payload=await p.evaluate(()=>window.__lastLearningPayload);
  assert.equal(payload.name,"Snake");
  assert.equal(payload.nameBn,"");
  assert.equal(payload.category,"animal");
  assert.equal(payload.file,null);
  console.log("LEARN_LANGUAGE_BROWSER_PASS: error, invalid, success, both directions, answers/name retained, name-only submission");
}finally{if(browser)await browser.close();server.kill();}
