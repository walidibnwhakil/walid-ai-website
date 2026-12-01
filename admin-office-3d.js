/* Real WebGL office scene. Ambient routines are visual simulation; task states come from the authenticated admin API. */
import * as THREE from 'three';
import { greetingAudio } from './assets/office/greeting-audio.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const root = $('#office-workspace');
  if (!root) return;
  const canvas = $('#hq-canvas');
  const compatibility = Number(THREE.REVISION)<=160;
  const status = $('#hq-state');

  const roster = $('#hq-roster');
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const rand = (seed, min, max) => min + (Math.sin(seed * 127.1 + 311.7) * 43758.5453 % 1 + 1) % 1 * (max - min);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobile = matchMedia('(max-width: 700px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const lowHardware = isMobile || !navigator.deviceMemory || navigator.deviceMemory <= 4 || (navigator.hardwareConcurrency || 2) <= 4;
  let qualityMode = 'auto', quality = 'low', slowFrames = 0, lastQualityChange = 0;
  const profiles = { low: { ratio: 1.4, fps: 24, lights: 0, shadows: false }, medium: { ratio: 1.65, fps: 30, lights: 2, shadows: false }, high: { ratio: 2, fps: 30, lights: 4, shadows: true } };
  // Keep at least one actual framebuffer pixel per CSS pixel; reduce scene complexity, not text legibility.
  function renderRatio(){const rect=canvas.getBoundingClientRect();const target=Math.min(Math.max(1,devicePixelRatio||1),portraitScale?2:profiles[quality].ratio);const budget=Math.sqrt(1400000/Math.max(1,rect.width*rect.height));return Math.max(1,Math.min(target,budget));}
  const materialVariants=new WeakMap();

  function simpleMaterial(original) {
    if(!original?.isMeshStandardMaterial)return original;
    if(materialVariants.has(original))return materialVariants.get(original);
    const m=new THREE.MeshLambertMaterial({
      color:original.color, map:original.map, alphaMap:original.alphaMap,
      emissive:original.emissive, emissiveMap:original.emissiveMap,
      emissiveIntensity:original.emissiveIntensity, transparent:original.transparent,
      opacity:original.opacity, alphaTest:original.alphaTest, side:original.side,
      depthWrite:original.depthWrite, vertexColors:original.vertexColors
    });
    materialVariants.set(original,m);return m;
  }
  function setMeshQuality(node){
    if(!node.isMesh||!node.material)return;
    if(!node.userData.officeOriginalMaterial)node.userData.officeOriginalMaterial=node.material;
    const original=node.userData.officeOriginalMaterial;
    node.material=quality==='low'?(Array.isArray(original)?original.map(simpleMaterial):simpleMaterial(original)):original;
    if(legacyContext&&node.isSkinnedMesh&&node.skeleton){
      const size=Math.max(4,Math.ceil(Math.sqrt(node.skeleton.bones.length*4)/4)*4);
      for(const m of [node.material].flat()){
        if(m.userData.officeLegacyBoneSize===size)continue;
        m.userData.officeLegacyBoneSize=size;
        m.onBeforeCompile=shader=>{
          shader.uniforms.officeBoneTextureSize={value:size};
          shader.vertexShader=shader.vertexShader.replace('#include <skinning_pars_vertex>',`
#ifdef USE_SKINNING
uniform mat4 bindMatrix;
uniform mat4 bindMatrixInverse;
uniform highp sampler2D boneTexture;
uniform float officeBoneTextureSize;
mat4 getBoneMatrix(const in float i){
  float j=i*4.0;
  float x=mod(j,officeBoneTextureSize);
  float y=floor(j/officeBoneTextureSize);
  vec2 uv=(vec2(x,y)+vec2(0.5))/officeBoneTextureSize;
  float dx=1.0/officeBoneTextureSize;
  return mat4(texture2D(boneTexture,uv),texture2D(boneTexture,uv+vec2(dx,0.0)),texture2D(boneTexture,uv+vec2(2.0*dx,0.0)),texture2D(boneTexture,uv+vec2(3.0*dx,0.0)));
}
#endif`);
        };
        m.customProgramCacheKey=()=> 'office-webgl1-skin-'+size;
        m.needsUpdate=true;
      }
    }
  }
  const roomLights = [];

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#adb5ae');
  scene.fog = null;
  const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 250);
  camera.position.set(0, 26, 37);
  // Try low-power, then default GPU selection. The compatibility bundle uses
  // the same real rigged scene with Three.js r160's WebGL 1 support.
  const contextOptions={alpha:false,antialias:false,depth:true,stencil:false,failIfMajorPerformanceCaveat:false};
  let gl=null;
  for(const kind of compatibility?['webgl2','webgl','experimental-webgl']:['webgl2']){
    for(const powerPreference of ['low-power','default','high-performance']){
      try{gl=canvas.getContext(kind,{...contextOptions,powerPreference});}catch{}
      if(gl)break;
    }
    if(gl)break;
  }
  if(!gl)throw new Error(compatibility?'WebGL 1 and 2 unavailable':'WebGL 2 unavailable');
  const renderer = new THREE.WebGLRenderer({canvas,context:gl,antialias:false,alpha:false,failIfMajorPerformanceCaveat:false});
  root.dataset.hqRenderer=compatibility?'compatibility':'modern';
  root.dataset.hqWebGL=renderer.capabilities.isWebGL2===false?'1':'2';
  const legacyContext=compatibility&&renderer.capabilities.isWebGL2===false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(1);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.8, 1.5);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.minDistance = 7;
  controls.maxDistance = 115;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minPolarAngle = 0.12;
  controls.rotateSpeed = isMobile ? 0.6 : 0.85;
  controls.zoomSpeed = 0.8;
  controls.panSpeed = 0.75;
  controls.screenSpacePanning = false;
  controls.target0.copy(controls.target);
  controls.position0.copy(camera.position);

  let environmentTexture=null;
  function ensureEnvironment(){
    if(environmentTexture)return;
    const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();
    environmentTexture=pmrem.fromScene(room,0.04).texture;
    room.dispose();pmrem.dispose();
  }
  const hemisphere=new THREE.HemisphereLight('#e9f4f4','#59615e',2.15);scene.add(hemisphere);
  const sun = new THREE.DirectionalLight('#fff0d6', 3.0);
  sun.position.set(-14, 25, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -23; sun.shadow.camera.right = 23;
  sun.shadow.camera.top = 24; sun.shadow.camera.bottom = -24;
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.00012;
  scene.add(sun);
  const interior = new THREE.PointLight('#ffe5be', 210, 32, 1.7);
  interior.position.set(0, 9, 0);
  scene.add(interior);

  function texturePattern(kind, base, accent) {
    const source = document.createElement('canvas'); source.width = 512; source.height = 512;
    const context = source.getContext('2d'); context.fillStyle = base; context.fillRect(0, 0, 512, 512);
    if (kind === 'wood') {
      for (let y = 0; y < 512; y += 17) {
        context.strokeStyle = y % 4 ? accent : '#d7bd91'; context.globalAlpha = y % 3 ? 0.2 : 0.38;
        context.lineWidth = y % 4 ? 1 : 2; context.beginPath(); context.moveTo(0, y);
        for (let x = 0; x <= 512; x += 32) context.lineTo(x, y + Math.sin((x + y) * 0.036) * 3.5);
        context.stroke();
      }
      context.globalAlpha = 1;
    } else if (kind === 'tile') {
      for (let y = 0; y < 512; y += 96) for (let x = 0; x < 512; x += 96) {
        context.fillStyle = (x / 96 + y / 96) % 2 ? '#c9c3b8' : '#ded8cc'; context.fillRect(x + 2, y + 2, 92, 92);
      }
      context.strokeStyle = '#9f9a8f'; context.globalAlpha = 0.45; context.lineWidth = 2;
      for (let i = 0; i <= 512; i += 96) { context.beginPath(); context.moveTo(i, 0); context.lineTo(i, 512); context.stroke(); context.beginPath(); context.moveTo(0, i); context.lineTo(512, i); context.stroke(); }
      context.globalAlpha = 1;
    } else {
      context.globalAlpha = 0.2; context.fillStyle = accent;
      for (let i = 0; i < 1600; i++) context.fillRect((i * 73) % 512, (i * 131) % 512, 1 + i % 3, 1 + i % 2);
      context.globalAlpha = 1;
    }
    const texture = new THREE.CanvasTexture(source); texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  const mat = (color, roughness = 0.78, metalness = 0, map = null) => new THREE.MeshStandardMaterial({ color, roughness, metalness, map });
  const woodTexture = texturePattern('wood', '#b79c7c', '#796044');
  woodTexture.repeat.set(2,2);
  const carpetTexture = texturePattern('fabric', '#657b76', '#213a36');
  const tileTexture = texturePattern('tile', '#d9d2c5', '#90877a');
  tileTexture.repeat.set(5,4);
  const materials = {
    plaster: mat('#e8e9e4', 0.94), floor: mat('#ffffff', 0.88, 0, tileTexture),
    trim: mat('#725943'), wood: mat('#b29476', 0.57, 0, woodTexture),
    oak: mat('#d2b797', 0.53, 0, woodTexture), charcoal: mat('#303d44', 0.55, 0.2),
    rugBlue: mat('#708a91', 0.98, 0, carpetTexture), rugGreen: mat('#6f8274', 0.98, 0, carpetTexture), rugRose: mat('#947e78', 0.98, 0, carpetTexture),
    glass: new THREE.MeshPhysicalMaterial({ color: '#c5dde0', roughness: 0.16, metalness: 0.03, transparent: true, opacity: 0.32, transmission: 0 }),
    carpet: mat('#617b78'),
    leaf: mat('#617b54'), soil: mat('#4e4133'), ceramic: mat('#eee9dc', 0.3),
    white: mat('#f2f3ee', 0.28), black: mat('#171d22', 0.32), steel: mat('#69747a', 0.32, 0.72),
    monitor: new THREE.MeshStandardMaterial({ color: '#102632', emissive: '#3a8699', emissiveIntensity: 0.28, roughness: 0.24 }),
    screen: new THREE.MeshBasicMaterial({ color: '#152c37' }),
  };
  const roomBounds = { minX: -18, maxX: 18, minZ: -14, maxZ: 20 };
  const colliders = [];
  const clickable = [];
  const departmentMeshes = [];
  const actors = [];
  const visibleGroups = [];
  const actorById = new Map();
  const raycaster = new THREE.Raycaster();
  const viewMatrix=new THREE.Matrix4(),viewFrustum=new THREE.Frustum(),viewSphere=new THREE.Sphere(new THREE.Vector3(),2.5);
  const viewDirection=new THREE.Vector3(),viewOffset=new THREE.Vector3();
  let hiddenMicroMeshes=0,visibleActors=0,renderCpuMs=0,simulationCpuMs=0;
  const pointer = new THREE.Vector2();
  let selected = null;
  let analyticsData = null;
  let analyticsTexture = null;
  let analyticsCanvas = null;
  let analyticsContext = null;
  let knownTasks = false;
  let sceneActive = false, requestedActive=false;
  let loaded = false;
  let loadError = '';
  let staffLoadPromise = null;
  let lastFrame = 0;
  let elapsed = 0;
  let routineIndex = 0, visitArrivals=0, escortTrips=0, groupMeetings=0, lunchBreaks=0, nextGroupMeeting=52, nextLunchBreak=105;
  let focusTween = null, portraitActor=null, portraitScale=false;
  let frameScheduled = false, frameCount = 0, lastSample = 0, sampleFrames = 0, clockSecond = -1;
  let resizeObserver;
  const assets = {};
  const bakedGeometryCache = new WeakMap();
  const coveredGeometryCache=new WeakMap();
  const contactShadowTexture=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,4,32,32,31);g.addColorStop(0,'rgba(25,30,35,0.32)');g.addColorStop(0.45,'rgba(25,30,35,0.16)');g.addColorStop(1,'rgba(25,30,35,0)');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);})();
  const contactShadowMaterial=new THREE.MeshBasicMaterial({map:contactShadowTexture,transparent:true,depthWrite:false,toneMapped:false});
  const contactShadowGeometry=new THREE.PlaneGeometry(1.3,0.95);
  let avatarStats = { meshes: 0, triangles: 0, baked: 0 };

  const departments = [
    { id: 'reception', name: 'Reception & Client Waiting', center: [-4, 10], size: [13, 7], rug: 'rugRose', kind: 'public' },
    { id: 'manager-cabin', name: 'Manager Cabin', center: [-13, -9], size: [9, 7], rug: 'rugBlue', kind: 'private' },
    { id: 'secretaries', name: 'Secretary Section', center: [-4, -9], size: [8, 7], rug: 'rugGreen', kind: 'work' },
    { id: 'it', name: 'IT Department', center: [-13, -1], size: [9, 8], rug: 'rugBlue', kind: 'work' },
    { id: 'cyber', name: 'Cyber Security', center: [-4, -1], size: [8, 8], rug: 'rugGreen', kind: 'work' },
    { id: 'development', name: 'CSE & Development', center: [4, -1], size: [8, 8], rug: 'rugBlue', kind: 'work' },
    { id: 'admin-help', name: 'Admin & Help', center: [13, -1], size: [9, 8], rug: 'rugRose', kind: 'work' },
    { id: 'meeting', name: 'Meeting Room', center: [-13, 7], size: [9, 8], rug: 'rugRose', kind: 'meeting' },
    { id: 'records', name: 'File & Records Room', center: [3, 7], size: [8, 8], rug: 'rugBlue', kind: 'records' },
    { id: 'cafeteria', name: 'Cafeteria & Lunch', center: [13, 7], size: [9, 8], rug: 'rugGreen', kind: 'cafe' },
    { id: 'security-gate', name: 'Security Gate & Grounds', center: [0, 17], size: [34, 6], rug: 'carpet', kind: 'outside' },
  ];
  const staff = [
    { id: 'manager', name: 'Manager', role: 'Coordination hub', gender: 'male', department: 'manager-cabin', pos: [-13, -10.2], outfit: 'executive', hair: 'hair_short02', tone: 2, backendRole: 'manager' },
    { id: 'receptionist', name: 'Receptionist', role: 'Client welcome', gender: 'female', department: 'reception', pos: [-6, 9.2], outfit: 'female-formal', hair: 'hair_bob01', tone: 4, ambient: true },
    { id: 'secretary-1', name: 'Secretary · Ayesha', role: 'Manager reporting', gender: 'female', department: 'secretaries', pos: [-4.4, -9.5], outfit: 'female-formal', hair: 'hair_ponytail01', tone: 1, ambient: true, walker: true },
    { id: 'secretary-2', name: 'Secretary · Nabila', role: 'Department liaison', gender: 'female', department: 'secretaries', pos: [-2.2, -9.5], outfit: 'female-formal', hair: 'hair_long01', tone: 3, ambient: true, walker: true },
    { id: 'monitor', name: 'IT Technician', role: 'Systems watch', gender: 'male', department: 'it', pos: [-14.4, -1.8], outfit: 'formal', hair: 'hair_short02', tone: 5, backendRole: 'monitor' },
    { id: 'it-assistant', name: 'IT Assistant', role: 'Device support', gender: 'female', department: 'it', pos: [-11.2, -1.8], outfit: 'casual-female', hair: 'hair_bob01', tone: 2, ambient: true },
    { id: 'security', name: 'Cyber Security Engineer', role: 'Security watch', gender: 'female', department: 'cyber', pos: [-5.4, -1.8], outfit: 'casual-female', hair: 'hair_ponytail01', tone: 6, backendRole: 'security' },
    { id: 'cyber-analyst', name: 'Security Analyst', role: 'Threat review', gender: 'male', department: 'cyber', pos: [-2.5, -1.8], outfit: 'formal', hair: 'hair_short02', tone: 2, ambient: true },
    { id: 'code', name: 'CSE Engineer', role: 'Development desk', gender: 'male', department: 'development', pos: [2.5, -1.8], outfit: 'formal', hair: 'hair_short02', tone: 4, backendRole: 'code' },
    { id: 'developer-2', name: 'Software Engineer', role: 'Application development', gender: 'female', department: 'development', pos: [5.4, -1.8], outfit: 'casual-female', hair: 'hair_bob01', tone: 7, ambient: true },
    { id: 'qa', name: 'Quality Engineer', role: 'Testing and review', gender: 'female', department: 'development', pos: [3.9, 0.2], outfit: 'female-formal', hair: 'hair_long01', tone: 1, ambient: true },
    { id: 'mail', name: 'Admin & Help Officer', role: 'Help desk', gender: 'female', department: 'admin-help', pos: [12, -1.8], outfit: 'female-formal', hair: 'hair_ponytail01', tone: 5, backendRole: 'mail' },
    { id: 'records', name: 'Records Assistant', role: 'File management', gender: 'male', department: 'records', pos: [2, 7], outfit: 'formal', hair: 'hair_short02', tone: 6, ambient: true },
    { id: 'meeting-host', name: 'Meeting Coordinator', role: 'Meeting room', gender: 'female', department: 'meeting', pos: [-13, 9.7], outfit: 'female-formal', hair: 'hair_bob01', tone: 3, ambient: true },
    { id: 'cafe-assistant', name: 'Office Assistant', role: 'Refreshments and lunch', gender: 'female', department: 'cafeteria', pos: [14, 7.3], outfit: 'female-formal', hair: 'hair_bob01', tone: 7, ambient: true, walker: true },
    { id: 'guard-1', name: 'Security Guard', role: 'Gate and patrol', gender: 'male', department: 'security-gate', pos: [-1.6, 16.4], outfit: 'uniform', hair: 'hair_short02', tone: 2, ambient: true, walker: true },
    { id: 'guard-2', name: 'Security Guard', role: 'Visitor screening', gender: 'male', department: 'security-gate', pos: [1.6, 16.4], outfit: 'uniform', hair: 'hair_short02', tone: 6, ambient: true, walker: true },
    { id: 'client-1', name: 'Client', role: 'Visitor', gender: 'male', department: 'reception', pos: [-4.4, 18.2], outfit: 'formal', hair: 'hair_short02', tone: 1, ambient: true, client: true },
    { id: 'client-2', name: 'Client', role: 'Visitor', gender: 'female', department: 'reception', pos: [4.4, 18.2], outfit: 'female-formal', hair: 'hair_long01', tone: 5, ambient: true, client: true },
    { id: 'developer-3', name: 'Development Officer', role: 'Web engineering', gender: 'male', department: 'development', pos: [6, 0.2], outfit: 'formal', hair: 'hair_afro01', tone: 3, ambient: true },
    { id: 'help-assistant', name: 'Help Assistant', role: 'Client support', gender: 'male', department: 'admin-help', pos: [14, 0.2], outfit: 'assistant', hair: 'hair_short02', tone: 4, ambient: true },
  ];
  const backendRoles = ['manager', 'monitor', 'security', 'code', 'mail'];

  function box(parent, name, position, size, material, options = {}) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.castShadow = options.cast ?? true;
    mesh.receiveShadow = options.receive ?? true;
    if (options.rotation) mesh.rotation.set(...options.rotation);
    parent.add(mesh);
    if (options.collider) colliders.push({ x: position[0], z: position[2], w: size[0], d: size[2] });
    if (options.clickable) clickable.push(mesh);
    return mesh;
  }
  function cylinder(parent, name, position, radiusTop, radiusBottom, height, material, segments = 18, options = {}) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
    mesh.name = name; mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    if (options.collider) colliders.push({ x: position[0], z: position[2], w: radiusBottom * 2, d: radiusBottom * 2 });
    return mesh;
  }
  function textTexture(text, width = 1024, height = 256, opts = {}) {
    const c = document.createElement('canvas'); c.width = width; c.height = height;
    const g = c.getContext('2d');
    g.fillStyle = opts.bg || '#e9e3d7'; g.fillRect(0, 0, width, height);
    g.fillStyle = opts.accent || '#174b55'; g.fillRect(0, 0, width, 15);
    g.fillStyle = opts.color || '#182e36';
    g.font = `700 ${opts.size || Math.floor(height * 0.44)}px system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, width / 2, height * 0.57, width * 0.9);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return t;
  }
  function makeLabel(parent, name, pos, size, options = {}) {
    const texture = textTexture(name, 1024, 256, options);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, transparent: false }));
    mesh.position.set(...pos); mesh.name = `department:${name}`;
    if (options.horizontal) mesh.rotation.x = -Math.PI / 2;
    parent.add(mesh); departmentMeshes.push(mesh); clickable.push(mesh);
    return mesh;
  }
  function buildEnvironment() {
    const siteGround=new THREE.Mesh(new THREE.PlaneGeometry(240,240),new THREE.MeshLambertMaterial({color:'#a5aaa0'}));siteGround.rotation.x=-Math.PI/2;siteGround.position.y=-0.10;scene.add(siteGround);
    // Surround the building with a continuous paved compound, not a floating island.
    for(const x of [-19.3,19.3])box(scene,'compound-sidewalk',[x,-0.052,2],[2.4,0.03,38],materials.floor,{cast:false});
    box(scene,'rear-sidewalk',[0,-0.052,-15.2],[40,0.03,2.4],materials.floor,{cast:false});
    box(scene,'front-road',[0,-0.06,23],[80,0.03,5],materials.charcoal,{cast:false});
    for(const x of [-19.8,19.8])box(scene,'compound-border',[x,0.37,3],[0.18,0.74,36],materials.plaster,{cast:false});
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 28), materials.floor);
    floor.name = 'office-floor'; floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.04, -0.5); floor.receiveShadow = true; scene.add(floor);
    box(scene, 'rear-wall', [0, 1.85, -14], [36, 3.7, 0.24], materials.plaster, { collider: true });
    box(scene, 'west-wall', [-18, 1.85, -0.5], [0.24, 3.7, 27], materials.plaster, { collider: true });
    box(scene, 'east-wall', [18, 1.85, -0.5], [0.24, 3.7, 27], materials.plaster, { collider: true });
    box(scene, 'front-west-wall', [-13, 1.85, 13], [10, 3.7, 0.24], materials.plaster, { collider: true });
    box(scene, 'front-east-wall', [13, 1.85, 13], [10, 3.7, 0.24], materials.plaster, { collider: true });
    for (let x = -16; x <= 16; x += 4) box(scene, 'wall-trim', [x, 3.55, -13.84], [3.5, 0.15, 0.06], materials.wood);
    // Transparent partition runs give each department a legible boundary while leaving doorways clear.
    for (const [x, z, w, d] of [
      [-8, 5.3, 0.12, 4.2], [0, 5.3, 0.12, 4.2], [8.5, 5.3, 0.12, 4.2],
      [-8, -5.25, 0.12, 4.5], [0, -5.25, 0.12, 4.5], [8.5, -5.25, 0.12, 4.5],
      [-12, -4.5, 6.0, 0.12], [-4, -4.5, 6.0, 0.12], [4, -4.5, 6.0, 0.12], [12, -4.5, 6.0, 0.12],
    ]) {
      box(scene,'glass-partition',[x,1.22,z],[w,2.44,d],materials.glass,{collider:true,cast:false});
      const alongX=w>d,len=Math.max(w,d),at=t=>[x+(alongX?t:0),z+(alongX?0:t)];
      for(const t of [-len/2,0,len/2]){
        const [px,pz]=at(t);
        box(scene,'partition-mullion',[px,1.22,pz],[0.055,2.44,0.055],materials.steel,{cast:false});
      }
      for(const y of [0.07,2.42]){
        box(scene,'partition-rail',[x,y,z],[alongX?w:0.08,0.07,alongX?0.08:d],materials.steel,{cast:false});
      }
    }
    const outside = new THREE.Mesh(new THREE.PlaneGeometry(36, 8), mat('#8d9b8c', 0.98));
    outside.rotation.x = -Math.PI / 2; outside.position.set(0, -0.07, 17); outside.receiveShadow = true; scene.add(outside);
    // Paved exterior entrance, with the gate's central passage kept open.
    box(scene,'entrance-paving',[0,-0.055,17],[7.3,0.025,6.4],materials.floor,{cast:false});
    for(const x of [-17.6,17.6])box(scene,'exterior-curb',[x,0.04,17],[0.13,0.12,7.3],materials.steel,{cast:false});
    // Visitor gate and a paved approach.
    box(scene, 'gate-post-west', [-3, 1.25, 14], [0.24, 2.5, 0.24], materials.charcoal, { collider: true });
    box(scene, 'gate-post-east', [3, 1.25, 14], [0.24, 2.5, 0.24], materials.charcoal, { collider: true });
    box(scene, 'gate-header', [0, 2.45, 14], [6, 0.18, 0.26], materials.wood);
    for (let x = -2.45; x <= 2.5; x += 0.48) if(Math.abs(x)>1.25)box(scene, 'gate-slat', [x, 1.18, 14], [0.075, 2.14, 0.07], materials.steel,{collider:true});
    for (let x = -16; x <= 16; x += 2) {
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.2, 10), materials.charcoal);
      lamp.position.set(x, 1.1, -13.2); scene.add(lamp);
    }
    const branding = new THREE.TextureLoader();
    branding.load('/walid-ai-approved-logo.png', texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(5.3, 1.7), new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }));
      logo.position.set(0, 2.85, -13.72); scene.add(logo);
    });
    branding.load('/walid-ai-approved-flower.png', texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      const flower = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false }));
      flower.position.set(-6.4, 1.75, 5.69); scene.add(flower);
    });
    for (const dept of departments) {
      const [x, z] = dept.center, [w, d] = dept.size;
      if (dept.kind !== 'outside') {
        const rug = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.25, d - 0.25), materials[dept.rug]);
        rug.rotation.x = -Math.PI / 2; rug.position.set(x, -0.015, z); rug.receiveShadow = true; scene.add(rug);
        // Keep the textured carpet visible rather than covering it with a wood slab.
        for(const side of [-1,1]){
          box(scene,'carpet-edge',[x,0.001,z+side*(d/2-0.13)],[w-0.25,0.01,0.055],materials.trim,{cast:false});
          box(scene,'carpet-edge',[x+side*(w/2-0.13),0.001,z],[0.055,0.01,d-0.25],materials.trim,{cast:false});
        }
        const badge = makeLabel(scene, dept.name, [x, 3.0, z - d / 2 + 0.25], [Math.min(w - 0.5, 7.5), 0.9], { bg: '#f4eee2', accent: '#8a6949', color: '#1a333c' });
        badge.rotation.x = -0.06;
      } else {
        makeLabel(scene,dept.name,[0,2.95,14],[5.8,0.8],{bg:'#f4eee2',accent:'#8a6949',color:'#1a333c'});
      }
    }
    // Full-height glazing and vertical mullions at the public waiting side.
    for (let x = -8; x <= 8; x += 3) {
      box(scene, 'window', [x, 2.2, -13.82], [2.7, 2.45, 0.035], materials.glass, { cast: false });
      box(scene, 'window-mullion', [x, 2.2, -13.75], [0.045, 2.55, 0.06], materials.white);
    }
  }
  const monitorMaterials=new Map();
  function workstationScreen(role){
    if(monitorMaterials.has(role))return monitorMaterials.get(role);
    const c=document.createElement('canvas');c.width=1024;c.height=640;const ctx=c.getContext('2d');
    const configs={manager:['MANAGER / OFFICE','TASK OVERVIEW','Team coordination','Pending review','Daily report'],monitor:['IT / SYSTEMS','SYSTEM HEALTH','Service status','Network monitor','Maintenance'],security:['CYBER SECURITY','SECURITY CONSOLE','Access review','Alert queue','Security checks'],code:['DEVELOPMENT','CODE WORKSPACE','Project files','Build & test','Change review'],mail:['ADMIN & HELP','SUPPORT DESK','Incoming requests','Case review','Response drafts']};
    const [title,heading,...items]=configs[role]||['WALID AI / WORKSPACE','DAILY WORK','Documents','Work queue','Office notes'];
    ctx.fillStyle='#122431';ctx.fillRect(0,0,1024,640);ctx.fillStyle='#23556e';ctx.fillRect(0,0,1024,75);ctx.fillStyle='#fff';ctx.font='bold 33px Arial';ctx.fillText(title,28,48);
    ctx.fillStyle='#1a3444';ctx.fillRect(0,75,260,565);ctx.fillStyle='#d4e4ed';ctx.font='26px Arial';['Overview','Workspace','Documents','Activity'].forEach((v,i)=>ctx.fillText(v,26,130+i*65));
    ctx.fillStyle='#e9f0f2';ctx.font='bold 40px Arial';ctx.fillText(heading,295,145);
    ctx.font='32px Arial';items.forEach((v,i)=>{ctx.fillStyle='#294b5c';ctx.fillRect(290,185+i*112,700,88);ctx.fillStyle='#edf5f6';ctx.fillText(v,320,240+i*112);ctx.fillStyle='#77c4b6';ctx.fillRect(890,214+i*112,70,9)});
    ctx.fillStyle='#aac4d1';ctx.font='22px Arial';ctx.fillText('Illustrative workstation · no live data',295,600);
    const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    const material=new THREE.MeshBasicMaterial({map:texture,toneMapped:false});monitorMaterials.set(role,material);return material;
  }
  function addDesk(x, z, style = 'work', role='staff') {
    const top = style === 'executive' ? materials.oak : materials.wood;
    box(scene, 'desk-top', [x, 0.79, z], [2.15, 0.14, 1.05], top, { collider: true });
    for (const dx of [-0.91, 0.91]) box(scene, 'desk-leg', [x + dx, 0.38, z], [0.12, 0.72, 0.86], materials.charcoal, { collider: true });
    box(scene, 'monitor-case', [x, 1.36, z - 0.35], [0.94, 0.65, 0.09], materials.black);
    const display=new THREE.Mesh(new THREE.PlaneGeometry(0.87,0.54),workstationScreen(role));display.name='workstation-display';display.position.set(x,1.38,z-0.293);scene.add(display);
    box(scene,'document-tray',[x-0.73,0.9,z+0.14],[0.35,0.05,0.27],materials.charcoal,{cast:false});
    box(scene,'paper-stack',[x-0.73,0.94,z+0.14],[0.28,0.025,0.21],materials.white,{cast:false});
    box(scene,'desk-drawer',[x+0.76,0.45,z],[0.36,0.6,0.75],materials.wood,{cast:false});
    for(let i=0;i<2;i++)box(scene,'drawer-handle',[x+0.76,0.38+i*0.24,z+0.39],[0.13,0.02,0.035],materials.steel,{cast:false});
    box(scene, 'monitor-stand', [x, 1.0, z - 0.34], [0.12, 0.22, 0.11], materials.charcoal);
    box(scene,'keyboard',[x,0.879,z+0.36],[0.62,0.027,0.23],materials.black,{cast:false});
    for(let r=0;r<4;r++)for(let k=0;k<11;k++)box(scene,'keyboard-key',[x-0.26+k*0.052,0.898,z+0.278+r*0.052],[0.044,0.009,0.041],materials.white,{cast:false});
    const mouse=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),materials.charcoal);mouse.scale.set(0.052,0.032,0.084);mouse.position.set(x+0.43,0.887,z+0.36);scene.add(mouse);
    cylinder(scene, 'coffee-cup', [x + 0.76, 0.96, z + 0.2], 0.12, 0.13, 0.15, materials.ceramic, 16);
    box(scene, 'desk-chair-seat', [x, 0.48, z + 0.96], [0.68, 0.15, 0.68], materials.charcoal,{collider:true});
    box(scene, 'desk-chair-back', [x, 0.9, z + 1.25], [0.68, 0.76, 0.13], materials.charcoal,{collider:true});
    cylinder(scene, 'chair-pedestal', [x, 0.22, z + 0.96], 0.08, 0.08, 0.4, materials.steel, 12);
    for(const side of [-1,1]){
      box(scene,'chair-arm',[x+side*0.36,0.71,z+0.91],[0.09,0.065,0.44],materials.charcoal,{cast:false});
      box(scene,'chair-arm-support',[x+side*0.36,0.58,z+1.01],[0.045,0.22,0.055],materials.steel,{cast:false});
    }
    for(let i=0;i<5;i++){
      const angle=i*Math.PI*0.4,dx=Math.cos(angle),dz=Math.sin(angle);
      const spoke=box(scene,'chair-base-spoke',[x+dx*0.23,0.1,z+0.96+dz*0.23],[0.48,0.055,0.065],materials.steel,{cast:false});spoke.rotation.y=-angle;
      cylinder(scene,'chair-caster',[x+dx*0.43,0.065,z+0.96+dz*0.43],0.065,0.065,0.10,materials.charcoal,8,{cast:false});
    }
  }
  function addMeetingRoom() {
    box(scene, 'meeting-table', [-13, 0.8, 7.1], [5.8, 0.16, 2.8], materials.oak, { collider: true });
    for (const [x, z] of [[-16, 5.1], [-13, 5.1], [-10, 5.1], [-16, 9.2], [-13, 9.2], [-10, 9.2]]) {
      box(scene, 'meeting-chair-seat', [x, 0.48, z], [0.75, 0.13, 0.7], materials.charcoal);
      box(scene, 'meeting-chair-back', [x, 0.88, z + 0.3], [0.72, 0.75, 0.12], materials.charcoal);
    }
    for(const side of [-1,1])box(scene,'meeting-table-support',[-13+side*1.8,0.38,7.1],[0.18,0.72,1.95],materials.charcoal,{cast:false});
    for(const x of [-15,-13,-11]){box(scene,'meeting-notepad',[x,0.9,7.1],[0.35,0.035,0.25],materials.white,{cast:false});cylinder(scene,'meeting-water-glass',[x+0.35,0.98,7.1],0.07,0.065,0.17,materials.glass,10,{cast:false});}
    const board = box(scene, 'meeting-whiteboard', [-13, 1.65, 2.9], [4.8, 1.6, 0.12], materials.white, { clickable: false });
    board.material = new THREE.MeshStandardMaterial({ color: '#f5f3e9', roughness: 0.4, emissive: '#536b6e', emissiveIntensity: 0.12 });
  }
  function addRecordsAndCafe() {
    for (const x of [0.2, 3.1, 5.9]) {
      box(scene, 'record-shelf', [x, 1.25, 4.1], [0.45, 2.5, 5.7], materials.wood, { collider: true });
      for (let y = 0.45; y < 2.5; y += 0.52) box(scene, 'record-shelf-lip', [x + 0.27, y, 4.1], [0.13, 0.08, 5.65], materials.oak);
      for (let i = 0; i < 7; i++) box(scene, 'archive-box', [x + 0.33, 0.52 + (i % 3) * 0.54, 1.85 + Math.floor(i / 3) * 0.82], [0.16, 0.38, 0.62], [materials.rugBlue, materials.rugGreen, materials.rugRose][i % 3]);
    }
    for (const [x, z] of [[10.2, 5], [14.6, 5], [10.2, 9.2], [14.6, 9.2]]) {
      cylinder(scene, 'cafe-table-foot', [x, 0.4, z], 0.1, 0.14, 0.75, materials.steel, 16);
      cylinder(scene, 'cafe-table', [x, 0.81, z], 1.05, 1.05, 0.12, materials.oak, 28, { collider: true });
      cylinder(scene,'cafe-table-base',[x,0.06,z],0.44,0.49,0.08,materials.steel,18,{cast:false});
      for (const dx of [-1.35,1.35]){
        box(scene,'cafe-chair-seat',[x+dx,0.48,z],[0.62,0.12,0.62],materials.charcoal,{collider:true});
        box(scene,'cafe-chair-back',[x+dx+Math.sign(dx)*0.28,0.78,z],[0.10,0.55,0.62],materials.charcoal,{cast:false});
        for(const a of [-0.23,0.23])for(const b of [-0.23,0.23])box(scene,'cafe-chair-leg',[x+dx+a,0.23,z+b],[0.045,0.44,0.045],materials.steel,{cast:false});
      }
    }
    box(scene, 'cafe-counter', [16.2, 1.0, 2.5], [2.3, 0.16, 3.7], materials.oak, { collider: true });
    box(scene,'cafe-cabinet',[16.2,0.46,2.5],[2.1,0.88,3.5],materials.wood,{cast:false});
    for(let i=0;i<4;i++)box(scene,'cafe-cabinet-handle',[15.12,0.67,1.2+i*0.82],[0.06,0.03,0.18],materials.steel,{cast:false});
    box(scene, 'coffee-machine', [16.3, 1.48, 1.4], [0.82, 0.72, 0.72], materials.charcoal);
    cylinder(scene, 'snack-jar', [15.2, 1.25, 1.6], 0.2, 0.2, 0.45, materials.ceramic);
  }
  function addPlants() {
    const pots = [[-17,-12], [17,-12], [-17,11], [17,11], [-9,0], [8,0], [0,11], [-15,18], [15,18]];
    for (const [x, z] of pots) {
      cylinder(scene, 'ceramic-planter', [x, 0.27, z], 0.43, 0.52, 0.54, materials.wood, 18, { collider: true });
      cylinder(scene, 'planter-soil', [x, 0.55, z], 0.38, 0.38, 0.06, materials.soil, 16);
      for (let i = 0; i < 5; i++) {
        const a = i * 1.256 + x;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), materials.leaf);
        leaf.scale.set(0.48, 1.55, 0.46); leaf.position.set(x + Math.cos(a) * 0.26, 0.98 + (i % 2) * 0.22, z + Math.sin(a) * 0.26); leaf.rotation.z = Math.cos(a) * 0.38; scene.add(leaf);
      }
    }
  }
  function makeAnalyticsScreen() {
    analyticsCanvas = document.createElement('canvas'); analyticsCanvas.width = 1200; analyticsCanvas.height = 760;
    analyticsContext = analyticsCanvas.getContext('2d'); analyticsTexture = new THREE.CanvasTexture(analyticsCanvas);
    analyticsTexture.colorSpace = THREE.SRGBColorSpace; analyticsTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.25, 2.05), new THREE.MeshBasicMaterial({ map: analyticsTexture }));
    screen.position.set(3.8, 2.1, -5.78); screen.name = 'analytics-screen'; clickable.push(screen); scene.add(screen);
    box(scene, 'analytics-monitor-frame', [3.8, 2.1, -5.84], [3.43, 2.23, 0.18], materials.black);
    screen.position.z = -5.735;
    renderAnalytics();
  }
  function getVisibleMetrics() {
    const daily = $('#daily');
    const features = $('#features');
    const regions = $('#regions');
    const values = [];
    for (const node of [...(daily?.querySelectorAll('strong,.stat-value,.metric-value') || []), ...(features?.querySelectorAll('.section-stat-value,strong') || [])]) {
      const txt = node.textContent?.trim(); if (txt && !values.includes(txt)) values.push(txt);
    }
    const regionCount = regions?.querySelectorAll('tr,[data-region]').length || 0;
    return { values: values.slice(0, 6), regionCount, verified: Boolean(daily?.textContent?.trim() || features?.textContent?.trim()) };
  }
  function renderAnalytics() {
    if (!analyticsContext || !analyticsTexture) return;
    const c = analyticsContext, w = analyticsCanvas.width, h = analyticsCanvas.height;
    c.clearRect(0, 0, w, h); c.fillStyle = '#10232c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#245b64'; c.fillRect(0, 0, w, 24);
    c.fillStyle = '#f2eee3'; c.font = '700 49px system-ui'; c.textAlign = 'left'; c.fillText('WALID AI  /  LIVE ANALYTICS', 54, 112);
    c.fillStyle = '#a9c7c9'; c.font = '28px system-ui'; c.fillText('Protected dashboard data · current admin session', 54, 160);
    const metrics = getVisibleMetrics();
    const explicitMetrics=analyticsData?[['Visitors',analyticsData.visitors],['Views',analyticsData.views],['Starts',analyticsData.starts],['Completions',analyticsData.completions],['Errors',analyticsData.errors]].filter(([,value])=>value!==undefined&&value!==null):null;
    const displayValues=explicitMetrics?explicitMetrics.map(([,value])=>String(value)):metrics.values;
    const labels=explicitMetrics?explicitMetrics.map(([label])=>label):metrics.values.map(()=> 'Dashboard metric');
    const show = displayValues.length ? displayValues : ['—', '—', '—', '—'];
    const cardW = 330, cardH = 180;
    show.slice(0, 6).forEach((value, i) => {
      const x = 54 + (i % 3) * 365, y = 220 + Math.floor(i / 3) * 210;
      c.fillStyle = '#193740'; c.beginPath(); c.roundRect(x, y, cardW, cardH, 18); c.fill();
      c.fillStyle = '#efc98e'; c.font = '600 27px system-ui'; c.fillText(labels[i] || 'Dashboard metric', x + 24, y + 52);
      c.fillStyle = '#f4f5ed'; c.font = '700 57px system-ui'; c.fillText(value.slice(0, 16), x + 24, y + 125);
    });
    c.fillStyle = metrics.verified || analyticsData ? '#b9edb5' : '#f0c781';
    c.font = '600 25px system-ui';
    c.fillText(metrics.verified || analyticsData ? 'Authenticated dashboard snapshot' : 'Waiting for authenticated analytics data', 54, 690);
    c.fillStyle = '#b3c8c9'; c.textAlign = 'right'; c.fillText('Click screen to open full dashboard', w - 52, 690);
    analyticsTexture.needsUpdate = true;
  }
  function addRoomLighting() {
    for (const [x, z] of [[-12,-9], [-4,-9], [-12,-1], [-4,-1], [4,-1], [12,-1], [-12,7], [3,7], [13,7], [-4,10]]) {
      const bulb = new THREE.PointLight('#fff1d9', isMobile ? 65 : 100, 10, 1.9);
      bulb.position.set(x, 3.2, z); roomLights.push(bulb);
      const fixture = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.09, 20), materials.white);
      fixture.position.set(x, 3.57, z); scene.add(fixture);
    }
  }
  function applyQuality(next) {
    if(legacyContext)next='low';
    quality = next;
    if(next!=='high'&&detailActor?.modelDetail==='full')clearDetailRequest();
    const profile = profiles[next];
    renderer.setPixelRatio(renderRatio());
    if(next!=='low')ensureEnvironment();
    scene.environment=next==='low'?null:environmentTexture;
    scene.environmentIntensity=next==='high'?0.48:0.62;
    hemisphere.intensity=next==='low'?2.15:1.15;
    sun.intensity=next==='low'?3:2.1;
    interior.intensity=next==='low'?0:48;
    renderer.toneMappingExposure=next==='low'?1.08:0.92;
    if(next==='low')scene.remove(interior);else if(!interior.parent)scene.add(interior);
    scene.traverse(setMeshQuality);
    renderer.shadowMap.enabled = profile.shadows;
    sun.castShadow = profile.shadows;
    roomLights.forEach((light, i) => {
      light.intensity=22;
      if (i < profile.lights) { if (!light.parent) scene.add(light); }
      else if (light.parent) scene.remove(light);
    });
    root.dataset.hqQuality = next;
    lastQualityChange = performance.now();
    slowFrames = 0;
    resize();
  }
  function addQualityControl() {
    const header = root.querySelector('.hq-top');
    if (!header) return;
    const select = document.createElement('select');
    select.id = 'hq-quality'; select.setAttribute('aria-label', '3D graphics quality');
    for (const [value, label] of [['auto','Graphics: Auto'],['low','Graphics: Low'],['medium','Graphics: Medium'],['high','Graphics: High']]) {
      const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option);
    }
    select.addEventListener('change', () => {
      qualityMode = select.value;
      applyQuality(qualityMode === 'auto' ? (lowHardware || !loaded ? 'low' : 'medium') : qualityMode);
      if(selected)requestDetail(selected,quality==='high'?'full':'lod');
    });
    header.append(select);
    const departmentSelect=document.createElement('select');
    departmentSelect.id='hq-department';departmentSelect.setAttribute('aria-label','Visit an office department');
    const overview=document.createElement('option');overview.value='';overview.textContent='Visit department…';departmentSelect.append(overview);
    for(const dept of departments){const item=document.createElement('option');item.value=dept.id;item.textContent=dept.name;departmentSelect.append(item);}
    departmentSelect.addEventListener('change',()=>{const dept=departments.find(d=>d.id===departmentSelect.value);if(dept)selectDepartment(dept);else $('#hq-reset').click();});
    header.append(departmentSelect);
  }
  function optimizeStaticScene() {
    scene.updateMatrixWorld(true);
    const batches = new Map();
    for (const object of [...scene.children]) {
      if (!object.isMesh || object.isSkinnedMesh || clickable.includes(object) || object.userData.person) continue;
      // Transparent glass must remain individually sortable, otherwise a merged
      // partition incorrectly covers people and furniture at oblique views.
      if(object.material.transparent)continue;
      const chunk=object.geometry.boundingSphere?.radius>8?'global':Math.floor(object.position.x/18)+','+Math.floor(object.position.z/18);
      const materialKey = object.material.uuid+'|'+String(Boolean(object.geometry.index))+'|'+Object.keys(object.geometry.attributes).sort().join(',')+'|'+object.castShadow+'|'+object.receiveShadow+'|'+chunk;
      if (!batches.has(materialKey)) batches.set(materialKey, { material: object.material, geometries: [], objects:[], cast: false, receive: false });
      const batch = batches.get(materialKey);
      const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
      batch.geometries.push(geometry); batch.cast ||= object.castShadow; batch.receive ||= object.receiveShadow;
      batch.objects.push(object);
    }
    for (const batch of batches.values()) {
      if (!batch.geometries.length) continue;
      const geometry = mergeGeometries(batch.geometries, false);
      batch.geometries.forEach(item => item.dispose());
      if (!geometry) continue;
      geometry.computeBoundingSphere();
      for(const object of batch.objects)scene.remove(object);
      const mesh = new THREE.Mesh(geometry, batch.material);
      mesh.name = 'static-environment-batch'; mesh.castShadow = batch.cast; mesh.receiveShadow = batch.receive;
      scene.add(mesh);
    }
  }
  function buildFurniture() {
    for (const p of staff.filter(person => ['manager','monitor','security','code','mail','it-assistant','cyber-analyst','developer-2','qa','help-assistant','secretary-1','secretary-2'].includes(person.id))) {
      const kind = p.id === 'manager' ? 'executive' : 'work';
      addDesk(p.pos[0],p.pos[1]+0.55,kind,p.backendRole||'staff');
    }
    box(scene, 'reception-counter', [-6.4, 0.93, 6.3], [4.4, 0.18, 1.15], materials.oak, { collider: true });
    for (const x of [-8.1, -5.0]) box(scene, 'reception-counter-support', [x, 0.45, 6.3], [0.18, 0.82, 0.85], materials.charcoal, { collider: true });
    for (const x of [-3.2, 0.0, 3.2]) {
      box(scene, 'waiting-seat', [x, 0.55, 10.9], [2.4, 0.48, 0.85], materials.charcoal, { collider: true });
      box(scene, 'waiting-back', [x, 1.0, 11.25], [2.4, 0.72, 0.14], materials.rugRose);
    }
    addMeetingRoom(); addRecordsAndCafe(); addPlants();
    for (const [x, z] of [[-1.3,7.4], [1.3,7.4]]) {
      cylinder(scene, 'lobby-round-table-pedestal', [x, 0.39, z], 0.1, 0.13, 0.7, materials.steel, 14);
      cylinder(scene, 'lobby-round-table', [x, 0.77, z], 0.88, 0.88, 0.14, materials.oak, 24, { collider: true });
      cylinder(scene, 'tea-cup', [x + 0.35, 0.91, z], 0.09, 0.11, 0.12, materials.ceramic, 12);
    }
  }

  const assetBase = '/assets/office';
  function assetPath(name, detail='crowd') { return `${assetBase}/${detail==='full'?'':detail==='lod'?'lod/':'crowd/'}${name}.glb`; }
  function loadAsset(name, detail='crowd') {
    const key=detail+':'+name;
    if (assets[key]) return assets[key];
    const loader = new GLTFLoader();
    assets[key] = new Promise((resolve, reject) => loader.load(assetPath(name,detail),resolve,undefined,reject)).catch(error=>{delete assets[key];throw error;});
    return assets[key];
  }
  function findBodyMeshes(rootNode) {
    const meshes = [];
    rootNode.traverse(node=>{if(!node.isSkinnedMesh)return;const g=node.geometry,m=node.material;const name=node.name+' '+(m?.name||'');if(g?.getAttribute('_cczone')||/^base(?:[_ .-]|$)/i.test(node.name)||/\bskin\b/i.test(name))meshes.push(node);});
    return meshes;
  }
  function morphGender(rootNode, gender, seed) {
    rootNode.traverse(node => {
      if (!node.morphTargetDictionary || !node.morphTargetInfluences) return;
      const dict = node.morphTargetDictionary;
      // The exported GLBs initialize all 92 targets to 1, including opposing
      // age, height, expression, corrective and dynamic targets. Reset before
      // applying one compatible body/clothing/hair shape.
      node.morphTargetInfluences.fill(0);
      if (dict.gender_female !== undefined) node.morphTargetInfluences[dict.gender_female] = gender === 'female' ? 1 : 0;
      if (dict.gender_male !== undefined) node.morphTargetInfluences[dict.gender_male] = gender === 'male' ? 1 : 0;
      // On constrained devices, keep only the two shared gender shapes. Baking separate age/weight morphs for each roster role stalls the main thread and duplicates GPU geometry; clothing, hair and skin tone remain varied.
      if (dict.age_old !== undefined) node.morphTargetInfluences[dict.age_old] = !lowHardware && seed % 7 === 0 ? 0.2 : 0.04;
      if (dict.weight_max !== undefined) node.morphTargetInfluences[dict.weight_max] = !lowHardware && seed % 5 === 0 ? 0.18 : 0.04;
      if (dict.muscle_max !== undefined) node.morphTargetInfluences[dict.muscle_max] = gender === 'male' ? 0.18 : 0.07;
    });
  }
  // The fixed body shape is not an animation. Bake its current morph weights
  // into shared skinned geometry once, rather than uploading every morph target
  // and evaluating it on every vertex of every person each rendered frame.
  function bakeFixedShape(mesh) {
    if (!mesh.isMesh || !mesh.morphTargetInfluences?.length || mesh.geometry.userData.officeBaked) return;
    const source = mesh.geometry, morphs=source.morphAttributes;
    if (!morphs.position?.length) return;
    const weights=Array.from(mesh.morphTargetInfluences);
    const key=weights.map(v=>v.toFixed(4)).join(',');
    let cache=bakedGeometryCache.get(source);
    if(!cache){cache=new Map();bakedGeometryCache.set(source,cache);}
    let geometry=cache.get(key);
    if(!geometry){
      geometry=source.clone();
      for(const name of ['position','normal','tangent']){
        const base=source.getAttribute(name), dest=geometry.getAttribute(name);
        const targets=morphs[name];
        if(!base||!dest||!targets?.length||dest.isInterleavedBufferAttribute)continue;
        for(let i=0;i<dest.count;i++)for(let axis=0;axis<Math.min(3,dest.itemSize);axis++){
          const initial=base[['getX','getY','getZ'][axis]](i);
          let value=initial;
          for(let k=0;k<targets.length;k++){
            if(!weights[k])continue;
            const sample=targets[k][['getX','getY','getZ'][axis]](i);
            value+=(source.morphTargetsRelative?sample:sample-initial)*weights[k];
          }
          dest[['setX','setY','setZ'][axis]](i,value);
        }
        dest.needsUpdate=true;
      }
      geometry.morphAttributes={};geometry.userData.officeBaked=true;
      geometry.computeBoundingBox();geometry.computeBoundingSphere();
      cache.set(key,geometry);
    }
    mesh.geometry=geometry;mesh.morphTargetInfluences=undefined;mesh.morphTargetDictionary=undefined;
    avatarStats.baked++;
  }
  // The CC0 body has garment coverage bits. Remove only completely covered
  // triangles, keeping the face, hands and exposed skin intact.
  const garmentZones={clothing_dress:2048,clothing_shirt:512,clothing_jacket:4096,clothing_jeans:2,clothing_skirt:4,clothing_shoes:1};
  function hideCoveredSkin(mesh,mask) {
    const source=mesh.geometry, zones=source.getAttribute('_cczone'), index=source.index;
    if(!zones||!index||!mask)return;
    let cache=coveredGeometryCache.get(source);
    if(!cache){cache=new Map();coveredGeometryCache.set(source,cache);}
    if(!cache.has(mask)){
      const keep=[];
      for(let i=0;i<index.count;i+=3){
        const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
        if((Math.round(zones.getX(a))&mask)&&(Math.round(zones.getX(b))&mask)&&(Math.round(zones.getX(c))&mask))continue;
        keep.push(a,b,c);
      }
      const geometry=new THREE.BufferGeometry();
      for(const [name,attribute] of Object.entries(source.attributes))geometry.setAttribute(name,attribute);
      geometry.morphAttributes=source.morphAttributes;geometry.morphTargetsRelative=source.morphTargetsRelative;
      geometry.setIndex(keep);geometry.boundingBox=source.boundingBox;geometry.boundingSphere=source.boundingSphere;
      cache.set(mask,geometry);
    }
    mesh.geometry=cache.get(mask);
  }
  // Three.js uploads one bone texture per Skeleton. Meshes can share it
  // when they use the same live bones and the same inverse bind matrices.
  // Never merge differing inverse binds: preserving skinning is mandatory.
  function shareIdenticalSkeletons(root){
    const buckets=new Map(), all=new Set(), unused=new Set();
    root.traverse(mesh=>{
      if(!mesh.isSkinnedMesh||!mesh.skeleton)return;
      const sk=mesh.skeleton;all.add(sk);
      const key=sk.bones.map(b=>b.uuid).join(',');
      let candidates=buckets.get(key);if(!candidates){candidates=[];buckets.set(key,candidates);}
      const same=candidates.find(candidate=>candidate.boneInverses.length===sk.boneInverses.length&&candidate.boneInverses.every((matrix,i)=>matrix.equals(sk.boneInverses[i])));
      if(same&&same!==sk){mesh.skeleton=same;unused.add(sk);}else if(!same)candidates.push(sk);
    });
    const remaining=new Set();root.traverse(mesh=>{if(mesh.isSkinnedMesh&&mesh.skeleton)remaining.add(mesh.skeleton);});
    for(const sk of unused)if(!remaining.has(sk))sk.dispose();
    return {before:all.size,after:remaining.size};
  }
  function bindWearToBody(wearRoot, bodyBones, gender, seed) {
    const bodyByName = new Map(bodyBones.map(bone => [bone.name, bone]));
    const pairs = [];
    wearRoot.traverse(node => {
      if (!node.isSkinnedMesh) return;
      const wearBones = node.skeleton.bones;
      const matching = wearBones.map(bone => bodyByName.get(bone.name));
      if (matching.every(Boolean)) {
        const inverses = node.skeleton.boneInverses;
        node.bind(new THREE.Skeleton(matching, inverses), node.bindMatrix.clone());
        node.frustumCulled = false;
      } else pairs.push([node, wearBones]);
      if (node.morphTargetDictionary && node.morphTargetInfluences) {
        const dict = node.morphTargetDictionary;
        if (dict.gender_female !== undefined) node.morphTargetInfluences[dict.gender_female] = gender === 'female' ? 1 : 0;
        if (dict.gender_male !== undefined) node.morphTargetInfluences[dict.gender_male] = gender === 'male' ? 1 : 0;
      }
    });
    return pairs;
  }
  // The rig's local axes are not world axes. Keep the authored skeletal
  // animation intact rather than replacing absolute Euler rotations, which
  // twisted the arms and clothing in the previous preview.
  // Direct arm gestures are applied in the rig's actual parent frame,
  // not by writing arbitrary local Euler values. The authored clip supplies
  // the underlying pose and every gesture starts from that sampled pose.
  const gestureA=new THREE.Vector3(),gestureB=new THREE.Vector3(),gestureDir=new THREE.Vector3();
  const gestureDelta=new THREE.Quaternion(),gestureWorld=new THREE.Quaternion(),gestureParent=new THREE.Quaternion(),gestureActor=new THREE.Quaternion();
  function aimRigBone(bone,child,direction,weight){
    if(!bone?.parent||!child)return;
    bone.getWorldPosition(gestureA);child.getWorldPosition(gestureB);
    gestureB.sub(gestureA).normalize();if(gestureB.lengthSq()<0.5)return;
    gestureDelta.setFromUnitVectors(gestureB,direction);
    bone.getWorldQuaternion(gestureWorld);
    bone.parent.getWorldQuaternion(gestureParent);
    gestureWorld.premultiply(gestureDelta).premultiply(gestureParent.invert());
    bone.quaternion.slerp(gestureWorld,weight);bone.updateWorldMatrix(false,true);
  }
  // A chair is a designated seat, not a walkable obstacle. The navigation
  // anchor stays beside it; the visible rig moves into the seat only during
  // stationary desk work. A click or route request returns it to that anchor.
  const seatOffset=new THREE.Vector3(),seatPelvis=new THREE.Vector3();
  function standActor(person){
    if(!person.avatarRig||!person.seated)return;
    person.avatarRig.position.set(0,0,0);person.seated=false;
    if(person.hit)person.hit.position.set(0,0.95,0);
    if(person.contactShadow)person.contactShadow.position.set(0,0.014,0);

  }
  function applySeatPose(person){
    const shouldSit=person.seat&&person.avatarRig&&!person.greetingUntil&&!person.isWalking&&!person.visit&&
      person.group.position.distanceTo(person.home)<0.45&&['working','typing','talking'].includes(person.routine);
    if(!shouldSit){standActor(person);return;}
    const pelvis=person.bones.pelvis;if(!pelvis)return;
    const group=person.group;group.rotation.y=Math.PI;
    group.updateWorldMatrix(true,false);group.getWorldQuaternion(gestureActor);
    seatOffset.set(person.seat[0]-group.position.x,0,person.seat[1]-group.position.z).applyQuaternion(gestureActor.clone().invert());
    person.avatarRig.position.copy(seatOffset);
    group.updateWorldMatrix(true,true);
    pelvis.getWorldPosition(seatPelvis);
    person.avatarRig.position.y+=0.67-seatPelvis.y;
    group.updateWorldMatrix(true,true);
    for(const side of ['l','r']){
      const thigh=person.bones['thigh_'+side],calf=person.bones['calf_'+side],foot=person.bones['foot_'+side],toes=person.bones['ball_'+side];
      const sign=side==='l'?1:-1;
      gestureDir.set(sign*0.12,-0.10,1).normalize().applyQuaternion(gestureActor);
      aimRigBone(thigh,calf,gestureDir,1);
      gestureDir.set(sign*0.035,-1,0.06).normalize().applyQuaternion(gestureActor);
      aimRigBone(calf,foot,gestureDir,1);
      gestureDir.set(0,-0.10,1).normalize().applyQuaternion(gestureActor);
      aimRigBone(foot,toes,gestureDir,0.85);
    }
    person.seated=true;
    if(person.hit)person.hit.position.set(seatOffset.x,0.78,seatOffset.z);
    if(person.contactShadow)person.contactShadow.position.set(seatOffset.x,0.014,seatOffset.z);

  }
  // Shared real 3D service and work props; no additional human placeholders.
  const propTemplates=new Map();
  const propWorld=new THREE.Vector3(),propOrientation=new THREE.Quaternion();
  function propTemplate(kind){
    if(propTemplates.has(kind))return propTemplates.get(kind);
    const g=new THREE.Group();
    const part=(geom,material,x,y,z)=>{const m=new THREE.Mesh(geom,material);m.position.set(x,y,z);m.userData.sharedOfficeProp=true;g.add(m);return m;};
    if(kind==='tray'){
      part(new THREE.BoxGeometry(0.40,0.032,0.28),materials.wood,0,0,0);
      for(const x of [-0.12,0.12]){
        part(new THREE.CylinderGeometry(0.041,0.037,0.075,12),materials.ceramic,x,0.053,0);
        part(new THREE.CylinderGeometry(0.036,0.036,0.005,12),materials.soil,x,0.092,0);
      }
    }else if(kind==='file'){
      part(new THREE.BoxGeometry(0.22,0.022,0.29),materials.rugBlue,0,0,0);
      part(new THREE.BoxGeometry(0.19,0.016,0.26),materials.white,0,0.018,0);
    }else{
      part(new THREE.BoxGeometry(0.075,0.013,0.145),materials.black,0,0,0);
      part(new THREE.BoxGeometry(0.066,0.002,0.127),materials.monitor,0,0.008,0);
    }
    propTemplates.set(kind,g);return g;
  }
  function syncOfficeProp(person){
    const activity=person.isWalking?(person.visit?.activity||person.nextRoutine):person.routine;
    const kind=person.greetingUntil?'':/refreshments|lunch service/.test(activity||'')?'tray':/reporting|checking files|department visit/.test(activity||'')?'file':activity==='phone call'?'phone':'';
    if(person.officePropKind!==kind||!person.officeProp?.parent){
      if(person.officeProp)person.officeProp.removeFromParent();
      person.officeProp=null;person.officePropKind=kind;
      if(kind){
        person.officeProp=propTemplate(kind).clone();person.group.add(person.officeProp);
      }
    }
    if(!person.officeProp)return;
    const hand=person.bones.hand_r;if(!hand){person.officeProp.visible=false;return;}
    const close=person.group.visible&&(person===selected||person.group.position.distanceTo(camera.position)<32);
    person.officeProp.visible=close;
    if(!close)return;
    hand.getWorldPosition(propWorld);
    person.group.worldToLocal(propWorld);
    person.officeProp.position.copy(propWorld);person.officeProp.position.y+=0.025;
    person.group.getWorldQuaternion(propOrientation);
    person.officeProp.quaternion.copy(propOrientation.invert());
  }
  // Analytical two-bone IK places wrists above the actual keyboard and mouse, with an outward elbow pole.
  const ikS=new THREE.Vector3(),ikE=new THREE.Vector3(),ikW=new THREE.Vector3(),ikD=new THREE.Vector3(),ikPole=new THREE.Vector3(),ikTarget=new THREE.Vector3(),ikAchieved=new THREE.Vector3();
  function deskArm(person,side,target){
    const upper=person.bones['upperarm_'+side],lower=person.bones['lowerarm_'+side],hand=person.bones['hand_'+side];if(!upper||!lower||!hand)return null;
    upper.getWorldPosition(ikS);lower.getWorldPosition(ikE);hand.getWorldPosition(ikW);
    const a=ikS.distanceTo(ikE),b=ikE.distanceTo(ikW);if(a<0.01||b<0.01)return null;
    ikD.copy(target).sub(ikS);const raw=ikD.length();ikD.normalize();const d=clamp(raw,Math.abs(a-b)+0.002,a+b-0.002);
    ikPole.set(side==='r'?1:-1,-0.25,0.15);ikPole.addScaledVector(ikD,-ikPole.dot(ikD)).normalize();
    const along=(a*a+d*d-b*b)/(2*d),height=Math.sqrt(Math.max(0,a*a-along*along));
    ikTarget.copy(ikS).addScaledVector(ikD,along).addScaledVector(ikPole,height);
    gestureDir.copy(ikTarget).sub(ikS).normalize();aimRigBone(upper,lower,gestureDir,1);
    lower.getWorldPosition(ikE);gestureDir.copy(target).sub(ikE).normalize();aimRigBone(lower,hand,gestureDir,1);
    const finger=hand.children.find(child=>child.isBone&&/middle|index/i.test(child.name))||hand.children.find(child=>child.isBone);
    if(finger){gestureDir.set(0,-0.05,-1).normalize();aimRigBone(hand,finger,gestureDir,0.95);}
    hand.getWorldPosition(ikAchieved);return {error:ikAchieved.distanceTo(target),height:ikAchieved.y};
  }
  function applyDeskHands(person){
    const x=person.pos[0],z=person.pos[1]+0.55;
    const mouse=Math.sin(elapsed*0.36+person.seed)>0.65;
    let maxError=0,minHeight=Infinity,count=0;
    for(const side of ['l','r']){
      const phase=elapsed*7+person.seed+(side==='r'?1.9:0),isMouse=side==='r'&&mouse;
      const target=new THREE.Vector3(x+(side==='r'?(isMouse?0.43:0.15):-0.15)+Math.sin(phase*0.5)*0.012,0.955+(isMouse?0.012:Math.max(0,Math.sin(phase))*0.018),z+0.46);
      const result=deskArm(person,side,target);if(result){maxError=Math.max(maxError,result.error);minHeight=Math.min(minHeight,result.height);count++;}
    }
    person.deskHandError=count===2?maxError:null;person.deskHandHeight=count===2?minHeight:null;
  }
  function applyWorkGesture(person){
    if(person.seated&&!person.greetingUntil&&!person.isWalking){applyDeskHands(person);return;}
    person.deskHandError=null;person.deskHandHeight=null;
    if(person.greetingUntil||!person.group.visible||person.group.position.distanceTo(camera.position)>18)return;
    const activity=person.isWalking?(person.visit?.activity||person.nextRoutine):person.routine;
    const working=!person.isWalking&&['working','typing'].includes(activity);
    const speaking=!person.isWalking&&['talking','reporting','meeting','welcoming','speaking with reception'].includes(activity);
    const serving=['serving refreshments','lunch service','preparing refreshments'].includes(activity);
    const phone=activity==='phone call';
    const file=['checking files','department visit','reporting'].includes(activity);
    if(!working&&!speaking&&!serving&&!phone&&!file)return;
    person.group.updateWorldMatrix(true,true);person.group.getWorldQuaternion(gestureActor);
    for(const side of ['l','r']){
      if((speaking||phone||file)&&side==='l')continue;
      const upper=person.bones['upperarm_'+side],lower=person.bones['lowerarm_'+side],hand=person.bones['hand_'+side];
      const sign=side==='l'?1:-1;
      const wave=Math.sin(elapsed*(speaking?2.2:5)+person.seed+sign)*(serving?0.008:0.045);
      gestureDir.set(sign*0.12,-0.88,0.32+wave).normalize().applyQuaternion(gestureActor);
      aimRigBone(upper,lower,gestureDir,serving?0.94:0.65);
      gestureDir.set(sign*0.08,phone?0.8:speaking?0.15+wave:-0.12+wave,phone?0.25:1).normalize().applyQuaternion(gestureActor);
      aimRigBone(lower,hand,gestureDir,serving?0.94:0.7);
    }
  }
  function setWorkPose(person) {
    if(person.greetingUntil||person.isWalking)return;
    const working=person.routine==='working'||person.routine==='typing';
    const talking=person.routine==='talking'||person.routine==='reporting'||person.routine==='phone call';
    if(working)playClip(person,'idle_breathe',0.3);
    else if(talking||['meeting','welcoming','reporting','serving refreshments','lunch service','checking files','speaking with reception','resting'].includes(person.routine))playClip(person,'idle_look',0.3);
  }
  const tailoredClothTexture=texturePattern('fabric','#ffffff','#c1c3c4');
  const femaleOfficeColors=['#547b6f','#8f526a','#527392','#80678e','#ae8059','#438082','#9a5d62','#757ba0'];
  // Preserve all authored garment triangles and their shared rig. Do not cut
  // shirt hems or trouser waistbands. A small radial clearance around the
  // fitted cloth prevents the underlying skin protruding in ordinary poses.
  const garmentFitCache=new WeakMap();
  function fitCloth(mesh,garment){
    if(!mesh.isSkinnedMesh||!['clothing_shirt','clothing_jeans','clothing_jacket'].includes(garment))return;
    const source=mesh.geometry;let cached=garmentFitCache.get(source);
    if(!cached){
      cached=source.clone();const p=cached.getAttribute('position'),n=cached.getAttribute('normal');
      if(n){const distance=garment==='clothing_jacket'?0.014:0.012;
        for(let i=0;i<p.count;i++){p.setXYZ(i,p.getX(i)+n.getX(i)*distance,p.getY(i)+n.getY(i)*distance,p.getZ(i)+n.getZ(i)*distance);}
      }
      p.needsUpdate=true;cached.computeBoundingBox();cached.computeBoundingSphere();garmentFitCache.set(source,cached);
    }
    mesh.geometry=cached;
  }
  // A secondary fabric lining covers the waist if a pose opens a gap between
  // the two garments. It uses the original skin weights and topology, not a
  // primitive human or a fabricated traditional outfit. Face and limbs stay skin.
  function protectWaist(mesh,person,mask){
    const source=mesh.geometry,p=source.getAttribute('position'),idx=source.index,zones=source.getAttribute('_cczone');
    if(!p||!mesh.skeleton)return;
    const skin=[],lining=[];
    const covered=i=>p.getY(i)>=0.77&&p.getY(i)<=1.13&&Math.abs(p.getX(i))<0.27;
    for(let i=0;i<(idx?.count||p.count);i+=3){const a=idx?idx.getX(i):i,b=idx?idx.getX(i+1):i+1,c=idx?idx.getX(i+2):i+2;if(covered(a)&&covered(b)&&covered(c)){lining.push(a,b,c);continue;}if(zones&&[a,b,c].every(v=>(Math.round(zones.getX(v))&mask)!==0))continue;skin.push(a,b,c);}
    if(!lining.length)return;
    const g=source.clone();g.setIndex([...skin,...lining]);g.clearGroups();g.addGroup(0,skin.length,0);g.addGroup(skin.length,lining.length,1);mesh.geometry=g;mesh.userData.officeUniqueGeometry=true;
    const color=person.outfit==='uniform'?'#577c9b':person.outfit==='assistant'?'#a9a19a':person.outfit==='female-formal'?femaleOfficeColors[person.tone%femaleOfficeColors.length]:['#e0e5e7','#cedceb','#e9e5d9','#e8e9ec','#bdd3e3','#f0e6dc','#cbd4d0'][person.tone%7];
    mesh.material=[mesh.material,new THREE.MeshStandardMaterial({color,roughness:.94,metalness:0})];person.waistLining=true;
  }
  function fitAvatar(person, source, detail='crowd') {
    const group = new THREE.Group(); group.name = `office-person:${person.id}`;
    const avatarRig=new THREE.Group();group.add(avatarRig);person.avatarRig=avatarRig;
    const body = SkeletonUtils.clone(source.scene);
    body.scale.setScalar(1);
    body.position.y = 0;
    const bodyMeshes=findBodyMeshes(body);
    if(!root.dataset.hqBodyMeshDiagnostic){const info=[];body.traverse(n=>{if(n.isSkinnedMesh){n.geometry.computeBoundingBox();const b=n.geometry.boundingBox;info.push({name:n.name,material:n.material?.name,attributes:Object.keys(n.geometry.attributes),min:b.min.toArray(),max:b.max.toArray()});}});root.dataset.hqBodyMeshDiagnostic=JSON.stringify(info);}
    const bodyBones = [];
    body.traverse(node => { if (node.isBone) bodyBones.push(node); });
    person.bones = Object.fromEntries(bodyBones.map(bone => [bone.name, bone]));
    person.rigPairs = [];
    morphGender(body, person.gender, person.seed);
    body.traverse(node => {
      if (!node.isMesh) return;
      node.castShadow = true; node.receiveShadow = true;
      if (node.material) {
        const m = node.material.clone();
        m.roughness = Math.min(0.92, (m.roughness ?? 0.72) + (person.seed % 4) * 0.025);
        node.material = m;
      }
      if (node.isSkinnedMesh) node.frustumCulled = false;
    });
    // Preserve clips that actually animate facial morphs; otherwise the fixed
    // body shape can safely be shared without retaining the GPU morph textures.
    const hasAnimatedMorph = source.animations.some(clip=>clip.tracks.some(track=>track.name.includes('morphTargetInfluences')));
    if(!root.dataset.hqMorphDefaultsCleared){const bodyMesh=bodyMeshes[0];root.dataset.hqMorphDefaultsCleared=String(bodyMesh?.morphTargetInfluences?.filter(w=>Math.abs(w)>0.00001).length||0);}
    if (!hasAnimatedMorph||legacyContext) body.traverse(bakeFixedShape);
    avatarRig.add(body); person.body = body;
    const outfitNames=person.outfit==='executive'?['clothing_shirt','clothing_jacket','clothing_jeans','clothing_shoes']:['clothing_shirt','clothing_jeans','clothing_shoes'];
    const mask=outfitNames.reduce((m,name)=>m|(garmentZones[name]||0),0);
    for(const mesh of bodyMeshes){protectWaist(mesh,person,mask);if(!person.waistLining)hideCoveredSkin(mesh,mask);}
    const assetsToWear = [...outfitNames, person.hair];
    return Promise.all(assetsToWear.map(name=>loadAsset(name,detail==='full'?'full':detail==='lod'?'full':'lod'))).then(loadedAssets => {
      loadedAssets.forEach((wearGLTF, i) => {
        const wearRoot = SkeletonUtils.clone(wearGLTF.scene);
        wearRoot.traverse(node => {
          if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
        });
        morphGender(wearRoot,person.gender,person.seed);
        const pairs = bindWearToBody(wearRoot, bodyBones, person.gender, person.seed);
        person.rigPairs.push(...pairs);
        wearRoot.traverse(bakeFixedShape);
        if(i<outfitNames.length)wearRoot.traverse(node=>fitCloth(node,assetsToWear[i]));
        // Remove only fully covered under-layer triangles using authored zone bits.
        // Do not remove visible lower garment triangles.
        avatarRig.add(wearRoot);
        // Keep clothing palettes formal but varied across staff.
        if (i < outfitNames.length) wearRoot.traverse(node => {
          if (!node.isMesh || !node.material) return;
          const material = node.material.clone();
          if (node.name.toLowerCase().includes('cloth')) {
            const garment=assetsToWear[i];
            const professional=['#34475c','#475460','#344b55','#4b465b','#5d6269','#35465e','#62616b'];
            const shirts=['#e0e5e7','#cedceb','#e9e5d9','#e8e9ec','#bdd3e3','#f0e6dc','#cbd4d0'];
            const uniform=person.outfit==='uniform';
            const jacket=person.id==='manager'?'#25364b':professional[person.tone%professional.length];
            const femaleFormal=person.outfit==='female-formal',casual=person.outfit==='casual-female',assistant=person.outfit==='assistant';
            const tint=garment==='clothing_shoes'?'#262b30':
              garment==='clothing_shirt'?(uniform?'#577c9b':assistant?'#a9a19a':femaleFormal?femaleOfficeColors[person.tone%femaleOfficeColors.length]:shirts[person.tone%shirts.length]):
              garment==='clothing_jeans'?(uniform?'#263d51':casual?'#294e77':'#343d4a'):
              garment==='clothing_jacket'?jacket:professional[person.tone%professional.length];
            material.color?.set(tint);
            if(garment==='clothing_jeans'&&!casual){material.map=tailoredClothTexture;material.normalMap=null;material.roughnessMap=null;}
            material.roughness=garment==='clothing_shoes'?0.57:0.92;
            material.metalness=0;
          }
          node.material = material;
        });

      });
      group.traverse(node => {
        if (bodyMeshes.includes(node)) {
          person.bodyMesh = node;
          const skin=Array.isArray(node.material)?node.material[0]:node.material;
          if (skin.color) skin.color.set(['#7b584b','#a36d51','#c28b6d','#dfa886','#79553f','#b47b59','#c99878','#936b53'][person.tone]);
        }
      });
      person.group = group; person.modelDetail=detail;
      // Subpixel face details do not justify separate skinned draw calls in the
      // overview. Retain body, hair, clothing and eyes; restore the exact micro
      // meshes automatically at readable distance and for the selected person.
      person.microMeshes=[];
      body.traverse(mesh=>{if(mesh.isMesh&&/brow|eyelash|teeth|tongue|gum/i.test(mesh.name+' '+(mesh.material?.name||'')))person.microMeshes.push(mesh);});
    const deskStaff = ['manager','secretary-1','secretary-2','monitor','it-assistant','security','cyber-analyst','code','developer-2','qa','mail','help-assistant'].includes(person.id);
    person.seat=deskStaff?[person.pos[0],person.pos[1]+1.51]:null;
    person.seated=false;
    const startZ = person.pos[1] + (deskStaff ? 1.7 : 0);
    const startX = person.pos[0] + (deskStaff ? 0.95 : 0);
    const spawn=findOpenSpawn(startX,startZ,person);
    group.position.set(spawn[0],0,spawn[1]);
      group.rotation.y = deskStaff ? Math.atan2(person.pos[0]-spawn[0],person.pos[1]+0.55-spawn[1]) : Math.PI;
      // The first rig can be inspected while the remaining avatars are prepared.
      // Do not re-render an ever-growing crowd during GPU program compilation.
      group.visible = actors.length === 0;
      group.traverse(mesh=>{
        if(!mesh.isMesh)return;
        if(person.isDetailReplacement)return;
        avatarStats.meshes++;
        avatarStats.triangles+=(mesh.geometry.index?.count||mesh.geometry.getAttribute('position')?.count||0)/3;
      });
      const skeletonCounts=shareIdenticalSkeletons(group);
      if(!person.isDetailReplacement){
        root.dataset.hqSkeletonsBefore=String(Number(root.dataset.hqSkeletonsBefore||0)+skeletonCounts.before);
        root.dataset.hqSkeletonsAfter=String(Number(root.dataset.hqSkeletonsAfter||0)+skeletonCounts.after);
      }
      group.traverse(setMeshQuality);
      scene.add(group); 
      if(!person.isDetailReplacement){actors.push(person);actorById.set(person.id,person);}
      const mixer = new THREE.AnimationMixer(body);
      const clips = legacyContext?source.animations.map(clip=>new THREE.AnimationClip(clip.name,clip.duration,clip.tracks.filter(track=>!track.name.includes('morphTargetInfluences')))):source.animations;
      person.mixer = mixer;
      person.actions = new Map(clips.map(clip => [clip.name, mixer.clipAction(clip)]));
      person.currentAction = null;
      person.home = group.position.clone();
      person.seed = person.seed ?? 1;
      person.routine = person.client ? 'waiting' : person.walker ? 'patrolling' : 'working';
      playClip(person, person.walker ? 'idle_look' : person.client ? 'idle' : 'idle_breathe', 0.18);
      // Raycast a simple invisible human-sized hit region, not tens of thousands
      // of deformed triangles. It is only an interaction volume, never rendered.
      const shadow=new THREE.Mesh(contactShadowGeometry,contactShadowMaterial);shadow.rotation.x=-Math.PI/2;shadow.position.y=0.014;group.add(shadow);person.contactShadow=shadow;
      const hit=new THREE.Mesh(new THREE.BoxGeometry(0.65,1.9,0.65),new THREE.MeshBasicMaterial({visible:false}));
      hit.position.y=0.95;hit.userData.person=person;group.add(hit);clickable.push(hit);person.hit=hit;
      return person;
    });
  }
  function playClip(person, clipName, fade = 0.4) {
    const action = person.actions?.get(clipName) || person.actions?.get('idle') || person.actions?.values().next().value;
    if (!action || action === person.currentAction) return;
    action.reset().fadeIn(fade).play();
    person.currentAction?.fadeOut(fade);
    person.currentAction = action;
  }
  // Half-metre navigation lattice. Static obstacles are rasterised once; other
  // people are considered at route planning and on every movement substep.
  const navStep = 0.5, navX = -17.5, navZ = -13.5, navW = 71, navH = 67;
  let navBlocked;
  function staticCollision(x, z) {
    if (x < roomBounds.minX + 0.45 || x > roomBounds.maxX - 0.45 || z < roomBounds.minZ + 0.45 || z > roomBounds.maxZ - 0.45) return true;
    return colliders.some(c => Math.abs(x - c.x) < c.w / 2 + 0.32 && Math.abs(z - c.z) < c.d / 2 + 0.32);
  }
  function collidesAt(x, z, person) {
    if (staticCollision(x,z)) return true;
    return actors.some(other => other !== person && other.group && Math.hypot(x - other.group.position.x, z - other.group.position.z) < 0.72);
  }
  const navPoint = id => [navX + (id % navW) * navStep, navZ + Math.floor(id / navW) * navStep];
  function findOpenSpawn(x,z,person){
    if(!collidesAt(x,z,person))return [x,z];
    let best=null,distance=Infinity;
    for(let id=0;id<navW*navH;id++){
      const p=navPoint(id),d=Math.hypot(p[0]-x,p[1]-z);
      if(d<distance&&!collidesAt(p[0],p[1],person)){best=p;distance=d;}
    }
    return best||[x,z];
  }
  function planRoute(person, target) {
    if (!navBlocked) navBlocked = Uint8Array.from({length:navW*navH}, (_,id) => staticCollision(...navPoint(id)) ? 1 : 0);
    const blocked = navBlocked.slice();
    for (const other of actors) {
      if (other === person || !other.group) continue;
      const {x,z} = other.group.position;
      const ix = Math.round((x-navX)/navStep), iz = Math.round((z-navZ)/navStep);
      for (let dz=-2;dz<=2;dz++) for (let dx=-2;dx<=2;dx++) {
        const xx=ix+dx,zz=iz+dz;
        if(xx<0||xx>=navW||zz<0||zz>=navH) continue;
        const id=zz*navW+xx, [px,pz]=navPoint(id);
        if(Math.hypot(px-x,pz-z)<0.84) blocked[id]=1;
      }
    }
    function closest(x,z) {
      let best=-1,dist=Infinity;
      for(let id=0;id<blocked.length;id++) if(!blocked[id]) {
        const [px,pz]=navPoint(id), d=(px-x)**2+(pz-z)**2;
        if(d<dist){dist=d;best=id;}
      }
      return dist<=4 ? best : -1;
    }
    const from=person.group.position, start=closest(from.x,from.z), goal=closest(target[0],target[1]);
    if(start<0||goal<0) return [];
    const prev=new Int32Array(blocked.length).fill(-1), queue=new Int32Array(blocked.length);
    let read=0,write=0;queue[write++]=start;prev[start]=start;
    while(read<write && prev[goal]<0){
      const id=queue[read++],x=id%navW,z=Math.floor(id/navW);
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const xx=x+dx,zz=z+dz;if(xx<0||xx>=navW||zz<0||zz>=navH)continue;
        const next=zz*navW+xx;if(blocked[next]||prev[next]>=0)continue;
        const [ax,az]=navPoint(id),[bx,bz]=navPoint(next);
        if(staticCollision((ax+bx)/2,(az+bz)/2))continue;
        prev[next]=id;queue[write++]=next;
      }
    }
    if(prev[goal]<0)return [];
    const path=[];for(let id=goal;;id=prev[id]){const [x,z]=navPoint(id);path.push(new THREE.Vector3(x,0,z));if(id===start)break;}
    path.reverse();
    // Simplify straight segments only after checking all intermediate positions.
    // This removes the robotic half-metre cornering while still respecting
    // walls, furniture and nearby actors.
    const clearSegment=(a,b)=>{const steps=Math.ceil(a.distanceTo(b)/0.18);for(let i=1;i<=steps;i++){const t=i/steps;if(collidesAt(THREE.MathUtils.lerp(a.x,b.x,t),THREE.MathUtils.lerp(a.z,b.z,t),person))return false;}return true;};
    const smooth=[];let anchor=from.clone(),i=0;
    while(i<path.length){let last=i;for(let j=i+1;j<path.length;j++){if(!clearSegment(anchor,path[j]))break;last=j;}
      smooth.push(path[last]);anchor=path[last];i=last+1;
    }
    return smooth;
  }
  function personWalk(person, target, routine = 'walking', duration = 7) {
    if (!person?.group) return;
    person.destination = target.slice();
    const path=planRoute(person,target);
    if(!path.length){person.isWalking=false;person.routine=person.nextRoutine||'working';playClip(person,'idle_look');return false;}
    standActor(person);
    person.path=path;person.pathStep=0;person.blockedSince=0;person.replans=0;
    person.pathStarted=elapsed;person.pathDuration=duration;
    person.routine=routine;person.isWalking=true;playClip(person,'walk',0.45);return true;
  }
  function moveActor(person, dt) {
    if (!person.isWalking || !person.path?.length) return;
    const goal=person.path[person.pathStep];
    const stop=(arrived=false)=>{person.isWalking=false;person.routine=person.nextRoutine||'working';playClip(person,'idle_look');if(person.visit){if(arrived){person.visit.arrivedAt=elapsed;person.visit.departAt=elapsed+person.visit.wait;visitArrivals++;facePartner(person,person.visit.partner);if(person.client&&person.visit.activity==='visitor screening')escortVisitor(person);}else{person.visit=null;}}};
    if(!goal){stop(true);return;}
    const pos=person.group.position,dx=goal.x-pos.x,dz=goal.z-pos.z,distance=Math.hypot(dx,dz);
    if(distance<0.06){person.pathStep++;if(person.pathStep>=person.path.length)stop(true);return;}
    const speed=person.id.startsWith('guard')?1.45:1.12,step=Math.min(distance,speed*dt,0.12);
    const nx=pos.x+dx/distance*step,nz=pos.z+dz/distance*step;
    if(!collidesAt(nx,nz,person)){
      pos.set(nx,0,nz);
      const heading=Math.atan2(dx,dz),turn=Math.atan2(Math.sin(heading-person.group.rotation.y),Math.cos(heading-person.group.rotation.y));
      person.group.rotation.y+=turn*Math.min(1,dt*9);person.blockedSince=0;
    }else{
      if(!person.blockedSince)person.blockedSince=elapsed;
      if(elapsed-person.blockedSince>1.2){
        const path=planRoute(person,person.destination);
        if(!path.length||++person.replans>5){stop();return;}
        person.path=path;person.pathStep=0;person.blockedSince=elapsed;
      }
    }
  }
  function syncClothingRig(person) {
    for (const [mesh, wearBones] of person.rigPairs || []) {
      wearBones.forEach(wearBone => {
        const bodyBone = person.bones?.[wearBone.name];
        if (bodyBone) { wearBone.position.copy(bodyBone.position); wearBone.quaternion.copy(bodyBone.quaternion); wearBone.scale.copy(bodyBone.scale); }
      });
      mesh.skeleton.update();
    }
  }
  function buildRoster() {
    roster.replaceChildren();
    for (const person of staff) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.role = person.id;
      button.setAttribute('aria-pressed', 'false'); button.textContent = person.name;
      button.addEventListener('click', () => choose(person)); roster.append(button);
    }
  }
  function focusDepartment(dept) {
    if (!dept) return;
    const [x, z] = dept.center;
    focusAt(x,0.85,z,isMobile?9:8,0.75);
    controls.minDistance = 5.5; controls.maxDistance = 48;
  }
  let detailBusy=false, detailActor=null, detailRequest=null, lastNearCheck=0, detailRetryAfter=0;
  const visualKeys=['group','avatarRig','body','bones','rigPairs','waistLining','bodyMesh','mixer','actions','currentAction','hit','modelDetail','microMeshes','seated','contactShadow','officeProp','officePropKind'];
  const snapshotVisual=person=>Object.fromEntries(visualKeys.map(key=>[key,person[key]]));
  function detachVisual(v,dispose=false){
    if(!v?.group)return;
    v.mixer?.stopAllAction();scene.remove(v.group);
    const index=clickable.indexOf(v.hit);if(index>=0)clickable.splice(index,1);
    if(!dispose)return;
    const skeletons=new Set(),materials=new Set();
    v.group.traverse(object=>{
      if(object.isSkinnedMesh&&object.skeleton)skeletons.add(object.skeleton);
      if(object.userData.officeUniqueGeometry)object.geometry?.dispose();
      if(object.isSprite){object.material.map?.dispose();object.material.dispose();}
      if(object.isMesh&&object!==v.hit&&object.material!==contactShadowMaterial&&!object.userData.sharedOfficeProp){
        for(const material of [object.material,object.userData.officeOriginalMaterial].flat())if(material)materials.add(material);
      }
    });
    for(const sk of skeletons)sk.dispose();
    for(const m of materials)m.dispose();
    v.hit?.geometry.dispose();v.hit?.material.dispose();
  }
  function attachVisual(person,v,position,rotation){
    for(const key of visualKeys)person[key]=v[key];
    person.group.position.copy(position);person.group.rotation.copy(rotation);person.group.visible=true;
    person.hit.userData.person=person;
    if(!clickable.includes(person.hit))clickable.push(person.hit);
    scene.add(person.group);person.group.traverse(setMeshQuality);
    person.currentAction=null;playClip(person,person.isWalking?'walk':'idle_look',0.1);
  }
  function restoreLod(person){
    if(!person?.crowdVisual)return;
    const detailed=snapshotVisual(person),pos=detailed.group.position.clone(),rot=detailed.group.rotation.clone(),crowd=person.crowdVisual;
    person.crowdVisual=null;detachVisual(detailed,true);attachVisual(person,crowd,pos,rot);
    if(detailActor===person)detailActor=null;
    delete root.dataset.hqDetailedPerson;delete root.dataset.hqNearDetailPerson;
  }
  function clearDetailRequest(){
    detailRequest=null;if(detailActor)restoreLod(detailActor);
  }
  function requestDetail(person,detail){
    if(!person?.group||!loaded||person.modelDetail===detail||performance.now()<detailRetryAfter)return;
    if(detailRequest?.person===person&&detailRequest?.detail===detail&&detailBusy)return;
    detailRequest={person,detail};
    if(!detailBusy)loadRequestedDetail();
  }
  async function loadRequestedDetail(){
    if(detailBusy||!detailRequest)return;
    const request=detailRequest,{person,detail}=request;detailBusy=true;
    try{
      const source=await loadAsset('base_body_anim',detail);
      if(detailRequest!==request||!sceneActive)return;
      const replacement={...person,isDetailReplacement:true};
      await fitAvatar(replacement,source,detail);
      if(detailRequest!==request||!sceneActive){detachVisual(snapshotVisual(replacement),true);return;}
      if(detailActor&&detailActor!==person)restoreLod(detailActor);
      const old=snapshotVisual(person),pos=old.group.position.clone(),rot=old.group.rotation.clone();
      if(person.crowdVisual)detachVisual(old,true);
      else{person.crowdVisual=old;detachVisual(old);}
      attachVisual(person,snapshotVisual(replacement),pos,rot);
      detailActor=person;
      if(detail==='full'){root.dataset.hqDetailedPerson=person.id;delete root.dataset.hqNearDetailPerson;}
      else{root.dataset.hqNearDetailPerson=person.id;delete root.dataset.hqDetailedPerson;}
    }catch(e){
      console.warn('Detail model unavailable; retained existing skinned figure',e);
      detailRetryAfter=performance.now()+5000;
    }finally{
      detailBusy=false;
      if(detailRequest&&detailRequest!==request)loadRequestedDetail();
    }
  }
  function focusAt(x,y,z,distance,duration) {
    overviewActive=false;
    const end=new THREE.Vector3(x,y,z),direction=camera.position.clone().sub(controls.target).normalize();
    if(Math.abs(direction.y)>0.7)direction.set(0.15,0.42,1).normalize();
    focusTween={start:controls.target.clone(),end,cameraStart:camera.position.clone(),cameraEnd:end.clone().addScaledVector(direction,distance),time:0,duration};
  }
  function updatePortraitResolution(on){
    if(portraitScale===on)return;portraitScale=on;
    renderer.setPixelRatio(renderRatio());
    resize();
  }
  const portraitHidden=new Map();
  function setPortraitIsolation(person){
    for(const [object,visible] of portraitHidden)object.visible=visible;portraitHidden.clear();
    if(!person)return;
    for(const object of scene.children){if(object===person.group||object.isLight||object.isCamera)continue;if(object.isMesh){portraitHidden.set(object,object.visible);object.visible=false;}}
  }
  function exitPortrait(){setPortraitIsolation(null);portraitActor=null;updatePortraitResolution(false);}
  function focusPerson(person){
    overviewActive=false;setPortraitIsolation(null);
    const at=person.group.position, target=new THREE.Vector3(at.x,0.91,at.z);
    const current=camera.position.clone().sub(at);const heading=Math.atan2(current.x,current.z);
    scene.updateMatrixWorld(true);
    const obstacles=scene.children.filter(o=>o.isMesh&&!o.isSkinnedMesh&&!o.userData.person&&o.material?.visible!==false);
    const ray=new THREE.Raycaster();
    // Prefer an unobstructed side of the person so furniture and glass do not
    // cover the face. The character turns toward the selected inspection view.
    let best=null;
    for(let i=0;i<24;i++){
      const angle=heading+i*Math.PI/12,direction=new THREE.Vector3(Math.sin(angle),0,Math.cos(angle));
      const side=new THREE.Vector3(direction.z,0,-direction.x);
      for(const distance of [2.65,2.35,1.95]){
        const end=target.clone().addScaledVector(direction,distance);end.y=1.68;
        let blocked=0;
        // Cast from the prospective camera toward the figure. FrontSide
        // materials can reject rays cast in the opposite direction.
        for(const height of [0.15,0.38,0.60,0.82,1.04,1.26,1.48,1.66]){
          for(const offset of [-0.20,0,0.20]){
            const point=new THREE.Vector3(at.x,height,at.z).addScaledVector(side,offset),delta=point.sub(end);
            ray.set(end,delta.clone().normalize());ray.far=Math.max(0,delta.length()-0.09);ray.near=0.02;
            if(ray.intersectObjects(obstacles,false).some(h=>!h.object.material?.transparent))blocked++;
          }
        }
        const score=blocked*100+Math.min(i,24-i)*0.07+(2.65-distance)*2;
        if(!best||score<best.score)best={angle,score,end,blocked};
        if(blocked===0&&i===0&&distance===2.65)break;
      }
      if(best?.score===0)break;
    }
    const cameraEnd=best.end;
    root.dataset.hqPortraitOcclusion=String(best.blocked);
    // Keep close-up in the real room. If a desk/wall blocks every angle,
    // temporarily use a close inspection view with only the actual selected
    // rig and its own shadow; restore normal visibility on exit.
    setPortraitIsolation(best.blocked>0?person:null);
    person.group.rotation.y=best.angle;
    portraitActor=person;updatePortraitResolution(true);
    root.dataset.hqCameraSettled='false';focusTween={start:controls.target.clone(),end:target,cameraStart:camera.position.clone(),cameraEnd,time:0,duration:0.65};
  }
  controls.addEventListener('start',()=>{overviewActive=false;focusTween=null;exitPortrait();});
  const staffTag=$('#hq-staff-tag');let staffTagTimer=0;
  // Voice names differ across Android, Windows and iOS. Use only reliably
  // gender-labelled local English voices; otherwise play distinct bundled clips.
  let greetingVoices=[];
  const refreshVoices=()=>{try{greetingVoices=window.speechSynthesis?.getVoices?.()||[];}catch{}};
  refreshVoices();window.speechSynthesis?.addEventListener?.('voiceschanged',refreshVoices);
  const genderVoiceNames={
    female:/\bfemale\b|\b(samantha|zira|susan|karen|moira|tessa|victoria|siri female|aria|jenny|sonia|hazel|ava|emma|natasha|joanna|amy|salli|raveena|heera|veena|priya|ananya)\b/i,
    male:/\bmale\b|\b(david|mark|daniel|alex|fred|tom|oliver|james|guy|ryan|thomas|brian|matthew|justin|george|rishi|ravi|neerja male)\b/i
  };
  const greetingClips={};
  if(typeof Audio==='function')for(const gender of ['male','female']){const clip=new Audio(greetingAudio[gender]);clip.preload='auto';greetingClips[gender]=clip;}
  function stopGreeting(){try{window.speechSynthesis?.cancel?.();}catch{}for(const clip of Object.values(greetingClips)){try{clip.pause();clip.currentTime=0;}catch{}}}
  function speakGreeting(person){
    stopGreeting();refreshVoices();
    const gender=person.gender==='female'?'female':'male';
    const other=gender==='female'?'male':'female';
    const matches=greetingVoices.filter(v=>v.localService&&/^en(?:-|$)/i.test(v.lang)&&genderVoiceNames[gender].test(v.name)&&!genderVoiceNames[other].test(v.name));
    const voice=matches.length?matches[(person.seed||0)%matches.length]:null;
    if(voice&&typeof SpeechSynthesisUtterance==='function'){
      try{const u=new SpeechSynthesisUtterance('Assalamu Alaikum, Sir.');u.voice=voice;u.lang=voice.lang;u.rate=1;window.speechSynthesis.speak(u);root.dataset.hqGreetingVoice=gender;root.dataset.hqGreetingSource='local';return;}catch{}
    }
    const clip=greetingClips[gender];if(!clip)return;
    try{clip.playbackRate=1;const played=clip.play();played?.catch?.(()=>{});root.dataset.hqGreetingVoice=gender;root.dataset.hqGreetingSource='bundled';}catch{}
  }
  function hideStaffTag(){clearTimeout(staffTagTimer);if(staffTag)staffTag.hidden=true;}
  function choose(person, speak = true) {
    // Speak before any camera, LOD or rig work, directly within the tap event.
    if(speak)speakGreeting(person);
    if(speak&&staffTag){hideStaffTag();staffTag.textContent=person.name+' · '+(departments.find(d=>d.id===person.department)?.name||'');staffTag.hidden=false;staffTagTimer=setTimeout(hideStaffTag,2800);}
    if(detailActor&&detailActor!==person)clearDetailRequest();
    selected = person;
    if($('#hq-department'))$('#hq-department').value='';
    // Speech-only greeting. No floating name board, caption or interaction popup.
    root.dataset.hqGreetingRole=person.id;
    root.dataset.hqSelectedTaskState=stateLabel(person);


    for (const button of roster.children) button.setAttribute('aria-pressed', String(button.dataset.role === person.id));

    if (person.group) {
      standActor(person);
      controls.minDistance=1.9;
      focusPerson(person);
      requestDetail(person,quality==='high'?'full':'lod');
      playClip(person, 'idle_look', 0.15);
      person.isWalking = false; person.path = [];
      person.routine = 'greeting'; person.greetingUntil = elapsed + 7;
      // focusPerson sets the facing direction from the final camera position.
    }
  }
  function stateLabel(person) {
    if (!person.backendRole) return 'Illustrative office character · no independent AI agent';
    if (!knownTasks) return 'Live task state not verified';
    return person.taskState === 'running' ? 'Working · authenticated task active' :
      person.taskState === 'completed' ? 'Last recorded task completed' :
      person.taskState === 'needs_attention' ? 'Last recorded task needs attention' :
      person.taskState === 'blocked' ? 'Last recorded task blocked' :
      person.taskState === 'queued' ? 'Task queued' : 'No active backend task reported';
  }
  function selectDepartment(dept) {
    if(!dept)return;
    hideStaffTag();exitPortrait();clearDetailRequest();selected=null;for(const button of roster.children)button.setAttribute('aria-pressed','false');
    focusDepartment(dept);
    if($('#hq-department'))$('#hq-department').value=dept.id;
  }
  function interact(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = (event.clientX - rect.left) / rect.width * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(clickable, true);
    if (!hits.length) return;
    const object = hits[0].object;
    if (object.name === 'analytics-screen') { window.WalidAdminOps?.officeAnalytics(); return; }
    let node = object, person = null;
    while (node && !person) { person = node.userData?.person; node = node.parent; }
    if (person) { choose(person); return; }
    const label = hits.find(hit => hit.object.name.startsWith('department:'))?.object;
    if (label) selectDepartment(departments.find(dept => label.name === `department:${dept.name}`));
  }
  let downPoint = null;
  canvas.addEventListener('pointerdown', event => { downPoint = [event.clientX, event.clientY]; });
  canvas.addEventListener('pointerup', event => {
    if (!downPoint || Math.hypot(event.clientX - downPoint[0], event.clientY - downPoint[1]) > 8) { downPoint = null; return; }
    interact(event); downPoint = null;
  });
  canvas.addEventListener('keydown', event => {
    const keys = ['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright'];
    if (!keys.includes(event.key.toLowerCase())) return;
    event.preventDefault();overviewActive=false;
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction); direction.y = 0; direction.normalize();
    const side = new THREE.Vector3().crossVectors(direction, camera.up).normalize();
    const step = event.shiftKey ? 2.2 : 1.1;
    const delta = new THREE.Vector3();
    if (['w','arrowup'].includes(event.key.toLowerCase())) delta.addScaledVector(direction, step);
    if (['s','arrowdown'].includes(event.key.toLowerCase())) delta.addScaledVector(direction, -step);
    if (['a','arrowleft'].includes(event.key.toLowerCase())) delta.addScaledVector(side, -step);
    if (['d','arrowright'].includes(event.key.toLowerCase())) delta.addScaledVector(side, step);
    const nx = clamp(controls.target.x + delta.x, -16, 16), nz = clamp(controls.target.z + delta.z, -12, 18);
    if (!collidesAt(nx, nz, null)) { camera.position.add(new THREE.Vector3(nx - controls.target.x, 0, nz - controls.target.z)); controls.target.set(nx, controls.target.y, nz); }
  });
  let overviewActive=true;
  function resetOverview(){hideStaffTag();exitPortrait();clearDetailRequest();selected=null;delete root.dataset.hqGreetingRole;delete root.dataset.hqSelectedTaskState;if($('#hq-department'))$('#hq-department').value='';for(const button of roster.children)button.setAttribute('aria-pressed','false');focusTween=null;overviewActive=true;fitOverview();}
  function fitOverview(){
    const target=new THREE.Vector3(0,0.6,3),direction=new THREE.Vector3(0,0.97,0.24).normalize(),right=new THREE.Vector3(1,0,0),up=new THREE.Vector3().crossVectors(direction,right).normalize();
    const tanY=Math.tan(THREE.MathUtils.degToRad(camera.fov/2)),tanX=tanY*Math.max(0.2,camera.aspect);let distance=0;
    for(const x of [-18.5,18.5])for(const y of [0,3.8])for(const z of [-14.3,20.5]){const v=new THREE.Vector3(x,y,z).sub(target);distance=Math.max(distance,v.dot(direction)+Math.max(Math.abs(v.dot(right))/(tanX*0.99),Math.abs(v.dot(up))/(tanY*0.97)));}
    controls.minDistance=2.3;controls.maxDistance=Math.max(115,distance+10);controls.target.copy(target);camera.position.copy(target).addScaledVector(direction,distance);controls.update();
  }
  $('#hq-reset').addEventListener('click',resetOverview);
  $('#hq-plus').addEventListener('click', () => { overviewActive=false;camera.position.addScaledVector(camera.position.clone().sub(controls.target).normalize(), -2.5); controls.update(); });
  $('#hq-minus').addEventListener('click', () => { overviewActive=false;camera.position.addScaledVector(camera.position.clone().sub(controls.target).normalize(), 2.5); controls.update(); });

  $('#hq-analytics').addEventListener('click', () => window.WalidAdminOps?.officeAnalytics());


  $('#hq-full').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else $('.hq-wrap').requestFullscreen?.().catch(() => {});
  });
  for (const button of root.querySelectorAll('[data-hq-move]')) {
    const keys = { a: 'arrowleft', d: 'arrowright', w: 'arrowup', s: 'arrowdown' };
    button.addEventListener('click', () => canvas.dispatchEvent(new KeyboardEvent('keydown', { key: keys[button.dataset.hqMove], bubbles: true })));
  }

  function updateTasks(rows, available) {
    knownTasks = Boolean(available);
    for (const person of staff.filter(p => p.backendRole)) {
      const role = person.backendRole;
      const entries = [];
      for (const task of knownTasks && Array.isArray(rows) ? rows : []) {
        if (task.role === role) entries.push(task);
        for (const delegation of task.result?.delegations || []) if (delegation.role === role) entries.push(delegation);
      }
      entries.sort((a, b) => String(b.updated_at || b.checked_at || b.started_at || '').localeCompare(String(a.updated_at || a.checked_at || a.started_at || '')));
      person.taskState = entries.find(entry => entry.status === 'running')?.status || entries[0]?.status || 'unknown';
    }
    status.textContent = available ? 'Authenticated task feed · motion is illustrative' : 'Task feed unavailable · motion is illustrative';
    if(selected)root.dataset.hqSelectedTaskState=stateLabel(selected);
    renderAnalytics();
  }
  function setActive(on) {
    if(!on)stopGreeting();
    requestedActive=Boolean(on);
    sceneActive=requestedActive&&!document.hidden;
    if (sceneActive && !loaded) ensureStaffLoaded();
    if (sceneActive) { resize(); lastFrame = 0; lastSample=0; sampleFrames=0; renderCpuMs=0;simulationCpuMs=0;scheduleFrame(); }
  }
  function ensureStaffLoaded() {
    if (loaded || staffLoadPromise) return staffLoadPromise;
    status.textContent = 'Loading CC0 rigged staff and animations…';
    staffLoadPromise = loadStaffSequentially().then(() => {
      loaded = true;
      for (const person of actors) person.group.visible = true;
      delete root.dataset.hqError;const failure=$('#hq-load-error');if(failure)failure.hidden=true;
      root.dataset.hqMeshes=String(avatarStats.meshes);
      root.dataset.hqAvatarTriangles=String(Math.round(avatarStats.triangles));
      root.dataset.hqBaked=String(avatarStats.baked);
      if (qualityMode === 'auto' && !lowHardware) applyQuality('medium');
      if(selected)requestDetail(selected,quality==='high'?'full':'lod');
      status.textContent = '3D staff ready · authenticated tasks shown separately';
      if (sceneActive && !document.hidden) { resize(); lastFrame = 0; scheduleFrame(); }
    }).catch(error => {
      loadError = error?.message || '3D asset load failed';
      root.dataset.hqError=loadError;
      console.error('Office avatar load failed', error);
      status.textContent = '3D staff could not load';
      const failure=$('#hq-load-error'),message=$('#hq-load-message');if(message)message.textContent='3D models could not load. Retry the office.';if(failure)failure.hidden=false;
      canvas.setAttribute('aria-label', 'The WebGL view could not load the rigged staff assets.');
      staffLoadPromise = null;
    });
    return staffLoadPromise;
  }
  function clear() {
    hideStaffTag();exitPortrait();clearDetailRequest();analyticsData = null; knownTasks = false; selected = null;delete root.dataset.hqGreetingRole;delete root.dataset.hqSelectedTaskState;
    updateTasks([], false); setActive(false);
    for(const person of actors){
      standActor(person);person.mixer?.stopAllAction();person.currentAction=null;person.isWalking=false;person.path=[];person.visit=null;person.agenda=[];person.greetingUntil=0;person.socialUntil=0;person.returnAt=0;person.returnRetryAt=0;person.poseDelta=0;person.routine=person.client?'waiting':'working';
      person.group.position.copy(person.home);playClip(person,'idle_breathe',0);
      if(person.officeProp){person.officeProp.removeFromParent();person.officeProp=null;person.officePropKind='';}
    }
    elapsed=0;routineIndex=0;visitArrivals=0;escortTrips=0;groupMeetings=0;lunchBreaks=0;nextGroupMeeting=52;nextLunchBreak=105;focusTween=null;overviewActive=true;fitOverview();
    for(const button of roster.children)button.setAttribute('aria-pressed','false');
  }
  const officeAPI={setAnalytics(value){analyticsData=value||null;renderAnalytics();},active:setActive,setTasks:updateTasks,clear};
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();sceneActive=false;
    root.dataset.hqError='WebGL context lost';
    const panel=$('#hq-load-error'),message=$('#hq-load-message');
    if(message)message.textContent='Graphics connection interrupted. Retry the office.';
    if(panel)panel.hidden=false;
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    delete root.dataset.hqError;
    const panel=$('#hq-load-error');if(panel)panel.hidden=true;
    setActive(requestedActive);
  });
  // Evidence comes directly from a rendered WebGL frame, never a mock image.
  // Only allow capture while the owner has an active visible office.
  canvas.addEventListener('walid-office-capture', event=>{
    if(!sceneActive||document.hidden||!loaded)return;
    renderer.render(scene,camera);
    event.detail?.receive?.(canvas.toDataURL('image/png'));
  });
  window.WalidAdminOpsOfficeBridge = { refreshAnalytics() { renderAnalytics(); } };
  document.addEventListener('visibilitychange',()=>setActive(requestedActive));

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setPixelRatio(renderRatio());renderer.setSize(rect.width, rect.height, false);
    const aspect=rect.width/rect.height,changed=Math.abs(aspect-camera.aspect)>0.005;
    camera.aspect=aspect;camera.updateProjectionMatrix();if(changed&&overviewActive)fitOverview();
    renderAnalytics();
  }
  resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(canvas);
  addEventListener('resize', resize, { passive: true });
  const metricObserver = new MutationObserver(() => { if (analyticsContext) renderAnalytics(); });
  for (const node of [$('#daily'), $('#features'), $('#regions')]) if (node) metricObserver.observe(node, { subtree: true, childList: true, characterData: true });

  // Ambient office activities are deliberately separate from the backend task feed.
  const atRole=id=>actorById.get(id);
  function facePartner(person,id){
    const other=atRole(id);if(!other?.group||other===person)return;
    const delta=other.group.position.clone().sub(person.group.position);
    person.group.rotation.y=Math.atan2(delta.x,delta.z);
    if(!other.isWalking&&!other.greetingUntil&&other.taskState!=='running'){
      other.group.rotation.y=Math.atan2(-delta.x,-delta.z);
      other.routine='talking';other.socialUntil=elapsed+6;
    }
  }
  function scheduleVisit(person,stops){
    if(!person?.group||person.isWalking||person.visit||person.greetingUntil||person.taskState==='running')return false;
    person.agenda=stops.slice();
    return startVisit(person);
  }
  function startVisit(person){
    const stop=person.agenda?.shift();if(!stop)return false;
    person.nextRoutine=stop.activity;
    if(!personWalk(person,stop.to,stop.travel||'walking',stop.wait||6)){person.agenda=[];person.visit=null;return false;}
    person.visit={...stop,wait:stop.wait||6};return true;
  }
  const homeStop=person=>({to:[person.home.x,person.home.z],activity:person.client?'waiting':'working',travel:'returning',wait:2});
  function escortVisitor(client){
    const guard=atRole('guard-1');if(!guard?.group||guard.greetingUntil||guard.taskState==='running')return;
    if(guard.visit||guard.isWalking)return;
    if(scheduleVisit(guard,[{to:[-0.9,13.1],activity:'escorting visitor',wait:2},{to:[-5.4,8.5],activity:'welcoming',partner:'receptionist',wait:4},homeStop(guard)]))escortTrips++;
  }
  function routineStep() {
    const manager=atRole('manager'), secretary=atRole(routineIndex%2?'secretary-1':'secretary-2'), assistant=atRole('cafe-assistant');
    const cycles=[
      [manager,[{to:[-10,-1],activity:'supervising',partner:'monitor',wait:7},{to:[-3,1],activity:'supervising',partner:'security',wait:6}]],
      [secretary,[{to:[4,1.8],activity:'department visit',partner:'code',wait:7},{to:[-11.3,-9.8],activity:'reporting',partner:'manager',wait:8}]],
      [assistant,[{to:[15,6.5],activity:'preparing refreshments',wait:5},{to:[-10,-1],activity:'serving refreshments',partner:'monitor',wait:6},{to:[-11.3,-9.8],activity:'serving refreshments',partner:'manager',wait:5}]],
      [atRole('records'),[{to:[-11,9.8],activity:'checking files',partner:'meeting-host',wait:7}]],
      [manager,[{to:[-11,9.8],activity:'meeting',partner:'meeting-host',wait:10},{to:[12,1.8],activity:'supervising',partner:'mail',wait:6}]],
      [assistant,[{to:[13,10.5],activity:'lunch service',wait:8},{to:[12,1.8],activity:'serving refreshments',partner:'mail',wait:6}]],
      [atRole('developer-2'),[{to:[12,10.5],activity:'resting',partner:'cafe-assistant',wait:9}]],
      [atRole('help-assistant'),[{to:[-4,8.2],activity:'welcoming',partner:'receptionist',wait:6}]],
      [atRole('mail'),[{to:[12.1,0.9],activity:'phone call',wait:9}]],
      [secretary,[{to:[-11.3,-9.8],activity:'reporting',partner:'manager',wait:7}]]
    ];
    const [person,stops]=cycles[routineIndex%cycles.length];if(person)scheduleVisit(person,[...stops,homeStop(person)]);
    // Start several independent departments concurrently, not one visitor every
    // sixteen seconds. Each continues using the same collision-checked agenda.
    if(routineIndex===0){
      if(secretary)scheduleVisit(secretary,[...cycles[1][1],homeStop(secretary)]);
      if(assistant)scheduleVisit(assistant,[...cycles[2][1],homeStop(assistant)]);
      const records=atRole('records');if(records)scheduleVisit(records,[...cycles[3][1],homeStop(records)]);
    }
    const guard=atRole(routineIndex%2?'guard-1':'guard-2');
    if(guard)scheduleVisit(guard,[{to:[routineIndex%2?-5.2:5.2,15.6],activity:'patrolling',wait:5},{to:[routineIndex%2?-1.6:1.6,16.4],activity:'talking',partner:routineIndex%2?'guard-2':'guard-1',wait:6},homeStop(guard)]);
    if(routineIndex%3===0){
      const id=routineIndex%2?'client-1':'client-2',client=atRole(id);
      if(client)scheduleVisit(client,[{to:[0,16.2],activity:'visitor screening',partner:'guard-1',wait:5},{to:[0,13.2],activity:'entering',wait:1},{to:[-4.4,7.8],activity:'speaking with reception',partner:'receptionist',wait:7},{to:[-1.5,9.4],activity:'waiting',wait:8},{to:[-11,9.8],activity:'meeting',partner:'meeting-host',wait:10},{to:[0,13.2],activity:'leaving',wait:1},{to:[0,16.5],activity:'leaving',wait:5},homeStop(client)]);
    }
    routineIndex++;
  }
  function scheduleGroupActivities(){
    const idle=p=>p?.group&&!p.isWalking&&!p.visit&&!p.greetingUntil&&p.taskState!=='running';
    const manager=atRole('manager');
    if(elapsed>=nextGroupMeeting){
      nextGroupMeeting=elapsed+95;
      const members=['monitor','security','code','mail','secretary-1','secretary-2'].map(atRole).filter(idle).slice(0,3);
      if(idle(manager)&&members.length>=2){
        const spots=[[-11,9.8],[-15.3,9.8],[-13.2,10.4],[-10,7.1]];
        let count=0;
        for(const [i,p] of [manager,...members].entries())if(scheduleVisit(p,[{to:spots[i],activity:'meeting',partner:i?'manager':'meeting-host',wait:25},homeStop(p)]))count++;
        if(count>=3)groupMeetings++;
      }
    }
    if(elapsed>=nextLunchBreak){
      nextLunchBreak=elapsed+130;
      const members=['developer-2','qa','records','it-assistant','help-assistant'].map(atRole).filter(idle).slice(0,3);
      const spots=[[12,10.5],[15,10.5],[13,6.5]];
      let count=0;for(const [i,p] of members.entries())if(scheduleVisit(p,[{to:spots[i],activity:'lunch break',partner:'cafe-assistant',wait:18},homeStop(p)]))count++;
      if(count>0)lunchBreaks++;
    }
  }
  function updateRoutines(dt) {
    for (const person of actors) {
      if(person.taskState==='running'&&person.visit){person.visit=null;person.agenda=[];person.isWalking=false;person.nextRoutine='working';}
      if(person.visit?.departAt&&elapsed>=person.visit.departAt&&!person.greetingUntil){person.visit=null;if(!startVisit(person))person.routine=person.client?'waiting':'working';}
      if(person.socialUntil&&elapsed>=person.socialUntil){person.socialUntil=0;if(!person.visit&&!person.greetingUntil)person.routine=person.client?'waiting':'working';}
      if (person.taskState === 'running' && !person.greetingUntil && elapsed > (person.returnRetryAt || 0) && person.group.position.distanceTo(person.home) > 0.7 && (!person.isWalking || person.routine !== 'returning')) { person.nextRoutine = 'working'; person.returnRetryAt=elapsed+5; personWalk(person,[person.home.x,person.home.z],'returning'); }
      if(person.isWalking){const steps=Math.max(1,Math.ceil(dt/0.08));for(let i=0;i<steps&&person.isWalking;i++)moveActor(person,dt/steps);}
      // Distant characters keep their movement and task state but their skeletons
      // are sampled less frequently. Close and selected staff retain full updates.
      person.poseDelta = (person.poseDelta || 0) + dt;
      const distance = camera.position.distanceTo(person.group.position);
      const interval = person === selected || distance < 8 ? 0 : !person.group.visible ? 0.35 : quality === 'low' ? (person.isWalking?0.1:0.25) : distance > 18 ? 0.083 : 0;
      if (person.poseDelta >= interval) {
        if (!person.isWalking) setWorkPose(person);
        person.mixer?.update(Math.min(person.poseDelta, 1));
        applySeatPose(person);
        applyWorkGesture(person);
        syncClothingRig(person);
        syncOfficeProp(person);
        person.poseDelta = 0;
      }
      if (person.greetingUntil && elapsed > person.greetingUntil && !person.isWalking) { person.greetingUntil = 0; if(person.visit&&!person.visit.departAt){const destination=person.visit.to;person.nextRoutine=person.visit.activity;if(!personWalk(person,destination,person.visit.travel||'walking'))person.visit=null;}else{person.routine=person.visit?.activity||(person.client?'waiting':'working');playClip(person,'idle_breathe');} }
      if (person.returnAt && elapsed > person.returnAt && !person.isWalking && person.group.position.distanceTo(person.home) > 0.5) {
        person.returnAt = 0; person.nextRoutine = person.client ? 'waiting' : 'working'; personWalk(person, [person.home.x, person.home.z], 'returning', 8);
      }
      if (!person.isWalking && person.routine === 'talking' && person.actions?.has('idle_look')) playClip(person, 'idle_look');
    }
    const supervisors=[actorById.get('manager'),actorById.get('secretary-1'),actorById.get('secretary-2')].filter(person=>person?.group&&(person.isWalking||['supervising','department visit'].includes(person.routine)));
    for (const person of actors.filter(p=>p.seat&&p.id!=='manager'&&!p.id.startsWith('secretary')&&p.group&&!p.isWalking)) {
      if (supervisors.some(manager => manager.group.position.distanceTo(person.group.position) < 3.2)) {
        if(!person.greetingUntil&&!person.visit&&person.group.position.distanceTo(person.home)<0.6){person.socialUntil=0;person.routine='working';playClip(person,'idle_breathe',0.35);}
      }
    }
    if (!reduceMotion){if(elapsed>5+routineIndex*14)routineStep();scheduleGroupActivities();}
    if (!reduceMotion) {
      for (const client of actors.filter(p => p.client)) {
        if (Math.floor(elapsed / 22) % 3 === 1 && !client.isWalking&&!client.visit&&!client.greetingUntil) { client.routine = 'waiting'; playClip(client, 'idle_look', 0.6); }
      }
    }
  }
  function frame(now) {
    if (!sceneActive || document.hidden) { frameScheduled = false; return; }
    const interval = loaded ? 1000 / profiles[quality].fps : 250;
    const wallDelta = lastFrame ? now - lastFrame : interval;
    if (lastFrame && wallDelta < interval - 2) { scheduleFrame(); return; }
    // Keep simulation time close to wall time even on slow software WebGL.
    // Movement already uses collision-safe substeps; cap long stalls separately.
    const dt = Math.min(1, wallDelta / 1000);
    lastFrame = now; elapsed += dt;
    if (loaded && qualityMode === 'auto' && quality !== 'low' && now - lastQualityChange > 3000) {
      slowFrames = wallDelta > 75 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 8) applyQuality('low');
    }
    if (focusTween) {
      focusTween.time += dt;
      const t = clamp(focusTween.time / focusTween.duration, 0, 1);
      const eased = t * t * (3 - 2 * t);
      controls.target.lerpVectors(focusTween.start, focusTween.end, eased);
      camera.position.lerpVectors(focusTween.cameraStart,focusTween.cameraEnd,eased);
      if (t >= 1){focusTween=null;root.dataset.hqCameraSettled='true';}
    }
    const simulationStart=performance.now();
    if (loaded) updateRoutines(dt);
    controls.update();
    simulationCpuMs+=performance.now()-simulationStart;
    // Cull whole actors against the camera's view, using a conservative sphere
    // instead of potentially incorrect individual skinned-mesh bounds.
    if(loaded){
      camera.updateMatrixWorld(); viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      viewFrustum.setFromProjectionMatrix(viewMatrix);
      camera.getWorldDirection(viewDirection);
      const focalPixels=renderer.domElement.height/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)));
      hiddenMicroMeshes=0;visibleActors=0;
      let nearCandidate=null,nearPixels=0;
      for(const person of actors){
        viewSphere.center.copy(person.group.position);viewSphere.center.y+=1;
        person.group.visible=viewFrustum.intersectsSphere(viewSphere);
        if(!person.group.visible)continue;
        visibleActors++;
        const depth=Math.max(0.1,viewOffset.copy(viewSphere.center).sub(camera.position).dot(viewDirection));
        const heightPixels=1.85*focalPixels/depth;
        const close=person===selected||quality==='high'||heightPixels>=80;
        for(const mesh of person.microMeshes||[]){mesh.visible=close;if(!close)hiddenMicroMeshes++;}
        if(person.contactShadow)person.contactShadow.visible=quality!=='high'&&heightPixels>=12;

        if(heightPixels>=(person===detailActor?65:95)&&heightPixels>nearPixels){nearCandidate=person;nearPixels=heightPixels;}
      }
      if(!selected&&!focusTween&&!portraitActor&&now-lastNearCheck>900){
        lastNearCheck=now;
        if(nearCandidate)requestDetail(nearCandidate,'lod');else if(detailActor||detailRequest)clearDetailRequest();
      }
    }
    const renderStart=performance.now();
    try{renderer.render(scene,camera);}catch(error){sceneActive=false;root.dataset.hqError=String(error?.message||error).slice(0,220);const panel=$('#hq-load-error'),message=$('#hq-load-message');if(message)message.textContent='3D rendering interrupted. Retry the office.';if(panel)panel.hidden=false;return;}
    renderCpuMs+=performance.now()-renderStart;
    frameCount++; sampleFrames++;
    if (!lastSample) lastSample = now;
    if (now - lastSample >= 2000) {
      const measuredFps=1000*sampleFrames/(now-lastSample);
      root.dataset.hqFps=measuredFps.toFixed(1);
      root.dataset.hqPixelRatio=renderer.getPixelRatio().toFixed(2);
      root.dataset.hqGpuGeometries=String(renderer.info.memory.geometries);
      root.dataset.hqGpuTextures=String(renderer.info.memory.textures);
      root.dataset.hqVisibleActors=String(visibleActors);
      root.dataset.hqHiddenMicroMeshes=String(hiddenMicroMeshes);
      root.dataset.hqRenderCpuMs=(renderCpuMs/Math.max(1,sampleFrames)).toFixed(1);
      root.dataset.hqSimulationCpuMs=(simulationCpuMs/Math.max(1,sampleFrames)).toFixed(1);
      renderCpuMs=0;simulationCpuMs=0;
      root.dataset.hqDrawCalls = String(renderer.info.render.calls);
      root.dataset.hqTriangles = String(renderer.info.render.triangles);
      root.dataset.hqFrames = String(frameCount);
      root.dataset.hqWalking = String(actors.filter(p=>p.isWalking).length);
      root.dataset.hqDepartments=String(departmentMeshes.length);
      root.dataset.hqStaticCollisions=String(actors.filter(p=>staticCollision(p.group.position.x,p.group.position.z)).length);
      root.dataset.hqRoutineCycles=String(routineIndex);
      root.dataset.hqActiveVisits=String(actors.filter(p=>p.visit).length);
      root.dataset.hqSeated=String(actors.filter(p=>p.seated).length);
      root.dataset.hqHeldProps=String(actors.filter(p=>p.officeProp?.visible).length);
      root.dataset.hqActiveProps=String(actors.filter(p=>p.officePropKind).length);
      root.dataset.hqVisitArrivals=String(visitArrivals);
      root.dataset.hqEscortTrips=String(escortTrips);root.dataset.hqGroupMeetings=String(groupMeetings);root.dataset.hqLunchBreaks=String(lunchBreaks);
      root.dataset.hqSelectedStanding=String(Boolean(selected&&!selected.seated));
      root.dataset.hqStaffBoards=String(actors.filter(p=>p.label?.parent).length);
      const seatedHands=actors.filter(p=>p.seated&&p.deskHandError!==null&&p.deskHandError!==undefined);
      root.dataset.hqDeskHands=String(seatedHands.length);root.dataset.hqDeskHandError=String(Math.max(0,...seatedHands.map(p=>p.deskHandError)).toFixed(3));root.dataset.hqDeskHandMinY=String(Math.min(10,...seatedHands.map(p=>p.deskHandHeight)).toFixed(3));root.dataset.hqWorkstationScreens=String(monitorMaterials.size);root.dataset.hqFemaleFormal=String(actors.filter(p=>p.outfit==='female-formal').length);root.dataset.hqWardrobeLining=String(actors.filter(p=>p.waistLining).length);root.dataset.hqBrokenTraditional=String(actors.filter(p=>p.group.getObjectByName('Cloth_dupatta')).length);
      lastSample=now;sampleFrames=0;
    }
    const second=Math.floor(elapsed);
    if (second !== clockSecond && second % 4 === 0) { clockSecond=second; $('#hq-clock').textContent = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date()) + ' · Dhaka'; }
    scheduleFrame();
  }
  function scheduleFrame() { if (frameScheduled) return; frameScheduled = true; requestAnimationFrame(time => { frameScheduled = false; frame(time); }); }

  buildRoster(); buildEnvironment(); buildFurniture(); addRoomLighting(); makeAnalyticsScreen(); optimizeStaticScene(); addQualityControl(); applyQuality('low');
  root.dataset.hqLoaded = '0';
  status.textContent = 'Office scene ready · staff load when opened';
  async function loadStaffSequentially() {
    const source = await loadAsset('base_body_anim','crowd');
    root.dataset.hqSkeletonsBefore='0';root.dataset.hqSkeletonsAfter='0';
    root.dataset.hqAssetDetail='crowd';
    root.dataset.hqClips=source.animations.map(clip=>clip.name).join(',');
    // Leave the event loop free between avatars, and do not trigger a separate
    // expensive full-scene render for every attachment.
    for (const [index, person] of staff.entries()) {
      if (person.group) continue;
      person.seed = index + 1;
      while(!sceneActive)await new Promise(resolve=>setTimeout(resolve,250));
      await new Promise(resolve => setTimeout(resolve, 32));
      await fitAvatar(person, source);
      root.dataset.hqLoaded = String(actors.length);
      if (selected === person) choose(person, false);
      status.textContent = `Loading rigged staff ${actors.length}/${staff.length}…`;
    }
  }
  resize();fitOverview();renderAnalytics();
  if (!window.WebGLRenderingContext) status.textContent = 'WebGL is not available in this browser.';
  window.WalidOffice3D=officeAPI;
})();
