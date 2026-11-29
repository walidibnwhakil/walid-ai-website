/* Perspective-projected, interactive office; decorative motion is not work evidence. */
(()=>{
'use strict';
const q=s=>document.querySelector(s), clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), lerp=(a,b,t)=>a+(b-a)*t;
const root=q('#office-workspace');if(!root)return;
const canvas=q('#hq-canvas'),ctx=canvas.getContext('2d'),status=q('#hq-state'),panel=q('#hq-selection'),roster=q('#hq-roster');
if(!ctx){status.textContent='3D view unavailable; use Staff workspace.';return}
const logo=new Image(),flower=new Image();logo.src='/walid-ai-approved-logo.png';flower.src='/walid-ai-approved-flower.png';
const roles=[
{id:'manager',name:'Manager',x:0,z:-7.3,c:'#293c51',skin:'#ac7958'},
{id:'monitor',name:'IT Technician',x:-4.6,z:-2.3,c:'#526b80',skin:'#bb896b'},
{id:'security',name:'Cyber Security Engineer',x:4.6,z:-2.3,c:'#344f4e',skin:'#9a664a'},
{id:'code',name:'CSE Engineer',x:-4.6,z:3.4,c:'#615b79',skin:'#b77e5c'},
{id:'mail',name:'Admin Staff',x:4.6,z:3.4,c:'#8e6d68',skin:'#d2a07d'},
{id:'it-junior',name:'IT Assistant',x:-7.5,z:-2.3,c:'#79959b',skin:'#b88165',ambient:true},
{id:'cyber-junior',name:'Log Analyst',x:7.5,z:-2.3,c:'#60736b',skin:'#bf8d68',ambient:true},
{id:'cse-junior',name:'Testing Assistant',x:-7.5,z:3.4,c:'#a28e76',skin:'#a97353',ambient:true},
{id:'records',name:'Records Assistant',x:7.5,z:3.4,c:'#8594a3',skin:'#b7835c',ambient:true},
{id:'guard',name:'Security Guard',x:-10,z:7.3,c:'#6685a0',skin:'#996b50',ambient:true,walker:true},
{id:'support',name:'Office Support',x:9.7,z:-7.5,c:'#7d6a56',skin:'#c58d64',ambient:true,walker:true},
];
for(const p of roles){p.px=p.x;p.pz=p.z;p.stand=p.walker?1:0;p.angle=0;p.state='unknown';p.greetUntil=0}
let yaw=.13,pitch=.63,distance=25,tx=0,tz=.8,W=0,H=0,ratio=1,selected=null,visible=false,raf=0,last=0,elapsed=0,frame=0,known=false,points=[],objects=[],camera,drag=null,keys=new Set();
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const staticShapes=[];
let analytics=null,analyticsHit=null;
const screen={x:4.9,y:2.05,z:-9.65,w:3.4,h:1.65};
function box(x,y,z,w,h,d,c,target=staticShapes){target.push({kind:'box',x,y,z,w,h,d,c})}
function tile(x,z,w,d,c){staticShapes.push({kind:'floor',x,y:-.006,z,w,d,c})}
function cylinder(x,y,z,r,h,c,target=staticShapes){target.push({kind:'cylinder',x,y,z,r,h,c})}
function picture(x,y,z,w,h,img){staticShapes.push({kind:'picture',x,y,z,w,h,img})}
function plant(x,z){cylinder(x,.22,z,.32,.44,'#aa9076');for(let i=0;i<7;i++){let a=i*2.4;box(x+Math.cos(a)*.26,.7+(i%3)*.16,z+Math.sin(a)*.26,.32,.38,.32,['#3c6551','#517a58','#769160'][i%3])}}
function chair(x,z){box(x,.43,z,.68,.14,.66,'#233542');box(x,.84,z+.31,.66,.76,.13,'#354854');cylinder(x,.21,z,.08,.37,'#27343c');box(x,.045,z,.75,.08,.11,'#303a40');box(x,.045,z,.11,.08,.75,'#303a40')}
function desk(x,z,c='#bd956c'){box(x,.85,z,2.15,.12,1.05,c);for(const dx of [-.92,.92])box(x+dx,.43,z,.12,.78,.84,'#34434c');box(x,.98,z-.15,.95,.07,.3,'#263842');box(x,1.14,z-.36,.12,.42,.12,'#37454e');box(x,1.45,z-.39,1.05,.62,.10,'#1b2630');box(x,1.45,z-.327,.96,.52,.025,'#33566d');for(let i=0;i<4;i++)box(x-.25+(i%2)*.36,1.61-Math.floor(i/2)*.21,z-.309,.26,.055,.012,['#7eb6c1','#d4a56b','#82ad91','#88a7ce'][i]);box(x-.76,1,z+.16,.18,.18,.18,'#e4e1d6');box(x+.77,.96,z+.19,.26,.05,.35,'#eee3cb');chair(x,z+.86)}
tile(0,0,24,20,'#a49d8c');for(let i=-11;i<=11;i+=2)tile(i,0,.018,20,'#c5c0b1');for(let i=-9;i<=9;i+=2)tile(0,i,24,.018,'#c5c0b1');
tile(0,0,2.5,18,'#c6bca8');tile(-6,-.8,6.9,4.2,'#858f8e');tile(6,-.8,6.9,4.2,'#858f8e');tile(-6,4.9,6.9,4.2,'#909b9a');tile(6,4.9,6.9,4.2,'#909b9a');
// Back wall with warm wood, window frames and skyline panels.
box(0,1.65,-10,24,3.3,.16,'#ddd5c6');
for(let i=0;i<8;i++){const x=-10.5+i*3;box(x,1.95,-9.88,2.72,2.35,.035,'#7ca6b5');for(let j=0;j<3;j++){const h=.55+((i*5+j*3)%5)*.25;box(x-.78+j*.75,.85+h/2,-9.84,.55,h,.025,'#577b90')}box(x,1.95,-9.79,.045,2.35,.035,'#eee7da')}
box(0,1.68,-9.7,5.2,3.24,.18,'#79614d');for(let i=-2.45;i<2.6;i+=.23)box(i,1.68,-9.58,.08,3.24,.055,'#b3936d');
picture(0,2.52,-9.48,2.4,.8,logo);picture(0,1.55,-9.48,.85,.85,flower);
box(screen.x,screen.y,screen.z,screen.w+.12,screen.h+.12,.12,'#293944');
staticShapes.push({kind:'analytics',...screen,z:screen.z+.08});
for(const x of [-11.9,11.9]){box(x,.43,0,.12,.85,20,'#bdb6a8');for(let z=-9;z<10;z+=3)box(x,1.35,z,.16,2.7,.15,'#76848a')}
for(const p of roles.filter(p=>!p.walker)){desk(p.x,p.z-.83,p.id==='manager'?'#99714f':'#c0a383')}
for(const [x,z] of [[-10,-9],[10,-9],[-10,0],[10,0],[-2,8],[2,8],[-2,-7],[2,-7]])plant(x,z);
// Meeting area, shelves, refreshments, entrance.
tile(-7,-7,7,4,'#7f8987');box(-7,.82,-7,3.1,.15,1.6,'#9e7755');box(-7,.38,-7,2.6,.7,.7,'#45545a');for(const x of [-8,-6]){chair(x,-5.9);chair(x,-8.1)}
box(10,.95,-6,2.5,1.8,.65,'#88694f');for(let y=.25;y<1.8;y+=.48){box(10,y,-5.63,2.4,.07,.18,'#cfb595');for(let i=0;i<8;i++)box(8.97+i*.27,y+.19,-5.58,.18,.3,.19,['#53717e','#d3bb8e','#647c70','#b28d72'][i%4])}
box(9,.95,-9,3,.16,.95,'#cfb595');box(9,.43,-9,2.8,.83,.85,'#57666a');box(8.3,1.28,-9,.55,.65,.5,'#263842');for(let i=0;i<4;i++)box(9.1+i*.3,1.08,-8.95,.15,.18,.15,'#ece7db');
box(-11,.95,8,1.2,1.9,.18,'#b5c9c9');box(-11,.45,6.6,.45,.9,.45,'#546872');
function basis(){const cp=Math.cos(pitch),sp=Math.sin(pitch),sy=Math.sin(yaw),cy=Math.cos(yaw);
const eye={x:tx+distance*cp*sy,y:distance*sp+1,z:tz+distance*cp*cy};let forward={x:-cp*sy,y:-sp,z:-cp*cy};let right={x:cy,y:0,z:-sy};let up={x:-sp*sy,y:cp,z:-sp*cy};camera={eye,forward,right,up,f:Math.min(W,H)*1.16};}
function project(x,y,z){const a=x-camera.eye.x,b=y-camera.eye.y,c=z-camera.eye.z;const dot=v=>a*v.x+b*v.y+c*v.z;let depth=dot(camera.forward);if(depth<.5)return null;return{x:W/2+camera.f*dot(camera.right)/depth,y:H*.53-camera.f*dot(camera.up)/depth,d:depth,s:camera.f/depth}}
function shade(c,k){let n=parseInt(c.slice(1),16);if(!Number.isFinite(n))return c;return 'rgb('+[n>>16,(n>>8)&255,n&255].map(x=>clamp(Math.round(x*k),0,255)).join(',')+')'}
function face(v,c){const p=v.map(a=>project(...a));if(p.some(a=>!a))return;objects.push({d:p.reduce((s,a)=>s+a.d,0)/p.length,draw(){ctx.beginPath();ctx.moveTo(p[0].x,p[0].y);for(let i=1;i<p.length;i++)ctx.lineTo(p[i].x,p[i].y);ctx.closePath();ctx.fillStyle=c;ctx.fill()}})}
function shape(b){let {x,y,z,w,h,d,c}=b;if(b.kind==='floor'){face([[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2]],c);return}if(b.kind==='analytics'){const p=project(x,y,z);if(!p)return;const sw=w*p.s,sh=h*p.s;objects.push({d:p.d-.12,draw(){const left=p.x-sw/2,top=p.y-sh/2;ctx.fillStyle='#142f40';ctx.fillRect(left,top,sw,sh);ctx.textAlign='left';ctx.fillStyle='#d6e5ed';ctx.font='600 '+Math.max(6,sw*.075)+'px system-ui';ctx.fillText('WALID AI · ANALYTICS',left+sw*.07,top+sh*.22);ctx.fillStyle='#a9cbd5';ctx.font=Math.max(5,sw*.06)+'px system-ui';ctx.fillText(analytics?'Visitors today · '+metric(analytics.visitors):'Awaiting verified data',left+sw*.07,top+sh*.46);ctx.fillText(analytics?analytics.days+' days · '+metric(analytics.views)+' views':'Click to open Analytics',left+sw*.07,top+sh*.66);ctx.fillStyle='#e7c891';ctx.fillText('Open dashboard ↗',left+sw*.07,top+sh*.88);analyticsHit={x:left,y:top,w:sw,h:sh}}});return}if(b.kind==='picture'){const p=project(x,y,z);if(p&&b.img.complete&&b.img.naturalWidth)objects.push({d:p.d-.07,draw(){ctx.drawImage(b.img,p.x-b.w*p.s/2,p.y-b.h*p.s/2,b.w*p.s,b.h*p.s)}});return}
if(b.kind==='cylinder'){w=b.r*2;d=w}const X=x-w/2,U=x+w/2,Y=y-h/2,V=y+h/2,Z=z-d/2,T=z+d/2;const v=[[X,Y,Z],[U,Y,Z],[U,Y,T],[X,Y,T],[X,V,Z],[U,V,Z],[U,V,T],[X,V,T]];for(const [idx,k] of [[[4,5,6,7],1.1],[[0,1,5,4],.69],[[1,2,6,5],.86],[[2,3,7,6],.96],[[3,0,4,7],.77]])face(idx.map(i=>v[i]),shade(c,k))}
function ellipse3(x,y,z,rx,ry,c,stroke){const p=project(x,y,z);if(!p)return;objects.push({d:p.d,draw(){ctx.beginPath();ctx.ellipse(p.x,p.y,Math.max(1,rx*p.s),Math.max(1,ry*p.s),0,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke()}}})}
function limb(a,b,width,c){const p=project(...a),q=project(...b);if(!p||!q)return;objects.push({d:(p.d+q.d)/2,draw(){ctx.lineCap='round';ctx.strokeStyle=c;ctx.lineWidth=Math.max(2,width*(p.s+q.s)/2);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke()}})}
function human(p,t){const x=p.px,z=p.pz,s=p.stand,h=1.12+.53*s,walking=p.moving&&!reduce,step=walking?Math.sin(t*8)*.23:0;let dx=Math.sin(p.angle),dz=Math.cos(p.angle);const side=[dz,-dx];const at=(a,b,y)=>[x+side[0]*a+dx*b,y,z+side[1]*a+dz*b];
const hips=.62+.32*s,shoulder=h-.33,head=h+.08;
const shadow=project(x,.04,z);if(shadow)objects.push({d:shadow.d+.15,draw(){ctx.fillStyle='#22303945';ctx.beginPath();ctx.ellipse(shadow.x,shadow.y,shadow.s*.36,shadow.s*.16,0,0,7);ctx.fill()}});
for(const j of [-1,1]){limb(at(j*.105,0,hips),at(j*.12,step*j-.15*(1-s),hips*.49),'0.17','#303d47');limb(at(j*.12,step*j-.15*(1-s),hips*.49),at(j*.12,step*j+.09*(1-s),.11),.13,'#303d47');limb(at(j*.12,step*j,.08),at(j*.12,step*j+.12,.08),.14,'#262b30')}
ellipse3(x,hips+.22,z,.24,.35,p.c);ellipse3(x,shoulder,z,.27,.16,p.c);ellipse3(x,head-.18,z,.09,.13,p.skin);ellipse3(x,head,z,.17,.215,p.skin);ellipse3(x,head+.12,z-.025,.173,.11,'#302c29');
const greeting=p.greetUntil>t;
for(const j of [-1,1]){const arm=at(j*.23,0,shoulder),elbow=at(j*.27,.05,shoulder-.25),hand=greeting&&j===1?at(.04,.12,shoulder-.09):at(j*.24,.22*(1-s)+.05,shoulder-.42+(s<.5&&!reduce?Math.sin(t*9+j)*.045:0));limb(arm,elbow,.12,p.c);limb(elbow,hand,.095,p.c);ellipse3(...hand,.06,.075,p.skin)}
if(greeting){const eye=at(0,.13,head+.035);ellipse3(eye[0]-.055,eye[1],eye[2],.018,.017,'#272e34');ellipse3(eye[0]+.055,eye[1],eye[2],.018,.017,'#272e34');}
if(p.id==='guard')ellipse3(x,head+.17,z,.22,.065,'#324b62');
if(p.id==='records'&&p.pz<-3.5){const book=at(.18,.23,shoulder-.19);ellipse3(...book,.12,.19,'#d0b78d')}
if(p.id==='support'){const tray=at(0,.32,shoulder-.27);ellipse3(...tray,.34,.06,'#8a7766');for(let j=-1;j<=1;j++)ellipse3(tray[0]+j*.16,tray[1]+.09,tray[2],.07,.10,'#eee3c8')}
const label=project(x,head+.4,z);if(label)points.push({p,pt:label,head:project(x,head,z)});
}
function update(dt,t){const manager=roles[0],active=roles.find(p=>!p.ambient&&p.id!=='manager'&&p.state==='running');
for(const p of roles){let gx=p.x,gz=p.z,stand=p.walker?1:0,angle=Math.PI;
if(p.id==='manager'&&p.greetUntil<=t&&!reduce){if(active){gx=active.x*.62;gz=active.z+.6;stand=1}else{const phase=t%48;if(phase>12&&phase<36){const dest=roles[1+Math.floor(t/48)%4];gx=dest.x*.57;gz=dest.z+.7;stand=1}}}
if(p.id==='guard'){const phase=(t%28)/28,seq=[[-10,7],[-10,-5],[-8,-5],[-10,7]];const v=phase*3,i=Math.floor(v);gx=lerp(seq[i][0],seq[i+1][0],v-i);gz=lerp(seq[i][1],seq[i+1][1],v-i)}
if(p.id==='support'){const phase=(t%55)/55,seq=[[9.7,-7.5],[2,-6],[2,5],[9.7,5],[9.7,-7.5]];const v=phase*4,i=Math.floor(v);gx=lerp(seq[i][0],seq[i+1][0],v-i);gz=lerp(seq[i][1],seq[i+1][1],v-i)}
if(p.ambient&&!p.walker&&t%50>39&&t%50<44){stand=1;gx=p.x+.35;gz=p.z+.3}
if(!reduce&&p.id==='records'&&t%65>35&&t%65<52){gx=9.4;gz=-4.8;stand=1}
if(!reduce&&!active&&['it-junior','cse-junior'].includes(p.id)&&t%88>54&&t%88<72){gx=p.id==='it-junior'?-6:-8;gz=-5.8;stand=1}
if(!reduce&&!active&&p.id==='cyber-junior'&&t%95>65&&t%95<80){gx=8.3;gz=-7.7;stand=1}
if(p.greetUntil>t){stand=1;gx=p.greetX;gz=p.greetZ;angle=yaw}else if(p.walker||p.id==='manager'){angle=Math.atan2(gx-p.px,gz-p.pz)}
if(reduce&&!p.greetUntil){gx=p.x;gz=p.z;stand=p.walker?1:0}
const d=Math.hypot(gx-p.px,gz-p.pz);p.moving=d>.08;p.px=lerp(p.px,gx,Math.min(1,dt*(d>3?.65:1.8)));p.pz=lerp(p.pz,gz,Math.min(1,dt*(d>3?.65:1.8)));p.stand=lerp(p.stand,stand,Math.min(1,dt*5));p.angle=angle}
const speed=dt*4;let dx=0,dz=0;if(keys.has('w')||keys.has('arrowup'))dz-=speed;if(keys.has('s')||keys.has('arrowdown'))dz+=speed;if(keys.has('a')||keys.has('arrowleft'))dx-=speed;if(keys.has('d')||keys.has('arrowright'))dx+=speed;if(dx||dz){tx=clamp(tx+dx*Math.cos(yaw)+dz*Math.sin(yaw),-9,9);tz=clamp(tz-dx*Math.sin(yaw)+dz*Math.cos(yaw),-8,8)}}
function metric(v){return Number.isFinite(v)?new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(v):'—'}
function draw(){basis();objects=[];points=[];analyticsHit=null;let gradient=ctx.createLinearGradient(0,0,0,H);gradient.addColorStop(0,'#425d6b');gradient.addColorStop(1,'#1a2d38');ctx.fillStyle=gradient;ctx.fillRect(0,0,W,H);for(const b of staticShapes)if(b.kind==='floor')shape(b);for(const o of objects)o.draw();objects=[];for(const b of staticShapes)if(b.kind!=='floor')shape(b);for(const p of roles)human(p,elapsed);objects.sort((a,b)=>b.d-a.d);for(const o of objects)o.draw();
points.sort((a,b)=>b.pt.d-a.pt.d);for(const {p,pt} of points){if(pt.x<0||pt.x>W||pt.y<0||pt.y>H)continue;if(p.ambient&&p!==selected)continue;const text=p.name+(p.state==='running'?' · Working':'');ctx.font='600 '+(W<600?10:12)+'px system-ui';const width=ctx.measureText(text).width+18;ctx.fillStyle=p===selected?'#85653eea':'#162733e8';ctx.beginPath();ctx.roundRect(pt.x-width/2,pt.y-14,width,22,6);ctx.fill();ctx.fillStyle=p.state==='running'?'#b1f0c1':'#f7f3e9';ctx.textAlign='center';ctx.fillText(text,pt.x,pt.y+1)}
}
function tick(ms){if(!visible){raf=0;return}if(ms-last<32){raf=requestAnimationFrame(tick);return}const dt=last?Math.min(.1,(ms-last)/1000):.033;last=ms;elapsed+=dt;update(dt,elapsed);draw();if(++frame%30===0)q('#hq-clock').textContent=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',hour:'2-digit',minute:'2-digit',hour12:true}).format(new Date())+' · Dhaka';raf=requestAnimationFrame(tick)}
function resize(){const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return;W=rect.width;H=rect.height;ratio=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.round(W*ratio);canvas.height=Math.round(H*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);draw()}
function stateLabel(p){return p.ambient?'Visual support character · no independent AI agent':p.state==='running'?'Working · verified active task':p.state==='completed'?'Last recorded task completed':p.state==='needs_attention'?'Last recorded task needs attention':p.state==='blocked'?'Last recorded task blocked':p.state==='queued'?'Task queued':known?'No active task reported':'Live state not yet verified'}
function choose(p){selected=p;p.greetX=p.px;p.greetZ=p.pz;p.greetUntil=elapsed+12;q('#hq-name').textContent=p.name;q('#hq-greeting').textContent='Assalamu Alaikum, Sir.';q('#hq-detail').textContent=stateLabel(p);panel.hidden=false;for(const b of roster.children)b.setAttribute('aria-pressed',String(b.dataset.role===p.id));q('#hq-chat').hidden=p.ambient;q('#hq-check').hidden=p.ambient;tx=clamp(p.px,-8,8);tz=clamp(p.pz,-7,7);distance=Math.min(distance,14);pitch=.4}
function reset(){yaw=.13;pitch=.63;distance=25;tx=0;tz=.8;panel.hidden=true;selected=null;for(const b of roster.children)b.setAttribute('aria-pressed','false')}
for(const p of roles){let b=document.createElement('button');b.type='button';b.dataset.role=p.id;b.textContent=p.name;b.setAttribute('aria-pressed','false');b.onclick=()=>choose(p);roster.append(b)}
canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,yaw,pitch,dist:0,id:e.pointerId};canvas.focus({preventScroll:true})});
canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.dist=Math.max(drag.dist,Math.hypot(dx,dy));if(drag.dist>4){yaw=drag.yaw-dx*.007;pitch=clamp(drag.pitch+dy*.005,.16,1.28)}});
canvas.addEventListener('pointerup',e=>{if(!drag||drag.id!==e.pointerId)return;if(drag.dist<7){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(analyticsHit&&x>=analyticsHit.x&&x<=analyticsHit.x+analyticsHit.w&&y>=analyticsHit.y&&y<=analyticsHit.y+analyticsHit.h){drag=null;window.WalidAdminOps?.officeAnalytics();return}let hits=points.map(a=>({p:a.p,d:Math.min(Math.hypot(a.pt.x-x,a.pt.y-y),a.head?Math.hypot(a.head.x-x,a.head.y-y):999)})).sort((a,b)=>a.d-b.d);if(hits[0]?.d<48)choose(hits[0].p)}drag=null});
canvas.addEventListener('pointercancel',()=>drag=null);canvas.addEventListener('wheel',e=>{e.preventDefault();distance=clamp(distance+e.deltaY*.025,6,34)},{passive:false});
canvas.addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'].includes(k)){e.preventDefault();keys.add(k)}});addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));canvas.addEventListener('blur',()=>keys.clear());
q('#hq-reset').onclick=reset;q('#hq-close').onclick=()=>{panel.hidden=true;selected=null;for(const b of roster.children)b.setAttribute('aria-pressed','false')};q('#hq-plus').onclick=()=>distance=clamp(distance-3,6,34);q('#hq-minus').onclick=()=>distance=clamp(distance+3,6,34);
for(const b of root.querySelectorAll('[data-hq-move]')){const k=b.dataset.hqMove;b.addEventListener('pointerdown',e=>{b.setPointerCapture(e.pointerId);keys.add(k)});for(const name of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(name,()=>keys.delete(k))}
q('#hq-analytics').onclick=()=>window.WalidAdminOps?.officeAnalytics();
q('#hq-chat').onclick=()=>{if(selected&&!selected.ambient)window.WalidAdminOps?.officeChat(selected.id)};
q('#hq-check').onclick=()=>{if(selected&&!selected.ambient)window.WalidAdminOps?.officeCheck(selected.id)};
q('#hq-full').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen?.();else q('.hq-wrap').requestFullscreen?.().catch(()=>{})};
if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(canvas);else addEventListener('resize',resize);
window.WalidOffice3D={setAnalytics(value){analytics=value},active(on){visible=Boolean(on)&&!document.hidden;if(visible){resize();if(!raf){last=0;raf=requestAnimationFrame(tick)}}else{keys.clear();if(raf)cancelAnimationFrame(raf);raf=0}},setTasks(rows,available){known=available;for(const p of roles){if(p.ambient)continue;let entries=[];for(const task of rows||[]){if(p.id==='manager'&&task.role==='manager')entries.push({status:task.status,checked_at:task.updated_at||task.created_at});for(const d of task.result?.delegations||[])if(d.role===p.id)entries.push(d)}entries.sort((a,b)=>String(b.checked_at||b.started_at||'').localeCompare(String(a.checked_at||a.started_at||'')));p.state=entries.find(e=>e.status==='running')?'running':entries[0]?.status||'unknown'}status.textContent=known?'Authenticated task feed':'Task feed unavailable';if(selected)q('#hq-detail').textContent=stateLabel(selected)},clear(){analytics=null;analyticsHit=null;known=false;selected=null;panel.hidden=true;this.setTasks([],false);reset();this.active(false)}};
document.addEventListener('visibilitychange',()=>window.WalidOffice3D.active(!root.hidden&&!q('#staff-workspace')?.classList.contains('hidden')&&!q('#workspace-shell')?.classList.contains('hidden')));
})();
