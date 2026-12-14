// ascii-kit.js: real-time Canvas 2D ASCII renderer (adapted from viviannnl/ascii-render)
// Two-layer architecture:
//   SURFACES: 2x3 sub-cell front-layer depth buffer, pinhole fill, depth-aware smoothing, overhang bands,
//             fill density ramp inside + 6D shape-vector edge matching with directional/global contrast.
//   OVERLAYS: depth-tested put() / putPx() / top() glyphs + trail wash + pre-glyph halos + two-pass bloom glow.

(function (root) {
  const CODE = (s) => [...s].map((c) => c.charCodeAt(0));
  const STR = [];
  for (let i = 0; i < 128; i++) STR[i] = String.fromCharCode(i);
  const charOf = (code) => STR[code] || String.fromCharCode(code);

  const DEFAULTS = {
    font: '"JetBrains Mono", "Cascadia Mono", "Consolas", ui-monospace, "SF Mono", Menlo, monospace',
    weight: 700,
    fontPx: (w, h) => Math.round(Math.min(15, Math.max(9, h / 66))),
    lineHeight: 1.15,
    sub: [2, 3],
    fill: '.:-=+*',
    edge: ".,'-_~^|/\\()",
    gain: 0.55,
    fillGamma: 1.1,
    dirExp: 2.2,
    globalExp: 1.6,
    splitEdge: 0.56,
    layerTol: 0.07,
    smoothTol: 0.1,
    overhang: 0.18,
    overhangDark: [0.22, 0.5],
    edgeTint: null,
    background: '#05030b',
    trail: 0.55,
    glow: { small: [3, 1.5, 0.75], large: [9, 2, 0.8] },
    types: {},
  };

  function createAsciiCanvas(canvas, options = {}) {
    const o = {
      ...DEFAULTS,
      ...options,
      glow: options.glow === undefined ? DEFAULTS.glow : options.glow,
    };
    const [SX, SY] = o.sub;
    const SK = SX * SY;
    const QL = 8;
    const FILL = CODE(o.fill);
    const EDGE = CODE(o.edge);
    const ctx = canvas.getContext('2d');
    const trail = document.createElement('canvas');
    const tx = trail.getContext('2d');
    const g1 = document.createElement('canvas');
    const g1x = g1.getContext('2d');
    const g2 = document.createElement('canvas');
    const g2x = g2.getContext('2d');
    const hasFilter = typeof g1x.filter === 'string';

    const S = { W: 0, H: 0, dpr: 1, fs: 12, cw: 7, ch: 14, cols: 0, rows: 0, N: 0, SW: 0, SH: 0 };
    let zb, chr, cr, cg, cb, mov, cellMode, cellLum, cellType;
    let subZ, subV, subR, subG, subB, subN, subT, tmpV;
    let edgeSet = null;
    let fillSet = null;
    let bgFill = null;

    let cap = 0;
    let nq = 0;
    let qs, qz, qv, qr, qg, qb, qt;
    const vec = new Float32Array(SK);
    const dvec = new Float32Array(SK);

    function grow(n) {
      if (n <= cap) return;
      const c = Math.max(n, cap * 2, 4096);
      const keep = (A, T) => {
        const B = new T(c);
        if (A) B.set(A.subarray(0, nq));
        return B;
      };
      qs = keep(qs, Int32Array);
      qz = keep(qz, Float32Array);
      qv = keep(qv, Float32Array);
      qr = keep(qr, Float32Array);
      qg = keep(qg, Float32Array);
      qb = keep(qb, Float32Array);
      qt = keep(qt, Uint8Array);
      cap = c;
    }

    function resize(w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight) {
      S.dpr = Math.min(2, devicePixelRatio || 1);
      S.W = Math.max(1, w);
      S.H = Math.max(1, h);
      canvas.width = trail.width = Math.round(S.W * S.dpr);
      canvas.height = trail.height = Math.round(S.H * S.dpr);
      if (o.glow) {
        g1.width = Math.max(1, (S.W / o.glow.small[0]) | 0);
        g1.height = Math.max(1, (S.H / o.glow.small[0]) | 0);
        g2.width = Math.max(1, (S.W / o.glow.large[0]) | 0);
        g2.height = Math.max(1, (S.H / o.glow.large[0]) | 0);
      }
      S.fs = typeof o.fontPx === 'function' ? o.fontPx(S.W, S.H) : o.fontPx;
      ctx.font = `${o.weight} ${S.fs}px ${o.font}`;
      S.cw = ctx.measureText('M').width || S.fs * 0.6;
      S.ch = Math.round(S.fs * o.lineHeight);
      S.cols = Math.ceil(S.W / S.cw);
      S.rows = Math.ceil(S.H / S.ch);
      S.N = S.cols * S.rows;
      S.SW = S.cols * SX;
      S.SH = S.rows * SY;
      const N = S.N;
      const NS = S.SW * S.SH;
      zb = new Float32Array(N);
      chr = new Uint16Array(N);
      cr = new Float32Array(N);
      cg = new Float32Array(N);
      cb = new Float32Array(N);
      mov = new Uint8Array(N);
      cellMode = new Uint8Array(N);
      cellLum = new Float32Array(N);
      cellType = new Uint8Array(N);
      subZ = new Float32Array(NS);
      subV = new Float32Array(NS);
      subR = new Float32Array(NS);
      subG = new Float32Array(NS);
      subB = new Float32Array(NS);
      subN = new Uint8Array(NS);
      subT = new Uint8Array(NS);
      tmpV = new Float32Array(NS);
      bgFill = typeof o.background === 'function' ? o.background(ctx, S.W, S.H) : o.background;
      tx.setTransform(1, 0, 0, 1, 0, 0);
      tx.fillStyle = '#000';
      tx.fillRect(0, 0, trail.width, trail.height);
      buildGlyphs();
    }

    function buildGlyphs() {
      const w = Math.max(1, Math.ceil(S.cw));
      const h = Math.max(1, S.ch);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.font = `${o.weight} ${S.fs}px ${o.font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      const area = new Float32Array(SK);
      const reg = (x, y) => Math.min(SY - 1, (y * SY / h) | 0) * SX + Math.min(SX - 1, (x * SX / w) | 0);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) area[reg(x, y)]++;
      }
      const shapeOf = (code) => {
        const v = new Float32Array(SK);
        if (code === 32) return v;
        g.clearRect(0, 0, w, h);
        g.fillText(charOf(code), w / 2, h / 2);
        const d = g.getImageData(0, 0, w, h).data;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const a = d[(y * w + x) * 4 + 3];
            if (a) v[reg(x, y)] += a / 255;
          }
        }
        for (let k = 0; k < SK; k++) v[k] /= area[k] || 1;
        return v;
      };
      let mx = 0;
      for (let k = 33; k < 127; k++) {
        for (const x of shapeOf(k)) mx = Math.max(mx, x);
      }
      mx = mx || 1;
      const makeSet = (list) => {
        const codes = [32, ...list];
        const V = new Float32Array(codes.length * SK);
        codes.forEach((code, n) => {
          const v = shapeOf(code);
          for (let k = 0; k < SK; k++) V[n * SK + k] = v[k] / mx;
        });
        return { codes, V, LUT: new Uint8Array(QL ** SK) };
      };
      edgeSet = makeSet(EDGE);
      fillSet = makeSet(FILL);
    }

    function pickShape(set, v) {
      let key = 0;
      for (let k = SK - 1; k >= 0; k--) {
        key = key * QL + Math.min(QL - 1, Math.max(0, (v[k] * QL) | 0));
      }
      let hit = set.LUT[key];
      if (!hit) {
        let best = 0;
        let bd = 1e9;
        let kk = key;
        const q = [];
        for (let k = 0; k < SK; k++) {
          q.push(((kk % QL) + 0.5) / QL);
          kk = (kk / QL) | 0;
        }
        for (let n = 0; n < set.codes.length; n++) {
          let d = 0;
          for (let k = 0; k < SK; k++) {
            const e = q[k] - set.V[n * SK + k];
            d += e * e;
          }
          if (d < bd) {
            bd = d;
            best = n;
          }
        }
        hit = set.LUT[key] = best + 1;
      }
      return set.codes[hit - 1];
    }

    const pickFill = (lum) =>
      fillSet.codes[
        Math.max(
          0,
          Math.min(
            fillSet.codes.length - 1,
            Math.round(Math.pow(Math.max(0, lum), o.fillGamma) * (fillSet.codes.length - 1))
          )
        )
      ];

    function begin() {
      zb.fill(-1e30);
      chr.fill(0);
      mov.fill(0);
      cellMode.fill(0);
      cellLum.fill(0);
      cellType.fill(0);
      nq = 0;
      subZ.fill(-1e30);
      subV.fill(0);
      subR.fill(0);
      subG.fill(0);
      subB.fill(0);
      subN.fill(0);
      subT.fill(0);
    }

    function surface(px, py, z, value, r, g, b, type = 0) {
      const x = Math.floor((px / S.cw) * SX);
      const y = Math.floor((py / S.ch) * SY);
      if (x < 0 || y < 0 || x >= S.SW || y >= S.SH) return;
      if (nq >= cap) grow(nq + 1);
      const j = y * S.SW + x;
      qs[nq] = j;
      qz[nq] = z;
      qv[nq] = value;
      qr[nq] = r;
      qg[nq] = g;
      qb[nq] = b;
      qt[nq] = type;
      nq++;
      if (z > subZ[j]) subZ[j] = z;
    }

    function resolve() {
      const { SW, SH, cols, rows } = S;
      for (let n = 0; n < nq; n++) {
        const j = qs[n];
        if (qz[n] < subZ[j] - o.layerTol) continue;
        subV[j] += qv[n];
        subR[j] += qr[n];
        subG[j] += qg[n];
        subB[j] += qb[n];
        subN[j]++;
        if (qt[n]) subT[j] = qt[n];
      }
      for (let j = 0; j < SW * SH; j++) {
        if (subN[j]) {
          const k = 1 / subN[j];
          subV[j] *= k;
          subR[j] *= k;
          subG[j] *= k;
          subB[j] *= k;
          subN[j] = 1;
        }
      }
      for (let y = 1; y < SH - 1; y++) {
        for (let x = 1; x < SW - 1; x++) {
          const j = y * SW + x;
          if (subN[j]) continue;
          let m = 0;
          let v = 0;
          let r = 0;
          let g = 0;
          let b = 0;
          let z = -1e30;
          let t = 0;
          for (const q of [j - 1, j + 1, j - SW, j + SW]) {
            if (subN[q] === 1) {
              m++;
              v += subV[q];
              r += subR[q];
              g += subG[q];
              b += subB[q];
              z = Math.max(z, subZ[q]);
              t = subT[q] || t;
            }
          }
          if (m >= 3) {
            subV[j] = v / m;
            subR[j] = r / m;
            subG[j] = g / m;
            subB[j] = b / m;
            subZ[j] = z;
            subN[j] = 2;
            subT[j] = t;
          }
        }
      }
      tmpV.set(subV);
      for (let y = 1; y < SH - 1; y++) {
        for (let x = 1; x < SW - 1; x++) {
          const j = y * SW + x;
          if (!subN[j]) continue;
          let a = subV[j] * 2;
          let w = 2;
          for (const q of [j - 1, j + 1, j - SW, j + SW, j - SW - 1, j - SW + 1, j + SW - 1, j + SW + 1]) {
            if (subN[q] && Math.abs(subZ[q] - subZ[j]) < o.smoothTol) {
              a += subV[q];
              w++;
            }
          }
          tmpV[j] = a / w;
        }
      }
      subV.set(tmpV);
      if (o.overhang > 0) {
        for (let y = SH - 1; y >= 1; y--) {
          for (let x = 0; x < SW; x++) {
            const j = y * SW + x;
            const up = j - SW;
            if (subN[j] && subN[up] && subZ[up] > subZ[j] + o.overhang) {
              subV[j] *= o.overhangDark[0];
              if (y + 1 < SH && subN[j + SW]) subV[j + SW] *= o.overhangDark[1];
            }
          }
        }
      }

      const gain = o.gain;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const x0 = c * SX;
          const y0 = r * SY;
          let cov = 0;
          let front = -1e30;
          let R = 0;
          let G = 0;
          let B = 0;
          let lo = 9;
          let hi = 0;
          let mean = 0;
          const tc = new Map();
          for (let ky = 0; ky < SY; ky++) {
            for (let kx = 0; kx < SX; kx++) {
              const j = (y0 + ky) * SW + x0 + kx;
              const k = ky * SX + kx;
              if (subN[j]) {
                cov++;
                vec[k] = Math.min(1, subV[j] * gain);
                front = Math.max(front, subZ[j]);
                if (subT[j]) tc.set(subT[j], (tc.get(subT[j]) || 0) + 1);
              } else {
                vec[k] = 0;
              }
            }
          }
          if (!cov || front <= zb[i]) continue;
          let own = 0;
          let ownN = 0;
          for (const [t, count] of tc) {
            if (count > ownN) {
              own = t;
              ownN = count;
            }
          }
          const tp = o.types[own] || {};
          if (!(own && ownN >= cov * (tp.share ?? 0.5))) own = 0;
          let n = 0;
          for (let ky = 0; ky < SY; ky++) {
            for (let kx = 0; kx < SX; kx++) {
              const j = (y0 + ky) * SW + x0 + kx;
              if (!subN[j] || (own && subT[j] !== own)) continue;
              R += subR[j];
              G += subG[j];
              B += subB[j];
              n++;
            }
          }
          if (!n) continue;
          R /= n;
          G /= n;
          B /= n;
          for (let k = 0; k < SK; k++) {
            lo = Math.min(lo, vec[k]);
            hi = Math.max(hi, vec[k]);
            mean += vec[k] / SK;
          }
          const silhouette = cov < SK;
          const edge = silhouette || hi - lo > o.splitEdge;
          let code;
          if (tp.glyph && own) {
            code = tp.glyph.charCodeAt(0);
            cellMode[i] = 1;
          } else if (!edge || (own && tp.floor != null && !silhouette)) {
            code = pickFill(Math.max(own ? tp.floor ?? 0 : 0, mean / gain));
            cellMode[i] = 1;
          } else {
            for (let ky = 0; ky < SY; ky++) {
              for (let kx = 0; kx < SX; kx++) {
                const k = ky * SX + kx;
                const X = x0 + kx;
                const Y = y0 + ky;
                let M = vec[k];
                const look = (xx, yy) => {
                  if (xx >= 0 && yy >= 0 && xx < SW && yy < SH) {
                    const j = yy * SW + xx;
                    if (subN[j]) M = Math.max(M, Math.min(1, subV[j] * gain));
                  }
                };
                if (kx === 0) look(X - 1, Y);
                if (kx === SX - 1) look(X + 1, Y);
                if (ky === 0) look(X, Y - 1);
                if (ky === SY - 1) look(X, Y + 1);
                dvec[k] = M > 0 ? Math.pow(vec[k] / M, o.dirExp) * M : 0;
              }
            }
            let m = 0;
            for (let k = 0; k < SK; k++) m = Math.max(m, dvec[k]);
            for (let k = 0; k < SK; k++) vec[k] = m > 0 ? Math.pow(dvec[k] / m, o.globalExp) * m : 0;
            code = pickShape(edgeSet, vec);
            cellMode[i] = silhouette ? 2 : 3;
            if (silhouette && o.edgeTint) {
              const [er, eg, eb, f] = o.edgeTint;
              R += (er - R) * f;
              G += (eg - G) * f;
              B += (eb - B) * f;
            }
          }
          if (code === 32 && own) code = FILL[0];
          zb[i] = front;
          chr[i] = code;
          cr[i] = R;
          cg[i] = G;
          cb[i] = B;
          mov[i] = 0;
          cellLum[i] = mean / gain;
          cellType[i] = own;
        }
      }
    }

    function put(c, r, ch, R, G, B, z = 1e30, moving = false) {
      if (c < 0 || r < 0 || c >= S.cols || r >= S.rows) return false;
      const i = r * S.cols + c;
      if (z <= zb[i]) return false;
      zb[i] = z;
      chr[i] = typeof ch === 'number' ? ch : ch.charCodeAt(0);
      cr[i] = R;
      cg[i] = G;
      cb[i] = B;
      mov[i] = moving ? 1 : 0;
      return true;
    }

    const putPx = (px, py, ch, R, G, B, z, moving) =>
      put(Math.floor(px / S.cw), Math.floor(py / S.ch), ch, R, G, B, z, moving);

    function top(c, r, ch, R, G, B, moving = false) {
      if (c < 0 || r < 0 || c >= S.cols || r >= S.rows) return;
      const i = r * S.cols + c;
      if (chr[i] && Math.max(cr[i], cg[i], cb[i]) >= Math.max(R, G, B)) return;
      put(c, r, ch, R, G, B, 1e30, moving);
    }

    function render(hooks = {}) {
      const { beforeDrawGrid, beforeGlyphs, afterGlow } = hooks;
      const { W, H, dpr, cw, ch, cols, rows } = S;
      if (beforeDrawGrid) {
        beforeDrawGrid({ cols, rows, cw, ch, W, H, chr, cr, cg, cb, zb, mov, cellMode, cellLum, cellType });
      }
      const font = `${o.weight} ${S.fs}px ${o.font}`;
      tx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      tx.globalCompositeOperation = 'source-over';
      tx.fillStyle = `rgba(0,0,0,${o.trail})`;
      tx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      if (bgFill) {
        ctx.fillStyle = bgFill;
        ctx.fillRect(0, 0, W, H);
      } else {
        ctx.clearRect(0, 0, W, H);
      }
      for (const g of [ctx, tx]) {
        g.font = font;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
      }
      const col = (i) =>
        `rgb(${Math.max(0, Math.min(255, cr[i])) | 0},${Math.max(0, Math.min(255, cg[i])) | 0},${Math.max(0, Math.min(255, cb[i])) | 0})`;
      if (o.trail < 1) {
        for (let r = 0, i = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++, i++) {
            if (chr[i] && chr[i] !== 32 && mov[i]) {
              tx.fillStyle = col(i);
              tx.fillText(charOf(chr[i]), (c + 0.5) * cw, (r + 0.5) * ch);
            }
          }
        }
        ctx.drawImage(trail, 0, 0, W, H);
      }
      if (beforeGlyphs) beforeGlyphs(ctx, S);
      for (let r = 0, i = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++, i++) {
          if (chr[i] && chr[i] !== 32 && (!mov[i] || o.trail >= 1)) {
            ctx.fillStyle = col(i);
            ctx.fillText(charOf(chr[i]), (c + 0.5) * cw, (r + 0.5) * ch);
          }
        }
      }
      if (o.glow) {
        g1x.filter = hasFilter ? `blur(${o.glow.small[1]}px)` : 'none';
        g1x.clearRect(0, 0, g1.width, g1.height);
        g1x.drawImage(canvas, 0, 0, g1.width, g1.height);
        g2x.filter = hasFilter ? `blur(${o.glow.large[1]}px)` : 'none';
        g2x.clearRect(0, 0, g2.width, g2.height);
        g2x.drawImage(g1, 0, 0, g2.width, g2.height);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = o.glow.small[2];
        ctx.drawImage(g1, 0, 0, W, H);
        ctx.globalAlpha = o.glow.large[2];
        ctx.drawImage(g2, 0, 0, W, H);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      if (afterGlow) afterGlow(ctx, S);
    }

    function clearTrails() {
      tx.setTransform(1, 0, 0, 1, 0, 0);
      tx.fillStyle = '#000';
      tx.fillRect(0, 0, trail.width, trail.height);
    }

    function setBackground(bg) {
      o.background = bg;
      bgFill = typeof bg === 'function' ? bg(ctx, S.W, S.H) : bg;
    }

    resize();
    document.fonts?.load?.(`${o.weight} 14px ${o.font.split(',')[0]}`).then(() => resize(S.W, S.H), () => {});

    return {
      get cols() { return S.cols; },
      get rows() { return S.rows; },
      get cellW() { return S.cw; },
      get cellH() { return S.ch; },
      get width() { return S.W; },
      get height() { return S.H; },
      options: o,
      resize,
      begin,
      surface,
      resolve,
      put,
      putPx,
      top,
      render,
      clearTrails,
      setBackground,
      depthAt: (c, r) => (c < 0 || r < 0 || c >= S.cols || r >= S.rows ? -1e30 : zb[r * S.cols + c]),
      pickFill,
      pickEdge: (v) => pickShape(edgeSet, v),
    };
  }

  root.createAsciiCanvas = createAsciiCanvas;
  root.ASCII_KIT_DEFAULTS = DEFAULTS;
})(typeof window !== 'undefined' ? window : globalThis);
