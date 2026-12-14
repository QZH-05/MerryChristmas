// Papercraft Christmas Diorama — Cut-Paper Geometry & Painted Cardstock Builders
// Built to 1:1 world scale with the ASCII scene (WORLD_SCALE = 4.0 cm per ASCII unit).

import * as THREE from 'three';
import {
  rng,
  mix,
  shade,
  shape as P2shape,
  validateOutline,
} from './lib/paperkit-2d.js';
import {
  makeCard,
  crossCard,
  prismFold,
  hinge,
} from './lib/paperkit-3d.js';

export const WORLD_SCALE = 4.0;

// Exact ASCII tree tier specs scaled cleanly by WORLD_SCALE (y0, y1, radius)
export const TREE_TIERS = [
  { y0: 1.76, y1: 5.36, r: 5.28 },
  { y0: 3.68, y1: 7.28, r: 4.40 },
  { y0: 5.52, y1: 9.12, r: 3.48 },
  { y0: 7.44, y1: 10.96, r: 2.56 },
  { y0: 9.36, y1: 12.72, r: 1.68 },
];

export const TRUNK_SPEC = { y0: 0, y1: 2.08, r: 0.74 };

export const GIFT_SPECS = [
  {
    name: 'crimson',
    x: -4.16, z: 2.88, w: 1.84, d: 1.84, h: 1.44, yaw: 0.34, delay: 0.04,
    wrap: '#be263f', wrapDark: '#8c172b', ribbon: '#f3cb52', pattern: 'stripe',
  },
  {
    name: 'gold',
    x: 3.52, z: 3.12, w: 1.68, d: 1.68, h: 1.28, yaw: -0.44, delay: 0.14,
    wrap: '#d8982c', wrapDark: '#a66d14', ribbon: '#cf2a46', pattern: 'dot',
  },
  {
    name: 'rose',
    x: -1.12, z: 4.32, w: 1.36, d: 1.36, h: 1.08, yaw: 0.18, delay: 0.09,
    wrap: '#c74f7c', wrapDark: '#942e57', ribbon: '#f5ead2', pattern: 'check',
  },
];

// ---------------------------------------------------------------------------------------------------------------
// Ground: Open Winter Card Page + Multi-Tiered Cut-Paper Snow Mound (R = 11.4)
// ---------------------------------------------------------------------------------------------------------------

function buildScallopDiscPts(rBase, amp, lobes, seed, n = 96) {
  const r = rng(seed);
  const p1 = r() * Math.PI * 2;
  const p2 = r() * Math.PI * 2;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const w = 1 + amp * (0.65 * Math.sin(a * lobes + p1) + 0.35 * Math.sin(a * (lobes * 2 - 1) + p2));
    pts.push([Math.cos(a) * rBase * w, Math.sin(a) * rBase * w]);
  }
  return pts;
}

export function buildSnowStage({ paper }) {
  const root = new THREE.Group();

  // Wide tabletop winter snow base sheet (extends smoothly into deep night haze)
  const floorPts = buildScallopDiscPts(46, 0.015, 5, 101, 64);
  const floorCard = makeCard(floorPts, {
    paper,
    seed: 102,
    thickness: 0.16,
    edgeWidth: 0.10,
    edgeColor: '#c9daf0',
    contact: { amount: 0 },
    folds: [],
    back: false,
    pxPerUnit: 24,
    effects: 0,
    paint: (P) => {
      const r = P.r;
      const g = P.g;
      const gr = g.createRadialGradient(0, 0, 4, 0, 0, 46);
      gr.addColorStop(0, '#dae6f6');
      gr.addColorStop(0.35, '#c7d6ec');
      gr.addColorStop(0.75, '#9cb4db');
      gr.addColorStop(1, '#5d76a8');
      g.fillStyle = gr;
      g.fillRect(-48, -48, 96, 96);
      // Soft concentric snowdrift shading rings
      for (let i = 0; i < 6; i++) {
        const rad = 13 + i * 5.5;
        g.beginPath();
        g.arc((r() - 0.5) * 4, (r() - 0.5) * 3, rad, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(130, 158, 210, 0.16)';
        g.lineWidth = 0.9;
        g.stroke();
      }
      // Subtle open storybook spine crease down x = 0
      g.beginPath();
      g.moveTo(0, -44);
      g.lineTo(0, 44);
      g.strokeStyle = 'rgba(42, 62, 118, 0.14)';
      g.lineWidth = 0.22;
      g.stroke();
    },
  });
  floorCard.rotation.x = -Math.PI / 2;
  floorCard.position.y = -0.34;
  root.add(floorCard);

  // Three stepped paper snow-mound plates: outer radius = 11.4, top plateau y = 0.0 (radius >= 7.2)
  const tiers = [
    { r: 11.4, yTop: -0.18, thick: 0.10, amp: 0.032, lobes: 7, fill: '#d6e3f4', lip: '#b4c9e6', seed: 111 },
    { r: 9.2, yTop: -0.09, thick: 0.10, amp: 0.035, lobes: 6, fill: '#e3ecf9', lip: '#c6d8f0', seed: 112 },
    { r: 7.35, yTop: 0.00, thick: 0.10, amp: 0.025, lobes: 5, fill: '#eef4fc', lip: '#d4e2f5', seed: 113 },
  ];

  for (const t of tiers) {
    const pts = buildScallopDiscPts(t.r, t.amp, t.lobes, t.seed, 84);
    const tierCard = makeCard(pts, {
      paper,
      seed: t.seed,
      thickness: t.thick,
      edgeWidth: 0.08,
      edgeColor: '#d7e6fb',
      contact: { amount: 0 },
      folds: [],
      back: false,
      pxPerUnit: 42,
      paint: (P) => {
        P.fill(t.fill);
        P.innerShade('#7593c9', { dx: -0.025, dy: 0.03, blurPx: 14, alpha: 0.35 });
        P.marks('dab', { color: t.lip, alpha: 0.32, size: 0.055, density: 0.65 });
      },
    });
    tierCard.rotation.x = -Math.PI / 2;
    tierCard.position.y = t.yTop - t.thick * 0.5;
    root.add(tierCard);
  }

  return root;
}

// ---------------------------------------------------------------------------------------------------------------
// Hero Tree: Radial Slotted Cardstock Tree ("树是几张卡片插成一圈") + 3D Star Topper
// ---------------------------------------------------------------------------------------------------------------

function buildRightTreeEdgePts() {
  const edge = [];
  edge.push([TRUNK_SPEC.r, TRUNK_SPEC.y0]);
  edge.push([TRUNK_SPEC.r, TREE_TIERS[0].y0]);

  for (let ti = 0; ti < TREE_TIERS.length; ti++) {
    const spec = TREE_TIERS[ti];
    const next = TREE_TIERS[ti + 1];
    const endY = next ? next.y0 + 0.22 : spec.y1 - 0.06;
    const segs = 6;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const y = spec.y0 + (endY - spec.y0) * u;
      const coneR = spec.r * Math.max(0, (spec.y1 - y) / (spec.y1 - spec.y0));
      // Subtle branch bough scallop along the slope without crossing inner axis
      const scallop = s === 0 || s === segs ? 0 : Math.sin(u * Math.PI * 2) * 0.14;
      const x = Math.max(0.16, coneR + scallop);
      edge.push([x, y]);
    }
  }
  return edge;
}

function buildHalfTreePts(xInner = 0.06) {
  const right = buildRightTreeEdgePts();
  const pts = [[xInner, 0], ...right, [xInner, TREE_TIERS[4].y1]];
  validateOutline(pts);
  return pts;
}

function buildFullSpineTreePts() {
  const right = buildRightTreeEdgePts();
  const left = right.slice().reverse().map(([x, y]) => [-x, y]);
  const pts = [
    [-TRUNK_SPEC.r, 0],
    ...right,
    [0, TREE_TIERS[4].y1 + 0.04],
    ...left,
  ];
  validateOutline(pts);
  return pts;
}

function buildTreeTierPoly(spec, xMin, xMaxScale = 1, sideMode = 'full') {
  const y0 = spec.y0;
  const y1 = spec.y1;
  const r = spec.r * xMaxScale;
  if (sideMode === 'half') {
    const pts = [[xMin, y0], [r, y0]];
    const n = 5;
    for (let i = 1; i < n; i++) {
      const u = i / n;
      const y = y0 + (y1 - y0) * u;
      const xr = Math.max(xMin + 0.04, r * (1 - u) + Math.sin(u * Math.PI * 2) * 0.11);
      pts.push([xr, y]);
    }
    pts.push([xMin, y1]);
    return pts;
  }
  return [[-r, y0], [r, y0], [0, y1]];
}

function paintTreeCard(P, { half = false, halfSign = 1, seed = 1 } = {}) {
  const r = rng(seed * 97 + 13);
  const sX = (v) => (half ? v * halfSign : v);

  // Deep forest base coat
  P.fill('#154a30');

  // Bark trunk at bottom (y = 0 .. 2.15)
  const trunkPoly = half
    ? (halfSign > 0
      ? [[0.04, 0], [0.85, 0], [0.85, 2.25], [0.04, 2.25]]
      : [[-0.85, 0], [-0.04, 0], [-0.04, 2.25], [-0.85, 2.25]])
    : [[-0.85, 0], [0.85, 0], [0.85, 2.25], [-0.85, 2.25]];
  P.layer(trunkPoly, '#5e3b23', { depth: 0.7, lip: 0.55, shade: 0.9, shadow: 0.6 });

  // Trunk grain streaks
  P.draw((ctx) => {
    ctx.strokeStyle = 'rgba(38, 22, 12, 0.42)';
    ctx.lineWidth = 0.06;
    for (let x = half ? 0.18 : -0.58; x <= 0.62; x += 0.18) {
      ctx.beginPath();
      ctx.moveTo(sX(x), 0.08);
      ctx.lineTo(sX(x) + (r() - 0.5) * 0.06, 2.0);
      ctx.stroke();
    }
  });

  // 5 Overlapping Spruce Bough Tiers laid bottom-up as cut paper layers
  const tierPalette = ['#185738', '#1e6942', '#267c4e', '#2e9059', '#3aa266'];
  for (let ti = 0; ti < TREE_TIERS.length; ti++) {
    const spec = TREE_TIERS[ti];
    const baseCol = tierPalette[ti];
    const topCol = shade(baseCol, 0.22);
    const rawTier = buildTreeTierPoly(spec, half ? 0.04 : -spec.r, 1.04, half ? 'half' : 'full');
    const tierPts = half && halfSign < 0
      ? rawTier.slice().reverse().map(([px, py]) => [-px, py])
      : rawTier;

    P.layer((lg) => {
      const grad = lg.createLinearGradient(0, spec.y0, 0, spec.y1);
      grad.addColorStop(0, shade(baseCol, -0.18));
      grad.addColorStop(0.55, baseCol);
      grad.addColorStop(1, topCol);
      lg.fillStyle = grad;
      lg.beginPath();
      tierPts.forEach(([px, py], idx) => (idx ? lg.lineTo(px, py) : lg.moveTo(px, py)));
      lg.closePath();
      lg.fill();
    }, baseCol, {
      depth: 1.15,
      rim: 0.45,
      rimColor: '#bde4ca',
      lip: 0.9,
      lipColor: '#e4f7ea',
      shadow: 1.1,
      shadowColor: 'rgba(10, 26, 20, 0.48)',
    });

    // Pine needle ticks + draped garland swag inside this tier
    P.draw((ctx) => {
      ctx.save();
      ctx.beginPath();
      tierPts.forEach(([px, py], idx) => (idx ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.clip();

      ctx.strokeStyle = 'rgba(175, 232, 194, 0.28)';
      ctx.lineWidth = 0.045;
      for (let y = spec.y0 + 0.25; y < spec.y1 - 0.3; y += 0.42) {
        const wAt = spec.r * (spec.y1 - y) / (spec.y1 - spec.y0);
        const xmin = half ? 0.14 : -wAt * 0.88;
        const xmax = wAt * 0.88;
        for (let x = xmin; x <= xmax; x += 0.34) {
          const jx = sX(x + (r() - 0.5) * 0.12);
          ctx.beginPath();
          ctx.moveTo(jx, y + 0.12);
          ctx.lineTo(jx + Math.sign(jx || 1) * 0.12, y - 0.14);
          ctx.stroke();
        }
      }

      const gY = spec.y0 + 0.58;
      const span = spec.r * 0.78;
      ctx.strokeStyle = ti % 2 === 0 ? '#eec24d' : '#de485b';
      ctx.lineWidth = 0.095;
      ctx.beginPath();
      if (half) {
        ctx.moveTo(sX(0.06), gY + 0.38);
        ctx.quadraticCurveTo(sX(span * 0.55), gY - 0.25, sX(span * 1.05), gY + 0.18);
      } else {
        ctx.moveTo(-span, gY + 0.22);
        ctx.quadraticCurveTo(0, gY - 0.36, span, gY + 0.22);
      }
      ctx.stroke();
      ctx.restore();
    });
  }

  // Printed ornament baubles + warm glowing fairy bulbs
  const baubleCols = ['#e63b54', '#f2c144', '#56b5e8', '#df669e', '#f5f2e6'];
  const bulbs = [];

  for (let ti = 0; ti < TREE_TIERS.length; ti++) {
    const spec = TREE_TIERS[ti];
    const count = half ? (ti < 3 ? 4 : 3) : (ti < 3 ? 7 : 5);
    for (let bi = 0; bi < count; bi++) {
      const u = (bi + 0.55 + (r() - 0.5) * 0.25) / count;
      const y = spec.y0 + 0.45 + u * (spec.y1 - spec.y0 - 1.1);
      const maxX = spec.r * (spec.y1 - y) / (spec.y1 - spec.y0) * 0.76;
      if (maxX < 0.26) continue;
      const x = half
        ? sX(0.28 + (maxX - 0.28) * (0.18 + 0.75 * r()))
        : (bi % 2 === 0 ? 1 : -1) * (0.35 + (maxX - 0.35) * (0.2 + 0.75 * r()));
      const rad = 0.16 + r() * 0.08;
      const col = baubleCols[Math.floor(r() * baubleCols.length)];
      bulbs.push({ x, y, rad, col, isGlow: r() < 0.48 });
    }
  }

  P.parts((pg, ink) => {
    for (const b of bulbs) {
      if (b.isGlow) continue;
      pg.fillStyle = ink(b.col);
      pg.beginPath();
      pg.arc(b.x, b.y, b.rad, 0, Math.PI * 2);
      pg.fill();
      pg.fillStyle = ink('rgba(255,250,235,0.65)', 'print');
      pg.beginPath();
      pg.arc(b.x - b.rad * 0.28, b.y + b.rad * 0.28, b.rad * 0.26, 0, Math.PI * 2);
      pg.fill();
    }
  }, { depth: 0.75, lip: 0.9, shadow: 0.85, rim: 0 });

  P.draw((ctx) => {
    for (const b of bulbs) {
      if (!b.isGlow) continue;
      ctx.fillStyle = '#ffeb94';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.rad * 0.92, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  P.glow((gc) => {
    for (const b of bulbs) {
      if (!b.isGlow) continue;
      gc.fillStyle = '#ffffff';
      gc.beginPath();
      gc.arc(b.x, b.y, b.rad * 0.92, 0, Math.PI * 2);
      gc.fill();
    }
  });

  if (!half) {
    P.draw((ctx) => {
      ctx.strokeStyle = 'rgba(10, 28, 18, 0.35)';
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(0, 0.15);
      ctx.lineTo(0, 12.4);
      ctx.stroke();
    });
  }
}

function buildStarPts(outerR = 1.20, innerR = 0.50) {
  // 5-pointed star sitting on a short stem above the tree apex (center at local y = 0.82 -> world 12.70 + 0.82 = 13.52)
  const cy = 0.82;
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    const rad = i % 2 === 0 ? outerR : innerR;
    pts.push([Math.cos(a) * rad, cy + Math.sin(a) * rad]);
  }
  validateOutline(pts);
  return pts;
}

export function buildSlottedPaperTree({ paper }) {
  const treeContent = new THREE.Group();

  // Central full symmetric spine card (0 deg / 180 deg)
  const spinePts = buildFullSpineTreePts();
  const spineMesh = makeCard(spinePts, {
    paper,
    seed: 201,
    thickness: 0.10,
    edgeWidth: 0.075,
    edgeColor: '#bfe3cc',
    contact: { amount: 0.12, height: 0.5, color: '#24357c' },
    folds: ['bottom'],
    back: 'mirror',
    glowColor: '#ffd463',
    glow: 1.55,
    pxPerUnit: 56,
    paint: (P) => paintTreeCard(P, { half: false, seed: 201 }),
  });
  treeContent.add(spineMesh);

  // Slotted joiner collars (paper notches holding radial cards in a circle)
  const collarGroup = new THREE.Group();
  for (const cy of [2.15, 6.05, 9.85]) {
    const rad = cy < 3 ? 0.88 : cy < 7 ? 0.58 : 0.36;
    const disc = makeCard(P2shape.ngon(10, rad), {
      paper,
      seed: 210 + Math.round(cy),
      thickness: 0.06,
      edgeWidth: 0.04,
      edgeColor: '#c9c0a8',
      contact: { amount: 0 },
      folds: [],
      back: false,
      pxPerUnit: 48,
      paint: (P) => {
        P.fill(cy < 3 ? '#5f3c24' : '#256c44');
        P.innerShade('#15241b', { blurPx: 8, alpha: 0.35 });
      },
    });
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = cy;
    collarGroup.add(disc);
  }
  treeContent.add(collarGroup);

  // 6 Slotted radial half-wings completing the 8-wing radial circle (every 45 deg)
  const wingTargets = [
    { targetYaw: Math.PI * 0.25, foldYaw: 0, stackZ: 0.05 },
    { targetYaw: Math.PI * 0.50, foldYaw: 0, stackZ: 0.09 },
    { targetYaw: Math.PI * 0.75, foldYaw: Math.PI, stackZ: 0.05 },
    { targetYaw: -Math.PI * 0.75, foldYaw: -Math.PI, stackZ: -0.05 },
    { targetYaw: -Math.PI * 0.50, foldYaw: -Math.PI, stackZ: -0.09 },
    { targetYaw: -Math.PI * 0.25, foldYaw: 0, stackZ: -0.05 },
  ];

  const halfPts = buildHalfTreePts(0.06);
  const wings = [];
  const glowMeshes = [spineMesh];

  for (let i = 0; i < wingTargets.length; i++) {
    const wt = wingTargets[i];
    const wingPivot = new THREE.Group();
    const wingMesh = makeCard(halfPts, {
      paper,
      seed: 220 + i * 11,
      thickness: 0.095,
      edgeWidth: 0.075,
      edgeColor: '#bfe3cc',
      contact: { amount: 0.10, height: 0.45, color: '#24357c' },
      folds: ['bottom', 'left'],
      back: (P) => paintTreeCard(P, { half: true, halfSign: -1, seed: 220 + i * 11 }),
      backRes: 0.85,
      glowColor: '#ffd463',
      glow: 1.55,
      pxPerUnit: 56,
      paint: (P) => paintTreeCard(P, { half: true, halfSign: 1, seed: 220 + i * 11 }),
    });
    wingPivot.add(wingMesh);
    treeContent.add(wingPivot);
    wings.push({ pivot: wingPivot, ...wt });
    glowMeshes.push(wingMesh);
  }

  // 3D Slotted Cross-Card Paper Star Topper centered at y = 13.52
  const starPts = buildStarPts(1.20, 0.50);
  const starMount = new THREE.Group();
  starMount.position.set(0, 12.70, 0);

  // Thin gold slotted stem connecting apex (y = 12.60) to star bottom notch (y = 13.10)
  const stem = makeCard([[-0.10, -0.35], [0.10, -0.35], [0.08, 0.55], [-0.08, 0.55]], {
    paper,
    seed: 291,
    thickness: 0.07,
    edgeWidth: 0.03,
    edgeColor: '#ffe994',
    contact: { amount: 0 },
    folds: [],
    back: 'mirror',
    paint: (P) => P.fill('#dfb038'),
  });
  starMount.add(stem);

  const starCross = crossCard(starPts, {
    paper,
    seed: 295,
    thickness: 0.09,
    edgeWidth: 0.06,
    edgeColor: '#fff0b2',
    contact: { amount: 0 },
    folds: [],
    back: 'mirror',
    glowColor: '#ffea80',
    glow: 1.65,
    pxPerUnit: 72,
    paint: (P) => {
      P.gradient('#e6a825', '#ffe778', 0.35);
      P.layer(buildStarPts(0.76, 0.32), '#fff4a8', {
        depth: 0.8, lip: 0.9, rim: 0.3, rimColor: '#fffbe0', shadow: 0.7,
      });
      P.glow((gc) => {
        const inner = buildStarPts(0.86, 0.36);
        gc.fillStyle = '#ffffff';
        gc.beginPath();
        inner.forEach(([x, y], idx) => (idx ? gc.lineTo(x, y) : gc.moveTo(x, y)));
        gc.closePath();
        gc.fill();
      });
    },
  });
  starMount.add(starCross);
  treeContent.add(starMount);

  // Find star child glow meshes cleanly
  starCross.traverse((o) => {
    if (o.isMesh && o.userData.setGlow) glowMeshes.push(o);
  });

  // Radial fan & star pop-up choreography tied cleanly to FlapSpring scalar p
  treeContent.userData.follow = (p) => {
    const tFan = THREE.MathUtils.clamp((p - 0.14) / 0.86, 0, 1.06);
    const fanSmooth = tFan <= 1
      ? tFan * tFan * (3 - 2 * tFan)
      : 1 + (tFan - 1) * 1.15;
    for (const w of wings) {
      w.pivot.rotation.y = w.foldYaw + (w.targetYaw - w.foldYaw) * fanSmooth;
      w.pivot.position.z = w.stackZ * Math.max(0, 1 - fanSmooth);
    }
    const collarScale = THREE.MathUtils.clamp((p - 0.35) / 0.65, 0.02, 1);
    collarGroup.visible = p > 0.25;
    collarGroup.scale.set(collarScale, 1, collarScale);

    // Cross-star unfolds open in 3D just as the tree reaches upright
    const starOpen = THREE.MathUtils.clamp((p - 0.32) / 0.68, 0, 1.1);
    if (starCross.userData.follow) starCross.userData.follow(starOpen);
  };

  treeContent.userData.setLightsOn = (on) => {
    for (const m of glowMeshes) {
      if (m.userData.setGlow) m.userData.setGlow(on ? (m === starCross.children[0] ? 1.65 : 1.55) : 0);
    }
  };
  treeContent.userData.glowMeshes = glowMeshes;

  const treeHinge = hinge(treeContent, {
    at: new THREE.Vector3(0, 0, 0),
    yaw: 0,
    open: 0,
    size: 0.64,
    flat: -Math.PI / 2 + 0.015,
    rest: 0,
    delay: 0.10,
  });

  return { hinge: treeHinge, content: treeContent };
}

// ---------------------------------------------------------------------------------------------------------------
// Folded Origami Gift Boxes ("礼物是折纸盒") via prismFold
// ---------------------------------------------------------------------------------------------------------------

function buildOrigamiBow(ribbonCol, paper, seed) {
  const bowPts = [
    [-0.08, 0],
    [-0.44, 0.14],
    [-0.50, 0.34],
    [-0.24, 0.42],
    [0, 0.18],
    [0.24, 0.42],
    [0.50, 0.34],
    [0.44, 0.14],
    [0.08, 0],
  ];
  validateOutline(bowPts);
  const bow = crossCard(bowPts, {
    paper,
    seed,
    thickness: 0.045,
    edgeWidth: 0.035,
    edgeColor: shade(ribbonCol, 0.35),
    contact: { amount: 0 },
    folds: ['bottom'],
    back: 'mirror',
    pxPerUnit: 84,
    paint: (P) => {
      P.gradient(shade(ribbonCol, -0.15), shade(ribbonCol, 0.16), 0.15);
      P.parts((pg, ink) => {
        pg.fillStyle = ink(shade(ribbonCol, 0.25));
        pg.beginPath();
        pg.arc(0, 0.14, 0.12, 0, Math.PI * 2);
        pg.fill();
      }, { depth: 0.6, rim: 0 });
    },
  });
  return bow;
}

export function buildOrigamiGift(spec, { paper, index }) {
  const hw = spec.w / 2;
  const hd = spec.d / 2;
  const footprint = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];

  const paintWall = (P) => {
    const { x0, y0, x1, y1 } = P.box;
    const w = x1 - x0;
    const h = y1 - y0;
    const cx = (x0 + x1) * 0.5;
    P.gradient(spec.wrapDark, spec.wrap, 0.2);
    if (spec.pattern === 'stripe') {
      P.marks('stripe', { color: shade(spec.wrap, 0.22), alpha: 0.25, size: 0.14, width: 1 });
    } else if (spec.pattern === 'dot') {
      P.marks('dot', { color: shade(spec.wrap, 0.32), alpha: 0.32, size: 0.12 });
    } else {
      P.marks('hatch', { color: shade(spec.wrap, -0.25), alpha: 0.22, size: 0.16, angle: 0.35 });
    }
    // Layered vertical ribbon strip down wall middle
    const rw = w * 0.20;
    P.layer([[cx - rw / 2, y0], [cx + rw / 2, y0], [cx + rw / 2, y1], [cx - rw / 2, y1]], spec.ribbon, {
      depth: 0.65, lip: 0.9, shadow: 0.85, rim: 0.2, rimColor: shade(spec.ribbon, 0.3),
    });
    // Subtle top lid fold overhang lip shadow
    P.draw((ctx) => {
      ctx.fillStyle = 'rgba(20, 12, 16, 0.18)';
      ctx.fillRect(x0, y1 - h * 0.08, w, h * 0.08);
    });
  };

  const paintRoof = (P) => {
    const { x0, y0, x1, y1 } = P.box;
    const w = x1 - x0;
    const h = y1 - y0;
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    P.fill(shade(spec.wrap, 0.1));
    P.marks('dab', { color: shade(spec.wrap, 0.26), alpha: 0.22, size: 0.10 });
    const rw = Math.min(w, h) * 0.21;
    P.layer((lg) => {
      lg.fillRect(cx - rw / 2, y0, rw, h);
      lg.fillRect(x0, cy - rw / 2, w, rw);
    }, spec.ribbon, { depth: 0.65, lip: 0.9, shadow: 0.85, rim: 0.2, rimColor: shade(spec.ribbon, 0.3) });
  };

  const box = prismFold(footprint, {
    h: spec.h,
    roof: 'flat',
    paper,
    seed: 300 + index * 17,
    thickness: 0.055,
    edgeWidth: 0.045,
    center: true,
    paints: { wall: paintWall, roof: paintRoof },
  });

  // Origami cross-slotted paper bow sitting atop lid
  const bow = buildOrigamiBow(spec.ribbon, paper, 350 + index * 19);
  bow.scale.setScalar(spec.w * 0.56);
  if (box.userData.top) box.userData.top.add(bow);

  const origFollow = box.userData.follow;
  box.userData.follow = (p) => {
    origFollow(p);
    if (bow.userData.follow) {
      const bp = THREE.MathUtils.clamp((p - 0.55) / 0.45, 0, 1.08);
      bow.userData.follow(bp);
    }
  };

  return hinge(box, {
    at: new THREE.Vector3(spec.x, 0, spec.z),
    yaw: spec.yaw,
    open: 0,
    size: 0.38,
    flat: -Math.PI / 2 + 0.015,
    rest: 0,
    delay: spec.delay,
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Paper Snowman (at (6.48, 0, -0.72), height 4.6)
// ---------------------------------------------------------------------------------------------------------------

function buildSnowmanOutlinePts() {
  // Centered CCW outline: rounded snow belly + head + black top-hat brim + crown
  const right = [];
  // Bottom torso flat sit base y = 0..0.06
  right.push([0.74, 0]);
  // Torso curve centered around y = 1.18, radius = 1.24
  for (let i = 0; i <= 10; i++) {
    const a = -0.38 * Math.PI + (i / 10) * (0.76 * Math.PI);
    const x = Math.max(0.56, Math.cos(a) * 1.24);
    const y = 1.18 + Math.sin(a) * 1.22;
    if (y > 0.02 && y < 2.22) right.push([x, y]);
  }
  right.push([0.56, 2.22]); // scarf waist
  // Head curve centered around y = 2.98, radius = 0.84
  for (let i = 0; i <= 8; i++) {
    const a = -0.28 * Math.PI + (i / 8) * (0.58 * Math.PI);
    const x = Math.max(0.50, Math.cos(a) * 0.84);
    const y = 2.98 + Math.sin(a) * 0.82;
    if (y > 2.26 && y < 3.74) right.push([x, y]);
  }
  // Top-hat brim + crown (3.72 .. 4.60)
  right.push([1.06, 3.74], [1.06, 3.92], [0.64, 3.92], [0.60, 4.60]);
  const left = right.slice().reverse().map(([x, y]) => [-x, y]);
  const pts = [[-0.74, 0], ...right, [0, 4.60], ...left];
  validateOutline(pts);
  return pts;
}

export function buildPaperSnowman({ paper }) {
  const pts = buildSnowmanOutlinePts();
  const bodyGroup = new THREE.Group();

  const paintSnowFace = (P) => {
    P.fill('#f1f6fd');
    P.innerShade('#7e9bd0', { dx: -0.02, dy: 0.02, blurPx: 14, alpha: 0.38 });

    // Upper head disc layer
    P.layer((lg) => {
      lg.beginPath();
      lg.arc(0, 2.98, 0.82, 0, Math.PI * 2);
      lg.fill();
    }, '#f5f8ff', { depth: 0.75, lip: 0.85, shadow: 0.8, rim: 0.25, rimColor: '#ffffff' });

    // Crimson festive scarf neck band + floating tail
    P.layer((lg) => {
      lg.fillRect(-0.62, 2.04, 1.24, 0.30);
      lg.beginPath();
      lg.moveTo(0.24, 2.12);
      lg.lineTo(0.68, 1.50);
      lg.lineTo(0.42, 1.40);
      lg.lineTo(0.08, 2.06);
      lg.closePath();
      lg.fill();
    }, '#cc2942', { depth: 0.85, lip: 0.9, shadow: 0.9, rim: 0.2, rimColor: '#f6b3be' });

    // Top hat
    P.layer((lg) => {
      lg.fillRect(-1.10, 3.72, 2.20, 0.22);
      lg.fillRect(-0.66, 3.92, 1.32, 0.72);
    }, '#1c243b', { depth: 0.8, lip: 0.6, shadow: 0.8, rim: 0.2, rimColor: '#6b7eb5' });
    P.layer([[-0.66, 3.92], [0.66, 3.92], [0.66, 4.10], [-0.66, 4.10]], '#cf2d46', {
      depth: 0.5, lip: 0.7, shadow: 0.5, rim: 0,
    });

    // Charcoal buttons + face features + rosy cheeks
    P.parts((pg, ink) => {
      pg.fillStyle = ink('#1e263d');
      for (const by of [1.56, 1.12, 0.68]) {
        pg.beginPath(); pg.arc(0, by, 0.11, 0, Math.PI * 2); pg.fill();
      }
      pg.beginPath(); pg.arc(-0.26, 3.22, 0.085, 0, Math.PI * 2); pg.fill();
      pg.beginPath(); pg.arc(0.26, 3.22, 0.085, 0, Math.PI * 2); pg.fill();
      for (let s = -2; s <= 2; s++) {
        pg.beginPath();
        pg.arc(s * 0.14, 2.74 + Math.abs(s) * 0.035, 0.042, 0, Math.PI * 2);
        pg.fill();
      }
      pg.fillStyle = ink('#e8788a', 'print');
      pg.beginPath(); pg.arc(-0.44, 3.00, 0.11, 0, Math.PI * 2); pg.fill();
      pg.beginPath(); pg.arc(0.44, 3.00, 0.11, 0, Math.PI * 2); pg.fill();
    }, { depth: 0.55, lip: 0.5, shadow: 0.5, rim: 0 });
  };

  // Seamless primary front plane (no center face seam crack!)
  const frontCard = makeCard(pts, {
    paper,
    seed: 401,
    thickness: 0.085,
    edgeWidth: 0.055,
    edgeColor: '#e8effa',
    contact: { amount: 0.12, height: 0.45, color: '#24357c' },
    folds: ['bottom'],
    back: 'mirror',
    pxPerUnit: 64,
    paint: paintSnowFace,
  });
  bodyGroup.add(frontCard);

  // Rear 3D slotted depth fin tucked cleanly behind front plane (x <= -0.05 in local fin frame -> z <= -0.05)
  const rearHalfPts = [];
  rearHalfPts.push([0.05, 0], [0.74, 0]);
  for (let i = 0; i <= 8; i++) {
    const a = -0.36 * Math.PI + (i / 8) * (0.72 * Math.PI);
    const x = Math.max(0.56, Math.cos(a) * 1.18);
    const y = 1.18 + Math.sin(a) * 1.18;
    if (y > 0.05 && y < 2.22) rearHalfPts.push([x, y]);
  }
  rearHalfPts.push([0.56, 2.22]);
  for (let i = 0; i <= 6; i++) {
    const a = -0.26 * Math.PI + (i / 6) * (0.54 * Math.PI);
    const x = Math.max(0.50, Math.cos(a) * 0.80);
    const y = 2.98 + Math.sin(a) * 0.78;
    if (y > 2.28 && y < 3.72) rearHalfPts.push([x, y]);
  }
  rearHalfPts.push([1.02, 3.74], [1.02, 3.92], [0.62, 3.92], [0.58, 4.58], [0.05, 4.58]);
  validateOutline(rearHalfPts);

  const rearWing = makeCard(rearHalfPts, {
    paper,
    seed: 407,
    thickness: 0.08,
    edgeWidth: 0.05,
    edgeColor: '#dce7f7',
    contact: { amount: 0.12, height: 0.45, color: '#24357c' },
    folds: ['bottom', 'left'],
    back: 'mirror',
    pxPerUnit: 52,
    paint: (P) => {
      P.fill('#e3ecf8');
      P.layer([[0.04, 2.04], [0.62, 2.04], [0.62, 2.34], [0.04, 2.34]], '#cc2942', { depth: 0.5, rim: 0 });
      P.layer([[0.04, 3.72], [1.06, 3.72], [1.06, 3.92], [0.64, 3.92], [0.60, 4.60], [0.04, 4.60]], '#1c243b', { depth: 0.5, rim: 0 });
    },
  });
  const rearPivot = new THREE.Group();
  rearPivot.add(rearWing);
  bodyGroup.add(rearPivot);

  // Prominent protruding 3D cardstock orange carrot nose on the front face
  const nose = makeCard([[0, -0.14], [0.88, 0.0], [0, 0.14]], {
    paper,
    seed: 419,
    thickness: 0.07,
    edgeWidth: 0.035,
    edgeColor: '#ffd4a0',
    contact: { amount: 0 },
    folds: ['left'],
    back: 'mirror',
    pxPerUnit: 84,
    paint: (P) => P.gradient('#d95b16', '#fa9a38', 0),
  });
  nose.position.set(0, 2.98, 0.04);
  nose.rotation.y = -Math.PI / 2;
  bodyGroup.add(nose);

  bodyGroup.userData.follow = (p) => {
    const t = THREE.MathUtils.clamp((p - 0.15) / 0.85, 0, 1);
    // Folds flat along spine when p=0, opens straight backward (-Z -> rotation.y = +PI/2) without poking front face!
    rearPivot.rotation.y = (Math.PI / 2) * t;
  };

  return hinge(bodyGroup, {
    at: new THREE.Vector3(6.48, 0, -0.72),
    yaw: -0.32,
    open: 0,
    size: 0.44,
    flat: -Math.PI / 2 + 0.015,
    rest: 0,
    delay: 0.24,
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Background Scenery: Distant Paper Pine Trees, Layered Paper Mountains, Paper Crescent Moon & Stars
// ---------------------------------------------------------------------------------------------------------------

function buildSimpleConiferPts(w, h) {
  const hw = w * 0.5;
  const pts = [
    [-w * 0.12, 0], [w * 0.12, 0], [w * 0.12, h * 0.14],
    [hw, h * 0.14], [hw * 0.58, h * 0.44],
    [hw * 0.78, h * 0.41], [hw * 0.36, h * 0.70],
    [hw * 0.54, h * 0.68], [0, h],
    [-hw * 0.54, h * 0.68], [-hw * 0.36, h * 0.70],
    [-hw * 0.78, h * 0.41], [-hw * 0.58, h * 0.44],
    [-hw, h * 0.14], [-w * 0.12, h * 0.14],
  ];
  validateOutline(pts);
  return pts;
}

export function buildBackgroundPines({ paper }) {
  const specs = [
    { x: -12.6, z: -6.8, h: 5.5, w: 3.1, cross: true, delay: 0.34, seed: 501 },
    { x: -16.8, z: -9.2, h: 6.4, w: 3.5, cross: false, delay: 0.44, seed: 502 },
    { x: -7.8, z: -10.5, h: 4.5, w: 2.5, cross: false, delay: 0.40, seed: 503 },
    { x: 11.6, z: -6.4, h: 5.2, w: 2.9, cross: true, delay: 0.36, seed: 504 },
    { x: 15.6, z: -8.8, h: 6.1, w: 3.3, cross: false, delay: 0.46, seed: 505 },
    { x: 8.4, z: -10.8, h: 4.3, w: 2.4, cross: false, delay: 0.42, seed: 506 },
    { x: 20.6, z: -10.2, h: 5.6, w: 3.1, cross: false, delay: 0.50, seed: 507 },
  ];

  const hinges = [];
  for (const sp of specs) {
    const pts = buildSimpleConiferPts(sp.w, sp.h);
    const builder = sp.cross ? crossCard : makeCard;
    const mesh = builder(pts, {
      paper,
      seed: sp.seed,
      thickness: 0.08,
      edgeWidth: 0.06,
      edgeColor: '#b7cee8',
      contact: { amount: 0.14, height: 0.5, color: '#1b2b5e' },
      folds: ['bottom'],
      back: 'mirror',
      pxPerUnit: 40,
      effects: sp.cross ? 1 : 0.65,
      paint: (P) => {
        P.fill('#163747');
        P.layer([[-sp.w * 0.14, 0], [sp.w * 0.14, 0], [sp.w * 0.14, sp.h * 0.16], [-sp.w * 0.14, sp.h * 0.16]], '#3c2920', {
          depth: 0.5, rim: 0, shadow: 0.4,
        });
        const tierCols = ['#1b4852', '#225960', '#2b6a6c'];
        const tiers = [
          [[-sp.w * 0.52, sp.h * 0.13], [sp.w * 0.52, sp.h * 0.13], [0, sp.h * 0.52]],
          [[-sp.w * 0.40, sp.h * 0.40], [sp.w * 0.40, sp.h * 0.40], [0, sp.h * 0.78]],
          [[-sp.w * 0.28, sp.h * 0.67], [sp.w * 0.28, sp.h * 0.67], [0, sp.h * 1.01]],
        ];
        tiers.forEach((poly, ti) => {
          P.layer(poly, tierCols[ti], {
            depth: 0.85,
            rim: 0.35,
            rimColor: '#c3d6ec',
            lip: 0.8,
            lipColor: '#deebfa',
            shadow: 0.9,
            shadowColor: 'rgba(11, 18, 42, 0.48)',
          });
        });
      },
    });
    hinges.push(hinge(mesh, {
      at: new THREE.Vector3(sp.x, -0.18, sp.z),
      yaw: (sp.seed % 5 - 2) * 0.08,
      open: 0,
      size: 0.48,
      flat: -Math.PI / 2 + 0.015,
      rest: 0,
      delay: sp.delay,
    }));
  }
  return hinges;
}

function buildMountainRangePts(w, baseH, peaks) {
  const hw = w * 0.5;
  const top = [];
  for (const [px, py] of peaks) top.push([px, py]);
  const pts = [[-hw, 0], [hw, 0], ...top.slice().reverse()];
  // Ensure strict CCW from [-hw, 0] -> [hw, 0] -> right peak ... left peak -> back to [-hw, 0]
  if (top[0][0] > -hw) pts.splice(2, 0, [hw, baseH]);
  if (top[top.length - 1][0] < hw) pts.push([-hw, baseH]);
  // Actually construct explicitly left-to-right on top, reversed back cleanly:
  const ordered = [
    [-hw, 0],
    [hw, 0],
    [hw, baseH * 0.85],
    ...peaks.slice().sort((a, b) => b[0] - a[0]),
    [-hw, baseH * 0.9],
  ];
  validateOutline(ordered);
  return ordered;
}

export function buildDistantMountains({ paper }) {
  const hinges = [];

  // Mid-far snowy alpine ridge (z = -12.0, dips cleanly low at x = 0 so main tree silhouette shines cleanly)
  const frontPeaks = [
    [-25, 4.8], [-19, 7.3], [-14.5, 5.2], [-10.5, 6.2],
    [-5.5, 3.6], [0.5, 2.7], [6.5, 3.8], [12.5, 6.6], [18.5, 4.6], [24, 5.8],
  ];
  const frontPts = buildMountainRangePts(58, 3.2, frontPeaks);
  const frontRidge = makeCard(frontPts, {
    paper,
    seed: 601,
    thickness: 0.11,
    edgeWidth: 0.08,
    edgeColor: '#bfd2ec',
    contact: { amount: 0.15, height: 0.7, color: '#141f48' },
    folds: ['bottom'],
    back: 'mirror',
    pxPerUnit: 24,
    effects: 0.8,
    paint: (P) => {
      P.gradient('#15234b', '#22386c', 0);
      // Facet shadow planes along peak ridges
      P.draw((ctx) => {
        ctx.fillStyle = 'rgba(12, 20, 48, 0.36)';
        for (const [px, py] of frontPeaks) {
          if (py < 4.5) continue;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + 3.4, 0.2);
          ctx.lineTo(px - 0.3, 0.2);
          ctx.closePath();
          ctx.fill();
        }
      });
      // Layered jagged cut-paper snow caps along mountain crests
      P.layer((lg) => {
        lg.beginPath();
        lg.moveTo(-29, 3.1);
        for (const [px, py] of frontPeaks) lg.lineTo(px, py);
        lg.lineTo(29, 3.0);
        for (let i = frontPeaks.length - 1; i >= 0; i--) {
          const [px, py] = frontPeaks[i];
          lg.lineTo(px + 1.2, Math.max(1.2, py - 1.65));
          lg.lineTo(px - 0.8, Math.max(1.0, py - 1.15));
        }
        lg.closePath();
        lg.fill();
      }, '#cedcf2', { depth: 0.7, lip: 0.85, lipColor: '#eef5ff', rim: 0.2, shadow: 0.9, shadowColor: 'rgba(13,22,52,0.45)' });
    },
  });
  hinges.push(hinge(frontRidge, {
    at: new THREE.Vector3(0, -0.25, -12.2),
    yaw: 0,
    open: 0,
    size: 0.56,
    flat: -Math.PI / 2 + 0.015,
    rest: 0,
    delay: 0.50,
  }));

  // Deep far misty mountain backdrop (z = -17.5)
  const backPeaks = [
    [-29, 6.2], [-22, 9.6], [-15, 7.0], [-9, 8.2],
    [-2, 5.2], [5, 6.4], [11.5, 9.0], [18, 7.2], [25, 8.2],
  ];
  const backPts = buildMountainRangePts(70, 4.4, backPeaks);
  const backRidge = makeCard(backPts, {
    paper,
    seed: 602,
    thickness: 0.11,
    edgeWidth: 0.06,
    edgeColor: '#8ea8d4',
    contact: { amount: 0.12, height: 0.8, color: '#10193c' },
    folds: ['bottom'],
    back: 'mirror',
    pxPerUnit: 18,
    effects: 0.45,
    paint: (P) => {
      P.gradient('#0f1a3c', '#1a2c5a', 0);
      P.layer((lg) => {
        lg.beginPath();
        lg.moveTo(-35, 4.2);
        for (const [px, py] of backPeaks) lg.lineTo(px, py);
        lg.lineTo(35, 4.0);
        for (let i = backPeaks.length - 1; i >= 0; i--) {
          const [px, py] = backPeaks[i];
          lg.lineTo(px + 1.4, Math.max(1.8, py - 1.5));
        }
        lg.closePath();
        lg.fill();
      }, '#92acd6', { depth: 0.5, lip: 0.7, shadow: 0.6 });
    },
  });
  hinges.push(hinge(backRidge, {
    at: new THREE.Vector3(0, -0.28, -17.4),
    yaw: 0,
    open: 0,
    size: 0.62,
    flat: -Math.PI / 2 + 0.015,
    rest: 0,
    delay: 0.60,
  }));

  return hinges;
}

function buildCrescentPts(r = 1.88) {
  // Exact analytic circle-circle intersection crescent so outer & inner arcs meet smoothly without self-crossing
  const cx = r * 0.52;
  const cy = r * 0.20;
  const R1 = r;
  const R2 = r * 0.84;
  const d = Math.hypot(cx, cy);
  const a = (R1 * R1 - R2 * R2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, R1 * R1 - a * a));
  const ux = cx / d;
  const uy = cy / d;
  const mx = a * ux;
  const my = a * uy;

  // Two exact intersection cusps (top and bottom)
  const pTop = [mx - h * uy, my + h * ux];
  const pBot = [mx + h * uy, my - h * ux];

  const aTop1 = Math.atan2(pTop[1], pTop[0]);
  let aBot1 = Math.atan2(pBot[1], pBot[0]);
  if (aBot1 <= aTop1) aBot1 += Math.PI * 2;

  const pts = [];
  const stepsOuter = 30;
  // Slightly trim 2% from tips so horn tips are clean cut-paper points instead of zero-area singularities
  for (let i = 1; i < stepsOuter; i++) {
    const t = i / stepsOuter;
    const ang = aTop1 + (aBot1 - aTop1) * t;
    pts.push([Math.cos(ang) * R1, Math.sin(ang) * R1]);
  }

  let bBot2 = Math.atan2(pBot[1] - cy, pBot[0] - cx);
  let bTop2 = Math.atan2(pTop[1] - cy, pTop[0] - cx);
  // Inner belly passes left (-X relative to cx, i.e., angle +/- PI): step clockwise (decreasing angle) from bBot2 to bTop2
  if (bTop2 >= bBot2) bTop2 -= Math.PI * 2;
  if (bTop2 < bBot2 - Math.PI * 2) bTop2 += Math.PI * 2;
  const midInner = (bBot2 + bTop2) * 0.5;
  if (Math.cos(midInner) > 0) {
    // Flip direction if short arc happened to go right instead of left
    const prevTop = bTop2;
    bTop2 = bBot2 + (Math.PI * 2 - (bBot2 - prevTop));
  }

  const stepsInner = 24;
  for (let i = 1; i < stepsInner; i++) {
    const t = i / stepsInner;
    const ang = bBot2 + (bTop2 - bBot2) * t;
    pts.push([cx + Math.cos(ang) * R2, cy + Math.sin(ang) * R2]);
  }

  validateOutline(pts);
  return pts;
}

export function buildPaperMoonAndStars({ paper }) {
  const moonRoot = new THREE.Group();
  const moonY = 14.75;

  // Slender midnight-navy paper tab anchored behind the back mountain range (hidden up to the crest)
  const stemGeo = new THREE.PlaneGeometry(0.055, moonY - 1.2);
  const stemMat = new THREE.MeshBasicMaterial({ color: '#09132c', side: THREE.DoubleSide });
  const stem = new THREE.Mesh(stemGeo, stemMat);
  stem.position.set(0, (moonY - 1.2) * 0.5, 0);
  moonRoot.add(stem);

  const crescentPts = buildCrescentPts(1.92);
  const crescent = makeCard(crescentPts, {
    paper,
    seed: 705,
    thickness: 0.11,
    edgeWidth: 0.08,
    edgeColor: '#fff8d4',
    contact: { amount: 0 },
    folds: [],
    back: 'mirror',
    glowColor: '#ffeb9e',
    glow: 0.95,
    pxPerUnit: 64,
    paint: (P) => {
      P.gradient('#edd274', '#fff6cc', 0.45);
      P.marks('dab', { color: '#dfc05c', alpha: 0.26, size: 0.12 });
      P.glow((gc) => {
        gc.fillStyle = '#ffffff';
        gc.beginPath();
        crescentPts.forEach(([px, py], i) => (i ? gc.lineTo(px, py) : gc.moveTo(px, py)));
        gc.closePath();
        gc.fill();
      });
    },
  });
  crescent.position.set(0, moonY, 0);
  moonRoot.add(crescent);

  const moonHinge = hinge(moonRoot, {
    at: new THREE.Vector3(-15.64, -0.28, -14.95),
    yaw: 0.22,
    open: 0,
    size: 0.58,
    flat: -Math.PI / 2 + 0.02,
    rest: 0,
    delay: 0.62,
  });

  return { moonHinge, starHinges: [] };
}

export function buildSkyTwinkleStars() {
  // Subtle crisp night-sky star points far behind the mountains (matching the quiet ASCII starry sky)
  const r = rng(811);
  const count = 72;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const palette = [
    new THREE.Color('#dbe8ff'),
    new THREE.Color('#ffe8a6'),
    new THREE.Color('#b6d2ff'),
  ];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (r() - 0.5) * 72;
    positions[i * 3 + 1] = 8.5 + r() * 19.0;
    positions[i * 3 + 2] = -24 - r() * 12;
    const c = palette[i % palette.length];
    const b = 0.55 + r() * 0.45;
    colors[i * 3] = c.r * b;
    colors[i * 3 + 1] = c.g * b;
    colors[i * 3 + 2] = c.b * b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.24,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    sizeAttenuation: true,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}
