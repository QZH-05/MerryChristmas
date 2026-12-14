// ===============================================================================================================
// blender/gesture.js — MediaPipe GestureRecognizer, 21-Landmark Skeleton Debug Visualizer,
//                      Gesture-to-JSON Recorder / Player, and Keyboard Debug Triggers
// ===============================================================================================================

import { FilesetResolver, GestureRecognizer } from './vendor/mediapipe/vision_bundle.js';
import { sceneFxApi } from './web.js?v=20261214d';

const WASM_BASE = './blender/vendor/mediapipe/wasm';
const MODEL_PATH = './blender/vendor/mediapipe/gesture_recognizer.task';
const USER_STRIP_JSON_PATH = './blender/gestures/hand_spiral_strip.json';
const USER_HEART_JSON_PATH = './blender/gestures/hand_heart.json';

const GESTURE_META = {
  Open_Palm:   { label: '张开手掌 · 星愿绽放', key: '1', fx: 'EXPLODE' },
  Closed_Fist: { label: '握拳聚拢 · 树形归位', key: '2', fx: 'ASSEMBLE' },
  Victory:     { label: '剪刀手 · 幻彩流光',   key: '3', fx: 'COLOR_CYCLE' },
  Pointing_Up: { label: '食指指天 · 星芒仰拍', key: '5', fx: 'STAR_FOCUS' },
  Spiral_CW:   { label: '顺时针画圈 · 加/关灯带', key: '6', fx: 'SPIRAL_CW' },
  Clear_Strip: { label: '清除螺旋灯带',         key: '8', fx: 'CLEAR_STRIP' },
  Half_Heart:  { label: '手势比心 · 生成爱心',   key: '9', fx: 'HEART_TOGGLE' },
  None:        { label: '未触发 / 待机',         key: '0', fx: 'IDLE' },
};

// MediaPipe 21-landmark hand bone topology
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Palm arch
];

// --- Synthesize Clean 21-Landmark Hand Poses for Keyboard Debug & Demo JSON ---
function buildSyntheticHandPose(gestureName, t = 0) {
  const curl = (finger, amt) => {
    const base = {
      thumb:  [[0.46, 0.74, 0], [0.39, 0.68, -0.02], [0.33, 0.59, -0.03], [0.28, 0.50, -0.04], [0.24, 0.42, -0.05]],
      index:  [[0.44, 0.54, 0], [0.41, 0.41, 0], [0.40, 0.31, 0], [0.39, 0.23, 0]],
      middle: [[0.50, 0.52, 0], [0.50, 0.37, 0], [0.50, 0.27, 0], [0.50, 0.19, 0]],
      ring:   [[0.56, 0.54, 0], [0.58, 0.40, 0], [0.59, 0.30, 0], [0.60, 0.22, 0]],
      pinky:  [[0.61, 0.58, 0], [0.65, 0.47, 0], [0.67, 0.39, 0], [0.69, 0.32, 0]],
    }[finger];
    if (finger === 'thumb') {
      const thumbExt = amt; // 0 = open out, 1 = tucked in
      return base.map((p, idx) => idx === 0 ? p : [
        p[0] + thumbExt * idx * 0.045,
        p[1] + thumbExt * idx * 0.025,
        p[2] - thumbExt * 0.03,
      ]);
    }
    const mcp = base[0];
    return base.map((p, idx) => {
      if (idx === 0) return p;
      const dx = p[0] - mcp[0];
      const dy = p[1] - mcp[1];
      return [
        mcp[0] + dx * (1 - amt * 0.65),
        mcp[1] + dy * (1 - amt * 1.15) + amt * 0.08 * idx,
        p[2] - amt * 0.05 * idx,
      ];
    });
  };

  let cfg = { thumb: 0.0, index: 0.0, middle: 0.0, ring: 0.0, pinky: 0.0 };
  if (gestureName === 'Closed_Fist') {
    cfg = { thumb: 0.85, index: 0.92, middle: 0.95, ring: 0.95, pinky: 0.95 };
  } else if (gestureName === 'Victory') {
    cfg = { thumb: 0.78, index: 0.0, middle: 0.0, ring: 0.92, pinky: 0.92 };
  } else if (gestureName === 'Pointing_Up') {
    cfg = { thumb: 0.75, index: 0.0, middle: 0.92, ring: 0.94, pinky: 0.94 };
  } else if (gestureName === 'Spiral_CW') {
    const ang = t * 3.1;
    const cx = 0.50 + Math.cos(ang) * 0.17;
    const cy = 0.44 + Math.sin(ang) * 0.14;
    const wristOrb = [cx + 0.02, Math.min(0.92, cy + 0.34), 0];
    const shX = wristOrb[0] - 0.50;
    const shY = wristOrb[1] - 0.78;
    const baseCfg = { thumb: 0.72, index: 0.05, middle: 0.90, ring: 0.94, pinky: 0.94 };
    const ptsOrb = [
      wristOrb,
      ...curl('thumb', baseCfg.thumb).slice(1),
      ...curl('index', baseCfg.index),
      ...curl('middle', baseCfg.middle),
      ...curl('ring', baseCfg.ring),
      ...curl('pinky', baseCfg.pinky),
    ];
    return ptsOrb.map(([x, y, z]) => ({
      x: Number((x + shX).toFixed(4)),
      y: Number((y + shY).toFixed(4)),
      z: Number(z.toFixed(4)),
    }));
  } else if (gestureName === 'Half_Heart') {
    const dy = Math.sin(t * 2.2) * 0.012;
    const ptsHeart = [
      [0.31, 0.72, 0.0],
      [0.39, 0.72, 0.01], [0.46, 0.70, 0.0], [0.52, 0.72, -0.01], [0.56, 0.75, -0.02],
      [0.45, 0.54, 0.04], [0.50, 0.48, 0.03], [0.54, 0.48, 0.02], [0.56, 0.50, 0.01],
      [0.44, 0.53, 0.02], [0.49, 0.45, 0.01], [0.54, 0.46, 0.0],  [0.56, 0.50, 0.0],
      [0.42, 0.52, -0.01],[0.48, 0.45, -0.02],[0.53, 0.47, -0.03],[0.56, 0.51, -0.03],
      [0.41, 0.53, -0.03],[0.47, 0.48, -0.04],[0.52, 0.50, -0.04],[0.55, 0.52, -0.04],
    ];
    return ptsHeart.map(([x, y, z]) => ({
      x: Number(x.toFixed(4)),
      y: Number((y + dy).toFixed(4)),
      z: Number(z.toFixed(4)),
    }));
  }

  const wrist = [0.50 + Math.sin(t * 2.2) * 0.03, 0.78 + Math.cos(t * 1.7) * 0.015, 0];
  const shiftX = wrist[0] - 0.50;
  const shiftY = wrist[1] - 0.78;

  const th = curl('thumb', cfg.thumb).slice(1);
  const ix = curl('index', cfg.index);
  const md = curl('middle', cfg.middle);
  const rg = curl('ring', cfg.ring);
  const pk = curl('pinky', cfg.pinky);

  const pts = [wrist, ...th, ...ix, ...md, ...rg, ...pk];
  return pts.map(([x, y, z]) => ({
    x: Number((x + shiftX).toFixed(4)),
    y: Number((y + shiftY).toFixed(4)),
    z: Number(z.toFixed(4)),
  }));
}

function buildDemoRecording() {
  const sequence = [
    { gesture: 'Open_Palm', durMs: 1100 },
    { gesture: 'Victory', durMs: 900 },
    { gesture: 'Pointing_Up', durMs: 1000 },
    { gesture: 'Closed_Fist', durMs: 900 },
  ];
  const frames = [];
  let tMs = 0;
  const stepMs = 40; // 25 fps
  for (const seg of sequence) {
    const n = Math.round(seg.durMs / stepMs);
    for (let i = 0; i < n; i++) {
      const lm = buildSyntheticHandPose(seg.gesture, tMs * 0.001);
      const pinch = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y);
      frames.push({
        t_ms: tMs,
        source: 'DEMO_SYNTHETIC',
        gesture: seg.gesture,
        confidence: 0.96,
        handCenter: [Number(lm[9].x.toFixed(4)), Number(lm[9].y.toFixed(4))],
        pinchDist: Number(pinch.toFixed(4)),
        landmarks: lm.map((p) => [p.x, p.y, p.z]),
      });
      tMs += stepMs;
    }
  }
  return {
    version: '1.0',
    app: 'MerryChristmas-MediaPipe-Gesture',
    createdAt: new Date().toISOString(),
    fps: 25,
    durationMs: tMs,
    frameCount: frames.length,
    gesturesUsed: sequence.map((s) => s.gesture),
    frames,
  };
}

// --- DOM References ---
const drawer = document.getElementById('gesture-drawer');
const btnPanelToggle = document.getElementById('btn-gesture-panel');
const btnDrawerClose = document.getElementById('btn-drawer-close');
const btnCamStart = document.getElementById('btn-cam-start');
const btnCamStop = document.getElementById('btn-cam-stop');
const camNotice = document.getElementById('gesture-cam-notice');
const videoEl = document.getElementById('gesture-video');
const previewCanvas = document.getElementById('gesture-canvas');
const previewCtx = previewCanvas?.getContext('2d');

const statSource = document.getElementById('stat-source');
const statGesture = document.getElementById('stat-gesture');
const statConfidence = document.getElementById('stat-confidence');
const statPalm = document.getElementById('stat-palm');
const statPinch = document.getElementById('stat-pinch');
const statStrip = document.getElementById('stat-strip');
const statHeart = document.getElementById('stat-heart');
const statFx = document.getElementById('stat-fx');

const btnRecToggle = document.getElementById('btn-rec-toggle');
const btnRecPlay = document.getElementById('btn-rec-play');
const btnRecExport = document.getElementById('btn-rec-export');
const btnRecDemo = document.getElementById('btn-rec-demo');
const btnRecUserStrip = document.getElementById('btn-rec-user-strip');
const btnRecUserHeart = document.getElementById('btn-rec-user-heart');
const inputImportJson = document.getElementById('input-json-import');
const recStatusText = document.getElementById('rec-status');
const recJsonPreview = document.getElementById('rec-json-preview');

const sliderSpread = document.getElementById('slider-spread');
const sliderStrip = document.getElementById('slider-strip');
const sliderBloom = document.getElementById('slider-bloom');
const sliderSnow = document.getElementById('slider-snow');
const sliderOrbit = document.getElementById('slider-orbit');
const valSpread = document.getElementById('val-spread');
const valStrip = document.getElementById('val-strip');
const valBloom = document.getElementById('val-bloom');
const valSnow = document.getElementById('val-snow');
const valOrbit = document.getElementById('val-orbit');

// --- Runtime State ---
let recognizer = null;
let recognizerInitPromise = null;
let webcamStream = null;
let webcamRunning = false;
let lastVideoTime = -1;

let activeSource = 'IDLE';
let currentGesture = 'None';
let currentConfidence = 0;
let currentLandmarks = null;
let lastDetectedGesture = 'None';
let streakCount = 0;
let stableGesture = 'None';
let lastEdgeFiredGesture = 'None';

let isRecording = false;
let recordStartMs = 0;
let lastRecordSampleMs = -999;
let recordedPayload = null;
let recordedFrames = [];

let isPlayingBack = false;
let playbackStartMs = 0;
let playbackCursor = 0;
let playbackAppliedCursor = -1;
let lastSimKeyTime = 0;
let simHoldGesture = null;

let heartStreakCount = 0;
let heartMissCount = 0;
let heartEdgeFired = false;

// --- C-Shape Half-Heart Hand Pose Detector (Matched to hand_heart.json Geometry) ---
function isHalfHeartPose(lm) {
  if (!lm || lm.length < 21) return false;
  const wrist = lm[0];
  const t4 = lm[4];
  const i6 = lm[6];
  const i8 = lm[8];
  const m9 = lm[9];
  const m10 = lm[10];
  const m12 = lm[12];
  const palm = Math.hypot(m9.x - wrist.x, m9.y - wrist.y);
  if (palm < 0.04) return false;

  const horizLean = Math.abs(m9.x - wrist.x) / palm;
  const cGapY = (t4.y - i8.y) / palm;
  const tipAlignX = Math.abs(t4.x - i8.x) / palm;
  const sideSign = m9.x - wrist.x >= 0 ? 1 : -1;
  const iReachX = ((i8.x - wrist.x) * sideSign) / palm;
  const tReachX = ((t4.x - wrist.x) * sideSign) / palm;
  const pipToTipY = (i8.y - i6.y) / palm;
  const midPipToTipY = (m12.y - m10.y) / palm;

  return (
    horizLean >= 0.35
    && cGapY >= 0.60
    && cGapY <= 1.75
    && tipAlignX <= 0.45
    && iReachX >= 0.70
    && tReachX >= 0.70
    && pipToTipY >= -0.20
    && midPipToTipY >= -0.20
  );
}

// --- Index-Tip Circular Rotation Tracker (Toggle Add / Close Top-to-Bottom Light Strip) ---
class HandRotationTracker {
  constructor() {
    this.reset(0);
  }

  reset(currentStripProgress = 0) {
    this.arm(currentStripProgress);
  }

  arm(currentStripProgress = 0) {
    this.hist = [];
    this.trailPts = [];
    this.velEma = 0;
    this.spinSign = 0; // +1 clockwise when active
    this.mode = currentStripProgress >= 0.85 ? 'remove' : 'add';
    this.progress = this.mode === 'remove'
      ? currentStripProgress
      : (currentStripProgress <= 0.05 ? 0 : currentStripProgress);
    this.strokeDone = false;
    this.center = null;
    this.isActivelySpinning = false;
    this.handLostSinceMs = null;
    this.restSinceMs = null;
  }

  push(landmarks, nowMs, currentStripProgress = 0) {
    if (!landmarks || landmarks.length < 9) {
      this.isActivelySpinning = false;
      this.restSinceMs = null;
      if (this.handLostSinceMs === null) this.handLostSinceMs = nowMs;
      if (nowMs - this.handLostSinceMs > 320 && (this.strokeDone || this.hist.length > 0)) {
        this.arm(currentStripProgress);
      }
      return null;
    }

    this.handLostSinceMs = null;

    if (this.strokeDone) {
      const tip = landmarks[8];
      const prev = this.hist.length ? this.hist[this.hist.length - 1] : null;
      const moved = prev ? Math.hypot(tip.x - prev.x, tip.y - prev.y) : 0;
      this.hist.push({ x: tip.x, y: tip.y, t: nowMs });
      if (this.hist.length > 12) this.hist.shift();

      if (moved < 0.012) {
        if (this.restSinceMs === null) this.restSinceMs = nowMs;
        if (nowMs - this.restSinceMs > 650) {
          this.arm(currentStripProgress);
        }
      } else {
        this.restSinceMs = null;
      }
      this.isActivelySpinning = false;
      return null;
    }

    const pt = { x: landmarks[8].x, y: landmarks[8].y, t: nowMs };
    this.hist.push(pt);
    if (this.hist.length > 22) this.hist.shift();
    this.trailPts.push(pt);
    if (this.trailPts.length > 28) this.trailPts.shift();

    if (this.hist.length < 8) {
      this.isActivelySpinning = false;
      return null;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of this.hist) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }

    if (Math.max(maxX - minX, maxY - minY) < 0.07) {
      this.velEma *= 0.85;
      this.isActivelySpinning = false;
      return null;
    }

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    this.center = { x: cx, y: cy };

    const prev = this.hist[this.hist.length - 2];
    const curr = this.hist[this.hist.length - 1];
    const r1 = Math.hypot(prev.x - cx, prev.y - cy);
    const r2 = Math.hypot(curr.x - cx, curr.y - cy);
    if (r1 <= 0.025 || r2 <= 0.025) {
      this.isActivelySpinning = false;
      return null;
    }

    let da = Math.atan2(curr.y - cy, curr.x - cx) - Math.atan2(prev.y - cy, prev.x - cx);
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    da = Math.max(-0.85, Math.min(0.85, da));

    this.velEma = this.velEma * 0.78 + da * 0.22;

    const strokeTraveled = this.mode === 'add' ? this.progress : (1 - this.progress);
    if (strokeTraveled <= 0.08 && this.velEma > 0.09) {
      this.spinSign = 1;
    }

    if (this.spinSign === 1 && da > 0) {
      const step = da / (6.4 * Math.PI);
      if (this.mode === 'add') {
        this.progress = Math.min(1, this.progress + step);
        if (this.progress >= 0.999) {
          this.progress = 1;
          this.strokeDone = true;
          this.restSinceMs = null;
        }
      } else {
        this.progress = Math.max(0, this.progress - step);
        if (this.progress <= 0.005) {
          this.progress = 0;
          this.strokeDone = true;
          this.restSinceMs = null;
        }
      }
      this.isActivelySpinning = Math.abs(this.velEma) > 0.04;
      return {
        mode: this.mode,
        dir: this.spinSign,
        progress: this.progress,
        done: this.strokeDone,
        cx,
        cy,
        velEma: this.velEma,
      };
    }

    this.isActivelySpinning = false;
    return null;
  }
}

const handRotationTracker = new HandRotationTracker();

// --- Drawer Open / Close ---
const params = new URLSearchParams(location.search);
if (params.get('panel') === 'open' && drawer) {
  toggleDrawer(true);
}

function toggleDrawer(force) {
  if (!drawer) return;
  const next = typeof force === 'boolean' ? force : !drawer.classList.contains('open');
  drawer.classList.toggle('open', next);
  if (btnPanelToggle) {
    btnPanelToggle.textContent = next ? '✋ 关闭手势面板' : '✋ 手势调试';
  }
  if (next && !recognizerInitPromise) {
    ensureRecognizer().catch((err) => {
      if (camNotice) camNotice.textContent = `MediaPipe 初始化降级 (${err.message || err}) · 键盘与 JSON 调试可用`;
    });
  }
}

btnPanelToggle?.addEventListener('click', () => toggleDrawer());
btnDrawerClose?.addEventListener('click', () => toggleDrawer(false));

// --- MediaPipe Loader ---
async function ensureRecognizer() {
  if (recognizer) return recognizer;
  if (recognizerInitPromise) return recognizerInitPromise;

  recognizerInitPromise = (async () => {
    if (camNotice) camNotice.textContent = '正在加载本地 MediaPipe WASM 与手势模型...';
    const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
    try {
      recognizer = await GestureRecognizer.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
      });
    } catch {
      recognizer = await GestureRecognizer.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 1,
      });
    }
    if (camNotice) camNotice.textContent = 'MediaPipe 模型已就绪 · 可开启摄像头，或用键盘按键 / JSON 回放调试';
    return recognizer;
  })();

  return recognizerInitPromise;
}

// --- Webcam Lifecycle ---
async function startWebcam() {
  if (webcamRunning) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (camNotice) camNotice.textContent = '当前环境不支持摄像头 API，请使用下方键盘按键或示例 JSON 调试。';
    return;
  }
  try {
    await ensureRecognizer();
    webcamStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    if (videoEl) {
      videoEl.srcObject = webcamStream;
      await videoEl.play();
    }
    webcamRunning = true;
    isPlayingBack = false;
    activeSource = 'WEBCAM_MEDIAPIPE';
    if (camNotice) camNotice.textContent = '摄像头已开启 · 对准手掌即可识别并触发树特效';
    if (btnCamStart) btnCamStart.disabled = true;
    if (btnCamStop) btnCamStop.disabled = false;
  } catch (err) {
    if (camNotice) {
      camNotice.textContent = `未获取到摄像头（${err.name || 'Blocked'}），可使用键盘按键或 JSON 回放进行调试与录制`;
    }
  }
}

function stopWebcam() {
  webcamRunning = false;
  if (webcamStream) {
    for (const tr of webcamStream.getTracks()) tr.stop();
    webcamStream = null;
  }
  if (videoEl) videoEl.srcObject = null;
  if (!isPlayingBack) activeSource = 'IDLE';
  if (camNotice) camNotice.textContent = '摄像头已关闭 · 可用键盘按键模拟手势或导入/回放 JSON';
  if (btnCamStart) btnCamStart.disabled = false;
  if (btnCamStop) btnCamStop.disabled = true;
}

btnCamStart?.addEventListener('click', startWebcam);
btnCamStop?.addEventListener('click', stopWebcam);

// --- Apply Recognized or Simulated Gesture Frame to Tree FX & Telemetry ---
function processGestureFrame({ source, gesture, confidence, landmarks, rawSource = null, timestampMs = null }) {
  activeSource = source;
  currentGesture = gesture || 'None';
  currentConfidence = confidence || 0;
  currentLandmarks = landmarks || null;

  let palmX = 0.5;
  let palmY = 0.5;
  let pinchDist = null;
  if (landmarks && landmarks.length >= 21) {
    palmX = landmarks[9].x;
    palmY = landmarks[9].y;
    pinchDist = Math.hypot(landmarks[4].x - landmarks[8].x, landmarks[4].y - landmarks[8].y);
    sceneFxApi.setHandSteering({
      active: source === 'WEBCAM_MEDIAPIPE' || source === 'JSON_PLAYBACK',
      handX: palmX,
      pinch: pinchDist,
    });
  } else {
    sceneFxApi.setHandSteering({ active: false });
  }

  // Hysteresis for real camera detection (live or recorded webcam JSON); instant for keyboard / synthetic demo
  const useHysteresis = source === 'WEBCAM_MEDIAPIPE' || (source === 'JSON_PLAYBACK' && rawSource === 'WEBCAM_MEDIAPIPE');
  if (useHysteresis) {
    if (currentGesture === lastDetectedGesture) {
      streakCount++;
    } else {
      lastDetectedGesture = currentGesture;
      streakCount = 1;
    }
    if (streakCount >= 3 && currentGesture !== 'None') {
      const isEdge = currentGesture !== lastEdgeFiredGesture;
      stableGesture = currentGesture;
      lastEdgeFiredGesture = currentGesture;
      sceneFxApi.triggerGesture(stableGesture, { isEdgeTrigger: isEdge });
    } else if (streakCount >= 6 && currentGesture === 'None') {
      stableGesture = 'None';
      lastEdgeFiredGesture = 'None';
    }
  } else if (currentGesture && currentGesture !== 'None') {
    const isEdge = currentGesture !== lastEdgeFiredGesture || source === 'KEYBOARD_SIM';
    stableGesture = currentGesture;
    lastEdgeFiredGesture = currentGesture;
    sceneFxApi.triggerGesture(currentGesture, { isEdgeTrigger: isEdge });
  }

  // Custom geometric Half-Heart C-pose detection (works for both webcam and recorded JSON)
  if (source === 'WEBCAM_MEDIAPIPE' || source === 'JSON_PLAYBACK') {
    if (isHalfHeartPose(landmarks)) {
      heartStreakCount++;
      heartMissCount = 0;
      if (heartStreakCount >= 4 && !heartEdgeFired) {
        heartEdgeFired = true;
        sceneFxApi.triggerGesture('Half_Heart', { isEdgeTrigger: true });
      }
      if (heartEdgeFired) {
        currentGesture = 'Half_Heart';
        currentConfidence = Math.max(currentConfidence, 0.96);
      }
    } else {
      heartStreakCount = 0;
      heartMissCount++;
      if (heartMissCount >= 8) {
        heartEdgeFired = false;
      }
    }
  }

  // Continuous circular hand-motion tracking -> toggle add / close 3D spiral light strip
  if (source === 'WEBCAM_MEDIAPIPE' || source === 'JSON_PLAYBACK') {
    const curStripP = sceneFxApi.getState().targetStripProgress;
    const rot = handRotationTracker.push(landmarks, timestampMs ?? performance.now(), curStripP);
    if (rot) {
      sceneFxApi.setSpiralLightStrip({
        dir: rot.dir,
        progress: rot.progress,
        mode: rot.mode,
      });
    }
  }

  // Capture recording frame (~30fps max)
  if (isRecording) {
    const now = performance.now();
    if (now - lastRecordSampleMs >= 33) {
      lastRecordSampleMs = now;
      recordedFrames.push({
        t_ms: Math.round(now - recordStartMs),
        source,
        gesture: currentGesture,
        confidence: Number(currentConfidence.toFixed(3)),
        handCenter: [Number(palmX.toFixed(4)), Number(palmY.toFixed(4))],
        pinchDist: pinchDist !== null ? Number(pinchDist.toFixed(4)) : null,
        landmarks: landmarks ? landmarks.map((p) => [
          Number(p.x.toFixed(4)),
          Number(p.y.toFixed(4)),
          Number((p.z || 0).toFixed(4)),
        ]) : [],
      });
      updateRecorderUI();
    }
  }

  updateTelemetryUI({ palmX, palmY, pinchDist });
}

function updateTelemetryUI({ palmX = 0.5, palmY = 0.5, pinchDist = null } = {}) {
  const meta = GESTURE_META[currentGesture] || GESTURE_META.None;
  const fxState = sceneFxApi.getState();

  if (statSource) statSource.textContent = activeSource;
  if (statGesture) statGesture.textContent = currentGesture === 'None' ? 'None' : `${currentGesture} (${meta.label.split('·')[0].trim()})`;
  if (statConfidence) statConfidence.textContent = `${Math.round(currentConfidence * 100)}%`;
  if (statPalm) statPalm.textContent = currentLandmarks ? `(${palmX.toFixed(2)}, ${palmY.toFixed(2)})` : '--';
  if (statPinch) statPinch.textContent = pinchDist !== null ? pinchDist.toFixed(3) : '--';
  if (statStrip) {
    const pct = Math.round(fxState.targetStripProgress * 100);
    if (pct > 0) {
      statStrip.textContent = fxState.stripActionMode === 'remove' ? `✕ 关闭中 ${pct}%` : `↻ 顺时针 ${pct}%`;
    } else {
      statStrip.textContent = fxState.stripActionMode === 'remove' ? '已关闭 (0%)' : '待机 (0%)';
    }
  }
  if (statHeart) {
    const styles = sceneFxApi.getHeartStyles();
    const st = styles.find((s) => s.id === fxState.heartStyle) || styles[0];
    statHeart.textContent = fxState.heartActive ? `💖 已生成 · ${st.short}` : `待机 · ${st.short}`;
  }
  if (statFx) statFx.textContent = fxState.activeEffectLabel;

  // Highlight matching debug key button & heart style choice
  document.querySelectorAll('[data-sim-gesture]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.simGesture === currentGesture);
  });
  document.querySelectorAll('[data-heart-style]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.heartStyle === fxState.heartStyle);
  });

  if (sliderSpread && Math.abs(Number(sliderSpread.value) - fxState.targetSpread) > 0.02 && document.activeElement !== sliderSpread) {
    sliderSpread.value = fxState.targetSpread.toFixed(2);
    if (valSpread) valSpread.textContent = fxState.targetSpread.toFixed(2);
  }
  if (sliderStrip && Math.abs(Number(sliderStrip.value) - fxState.targetStripProgress) > 0.02 && document.activeElement !== sliderStrip) {
    sliderStrip.value = fxState.targetStripProgress.toFixed(2);
    if (valStrip) valStrip.textContent = `${Math.round(fxState.targetStripProgress * 100)}%`;
  }
}

// --- 21-Point Skeleton Canvas Drawer ---
function drawDebugPreview() {
  if (!previewCtx || !previewCanvas) return;
  const w = previewCanvas.width;
  const h = previewCanvas.height;
  previewCtx.clearRect(0, 0, w, h);

  if (webcamRunning && videoEl && videoEl.readyState >= 2) {
    previewCtx.save();
    previewCtx.scale(-1, 1);
    previewCtx.drawImage(videoEl, -w, 0, w, h);
    previewCtx.restore();
    previewCtx.fillStyle = 'rgba(5, 12, 32, 0.25)';
    previewCtx.fillRect(0, 0, w, h);
  } else {
    const gr = previewCtx.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#07122e');
    gr.addColorStop(1, '#0b1c42');
    previewCtx.fillStyle = gr;
    previewCtx.fillRect(0, 0, w, h);
    // Subtle reference grid
    previewCtx.strokeStyle = 'rgba(130, 175, 255, 0.10)';
    previewCtx.lineWidth = 1;
    for (let x = 28; x < w; x += 28) {
      previewCtx.beginPath(); previewCtx.moveTo(x, 0); previewCtx.lineTo(x, h); previewCtx.stroke();
    }
    for (let y = 28; y < h; y += 28) {
      previewCtx.beginPath(); previewCtx.moveTo(0, y); previewCtx.lineTo(w, y); previewCtx.stroke();
    }
  }

  if (handRotationTracker.trailPts.length >= 2) {
    const pts = handRotationTracker.trailPts;
    const isRemoveMode = handRotationTracker.mode === 'remove';
    for (let i = 1; i < pts.length; i++) {
      const a = (i / pts.length) * 0.92;
      previewCtx.strokeStyle = isRemoveMode
        ? `rgba(107, 229, 255, ${a.toFixed(2)})`
        : `rgba(255, 217, 102, ${a.toFixed(2)})`;
      previewCtx.lineWidth = 1.6 + (i / pts.length) * 2.4;
      previewCtx.beginPath();
      previewCtx.moveTo(pts[i - 1].x * w, pts[i - 1].y * h);
      previewCtx.lineTo(pts[i].x * w, pts[i].y * h);
      previewCtx.stroke();
    }
    if (handRotationTracker.center && handRotationTracker.spinSign !== 0) {
      const c = handRotationTracker.center;
      previewCtx.strokeStyle = isRemoveMode ? 'rgba(255, 120, 140, 0.78)' : 'rgba(107, 229, 255, 0.72)';
      previewCtx.lineWidth = 1.4;
      previewCtx.beginPath();
      previewCtx.arc(c.x * w, c.y * h, 10, 0, Math.PI * 2);
      previewCtx.stroke();
    }
  }

  if (currentLandmarks && currentLandmarks.length >= 21) {
    // Draw bones
    previewCtx.strokeStyle = '#6be5ff';
    previewCtx.lineWidth = 2.2;
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = currentLandmarks[a];
      const pb = currentLandmarks[b];
      previewCtx.beginPath();
      previewCtx.moveTo(pa.x * w, pa.y * h);
      previewCtx.lineTo(pb.x * w, pb.y * h);
      previewCtx.stroke();
    }

    // Pinch line between Thumb Tip (4) and Index Tip (8)
    const t4 = currentLandmarks[4];
    const i8 = currentLandmarks[8];
    previewCtx.strokeStyle = '#ffd966';
    previewCtx.setLineDash([4, 3]);
    previewCtx.beginPath();
    previewCtx.moveTo(t4.x * w, t4.y * h);
    previewCtx.lineTo(i8.x * w, i8.y * h);
    previewCtx.stroke();
    previewCtx.setLineDash([]);

    // Draw 21 landmark dots
    for (let i = 0; i < currentLandmarks.length; i++) {
      const p = currentLandmarks[i];
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      previewCtx.fillStyle = isTip ? '#ffd966' : '#ffffff';
      previewCtx.beginPath();
      previewCtx.arc(p.x * w, p.y * h, isTip ? 4.2 : 2.6, 0, Math.PI * 2);
      previewCtx.fill();
    }
  } else {
    previewCtx.fillStyle = 'rgba(180, 210, 255, 0.55)';
    previewCtx.font = '11px "Segoe UI", sans-serif';
    previewCtx.textAlign = 'center';
    previewCtx.fillText('按 [1-8] 或开启摄像头 / 回放 JSON 显示手势骨架', w * 0.5, h * 0.5);
  }

  // Status pill on canvas corner
  previewCtx.fillStyle = 'rgba(6, 14, 34, 0.78)';
  previewCtx.fillRect(8, 8, 168, 22);
  previewCtx.fillStyle = isRecording ? '#ff6b7a' : '#ffd966';
  previewCtx.font = 'bold 11px monospace';
  previewCtx.textAlign = 'left';
  let tag = isRecording ? `REC ● ${recordedFrames.length}f` : `${activeSource === 'IDLE' ? 'READY' : currentGesture}`;
  if (!isRecording && handRotationTracker.spinSign !== 0) {
    if (handRotationTracker.mode === 'remove') {
      tag = `✕ OFF ${Math.round(handRotationTracker.progress * 100)}%`;
    } else if (handRotationTracker.progress > 0.01) {
      tag = `↻ CW ${Math.round(handRotationTracker.progress * 100)}%`;
    }
  }
  previewCtx.fillText(tag, 14, 23);
}

// --- Gesture Recording & JSON File Export / Import / Playback ---
function buildRecordedJsonPayload() {
  const dur = recordedFrames.length ? recordedFrames[recordedFrames.length - 1].t_ms : 0;
  const counts = {};
  for (const f of recordedFrames) {
    counts[f.gesture] = (counts[f.gesture] || 0) + 1;
  }
  return {
    version: '1.0',
    app: 'MerryChristmas-MediaPipe-Gesture',
    createdAt: new Date().toISOString(),
    durationMs: dur,
    frameCount: recordedFrames.length,
    gestureSummary: counts,
    frames: recordedFrames,
  };
}

function updateRecorderUI() {
  if (btnRecToggle) {
    btnRecToggle.textContent = isRecording ? '⏹ 停止录制 (V)' : '⏺ 开始录制 (V)';
    btnRecToggle.classList.toggle('recording', isRecording);
  }
  if (recStatusText) {
    if (isRecording) {
      const sec = ((performance.now() - recordStartMs) / 1000).toFixed(1);
      recStatusText.textContent = `录制中: ${recordedFrames.length} 帧 · ${sec}s`;
    } else if (isPlayingBack && recordedPayload) {
      recStatusText.textContent = `回放中: ${playbackCursor}/${recordedPayload.frames.length} 帧`;
    } else if (recordedPayload) {
      recStatusText.textContent = `已就绪: ${recordedPayload.frameCount} 帧 (${(recordedPayload.durationMs / 1000).toFixed(1)}s)`;
    } else {
      recStatusText.textContent = '尚未录制（可用摄像头或键盘按键录制）';
    }
  }
  const hasPayload = Boolean(recordedPayload && recordedPayload.frames && recordedPayload.frames.length);
  if (btnRecPlay) btnRecPlay.disabled = !hasPayload || isRecording;
  if (btnRecExport) btnRecExport.disabled = !hasPayload || isRecording;
  if (recJsonPreview && recordedPayload) {
    const sample = {
      version: recordedPayload.version,
      durationMs: recordedPayload.durationMs,
      frameCount: recordedPayload.frameCount,
      gestureSummary: recordedPayload.gestureSummary,
      firstFrame: recordedPayload.frames[0],
    };
    recJsonPreview.textContent = JSON.stringify(sample, null, 2);
  }
}

function toggleRecording() {
  if (!isRecording) {
    isPlayingBack = false;
    isRecording = true;
    recordedFrames = [];
    recordStartMs = performance.now();
    lastRecordSampleMs = -999;
    // Immediately sample current state so pressing V + 1..5 produces crisp frames right away
    processGestureFrame({
      source: webcamRunning ? 'WEBCAM_MEDIAPIPE' : 'KEYBOARD_SIM',
      gesture: webcamRunning ? currentGesture : (currentGesture === 'None' ? 'Open_Palm' : currentGesture),
      confidence: currentConfidence || (webcamRunning ? 0 : 0.95),
      landmarks: currentLandmarks || (webcamRunning ? [] : buildSyntheticHandPose('Open_Palm', 0)),
    });
  } else {
    isRecording = false;
    recordedPayload = buildRecordedJsonPayload();
  }
  updateRecorderUI();
}

function startPlayback(payload = recordedPayload) {
  if (!payload || !payload.frames || !payload.frames.length) return;
  if (webcamRunning) stopWebcam();
  isRecording = false;
  simHoldGesture = null;
  const curStripP = sceneFxApi.getState().targetStripProgress;
  const hasWebcamSource = payload.frames.some((fr) => fr.source === 'WEBCAM_MEDIAPIPE');
  sceneFxApi.triggerGesture(hasWebcamSource ? 'Reset_Keep_Strip' : 'Reset');
  handRotationTracker.arm(hasWebcamSource ? curStripP : 0);
  recordedPayload = payload;
  isPlayingBack = true;
  playbackStartMs = performance.now();
  playbackCursor = 0;
  playbackAppliedCursor = -1;
  streakCount = 0;
  lastDetectedGesture = 'None';
  lastEdgeFiredGesture = 'None';
  heartStreakCount = 0;
  heartMissCount = 0;
  heartEdgeFired = false;
  updateRecorderUI();
}

async function loadAndPlayUserJson(jsonUrl, labelText) {
  try {
    if (recStatusText) recStatusText.textContent = labelText;
    const resp = await fetch(jsonUrl, { cache: 'no-store' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const parsed = await resp.json();
    if (!parsed || !Array.isArray(parsed.frames)) throw new Error('JSON 缺少 frames');
    recordedPayload = parsed;
    updateRecorderUI();
    startPlayback(parsed);
    return parsed;
  } catch (err) {
    if (recStatusText) recStatusText.textContent = `加载手势 JSON 失败: ${err.message}`;
    return null;
  }
}

const loadAndPlayUserStripJson = () => loadAndPlayUserJson(USER_STRIP_JSON_PATH, '正在加载灯带手势 JSON...');
const loadAndPlayUserHeartJson = () => loadAndPlayUserJson(USER_HEART_JSON_PATH, '正在加载比心手势 JSON...');

function exportRecordedJson() {
  const payload = isRecording ? buildRecordedJsonPayload() : recordedPayload;
  if (!payload || !payload.frames || !payload.frames.length) return;
  const text = JSON.stringify(payload, null, 2);
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `christmas-gesture-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

btnRecToggle?.addEventListener('click', toggleRecording);
btnRecPlay?.addEventListener('click', () => startPlayback(recordedPayload));
btnRecExport?.addEventListener('click', exportRecordedJson);
btnRecUserStrip?.addEventListener('click', () => loadAndPlayUserStripJson());
btnRecUserHeart?.addEventListener('click', () => loadAndPlayUserHeartJson());

document.querySelectorAll('[data-heart-style]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sceneFxApi.setHeartStyle(btn.dataset.heartStyle, { activate: true });
    updateTelemetryUI();
  });
});
btnRecDemo?.addEventListener('click', () => {
  recordedPayload = buildDemoRecording();
  updateRecorderUI();
  startPlayback(recordedPayload);
});

inputImportJson?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      if (!parsed || !Array.isArray(parsed.frames)) {
        throw new Error('缺少 frames 数组');
      }
      recordedPayload = parsed;
      updateRecorderUI();
      startPlayback(parsed);
    } catch (err) {
      if (recStatusText) recStatusText.textContent = `JSON 导入失败: ${err.message}`;
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

// --- Keyboard & Debug Button Triggers ---
function triggerKeyboardOrDebugGesture(gestureName) {
  isPlayingBack = false;
  if (gestureName === 'Reset' || gestureName === 'Clear_Strip') {
    handRotationTracker.reset();
  }
  if (gestureName === 'Reset') {
    simHoldGesture = null;
    currentGesture = 'None';
    currentConfidence = 0;
    currentLandmarks = null;
    activeSource = 'IDLE';
    lastEdgeFiredGesture = 'None';
    sceneFxApi.triggerGesture('Reset');
    updateTelemetryUI();
    return;
  }
  if (gestureName === 'Spiral_CW') {
    handRotationTracker.reset();
  }

  simHoldGesture = gestureName;
  lastSimKeyTime = performance.now();
  const lm = buildSyntheticHandPose(gestureName, lastSimKeyTime * 0.001);
  processGestureFrame({
    source: 'KEYBOARD_SIM',
    gesture: gestureName,
    confidence: 0.99,
    landmarks: lm,
  });
  if (gestureName === 'Spiral_CW') {
    handRotationTracker.arm(sceneFxApi.getState().targetStripProgress);
    updateTelemetryUI({ palmX: lm[9].x, palmY: lm[9].y });
  }
}

document.querySelectorAll('[data-sim-gesture]').forEach((btn) => {
  btn.addEventListener('click', () => {
    triggerKeyboardOrDebugGesture(btn.dataset.simGesture);
  });
});

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.key === '1') triggerKeyboardOrDebugGesture('Open_Palm');
  else if (e.key === '2') triggerKeyboardOrDebugGesture('Closed_Fist');
  else if (e.key === '3') triggerKeyboardOrDebugGesture('Victory');
  else if (e.key === '5') triggerKeyboardOrDebugGesture('Pointing_Up');
  else if (e.key === '6') triggerKeyboardOrDebugGesture('Spiral_CW');
  else if (e.key === '8') triggerKeyboardOrDebugGesture('Clear_Strip');
  else if (e.key === '9') triggerKeyboardOrDebugGesture('Half_Heart');
  else if (e.key === '0') triggerKeyboardOrDebugGesture('Reset');
  else if (e.key === 'g' || e.key === 'G') toggleDrawer();
  else if (e.key === 'v' || e.key === 'V') toggleRecording();
  else if (e.code === 'Space') {
    e.preventDefault();
    document.getElementById('btn-spin')?.click();
  } else if (e.key === 'b' || e.key === 'B') {
    document.getElementById('btn-bloom')?.click();
  } else if (e.key === 'l' || e.key === 'L') {
    document.getElementById('btn-lights')?.click();
  } else if (e.key === 'r' || e.key === 'R') {
    document.getElementById('btn-reset')?.click();
  }
});

// --- Debug Tuning Sliders ---
sliderSpread?.addEventListener('input', () => {
  const v = Number(sliderSpread.value);
  if (valSpread) valSpread.textContent = v.toFixed(2);
  sceneFxApi.setSpreadTarget(v);
});
sliderStrip?.addEventListener('input', () => {
  const v = Number(sliderStrip.value);
  if (valStrip) valStrip.textContent = `${Math.round(v * 100)}%`;
  sceneFxApi.setSpiralLightStrip({ progress: v, instant: true });
});
sliderBloom?.addEventListener('input', () => {
  const v = Number(sliderBloom.value);
  if (valBloom) valBloom.textContent = v.toFixed(2);
  sceneFxApi.setBloomStrength(v);
});
sliderSnow?.addEventListener('input', () => {
  const v = Number(sliderSnow.value);
  if (valSnow) valSnow.textContent = v.toFixed(2);
  sceneFxApi.setSnowSpeedBase(v);
});
sliderOrbit?.addEventListener('input', () => {
  const v = Number(sliderOrbit.value);
  if (valOrbit) valOrbit.textContent = v.toFixed(2);
  sceneFxApi.setOrbitSpeedBase(v);
});

// --- Main Loop for Webcam Inference, JSON Playback, and Preview Canvas ---
function tickGestureLoop() {
  const now = performance.now();

  if (webcamRunning && recognizer && videoEl && videoEl.readyState >= 2) {
    if (videoEl.currentTime !== lastVideoTime) {
      lastVideoTime = videoEl.currentTime;
      const res = recognizer.recognizeForVideo(videoEl, now);
      const lm = res?.landmarks?.[0] || null;
      const topG = res?.gestures?.[0]?.[0];
      // Mirror X coordinate so mirrored video preview aligns intuitively with left/right hand motion
      const mirroredLm = lm ? lm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })) : null;
      processGestureFrame({
        source: 'WEBCAM_MEDIAPIPE',
        gesture: topG ? topG.categoryName : 'None',
        confidence: topG ? topG.score : 0,
        landmarks: mirroredLm,
      });
    }
  } else if (isPlayingBack && recordedPayload && recordedPayload.frames.length) {
    const elapsedMs = now - playbackStartMs;
    const frames = recordedPayload.frames;
    let nextCursor = playbackCursor;
    while (nextCursor + 1 < frames.length && frames[nextCursor + 1].t_ms <= elapsedMs) {
      nextCursor++;
    }
    for (let c = playbackAppliedCursor + 1; c <= nextCursor; c++) {
      const f = frames[c];
      const lm = (f.landmarks || []).map(([x, y, z]) => ({ x, y, z }));
      processGestureFrame({
        source: 'JSON_PLAYBACK',
        gesture: f.gesture,
        confidence: f.confidence,
        landmarks: lm,
        rawSource: f.source || null,
        timestampMs: f.t_ms,
      });
    }
    playbackAppliedCursor = nextCursor;
    playbackCursor = nextCursor;
    updateRecorderUI();
    if (playbackCursor >= frames.length - 1 && elapsedMs > frames[frames.length - 1].t_ms + 300) {
      isPlayingBack = false;
      updateRecorderUI();
    }
  } else if (isRecording && simHoldGesture) {
    // Keep sampling live synthetic hand frames while recording keyboard debug demos
    const lm = buildSyntheticHandPose(simHoldGesture, now * 0.001);
    processGestureFrame({
      source: 'KEYBOARD_SIM',
      gesture: simHoldGesture,
      confidence: 0.99,
      landmarks: lm,
    });
  } else if (simHoldGesture && !isRecording) {
    // Gentle subtle breathing animation for active synthetic pose in preview canvas
    currentLandmarks = buildSyntheticHandPose(simHoldGesture, now * 0.001);
  }

  drawDebugPreview();
  requestAnimationFrame(tickGestureLoop);
}

updateRecorderUI();
updateTelemetryUI();
requestAnimationFrame(tickGestureLoop);

if (params.get('play') === 'strip') {
  if (drawer && !drawer.classList.contains('open')) toggleDrawer(true);
  setTimeout(() => loadAndPlayUserStripJson(), 350);
} else if (params.get('play') === 'heart') {
  if (drawer && !drawer.classList.contains('open')) toggleDrawer(true);
  setTimeout(() => loadAndPlayUserHeartJson(), 350);
}

// Expose testing & debug inspection handle
window.__gestureDebug = {
  openDrawer: () => toggleDrawer(true),
  closeDrawer: () => toggleDrawer(false),
  trigger: (g) => triggerKeyboardOrDebugGesture(g),
  setHeartStyle: (id) => {
    sceneFxApi.setHeartStyle(id, { activate: true });
    updateTelemetryUI();
  },
  startRecording: () => { if (!isRecording) toggleRecording(); },
  stopRecording: () => { if (isRecording) toggleRecording(); },
  loadDemo: () => { recordedPayload = buildDemoRecording(); updateRecorderUI(); return recordedPayload; },
  playDemo: () => startPlayback(recordedPayload || buildDemoRecording()),
  playUserStripJson: () => loadAndPlayUserStripJson(),
  playUserHeartJson: () => loadAndPlayUserHeartJson(),
  getRotationState: () => ({
    mode: handRotationTracker.mode,
    strokeDone: handRotationTracker.strokeDone,
    spinSign: handRotationTracker.spinSign,
    progress: Number(handRotationTracker.progress.toFixed(3)),
    trailCount: handRotationTracker.trailPts.length,
    fxStripDir: sceneFxApi.getState().stripDir,
    fxStripProgress: Number(sceneFxApi.getState().stripProgress.toFixed(3)),
    fxTargetStripProgress: Number(sceneFxApi.getState().targetStripProgress.toFixed(3)),
    fxActionMode: sceneFxApi.getState().stripActionMode,
  }),
  getRecordedPayload: () => recordedPayload,
  getStatus: () => ({
    source: activeSource,
    gesture: currentGesture,
    confidence: currentConfidence,
    isRecording,
    isPlayingBack,
    frameCount: recordedPayload?.frameCount ?? recordedFrames.length,
    webcamRunning,
  }),
};
