// ===============================================================================================================
// blender/gesture.js — Visitor Hand Gesture Popover (Silent Camera Toggle + Clickable Guide Cards)
// ===============================================================================================================

import {
  createHandGestureRecognizer,
  requestUserCameraStream,
  describeCameraError,
  formatGestureLoaderStatus,
  populateCameraSelect,
  bindCameraAutoRelease,
  isHalfHeartPose,
  HandRotationTracker,
} from './gesture-core.js?v=20261215d';
import { sceneFxApi } from './web.js?v=20261215b';

const GESTURE_LABELS = {
  Open_Palm: '张开手掌 · 星愿绽放',
  Closed_Fist: '握拳聚拢 · 恢复树形',
  Victory: '比耶手势 · 幻彩流光',
  Pointing_Up: '食指指天 · 聚焦星芒',
  Spiral_CW: '顺时针画圈 · 绕树灯带',
  Half_Heart: '单手比心 · 漫天浮心',
};

// --- DOM References ---
const drawer = document.getElementById('gesture-drawer');
const btnPanelToggle = document.getElementById('btn-gesture-panel');
const btnDrawerClose = document.getElementById('btn-drawer-close');
const btnCamStart = document.getElementById('btn-cam-start');
const btnCamStop = document.getElementById('btn-cam-stop');
const camNotice = document.getElementById('gesture-cam-notice');
const camSelect = document.getElementById('cam-device-select');
const activePill = document.getElementById('gesture-active-pill');
const videoEl = document.getElementById('gesture-video');
const guideButtons = Array.from(document.querySelectorAll('[data-guide-gesture]'));

// --- Runtime State ---
const handRotationTracker = new HandRotationTracker();
let recognizer = null;
let recognizerInitPromise = null;
let webcamStream = null;
let webcamRunning = false;
let lastVideoTime = -1;

let currentGesture = 'None';
let lastDetectedGesture = 'None';
let streakCount = 0;
let lastEdgeFiredGesture = 'None';

let heartStreakCount = 0;
let heartMissCount = 0;
let heartEdgeFired = false;

let lastGuideClicked = null;

// --- Drawer Popover ---
function toggleDrawer(force) {
  if (!drawer) return;
  const next = typeof force === 'boolean' ? force : !drawer.classList.contains('open');
  drawer.classList.toggle('open', next);
  if (btnPanelToggle) {
    btnPanelToggle.textContent = next ? '✋ 收起手势' : '✋ 隔空手势';
  }
}

btnPanelToggle?.addEventListener('click', () => toggleDrawer());
btnDrawerClose?.addEventListener('click', () => toggleDrawer(false));

// --- MediaPipe Loader (on-demand after camera permission succeeds) ---
async function ensureRecognizer() {
  if (recognizer) return recognizer;
  if (recognizerInitPromise) return recognizerInitPromise;

  recognizerInitPromise = (async () => {
    try {
      recognizer = await createHandGestureRecognizer((info) => {
        if (camNotice && webcamRunning) camNotice.textContent = formatGestureLoaderStatus(info, '摄像头已开启');
      });
      return recognizer;
    } catch (err) {
      recognizerInitPromise = null;
      throw err;
    }
  })();

  return recognizerInitPromise;
}

// --- Webcam Start / Stop Toggle (Camera Permission First inside User Gesture!) ---
async function startWebcam(preferredDeviceId = '') {
  if (webcamRunning) return;
  if (btnCamStart) btnCamStart.disabled = true;
  if (camNotice) camNotice.textContent = '请在浏览器弹窗中允许开启摄像头...';

  let stream = null;
  try {
    stream = await requestUserCameraStream(preferredDeviceId || camSelect?.value || '');
  } catch (err) {
    if (btnCamStart) btnCamStart.disabled = false;
    if (btnCamStop) btnCamStop.disabled = true;
    if (camNotice) camNotice.textContent = describeCameraError(err);
    populateCameraSelect(camSelect, null).catch(() => {});
    return;
  }

  webcamStream = stream;
  webcamRunning = true;
  handRotationTracker.arm(sceneFxApi.getState().targetStripProgress);
  if (btnCamStop) btnCamStop.disabled = false;
  populateCameraSelect(camSelect, stream).catch(() => {});

  if (videoEl) {
    videoEl.srcObject = stream;
    try { await videoEl.play(); } catch {}
  }

  if (!recognizer) {
    if (camNotice) camNotice.textContent = '摄像头已开启 · 正在准备 AI 手势识别引擎...';
    try {
      await ensureRecognizer();
    } catch (err) {
      if (!webcamRunning) return;
      const errMsg = `摄像头已开启，但手势模型加载失败（${err?.message || '网络异常'}），可重新开启重试或直接点击下方卡片`;
      stopWebcam();
      if (camNotice) camNotice.textContent = errMsg;
      return;
    }
  }

  if (!webcamRunning) return;
  if (camNotice) camNotice.textContent = '摄像头已开启 · 对准镜头比出下方手势即可隔空触发特效。';
  updateFeedbackUI();
}

function stopWebcam(reason = '') {
  const wasRunning = webcamRunning;
  webcamRunning = false;
  if (webcamStream) {
    for (const tr of webcamStream.getTracks()) tr.stop();
    webcamStream = null;
  }
  if (videoEl) videoEl.srcObject = null;
  currentGesture = 'None';
  lastDetectedGesture = 'None';
  streakCount = 0;
  lastEdgeFiredGesture = 'None';
  heartStreakCount = 0;
  heartMissCount = 0;
  heartEdgeFired = false;
  sceneFxApi.setHandSteering({ active: false });
  handRotationTracker.arm(sceneFxApi.getState().targetStripProgress);
  if (camNotice) {
    camNotice.textContent = reason === 'hidden' && wasRunning
      ? '已切换页面并自动释放摄像头，避免占用；点击「开启摄像头」可恢复。'
      : '摄像头已关闭 · 可重新开启，或直接点击下方指南卡片触发特效。';
  }
  if (btnCamStart) btnCamStart.disabled = false;
  if (btnCamStop) btnCamStop.disabled = true;
  updateFeedbackUI();
}

btnCamStart?.addEventListener('click', () => startWebcam());
btnCamStop?.addEventListener('click', () => stopWebcam('manual'));
camSelect?.addEventListener('change', () => {
  if (webcamRunning) stopWebcam('switch');
  startWebcam(camSelect.value);
});
bindCameraAutoRelease((reason) => {
  if (webcamRunning) stopWebcam(reason);
});

function updateFeedbackUI() {
  const fxState = sceneFxApi.getState();
  if (activePill) {
    if (webcamRunning && GESTURE_LABELS[currentGesture]) {
      activePill.textContent = `✨ 识别到：${GESTURE_LABELS[currentGesture]}`;
    } else {
      activePill.textContent = `✨ 当前效果：${fxState.activeEffectLabel || '自然微旋'}`;
    }
  }

  for (const btn of guideButtons) {
    const g = btn.dataset.guideGesture;
    let isActive = false;
    if (g === 'Spiral_CW') isActive = fxState.targetStripProgress > 0.05;
    else if (g === 'Half_Heart') isActive = fxState.heartActive;
    else if (g === 'Open_Palm') isActive = fxState.targetSpread > 0.3;
    else if (g === 'Pointing_Up') isActive = fxState.targetStarFocus > 0.3;
    else isActive = lastGuideClicked === g || (webcamRunning && currentGesture === g);
    btn.classList.toggle('active', isActive);
  }
}

// --- Clickable Guide Cards -> Trigger Real Tree Effects Directly ---
for (const btn of guideButtons) {
  btn.addEventListener('click', () => {
    const g = btn.dataset.guideGesture;
    if (!g) return;
    lastGuideClicked = g;
    sceneFxApi.triggerGesture(g, { isEdgeTrigger: true });
    if (g === 'Spiral_CW') {
      handRotationTracker.arm(sceneFxApi.getState().targetStripProgress);
    }
    updateFeedbackUI();
  });
}

// --- Silent Background Webcam Inference Loop ---
function processWebcamFrame({ gesture, landmarks, timestampMs }) {
  currentGesture = gesture || 'None';

  if (landmarks && landmarks.length >= 21) {
    const palmX = landmarks[9].x;
    const pinchDist = Math.hypot(landmarks[4].x - landmarks[8].x, landmarks[4].y - landmarks[8].y);
    sceneFxApi.setHandSteering({ active: true, handX: palmX, pinch: pinchDist });
  } else {
    sceneFxApi.setHandSteering({ active: false });
  }

  if (currentGesture === lastDetectedGesture) {
    streakCount++;
  } else {
    lastDetectedGesture = currentGesture;
    streakCount = 1;
  }

  if (streakCount >= 3 && currentGesture !== 'None' && GESTURE_LABELS[currentGesture]) {
    const isEdge = currentGesture !== lastEdgeFiredGesture;
    lastEdgeFiredGesture = currentGesture;
    lastGuideClicked = null;
    sceneFxApi.triggerGesture(currentGesture, { isEdgeTrigger: isEdge });
  } else if (streakCount >= 6 && currentGesture === 'None') {
    lastEdgeFiredGesture = 'None';
  }

  if (isHalfHeartPose(landmarks)) {
    heartStreakCount++;
    heartMissCount = 0;
    if (heartStreakCount >= 4 && !heartEdgeFired) {
      heartEdgeFired = true;
      lastGuideClicked = null;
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

  const curStripP = sceneFxApi.getState().targetStripProgress;
  const rot = handRotationTracker.push(landmarks, timestampMs, curStripP);
  if (rot) {
    currentGesture = 'Spiral_CW';
    lastGuideClicked = null;
    sceneFxApi.setSpiralLightStrip({
      dir: rot.dir,
      progress: rot.progress,
      mode: rot.mode,
    });
  }

  updateFeedbackUI();
}

function tickCameraLoop() {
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
  requestAnimationFrame(tickCameraLoop);
}

// --- Visitor Viewing Hotkeys ---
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

updateFeedbackUI();
requestAnimationFrame(tickCameraLoop);
