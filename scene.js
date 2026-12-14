/*
 * ASCII SPEC (d:\MeryyChristmas)
 * -----------------------------------------------------------------------------
 * SUBJECT    A 3D winter Christmas night scene centered on a 5-tier evergreen tree
 *            with a 3D faceted golden star topper, wrapped gift boxes with ribbons,
 *            and a shaded 3D ASCII snowman, framed by an aurora night sky, crescent
 *            moon, twinkling stars, and drifting snowfall.
 * REFERENCE  Alex Harri 6D shape-vector edges + p5.asciify dual-layer fill/edge +
 *            P1/P3 CRT phosphor terminal glow & bottom-to-top matrix scanline reveal.
 * SURFACES   Tree foliage (type 0, ~52k pts across 5 flared/scalloped tiers),
 *            Trunk (type 4, ~2.2k pts), 3D Star topper (type 5, ~2.4k pts),
 *            Snow meadow (type 3, ~13k pts, muted twilight slate),
 *            3 Gift boxes (types 1/2/6 + ribbon type 7 '=', ~10.5k pts),
 *            3D Snowman (type 8 spheres + type 9 scarf/hat, ~7.6k pts),
 *            Crescent moon (type 10, 2D sub-cell sampled at far sky depth).
 * OVERLAYS   Aurora curtains (-1e8), seeded stars (-1e9), shooting stars (moving),
 *            helical garland + depth-tested fairy lights + baubles + halos,
 *            snowman eyes/carrot/buttons, and depth-tested falling snow (moving).
 * GRID       Bold monospace, ~66 rows (fontPx clamp 9..15), lineHeight 1.15, 2x3 sub-cells.
 * GLYPHS     Fill ramp strictly '.:-=+*' (per user spec); edge ".,'-_~^|/\\()"
 *            (crisp / \ | _ line contours, zero random letters).
 * ENTRANCE   Bottom-to-top horizontal scanline sweep (~2.6s): characters in the active
 *            wave scramble through line/ramp symbols before snapping & locking in place.
 * PALETTE    Aurora Holiday (vivid emerald + red/gold/rose accents on muted indigo snow),
 *            plus toggleable CRT Green (P1) and CRT Amber (P3) phosphor modes.
 * LIGHT      Tilted upper-left view light [-0.58, 0.64, 0.50] with >= 30% color floor.
 * MOTION     Slow orbit (0.20 rad/s), gentle aurora drift, staggered light twinkle,
 *            falling snow trails (0.55 fade), interactive drag-orbit + replay ('R').
 * QA         ?still, ?t=<sec>, ?scan=<0..1>, ?view=value|depth|type|edge, ?theme=holiday|green|amber
 */

(function () {
  const params = new URLSearchParams(location.search);
  const still = params.has('still');
  const fixedTimeParam = params.get('t');
  const fixedScanParam = params.get('scan');
  const debugView = params.get('view'); // value | depth | type | edge
  const initialTheme = ['holiday', 'green', 'amber'].includes(params.get('theme'))
    ? params.get('theme')
    : 'holiday';

  const canvas = document.getElementById('ascii-canvas');
  const hudStatus = document.getElementById('hud-status');
  const hudMode = document.getElementById('hud-mode');
  const hudFps = document.getElementById('hud-fps');
  const btnReplay = document.getElementById('btn-replay');
  const btnSpin = document.getElementById('btn-spin');
  const btnLights = document.getElementById('btn-lights');
  const btnTheme = document.getElementById('btn-theme');
  const btnCrt = document.getElementById('btn-crt');

  // Seeded PRNG (mulberry32) so reloads/resizes keep stars, branches, and jitter deterministic.
  function createRng(seedInit) {
    let s = seedInit >>> 0;
    return function next() {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2D(c, r, salt = 0) {
    let h = Math.imul(c + 374761393, 668265263) ^ Math.imul(r + 1274126177, 2246822519) ^ Math.imul(salt + 1, 3266489917);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function hashInt(c, r, tick) {
    let h = Math.imul(c + 17, 73856093) ^ Math.imul(r + 31, 19349663) ^ Math.imul(tick + 7, 83492791);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    return (h ^ (h >>> 13)) >>> 0;
  }

  const THEMES = {
    holiday: {
      label: '极光圣诞',
      bg: (ctx, w, h) => {
        const g = ctx.createRadialGradient(w * 0.28, h * 0.22, 0, w * 0.45, h * 0.45, Math.max(w, h) * 0.92);
        g.addColorStop(0, '#161438');
        g.addColorStop(0.45, '#0b0920');
        g.addColorStop(1, '#04030b');
        return g;
      },
      edgeTint: [215, 240, 255, 0.16],
      scanColor: [110, 255, 225],
      beamCss: 'rgba(110, 255, 225, ',
    },
    green: {
      label: 'P1 绿磷',
      bg: (ctx, w, h) => {
        const g = ctx.createRadialGradient(w * 0.5, h * 0.48, 0, w * 0.5, h * 0.48, Math.max(w, h) * 0.78);
        g.addColorStop(0, '#071c0c');
        g.addColorStop(0.65, '#030d05');
        g.addColorStop(1, '#010502');
        return g;
      },
      edgeTint: [155, 255, 190, 0.2],
      scanColor: [145, 255, 175],
      beamCss: 'rgba(95, 255, 150, ',
    },
    amber: {
      label: 'P3 琥珀',
      bg: (ctx, w, h) => {
        const g = ctx.createRadialGradient(w * 0.5, h * 0.48, 0, w * 0.5, h * 0.48, Math.max(w, h) * 0.78);
        g.addColorStop(0, '#1d1104');
        g.addColorStop(0.65, '#0d0702');
        g.addColorStop(1, '#050301');
        return g;
      },
      edgeTint: [255, 215, 130, 0.2],
      scanColor: [255, 206, 98],
      beamCss: 'rgba(255, 194, 78, ',
    },
  };

  let currentTheme = initialTheme;
  let spinning = !still;
  let lightsOn = true;
  let crtScanlines = true;

  const A = window.createAsciiCanvas(canvas, {
    fill: '.:-=+*',
    edge: ".,'-_~^|/\\()",
    gain: 0.52,
    fillGamma: 1.08,
    dirExp: 2.2,
    globalExp: 1.6,
    splitEdge: 0.72,
    layerTol: 0.07,
    smoothTol: 0.12,
    overhang: 0.22,
    overhangDark: [0.34, 0.62],
    edgeTint: THEMES[currentTheme].edgeTint,
    background: THEMES[currentTheme].bg,
    trail: 0.55,
    glow: { small: [3, 1.5, 0.75], large: [9, 2, 0.8] },
    types: {
      1: { floor: 0.82, share: 0.5 }, // Crimson gift
      2: { floor: 0.82, share: 0.5 }, // Gold gift
      3: { share: 0.5 },              // Snow ground
      4: { floor: 0.50, share: 0.55 },// Trunk
      5: { floor: 0.66, share: 0.45 },// 3D Star topper
      6: { floor: 0.82, share: 0.5 }, // Rose gift
      7: { glyph: '=', share: 0.68 }, // Gift ribbon
      8: { floor: 0.66, share: 0.5 }, // Snowman body
      9: { floor: 0.76, share: 0.52 },// Snowman scarf/hatband
      10: { floor: 0.68, share: 0.45 },// Crescent moon
      11: { floor: 0.35, share: 0.55 },// Snowman dark top hat
    },
  });

  // ---- Build Static 3D Geometry Point Clouds (in world units: ground y = 0, tree height ~ 3.25) ----
  const rng = createRng(20261225);
  const foliagePts = []; // [x, y, z, nx, ny, nz, hueMix, valMix]
  const trunkPts = [];   // [x, y, z, nx, ny, nz, shade]
  const starPts = [];    // [x, y, z, nx, ny, nz]
  const snowPts = [];    // [x, y, z, shade]
  const giftPts = [];    // [x, y, z, nx, ny, nz, type, r, g, b]
  const snowmanPts = []; // [x, y, z, nx, ny, nz, type, r, g, b]

  // 1. 5-Tier Evergreen Christmas Tree (raised base y0 = 0.44 so trunk & gifts separate cleanly)
  const TIERS = [
    { y0: 0.44, y1: 1.34, R: 1.32, count: 12000, lobes: 11, phase: 0.2 },
    { y0: 0.92, y1: 1.82, R: 1.10, count: 10000, lobes: 9, phase: 1.1 },
    { y0: 1.38, y1: 2.28, R: 0.87, count: 8200, lobes: 9, phase: 2.3 },
    { y0: 1.86, y1: 2.74, R: 0.64, count: 6500, lobes: 7, phase: 0.7 },
    { y0: 2.34, y1: 3.18, R: 0.42, count: 4800, lobes: 6, phase: 1.9 },
  ];
  for (const tier of TIERS) {
    for (let i = 0; i < tier.count; i++) {
      const th = rng() * Math.PI * 2;
      const h = Math.sqrt(rng());
      const scallop = 1 + 0.052 * Math.sin(th * tier.lobes + tier.phase);
      const r = tier.R * Math.pow(h, 0.88) * scallop;
      const droop = 0.045 * h * h;
      const y = tier.y1 - h * (tier.y1 - tier.y0) - droop;
      const cosT = Math.cos(th);
      const sinT = Math.sin(th);
      // Smooth upward-tilted cone normal (no per-point normal jitter)
      const tilt = 0.56;
      const cTilt = Math.cos(tilt);
      const sTilt = Math.sin(tilt);
      foliagePts.push([
        r * cosT,
        y,
        r * sinT,
        cosT * cTilt,
        sTilt,
        sinT * cTilt,
        rng(),
        0.92 + 0.16 * rng(),
      ]);
    }
  }

  // 2. Cedar Trunk (visible below the lowest pine tier)
  for (let i = 0; i < 2400; i++) {
    const th = rng() * Math.PI * 2;
    const y = rng() * 0.52;
    const r = 0.185;
    trunkPts.push([r * Math.cos(th), y, r * Math.sin(th), Math.cos(th), 0.12, Math.sin(th), 0.92 + 0.16 * rng()]);
  }

  // 3. Sculpted 3D 5-Point Star Topper centered at (0, 3.38, 0)
  (function buildStar3D() {
    const cy = 3.38;
    const outerR = 0.30;
    const innerR = 0.125;
    const depth = 0.09;
    const ring = [];
    for (let k = 0; k < 10; k++) {
      const rad = k % 2 === 0 ? outerR : innerR;
      const ang = (k * Math.PI) / 5 + Math.PI / 2;
      ring.push([Math.cos(ang) * rad, cy + Math.sin(ang) * rad, 0]);
    }
    const tris = [];
    for (let k = 0; k < 10; k++) {
      const p1 = ring[k];
      const p2 = ring[(k + 1) % 10];
      tris.push([[0, cy, depth], p1, p2]);  // front facet
      tris.push([[0, cy, -depth], p2, p1]); // back facet
    }
    for (const [a, b, c] of tris) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      if (nz * a[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (let i = 0; i < 120; i++) {
        let u = rng();
        let v = rng();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const w = 1 - u - v;
        starPts.push([
          w * a[0] + u * b[0] + v * c[0],
          w * a[1] + u * b[1] + v * c[1],
          w * a[2] + u * b[2] + v * c[2],
          nx, ny, nz,
        ]);
      }
    }
  })();

  // 4. Gently Undulating Snow Ground Mound
  for (let i = 0; i < 10500; i++) {
    const th = rng() * Math.PI * 2;
    const r = 2.85 * Math.sqrt(rng());
    const x = r * Math.cos(th);
    const z = r * Math.sin(th);
    const y = 0.045 * Math.cos((r / 2.85) * Math.PI * 0.5) - 0.03;
    snowPts.push([x, y, z, 0.92 + 0.16 * rng()]);
  }

  // 5. Wrapped Gift Boxes (types 1/2/6 + narrow ribbon type 7)
  const BOX_SPECS = [
    { x: -1.04, z: 0.72, size: 0.46, h: 0.36, yaw: 0.34, type: 1, col: [232, 48, 68], rib: [255, 224, 130] },
    { x: 0.88, z: 0.78, size: 0.42, h: 0.32, yaw: -0.44, type: 2, col: [250, 186, 52], rib: [232, 48, 68] },
    { x: -0.28, z: 1.08, size: 0.34, h: 0.27, yaw: 0.18, type: 6, col: [246, 82, 152], rib: [255, 236, 178] },
  ];
  for (const box of BOX_SPECS) {
    const cy = Math.cos(box.yaw);
    const sy = Math.sin(box.yaw);
    const s = box.size;
    const hgt = box.h;
    const faceNormals = [
      [0, 0, 1],
      [0, 0, -1],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
    ];
    for (let i = 0; i < 3600; i++) {
      const f = (rng() * 5) | 0;
      const u = rng() - 0.5;
      const v = rng();
      let lx, ly, lz;
      if (f === 0) { lx = u * s; ly = v * hgt; lz = s / 2; }
      else if (f === 1) { lx = u * s; ly = v * hgt; lz = -s / 2; }
      else if (f === 2) { lx = s / 2; ly = v * hgt; lz = u * s; }
      else if (f === 3) { lx = -s / 2; ly = v * hgt; lz = u * s; }
      else { lx = u * s; ly = hgt; lz = (v - 0.5) * s; }
      const isRib =
        (f < 2 && Math.abs(lx) < s * 0.065) ||
        ((f === 2 || f === 3) && Math.abs(lz) < s * 0.065) ||
        (f === 4 && (Math.abs(lx) < s * 0.065 || Math.abs(lz) < s * 0.065));
      const [fnx, fny, fnz] = faceNormals[f];
      const wx = box.x + lx * cy - lz * sy;
      const wz = box.z + lx * sy + lz * cy;
      const nx = fnx * cy - fnz * sy;
      const nz = fnx * sy + fnz * cy;
      const c = isRib ? box.rib : box.col;
      giftPts.push([wx, ly + 0.01, wz, nx, fny, nz, isRib ? 7 : box.type, c[0], c[1], c[2]]);
    }
  }

  // 6. 3D ASCII Snowman beside the tree (distinct dark hat, crimson scarf, crisp face)
  const SM_X = 1.62;
  const SM_Z = -0.18;
  (function buildSnowman() {
    const sampleSphere = (cx, cy, cz, R, count, type, col) => {
      for (let i = 0; i < count; i++) {
        const u = rng() * 2 - 1;
        const th = rng() * Math.PI * 2;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        const nx = s * Math.cos(th);
        const ny = u;
        const nz = s * Math.sin(th);
        snowmanPts.push([cx + nx * R, cy + ny * R, cz + nz * R, nx, ny, nz, type, col[0], col[1], col[2]]);
      }
    };
    // Body & head spheres
    sampleSphere(SM_X, 0.31, SM_Z, 0.31, 3200, 8, [226, 236, 252]);
    sampleSphere(SM_X, 0.74, SM_Z, 0.21, 2300, 8, [234, 242, 255]);
    // Red knitted scarf collar + hanging end
    for (let i = 0; i < 900; i++) {
      const th = rng() * Math.PI * 2;
      const y = 0.52 + (rng() - 0.5) * 0.075;
      const r = 0.225;
      snowmanPts.push([
        SM_X + r * Math.cos(th),
        y,
        SM_Z + r * Math.sin(th),
        Math.cos(th), 0.15, Math.sin(th),
        9, 238, 52, 72,
      ]);
    }
    for (let i = 0; i < 240; i++) {
      const u = rng();
      const v = rng() - 0.5;
      snowmanPts.push([
        SM_X - 0.11 + v * 0.08,
        0.50 - u * 0.20,
        SM_Z + 0.22 + u * 0.04,
        -0.1, 0.1, 0.98,
        9, 238, 52, 72,
      ]);
    }
    // Top hat brim & crown (muted indigo charcoal so it contrasts clearly against the white head)
    for (let i = 0; i < 550; i++) {
      const th = rng() * Math.PI * 2;
      const r = 0.13 + 0.12 * Math.sqrt(rng());
      snowmanPts.push([SM_X + r * Math.cos(th), 0.93, SM_Z + r * Math.sin(th), 0, 1, 0, 11, 88, 102, 152]);
    }
    for (let i = 0; i < 750; i++) {
      const th = rng() * Math.PI * 2;
      const u = rng();
      const y = 0.93 + u * 0.22;
      const r = 0.135;
      const isBand = u < 0.24;
      snowmanPts.push([
        SM_X + r * Math.cos(th),
        y,
        SM_Z + r * Math.sin(th),
        Math.cos(th), 0.1, Math.sin(th),
        isBand ? 9 : 11,
        isBand ? 238 : 92,
        isBand ? 52 : 106,
        isBand ? 72 : 158,
      ]);
    }
  })();

  // 7. Helical Garland, Fairy Lights & Glass Baubles along the tree tiers
  const fairyLights = [];
  const baubles = [];
  const LIGHT_PALETTE = [
    [255, 214, 92],  // warm gold
    [255, 96, 118],  // festive ruby
    [112, 238, 255], // ice cyan
    [255, 244, 196], // warm candle white
  ];
  for (let i = 0; i < 44; i++) {
    const f = i / 43;
    const y = 0.50 + f * 2.52;
    // Match radius to enclosing tier profile
    let tierR = 0.30;
    for (const tier of TIERS) {
      if (y >= tier.y0 && y <= tier.y1) {
        const h = (tier.y1 - y) / (tier.y1 - tier.y0);
        const rHere = tier.R * Math.pow(Math.max(0.05, h), 0.88);
        tierR = Math.max(tierR, rHere);
      }
    }
    const th = f * Math.PI * 2 * 4.4;
    const rad = tierR * 1.015;
    fairyLights.push({
      x: rad * Math.cos(th),
      y,
      z: rad * Math.sin(th),
      col: LIGHT_PALETTE[i % LIGHT_PALETTE.length],
      phase: rng() * Math.PI * 2,
      speed: 1.5 + rng() * 2.2,
    });
  }
  const BAUBLE_COLS = [
    [250, 72, 92],
    [255, 200, 68],
    [102, 224, 255],
    [255, 118, 184],
  ];
  for (let i = 0; i < 20; i++) {
    const tier = TIERS[i % 4];
    const h = 0.36 + rng() * 0.56;
    const th = rng() * Math.PI * 2;
    const rad = tier.R * Math.pow(h, 0.88) * 1.01;
    const y = tier.y1 - h * (tier.y1 - tier.y0) - 0.03;
    baubles.push({
      x: rad * Math.cos(th),
      y,
      z: rad * Math.sin(th),
      col: BAUBLE_COLS[i % BAUBLE_COLS.length],
      big: rng() > 0.45,
    });
  }

  // 8. Seeded Starfield & Snowflakes (normalized screen fractions so resize preserves layout)
  const stars = Array.from({ length: 155 }, () => ({
    fx: rng(),
    fy: rng() * 0.68,
    phase: rng() * Math.PI * 2,
    speed: 0.7 + rng() * 2.0,
    bright: rng() > 0.72,
  }));

  const snowflakes = Array.from({ length: 78 }, () => ({
    fx: rng(),
    fy: rng(),
    z: -1.8 + rng() * 3.8, // relative camera depth: some in front of tree, some behind
    vy: 0.035 + rng() * 0.055,
    vx: (rng() - 0.5) * 0.014,
    swayAmp: 0.004 + rng() * 0.008,
    swayFreq: 0.8 + rng() * 1.4,
    phase: rng() * Math.PI * 2,
    ch: rng() > 0.68 ? '*' : rng() > 0.32 ? '+' : '.',
  }));

  // Occasional shooting star state
  const shootingStars = Array.from({ length: 2 }, (_, idx) => ({
    period: 7.5 + idx * 4.3,
    offset: 1.5 + idx * 3.8,
    x0: 0.18 + idx * 0.45,
    y0: 0.09 + idx * 0.07,
    dx: 0.24,
    dy: 0.14,
  }));

  // ---- Interactive Camera & Entrance State ----
  let worldYaw = 0.22;
  let camPitch = 0.06;
  let dragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  let simTime = fixedTimeParam != null ? Number(fixedTimeParam) || 0 : 0;
  let lastFrameMs = performance.now();

  const ENTRANCE_DURATION = 2.6;
  let entranceElapsed = still && fixedScanParam == null ? ENTRANCE_DURATION + 1 : 0;
  let entranceDone = entranceElapsed >= ENTRANCE_DURATION;
  let scanRowCurrent = -10;
  let activeHalos = [];
  let moonHalo = null;
  let starHalo = null;

  // FPS counter
  let fpsAcc = 0;
  let fpsFrames = 0;
  let fpsValue = 60;

  function triggerReplay() {
    entranceElapsed = 0;
    entranceDone = false;
    A.clearTrails();
    updateHud();
    window.__christmasMusic?.chime([72, 76, 79, 84]);
  }

  function applyTheme(themeKey) {
    currentTheme = themeKey;
    const cfg = THEMES[currentTheme];
    A.options.edgeTint = cfg.edgeTint;
    A.setBackground(cfg.bg);
    updateHud();
  }

  function updateHud() {
    if (hudMode) hudMode.textContent = `THEME:${THEMES[currentTheme].label}`;
    if (hudStatus) hudStatus.textContent = entranceDone ? 'SCAN:LOCKED' : 'SCAN:RISING';
    if (btnSpin) btnSpin.textContent = spinning ? '⏸ 暂停旋转' : '▶ 继续旋转';
    if (btnLights) btnLights.textContent = lightsOn ? '✦ 彩灯:开' : '✧ 彩灯:关';
    if (btnTheme) btnTheme.textContent = `◈ ${THEMES[currentTheme].label}`;
    if (btnCrt) btnCrt.textContent = crtScanlines ? '▤ CRT:开' : '▤ CRT:关';
    document.body.classList.toggle('crt-lines', crtScanlines);
  }

  // ---- Projection Helper (plain arrays, zero Vector3 allocations in hot loop) ----
  const LIGHT = (() => {
    const lx = -0.58, ly = 0.64, lz = 0.50;
    const len = Math.hypot(lx, ly, lz);
    return [lx / len, ly / len, lz / len];
  })();

  function projectPoint(x, y, z, ca, sa, cp, sp, W, H, out) {
    const rx = x * ca - z * sa;
    const rz = x * sa + z * ca;
    const ry = y - 1.38;
    const py3 = ry * cp - rz * sp;
    const pz3 = ry * sp + rz * cp;
    const dist = 6.2;
    const vz = dist - pz3;
    const f = H / (2 * Math.tan(0.35));
    out[0] = W * 0.5 + (rx * f) / vz;
    out[1] = H * 0.56 - (py3 * f) / vz;
    out[2] = -vz; // bigger = closer
    out[3] = rx;
    out[4] = rz;
  }
  const tmpProj = [0, 0, 0, 0, 0];

  // ---- 2D Moon Crescent Sub-cell Sampler ----
  function renderCrescentMoon(W, H) {
    const mx = W * 0.14;
    const my = H * 0.22;
    const R = Math.max(26, Math.min(46, H * 0.058));
    const cutX = mx + R * 0.40;
    const cutY = my - R * 0.20;
    const cutR = R * 0.80;
    const stepX = Math.max(1.2, A.cellW * 0.25);
    const stepY = Math.max(1.2, A.cellH * 0.16);
    for (let dy = -R; dy <= R; dy += stepY) {
      for (let dx = -R; dx <= R; dx += stepX) {
        const px = mx + dx;
        const py = my + dy;
        const dMain = Math.hypot(dx, dy);
        if (dMain > R) continue;
        const dCut = Math.hypot(px - cutX, py - cutY);
        if (dCut < cutR) continue;
        const rim = Math.min(1, (dCut - cutR) / (R * 0.42));
        const edgeFade = Math.sqrt(Math.max(0, 1 - (dMain / R) * 0.35));
        const lum = 0.46 + 0.54 * rim * edgeFade;
        const u = 0.50 + 0.50 * lum;
        A.surface(px, py, -1e7, lum, 215 + 40 * u, 222 + 32 * u, 235 + 20 * u, 10);
      }
    }
    moonHalo = { x: mx - R * 0.22, y: my + R * 0.08, r: R * 2.1 };
  }

  // ---- Aurora Borealis Sky Layer (far depth -1e8, quietly clears around moon) ----
  const AURORA_GLYPHS = ['.', ':', '-', '~', '='];
  function renderAuroraAndStars(t, W, H) {
    const cols = A.cols;
    const rows = A.rows;
    const maxRow = Math.floor(rows * 0.34);
    const moonX = W * 0.14;
    const moonY = H * 0.22;
    const moonClearR = Math.max(70, H * 0.14);
    for (let r = 1; r < maxRow; r++) {
      const ny = r / maxRow;
      const py = (r + 0.5) * A.cellH;
      for (let c = 0; c < cols; c++) {
        const nx = c / cols;
        const px = (c + 0.5) * A.cellW;
        const distMoon = Math.hypot(px - moonX, py - moonY);
        if (distMoon < moonClearR) continue;
        const moonMask = Math.min(1, (distMoon - moonClearR) / (moonClearR * 0.7));
        // Gentle sweeping aurora curtains across upper sky, clearing smoothly near moon
        const wave1 = 0.38 + 0.15 * Math.sin(nx * 5.0 + t * 0.35) + 0.06 * Math.cos(nx * 10.5 - t * 0.48);
        const wave2 = 0.60 + 0.14 * Math.cos(nx * 4.2 - t * 0.27 + 1.1) + 0.05 * Math.sin(nx * 8.6 + t * 0.4);
        const dist1 = Math.abs(ny - wave1);
        const dist2 = Math.abs(ny - wave2);
        const band1 = Math.exp(-(dist1 * dist1) / 0.024) * (0.55 + 0.45 * Math.sin(nx * 11.0 + t * 0.65));
        const band2 = Math.exp(-(dist2 * dist2) / 0.032) * (0.55 + 0.45 * Math.cos(nx * 8.5 - t * 0.5));
        const energy = (band1 * 0.78 + band2 * 0.62) * moonMask;
        if (energy < 0.30) continue;
        const level = Math.min(AURORA_GLYPHS.length - 1, Math.floor((energy - 0.30) * 4.8));
        const ch = AURORA_GLYPHS[level];
        const mixViolet = band2 / (band1 + band2 + 1e-4);
        const intensity = Math.min(0.76, energy * 0.78);
        const R = (24 + 108 * mixViolet) * intensity;
        const G = (195 - 88 * mixViolet) * intensity;
        const B = (158 + 76 * mixViolet) * intensity;
        A.put(c, r, ch, R, G, B, -1e8, false);
      }
    }

    // Seeded background stars
    for (const st of stars) {
      const tw = 0.32 + 0.68 * Math.pow(0.5 + 0.5 * Math.sin(t * st.speed + st.phase), 2);
      const ch = st.bright && tw > 0.82 ? '*' : tw > 0.54 ? '+' : '.';
      A.putPx(st.fx * W, st.fy * H, ch, 175 * tw, 195 * tw, 245 * tw, -1e9, false);
    }

    // Occasional shooting stars (with trails)
    if (!still) {
      for (const sh of shootingStars) {
        const cycle = (t + sh.offset) % sh.period;
        if (cycle < 0.75) {
          const u = cycle / 0.75;
          const sx = (sh.x0 + sh.dx * u) * W;
          const sy = (sh.y0 + sh.dy * u) * H;
          const fade = Math.sin(u * Math.PI);
          A.putPx(sx, sy, '*', 235 * fade, 248 * fade, 255 * fade, -5e8, true);
        }
      }
    }
  }

  // ---- Tree Ornaments & Snowman Details ----
  function renderTreeDetails(ca, sa, cp, sp, t, W, H) {
    activeHalos = [];

    // Glass baubles
    for (const bb of baubles) {
      projectPoint(bb.x, bb.y, bb.z, ca, sa, cp, sp, W, H, tmpProj);
      A.putPx(tmpProj[0], tmpProj[1], bb.big ? 'O' : 'o', bb.col[0], bb.col[1], bb.col[2], tmpProj[2] + 0.08, false);
    }

    // Fairy lights + radial halos
    for (const fl of fairyLights) {
      projectPoint(fl.x, fl.y, fl.z, ca, sa, cp, sp, W, H, tmpProj);
      const pulse = lightsOn ? 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * fl.speed + fl.phase), 1.6) : 0.25;
      const ch = !lightsOn ? '.' : pulse > 0.72 ? '*' : pulse > 0.45 ? '+' : '.';
      const r = fl.col[0] * pulse;
      const g = fl.col[1] * pulse;
      const b = fl.col[2] * pulse;
      const placed = A.putPx(tmpProj[0], tmpProj[1], ch, r, g, b, tmpProj[2] + 0.09, false);
      if (placed && lightsOn && pulse > 0.62) {
        activeHalos.push({ x: tmpProj[0], y: tmpProj[1], r: A.cellW * 3.8, col: fl.col, alpha: 0.22 * pulse });
      }
    }

    // Star topper bright center + twinkling crown halo
    projectPoint(0, 3.38, 0, ca, sa, cp, sp, W, H, tmpProj);
    const starPulse = 0.8 + 0.2 * Math.sin(t * 2.4);
    A.putPx(tmpProj[0], tmpProj[1], '*', 255, 242, 165, tmpProj[2] + 0.14, false);
    starHalo = { x: tmpProj[0], y: tmpProj[1], r: A.cellW * 6.5, alpha: 0.34 * starPulse };

    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + t * 0.65;
      const sx = tmpProj[0] + Math.cos(ang) * A.cellW * 3.1;
      const sy = tmpProj[1] + Math.sin(ang) * A.cellH * 1.35;
      A.putPx(sx, sy, k % 2 === 0 ? '.' : '+', 255, 224, 120, 1e9, true);
    }

    // Snowman face details (eyes, carrot nose, buttons)
    const smParts = [
      { x: SM_X - 0.065, y: 0.79, z: SM_Z + 0.21, ch: '.', col: [56, 98, 175] },
      { x: SM_X + 0.065, y: 0.79, z: SM_Z + 0.21, ch: '.', col: [56, 98, 175] },
      { x: SM_X, y: 0.73, z: SM_Z + 0.24, ch: '>', col: [255, 145, 36] },
      { x: SM_X + 0.03, y: 0.73, z: SM_Z + 0.25, ch: '-', col: [255, 165, 55] },
      { x: SM_X, y: 0.38, z: SM_Z + 0.32, ch: 'o', col: [65, 92, 160] },
      { x: SM_X, y: 0.26, z: SM_Z + 0.32, ch: 'o', col: [65, 92, 160] },
    ];
    for (const part of smParts) {
      projectPoint(part.x, part.y, part.z, ca, sa, cp, sp, W, H, tmpProj);
      A.putPx(tmpProj[0], tmpProj[1], part.ch, part.col[0], part.col[1], part.col[2], tmpProj[2] + 0.14, false);
    }
  }

  // ---- Drifting Snowflakes ----
  function renderSnowfall(t, W, H) {
    const camDist = 6.2;
    for (const sf of snowflakes) {
      const fx = ((sf.fx + sf.vx * t + sf.swayAmp * Math.sin(t * sf.swayFreq + sf.phase)) % 1 + 1) % 1;
      const fy = ((sf.fy + sf.vy * t) % 1 + 1) % 1;
      const depth = -(camDist - sf.z);
      A.putPx(fx * W, fy * H, sf.ch, 215, 230, 255, depth, !still);
    }
  }

  // ---- Post-Resolve Grid Processing: Debug Views + Phosphor Themes + Scanline Entrance ----
  const SCRAMBLE_GLYPHS = '.:-=+*|/\\_~^'.split('').map((c) => c.charCodeAt(0));
  const TYPE_COLORS = [
    [95, 225, 130],  // 0 tree foliage
    [245, 70, 90],   // 1 crimson gift
    [255, 195, 65],  // 2 gold gift
    [135, 150, 210], // 3 snow
    [175, 115, 65],  // 4 trunk
    [255, 240, 110], // 5 star
    [250, 95, 175],  // 6 rose gift
    [255, 245, 200], // 7 ribbon
    [225, 235, 255], // 8 snowman
    [255, 60, 85],   // 9 scarf
    [240, 240, 200], // 10 moon
    [120, 130, 165], // 11 top hat
  ];

  function applyPostProcess(grid) {
    const { cols, rows, chr, cr, cg, cb, mov, cellMode, cellLum, cellType } = grid;

    // Optional debug inspection views (?view=value|depth|type|edge)
    if (debugView) {
      for (let i = 0; i < cols * rows; i++) {
        if (!chr[i] || chr[i] === 32) continue;
        if (debugView === 'value') {
          const v = Math.min(255, Math.max(25, cellLum[i] * 255));
          cr[i] = v; cg[i] = v; cb[i] = v;
        } else if (debugView === 'edge') {
          if (cellMode[i] === 2) { cr[i] = 255; cg[i] = 155; cb[i] = 55; }       // silhouette -> orange
          else if (cellMode[i] === 3) { cr[i] = 65; cg[i] = 235, cb[i] = 255; }  // splitEdge -> cyan
          else { cr[i] = 135; cg[i] = 145; cb[i] = 165; }                        // fill / overlay -> grey
        } else if (debugView === 'type') {
          const tc = TYPE_COLORS[cellType[i]] || [180, 180, 180];
          cr[i] = tc[0]; cg[i] = tc[1]; cb[i] = tc[2];
        } else if (debugView === 'depth') {
          const d = Math.max(0, Math.min(1, (grid.zb[i] + 9.0) / 5.5));
          cr[i] = 40 + 215 * d; cg[i] = 80 + 160 * d; cb[i] = 255 - 120 * d;
        }
      }
    }

    // Phosphor monochrome conversion when P1 Green or P3 Amber theme is active
    if (currentTheme === 'green' || currentTheme === 'amber') {
      for (let i = 0; i < cols * rows; i++) {
        if (!chr[i] || chr[i] === 32) continue;
        const lum = Math.min(1, (0.2126 * cr[i] + 0.7152 * cg[i] + 0.0722 * cb[i]) / 255);
        const boost = Math.pow(lum, 0.85);
        if (currentTheme === 'green') {
          cr[i] = 38 + 115 * boost * boost;
          cg[i] = 72 + 183 * boost;
          cb[i] = 52 + 108 * boost * boost;
        } else {
          cr[i] = 90 + 165 * boost;
          cg[i] = 54 + 150 * boost;
          cb[i] = 12 + 78 * boost * boost;
        }
      }
    }

    // Bottom-to-top scanline entrance: scramble then lock ("扫描线从下往上，字先乱跳再定住")
    if (entranceDone && fixedScanParam == null) {
      scanRowCurrent = -20;
      return;
    }

    const progress =
      fixedScanParam != null
        ? Math.max(0, Math.min(1, Number(fixedScanParam) || 0))
        : Math.max(0, Math.min(1, entranceElapsed / ENTRANCE_DURATION));

    const totalTravel = rows + 12;
    const scanRow = rows - progress * totalTravel;
    scanRowCurrent = scanRow;
    const scrambleRows = 7.2;
    const tick = Math.floor((fixedScanParam != null ? progress * 2.6 : entranceElapsed) * 26);
    const scanCol = THEMES[currentTheme].scanColor;

    for (let r = 0; r < rows; r++) {
      const onScanHead = Math.abs(r - scanRow) <= 0.6;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const jitter = (hash2D(c, r, 11) - 0.5) * 2.4;
        const cellSpan = scrambleRows + hash2D(c, r, 23) * 2.8;
        const distBelow = r - (scanRow + jitter);

        if (distBelow < 0) {
          // Above scanline: hidden until scanline reaches this row
          if (onScanHead && c % 3 === 0) {
            chr[i] = 45; // '-' subtle trace on leading scanline
            cr[i] = scanCol[0] * 0.45;
            cg[i] = scanCol[1] * 0.45;
            cb[i] = scanCol[2] * 0.45;
            mov[i] = 0;
          } else {
            chr[i] = 0;
            mov[i] = 0;
          }
          continue;
        }

        if (distBelow < cellSpan) {
          // Active scramble zone right behind rising scanline: glyphs jump rapidly before locking
          mov[i] = 0;
          const u = distBelow / cellSpan;
          const hasSceneGlyph = chr[i] !== 0 && chr[i] !== 32;
          if (hasSceneGlyph) {
            const pick = hashInt(c, r, tick) % SCRAMBLE_GLYPHS.length;
            chr[i] = SCRAMBLE_GLYPHS[pick];
            const mix = Math.pow(1 - u, 1.3);
            cr[i] = cr[i] * (1 - mix) + scanCol[0] * mix;
            cg[i] = cg[i] * (1 - mix) + scanCol[1] * mix;
            cb[i] = cb[i] * (1 - mix) + scanCol[2] * mix;
          } else if (onScanHead && c % 2 === 0) {
            chr[i] = c % 4 === 0 ? 61 : 45; // '=' or '-'
            cr[i] = scanCol[0] * 0.55;
            cg[i] = scanCol[1] * 0.55;
            cb[i] = scanCol[2] * 0.55;
          } else if (distBelow < 1.8 && hashInt(c, r, tick) % 19 === 0) {
            chr[i] = 46; // sparse trailing spark '.'
            cr[i] = scanCol[0] * 0.5;
            cg[i] = scanCol[1] * 0.5;
            cb[i] = scanCol[2] * 0.5;
          } else {
            chr[i] = 0;
          }
          continue;
        }

        // Settled / Locked zone below scramble window: brief crisp lock-in highlight pulse
        const afterLock = distBelow - cellSpan;
        if (afterLock < 3.4 && chr[i] !== 0 && chr[i] !== 32) {
          const flash = Math.pow(1 - afterLock / 3.4, 2) * 0.42;
          cr[i] = cr[i] + (235 - cr[i]) * flash;
          cg[i] = cg[i] + (255 - cg[i]) * flash;
          cb[i] = cb[i] + (245 - cb[i]) * flash;
        }
      }
    }
  }

  // ---- Pre-Glyph Halos + Rising Scanline Beam ----
  function drawBeforeGlyphs(ctx, S) {
    const { W, ch } = S;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Paint halos only where revealed below the rising scanline
    const revealY = entranceDone && fixedScanParam == null ? -1e6 : scanRowCurrent * ch;

    if (moonHalo && moonHalo.y > revealY && currentTheme === 'holiday') {
      const g = ctx.createRadialGradient(moonHalo.x, moonHalo.y, 0, moonHalo.x, moonHalo.y, moonHalo.r);
      g.addColorStop(0, 'rgba(180, 210, 255, 0.16)');
      g.addColorStop(1, 'rgba(180, 210, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(moonHalo.x, moonHalo.y, moonHalo.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (starHalo && starHalo.y > revealY) {
      const col = currentTheme === 'green' ? '120, 255, 165' : currentTheme === 'amber' ? '255, 195, 85' : '255, 224, 120';
      const g = ctx.createRadialGradient(starHalo.x, starHalo.y, 0, starHalo.x, starHalo.y, starHalo.r);
      g.addColorStop(0, `rgba(${col}, ${starHalo.alpha})`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(starHalo.x, starHalo.y, starHalo.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const h of activeHalos) {
      if (h.y < revealY) continue;
      const col =
        currentTheme === 'green'
          ? '105, 255, 155'
          : currentTheme === 'amber'
            ? '255, 190, 75'
            : `${h.col[0]}, ${h.col[1]}, ${h.col[2]}`;
      const g = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.r);
      g.addColorStop(0, `rgba(${col}, ${h.alpha})`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rising horizontal scanline glow bar during entrance
    if ((!entranceDone || fixedScanParam != null) && scanRowCurrent >= -2 && scanRowCurrent <= S.rows + 1) {
      const py = (scanRowCurrent + 0.5) * ch;
      const beamCss = THEMES[currentTheme].beamCss;
      const beamGrad = ctx.createLinearGradient(0, py - ch * 1.4, 0, py + ch * 2.8);
      beamGrad.addColorStop(0, `${beamCss}0)`);
      beamGrad.addColorStop(0.32, `${beamCss}0.38)`);
      beamGrad.addColorStop(0.45, `${beamCss}0.16)`);
      beamGrad.addColorStop(1, `${beamCss}0)`);
      ctx.fillStyle = beamGrad;
      ctx.fillRect(0, py - ch * 1.4, W, ch * 4.2);

      ctx.fillStyle = `${beamCss}0.62)`;
      ctx.fillRect(0, py - 1, W, 2);
    }

    ctx.restore();
  }

  // ---- Main Render Loop ----
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMs) / 1000));
    lastFrameMs = now;

    if (!still && fixedTimeParam == null) {
      simTime += dt;
      if (spinning && !dragging) worldYaw += dt * 0.20;
    } else if (fixedTimeParam != null) {
      worldYaw = 0.22 + simTime * 0.20;
    }

    if (!entranceDone && fixedScanParam == null) {
      entranceElapsed += dt;
      if (entranceElapsed >= ENTRANCE_DURATION + 0.45) {
        entranceDone = true;
        updateHud();
      }
    }

    fpsAcc += dt;
    fpsFrames++;
    if (fpsAcc >= 0.5) {
      fpsValue = Math.round(fpsFrames / fpsAcc);
      if (hudFps) hudFps.textContent = `${fpsValue} FPS · ${A.cols}×${A.rows}`;
      fpsAcc = 0;
      fpsFrames = 0;
    }

    const W = A.width;
    const H = A.height;
    const ca = Math.cos(worldYaw);
    const sa = Math.sin(worldYaw);
    const cp = Math.cos(camPitch);
    const sp = Math.sin(camPitch);

    A.begin();

    // 1. Tree foliage (smooth analytic cone normals + >= 30% colour floor)
    for (let i = 0; i < foliagePts.length; i++) {
      const p = foliagePts[i];
      projectPoint(p[0], p[1], p[2], ca, sa, cp, sp, W, H, tmpProj);
      const nx = p[3] * ca - p[5] * sa;
      const nz = p[3] * sa + p[5] * ca;
      const ny = p[4] * cp - nz * sp;
      const nzz = p[4] * sp + nz * cp;
      const dot = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nzz * LIGHT[2]);
      const lum = 0.12 + 0.88 * dot;
      const u = 0.30 + 0.70 * lum;
      const warmShift = p[6];
      const v = p[7];
      const r = (14 + 114 * u + 16 * warmShift * u) * v;
      const g = (60 + 162 * u + 10 * warmShift * u) * v;
      const b = (36 + 64 * u + 16 * (1 - warmShift) * u) * v;
      A.surface(tmpProj[0], tmpProj[1], tmpProj[2], lum, r, g, b, 0);
    }

    // 2. Trunk
    for (let i = 0; i < trunkPts.length; i++) {
      const p = trunkPts[i];
      projectPoint(p[0], p[1], p[2], ca, sa, cp, sp, W, H, tmpProj);
      const nx = p[3] * ca - p[5] * sa;
      const nz = p[3] * sa + p[5] * ca;
      const ny = p[4] * cp - nz * sp;
      const nzz = p[4] * sp + nz * cp;
      const dot = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nzz * LIGHT[2]);
      const lum = 0.20 + 0.80 * dot;
      const u = 0.32 + 0.68 * lum;
      A.surface(tmpProj[0], tmpProj[1], tmpProj[2], lum, 125 * u * p[6], 74 * u * p[6], 42 * u * p[6], 4);
    }

    // 3. 3D Star Topper
    for (let i = 0; i < starPts.length; i++) {
      const p = starPts[i];
      projectPoint(p[0], p[1], p[2], ca, sa, cp, sp, W, H, tmpProj);
      const nx = p[3] * ca - p[5] * sa;
      const nz = p[3] * sa + p[5] * ca;
      const ny = p[4] * cp - nz * sp;
      const nzz = p[4] * sp + nz * cp;
      const dot = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nzz * LIGHT[2]);
      const lum = 0.42 + 0.58 * dot;
      const u = 0.45 + 0.55 * lum;
      A.surface(tmpProj[0], tmpProj[1], tmpProj[2], lum, 255 * u, 218 * u, 95 * u, 5);
    }

    // 4. Muted Snow Ground
    for (let i = 0; i < snowPts.length; i++) {
      const p = snowPts[i];
      projectPoint(p[0], p[1], p[2], ca, sa, cp, sp, W, H, tmpProj);
      const radialShade = 0.85 - 0.30 * (Math.hypot(p[0], p[2]) / 2.85);
      const lum = 0.54 * radialShade;
      const s = p[3];
      A.surface(tmpProj[0], tmpProj[1], tmpProj[2], lum, 102 * s, 114 * s, 162 * s, 3);
    }

    // 5. Gift Boxes & Ribbons
    for (let i = 0; i < giftPts.length; i++) {
      const p = giftPts[i];
      projectPoint(p[0], p[1], p[2], ca, sa, cp, sp, W, H, tmpProj);
      const nx = p[3] * ca - p[5] * sa;
      const nz = p[3] * sa + p[5] * ca;
      const ny = p[4] * cp - nz * sp;
      const nzz = p[4] * sp + nz * cp;
      const dot = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nzz * LIGHT[2]);
      const lum = 0.30 + 0.70 * dot;
      const u = 0.38 + 0.62 * lum;
      A.surface(tmpProj[0], tmpProj[1], tmpProj[2], lum, p[7] * u, p[8] * u, p[9] * u, p[6]);
    }

    // 6. 3D Snowman
    for (let i = 0; i < snowmanPts.length; i++) {
      const p = snowmanPts[i];
      projectPoint(p[0], p[1], p[2], ca, sa, cp, sp, W, H, tmpProj);
      const nx = p[3] * ca - p[5] * sa;
      const nz = p[3] * sa + p[5] * ca;
      const ny = p[4] * cp - nz * sp;
      const nzz = p[4] * sp + nz * cp;
      const dot = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nzz * LIGHT[2]);
      const lum = 0.24 + 0.76 * dot;
      const u = 0.34 + 0.66 * lum;
      A.surface(tmpProj[0], tmpProj[1], tmpProj[2], lum, p[7] * u, p[8] * u, p[9] * u, p[6]);
    }

    // 7. Crescent Moon (2D sub-cell sampled in upper-left sky)
    renderCrescentMoon(W, H);

    // Resolve surfaces -> density ramp inside + shape-matched edges
    A.resolve();

    // 8. Overlays (aurora, stars, shooting stars, garland, fairy lights, snowman details, snow)
    renderAuroraAndStars(simTime, W, H);
    renderTreeDetails(ca, sa, cp, sp, simTime, W, H);
    renderSnowfall(simTime, W, H);

    // 9. Render with entrance scanline filter + pre-glyph halos
    A.render({
      beforeDrawGrid: applyPostProcess,
      beforeGlyphs: drawBeforeGlyphs,
    });

    requestAnimationFrame(frame);
  }

  // ---- Input & UI Bindings ----
  addEventListener('resize', () => A.resize());

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    worldYaw += dx * 0.008;
    camPitch = Math.max(-0.22, Math.min(0.48, camPitch + dy * 0.004));
  });
  const endDrag = () => { dragging = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  if (btnReplay) btnReplay.addEventListener('click', triggerReplay);
  if (btnSpin) btnSpin.addEventListener('click', () => { spinning = !spinning; updateHud(); });
  if (btnLights) btnLights.addEventListener('click', () => { lightsOn = !lightsOn; updateHud(); });
  if (btnTheme) {
    btnTheme.addEventListener('click', () => {
      const order = ['holiday', 'green', 'amber'];
      applyTheme(order[(order.indexOf(currentTheme) + 1) % order.length]);
    });
  }
  if (btnCrt) btnCrt.addEventListener('click', () => { crtScanlines = !crtScanlines; updateHud(); });

  addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'r') triggerReplay();
    else if (e.code === 'Space') { e.preventDefault(); spinning = !spinning; updateHud(); }
    else if (k === 'l') { lightsOn = !lightsOn; updateHud(); }
    else if (k === 't') {
      const order = ['holiday', 'green', 'amber'];
      applyTheme(order[(order.indexOf(currentTheme) + 1) % order.length]);
    } else if (k === 'c') { crtScanlines = !crtScanlines; updateHud(); }
    else if (k === 'h') { document.body.classList.toggle('hud-hidden'); }
  });

  updateHud();
  requestAnimationFrame(frame);
  window.__ready = true;
})();
