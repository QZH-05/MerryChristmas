// ===============================================================================================================
// blender/gesture-core.js — Shared MediaPipe GestureRecognizer Loader, Half-Heart C-Pose & Spiral Motion Tracker
// ===============================================================================================================

export const WASM_BASE = './blender/vendor/mediapipe/wasm';
export const MODEL_PATH = './blender/vendor/mediapipe/gesture_recognizer.task';

// MediaPipe 21-landmark hand bone topology
export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Palm arch
];

export async function createHandGestureRecognizer() {
  const { FilesetResolver, GestureRecognizer } = await import('./vendor/mediapipe/vision_bundle.js');
  const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
  try {
    return await GestureRecognizer.createFromOptions(vision, {
      baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 1,
    });
  } catch {
    return await GestureRecognizer.createFromOptions(vision, {
      baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numHands: 1,
    });
  }
}

// Geometric C-Shape Half-Heart Hand Pose Detector (matched to hand_heart.json geometry)
export function isHalfHeartPose(lm) {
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

// Index-Tip Circular Rotation Tracker (Toggle Add / Close Top-to-Bottom Spiral Light Strip)
export class HandRotationTracker {
  constructor() {
    this.arm(0);
  }

  reset(currentStripProgress = 0) {
    this.arm(currentStripProgress);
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
        cx,
        cy,
        velEma: this.velEma,
      };
    }

    return null;
  }
}
