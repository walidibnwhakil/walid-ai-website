/* Owner-only offline review artifact. Not a production admin portal. */
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
(async()=>{
  const root=process.cwd(),vendor=path.join(root,'assets/office/vendor/three');
  const read=p=>fs.readFileSync(path.join(root,p),'utf8');
  const data=(p,type)=>'data:'+type+';base64,'+fs.readFileSync(path.join(root,p)).toString('base64');
  const logo=data('walid-ai-approved-logo.png','image/png');
  const flower=data('walid-ai-approved-flower.png','image/png');
  const assets={};
  for(const detail of ['crowd','lod','full']){
    const folder=detail==='full'?'assets/office':'assets/office/'+detail;
    for(const f of fs.readdirSync(folder).filter(f=>f.endsWith('.glb'))){
      assets[detail+'/'+f]=data(folder+'/'+f,'model/gltf-binary');
    }
  }
  assert.equal(Object.keys(assets).length,36);
  const original=read('admin-office-3d.js');
  let source=original.replace(/function assetPath\(name, detail='crowd'\) \{[^\n]+\}/,"function assetPath(name,detail='crowd'){return window.__officePreviewAssets[detail+'/'+name+'.glb'];}");
  assert.notEqual(source,original,'preview-only asset URL adapter');
  source=source.replace("'/walid-ai-approved-logo.png'","window.__officePreviewBrand.logo").replace("'/walid-ai-approved-flower.png'","window.__officePreviewBrand.flower");
  const result=await esbuild.build({stdin:{contents:source,sourcefile:'office-preview.js',resolveDir:root},bundle:true,write:false,format:'iife',platform:'browser',minify:true,plugins:[{name:'local-three-only',setup(build){
    build.onResolve({filter:/^three$/},()=>({path:path.join(vendor,'build/three.module.js')}));
    build.onResolve({filter:/^three\/addons\//},args=>({path:path.join(vendor,'examples/jsm',args.path.slice('three/addons/'.length))}));
  }}]});
  const admin=read('admin/index.html'),start=admin.indexOf('<div id="office-workspace"'),end=admin.indexOf('<button id="hq-legacy-toggle"',start);
  assert(start>=0&&end>start);
  const markup=admin.slice(start,end).replace('src="/walid-ai-approved-logo.png"','src="'+logo+'"');
  const css=read('admin-office-3d.css');
  const body='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Walid AI – private offline 3D office preview</title><style>body{background:#101c24;color:#eaf2f4;font:15px system-ui,sans-serif;margin:0;padding:10px}*{box-sizing:border-box}.preview-banner{padding:10px 12px;border:1px solid #637985;border-radius:10px;margin:0 0 10px;background:#223746}.hq-top select{font:inherit;background:#203543;color:#f2f6f6;border:1px solid #70848e;padding:7px;border-radius:8px}#hq-chat,#hq-check,#hq-analytics{display:none!important}'+css+'</style></head><body><div class="preview-banner"><strong>OFFLINE REVIEW — NOT LIVE ADMIN</strong><br>Actual rigged 3D office. No authentication, real tasks, analytics, or network calls are available in this copy.</div>'+markup+'<script>window.__officePreviewAssets='+JSON.stringify(assets)+';window.__officePreviewBrand='+JSON.stringify({logo,flower})+';window.WalidAdminOps={officeAnalytics(){},officeChat(){},officeCheck(){}};</script><script>'+result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+';window.WalidOffice3D.setTasks([],false);window.WalidOffice3D.active(true);</script></body></html>';
  fs.mkdirSync('office-preview-output',{recursive:true});
  fs.writeFileSync('office-preview-output/Walid-AI-3D-Office-Preview.html',body);
  console.log('Offline interactive preview generated:',Buffer.byteLength(body),'bytes; embedded models:',Object.keys(assets).length);
})().catch(e=>{console.error(e);process.exitCode=1});
