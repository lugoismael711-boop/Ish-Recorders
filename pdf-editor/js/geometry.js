/* Geometry, measurement and shape generation shared by the on-screen
 * renderer (SVG) and the PDF exporter (pdf-lib). Every markup is turned
 * into a list of path/text "ops" in page space (PDF points at 100% zoom,
 * origin top-left), so what you see is exactly what gets flattened. */
(function () {
  'use strict';
  const PE = (window.PE = window.PE || {});
  const KAPPA = 0.5522847498;

  /* ---------- basic helpers ---------- */
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

  function bbox(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) {
      if (p[0] < x0) x0 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0];
      if (p[1] > y1) y1 = p[1];
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function rectFrom(p, q) {
    return {
      x: Math.min(p[0], q[0]),
      y: Math.min(p[1], q[1]),
      w: Math.abs(q[0] - p[0]),
      h: Math.abs(q[1] - p[1]),
    };
  }

  function polyLength(pts, closed) {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
    if (closed && pts.length > 2) L += dist(pts[pts.length - 1], pts[0]);
    return L;
  }

  function polyArea(pts) {
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return s / 2; // signed, positive = clockwise on screen (y down)
  }

  function centroid(pts) {
    const A = polyArea(pts);
    if (Math.abs(A) < 1e-6) {
      const b = bbox(pts);
      return [b.x + b.w / 2, b.y + b.h / 2];
    }
    let cx = 0, cy = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const f = a[0] * b[1] - b[0] * a[1];
      cx += (a[0] + b[0]) * f;
      cy += (a[1] + b[1]) * f;
    }
    return [cx / (6 * A), cy / (6 * A)];
  }

  function distToSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  }

  function pointInPoly(p, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  /* ---------- text metrics ---------- */
  let mctx = null;
  function textWidth(str, size, bold) {
    if (!mctx) mctx = document.createElement('canvas').getContext('2d');
    mctx.font = `${bold ? 'bold ' : ''}${size}px Helvetica, Arial, sans-serif`;
    return mctx.measureText(str).width;
  }

  function wrapText(text, size, maxW, bold) {
    const out = [];
    for (const para of String(text || '').split('\n')) {
      const words = para.split(' ');
      let line = '';
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (!line || textWidth(test, size, bold) <= maxW) line = test;
        else {
          out.push(line);
          line = w;
        }
      }
      out.push(line);
    }
    return out;
  }

  /* ---------- path builders (commands: M L C Z) ---------- */
  function polyCmds(pts, closed) {
    const c = pts.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]);
    if (closed) c.push(['Z']);
    return c;
  }
  const rectPts = (r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  const rectCmds = (r) => polyCmds(rectPts(r), true);

  function ellipseCmds(r) {
    const rx = r.w / 2, ry = r.h / 2, cx = r.x + rx, cy = r.y + ry, ox = rx * KAPPA, oy = ry * KAPPA;
    return [
      ['M', cx - rx, cy],
      ['C', cx - rx, cy - oy, cx - ox, cy - ry, cx, cy - ry],
      ['C', cx + ox, cy - ry, cx + rx, cy - oy, cx + rx, cy],
      ['C', cx + rx, cy + oy, cx + ox, cy + ry, cx, cy + ry],
      ['C', cx - ox, cy + ry, cx - rx, cy + oy, cx - rx, cy],
      ['Z'],
    ];
  }

  function circleCmds(c, rad) {
    return ellipseCmds({ x: c[0] - rad, y: c[1] - rad, w: rad * 2, h: rad * 2 });
  }

  /** Revision cloud: scalloped arcs bulging outward along a polygon. */
  function cloudCmds(pts, arc) {
    const n = pts.length;
    const cw = polyArea(pts) >= 0;
    const c = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const len = dist(a, b);
      if (len < 1e-6) continue;
      const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      const nx = cw ? uy : -uy, ny = cw ? -ux : ux;
      const segs = Math.max(1, Math.round(len / arc));
      const L = len / segs, k = L * 0.62;
      for (let j = 0; j < segs; j++) {
        const s = [a[0] + ux * L * j, a[1] + uy * L * j];
        const e = [a[0] + ux * L * (j + 1), a[1] + uy * L * (j + 1)];
        if (!c.length) c.push(['M', s[0], s[1]]);
        c.push(['C', s[0] + nx * k, s[1] + ny * k, e[0] + nx * k, e[1] + ny * k, e[0], e[1]]);
      }
    }
    if (c.length) c.push(['Z']);
    return c;
  }

  function arrowCmds(tip, from, size) {
    const ang = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
    const s = 0.42;
    const p1 = [tip[0] - size * Math.cos(ang - s), tip[1] - size * Math.sin(ang - s)];
    const p2 = [tip[0] - size * Math.cos(ang + s), tip[1] - size * Math.sin(ang + s)];
    return polyCmds([p1, tip, p2], true);
  }

  /** Flatten commands into polylines (for hit testing). */
  function flatten(cmds) {
    const lines = [];
    let cur = null, last = null, start = null;
    for (const c of cmds) {
      if (c[0] === 'M') {
        cur = [[c[1], c[2]]];
        lines.push(cur);
        last = start = [c[1], c[2]];
      } else if (c[0] === 'L') {
        last = [c[1], c[2]];
        cur.push(last);
      } else if (c[0] === 'C') {
        const p0 = last;
        for (let t = 0.125; t <= 1.0001; t += 0.125) {
          const u = 1 - t;
          cur.push([
            u * u * u * p0[0] + 3 * u * u * t * c[1] + 3 * u * t * t * c[3] + t * t * t * c[5],
            u * u * u * p0[1] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6],
          ]);
        }
        last = [c[5], c[6]];
      } else if (c[0] === 'Z' && cur && start) {
        cur.push(start);
        cur.closed = true;
      }
    }
    return lines;
  }

  /* ---------- scales & measurement formatting ---------- */
  // vol/volK: volume label and factor from cubic base units (ft³ → yd³ for imperial takeoffs)
  const UNITS = {
    ft: { label: 'ft', area: 'sf', vol: 'cy', volK: 1 / 27 },
    in: { label: 'in', area: 'sq in', vol: 'cu in', volK: 1 },
    m: { label: 'm', area: 'm²', vol: 'm³', volK: 1 },
    cm: { label: 'cm', area: 'cm²', vol: 'cm³', volK: 1 },
    mm: { label: 'mm', area: 'mm²', vol: 'mm³', volK: 1 },
  };

  // unitsPerPt: real-world units represented by one PDF point (1/72 in) of paper.
  const SCALE_PRESETS = [
    { name: '1:1 (actual size, in)', unitsPerPt: 1 / 72, unit: 'in' },
    ...[
      ['1/16" = 1\'-0"', 1 / 16], ['3/32" = 1\'-0"', 3 / 32], ['1/8" = 1\'-0"', 1 / 8],
      ['3/16" = 1\'-0"', 3 / 16], ['1/4" = 1\'-0"', 1 / 4], ['3/8" = 1\'-0"', 3 / 8],
      ['1/2" = 1\'-0"', 1 / 2], ['3/4" = 1\'-0"', 3 / 4], ['1" = 1\'-0"', 1],
      ['1 1/2" = 1\'-0"', 1.5], ['3" = 1\'-0"', 3],
    ].map(([name, inPerFt]) => ({ name, unitsPerPt: 1 / (72 * inPerFt), unit: 'ft' })),
    ...[10, 20, 30, 40, 50, 60, 100].map((ft) => ({ name: `1" = ${ft}'`, unitsPerPt: ft / 72, unit: 'ft' })),
    ...[10, 20, 50, 100, 200, 500].map((r) => ({ name: `1:${r} (m)`, unitsPerPt: (25.4 / 72) * r / 1000, unit: 'm' })),
  ];
  const DEFAULT_SCALE = SCALE_PRESETS[0];

  function fmtFtIn(ft, denom) {
    denom = denom || 16;
    let totalIn = Math.round(Math.abs(ft) * 12 * denom) / denom;
    let feet = Math.floor(totalIn / 12);
    let inch = totalIn - feet * 12;
    let whole = Math.floor(inch + 1e-9);
    let frac = Math.round((inch - whole) * denom);
    if (frac === denom) { whole += 1; frac = 0; }
    if (whole === 12) { feet += 1; whole = 0; }
    let fs = '';
    if (frac) {
      let n = frac, d = denom;
      while (n % 2 === 0 && d % 2 === 0) { n /= 2; d /= 2; }
      fs = ` ${n}/${d}`;
    }
    return `${feet}'-${whole}${fs}"`;
  }

  function fmtLength(v, scale) {
    if (scale.unit === 'ft') return fmtFtIn(v);
    const dp = scale.unit === 'mm' ? 0 : 2;
    return `${v.toFixed(dp)} ${UNITS[scale.unit].label}`;
  }
  function fmtVolume(v, scale) {
    return `${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${UNITS[scale.unit].vol}`;
  }

  /** Parse a typed length such as 6", 0'-6 1/2", 4', 1.5 into the given unit. */
  function parseLength(str, unit) {
    const s = String(str == null ? '' : str).trim().replace(/[\u2032\u2019]/g, "'").replace(/[\u2033\u201d]/g, '"');
    if (!s) return NaN;
    if (!/['"]/.test(s)) {
      const v = parseFloat(s);
      return isFinite(v) ? v : NaN;
    }
    let ft = 0, inch = 0;
    const fm = /(-?\d+(?:\.\d+)?)\s*'/.exec(s);
    if (fm) ft = +fm[1];
    const rest = (fm ? s.slice(fm.index + fm[0].length) : s).replace(/^[\s-]+/, '');
    const im = /^(\d+(?:\.\d+)?)?(?:[\s-]*(\d+)\/(\d+))?\s*"/.exec(rest);
    if (im) inch = (im[1] ? +im[1] : 0) + (im[2] ? im[2] / im[3] : 0);
    const totalFt = ft + inch / 12;
    return { ft: totalFt, in: totalFt * 12, m: totalFt * 0.3048, cm: totalFt * 30.48, mm: totalFt * 304.8 }[unit || 'ft'];
  }

  function angleAt(p0, v, p2) {
    const a1 = Math.atan2(p0[1] - v[1], p0[0] - v[0]), a2 = Math.atan2(p2[1] - v[1], p2[0] - v[0]);
    let d = Math.abs(a1 - a2) * 180 / Math.PI;
    if (d > 180) d = 360 - d;
    return d;
  }

  /** Net plan area of a polygon with cutouts (page units²). */
  function netArea(a) {
    let A = Math.abs(polyArea(a.points));
    for (const h of a.holes || []) if (h.length > 2) A -= Math.abs(polyArea(h));
    return Math.max(0, A);
  }

  function fmtArea(v, scale) {
    const dp = scale.unit === 'mm' ? 0 : 2;
    return `${v.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp })} ${UNITS[scale.unit].area}`;
  }

  const MEASURE_TYPES = new Set(['length', 'polylength', 'area', 'count', 'perimeter', 'volume', 'diameter', 'angle']);

  /** Returns {value, text, raw:{length, area, count}} or null. */
  function measure(a, scale) {
    scale = scale || DEFAULT_SCALE;
    const k = scale.unitsPerPt;
    const p = a.points;
    switch (a.type) {
      case 'length':
      case 'polylength': {
        const L = polyLength(p) * k;
        return { text: fmtLength(L, scale), raw: { length: L }, unit: scale.unit };
      }
      case 'perimeter': {
        const L = polyLength(p, true) * k;
        return { text: fmtLength(L, scale), raw: { length: L }, unit: scale.unit };
      }
      case 'area': {
        const A = netArea(a) * k * k;
        const P = polyLength(p, true) * k;
        return { text: fmtArea(A, scale), raw: { area: A, length: P }, unit: scale.unit, perimeter: fmtLength(P, scale) };
      }
      case 'volume': {
        const A = netArea(a) * k * k;
        const P = polyLength(p, true) * k;
        const depth = +((a.style && a.style.depth) || 0);
        const V = A * depth * UNITS[scale.unit].volK;
        return {
          text: fmtVolume(V, scale), raw: { volume: V, area: A, length: P, depth }, unit: scale.unit,
          perimeter: fmtLength(P, scale), areaText: fmtArea(A, scale), depthText: fmtLength(depth, scale),
        };
      }
      case 'diameter': {
        const D = (p.length > 1 ? dist(p[0], p[1]) : 0) * k;
        const A = Math.PI * (D / 2) * (D / 2);
        return { text: `Ø ${fmtLength(D, scale)}`, raw: { length: D, area: A }, unit: scale.unit, areaText: fmtArea(A, scale) };
      }
      case 'angle': {
        const deg = p.length > 2 ? angleAt(p[0], p[1], p[2]) : 0;
        return { text: `${deg.toFixed(1)}°`, raw: { angle: deg }, unit: '°' };
      }
      case 'count':
        return { text: `${p.length}`, raw: { count: p.length }, unit: 'ea' };
      default:
        return null;
    }
  }

  /* ---------- shape ops ---------- */
  function label(texts, paths, cx, cy, str, size, color) {
    const w = textWidth(str, size) + 8, h = size + 5;
    paths.push({ cmds: rectCmds({ x: cx - w / 2, y: cy - h / 2, w, h }), fill: '#ffffff', fillOpacity: 0.9, stroke: color, width: 0.6, opacity: 1 });
    texts.push({ x: cx, y: cy + size * 0.35, text: str, size, color, align: 'center' });
  }

  /** Build drawing ops for a markup. ctx: {scale, preview, author} */
  function shapeOps(a, ctx) {
    ctx = ctx || {};
    const s = a.style || {};
    const stroke = s.stroke || '#e53935';
    const width = s.width == null ? 2 : +s.width;
    const opacity = s.opacity == null ? 1 : +s.opacity;
    const fill = s.fill || null;
    const fillOpacity = s.fillOpacity == null ? 1 : +s.fillOpacity;
    const dash = s.dash ? [width * 4 + 2, width * 3 + 2] : null;
    const fs = +s.fontSize || 12;
    const base = { stroke: width > 0 ? stroke : null, width, opacity, fill, fillOpacity, dash, cap: 'round' };
    const paths = [], texts = [];
    const p = a.points;
    if (!p || !p.length) return { paths, texts };

    switch (a.type) {
      case 'pen':
      case 'highlight':
        if (p.length === 1) paths.push({ ...base, fill: null, cmds: [['M', p[0][0], p[0][1]], ['L', p[0][0] + 0.01, p[0][1]]] });
        else paths.push({ ...base, fill: null, cmds: polyCmds(p, false), blend: a.type === 'highlight' ? 'multiply' : null });
        break;
      case 'line':
        paths.push({ ...base, fill: null, cmds: polyCmds(p.slice(0, 2), false) });
        break;
      case 'arrow': {
        const size = Math.max(8, width * 4);
        paths.push({ ...base, fill: null, cmds: polyCmds(p.slice(0, 2), false) });
        if (p.length > 1 && dist(p[0], p[1]) > 1) paths.push({ ...base, dash: null, fill: stroke, fillOpacity: opacity, cmds: arrowCmds(p[1], p[0], size) });
        break;
      }
      case 'rect':
        paths.push({ ...base, cap: 'butt', cmds: rectCmds(rectFrom(p[0], p[1] || p[0])) });
        break;
      case 'ellipse':
        paths.push({ ...base, cmds: ellipseCmds(rectFrom(p[0], p[1] || p[0])) });
        break;
      case 'cloud': {
        const r = rectFrom(p[0], p[1] || p[0]);
        const arc = s.arc || Math.max(10, 9 + width * 2.5);
        if (r.w > 1 && r.h > 1) paths.push({ ...base, cmds: cloudCmds(rectPts(r), arc) });
        break;
      }
      case 'polycloud': {
        const arc = s.arc || Math.max(10, 9 + width * 2.5);
        if (p.length > 2 && !ctx.preview) paths.push({ ...base, cmds: cloudCmds(p, arc) });
        else paths.push({ ...base, fill: null, cmds: polyCmds(p, false) });
        break;
      }
      case 'polyline':
        paths.push({ ...base, fill: null, cmds: polyCmds(p, false) });
        break;
      case 'polygon':
        paths.push({ ...base, cmds: polyCmds(p, !ctx.preview) });
        break;
      case 'text': {
        const r = rectFrom(p[0], p[1] || p[0]);
        if (fill || width > 0) paths.push({ ...base, cap: 'butt', cmds: rectCmds(r) });
        const lines = wrapText(a.text, fs, Math.max(10, r.w - 8));
        lines.forEach((ln, i) => texts.push({ x: r.x + 4, y: r.y + 4 + fs * 0.9 + i * fs * 1.2, text: ln, size: fs, color: s.textColor || stroke, opacity }));
        break;
      }
      case 'callout': {
        const tip = p[0], r = rectFrom(p[1], p[2] || p[1]);
        const anchors = [[r.x, r.y + r.h / 2], [r.x + r.w, r.y + r.h / 2], [r.x + r.w / 2, r.y], [r.x + r.w / 2, r.y + r.h]];
        let best = anchors[0];
        for (const an of anchors) if (dist(an, tip) < dist(best, tip)) best = an;
        const lw = Math.max(width, 0.75);
        paths.push({ ...base, width: lw, stroke, fill: null, cmds: polyCmds([best, tip], false) });
        paths.push({ ...base, width: lw, stroke, dash: null, fill: stroke, fillOpacity: opacity, cmds: arrowCmds(tip, best, Math.max(7, lw * 4)) });
        paths.push({ ...base, width: lw, stroke, fill: fill || '#ffffff', cap: 'butt', cmds: rectCmds(r) });
        const lines = wrapText(a.text, fs, Math.max(10, r.w - 8));
        lines.forEach((ln, i) => texts.push({ x: r.x + 4, y: r.y + 4 + fs * 0.9 + i * fs * 1.2, text: ln, size: fs, color: s.textColor || stroke, opacity }));
        break;
      }
      case 'stamp': {
        const r = rectFrom(p[0], p[1] || p[0]);
        paths.push({ ...base, dash: null, cap: 'butt', fill: fill, cmds: rectCmds(r) });
        const ins = Math.max(2, width * 1.5);
        paths.push({ ...base, dash: null, cap: 'butt', fill: null, width: Math.max(0.5, width / 2), cmds: rectCmds({ x: r.x + ins, y: r.y + ins, w: r.w - ins * 2, h: r.h - ins * 2 }) });
        const sub = a.subtext;
        const main = String(a.text || 'STAMP').toUpperCase();
        const mainY = sub ? r.y + r.h * 0.55 : r.y + r.h / 2 + fs * 0.35;
        texts.push({ x: r.x + r.w / 2, y: mainY, text: main, size: fs, color: stroke, bold: true, align: 'center', opacity });
        if (sub) texts.push({ x: r.x + r.w / 2, y: r.y + r.h * 0.55 + fs * 0.6, text: sub, size: Math.max(6, fs * 0.42), color: stroke, align: 'center', opacity });
        break;
      }
      case 'length': {
        const a0 = p[0], a1 = p[1] || p[0];
        paths.push({ ...base, fill: null, cmds: polyCmds([a0, a1], false) });
        const L = dist(a0, a1);
        if (L > 0.5) {
          const ux = (a1[0] - a0[0]) / L, uy = (a1[1] - a0[1]) / L, t = Math.max(5, width * 3);
          for (const q of [a0, a1]) paths.push({ ...base, dash: null, fill: null, cmds: polyCmds([[q[0] - uy * t, q[1] + ux * t], [q[0] + uy * t, q[1] - ux * t]], false) });
          const m = measure(a, ctx.scale);
          label(texts, paths, (a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2, m.text, fs, stroke);
        }
        break;
      }
      case 'polylength': {
        paths.push({ ...base, fill: null, cmds: polyCmds(p, false) });
        for (const q of p) paths.push({ ...base, dash: null, fill: stroke, fillOpacity: 1, cmds: circleCmds(q, Math.max(1.5, width)) });
        if (p.length > 1) {
          const m = measure(a, ctx.scale);
          const q = p[p.length - 1];
          label(texts, paths, q[0], q[1] - fs * 1.4, m.text, fs, stroke);
        }
        break;
      }
      case 'perimeter':
      case 'volume':
      case 'area': {
        const closed = !ctx.preview;
        const cmds = polyCmds(p, closed);
        if (closed && a.type !== 'perimeter') {
          // cutouts: wind opposite to the outline so non-zero fill leaves holes
          const outer = Math.sign(polyArea(p));
          for (const h of a.holes || []) {
            if (h.length < 3) continue;
            cmds.push(...polyCmds(Math.sign(polyArea(h)) === outer ? h.slice().reverse() : h, true));
          }
        }
        paths.push({ ...base, fill: a.type === 'perimeter' ? null : fill, cmds });
        if (p.length > 2) {
          const m = measure(a, ctx.scale);
          const c = centroid(p);
          label(texts, paths, c[0], c[1], m.text, fs, stroke);
        }
        break;
      }
      case 'diameter': {
        const a0 = p[0], a1 = p[1] || p[0];
        const c = [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2], r = dist(a0, a1) / 2;
        if (r > 0.5) {
          paths.push({ ...base, cmds: ellipseCmds({ x: c[0] - r, y: c[1] - r, w: r * 2, h: r * 2 }) });
          paths.push({ ...base, fill: null, dash: [4, 3], width: Math.max(0.5, width * 0.6), cmds: polyCmds([a0, a1], false) });
          const m = measure(a, ctx.scale);
          label(texts, paths, c[0], c[1], m.text, fs, stroke);
        }
        break;
      }
      case 'angle': {
        paths.push({ ...base, fill: null, cmds: polyCmds(p.slice(0, 3), false) });
        if (p.length > 2 && dist(p[0], p[1]) > 1 && dist(p[2], p[1]) > 1) {
          const v = p[1];
          const rad = Math.min(24, dist(p[0], v) * 0.4, dist(p[2], v) * 0.4);
          let a1 = Math.atan2(p[0][1] - v[1], p[0][0] - v[0]), a2 = Math.atan2(p[2][1] - v[1], p[2][0] - v[0]);
          let d = a2 - a1;
          while (d > Math.PI) d -= 2 * Math.PI;
          while (d < -Math.PI) d += 2 * Math.PI;
          const arc = [];
          for (let i = 0; i <= 16; i++) arc.push([v[0] + rad * Math.cos(a1 + (d * i) / 16), v[1] + rad * Math.sin(a1 + (d * i) / 16)]);
          paths.push({ ...base, fill: null, dash: null, width: Math.max(0.5, width * 0.75), cmds: polyCmds(arc, false) });
          const mid = a1 + d / 2;
          const m = measure(a, ctx.scale);
          label(texts, paths, v[0] + (rad + fs * 1.6) * Math.cos(mid), v[1] + (rad + fs * 1.6) * Math.sin(mid), m.text, fs, stroke);
        }
        break;
      }
      case 'count': {
        const rad = Math.max(4, fs * 0.5);
        p.forEach((q, i) => {
          paths.push({ ...base, dash: null, fill: fill || stroke, fillOpacity: fill ? fillOpacity : 0.25, cmds: circleCmds(q, rad) });
          texts.push({ x: q[0], y: q[1] + rad * 0.35, text: String(i + 1), size: rad * 0.95, color: stroke, bold: true, align: 'center', opacity });
        });
        break;
      }
      case 'calibrate': {
        paths.push({ stroke: '#ff6d00', width: 1.5, opacity: 1, dash: [6, 4], cmds: polyCmds(p.slice(0, 2), false) });
        break;
      }
    }
    return { paths, texts };
  }

  /** Bounding box of a markup in page space (includes stroke). */
  function markupBBox(a, ctx) {
    const ops = shapeOps(a, ctx);
    const pts = [];
    for (const pth of ops.paths) for (const line of flatten(pth.cmds)) pts.push(...line);
    for (const t of ops.texts) {
      const w = textWidth(t.text, t.size, t.bold);
      const x0 = t.align === 'center' ? t.x - w / 2 : t.x;
      pts.push([x0, t.y - t.size], [x0 + w, t.y + t.size * 0.3]);
    }
    if (!pts.length) pts.push(...a.points);
    const b = bbox(pts);
    const pad = ((a.style && +a.style.width) || 1) / 2;
    return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  }

  const BOX_TYPES = new Set(['text', 'callout', 'stamp', 'count']);

  /** Hit test in page space; tol in page units. */
  function hitTest(a, pt, tol, ctx, ops, bb) {
    ops = ops || shapeOps(a, ctx);
    bb = bb || markupBBox(a, ctx);
    if (pt[0] < bb.x - tol || pt[0] > bb.x + bb.w + tol || pt[1] < bb.y - tol || pt[1] > bb.y + bb.h + tol) return false;
    if (BOX_TYPES.has(a.type)) {
      if (a.type !== 'callout') return true;
    }
    for (const pth of ops.paths) {
      const lines = flatten(pth.cmds);
      for (const line of lines) {
        const extra = (pth.width || 0) / 2;
        for (let i = 1; i < line.length; i++) if (distToSeg(pt, line[i - 1], line[i]) <= tol + extra) return true;
        if (pth.fill && line.length > 2 && pointInPoly(pt, line)) return true;
      }
    }
    for (const t of ops.texts) {
      const w = textWidth(t.text, t.size, t.bold);
      const x0 = t.align === 'center' ? t.x - w / 2 : t.x;
      if (pt[0] >= x0 && pt[0] <= x0 + w && pt[1] >= t.y - t.size && pt[1] <= t.y + t.size * 0.3) return true;
    }
    return false;
  }

  function cmdsToD(cmds, tf) {
    const f = (n) => (Math.round(n * 1000) / 1000).toString();
    const T = tf || ((x, y) => [x, y]);
    let d = '';
    for (const c of cmds) {
      if (c[0] === 'Z') d += 'Z';
      else if (c[0] === 'C') {
        const a = T(c[1], c[2]), b = T(c[3], c[4]), e = T(c[5], c[6]);
        d += `C${f(a[0])} ${f(a[1])} ${f(b[0])} ${f(b[1])} ${f(e[0])} ${f(e[1])}`;
      } else {
        const a = T(c[1], c[2]);
        d += `${c[0]}${f(a[0])} ${f(a[1])}`;
      }
    }
    return d;
  }

  const TYPE_NAMES = {
    pen: 'Pen', highlight: 'Highlight', line: 'Line', arrow: 'Arrow', rect: 'Rectangle', ellipse: 'Ellipse',
    cloud: 'Cloud', polycloud: 'Cloud+', polyline: 'Polyline', polygon: 'Polygon', text: 'Text Box',
    callout: 'Callout', stamp: 'Stamp', length: 'Length', polylength: 'Polylength', perimeter: 'Perimeter',
    area: 'Area', count: 'Count', volume: 'Volume', diameter: 'Diameter', angle: 'Angle',
  };

  PE.geo = {
    dist, bbox, rectFrom, polyLength, polyArea, centroid, distToSeg, pointInPoly, textWidth, wrapText,
    shapeOps, markupBBox, hitTest, cmdsToD, flatten, measure, fmtLength, fmtArea, fmtVolume, fmtFtIn, parseLength, netArea,
    UNITS, SCALE_PRESETS, DEFAULT_SCALE, MEASURE_TYPES, TYPE_NAMES,
  };
})();
