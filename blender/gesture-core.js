// ===============================================================================================================
// blender/gesture-core.js — Shared MediaPipe GestureRecognizer Loader, Camera Helper,
//                           Half-Heart C-Pose & Spiral Motion Tracker
// ===============================================================================================================

export const RELATIVE_MEDIAPIPE = './blender/vendor/mediapipe';
export const JSDELIVR_MEDIAPIPE = 'https://cdn.jsdelivr.net/gh/QZH-05/MerryChristmas@main/blender/vendor/mediapipe';
export const WASM_BASE = `${RELATIVE_MEDIAPIPE}/wasm`;
export const MODEL_PATH = `${RELATIVE_MEDIAPIPE}/gesture_recognizer.task`;

const CHUNK_BYTES = 1536 * 1024; // 1.5 MB slices avoid mobile HTTP/2 stream resets
const binaryCache = new Map();
const blobUrlCache = new Map();

// MediaPipe 21-landmark hand bone topology
export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Palm arch
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isLocalHostname() {
  const h = globalThis.location?.hostname || '';
  return !h || /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.|10\.|172\.)/.test(h);
}

function getMediaPipeCandidates(subPath) {
  const localUrl = `${RELATIVE_MEDIAPIPE}/${subPath}`;
  if (isLocalHostname()) return [localUrl];
  return [`${JSDELIVR_MEDIAPIPE}/${subPath}`, localUrl];
}

function mergeByteChunks(chunks, totalLength) {
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

function withTimeout(promise, ms, msg) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(msg)), ms);
    }),
  ]);
}

async function fetchStreamBytes(url, expectedBytes, onProgress) {
  const ctrl = new AbortController();
  let stallTimer = setTimeout(() => ctrl.abort(new Error('Network connect timeout')), 9000);
  const bumpStall = (ms = 12000) => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => ctrl.abort(new Error('Network stream stalled')), ms);
  };

  try {
    const resp = await fetch(url, { signal: ctrl.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const total = Number(resp.headers.get('content-length')) || expectedBytes || 0;
    if (!resp.body || typeof resp.body.getReader !== 'function') {
      bumpStall(20000);
      const buf = new Uint8Array(await resp.arrayBuffer());
      onProgress?.(100, buf.byteLength, buf.byteLength);
      return buf;
    }

    const reader = resp.body.getReader();
    const chunks = [];
    let loaded = 0;
    bumpStall(12000);
    while (true) {
      let step;
      try {
        step = await withTimeout(reader.read(), 12000, 'Network stream stalled');
      } catch (err) {
        ctrl.abort(err);
        try { reader.cancel?.(); } catch {}
        throw err;
      }
      bumpStall(12000);
      if (step.done) break;
      if (step.value) {
        chunks.push(step.value);
        loaded += step.value.byteLength;
        const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : null;
        onProgress?.(pct, loaded, total);
      }
    }
    const merged = mergeByteChunks(chunks, loaded);
    onProgress?.(100, loaded, total || loaded);
    return merged;
  } finally {
    clearTimeout(stallTimer);
  }
}

async function fetchChunkedByRange(url, expectedBytes, onProgress) {
  let total = expectedBytes || 0;
  if (!total) {
    try {
      const head = await fetch(url, { method: 'HEAD' });
      total = Number(head.headers.get('content-length')) || 0;
    } catch {}
  }
  if (!total) return await fetchStreamBytes(url, 0, onProgress);

  const chunks = [];
  let offset = 0;
  while (offset < total) {
    const end = Math.min(total - 1, offset + CHUNK_BYTES - 1);
    let sliceBytes = null;
    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(new Error('Chunk timeout')), 18000);
      try {
        const resp = await fetch(url, {
          headers: { Range: `bytes=${offset}-${end}` },
          signal: ctrl.signal,
        });
        if (resp.status === 200) {
          const full = new Uint8Array(await resp.arrayBuffer());
          onProgress?.(100, full.byteLength, full.byteLength);
          return full;
        }
        if (resp.status !== 206) throw new Error(`HTTP ${resp.status}`);
        const buf = new Uint8Array(await resp.arrayBuffer());
        if (!buf.byteLength) throw new Error('Empty range chunk');
        sliceBytes = buf;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 3) await sleep(250 * (attempt + 1));
      } finally {
        clearTimeout(timer);
      }
    }
    if (!sliceBytes) throw lastErr || new Error('Chunk download failed');
    chunks.push(sliceBytes);
    offset += sliceBytes.byteLength;
    const pct = Math.min(99, Math.round((offset / total) * 100));
    onProgress?.(pct, offset, total);
  }

  const merged = mergeByteChunks(chunks, offset);
  onProgress?.(100, offset, total);
  return merged;
}

export async function downloadBinaryResilient({ subPath, expectedBytes = 0, onProgress }) {
  if (binaryCache.has(subPath)) {
    const cached = binaryCache.get(subPath);
    onProgress?.(100, cached.byteLength, cached.byteLength);
    return cached;
  }

  const candidates = getMediaPipeCandidates(subPath);
  const localUrl = `${RELATIVE_MEDIAPIPE}/${subPath}`;
  let lastErr = null;

  for (const url of candidates) {
    try {
      const bytes = await fetchStreamBytes(url, expectedBytes, onProgress);
      if (expectedBytes && bytes.byteLength < expectedBytes * 0.5) {
        throw new Error(`Truncated payload (${bytes.byteLength}/${expectedBytes})`);
      }
      binaryCache.set(subPath, bytes);
      return bytes;
    } catch (err) {
      lastErr = err;
    }
  }

  // Final mobile resilience pass: small 1.5 MB Range slices with per-slice retries
  try {
    const bytes = await fetchChunkedByRange(localUrl, expectedBytes, onProgress);
    binaryCache.set(subPath, bytes);
    return bytes;
  } catch (err) {
    throw err || lastErr || new Error('Network error');
  }
}

export async function getBlobUrlForAsset({ subPath, mimeType, expectedBytes, onProgress }) {
  if (blobUrlCache.has(subPath)) return blobUrlCache.get(subPath);
  const bytes = await downloadBinaryResilient({ subPath, expectedBytes, onProgress });
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  blobUrlCache.set(subPath, blobUrl);
  return blobUrl;
}

function isRetryableHardwareError(err) {
  const name = err?.name || '';
  return (
    name === 'OverconstrainedError'
    || name === 'ConstraintNotSatisfiedError'
    || name === 'NotReadableError'
    || name === 'TrackStartError'
    || name === 'AbortError'
  );
}

function isPermissionOrMissingError(err) {
  const name = err?.name || '';
  return (
    err?.code === 'UNSUPPORTED'
    || name === 'NotAllowedError'
    || name === 'PermissionDeniedError'
    || name === 'NotFoundError'
    || name === 'DevicesNotFoundError'
  );
}

async function tryOpenDeviceConstraints(deviceId) {
  const withRes = { video: { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false };
  try {
    return await navigator.mediaDevices.getUserMedia(withRes);
  } catch (err) {
    if (err?.name === 'OverconstrainedError' || err?.name === 'ConstraintNotSatisfiedError') {
      return await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId } }, audio: false });
    }
    throw err;
  }
}

export async function listVideoInputDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'videoinput');
  } catch {
    return [];
  }
}

export async function populateCameraSelect(selectEl, activeStream = null) {
  if (!selectEl) return;
  const devices = await listVideoInputDevices();
  if (devices.length <= 1) {
    selectEl.hidden = true;
    return;
  }
  const activeTrack = activeStream?.getVideoTracks?.()[0];
  const activeDeviceId = activeTrack?.getSettings?.()?.deviceId || '';
  selectEl.innerHTML = '';
  devices.forEach((dev, idx) => {
    const opt = document.createElement('option');
    opt.value = dev.deviceId;
    opt.textContent = dev.label || `摄像头 ${idx + 1}`;
    if (activeDeviceId && dev.deviceId === activeDeviceId) opt.selected = true;
    selectEl.appendChild(opt);
  });
  selectEl.hidden = false;
}

export function bindCameraAutoRelease(onRelease) {
  const release = () => onRelease?.('page');
  window.addEventListener('pagehide', release);
  window.addEventListener('beforeunload', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) onRelease?.('hidden');
  });
}

/**
 * Call getUserMedia synchronously inside the click activation before heavy WASM/model loading
 * so mobile & desktop browsers always display the native camera permission prompt immediately,
 * and gracefully fall back across multiple video devices when Windows locks device #0.
 */
export async function requestUserCameraStream(preferredDeviceId = '') {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const secureHint = window.isSecureContext === false
      ? '当前页面不是 HTTPS 安全链接，请通过 https:// 访问后再开启摄像头'
      : '当前浏览器不支持摄像头调用，请直接使用下方玩法卡片体验';
    const err = new Error(secureHint);
    err.code = 'UNSUPPORTED';
    throw err;
  }

  if (preferredDeviceId) {
    return await tryOpenDeviceConstraints(preferredDeviceId);
  }

  const isMobile = /Mobi|Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  const attempts = isMobile
    ? [
        { video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false },
        { video: { facingMode: 'user' }, audio: false },
        { video: true, audio: false },
      ]
    : [
        { video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
        { video: true, audio: false },
      ];

  let lastErr = null;
  for (let i = 0; i < attempts.length; i++) {
    try {
      return await navigator.mediaDevices.getUserMedia(attempts[i]);
    } catch (err) {
      lastErr = err;
      if (isPermissionOrMissingError(err) || !isRetryableHardwareError(err)) throw err;
    }
  }

  // Fallback across other videoinput devices (e.g. skip Windows Hello IR / busy virtual cams)
  const devices = await listVideoInputDevices();
  const sorted = [...devices].sort((a, b) => {
    const score = (d) => (/virtual|obs|ir\s*cam|infrared/i.test(d.label || '') ? 1 : 0);
    return score(a) - score(b);
  });
  for (const dev of sorted) {
    if (!dev.deviceId) continue;
    try {
      return await tryOpenDeviceConstraints(dev.deviceId);
    } catch (err) {
      lastErr = err;
      if (isPermissionOrMissingError(err)) throw err;
    }
  }

  throw lastErr;
}

export function describeCameraError(err) {
  if (err?.code === 'UNSUPPORTED') return err.message;
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return '未获得摄像头权限 · 请在浏览器地址栏/设置中允许访问相机后点击重新加载并重试';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '未检测到可用摄像头设备';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return '摄像头正被其他标签页（如另一个开启着摄像头的页面）或软件（腾讯会议/微信/OBS等）占用，请关闭后重试';
  }
  return `无法开启摄像头（${err?.message || name || 'Blocked'}）`;
}

export function formatGestureLoaderStatus(info, prefix = '摄像头已开启') {
  if (!info) return `${prefix} · 正在准备手势识别...`;
  if (info.phase === 'bundle') return `${prefix} · 正在加载手势识别核心...`;
  if (info.phase === 'wasm') {
    const pct = info.pct != null ? ` ${info.pct}%` : '';
    const mb = info.total > 0 ? ` (${(info.loaded / 1048576).toFixed(1)}/${(info.total / 1048576).toFixed(1)} MB)` : '';
    return `${prefix} · 正在载入识别核心${pct}${mb}`;
  }
  if (info.phase === 'model') {
    const pct = info.pct != null ? `${info.pct}%` : '...';
    const mb = info.total > 0 ? ` (${(info.loaded / 1048576).toFixed(1)}/${(info.total / 1048576).toFixed(1)} MB)` : '';
    return `${prefix} · 正在载入识别模型 ${pct}${mb}`;
  }
  if (info.phase === 'init') return `${prefix} · 正在初始化识别引擎...`;
  return `${prefix} · 正在准备...`;
}

async function importVisionBundleResilient() {
  try {
    return await import('./vendor/mediapipe/vision_bundle.js');
  } catch (localErr) {
    if (isLocalHostname()) throw localErr;
    return await import(`${JSDELIVR_MEDIAPIPE}/vision_bundle.js`);
  }
}

export async function createHandGestureRecognizer(onStatus) {
  onStatus?.({ phase: 'bundle' });
  const { GestureRecognizer } = await withTimeout(
    importVisionBundleResilient(),
    25000,
    '手势脚本加载超时',
  );

  onStatus?.({ phase: 'wasm', pct: 0, loaded: 0, total: 0 });
  const [wasmLoaderPath, wasmBinaryPath] = await Promise.all([
    withTimeout(
      getBlobUrlForAsset({
        subPath: 'wasm/vision_wasm_internal.js',
        mimeType: 'application/javascript',
        expectedBytes: 336883,
      }),
      30000,
      'WASM 引导脚本超时',
    ),
    withTimeout(
      getBlobUrlForAsset({
        subPath: 'wasm/vision_wasm_internal.wasm',
        mimeType: 'application/wasm',
        expectedBytes: 14754812,
        onProgress: (pct, loaded, total) => onStatus?.({ phase: 'wasm', pct, loaded, total }),
      }),
      90000,
      '识别核心下载超时，请检查网络',
    ),
  ]);
  const vision = { wasmLoaderPath, wasmBinaryPath };

  onStatus?.({ phase: 'model', pct: 0, loaded: 0, total: 0 });
  const modelBytes = await withTimeout(
    downloadBinaryResilient({
      subPath: 'gesture_recognizer.task',
      expectedBytes: 8373440,
      onProgress: (pct, loaded, total) => onStatus?.({ phase: 'model', pct, loaded, total }),
    }),
    60000,
    '手势模型下载超时，请检查网络',
  );

  onStatus?.({ phase: 'init' });
  const isMobile = /Mobi|Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || window.innerWidth <= 780;

  if (!isMobile) {
    try {
      return await withTimeout(
        GestureRecognizer.createFromOptions(vision, {
          baseOptions: { modelAssetBuffer: modelBytes.slice(), delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 1,
        }),
        9000,
        'GPU 委托初始化超时',
      );
    } catch {
      // Fall back cleanly to CPU delegate
    }
  }

  return await withTimeout(
    GestureRecognizer.createFromOptions(vision, {
      baseOptions: { modelAssetBuffer: modelBytes.slice(), delegate: 'CPU' },
      runningMode: 'VIDEO',
      numHands: 1,
    }),
    25000,
    '手势识别引擎初始化超时',
  );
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
