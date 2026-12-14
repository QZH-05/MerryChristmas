// ===============================================================================================================
// Papercraft Christmas Pop-Up Book Diorama — Scene & Choreography
// Paper Spec:
//   Scale      : 1 ASCII world unit = 4.0 cm (Hero tree y = 0..12.72 cm, Star center y = 13.52 cm)
//   Camera     : fovY = 40.107 deg, dist = 24.8 cm, pitch = 0.06 rad, target = (0, 5.52, 0), viewOffsetY = -0.06*H
//   Palette    : Winter midnight navy (#09132c), cool ivory snow stock (#eef1f6), spruce emerald (#185738..#3aa266),
//                festive crimson (#be263f), gold (#d8982c), rose (#c74f7c), royal indigo shadow leak (#283c8c)
//   Pop-up     : All structures fold flat (p = 0) and spring upright via FlapSpring with staggered wave & bounce
// ===============================================================================================================

import * as THREE from 'three';
import {
  paperTextures,
  PAPER_LIGHT,
  paperLights,
  enableSoftShadows,
  PaperPost,
  windSway,
} from './lib/paperkit-3d.js';
import { FixedClock } from './lib/paper-motion.js';
import { createLife } from './lib/paper-life.js';
import { getPageMusic } from '../christmas-music.js?v=20261214f';
import {
  GIFT_SPECS,
  buildSnowStage,
  buildSlottedPaperTree,
  buildOrigamiGift,
  buildPaperSnowman,
  buildBackgroundPines,
  buildDistantMountains,
  buildPaperMoonAndStars,
  buildSkyTwinkleStars,
} from './pieces.js';

const DEFAULT_YAW = -0.22;
const CAM_TARGET_Y = 5.52;
const CAM_DIST_DEFAULT = 24.8;
const CAM_PITCH = 0.06;
const FOV_Y_DEG = THREE.MathUtils.radToDeg(0.70); // 40.107045659 deg exact ASCII match

const canvas = document.getElementById('papercraft-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap; // hooks papercraftPCSS soft contact shadows

const scene = new THREE.Scene();
scene.background = new THREE.Color('#09132c');

const camera = new THREE.PerspectiveCamera(FOV_Y_DEG, 1, 0.25, 140);
const camTarget = new THREE.Vector3(0, CAM_TARGET_Y, 0);

// Winter moonlit night lighting + world-tinted royal-indigo shadow leak
PAPER_LIGHT.wrap.value = 0.42;
PAPER_LIGHT.leak.value.set('#283c8c');
PAPER_LIGHT.trans.value = 0.08;
PAPER_LIGHT.transTint.value.set('#5c7cc9');

const lights = paperLights(scene, {
  key: '#d8e4ff',
  keyIntensity: 2.55,
  keyDir: [-0.72, 0.92, 0.58],
  fill: '#7e97d8',
  fillIntensity: 1.05,
  fillDir: [0.55, 0.45, 0.95],
  sky: '#9eb6f0',
  ground: '#283974',
  skyIntensity: 0.52,
  target: camTarget,
  shadowExtent: 26,
  mapSize: 2048,
  distance: 52,
});
enableSoftShadows(lights.key, {
  softness: 0.28,
  maxPenumbra: 1.35,
  minPenumbra: 0.025,
  sheet: 0.35,
  blockerSamples: 16,
  filterSamples: 24,
});

// Post-processing lens (tilt-shift + contact AO + ACES grade + subtle far horizon haze)
const post = new PaperPost(renderer, scene, camera, {
  focusBand: 0.42,
  ramp: 0.52,
  depthWeight: 0.92,
  maxBlur: 7.0,
  nearGain: 0.85,
  farGain: 0.72,
  highlightBoost: 0.42,
  ao: 0.85,
  aoRadius: 1.35,
  aoBias: 0.09,
  aoTint: '#25387d',
  shadowTint: '#162458',
  shadowLift: 0.02,
  edgeLine: 0.22,
  edgeLineColor: '#243568',
  edgeLinePx: 1.0,
  exposure: 0.95,
  tint: [0.97, 0.99, 1.05],
  saturation: 1.03,
  contrast: 1.08,
  greenDesat: 0.05,
  haze: '#0c183c',
  hazeStart: 22,
  hazeEnd: 62,
  hazeAmount: 0.36,
  vignette: 0.14,
  vignetteColor: '#040917',
  grain: 0.01,
  chroma: 0.45,
  sharpen: 0.32,
});
post.focus.copy(camTarget);

// Shared cool winter cardstock fibers so whites stay fresh cream-ice
const paper = paperTextures(renderer, {
  color: '#eef1f6',
  seed: 11,
  size: 512,
  unitsPerTile: 8,
  normalStrength: 2.2,
  fibres: 1.0,
  mottle: 0.045,
});

// Diorama stage root rotated to exact ASCII worldYaw = -0.22
const stageRoot = new THREE.Group();
stageRoot.rotation.y = DEFAULT_YAW;
scene.add(stageRoot);

stageRoot.add(buildSnowStage({ paper }));

const { hinge: treeHinge, content: treeContent } = buildSlottedPaperTree({ paper });
stageRoot.add(treeHinge.group);

const giftHinges = GIFT_SPECS.map((spec, index) => {
  const gh = buildOrigamiGift(spec, { paper, index });
  stageRoot.add(gh.group);
  return gh;
});

const snowmanHinge = buildPaperSnowman({ paper });
stageRoot.add(snowmanHinge.group);

const pineHinges = buildBackgroundPines({ paper });
for (const ph of pineHinges) stageRoot.add(ph.group);

const mountainHinges = buildDistantMountains({ paper });
for (const mh of mountainHinges) stageRoot.add(mh.group);

const { moonHinge, starHinges } = buildPaperMoonAndStars({ paper });
stageRoot.add(moonHinge.group);
for (const sh of starHinges) stageRoot.add(sh.group);
stageRoot.add(buildSkyTwinkleStars());

const allHinges = [
  ...giftHinges,
  treeHinge,
  snowmanHinge,
  ...pineHinges,
  ...mountainHinges,
  moonHinge,
  ...starHinges,
];

// Falling cut-paper snowflakes matching diorama winter scale
const life = createLife({
  scene,
  camera,
  heroHeight: 13.5,
  seed: 29,
  wind: [0.65, 0.22],
  box: { w: 2.8, d: 1.8, h: 1.45 },
  groundY: () => -0.22,
});
life.fallers({
  count: 58,
  cut: 'flake',
  colors: ['#eef4fc', '#dce9f9', '#f7faff'],
  size: [0.015, 0.028],
  fall: [0.05, 0.09],
  sway: 0.04,
  tumble: 1.35,
  land: 5.5,
});

// ---------------------------------------------------------------------------------------------------------------
// Camera Framing (Exact ASCII viewport center at 0.56 * H via setViewOffset) & Resize
// ---------------------------------------------------------------------------------------------------------------

let camDist = CAM_DIST_DEFAULT;
let targetDist = CAM_DIST_DEFAULT;

function updateCameraProjection(w, h) {
  camera.aspect = w / h;
  camera.setViewOffset(w, h, 0, -0.06 * h, w, h);
  camera.updateProjectionMatrix();
}

function updateCameraPosition() {
  camera.position.set(
    0,
    CAM_TARGET_Y + camDist * Math.sin(CAM_PITCH),
    camDist * Math.cos(CAM_PITCH),
  );
  camera.lookAt(camTarget);
}

function handleResize() {
  const w = Math.max(2, window.innerWidth);
  const h = Math.max(2, window.innerHeight);
  renderer.setSize(w, h);
  post.setSize(w, h);
  updateCameraProjection(w, h);
  updateCameraPosition();
}
handleResize();
window.addEventListener('resize', handleResize);

// ---------------------------------------------------------------------------------------------------------------
// State, Pop-up Bounce Simulation & User Interaction
// ---------------------------------------------------------------------------------------------------------------

const params = new URLSearchParams(location.search);
const isStillMode = params.has('still');
const inspectEdge = params.get('view') === 'edge';
const popParam = params.has('pop') ? Math.max(0, Number(params.get('pop')) || 0) : null;

let simTime = 0;
let peakHingeP = 0;
let isOpen = true;
let autoSway = !isStillMode && !inspectEdge && popParam === null;
let lightsOn = true;
let isPaused = isStillMode || popParam !== null;

let userYawOffset = inspectEdge ? -Math.PI * 0.44 : 0;
let dragYawTarget = userYawOffset;
let swayPhaseTime = 0;

const hudStatus = document.getElementById('hud-status');

function updateHudStatus() {
  if (!hudStatus) return;
  const maxNow = allHinges.reduce((m, h) => Math.max(m, h.p), 0);
  if (maxNow > peakHingeP) peakHingeP = maxNow;
  const settledCount = allHinges.filter((h) => !h.pending && h.spring.atRest).length;
  if (!isOpen) {
    hudStatus.textContent = settledCount === allHinges.length ? 'POP:FOLDED' : `POP:FOLDING · p=${maxNow.toFixed(2)}`;
  } else if (settledCount === allHinges.length) {
    hudStatus.textContent = `POP:SETTLED · peak ${peakHingeP.toFixed(2)}`;
  } else {
    hudStatus.textContent = `POP:BOUNCING · max ${maxNow.toFixed(2)} (peak ${peakHingeP.toFixed(2)})`;
  }
}

function triggerOpen(foldState = true) {
  isOpen = foldState;
  if (foldState) peakHingeP = 0;
  for (let i = 0; i < allHinges.length; i++) {
    const h = allHinges[i];
    if (foldState) {
      h.reset(0);
      h.set(1, h.delay);
    } else {
      h.set(0, (allHinges.length - 1 - i) * 0.025);
    }
  }
  updateHudStatus();
  updateButtonsUI();
}

const pageMusic = getPageMusic();

function restartPopup() {
  simTime = 0;
  swayPhaseTime = 0;
  life.reset(camTarget);
  triggerOpen(true);
  pageMusic?.chime([67, 72, 76, 79]);
}

function stepSim(dt) {
  simTime += dt;
  if (autoSway && !isDragging) swayPhaseTime += dt;

  // Subtle living paper wind flutter once pieces stand upright
  treeHinge.sway = windSway(simTime, 0, 0, { amp: 0.85, hz: 0.48, heroHeight: 13.5 });
  snowmanHinge.sway = windSway(simTime + 0.7, 6.5, -0.7, { amp: 0.5, hz: 0.55, heroHeight: 13.5 });
  for (let i = 0; i < pineHinges.length; i++) {
    pineHinges[i].sway = windSway(simTime + i * 0.4, i * 3, -7, { amp: 1.15, hz: 0.52, heroHeight: 13.5 });
  }
  moonHinge.sway = windSway(simTime + 1.1, -18, -11, { amp: 0.65, hz: 0.35, heroHeight: 13.5 });

  for (const h of allHinges) h.update(dt);
  updateHudStatus();

  // Subtle twinkling shimmer on Christmas bulbs when lit
  if (lightsOn) {
    const pulse = 1.38 + 0.38 * Math.sin(simTime * 2.8);
    for (const m of treeContent.userData.glowMeshes) {
      if (m.userData.setGlow) m.userData.setGlow(pulse);
    }
  }

  life.update(dt, camTarget);
}

function advanceSeconds(totalSeconds) {
  const fixed = 1 / 120;
  let rem = totalSeconds;
  while (rem > 1e-6) {
    const step = Math.min(fixed, rem);
    stepSim(step);
    rem -= step;
  }
}

// HUD bindings
const btnReplay = document.getElementById('btn-replay');
const btnFold = document.getElementById('btn-fold');
const btnSpin = document.getElementById('btn-spin');
const btnLights = document.getElementById('btn-lights');

function updateButtonsUI() {
  if (btnFold) btnFold.textContent = isOpen ? '⇕ 收起折纸' : '⇕ 弹出展开';
  if (btnSpin) btnSpin.textContent = autoSway ? '⏸ 暂停展台' : '▶ 展台微旋';
  if (btnLights) btnLights.textContent = lightsOn ? '✦ 彩灯:开' : '✦ 彩灯:关';
}

btnReplay?.addEventListener('click', () => {
  isPaused = false;
  restartPopup();
});
btnFold?.addEventListener('click', () => {
  isPaused = false;
  triggerOpen(!isOpen);
});
btnSpin?.addEventListener('click', () => {
  autoSway = !autoSway;
  updateButtonsUI();
});
btnLights?.addEventListener('click', () => {
  lightsOn = !lightsOn;
  treeContent.userData.setLightsOn(lightsOn);
  updateButtonsUI();
});

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.key === 'r' || e.key === 'R') { isPaused = false; restartPopup(); }
  else if (e.key === 'f' || e.key === 'F') { isPaused = false; triggerOpen(!isOpen); }
  else if (e.code === 'Space') { e.preventDefault(); autoSway = !autoSway; updateButtonsUI(); }
  else if (e.key === 'l' || e.key === 'L') {
    lightsOn = !lightsOn;
    treeContent.userData.setLightsOn(lightsOn);
    updateButtonsUI();
  }
});

// Pointer drag orbit + wheel zoom + click-canvas replay when clicking lightly without drag
let isDragging = false;
let dragMoved = false;
let dragStartX = 0;
let dragStartYaw = 0;

canvas.addEventListener('pointerdown', (e) => {
  isDragging = true;
  dragMoved = false;
  dragStartX = e.clientX;
  dragStartYaw = dragYawTarget;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!isDragging) return;
  const dx = e.clientX - dragStartX;
  if (Math.abs(dx) > 5) dragMoved = true;
  dragYawTarget = THREE.MathUtils.clamp(dragStartYaw + dx * 0.0052, -Math.PI, Math.PI);
});

canvas.addEventListener('pointerup', (e) => {
  if (!isDragging) return;
  isDragging = false;
  if (!dragMoved) {
    isPaused = false;
    restartPopup();
  }
  canvas.releasePointerCapture(e.pointerId);
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  targetDist = THREE.MathUtils.clamp(targetDist + e.deltaY * 0.015, 16, 36);
}, { passive: false });

// Initialize opening sequence
restartPopup();
if (isStillMode) {
  advanceSeconds(3.6);
} else if (popParam !== null) {
  advanceSeconds(popParam);
}

// Render loop (fixed simulation clock for deterministic FlapSpring)
const clock = new FixedClock(1 / 120, 24);
let lastFrameMs = performance.now();

function renderFrame(nowMs) {
  const realDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) * 0.001));
  lastFrameMs = nowMs;

  if (!isPaused) {
    clock.advance(realDt, (dt) => stepSim(dt));
  }

  // Smooth orbit yaw + subtle theatrical ±14 deg stage sway
  userYawOffset += (dragYawTarget - userYawOffset) * Math.min(1, realDt * 10 || 1);
  const idleSway = autoSway ? Math.sin(swayPhaseTime * 0.42) * 0.24 : 0;
  stageRoot.rotation.y = DEFAULT_YAW + userYawOffset + idleSway;

  camDist += (targetDist - camDist) * Math.min(1, realDt * 12 || 1);
  updateCameraPosition();

  post.render(simTime);
  requestAnimationFrame(renderFrame);
}
requestAnimationFrame(renderFrame);

// Expose papercraft inspection & headless QA contract
window.__papercraft = {
  ready: true,
  restart: () => { isPaused = false; restartPopup(); },
  fold: (open = false) => { isPaused = false; triggerOpen(open); },
  step: (dt = 0.016) => { advanceSeconds(dt); post.render(simTime); },
  resume: () => { isPaused = false; },
  pause: () => { isPaused = true; },
  toggle: () => { isPaused = !isPaused; },
  setView: (yawOffset = 0) => {
    dragYawTarget = userYawOffset = yawOffset;
    autoSway = false;
    stageRoot.rotation.y = DEFAULT_YAW + userYawOffset;
    post.render(simTime);
  },
  getHinges: () => allHinges.map((h, i) => ({ index: i, p: Number(h.p.toFixed(4)), rx: Number(h.pivot.rotation.x.toFixed(4)) })),
  getTime: () => simTime,
};
