// ===============================================================================================================
// blender/gesture.js — End-User MediaPipe Webcam Hand Gesture Interaction for 3D Christmas Tree
// ===============================================================================================================

import { FilesetResolver, GestureRecognizer } from './vendor/mediapipe/vision_bundle.js';
import { sceneFxApi } from './web.js?v=20261214g';

const WASM_BASE = './blender/vendor/mediapipe/wasm';
const MODEL_PATH = './blender/vendor/mediapipe/gesture_recognizer.task';

const GESTURE_LABELS = {
  Open_Palm: '张开手掌 · 星愿绽放',
  Closed_Fist: '握拳聚拢 · 恢复树形',
  Victory: '比耶手势 · 幻彩流光',
  Pointing_Up: '食指指天 · 聚焦星芒',
  Spiral_CW: '顺时针画圈 · 绕树灯带',
  Half_Heart: '单手比心 · 漫天浮心',
};

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

// --- DOM References ---
const drawer = document.getElementById('gesture-drawer');
const btnPanelToggle = document.getElementById('btn-gesture-panel');
const btnDrawerClose = document.getElementById('btn-drawer-close');
const btnCamStart = document.getElementById('btn-cam-start');
const btnCamStop = document.getElementById('btn-cam-stop');
const camNotice = document.getElementById('gesture-cam-notice');
const activePill = document.getElementById('gesture-active-pill');
const videoEl = document.getElementById('gesture-video');
const previewCanvas = document.getElementById('gesture-canvas');
const previewCtx = previewCanvas?.getContext('2d');

// --- Runtime State ---
let recognizer = null;
let recognizerInitPromise = null;
let webcamStream = null;
let webcamRunning = false;
let lastVideoTime = -1;

let currentGesture = 'None';
let currentLandmarks = null;
let lastDetectedGesture = 'None';
let streakCount = 0;
let lastEdgeFiredGesture = 'None';

let heartStreakCount = 0;
let heartMissCount = 0;
let heartEdgeFired = false;

// --- C-Shape Half-Heart Hand Pose Detector ---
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

// --- Index-Tip Clockwise Circle Tracker (Toggle Top-to-Bottom Light Strip) ---
class HandRotationTracker {
  constructor() {
    this.arm(0);
  }

  arm(currentStripProgress = 0) {
    this.hist = [];
    this.trailPts = [];
    this.velEma = 0;
    this.spinSign = 0;
    this.mode = currentStripProgress >= 0.85 ? 'remove' : 'add';
    this.progress = this.mode === 'remove'
      ? currentStripProgress
      : (currentStripProgress <= 0.05 ? 0 : currentStripProgress);
    this.strokeDone = false;
    this.center = null;
    this.handLostSinceMs = null;
    this.restSinceMs = null;
  }

  push(landmarks, nowMs, currentStripProgress = 0) {
    if (!landmarks || landmarks.length < 9) {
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
      return null;
    }

    const pt = { x: landmarks[8].x, y: landmarks[8].y, t: nowMs };
    this.hist.push(pt);
    if (this.hist.length > 22) this.hist.shift();
    this.trailPts.push(pt);
    if (this.trailPts.length > 28) this.trailPts.shift();

    if (this.hist.length < 8) return null;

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
      return null;
    }

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    this.center = { x: cx, y: cy };

    const prev = this.hist[this.hist.length - 2];
    const curr = this.hist[this.hist.length - 1];
    if (Math.hypot(prev.x - cx, prev.y - cy) <= 0.025 || Math.hypot(curr.x - cx, curr.y - cy) <= 0.025) {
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
      return {
        mode: this.mode,
        dir: this.spinSign,
        progress: this.progress,
        done: this.strokeDone,
      };
    }

    return null;
  }
}

const handRotationTracker = new HandRotationTracker();

// --- Drawer Open / Close ---
function toggleDrawer(force) {
  if (!drawer) return;
  const next = typeof force === 'boolean' ? force : !drawer.classList.contains('open');
  drawer.classList.toggle('open', next);
  if (btnPanelToggle) {
    btnPanelToggle.textContent = next ? '✋ 收起手势' : '✋ 隔空手势';
  }
  if (next && !recognizerInitPromise) {
    ensureRecognizer().catch(() => {
      if (camNotice) camNotice.textContent = '手势引擎初始化失败，请确认浏览器支持 WebAssembly。';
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
    if (camNotice) camNotice.textContent = '正在准备手势识别引擎，请稍候...';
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
    if (camNotice) camNotice.textContent = '手势引擎已就绪 · 点击上方开启摄像头即可互动。';
    return recognizer;
  })();

  return recognizerInitPromise;
}

// --- Webcam Lifecycle ---
async function startWebcam() {
  if (webcamRunning) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (camNotice) camNotice.textContent = '当前浏览器或页面环境不支持摄像头调用（请使用 HTTPS 访问）。';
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
    handRotationTracker.arm(sceneFxApi.getState().targetStripProgress);
    if (camNotice) camNotice.textContent = '摄像头已开启 · 对准镜头比出下方手势即可触发魔法特效。';
    if (btnCamStart) btnCamStart.disabled = true;
    if (btnCamStop) btnCamStop.disabled = false;
    updateActivePill();
  } catch {
    if (camNotice) {
      camNotice.textContent = '未获得摄像头权限，请在浏览器地址栏允许访问后重试。';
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
  currentGesture = 'None';
  currentLandmarks = null;
  lastDetectedGesture = 'None';
  streakCount = 0;
  lastEdgeFiredGesture = 'None';
  heartStreakCount = 0;
  heartMissCount = 0;
  heartEdgeFired = false;
  sceneFxApi.setHandSteering({ active: false });
  handRotationTracker.arm(sceneFxApi.getState().targetStripProgress);
  if (camNotice) camNotice.textContent = '摄像头已关闭 · 您仍可通过鼠标拖拽旋转、滚轮缩放欣赏雪景。';
  if (btnCamStart) btnCamStart.disabled = false;
  if (btnCamStop) btnCamStop.disabled = true;
  updateActivePill();
}

btnCamStart?.addEventListener('click', startWebcam);
btnCamStop?.addEventListener('click', stopWebcam);

function updateActivePill() {
  if (!activePill) return;
  const fxState = sceneFxApi.getState();
  if (!webcamRunning) {
    activePill.textContent = `✨ 当前状态：${fxState.activeEffectLabel || '自然微旋'}`;
    return;
  }
  const label = GESTURE_LABELS[currentGesture];
  activePill.textContent = label
    ? `✨ 识别到：${label}`
    : `✨ 当前状态：${fxState.activeEffectLabel || '等待手势...'}`;
}

// --- Process Live Webcam Frame ---
function processWebcamFrame({ gesture, landmarks, timestampMs }) {
  currentGesture = gesture || 'None';
  currentLandmarks = landmarks || null;

  if (landmarks && landmarks.length >= 21) {
    const palmX = landmarks[9].x;
    const pinchDist = Math.hypot(landmarks[4].x - landmarks[8].x, landmarks[4].y - landmarks[8].y);
    sceneFxApi.setHandSteering({ active: true, handX: palmX, pinch: pinchDist });
  } else {
    sceneFxApi.setHandSteering({ active: false });
  }

  // Hysteresis filter for stable real-time webcam triggers
  if (currentGesture === lastDetectedGesture) {
    streakCount++;
  } else {
    lastDetectedGesture = currentGesture;
    streakCount = 1;
  }
  if (streakCount >= 3 && currentGesture !== 'None' && GESTURE_LABELS[currentGesture]) {
    const isEdge = currentGesture !== lastEdgeFiredGesture;
    lastEdgeFiredGesture = currentGesture;
    sceneFxApi.triggerGesture(currentGesture, { isEdgeTrigger: isEdge });
  } else if (streakCount >= 6 && currentGesture === 'None') {
    lastEdgeFiredGesture = 'None';
  }

  // Geometric C-pose Half-Heart detector
  if (isHalfHeartPose(landmarks)) {
    heartStreakCount++;
    heartMissCount = 0;
    if (heartStreakCount >= 4 && !heartEdgeFired) {
      heartEdgeFired = true;
      sceneFxApi.triggerGesture('Half_Heart', { isEdgeTrigger: true });
    }
    if (heartEdgeFired) currentGesture = 'Half_Heart';
  } else {
    heartStreakCount = 0;
    heartMissCount++;
    if (heartMissCount >= 8) {
      heartEdgeFired = false;
    }
  }

  // Continuous clockwise index-circle motion -> add / close spiral light strip
  const curStripP = sceneFxApi.getState().targetStripProgress;
  const rot = handRotationTracker.push(landmarks, timestampMs, curStripP);
  if (rot) {
    currentGesture = 'Spiral_CW';
    sceneFxApi.setSpiralLightStrip({
      dir: rot.dir,
      progress: rot.progress,
      mode: rot.mode,
    });
  }

  updateActivePill();
}

// --- Clean Festive Mirror Preview Canvas ---
function drawCameraPreview() {
  if (!previewCtx || !previewCanvas) return;
  const w = previewCanvas.width;
  const h = previewCanvas.height;
  previewCtx.clearRect(0, 0, w, h);

  if (webcamRunning && videoEl && videoEl.readyState >= 2) {
    previewCtx.save();
    previewCtx.scale(-1, 1);
    previewCtx.drawImage(videoEl, -w, 0, w, h);
    previewCtx.restore();
    previewCtx.fillStyle = 'rgba(5, 12, 32, 0.18)';
    previewCtx.fillRect(0, 0, w, h);
  } else {
    const gr = previewCtx.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#07122e');
    gr.addColorStop(1, '#0d1f47');
    previewCtx.fillStyle = gr;
    previewCtx.fillRect(0, 0, w, h);

    previewCtx.fillStyle = 'rgba(216, 232, 255, 0.85)';
    previewCtx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
    previewCtx.textAlign = 'center';
    previewCtx.fillText('✨ 隔空互动镜头未开启', w * 0.5, h * 0.44);
    previewCtx.fillStyle = 'rgba(158, 183, 223, 0.72)';
    previewCtx.font = '10.5px "PingFang SC", "Microsoft YaHei", sans-serif';
    previewCtx.fillText('点击下方「开启摄像头」即可手势互动', w * 0.5, h * 0.60);
    return;
  }

  // Subtle ribbon trail when circling finger for the spiral light strip
  if (handRotationTracker.trailPts.length >= 2) {
    const pts = handRotationTracker.trailPts;
    const isRemoveMode = handRotationTracker.mode === 'remove';
    for (let i = 1; i < pts.length; i++) {
      const a = (i / pts.length) * 0.88;
      previewCtx.strokeStyle = isRemoveMode
        ? `rgba(107, 229, 255, ${a.toFixed(2)})`
        : `rgba(255, 217, 102, ${a.toFixed(2)})`;
      previewCtx.lineWidth = 1.6 + (i / pts.length) * 2.2;
      previewCtx.beginPath();
      previewCtx.moveTo(pts[i - 1].x * w, pts[i - 1].y * h);
      previewCtx.lineTo(pts[i].x * w, pts[i].y * h);
      previewCtx.stroke();
    }
  }

  // Soft festive hand silhouette feedback
  if (currentLandmarks && currentLandmarks.length >= 21) {
    previewCtx.strokeStyle = 'rgba(107, 229, 255, 0.82)';
    previewCtx.lineWidth = 2;
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = currentLandmarks[a];
      const pb = currentLandmarks[b];
      previewCtx.beginPath();
      previewCtx.moveTo(pa.x * w, pa.y * h);
      previewCtx.lineTo(pb.x * w, pb.y * h);
      previewCtx.stroke();
    }
    for (let i = 0; i < currentLandmarks.length; i++) {
      const p = currentLandmarks[i];
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      previewCtx.fillStyle = isTip ? '#ffd972' : '#ffffff';
      previewCtx.beginPath();
      previewCtx.arc(p.x * w, p.y * h, isTip ? 3.8 : 2.2, 0, Math.PI * 2);
      previewCtx.fill();
    }
  }
}

// --- Visitor Viewing Hotkeys (Zero Testing / Recording Shortcuts) ---
window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.key === 'g' || e.key === 'G') toggleDrawer();
  else if (e.code === 'Space') {
    e.preventDefault();
    document.getElementById('btn-spin')?.click();
  } else if (e.key === 'b' || e.key === 'B') {
    document.getElementById('btn-bloom')?.click();
  } else if (e.key === 'l' || e.key === 'L') {
    document.getElementById('btn-lights')?.click();
  } else if (e.key === 'r' || e.key === 'R') {
    (document.getElementById('btn-replay') || document.getElementById('btn-reset'))?.click();
  }
});

// --- Main Loop ---
function tickGestureLoop() {
  const now = performance.now();
  if (webcamRunning && recognizer && videoEl && videoEl.readyState >= 2) {
    if (videoEl.currentTime !== lastVideoTime) {
      lastVideoTime = videoEl.currentTime;
      const res = recognizer.recognizeForVideo(videoEl, now);
      const lm = res?.landmarks?.[0] || null;
      const topG = res?.gestures?.[0]?.[0];
      const mirroredLm = lm ? lm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })) : null;
      processWebcamFrame({
        gesture: topG ? topG.categoryName : 'None',
        landmarks: mirroredLm,
        timestampMs: now,
      });
    }
  }
  drawCameraPreview();
  requestAnimationFrame(tickGestureLoop);
}

updateActivePill();
requestAnimationFrame(tickGestureLoop);
