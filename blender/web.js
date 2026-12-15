// ===============================================================================================================
// blender/web.js — Three.js Interactive Viewer & Gesture Effect Engine for christmas_tree.glb
// Features:
//   - Dynamic dual-layer snowfall (no static snow dots; stars kept strictly high-altitude with twinkle)
//   - Per-island ornament/bulb explosion, festive aura color themes, snowstorm swirl, star focus & hand steering
//   - UnrealBloomPass golden HDR glow + OrbitControls low-angle slow circular orbit
// ===============================================================================================================

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { getPageMusic } from '../christmas-music.js?v=20261215b';

const MODEL_PATH = './blender/christmas_tree.glb';

const isAdminMode = document.body?.dataset?.adminMode === 'true';
const params = isAdminMode ? new URLSearchParams(location.search) : null;
const isStillMode = Boolean(params?.has('still'));
const angleParam = params?.get('angle') || null;
const introParam = params?.has('intro') ? THREE.MathUtils.clamp(Number(params.get('intro')) || 0, 0, 1) : null;

const canvas = document.getElementById('blender-canvas');
const hudStatus = document.getElementById('hud-status');
const btnReplay = document.getElementById('btn-replay');
const btnSpin = document.getElementById('btn-spin');
const btnBloom = document.getElementById('btn-bloom');
const btnLights = document.getElementById('btn-lights');
const btnReset = document.getElementById('btn-reset');
const pageMusic = getPageMusic();

// --- Renderer (Resilient Mobile & Desktop WebGL Setup) ---
const isCompactDevice = window.innerWidth <= 780;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  window.dispatchEvent(new CustomEvent('christmas:load-error', {
    detail: { message: '当前设备或浏览器暂不支持 3D WebGL，建议切换极速字符版' },
  }));
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCompactDevice ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// --- Scene & Snowy Night Sky Atmosphere ---
const scene = new THREE.Scene();
scene.background = new THREE.Color('#061028');
scene.fog = new THREE.FogExp2('#071330', 0.032);

try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.36;
  pmrem.dispose();
} catch {
  // Proceed gracefully without PMREM IBL on restricted mobile WebGL drivers
}

// --- Low-Angle Hero Camera ---
const DEFAULT_CAM_POS = new THREE.Vector3(1.18, 0.48, 6.05);
const DEFAULT_TARGET = new THREE.Vector3(0.04, 1.64, 0.0);

function getResponsiveFov() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  return aspect < 0.72 ? THREE.MathUtils.clamp(42 + (0.72 - aspect) * 44, 42, 55) : 42;
}

function getHeroCamPos() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  if (aspect >= 0.72) return DEFAULT_CAM_POS.clone();
  const pull = THREE.MathUtils.clamp(0.68 / Math.max(aspect, 0.44), 1.0, 1.15);
  return new THREE.Vector3(
    DEFAULT_CAM_POS.x * pull,
    0.58,
    DEFAULT_CAM_POS.z * pull,
  );
}

const camera = new THREE.PerspectiveCamera(getResponsiveFov(), window.innerWidth / window.innerHeight, 0.1, 160);
if (angleParam === 'side') {
  camera.position.set(5.95, 0.56, 1.45);
} else {
  camera.position.copy(getHeroCamPos());
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(DEFAULT_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.enablePan = false;
controls.minDistance = 2.6;
controls.maxDistance = 9.2;
controls.minPolarAngle = 0.38;
controls.maxPolarAngle = Math.PI * 0.515;
controls.autoRotate = isAdminMode ? (!isStillMode && angleParam !== 'side') : false;
controls.autoRotateSpeed = 0.55;
controls.update();

// --- Postprocessing Bloom (with Direct-Render Fallback for Restricted Mobile GPUs) ---
let composer = null;
let bloomPass = null;
try {
  composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.54, // strength
    0.50, // radius
    1.15, // HDR threshold > 1.0 so snow & snowman stay crisp
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
} catch {
  composer = null;
  bloomPass = null;
}

// --- Lighting ---
const hemi = new THREE.HemisphereLight('#789be0', '#162244', 0.44);
scene.add(hemi);

const moonKey = new THREE.DirectionalLight('#b9d2ff', 1.38);
moonKey.position.set(-6.5, 9.5, 7.2);
moonKey.castShadow = true;
const shadowRes = isCompactDevice ? 1024 : 2048;
moonKey.shadow.mapSize.set(shadowRes, shadowRes);
moonKey.shadow.camera.near = 1;
moonKey.shadow.camera.far = 32;
moonKey.shadow.camera.left = -8;
moonKey.shadow.camera.right = 8;
moonKey.shadow.camera.top = 8;
moonKey.shadow.camera.bottom = -8;
moonKey.shadow.bias = -0.0006;
scene.add(moonKey);

const coolRim = new THREE.DirectionalLight('#6f9bf5', 0.95);
coolRim.position.set(2.0, 6.0, -8.5);
scene.add(coolRim);

const treeWarmMid = new THREE.PointLight('#ffb74d', 2.6, 6.5, 1.8);
treeWarmMid.position.set(0, 1.55, 0);
scene.add(treeWarmMid);

const treeWarmLow = new THREE.PointLight('#ffaa38', 1.5, 4.4, 1.8);
treeWarmLow.position.set(0.35, 0.78, 0.65);
scene.add(treeWarmLow);

const starGlowLight = new THREE.PointLight('#ffd66b', 1.9, 4.8, 1.8);
starGlowLight.position.set(0, 3.42, 0.15);
scene.add(starGlowLight);

// --- Deterministic RNG ---
function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let starPointsMat = null;

// --- Snowy Night Forest Background ---
function buildSnowyNightForest() {
  const forestGroup = new THREE.Group();
  const rnd = createRng(2026);

  const groundGeo = new THREE.CircleGeometry(56, 72);
  groundGeo.rotateX(-Math.PI / 2);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 3.0) {
      const t = Math.min(1, (r - 3.0) / 14.0);
      const hill = (0.35 * Math.sin(x * 0.24) * Math.cos(z * 0.21) + 0.45 * (r / 40.0)) * t;
      pos.setY(i, Math.max(-0.04, hill - 0.02));
    } else {
      pos.setY(i, -0.015);
    }
  }
  groundGeo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({
    color: '#9db5d8',
    roughness: 0.90,
    metalness: 0.0,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  forestGroup.add(groundMesh);

  const pineDarkMat = new THREE.MeshStandardMaterial({ color: '#102b3a', roughness: 0.86 });
  const pineMidMat = new THREE.MeshStandardMaterial({ color: '#163c4a', roughness: 0.84 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#382417', roughness: 0.92 });
  const snowCapMat = new THREE.MeshStandardMaterial({ color: '#bfd2ea', roughness: 0.84 });

  for (let i = 0; i < 64; i++) {
    const ring = i < 24 ? 0 : 1;
    const baseAng = (i / (ring === 0 ? 24 : 40)) * Math.PI * 2 + rnd() * 0.18;
    const dist = ring === 0 ? 9.8 + rnd() * 4.4 : 14.5 + rnd() * 12.0;
    const x = Math.cos(baseAng) * dist;
    const z = Math.sin(baseAng) * dist;
    const hScale = (ring === 0 ? 0.85 : 1.05) + rnd() * 0.85;

    const tree = new THREE.Group();
    tree.position.set(x, 0, z);
    tree.rotation.y = rnd() * Math.PI * 2;

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * hScale, 0.16 * hScale, 0.7 * hScale, 7), trunkMat);
    trunk.position.y = 0.35 * hScale;
    tree.add(trunk);

    for (let t = 0; t < 4; t++) {
      const rCone = (1.15 - t * 0.21) * hScale;
      const hCone = (1.45 - t * 0.18) * hScale;
      const yCone = (0.95 + t * 0.72) * hScale;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(rCone, hCone, 9),
        t % 2 === 0 ? pineDarkMat : pineMidMat,
      );
      cone.position.y = yCone;
      cone.castShadow = ring === 0;
      cone.receiveShadow = true;
      tree.add(cone);

      if (t >= 1) {
        const cap = new THREE.Mesh(new THREE.ConeGeometry(rCone * 0.66, hCone * 0.42, 9), snowCapMat);
        cap.position.y = yCone + hCone * 0.29;
        tree.add(cap);
      }
    }
    forestGroup.add(tree);
  }

  // Night-sky moonlit disc clear of top-left HUD bar
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.25, 24, 24),
    new THREE.MeshBasicMaterial({ color: '#ffefb8', fog: false }),
  );
  moonMesh.position.set(-10.5, 10.6, -26);
  forestGroup.add(moonMesh);

  // High-sky stars strictly above treeline (never confused with low static snow dots)
  const starCount = 260;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = rnd() * Math.PI * 2;
    const phi = rnd() * Math.PI * 0.27; // upper night sky dome only
    const rad = 48 + rnd() * 14;
    starPos[i * 3] = Math.cos(theta) * Math.sin(phi) * rad;
    starPos[i * 3 + 1] = Math.cos(phi) * rad + 5.0;
    starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * rad;
    const tint = rnd();
    starCol[i * 3] = tint > 0.7 ? 1.0 : 0.84;
    starCol[i * 3 + 1] = tint > 0.7 ? 0.92 : 0.90;
    starCol[i * 3 + 2] = 1.0;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
  starPointsMat = new THREE.PointsMaterial({
    size: 0.16,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    fog: false,
  });
  const starPoints = new THREE.Points(starGeo, starPointsMat);
  forestGroup.add(starPoints);

  scene.add(forestGroup);
}
buildSnowyNightForest();

// --- Dynamic Dual-Layer Falling Snowflakes + Wish Sparkles ---
function makeFlakeTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(240,248,255,0.92)');
  gr.addColorStop(0.7, 'rgba(210,232,255,0.35)');
  gr.addColorStop(1, 'rgba(200,224,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const flakeTex = makeFlakeTexture();

function createSnowLayer({ count, spanX, spanZ, maxY, minSpeed, maxSpeed, size, opacity, seed }) {
  const rnd = createRng(seed);
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  const phase = new Float32Array(count);
  const drift = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (rnd() - 0.5) * spanX;
    pos[i * 3 + 1] = rnd() * maxY;
    pos[i * 3 + 2] = (rnd() - 0.5) * spanZ;
    speed[i] = minSpeed + rnd() * (maxSpeed - minSpeed);
    phase[i] = rnd() * Math.PI * 2;
    drift[i] = 0.35 + rnd() * 0.55;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size,
    map: flakeTex,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  return { count, spanX, spanZ, maxY, pos, speed, phase, drift, geo, mat, points };
}

const snowLayers = [
  createSnowLayer({ count: 520, spanX: 18, spanZ: 18, maxY: 10.5, minSpeed: 1.25, maxSpeed: 2.25, size: 0.17, opacity: 0.92, seed: 991 }),
  createSnowLayer({ count: 680, spanX: 30, spanZ: 30, maxY: 12.0, minSpeed: 0.85, maxSpeed: 1.65, size: 0.11, opacity: 0.72, seed: 1207 }),
];

// Rising golden wish sparkles triggered by hand gestures / debug keys
const wishCount = 220;
const wishPos = new Float32Array(wishCount * 3);
const wishVel = new Float32Array(wishCount * 3);
const wishAge = new Float32Array(wishCount);
const wishRnd = createRng(777);
for (let i = 0; i < wishCount; i++) {
  wishAge[i] = -1; // inactive until burst/loop
  wishPos[i * 3 + 1] = -20;
}
const wishGeo = new THREE.BufferGeometry();
wishGeo.setAttribute('position', new THREE.BufferAttribute(wishPos, 3));
const wishMat = new THREE.PointsMaterial({
  size: 0.16,
  color: '#ffd966',
  map: flakeTex,
  transparent: true,
  opacity: 0.95,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const wishField = new THREE.Points(wishGeo, wishMat);
wishField.frustumCulled = false;
scene.add(wishField);

function spawnWishBurst(amount = 80, warmHex = '#ffd966') {
  wishMat.color.set(warmHex);
  let spawned = 0;
  for (let i = 0; i < wishCount && spawned < amount; i++) {
    if (wishAge[i] >= 0 && wishAge[i] < 1.2) continue;
    const ang = wishRnd() * Math.PI * 2;
    const rad = 0.25 + wishRnd() * 1.35;
    wishPos[i * 3] = Math.cos(ang) * rad;
    wishPos[i * 3 + 1] = 0.35 + wishRnd() * 2.2;
    wishPos[i * 3 + 2] = Math.sin(ang) * rad;
    wishVel[i * 3] = Math.cos(ang) * (0.35 + wishRnd() * 0.75);
    wishVel[i * 3 + 1] = 1.2 + wishRnd() * 1.9;
    wishVel[i * 3 + 2] = Math.sin(ang) * (0.35 + wishRnd() * 0.75);
    wishAge[i] = 0;
    spawned++;
  }
}

function spawnStripTipSpark(x, y, z, warmHex = '#ffd966') {
  wishMat.color.set(warmHex);
  for (let i = 0; i < wishCount; i++) {
    if (wishAge[i] >= 0 && wishAge[i] < 1.6) continue;
    wishPos[i * 3] = x + (wishRnd() - 0.5) * 0.08;
    wishPos[i * 3 + 1] = y + (wishRnd() - 0.5) * 0.06;
    wishPos[i * 3 + 2] = z + (wishRnd() - 0.5) * 0.08;
    wishVel[i * 3] = (wishRnd() - 0.5) * 0.65;
    wishVel[i * 3 + 1] = 0.25 + wishRnd() * 0.75;
    wishVel[i * 3 + 2] = (wishRnd() - 0.5) * 0.65;
    wishAge[i] = 0.45;
    break;
  }
}

// --- Per-Island Geometry Explosion Helper for Blender GLB Meshes ---
class DisjointSet {
  constructor(n) {
    this.p = new Int32Array(n);
    for (let i = 0; i < n; i++) this.p[i] = i;
  }
  find(x) {
    while (this.p[x] !== x) {
      this.p[x] = this.p[this.p[x]];
      x = this.p[x];
    }
    return x;
  }
  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.p[rb] = ra;
  }
}

function registerExplodableIslands(mesh, radiusBoost = 1.0) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const n = pos.count;
  const rest = new Float32Array(pos.array);
  const dirs = new Float32Array(n * 3);
  const angles = new Float32Array(n);

  // Weld vertices quantized to 2mm so disconnected spheres become clean intact islands
  const map = new Map();
  const rep = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(rest[i * 3] * 500)},${Math.round(rest[i * 3 + 1] * 500)},${Math.round(rest[i * 3 + 2] * 500)}`;
    const prev = map.get(key);
    if (prev !== undefined) {
      rep[i] = prev;
    } else {
      map.set(key, i);
      rep[i] = i;
    }
  }

  const ds = new DisjointSet(n);
  const idx = geo.index;
  const triCount = idx ? idx.count : n;
  for (let t = 0; t < triCount; t += 3) {
    const a = rep[idx ? idx.getX(t) : t];
    const b = rep[idx ? idx.getX(t + 1) : t + 1];
    const c = rep[idx ? idx.getX(t + 2) : t + 2];
    ds.union(a, b);
    ds.union(a, c);
  }

  // Compute centroid per connected island
  const acc = new Map();
  for (let i = 0; i < n; i++) {
    const root = ds.find(rep[i]);
    let rec = acc.get(root);
    if (!rec) {
      rec = { sx: 0, sy: 0, sz: 0, cnt: 0 };
      acc.set(root, rec);
    }
    rec.sx += rest[i * 3];
    rec.sy += rest[i * 3 + 1];
    rec.sz += rest[i * 3 + 2];
    rec.cnt++;
  }

  for (let i = 0; i < n; i++) {
    const root = ds.find(rep[i]);
    const rec = acc.get(root);
    const cx = rec.sx / rec.cnt;
    const cy = rec.sy / rec.cnt;
    const cz = rec.sz / rec.cnt;
    const horiz = Math.hypot(cx, cz) || 0.001;
    const nx = cx / horiz;
    const nz = cz / horiz;
    const burst = (1.15 + Math.max(0, 2.2 - cy * 0.45) * 0.45) * radiusBoost;
    dirs[i * 3] = nx * burst;
    dirs[i * 3 + 1] = (cy - 1.2) * 0.42 + 0.35;
    dirs[i * 3 + 2] = nz * burst;
    angles[i] = Math.atan2(cz, cx);
  }

  return { mesh, posAttr: pos, rest, dirs, angles, mode: 'island' };
}

function registerRadialBreatheMesh(mesh, scale = 0.55) {
  const pos = mesh.geometry.attributes.position;
  const n = pos.count;
  const rest = new Float32Array(pos.array);
  const dirs = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = rest[i * 3];
    const y = rest[i * 3 + 1];
    const z = rest[i * 3 + 2];
    dirs[i * 3] = x * scale;
    dirs[i * 3 + 1] = Math.max(0, y - 0.5) * 0.16 * scale;
    dirs[i * 3 + 2] = z * scale;
  }
  return { mesh, posAttr: pos, rest, dirs, angles: null, mode: 'breathe' };
}

// --- Color Themes for Victory Gesture / [3] ---
const AURA_THEMES = [
  { name: '暖金圣诞', bulb: '#ffba42', star: '#ffd052', point: '#ffb74d', sky: '#061028', fog: '#071330' },
  { name: '极光冰蓝', bulb: '#5ce6ff', star: '#9af2ff', point: '#5ed9ff', sky: '#04142b', fog: '#061a38' },
  { name: '星夜绯红', bulb: '#ff5277', star: '#ffe072', point: '#ff5d7d', sky: '#140822', fog: '#190b2a' },
  { name: '梦幻紫晶', bulb: '#d178ff', star: '#ffe688', point: '#cc75ff', sky: '#0e0826', fog: '#140d33' },
];

// --- Scene & Gesture FX State ---
const fxState = {
  targetSpread: 0,
  spread: 0,
  spreadVel: 0,
  themeIndex: 0,
  snowSpeedMul: 1.0,
  targetSnowMul: 1.0,
  starFocus: 0,
  targetStarFocus: 0,
  handYawVel: 0,
  bloomBaseStrength: 0.54,
  orbitSpeedBase: 0.55,
  lightsOn: true,
  bloomOn: true,
  activeEffectLabel: '自然微旋',
  stripDir: 1,
  stripActionMode: 'add',
  stripProgress: 0,
  targetStripProgress: 0,
  heartActive: false,
  heartProgress: 0,
  targetHeartProgress: 0,
};

// --- 3D Top-to-Bottom Spiral Light Strip Envelope (Matches Blender TREE_TIERS) ---
const TREE_TIERS = [
  [0.44, 1.34, 1.32],
  [0.92, 1.82, 1.10],
  [1.38, 2.28, 0.87],
  [1.86, 2.74, 0.64],
  [2.34, 3.18, 0.42],
];

function outerTreeRadiusAtY(y) {
  let maxR = 0.06;
  for (const [y0, y1, r0] of TREE_TIERS) {
    if (y >= y0 && y <= y1) {
      const r = r0 * ((y1 - y) / (y1 - y0));
      if (r > maxR) maxR = r;
    }
  }
  return maxR + 0.065;
}

const STRIP_Y_TOP = 3.14;
const STRIP_Y_BOT = 0.48;
const STRIP_TURNS = 7.5;
const STRIP_TUBE_SEGS = 360;
const STRIP_RADIAL_SEGS = 6;
const STRIP_INDICES_PER_SEG = STRIP_RADIAL_SEGS * 6;
const STRIP_LED_COUNT = 150;

const stripGroup = new THREE.Group();
scene.add(stripGroup);

const stripTubeMat = new THREE.MeshStandardMaterial({
  color: '#fff1b8',
  emissive: '#ffcf54',
  emissiveIntensity: 4.3,
  roughness: 0.25,
  metalness: 0.05,
});

const stripLedMat = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  emissive: '#ffe07d',
  emissiveIntensity: 5.4,
  roughness: 0.15,
  metalness: 0.0,
});

function createLightStripSide(dir) {
  const pts = [];
  const sampleCount = 180;
  for (let i = 0; i <= sampleCount; i++) {
    const u = i / sampleCount;
    const y = THREE.MathUtils.lerp(STRIP_Y_TOP, STRIP_Y_BOT, u);
    const r = outerTreeRadiusAtY(y) + 0.015 * Math.sin(u * Math.PI * STRIP_TURNS * 2.0);
    const theta = dir * u * STRIP_TURNS * Math.PI * 2.0;
    pts.push(new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);

  const tubeGeo = new THREE.TubeGeometry(curve, STRIP_TUBE_SEGS, 0.012, STRIP_RADIAL_SEGS, false);
  tubeGeo.setDrawRange(0, 0);
  const tubeMesh = new THREE.Mesh(tubeGeo, stripTubeMat);
  tubeMesh.frustumCulled = false;

  const bulbGeo = new THREE.SphereGeometry(0.024, 10, 8);
  const ledMesh = new THREE.InstancedMesh(bulbGeo, stripLedMat, STRIP_LED_COUNT);
  const dummy = new THREE.Object3D();
  for (let k = 0; k < STRIP_LED_COUNT; k++) {
    const u = (k + 0.5) / STRIP_LED_COUNT;
    const p = curve.getPointAt(u);
    dummy.position.copy(p);
    dummy.scale.setScalar(k % 3 === 0 ? 1.18 : 0.92);
    dummy.updateMatrix();
    ledMesh.setMatrixAt(k, dummy.matrix);
  }
  ledMesh.instanceMatrix.needsUpdate = true;
  ledMesh.count = 0;
  ledMesh.frustumCulled = false;

  const sideGroup = new THREE.Group();
  sideGroup.visible = false;
  sideGroup.add(tubeMesh);
  sideGroup.add(ledMesh);
  stripGroup.add(sideGroup);

  return { dir, curve, tubeGeo, ledMesh, sideGroup };
}

const spiralStrip = createLightStripSide(1);

const stripTipOrb = new THREE.Mesh(
  new THREE.SphereGeometry(0.055, 16, 12),
  new THREE.MeshBasicMaterial({ color: '#fff3a8', toneMapped: false }),
);
stripTipOrb.visible = false;
stripGroup.add(stripTipOrb);

const stripTipLight = new THREE.PointLight('#ffd66b', 0, 2.8, 1.8);
stripGroup.add(stripTipLight);

function syncSpiralStripVisuals(elapsed = 0) {
  const p = THREE.MathUtils.clamp(fxState.stripProgress, 0, 1);
  const visible = p > 0.004;
  spiralStrip.sideGroup.visible = visible;
  if (visible) {
    const segs = Math.max(1, Math.floor(p * STRIP_TUBE_SEGS));
    spiralStrip.tubeGeo.setDrawRange(0, segs * STRIP_INDICES_PER_SEG);
    spiralStrip.ledMesh.count = Math.floor(p * STRIP_LED_COUNT);
  }

  const showTip = p > 0.008 && p < 0.992 && fxState.lightsOn;
  stripTipOrb.visible = showTip;
  if (showTip) {
    const tipPt = spiralStrip.curve.getPointAt(p);
    stripTipOrb.position.copy(tipPt);
    const pulse = 0.9 + 0.25 * Math.sin(elapsed * 16.0);
    stripTipOrb.scale.setScalar(pulse);
    stripTipLight.position.copy(tipPt);
    stripTipLight.intensity = 2.6;
  } else {
    stripTipLight.intensity = 0;
  }

  const radialExpand = 1.0 + fxState.spread * 0.44;
  stripGroup.scale.set(radialExpand, 1.0, radialExpand);
}

// =============================================================================
// Floating 3D Crystal Heart Lanterns (Triggered by C-Heart Gesture / hand_heart.json / [9])
// =============================================================================
function evalHeartXY(t) {
  const s = Math.sin(t);
  const x = s * s * s;
  const y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16 + 0.14;
  return [x, y];
}

function createBeveledHeartGeometry() {
  const pts = [];
  const segs = 56;
  for (let i = 0; i < segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    const [hx, hy] = evalHeartXY(t);
    pts.push(new THREE.Vector2(hx * 0.5, hy * 0.5));
  }
  const shape = new THREE.Shape(pts);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.055,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geo.center();
  return geo;
}

const heartLanternsGroup = new THREE.Group();
heartLanternsGroup.visible = false;
scene.add(heartLanternsGroup);

const beveledHeartGeo = createBeveledHeartGeometry();
const HL_COUNT = 36;
const hlRnd = createRng(20261214);
const hlMat = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  emissive: '#ff4284',
  emissiveIntensity: 3.1,
  roughness: 0.16,
  metalness: 0.12,
});
const hlMesh = new THREE.InstancedMesh(beveledHeartGeo, hlMat, HL_COUNT);
hlMesh.frustumCulled = false;
const hlMeta = [];
const hlPalette = [new THREE.Color('#ff2e73'), new THREE.Color('#ff7eb6'), new THREE.Color('#ffd075')];
for (let i = 0; i < HL_COUNT; i++) {
  hlMesh.setColorAt(i, hlPalette[i % hlPalette.length]);
  hlMeta.push({
    angle0: (i / HL_COUNT) * Math.PI * 2 * 2.5 + hlRnd() * 0.4,
    yBase: 0.6 + (i / HL_COUNT) * 2.65,
    rad: 1.15 + (1 - i / HL_COUNT) * 0.55 + (hlRnd() - 0.5) * 0.25,
    scale: 0.11 + hlRnd() * 0.09,
    spinSpeed: 0.65 + hlRnd() * 0.65,
    riseSpeed: 0.16 + hlRnd() * 0.12,
    phase: hlRnd() * Math.PI * 2,
  });
}
if (hlMesh.instanceColor) hlMesh.instanceColor.needsUpdate = true;
heartLanternsGroup.add(hlMesh);

const heartDummy = new THREE.Object3D();

function syncHeartVisuals(elapsed = 0) {
  const p = THREE.MathUtils.clamp(fxState.heartProgress, 0, 1);
  if (p <= 0.004) {
    heartLanternsGroup.visible = false;
    return;
  }
  heartLanternsGroup.visible = true;
  const ease = 1 - Math.pow(1 - p, 3);
  for (let i = 0; i < HL_COUNT; i++) {
    const m = hlMeta[i];
    const stagger = THREE.MathUtils.clamp((ease - (i / HL_COUNT) * 0.45) / 0.55, 0, 1);
    const y = 0.55 + ((m.yBase - 0.55 + elapsed * m.riseSpeed) % 2.85);
    const a = m.angle0 + elapsed * 0.28;
    heartDummy.position.set(Math.cos(a) * m.rad, y, Math.sin(a) * m.rad);
    heartDummy.rotation.set(Math.sin(elapsed * 1.4 + m.phase) * 0.15, a + elapsed * m.spinSpeed, 0);
    heartDummy.scale.setScalar(m.scale * stagger * (0.94 + 0.08 * Math.sin(elapsed * 3.0 + m.phase)));
    heartDummy.updateMatrix();
    hlMesh.setMatrixAt(i, heartDummy.matrix);
  }
  hlMesh.instanceMatrix.needsUpdate = true;
  hlMat.emissiveIntensity = fxState.lightsOn ? 3.1 : 0.2;
}

let bulbMaterials = [];
let starMaterials = [];
let starGroup = null;
let giftTransforms = [];
let explodableParts = [];
let loadedRoot = null;

// --- 3D Choreography Entrance Animation State (~2.85s Spiral Rise, Lights Ignition & Hero Glide) ---
const INTRO_CAM_START = new THREE.Vector3(2.45, 2.25, 9.2);
const INTRO_TARGET_START = new THREE.Vector3(0.0, 1.38, 0.0);
const introItems = [];
const introState = {
  active: !isStillMode && introParam === null && angleParam !== 'side',
  elapsed: 0,
  duration: 2.85,
  progress: isStillMode || angleParam === 'side' ? 1 : (introParam ?? 0),
  lightIntensityMul: isStillMode || angleParam === 'side' ? 1 : 0,
  starBurstFired: false,
  cameraYielded: false,
};

controls.addEventListener('start', () => {
  introState.cameraYielded = true;
});

function easeOutCubic(u) {
  const c = THREE.MathUtils.clamp(u, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(u, s = 1.65) {
  const c = THREE.MathUtils.clamp(u, 0, 1);
  return 1 + (s + 1) * Math.pow(c - 1, 3) + s * Math.pow(c - 1, 2);
}

function applyIntroAtProgress(p01) {
  const p = THREE.MathUtils.clamp(p01, 0, 1);
  const tSec = p * introState.duration;

  for (const item of introItems) {
    const u = THREE.MathUtils.clamp((tSec - item.delay) / item.dur, 0, 1);
    const { obj, kind, basePos, baseRotY, baseScale } = item;

    if (kind === 'treeBase' || kind === 'treeCanopy') {
      const s = Math.max(0.01, easeOutBack(u, 1.3));
      const xz = 0.22 + 0.78 * s;
      const y = 0.03 + 0.97 * s;
      const spin = Math.pow(1 - easeOutCubic(u), 2) * (kind === 'treeCanopy' ? 2.6 : 1.8);
      obj.scale.set(baseScale.x * xz, baseScale.y * y, baseScale.z * xz);
      obj.rotation.y = baseRotY + spin;
    } else if (kind === 'ornaments') {
      const s = u <= 0 ? 0.001 : Math.max(0.001, easeOutBack(u, 1.75));
      obj.scale.set(baseScale.x * s, baseScale.y * s, baseScale.z * s);
      obj.rotation.y = baseRotY + Math.pow(1 - easeOutCubic(u), 2) * 1.4;
    } else if (kind === 'gift' || kind === 'snowman') {
      if (u <= 0) {
        obj.scale.setScalar(0.001);
      } else {
        const pop = Math.max(0.001, easeOutBack(u, 2.05));
        const xz = 0.72 + 0.28 * pop;
        obj.scale.set(baseScale.x * xz, baseScale.y * pop, baseScale.z * xz);
      }
    } else if (kind === 'star') {
      if (u <= 0) {
        obj.scale.setScalar(0.001);
        obj.position.y = basePos.y + 1.35;
      } else {
        const ePos = easeOutBack(u, 1.35);
        const eRot = easeOutCubic(u);
        obj.position.y = THREE.MathUtils.lerp(basePos.y + 1.35, basePos.y, ePos);
        const s = 0.08 + 0.92 * ePos;
        obj.scale.set(baseScale.x * s, baseScale.y * s, baseScale.z * s);
        obj.rotation.y = baseRotY + (1 - eRot) * Math.PI * 2.5;
        if (u >= 0.90 && !introState.starBurstFired) {
          introState.starBurstFired = true;
          spawnWishBurst(135, AURA_THEMES[fxState.themeIndex].star);
          pageMusic?.chime([72, 76, 79, 84, 88]);
        }
      }
    }
  }

  // Smooth bottom-to-top lighting ignition during entrance
  const lightU = THREE.MathUtils.clamp((tSec - 0.55) / 1.75, 0, 1);
  introState.lightIntensityMul = easeOutCubic(lightU);

  // Cinematic glide from wide twilight view into low-angle hero orbit
  if (introState.active && !introState.cameraYielded) {
    const camU = easeOutCubic(p);
    camera.position.lerpVectors(INTRO_CAM_START, getHeroCamPos(), camU);
    controls.target.lerpVectors(INTRO_TARGET_START, DEFAULT_TARGET, camU);
  }
}

function replayIntro() {
  if (!loadedRoot) return;
  fxState.targetSpread = 0;
  fxState.spread = 0;
  fxState.spreadVel = 0;
  fxState.targetStarFocus = 0;
  introState.active = true;
  introState.elapsed = 0;
  introState.progress = 0;
  introState.starBurstFired = false;
  introState.cameraYielded = false;
  controls.autoRotate = false;
  applyIntroAtProgress(0);
  controls.update();
  updateButtons();
  pageMusic?.chime([67, 72, 76, 79]);
}

if (hudStatus) hudStatus.textContent = '模型加载中...';

new GLTFLoader().load(
  MODEL_PATH,
  (gltf) => {
    const model = gltf.scene;
    loadedRoot = model;

    // Pass 1: find ground anchor centers for Gift groups, Snowman, and TreeStar so each scales cleanly in place
    const tmpBox = new THREE.Box3();
    const giftAnchors = new Map();
    let snowmanAnchor = null;
    model.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      obj.geometry.computeBoundingBox();
      const bb = obj.geometry.boundingBox;
      if (!bb) return;
      const gMatch = /^Gift_([^_]+)_Box/.exec(obj.name);
      if (gMatch) {
        const c = new THREE.Vector3();
        bb.getCenter(c);
        giftAnchors.set(gMatch[1], new THREE.Vector3(c.x, bb.min.y, c.z));
      } else if (obj.name === 'SnowmanBody') {
        const c = new THREE.Vector3();
        bb.getCenter(c);
        snowmanAnchor = new THREE.Vector3(c.x, bb.min.y, c.z);
      }
    });

    const giftOrder = ['crimson', 'gold', 'pink'];

    // Pass 2: setup materials, pivots, explodable islands & entrance metadata
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mat = obj.material;
      if (mat) {
        if (obj.name.includes('FairyBulb')) {
          mat.emissive.set('#ffba42');
          mat.emissiveIntensity = 4.2;
          bulbMaterials.push(mat);
        } else if (obj.name.includes('TreeStar')) {
          mat.emissive.set('#ffd052');
          mat.emissiveIntensity = 3.4;
          starMaterials.push(mat);
        } else if (obj.name.includes('SnowMound') || obj.name.includes('SnowmanBody')) {
          mat.color.multiplyScalar(0.76);
        }
      }

      if (obj.name.includes('FairyBulb') || obj.name.includes('Bauble')) {
        explodableParts.push(registerExplodableIslands(obj, obj.name.includes('FairyBulb') ? 1.15 : 1.0));
      } else if (obj.name.includes('TreeBoughs') || obj.name.includes('TreeSnowFrost')) {
        explodableParts.push(registerRadialBreatheMesh(obj, 0.42));
      } else if (obj.name.includes('TreeStar')) {
        obj.geometry.computeBoundingBox();
        const sc = new THREE.Vector3();
        obj.geometry.boundingBox.getCenter(sc);
        obj.geometry.translate(-sc.x, -sc.y, -sc.z);
        obj.position.add(sc);
        starGroup = obj;
        obj.userData.basePos = obj.position.clone();
      } else if (obj.name.startsWith('Gift_')) {
        const gMatch = /^Gift_([^_]+)_/.exec(obj.name);
        const anchor = gMatch ? giftAnchors.get(gMatch[1]) : null;
        if (anchor) {
          obj.geometry.translate(-anchor.x, -anchor.y, -anchor.z);
          obj.position.add(anchor);
        }
        obj.userData.basePos = obj.position.clone();
        giftTransforms.push(obj);
      } else if (obj.name.startsWith('Snowman') && snowmanAnchor) {
        obj.geometry.translate(-snowmanAnchor.x, -snowmanAnchor.y, -snowmanAnchor.z);
        obj.position.add(snowmanAnchor);
      }

      // Classify object into entrance animation choreography (keep SnowMound static)
      if (obj.name === 'TreeTrunk' || obj.name === 'TreeCore') {
        introItems.push({ obj, kind: 'treeBase', delay: 0.0, dur: 1.05, basePos: obj.position.clone(), baseRotY: obj.rotation.y, baseScale: obj.scale.clone() });
      } else if (obj.name === 'TreeBoughs' || obj.name === 'TreeSnowFrost') {
        introItems.push({ obj, kind: 'treeCanopy', delay: 0.12, dur: 1.45, basePos: obj.position.clone(), baseRotY: obj.rotation.y, baseScale: obj.scale.clone() });
      } else if (obj.name.includes('FairyBulb') || obj.name.includes('Bauble') || obj.name.includes('Garland')) {
        introItems.push({ obj, kind: 'ornaments', delay: 0.55, dur: 1.25, basePos: obj.position.clone(), baseRotY: obj.rotation.y, baseScale: obj.scale.clone() });
      } else if (obj.name.startsWith('Gift_')) {
        const gMatch = /^Gift_([^_]+)_/.exec(obj.name);
        const gi = gMatch ? Math.max(0, giftOrder.indexOf(gMatch[1])) : 0;
        introItems.push({ obj, kind: 'gift', delay: 1.05 + gi * 0.14, dur: 0.90, basePos: obj.position.clone(), baseRotY: obj.rotation.y, baseScale: obj.scale.clone() });
      } else if (obj.name.startsWith('Snowman')) {
        introItems.push({ obj, kind: 'snowman', delay: 1.18, dur: 1.0, basePos: obj.position.clone(), baseRotY: obj.rotation.y, baseScale: obj.scale.clone() });
      } else if (obj.name.includes('TreeStar')) {
        introItems.push({ obj, kind: 'star', delay: 1.65, dur: 0.92, basePos: obj.position.clone(), baseRotY: obj.rotation.y, baseScale: obj.scale.clone() });
      }
    });

    scene.add(model);
    window.dispatchEvent(new CustomEvent('christmas:load-ready'));
    if (introState.active) {
      controls.autoRotate = false;
      applyIntroAtProgress(0);
      controls.update();
      if (hudStatus) hudStatus.textContent = isAdminMode ? 'INTRO:0%' : '开场点亮中...';
    } else if (introParam !== null) {
      introState.starBurstFired = introParam >= 0.85;
      applyIntroAtProgress(introParam);
      if (hudStatus) hudStatus.textContent = fxState.bloomOn ? 'GLB:READY · BLOOM' : 'GLB:READY · CLEAN';
    } else {
      introState.lightIntensityMul = 1;
      if (hudStatus) hudStatus.textContent = fxState.bloomOn ? 'GLB:READY · BLOOM' : 'GLB:READY · CLEAN';
    }
    updateButtons();
    if (isAdminMode) {
      window.__blenderWeb = {
        ready: true,
        model: MODEL_PATH,
        bloomOn: () => fxState.bloomOn,
        lightsOn: () => fxState.lightsOn,
        getFxState: () => ({
          spread: Number(fxState.spread.toFixed(3)),
          targetSpread: fxState.targetSpread,
          themeIndex: fxState.themeIndex,
          themeName: AURA_THEMES[fxState.themeIndex].name,
          snowSpeedMul: Number(fxState.snowSpeedMul.toFixed(2)),
          starFocus: Number(fxState.starFocus.toFixed(3)),
          stripDir: fxState.stripDir,
          stripProgress: Number(fxState.stripProgress.toFixed(3)),
          targetStripProgress: Number(fxState.targetStripProgress.toFixed(3)),
          heartActive: fxState.heartActive,
          heartProgress: Number(fxState.heartProgress.toFixed(3)),
          introActive: introState.active,
          introProgress: Number(introState.progress.toFixed(3)),
          activeEffectLabel: fxState.activeEffectLabel,
        }),
        replayIntro: () => replayIntro(),
        setAngle: (x, y, z) => {
          controls.autoRotate = false;
          camera.position.set(x, y, z);
          controls.update();
          updateButtons();
        },
        triggerFx: (gestureName, opts) => sceneFxApi.triggerGesture(gestureName, opts),
      };
    }
  },
  (xhr) => {
    if (xhr.lengthComputable && xhr.total > 0) {
      const pct = Math.min(99, Math.round((xhr.loaded / xhr.total) * 100));
      if (hudStatus) hudStatus.textContent = isAdminMode ? `GLB:${pct}%` : `模型加载 ${pct}%`;
      window.dispatchEvent(new CustomEvent('christmas:load-progress', { detail: { pct } }));
    } else {
      window.dispatchEvent(new CustomEvent('christmas:load-progress', { detail: { pct: null } }));
    }
  },
  (err) => {
    console.error('Failed to load GLB:', err);
    if (hudStatus) hudStatus.textContent = '场景加载失败，请刷新重试';
    window.dispatchEvent(new CustomEvent('christmas:load-error', {
      detail: { message: '圣诞树模型加载失败，请检查网络后点击重试' },
    }));
  },
);

// --- Controls & UI ---
function updateButtons() {
  if (btnSpin) btnSpin.textContent = controls.autoRotate ? '⏸ 暂停旋转' : '▶ 自动旋转';
  if (btnBloom) btnBloom.textContent = fxState.bloomOn ? '✧ 辉光:开' : '✧ 辉光:关';
  if (btnLights) btnLights.textContent = fxState.lightsOn ? '✦ 彩灯:开' : '✦ 彩灯:关';
}

function applyTheme(idx) {
  fxState.themeIndex = ((idx % AURA_THEMES.length) + AURA_THEMES.length) % AURA_THEMES.length;
  const th = AURA_THEMES[fxState.themeIndex];
  for (const m of bulbMaterials) m.emissive.set(th.bulb);
  for (const m of starMaterials) m.emissive.set(th.star);
  stripTubeMat.emissive.set(th.bulb);
  stripLedMat.emissive.set(th.star);
  stripTipOrb.material.color.set(th.star);
  stripTipLight.color.set(th.star);
  treeWarmMid.color.set(th.point);
  treeWarmLow.color.set(th.point);
  starGlowLight.color.set(th.star);
  scene.background.set(th.sky);
  scene.fog.color.set(th.fog);
  spawnWishBurst(75, th.star);
}

function setLights(on) {
  fxState.lightsOn = on;
  for (const m of bulbMaterials) m.emissiveIntensity = on ? 4.2 : 0.0;
  for (const m of starMaterials) m.emissiveIntensity = on ? 3.4 : 0.15;
  stripTubeMat.emissiveIntensity = on ? 4.3 : 0.05;
  stripLedMat.emissiveIntensity = on ? 5.4 : 0.05;
  treeWarmMid.intensity = on ? 2.6 : 0.0;
  treeWarmLow.intensity = on ? 1.5 : 0.0;
  starGlowLight.intensity = on ? 1.9 : 0.0;
  updateButtons();
}

function setBloom(on) {
  fxState.bloomOn = on;
  if (bloomPass) bloomPass.enabled = on;
  if (hudStatus && loadedRoot && (!introState.active || isAdminMode)) {
    hudStatus.textContent = isAdminMode
      ? (on ? 'GLB:READY · BLOOM' : 'GLB:READY · CLEAN')
      : (on ? '雪夜森林 · 辉光开启' : '雪夜森林 · 纯净夜景');
  }
  updateButtons();
}

function resetCamera() {
  camera.position.copy(getHeroCamPos());
  controls.target.copy(DEFAULT_TARGET);
  controls.autoRotate = true;
  fxState.targetStarFocus = 0;
  controls.update();
  updateButtons();
}

btnReplay?.addEventListener('click', replayIntro);
btnSpin?.addEventListener('click', () => {
  controls.autoRotate = !controls.autoRotate;
  updateButtons();
});
btnBloom?.addEventListener('click', () => setBloom(!fxState.bloomOn));
btnLights?.addEventListener('click', () => setLights(!fxState.lightsOn));
btnReset?.addEventListener('click', resetCamera);

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.fov = getResponsiveFov();
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (composer) composer.setSize(w, h);
  if (bloomPass) bloomPass.setSize(w, h);
});

updateButtons();

// --- Public FX Controller Exported to gesture.js ---
export const sceneFxApi = {
  getState: () => fxState,
  getThemes: () => AURA_THEMES,
  setBloomStrength: (v) => {
    fxState.bloomBaseStrength = THREE.MathUtils.clamp(v, 0, 1.5);
  },
  setSnowSpeedBase: (v) => {
    fxState.targetSnowMul = THREE.MathUtils.clamp(v, 0.2, 4.0);
  },
  setOrbitSpeedBase: (v) => {
    fxState.orbitSpeedBase = THREE.MathUtils.clamp(v, 0, 3.0);
    controls.autoRotateSpeed = fxState.orbitSpeedBase;
  },
  setSpreadTarget: (v) => {
    fxState.targetSpread = THREE.MathUtils.clamp(v, 0, 1.2);
  },
  setSpiralLightStrip: ({ progress = 0, mode = 'add', instant = false } = {}) => {
    fxState.stripDir = 1;
    fxState.stripActionMode = mode === 'remove' ? 'remove' : 'add';
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    fxState.targetStripProgress = p;
    if (instant) {
      fxState.stripProgress = p;
      syncSpiralStripVisuals(0);
    }
    if (fxState.stripActionMode === 'remove') {
      fxState.activeEffectLabel = p > 0.01 ? `手势绕树 · 关闭灯带 (${Math.round(p * 100)}%)` : '灯带已关闭';
    } else if (p > 0.01) {
      fxState.activeEffectLabel = `顺时针绕树加灯带 (${Math.round(p * 100)}%)`;
    }
  },
  clearLightStrip: () => {
    fxState.targetStripProgress = 0;
    fxState.stripProgress = 0;
    syncSpiralStripVisuals(0);
  },
  setHandSteering: ({ active, handX = 0.5, pinch = null }) => {
    if (!active) {
      fxState.handYawVel = 0;
      return;
    }
    // Moving hand left/right gently steers circular rotation around the tree
    const dx = handX - 0.5;
    fxState.handYawVel = Math.abs(dx) > 0.08 ? dx * 1.45 : 0;
    if (pinch !== null && pinch < 0.055 && fxState.targetSpread > 0.1) {
      // Subtle continuous spread modulation when pinching slightly
      fxState.targetSpread = THREE.MathUtils.clamp(1.0 - pinch * 8.0, 0.25, 1.0);
    }
  },
  triggerGesture: (gesture, { isEdgeTrigger = true } = {}) => {
    const th = AURA_THEMES[fxState.themeIndex];
    if (gesture === 'Open_Palm') {
      fxState.targetSpread = 1.0;
      fxState.targetStarFocus = 0.0;
      fxState.activeEffectLabel = '星愿绽放 · 树饰散开';
      if (isEdgeTrigger) spawnWishBurst(110, th.star);
    } else if (gesture === 'Closed_Fist') {
      fxState.targetSpread = 0.0;
      fxState.targetSnowMul = 1.0;
      fxState.targetStarFocus = 0.0;
      fxState.activeEffectLabel = '星光聚拢 · 树形还原';
      if (isEdgeTrigger) spawnWishBurst(95, '#ffffff');
    } else if (gesture === 'Victory') {
      fxState.activeEffectLabel = '幻彩流光 · 换色';
      if (isEdgeTrigger) {
        applyTheme(fxState.themeIndex + 1);
        fxState.activeEffectLabel = `幻彩流光 · ${AURA_THEMES[fxState.themeIndex].name}`;
      }
    } else if (gesture === 'Pointing_Up') {
      fxState.targetStarFocus = 1.0;
      fxState.targetSpread = 0.0;
      fxState.activeEffectLabel = '仰拍聚焦 · 树顶星芒';
      if (isEdgeTrigger) spawnWishBurst(65, '#ffe378');
    } else if (gesture === 'Spiral_CW') {
      fxState.targetSpread = 0.0;
      fxState.stripDir = 1;
      if (isEdgeTrigger && fxState.targetStripProgress >= 0.85) {
        fxState.stripActionMode = 'remove';
        fxState.targetStripProgress = 0.0;
        fxState.activeEffectLabel = '顺时针动作 · 关闭灯带';
        spawnWishBurst(60, th.star);
      } else {
        if (isEdgeTrigger && fxState.stripProgress > 0.95) {
          fxState.stripProgress = 0.0;
        }
        fxState.stripActionMode = 'add';
        fxState.targetStripProgress = 1.0;
        fxState.activeEffectLabel = '顺时针加灯带 · 自上而下';
        if (isEdgeTrigger) spawnWishBurst(70, th.bulb);
      }
    } else if (gesture === 'Clear_Strip') {
      fxState.targetStripProgress = 0.0;
      fxState.stripProgress = 0.0;
      fxState.stripActionMode = 'add';
      syncSpiralStripVisuals(0);
      fxState.activeEffectLabel = '灯带已清除';
    } else if (gesture === 'Half_Heart') {
      fxState.heartActive = !fxState.heartActive;
      fxState.targetHeartProgress = fxState.heartActive ? 1.0 : 0.0;
      if (fxState.heartActive) {
        fxState.activeEffectLabel = '比心手势 · 漫天浮心海';
        if (isEdgeTrigger) {
          spawnWishBurst(95, '#ff6aa8');
          pageMusic?.chime([72, 76, 79, 84]);
        }
      } else {
        fxState.activeEffectLabel = '比心手势 · 爱心已收起';
      }
    } else if (gesture === 'Reset_Keep_Strip') {
      fxState.targetSpread = 0.0;
      fxState.targetSnowMul = 1.0;
      fxState.targetStarFocus = 0.0;
      fxState.handYawVel = 0;
      applyTheme(0);
      if (!introState.active) resetCamera();
    } else if (gesture === 'Reset') {
      fxState.targetSpread = 0.0;
      fxState.targetSnowMul = 1.0;
      fxState.targetStarFocus = 0.0;
      fxState.handYawVel = 0;
      fxState.targetStripProgress = 0.0;
      fxState.stripProgress = 0.0;
      fxState.heartActive = false;
      fxState.targetHeartProgress = 0.0;
      fxState.heartProgress = 0.0;
      syncSpiralStripVisuals(0);
      syncHeartVisuals(0);
      applyTheme(0);
      resetCamera();
      fxState.activeEffectLabel = '自然微旋 · 已复位';
    }
  },
};

// --- Animation Loop ---
const clock = new THREE.Clock();
let elapsed = 0;

renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  if (!isStillMode) elapsed += dt;

  // 0. 3D Choreography Entrance Animation
  if (introState.active && loadedRoot && !isStillMode) {
    introState.elapsed += dt;
    introState.progress = Math.min(1, introState.elapsed / introState.duration);
    applyIntroAtProgress(introState.progress);
    if (introState.progress >= 1) {
      introState.active = false;
      introState.lightIntensityMul = 1;
      controls.autoRotate = angleParam !== 'side';
      updateButtons();
      if (hudStatus) {
        hudStatus.textContent = isAdminMode
          ? (fxState.bloomOn ? 'GLB:READY · BLOOM' : 'GLB:READY · CLEAN')
          : (fxState.bloomOn ? '雪夜森林 · 辉光开启' : '雪夜森林 · 纯净夜景');
      }
    } else if (hudStatus) {
      hudStatus.textContent = isAdminMode ? `INTRO:${Math.round(introState.progress * 100)}%` : '开场点亮中...';
    }
  }

  // 1. Damped Spring for Tree Explode / Assemble
  const k = 18.0;
  const damp = 6.2;
  const accel = k * (fxState.targetSpread - fxState.spread) - damp * fxState.spreadVel;
  fxState.spreadVel += accel * dt;
  fxState.spread = Math.max(-0.04, fxState.spread + fxState.spreadVel * dt);

  const sVal = fxState.spread;
  if (Math.abs(sVal) > 0.0005 || Math.abs(fxState.spreadVel) > 0.001) {
    for (const part of explodableParts) {
      const arr = part.posAttr.array;
      const rest = part.rest;
      const dirs = part.dirs;
      const n = part.posAttr.count;
      if (part.mode === 'island') {
        const swirl = sVal * 0.65;
        const cs = Math.cos(swirl);
        const sn = Math.sin(swirl);
        for (let i = 0; i < n; i++) {
          const ix = i * 3;
          const dx = dirs[ix] * sVal;
          const dy = dirs[ix + 1] * sVal + Math.sin(elapsed * 2.2 + part.angles[i] * 3.0) * 0.08 * sVal;
          const dz = dirs[ix + 2] * sVal;
          arr[ix] = rest[ix] + (dx * cs - dz * sn);
          arr[ix + 1] = rest[ix + 1] + dy;
          arr[ix + 2] = rest[ix + 2] + (dx * sn + dz * cs);
        }
      } else {
        for (let i = 0; i < n; i++) {
          const ix = i * 3;
          arr[ix] = rest[ix] + dirs[ix] * sVal;
          arr[ix + 1] = rest[ix + 1] + dirs[ix + 1] * sVal;
          arr[ix + 2] = rest[ix + 2] + dirs[ix + 2] * sVal;
        }
      }
      part.posAttr.needsUpdate = true;
    }

    if (starGroup && starGroup.userData.basePos) {
      starGroup.position.y = starGroup.userData.basePos.y + sVal * 0.72;
      starGroup.rotation.y = sVal * Math.PI * 0.75;
    }
    for (let gi = 0; gi < giftTransforms.length; gi++) {
      const g = giftTransforms[gi];
      if (!g.userData.basePos) continue;
      g.position.y = g.userData.basePos.y + sVal * (0.20 + 0.05 * Math.sin(elapsed * 2.6 + gi));
    }
  }

  // 2. Smooth Snowstorm, Star Focus & Top-to-Bottom Spiral Light Strip Interpolation
  fxState.snowSpeedMul += (fxState.targetSnowMul - fxState.snowSpeedMul) * Math.min(1, dt * 4.0);
  fxState.starFocus += (fxState.targetStarFocus - fxState.starFocus) * Math.min(1, dt * 4.5);

  const prevStripP = fxState.stripProgress;
  const stripLerpSpeed = fxState.targetStripProgress > prevStripP ? 4.2 : 3.4;
  fxState.stripProgress += (fxState.targetStripProgress - prevStripP) * Math.min(1, dt * stripLerpSpeed);
  if (Math.abs(fxState.targetStripProgress - fxState.stripProgress) < 0.002) {
    fxState.stripProgress = fxState.targetStripProgress;
  }
  if (prevStripP > 0.003 && fxState.stripProgress <= 0.003 && fxState.stripActionMode === 'remove') {
    fxState.activeEffectLabel = '灯带已关闭';
  }
  syncSpiralStripVisuals(elapsed);
  if (Math.abs(fxState.stripProgress - prevStripP) > 0.0025 && fxState.lightsOn) {
    const pt = spiralStrip.curve.getPointAt(THREE.MathUtils.clamp(fxState.stripProgress, 0, 1));
    spawnStripTipSpark(pt.x, pt.y, pt.z, AURA_THEMES[fxState.themeIndex].star);
  }

  const prevHeartP = fxState.heartProgress;
  const heartLerpSpeed = fxState.targetHeartProgress > prevHeartP ? 3.8 : 4.2;
  fxState.heartProgress += (fxState.targetHeartProgress - prevHeartP) * Math.min(1, dt * heartLerpSpeed);
  if (Math.abs(fxState.targetHeartProgress - fxState.heartProgress) < 0.002) {
    fxState.heartProgress = fxState.targetHeartProgress;
  }
  syncHeartVisuals(elapsed);

  if (fxState.bloomOn && bloomPass) {
    bloomPass.strength = fxState.bloomBaseStrength + fxState.spread * 0.28 + fxState.starFocus * 0.25 + (fxState.stripProgress > 0.02 ? 0.14 : 0) + fxState.heartProgress * 0.14;
  }

  // Subtle camera elevation / zoom modulation for Pointing_Up star focus & hand steering
  const desiredTargetY = THREE.MathUtils.lerp(DEFAULT_TARGET.y, 2.35, fxState.starFocus);
  controls.target.y += (desiredTargetY - controls.target.y) * Math.min(1, dt * 4.0);
  if (Math.abs(fxState.handYawVel) > 0.01) {
    const offset = camera.position.clone().sub(controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), -fxState.handYawVel * dt);
    camera.position.copy(controls.target).add(offset);
  }

  // 3. Fairy-Light Twinkle + Sky Star Shimmer (respects smooth entrance ignition!)
  if (fxState.lightsOn && (!isStillMode || introParam !== null)) {
    const lMul = introState.active || introParam !== null ? introState.lightIntensityMul : 1.0;
    const twinkle = (3.8 + 0.85 * Math.sin(elapsed * 2.4) + fxState.spread * 1.1) * lMul;
    for (const m of bulbMaterials) m.emissiveIntensity = twinkle;
    stripTubeMat.emissiveIntensity = (3.9 + 0.65 * Math.sin(elapsed * 3.0)) * lMul;
    stripLedMat.emissiveIntensity = (4.9 + 1.15 * Math.cos(elapsed * 3.4)) * lMul;
    for (const m of starMaterials) m.emissiveIntensity = (3.4 + fxState.starFocus * 1.8 + 0.4 * Math.sin(elapsed * 3.1)) * lMul;
    treeWarmMid.intensity = (2.4 + 0.45 * Math.sin(elapsed * 2.4) + fxState.spread * 1.4) * lMul;
    treeWarmLow.intensity = 1.5 * lMul;
    starGlowLight.intensity = (1.8 + 0.35 * Math.cos(elapsed * 1.9) + fxState.starFocus * 1.5) * lMul;
  }
  if (starPointsMat) {
    starPointsMat.opacity = 0.62 + 0.24 * Math.sin(elapsed * 1.7);
  }

  // 4. Dynamic Falling Snowflakes (active continuous downward fall + vortex gust!)
  const snowMul = fxState.snowSpeedMul;
  const windX = 0.42 * snowMul + Math.sin(elapsed * 0.55) * 0.28;
  const windZ = 0.18 * snowMul + Math.cos(elapsed * 0.42) * 0.22;
  for (const layer of snowLayers) {
    const arr = layer.pos;
    const hx = layer.spanX * 0.5;
    const hz = layer.spanZ * 0.5;
    for (let i = 0; i < layer.count; i++) {
      const ix = i * 3;
      arr[ix + 1] -= layer.speed[i] * snowMul * dt;
      const wobble = Math.sin(elapsed * 1.4 + layer.phase[i]) * layer.drift[i];
      const swirl = snowMul > 1.5 ? Math.atan2(arr[ix + 2], arr[ix]) : 0;
      const vortexX = snowMul > 1.5 ? -Math.sin(swirl) * 0.9 * dt : 0;
      const vortexZ = snowMul > 1.5 ? Math.cos(swirl) * 0.9 * dt : 0;
      arr[ix] += (windX + wobble) * dt + vortexX;
      arr[ix + 2] += (windZ + Math.cos(elapsed * 1.1 + layer.phase[i]) * 0.35) * dt + vortexZ;

      if (arr[ix + 1] < 0.02) arr[ix + 1] = layer.maxY;
      if (arr[ix] > hx) arr[ix] -= layer.spanX;
      if (arr[ix] < -hx) arr[ix] += layer.spanX;
      if (arr[ix + 2] > hz) arr[ix + 2] -= layer.spanZ;
      if (arr[ix + 2] < -hz) arr[ix + 2] += layer.spanZ;
    }
    layer.geo.attributes.position.needsUpdate = true;
  }

  // 5. Golden Rising Wish Sparkles
  let wishDirty = false;
  for (let i = 0; i < wishCount; i++) {
    if (wishAge[i] < 0) continue;
    wishDirty = true;
    wishAge[i] += dt;
    if (wishAge[i] > 2.2) {
      wishAge[i] = -1;
      wishPos[i * 3 + 1] = -20;
      continue;
    }
    const ix = i * 3;
    const swirlA = elapsed * 2.2 + i * 0.3;
    wishPos[ix] += (wishVel[ix] * (1 - wishAge[i] * 0.35) + Math.cos(swirlA) * 0.35) * dt;
    wishPos[ix + 1] += wishVel[ix + 1] * dt;
    wishPos[ix + 2] += (wishVel[ix + 2] * (1 - wishAge[i] * 0.35) + Math.sin(swirlA) * 0.35) * dt;
  }
  if (wishDirty) wishGeo.attributes.position.needsUpdate = true;

  controls.update();
  if (composer) {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
});
