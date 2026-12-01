const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
const context=await browser.newContext({viewport:{width:1440,height:900}});
await context.route('**/*',route=>{const u=new URL(route.request().url());return route.request().method()==='GET'&&u.hostname==='walid-ai.com'&&!u.pathname.startsWith('/api/')?route.continue():route.abort();});
const page=await context.newPage();
page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log('CONSOLE',m.text().slice(0,500));});
page.on('response',r=>{if(/office|\/admin\//.test(r.url()))console.log('HTTP',r.status(),r.url(),r.headers()['content-type'],r.headers()['cf-cache-status']);});
page.on('requestfailed',r=>{if(/office|\/admin\//.test(r.url()))console.log('FAILED',r.url(),r.failure());});
const response=await page.goto('https://walid-ai.com/admin/',{waitUntil:'domcontentloaded',timeout:45000});
console.log('LIVE HTTP',response.status(),'CSP',response.headers()['content-security-policy']||'', 'report only',response.headers()['content-security-policy-report-only']||'');
const result=await page.evaluate(async()=>{
  const root=document.querySelector('#office-workspace');
  const urls=['/admin-ops.js?v=20261201-office-compat-v7','/admin-office-3d.js?v=20261201-office-compat-v7','/assets/office/office-compatibility.js?v=20261201-v7','/assets/office/greeting-audio.js','/assets/office/vendor/three/build/three.module.js'];
  const resources=await Promise.all(urls.map(async url=>{try{const r=await fetch(url,{cache:'no-store'});return {url,status:r.status,type:r.headers.get('content-type'),length:(await r.arrayBuffer()).byteLength}}catch(e){return {url,error:e.message}}}));
  const gl=document.createElement('canvas').getContext('webgl2');const webgl2=!!gl;gl?.getExtension('WEBGL_lose_context')?.loseContext();
  if(!root)return {resources,webgl2,error:'office markup absent'};
  // Only import public frontend code. No auth bypass, no task data or backend calls.
  let error=null;try{await import('/admin-office-3d.js?v=20261201-office-compat-v7');}catch(e){error={name:e.name,message:e.message,stack:e.stack?.slice(0,1500)}}
  return {resources,webgl2,importMap:!!document.querySelector('script[type="importmap"]'),moduleReady:!!window.WalidOffice3D,error};
});
console.log('LIVE_RESULT',JSON.stringify(result));assert(result.moduleReady,JSON.stringify(result));assert(result.resources.every(r=>r.status===200&&/javascript/.test(r.type)),JSON.stringify(result.resources));
const legacy=await browser.newContext({viewport:{width:1000,height:800}});
await legacy.route('**/*',route=>{const u=new URL(route.request().url());return route.request().method()==='GET'&&u.hostname==='walid-ai.com'&&!u.pathname.startsWith('/api/')?route.continue():route.abort()});
await legacy.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){return kind==='webgl2'?null:get.call(this,kind,...args)}});
const lp=await legacy.newPage(),errors=[];lp.on('pageerror',e=>errors.push(e.message));lp.on('console',m=>{if(/Shader Error|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text().slice(0,300))});
await lp.goto('https://walid-ai.com/admin/',{waitUntil:'domcontentloaded'});
await lp.evaluate(()=>{const el=document.querySelector('#office-workspace');const copy=el.cloneNode(true);document.body.replaceChildren(copy);copy.style.display='block';copy.style.width='900px'});
await lp.addScriptTag({url:'https://walid-ai.com/assets/office/office-compatibility.js?v=20261201-v7'});
await lp.evaluate(()=>window.WalidOffice3D.active(true));
await lp.waitForFunction(()=>{const d=document.querySelector('#office-workspace').dataset;return d.hqLoaded==='21'&&Number(d.hqFrames)>5&&Number(d.hqTriangles)>0},null,{timeout:120000});
const metrics=await lp.locator('#office-workspace').evaluate(e=>({...e.dataset}));console.log('LIVE_WEBGL1',JSON.stringify({renderer:metrics.hqRenderer,webgl:metrics.hqWebGL,loaded:metrics.hqLoaded,departments:metrics.hqDepartments,fps:metrics.hqFps,triangles:metrics.hqTriangles,errors}));assert.equal(metrics.hqWebGL,'1');assert.equal(metrics.hqLoaded,'21');assert.deepEqual(errors,[]);
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
