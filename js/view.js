import { getBlob } from './idb.js?v=v15';
import { SEMANTIC_COLORS, COLOR_LABELS, NODE_LAYOUT_W, NODE_LAYOUT_H, sanitizeCloudUrl, sanitizeColor, sanitizeEdgeProps, isCustomHue, parseCustomHue, hexToHueToken, formatColorLabel, matchesColorFilter, estimateEdgeLabelWidth, splitTitleBadge } from './data.js?v=v15';
import { DAY_MS, TTS_LANGS, createSpeechQueue, sanitizeHqas, sanitizeSrsState, splitSpeechSentences } from './study.js?v=v15';

const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_PATHS = {
  menu: [["line", { x1: 3, y1: 6, x2: 21, y2: 6 }], ["line", { x1: 3, y1: 12, x2: 21, y2: 12 }], ["line", { x1: 3, y1: 18, x2: 21, y2: 18 }]],
  undo: [["path", { d: "M3 7v6h6" }], ["path", { d: "M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" }]],
  redo: [["path", { d: "M21 7v6h-6" }], ["path", { d: "M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" }]],
  magnet: [["path", { d: "m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" }]],
  box: [["rect", { x: 3, y: 3, width: 18, height: 18, rx: 2, "stroke-dasharray": "4 3" }]],
  filter: [["polygon", { points: "22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" }]],
  eye: [["path", { d: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" }], ["circle", { cx: 12, cy: 12, r: 3 }]],
  eyeOff: [["path", { d: "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" }], ["path", { d: "M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" }], ["path", { d: "M14.12 14.12a3 3 0 1 1-4.24-4.24" }], ["line", { x1: 1, y1: 1, x2: 23, y2: 23 }]],
  tablet: [["rect", { x: 4, y: 2, width: 16, height: 20, rx: 2 }], ["line", { x1: 12, y1: 18, x2: 12.01, y2: 18 }]],
  desktop: [["rect", { x: 2, y: 3, width: 20, height: 14, rx: 2 }], ["line", { x1: 8, y1: 21, x2: 16, y2: 21 }], ["line", { x1: 12, y1: 17, x2: 12, y2: 21 }]],
  sun: [["circle", { cx: 12, cy: 12, r: 4 }], ["path", { d: "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2" }]],
  moon: [["path", { d: "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" }]],
  cloud: [["path", { d: "M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" }]],
  plus: [["line", { x1: 12, y1: 5, x2: 12, y2: 19 }], ["line", { x1: 5, y1: 12, x2: 19, y2: 12 }]],
  minus: [["line", { x1: 5, y1: 12, x2: 19, y2: 12 }]],
  layout: [["rect", { x: 3, y: 3, width: 7, height: 7, rx: 1 }], ["rect", { x: 14, y: 3, width: 7, height: 7, rx: 1 }], ["rect", { x: 14, y: 14, width: 7, height: 7, rx: 1 }], ["path", { d: "M10 6.5h4M17.5 10v4" }]],
  link: [["path", { d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" }], ["path", { d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" }]],
  frame: [["rect", { x: 3, y: 3, width: 18, height: 18, rx: 3 }], ["line", { x1: 3, y1: 9, x2: 21, y2: 9 }]],
  export: [["path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }], ["polyline", { points: "14 2 14 8 20 8" }], ["path", { d: "M12 18v-6M9 15l3-3 3 3" }]],
  text: [["path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }], ["line", { x1: 8, y1: 13, x2: 16, y2: 13 }], ["line", { x1: 8, y1: 17, x2: 13, y2: 17 }]],
  photo: [["rect", { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ["circle", { cx: 8.5, cy: 8.5, r: 1.5 }], ["polyline", { points: "21 15 16 10 5 21" }]],
  pdf: [["path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }], ["polyline", { points: "14 2 14 8 20 8" }]],
  close: [["line", { x1: 18, y1: 6, x2: 6, y2: 18 }], ["line", { x1: 6, y1: 6, x2: 18, y2: 18 }]],
  trash: [["polyline", { points: "3 6 5 6 21 6" }], ["path", { d: "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" }]],
  focus: [["circle", { cx: 12, cy: 12, r: 3 }], ["path", { d: "M12 2v3M12 19v3M2 12h3M19 12h3" }]],
  lock: [["rect", { x: 4, y: 11, width: 16, height: 10, rx: 2 }], ["path", { d: "M8 11V7a4 4 0 0 1 8 0v4" }]],
  unlock: [["rect", { x: 4, y: 11, width: 16, height: 10, rx: 2 }], ["path", { d: "M8 11V7a4 4 0 0 1 7.7-1.5" }]],
  edit: [["path", { d: "M12 20h9" }], ["path", { d: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" }]],
  more: [["circle", { cx: 12, cy: 5, r: 1.5 }], ["circle", { cx: 12, cy: 12, r: 1.5 }], ["circle", { cx: 12, cy: 19, r: 1.5 }]],
  import: [["path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }], ["polyline", { points: "14 2 14 8 20 8" }], ["path", { d: "M12 12v6M9 15l3 3 3-3" }]],
  pin: [["path", { d: "M12 17v5" }], ["path", { d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 1 1 0 0 0 0-2H8a1 1 0 0 0 0 2 1 1 0 0 1 1 1z" }]],
  chevronDown: [["polyline", { points: "6 9 12 15 18 9" }]],
  chevronRight: [["polyline", { points: "9 18 15 12 9 6" }]],
  chevronLeft: [["polyline", { points: "15 18 9 12 15 6" }]],
  sliders: [["line", { x1: 4, y1: 6, x2: 20, y2: 6 }], ["line", { x1: 4, y1: 12, x2: 20, y2: 12 }], ["line", { x1: 4, y1: 18, x2: 20, y2: 18 }], ["circle", { cx: 8, cy: 6, r: 2 }], ["circle", { cx: 16, cy: 12, r: 2 }], ["circle", { cx: 10, cy: 18, r: 2 }]],
  ai: [["path", { d: "M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z" }]],
  play: [["polygon", { points: "6 4 20 12 6 20 6 4" }]],
  stop: [["rect", { x: 6, y: 6, width: 12, height: 12, rx: 1.5 }]],
  clock: [["circle", { cx: 12, cy: 12, r: 9 }], ["polyline", { points: "12 7 12 12 15.5 14" }]],
  layers: [["polygon", { points: "12 2 2 7 12 12 22 7 12 2" }], ["polyline", { points: "2 17 12 22 22 17" }], ["polyline", { points: "2 12 12 17 22 12" }]],
  book: [["path", { d: "M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" }], ["path", { d: "M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" }]],
  alert: [["circle", { cx: 12, cy: 12, r: 9 }], ["line", { x1: 12, y1: 8, x2: 12, y2: 12 }], ["line", { x1: 12, y1: 16, x2: 12.01, y2: 16 }]]
};

const TTS_LABELS = { "zh-HK": "粵", "zh-TW": "國", "en-US": "EN" };

export function makeIcon(name, size = 17) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const [tag, attrs] of (ICON_PATHS[name] || ICON_PATHS.text)) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.appendChild(el);
  }
  return svg;
}

export function setBtnContent(btn, iconName, label) {
  btn.replaceChildren();
  if (iconName) btn.appendChild(makeIcon(iconName, 17));
  if (label) {
    const sp = document.createElement("span");
    sp.textContent = label;
    btn.appendChild(sp);
  }
}

export function setPopoverRow(btn, iconName, label, valText, isActive = false) {
  btn.replaceChildren();
  const left = document.createElement("span");
  left.className = "popover-item-l";
  if (iconName) left.appendChild(makeIcon(iconName, 16));
  const lbl = document.createElement("span");
  lbl.textContent = label;
  left.appendChild(lbl);
  btn.appendChild(left);
  if (valText) {
    const val = document.createElement("span");
    val.className = "popover-val";
    val.textContent = valText;
    btn.appendChild(val);
  }
  btn.classList.toggle("active", Boolean(isActive));
}

function segHitsBox(x1, y1, x2, y2, b) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const checks = [[-dx, x1 - b.x1], [dx, b.x2 - x1], [-dy, y1 - b.y1], [dy, b.y2 - y1]];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-6) { if (q < 0) return false; }
    else {
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
  }
  return t0 <= t1;
}

function polyHitCount(pts, boxes) {
  let hits = 0;
  for (const b of boxes) {
    for (let i = 0; i < pts.length - 1; i++) {
      if (segHitsBox(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], b)) { hits++; break; }
    }
  }
  return hits;
}

function roundedPolyPath(pts, rad = 12) {
  if (pts.length < 3) return "M " + pts[0][0].toFixed(1) + " " + pts[0][1].toFixed(1) + " L " + pts[pts.length - 1][0].toFixed(1) + " " + pts[pts.length - 1][1].toFixed(1);
  let d = "M " + pts[0][0].toFixed(1) + " " + pts[0][1].toFixed(1);
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1], cur = pts[i], nxt = pts[i + 1];
    const d1 = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    const d2 = Math.hypot(nxt[0] - cur[0], nxt[1] - cur[1]);
    const r = Math.min(rad, d1 * 0.45, d2 * 0.45);
    if (r < 1) { d += " L " + cur[0].toFixed(1) + " " + cur[1].toFixed(1); continue; }
    const p1x = cur[0] - ((cur[0] - prev[0]) / d1) * r;
    const p1y = cur[1] - ((cur[1] - prev[1]) / d1) * r;
    const p2x = cur[0] + ((nxt[0] - cur[0]) / d2) * r;
    const p2y = cur[1] + ((nxt[1] - cur[1]) / d2) * r;
    d += " L " + p1x.toFixed(1) + " " + p1y.toFixed(1) + " Q " + cur[0].toFixed(1) + " " + cur[1].toFixed(1) + " " + p2x.toFixed(1) + " " + p2y.toFixed(1);
  }
  const last = pts[pts.length - 1];
  return d + " L " + last[0].toFixed(1) + " " + last[1].toFixed(1);
}

function polyLength(pts) {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return len;
}

export function computeEdgeGeometry(a, z, style, opts = {}) {
  const aw = Number(a.w) || NODE_LAYOUT_W, ah = Math.max(NODE_LAYOUT_H, Number(a.h) || NODE_LAYOUT_H);
  const zw = Number(z.w) || NODE_LAYOUT_W, zh = Math.max(NODE_LAYOUT_H, Number(z.h) || NODE_LAYOUT_H);
  const acx = a.x + aw / 2, acy = a.y + ah / 2;
  const zcx = z.x + zw / 2, zcy = z.y + zh / 2;
  const dx = zcx - acx, dy = zcy - acy;
  const pairOff = Number(opts.pairOffset) || 0;
  const slot = Math.max(0, Number(opts.detourSlot) || 0);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const obsBoxes = (opts.obstacles || [])
    .filter((o) => o && o.id !== a.id && o.id !== z.id)
    .map((o) => ({
      x1: o.x - 14, y1: o.y - 14,
      x2: o.x + (Number(o.w) || NODE_LAYOUT_W) + 14,
      y2: o.y + Math.max(NODE_LAYOUT_H, Number(o.h) || NODE_LAYOUT_H) + 14
    }));
  let x1, y1, x2, y2, dir;
  if (Math.abs(dx) >= Math.abs(dy) * 0.85) {
    dir = "h";
    const ay = clamp(acy + pairOff, a.y + 22, a.y + ah - 22);
    const zy = clamp(zcy + pairOff, z.y + 22, z.y + zh - 22);
    if (dx >= 0) { x1 = a.x + aw; y1 = ay; x2 = z.x; y2 = zy; }
    else { x1 = a.x; y1 = ay; x2 = z.x + zw; y2 = zy; }
  } else {
    dir = "v";
    const ax = clamp(acx + pairOff, a.x + 24, a.x + aw - 24);
    const zx = clamp(zcx + pairOff, z.x + 24, z.x + zw - 24);
    if (dy >= 0) { x1 = ax; y1 = a.y + ah; x2 = zx; y2 = z.y; }
    else { x1 = ax; y1 = a.y; x2 = zx; y2 = z.y + zh; }
  }
  let d, mx, my, endAngle, startAngle, basePts;
  if (style === "straight") {
    basePts = [[x1, y1], [x2, y2]];
    d = "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " L " + x2.toFixed(1) + " " + y2.toFixed(1);
    mx = (x1 + x2) / 2; my = (y1 + y2) / 2;
    endAngle = Math.atan2(y2 - y1, x2 - x1);
    startAngle = Math.atan2(y1 - y2, x1 - x2);
  } else if (style === "elbow") {
    if (dir === "h") {
      const midX = (x1 + x2) / 2 + pairOff * 0.45;
      basePts = [[x1, y1], [midX, y1], [midX, y2], [x2, y2]];
      d = roundedPolyPath(basePts, 10);
      mx = midX; my = (y1 + y2) / 2;
      endAngle = x2 >= midX ? 0 : Math.PI;
      startAngle = x1 >= midX ? 0 : Math.PI;
    } else {
      const midY = (y1 + y2) / 2 + pairOff * 0.45;
      basePts = [[x1, y1], [x1, midY], [x2, midY], [x2, y2]];
      d = roundedPolyPath(basePts, 10);
      mx = (x1 + x2) / 2; my = midY;
      endAngle = y2 >= midY ? Math.PI / 2 : -Math.PI / 2;
      startAngle = y1 >= midY ? Math.PI / 2 : -Math.PI / 2;
    }
  } else {
    let c1x, c1y, c2x, c2y;
    if (dir === "h") {
      const sign = dx >= 0 ? 1 : -1;
      const off = Math.max(44, Math.abs(x2 - x1) * 0.48);
      c1x = x1 + sign * off; c1y = y1 + pairOff * 0.8;
      c2x = x2 - sign * off; c2y = y2 + pairOff * 0.8;
    } else {
      const sign = dy >= 0 ? 1 : -1;
      const off = Math.max(44, Math.abs(y2 - y1) * 0.48);
      c1x = x1 + pairOff * 0.8; c1y = y1 + sign * off;
      c2x = x2 + pairOff * 0.8; c2y = y2 - sign * off;
    }
    basePts = [];
    for (let s = 0; s <= 8; s++) {
      const t = s / 8, mt = 1 - t;
      basePts.push([
        mt * mt * mt * x1 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x2,
        mt * mt * mt * y1 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y2
      ]);
    }
    d = "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " C " + c1x.toFixed(1) + " " + c1y.toFixed(1) + ", " + c2x.toFixed(1) + " " + c2y.toFixed(1) + ", " + x2.toFixed(1) + " " + y2.toFixed(1);
    mx = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
    my = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;
    endAngle = Math.atan2(y2 - c2y, x2 - c2x);
    startAngle = Math.atan2(y1 - c1y, x1 - c1x);
  }
  const baseHits = obsBoxes.length ? polyHitCount(basePts, obsBoxes) : 0;
  if (baseHits === 0) return { d, x1, y1, x2, y2, mx, my, endAngle, startAngle, detoured: false, hitCount: 0 };
  const cands = [];
  const minX = Math.min(a.x, z.x) - 20, maxX = Math.max(a.x + aw, z.x + zw) + 20;
  const minY = Math.min(a.y, z.y) - 20, maxY = Math.max(a.y + ah, z.y + zh) + 20;
  const bandBoxes = obsBoxes.filter((b) => b.x2 >= minX && b.x1 <= maxX && b.y2 >= minY && b.y1 <= maxY);
  const rBound = bandBoxes.reduce((m, b) => Math.max(m, b.x2), Math.max(a.x + aw, z.x + zw));
  const lBound = bandBoxes.reduce((m, b) => Math.min(m, b.x1), Math.min(a.x, z.x));
  const tBound = bandBoxes.reduce((m, b) => Math.min(m, b.y1), Math.min(a.y, z.y));
  const bBound = bandBoxes.reduce((m, b) => Math.max(m, b.y2), Math.max(a.y + ah, z.y + zh));
  const step = 28 + slot * 16;
  const ayS = clamp(acy + pairOff, a.y + 22, a.y + ah - 22);
  const zyS = clamp(zcy + pairOff, z.y + 22, z.y + zh - 22);
  const axS = clamp(acx + pairOff, a.x + 24, a.x + aw - 24);
  const zxS = clamp(zcx + pairOff, z.x + 24, z.x + zw - 24);
  const addCand = (pts, mxC, myC, sAng, eAng) => {
    const hits = polyHitCount(pts, obsBoxes);
    cands.push({ pts, hits, score: hits * 100000 + polyLength(pts), mx: mxC, my: myC, startAngle: sAng, endAngle: eAng });
  };
  const rX = rBound + step;
  addCand([[a.x + aw, ayS], [rX, ayS], [rX, zyS], [z.x + zw, zyS]], rX, (ayS + zyS) / 2, Math.PI, Math.PI);
  const lX = lBound - step;
  addCand([[a.x, ayS], [lX, ayS], [lX, zyS], [z.x, zyS]], lX, (ayS + zyS) / 2, 0, 0);
  const tY = tBound - step;
  addCand([[axS, a.y], [axS, tY], [zxS, tY], [zxS, z.y]], (axS + zxS) / 2, tY, Math.PI / 2, Math.PI / 2);
  const bY = bBound + step;
  addCand([[axS, a.y + ah], [axS, bY], [zxS, bY], [zxS, z.y + zh]], (axS + zxS) / 2, bY, -Math.PI / 2, -Math.PI / 2);
  cands.sort((u, v) => u.score - v.score);
  const best = cands[0];
  if (!best || best.hits >= baseHits) return { d, x1, y1, x2, y2, mx, my, endAngle, startAngle, detoured: false, hitCount: baseHits };
  const pStart = best.pts[0], pEnd = best.pts[best.pts.length - 1];
  return {
    d: roundedPolyPath(best.pts, 12),
    x1: pStart[0], y1: pStart[1], x2: pEnd[0], y2: pEnd[1],
    mx: best.mx, my: best.my, endAngle: best.endAngle, startAngle: best.startAngle,
    detoured: true, hitCount: best.hits
  };
}

function arrowPathD(x, y, angle, size = 10) {
  const a1 = angle + Math.PI - 0.40;
  const a2 = angle + Math.PI + 0.40;
  return "M " + (x + Math.cos(a1) * size).toFixed(1) + " " + (y + Math.sin(a1) * size).toFixed(1) +
         " L " + x.toFixed(1) + " " + y.toFixed(1) +
         " L " + (x + Math.cos(a2) * size).toFixed(1) + " " + (y + Math.sin(a2) * size).toFixed(1) + " Z";
}

function formatDueBrief(srs, now) {
  if (!srs || !srs.reps || !srs.due) return "未排程";
  const diffMs = srs.due - now;
  if (diffMs <= 0) return "到期";
  if (diffMs < DAY_MS) return "今日";
  return Math.max(1, Math.round(diffMs / DAY_MS)) + "日後";
}

export function applyColorAttr(el, colorVal) {
  if (!el) return;
  const s = sanitizeColor(colorVal, "");
  if (!s) {
    el.removeAttribute("data-color");
    el.style.removeProperty("--sc-h");
    return;
  }
  const hue = parseCustomHue(s);
  if (hue !== null) {
    el.dataset.color = "custom";
    el.style.setProperty("--sc-h", String(hue));
  } else {
    el.dataset.color = s;
    el.style.removeProperty("--sc-h");
  }
}

export function buildColorPicker(opts = {}) {
  const labelText = opts.labelText || "";
  const allowClear = Boolean(opts.allowClear);
  const clearLabel = opts.clearLabel || "預設";
  const onChange = typeof opts.onChange === "function" ? opts.onChange : () => {};
  const onCancel = typeof opts.onCancel === "function" ? opts.onCancel : () => {};
  const onToggleWheel = typeof opts.onToggleWheel === "function" ? opts.onToggleWheel : null;
  const extraTools = Array.isArray(opts.extraTools) ? opts.extraTools : [];
  let curVal = sanitizeColor(opts.value, "");
  let wheelOpen = Boolean(opts.open || (opts.autoOpenCustom && isCustomHue(curVal)));
  let dragState = null;

  const wrap = document.createElement("div");
  wrap.className = labelText ? "field-group color-picker-wrap" : "color-picker-wrap";
  if (labelText) {
    const lbl = document.createElement("span");
    lbl.className = "field-label";
    lbl.textContent = labelText;
    wrap.appendChild(lbl);
  }

  const row = document.createElement("div");
  row.className = "color-swatch-row";
  let clrBtn = null;
  if (allowClear) {
    clrBtn = document.createElement("button");
    clrBtn.type = "button";
    clrBtn.className = "color-swatch is-clear";
    clrBtn.textContent = clearLabel;
    clrBtn.setAttribute("aria-label", clearLabel);
    row.appendChild(clrBtn);
  }
  const swatchBtns = [];
  for (const c of SEMANTIC_COLORS) {
    const sw = document.createElement("button");
    sw.type = "button";
    sw.className = "color-swatch";
    applyColorAttr(sw, c);
    const cLabel = COLOR_LABELS[c] || c;
    sw.setAttribute("aria-label", cLabel);
    sw.title = cLabel;
    swatchBtns.push([c, sw]);
    row.appendChild(sw);
  }

  const tools = document.createElement("div");
  tools.className = "color-picker-tools";
  const wheelBtn = document.createElement("button");
  wheelBtn.type = "button";
  wheelBtn.className = "color-tool-btn";
  wheelBtn.style.display = "inline-flex";
  wheelBtn.style.alignItems = "center";
  wheelBtn.style.gap = "6px";
  wheelBtn.setAttribute("aria-expanded", wheelOpen ? "true" : "false");
  const wheelBtnDot = document.createElement("span");
  wheelBtnDot.className = "color-dot";
  const wheelBtnTxt = document.createElement("span");
  tools.appendChild(wheelBtn);
  for (const ex of extraTools) tools.appendChild(ex);

  const panel = document.createElement("div");
  panel.className = "color-wheel-panel" + (wheelOpen ? "" : " hidden");
  const wheel = document.createElement("div");
  wheel.className = "hue-wheel";
  wheel.setAttribute("role", "slider");
  wheel.setAttribute("aria-label", "自訂色相輪");
  wheel.setAttribute("aria-valuemin", "0");
  wheel.setAttribute("aria-valuemax", "359");
  const core = document.createElement("div");
  core.className = "hue-wheel-core";
  const coreSwatch = document.createElement("span");
  coreSwatch.className = "hue-wheel-swatch";
  const coreDeg = document.createElement("span");
  coreDeg.className = "hue-wheel-deg";
  core.append(coreSwatch, coreDeg);
  const thumb = document.createElement("span");
  thumb.className = "hue-wheel-thumb";
  wheel.append(core, thumb);

  const hexCol = document.createElement("div");
  hexCol.className = "color-hex-col";
  const hexRow = document.createElement("div");
  hexRow.className = "color-hex-row";
  const hexInp = document.createElement("input");
  hexInp.type = "text";
  hexInp.className = "color-hex-inp";
  hexInp.maxLength = 7;
  hexInp.placeholder = "#DDEEFF";
  hexInp.setAttribute("aria-label", "輸入 Hex 色碼");
  hexInp.autocomplete = "off";
  hexInp.spellcheck = false;
  const applyBtn = document.createElement("button");
  applyBtn.type = "button";
  applyBtn.className = "color-tool-btn";
  applyBtn.textContent = "套用";
  hexRow.append(hexInp, applyBtn);
  const hint = document.createElement("div");
  hint.className = "color-hex-hint";
  hint.textContent = "輸入 Hex（如 #DDEEFF），自動轉 OKLCH 色相";
  hexCol.append(hexRow, hint);
  panel.append(wheel, hexCol);

  const syncUI = (previewVal) => {
    const pv = previewVal === undefined ? curVal : previewVal;
    if (clrBtn) clrBtn.classList.toggle("active", !pv);
    for (const [c, sw] of swatchBtns) sw.classList.toggle("active", pv === c);
    const pHue = parseCustomHue(pv);
    wheelBtn.classList.toggle("active", wheelOpen || pHue !== null);
    wheelBtn.setAttribute("aria-expanded", wheelOpen ? "true" : "false");
    wheelBtn.replaceChildren();
    if (pHue !== null) {
      applyColorAttr(wheelBtnDot, pv);
      wheelBtnTxt.textContent = "色相 " + pHue + "°";
      wheelBtn.append(wheelBtnDot, wheelBtnTxt);
      wheel.setAttribute("aria-valuenow", String(pHue));
    } else {
      wheelBtnTxt.textContent = "自訂色相";
      wheelBtn.appendChild(wheelBtnTxt);
      wheel.removeAttribute("aria-valuenow");
    }
    applyColorAttr(coreSwatch, pv || "slate");
    coreDeg.textContent = pHue !== null ? (pHue + "°") : formatColorLabel(pv);
    if (pHue === null) {
      thumb.classList.add("hidden");
    } else {
      const rad = (pHue * Math.PI) / 180;
      thumb.classList.remove("hidden");
      thumb.style.left = (50 + 39.4 * Math.cos(rad)).toFixed(2) + "%";
      thumb.style.top = (50 + 39.4 * Math.sin(rad)).toFixed(2) + "%";
      applyColorAttr(thumb, pv);
    }
  };

  const pickHueFromEvent = (ev) => {
    const rect = wheel.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const dx = ev.clientX - (rect.left + rect.width / 2);
    const dy = ev.clientY - (rect.top + rect.height / 2);
    if (Math.hypot(dx, dy) < 8) return null;
    let deg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
    if (deg < 0) deg += 360;
    if (deg >= 360) deg -= 360;
    return "h:" + deg;
  };

  const applyHex = () => {
    const raw = String(hexInp.value || "").trim();
    const tok = hexToHueToken(raw, false);
    if (!tok) {
      hint.classList.add("is-err");
      hint.textContent = "格式錯誤：請輸入 3 或 6 位 Hex（如 #DDEEFF）";
      hexInp.focus();
      return;
    }
    hexInp.value = (raw.startsWith("#") ? raw : "#" + raw).toUpperCase();
    curVal = tok;
    hint.classList.remove("is-err");
    hint.textContent = "已套用 " + formatColorLabel(tok) + (tok === "slate" ? "（灰階）" : "");
    syncUI(curVal);
    onChange(curVal, true);
  };

  if (clrBtn) {
    clrBtn.addEventListener("click", () => {
      curVal = "";
      hexInp.value = "";
      hint.classList.remove("is-err");
      hint.textContent = "輸入 Hex（如 #DDEEFF），自動轉 OKLCH 色相";
      syncUI(curVal);
      onChange(curVal, true);
    });
  }
  for (const [c, sw] of swatchBtns) {
    sw.addEventListener("click", () => {
      curVal = c;
      hexInp.value = "";
      hint.classList.remove("is-err");
      hint.textContent = "已選 " + (COLOR_LABELS[c] || c);
      syncUI(curVal);
      onChange(curVal, true);
    });
  }
  wheelBtn.addEventListener("click", () => {
    wheelOpen = !wheelOpen;
    panel.classList.toggle("hidden", !wheelOpen);
    syncUI(curVal);
    if (onToggleWheel) onToggleWheel(wheelOpen);
  });
  wheel.addEventListener("pointerdown", (ev) => {
    if (ev.button !== undefined && ev.button !== 0) return;
    const tok = pickHueFromEvent(ev);
    if (!tok) return;
    ev.preventDefault();
    ev.stopPropagation();
    try { wheel.setPointerCapture(ev.pointerId); } catch (_) {}
    dragState = { pointerId: ev.pointerId, lastTok: tok };
    hint.classList.remove("is-err");
    hint.textContent = "預覽 " + formatColorLabel(tok);
    syncUI(tok);
    onChange(tok, false);
  });
  wheel.addEventListener("pointermove", (ev) => {
    if (!dragState || dragState.pointerId !== ev.pointerId) return;
    const tok = pickHueFromEvent(ev);
    if (!tok || tok === dragState.lastTok) return;
    dragState.lastTok = tok;
    hint.classList.remove("is-err");
    hint.textContent = "預覽 " + formatColorLabel(tok);
    syncUI(tok);
    onChange(tok, false);
  });
  const finishWheelDrag = (ev) => {
    if (!dragState || dragState.pointerId !== ev.pointerId) return;
    const finalTok = dragState.lastTok;
    const isCancel = ev.type === "pointercancel";
    dragState = null;
    try { wheel.releasePointerCapture(ev.pointerId); } catch (_) {}
    if (isCancel) {
      hint.classList.remove("is-err");
      hint.textContent = "已取消拖拉";
      syncUI(curVal);
      onCancel();
      return;
    }
    curVal = finalTok;
    hexInp.value = "";
    hint.classList.remove("is-err");
    hint.textContent = "已套用 " + formatColorLabel(curVal);
    syncUI(curVal);
    onChange(curVal, true);
  };
  wheel.addEventListener("pointerup", finishWheelDrag);
  wheel.addEventListener("pointercancel", finishWheelDrag);
  hexInp.addEventListener("input", () => {
    const raw = String(hexInp.value || "").trim();
    if (!raw) {
      hint.classList.remove("is-err");
      hint.textContent = "輸入 Hex（如 #DDEEFF），自動轉 OKLCH 色相";
      syncUI(curVal);
      onChange(curVal, false);
      return;
    }
    const tok = hexToHueToken(raw, false);
    if (!tok) {
      hint.classList.add("is-err");
      hint.textContent = "格式錯誤：請輸入 3 或 6 位 Hex（如 #DDEEFF）";
      syncUI(curVal);
      onChange(curVal, false);
      return;
    }
    hint.classList.remove("is-err");
    hint.textContent = "轉為 " + formatColorLabel(tok) + (tok === "slate" ? "（灰階）" : "");
    syncUI(tok);
    onChange(tok, false);
  });
  hexInp.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.isComposing && ev.keyCode !== 229) {
      ev.preventDefault();
      ev.stopPropagation();
      applyHex();
    }
  });
  applyBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    applyHex();
  });

  syncUI(curVal);
  wrap.append(row, tools, panel);
  return wrap;
}

export class WhiteboardView {
  constructor(engine, els, handlers) {
    this.engine = engine;
    this.els = els;
    this.handlers = handlers;
    this.blobUrlCache = new Map();
    this.drawMaskItemId = null;
    this.expandedItemIds = new Set();
    this.expandedHqaIds = new Set();
    this.maskStateMap = new Map();
    this.lastDrawerNodeId = null;
    this.colorWheelOpen = false;
    this.speech = createSpeechQueue();
    this.activeTtsReset = null;
  }

  expandItem(itemId) {
    if (itemId) this.expandedItemIds.add(itemId);
  }

  stopSpeech() {
    if (this.speech) this.speech.stop();
    if (this.activeTtsReset) { this.activeTtsReset(); this.activeTtsReset = null; }
  }

  getMaskState(itemId) {
    let st = this.maskStateMap.get(itemId);
    if (!st) {
      st = { revealed: new Set(), stepIdx: 0, stepMode: false };
      this.maskStateMap.set(itemId, st);
    }
    return st;
  }

  async resolveMediaUrl(item) {
    if (item.blobId) {
      if (this.blobUrlCache.has(item.blobId)) return this.blobUrlCache.get(item.blobId);
      try {
        const rec = await getBlob(item.blobId);
        if (rec && rec.blob) {
          const url = URL.createObjectURL(rec.blob);
          this.blobUrlCache.set(item.blobId, url);
          return url;
        }
      } catch (_) {}
    }
    return sanitizeCloudUrl(item.cloudUrl);
  }

  renderAll() {
    this.renderSidebar();
    this.renderFrames();
    this.renderNodes();
    this.renderEdges();
    this.renderMinimap();
    this.renderDrawer();
  }

  renderLiveGeometry() {
    const b = this.engine.getBoard();
    for (const el of this.els.nodesLayer.children) {
      const n = b.nodes[el.dataset.id];
      if (n) el.style.transform = "translate3d(" + n.x + "px," + n.y + "px,0)";
    }
    for (const el of this.els.framesLayer.children) {
      const f = b.frames[el.dataset.id];
      if (f) {
        el.style.transform = "translate3d(" + f.x + "px," + f.y + "px,0)";
        el.style.width = f.w + "px";
        el.style.height = f.h + "px";
      }
    }
    this.renderEdges();
    this.renderMinimap();
  }

  renderSidebar() {
    const list = this.els.boardList;
    const live = this.engine.getLiveBoards();
    const activeId = this.engine.state.activeBoardId;
    const existing = new Map();
    for (const el of [...list.children]) existing.set(el.dataset.id, el);
    const keep = new Set();
    for (const b of live) {
      keep.add(b.id);
      let row = existing.get(b.id);
      if (!row) {
        row = document.createElement("div");
        row.className = "board-row";
        row.dataset.id = b.id;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "board-item";
        const nameSp = document.createElement("span");
        nameSp.className = "board-name";
        const cntSp = document.createElement("span");
        cntSp.className = "board-cnt";
        btn.append(nameSp, cntSp);
        btn.addEventListener("click", () => this.handlers.onSelectBoard(b.id));
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "board-more-btn";
        moreBtn.setAttribute("aria-label", "科目設定或刪除");
        moreBtn.appendChild(makeIcon("more", 15));
        moreBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (this.handlers.onEditBoard) this.handlers.onEditBoard(b.id);
        });
        row.append(btn, moreBtn);
        list.appendChild(row);
      }
      const btn = row.querySelector(".board-item");
      btn.classList.toggle("active", b.id === activeId);
      row.querySelector(".board-name").textContent = b.name;
      row.querySelector(".board-cnt").textContent = String(this.engine.getLiveNodes(b).length);
    }
    for (const [id, el] of existing.entries()) { if (!keep.has(id)) el.remove(); }
    const activeBoard = this.engine.getBoard();
    this.els.activeBoardTitle.textContent = activeBoard ? activeBoard.name : "";
  }

  renderFrames() {
    const layer = this.els.framesLayer;
    const frames = this.engine.getLiveFrames();
    const existing = new Map();
    for (const el of [...layer.children]) existing.set(el.dataset.id, el);
    const keep = new Set();
    const tourFid = this.engine.ui.focusFrameId;
    const colorFocus = this.engine.getColorFilterFocus();
    const colorFilter = colorFocus ? colorFocus.colorFilter : "";
    for (const f of frames) {
      keep.add(f.id);
      let el = existing.get(f.id);
      if (!el) {
        el = document.createElement("div");
        el.className = "group-frame";
        el.dataset.id = f.id;
        const head = document.createElement("div");
        head.className = "frame-head";
        const title = document.createElement("span");
        title.className = "frame-title";
        title.title = "雙擊或按右邊編輯按鈕改名改色";
        title.addEventListener("dblclick", (e) => { e.stopPropagation(); if (this.handlers.onEditFrame) this.handlers.onEditFrame(f.id); });
        const acts = document.createElement("span");
        acts.className = "frame-actions";
        const lockBtn = document.createElement("button");
        lockBtn.type = "button";
        lockBtn.className = "frame-ico-btn frame-lock-btn";
        lockBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const cur = this.engine.getBoard().frames[f.id];
          if (cur) this.engine.updateFrame(f.id, { locked: !cur.locked }, true);
        });
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "frame-ico-btn frame-edit-btn";
        editBtn.setAttribute("aria-label", "設定分區框");
        editBtn.appendChild(makeIcon("edit", 13));
        editBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          if (this.handlers.onEditFrame) this.handlers.onEditFrame(f.id);
        });
        acts.append(lockBtn, editBtn);
        head.append(title, acts);
        el.appendChild(head);
        for (const dir of ["nw", "ne", "sw", "se"]) {
          const hd = document.createElement("div");
          hd.className = "frame-resize-handle";
          hd.dataset.dir = dir;
          hd.setAttribute("aria-hidden", "true");
          el.appendChild(hd);
        }
        layer.appendChild(el);
      }
      el.style.transform = "translate3d(" + f.x + "px," + f.y + "px,0)";
      el.style.width = f.w + "px";
      el.style.height = f.h + "px";
      const fColor = f.color || "slate";
      applyColorAttr(el, fColor);
      el.dataset.locked = f.locked ? "true" : "false";
      el.classList.toggle("tour-active", Boolean(tourFid && tourFid === f.id));
      el.classList.toggle("filter-dim", Boolean(colorFocus && !matchesColorFilter(fColor, colorFilter) && !colorFocus.frameIds.has(f.id)));
      el.querySelector(".frame-title").textContent = f.title;
      const lockBtn = el.querySelector(".frame-lock-btn");
      const lk = f.locked ? "lock" : "unlock";
      if (lockBtn.dataset.ico !== lk) {
        lockBtn.dataset.ico = lk;
        lockBtn.setAttribute("aria-label", f.locked ? "解鎖分區框" : "鎖定分區框");
        lockBtn.replaceChildren(makeIcon(lk, 13));
      }
    }
    for (const [id, el] of existing.entries()) { if (!keep.has(id)) el.remove(); }
  }

  renderNodes() {
    const layer = this.els.nodesLayer;
    const nodes = this.engine.getLiveNodes();
    this.els.emptyHint.classList.toggle("hidden", nodes.length > 0);
    const focusSet = this.engine.getFocusSet();
    const colorFocus = this.engine.getColorFilterFocus();
    const stageRect = this.els.stage.getBoundingClientRect();
    const vp = this.engine.getBoard().viewport || { x: 0, y: 0, scale: 1 };
    const now = Date.now();
    const isStudy = this.engine.ui.sceneMode === "study";
    const existing = new Map();
    for (const el of [...layer.children]) existing.set(el.dataset.id, el);
    const keep = new Set();

    for (const n of nodes) {
      if (this.engine.ui.unreadOnly && n.mastery !== "red" && !(n.srs && n.srs.hc)) continue;
      keep.add(n.id);
      let card = existing.get(n.id);
      if (!card) {
        card = document.createElement("article");
        card.className = "node-card";
        card.dataset.id = n.id;
        const metaTop = document.createElement("div");
        metaTop.className = "node-meta-top";
        const ico = document.createElement("span");
        ico.className = "node-type-ico";
        const badge = document.createElement("span");
        badge.className = "title-badge hidden";
        const pinIco = document.createElement("span");
        pinIco.className = "node-pin-ico hidden";
        pinIco.title = "已固定位置";
        pinIco.appendChild(makeIcon("pin", 13));
        const spacer = document.createElement("span");
        spacer.className = "node-meta-spacer";
        const plus = document.createElement("button");
        plus.type = "button";
        plus.className = "node-plus-btn";
        plus.dataset.action = "stack-add";
        plus.setAttribute("aria-label", "疊加檔案到此節點");
        plus.appendChild(makeIcon("plus", 14));
        plus.addEventListener("click", (e) => { e.stopPropagation(); this.handlers.onStackAdd(n.id); });
        metaTop.append(ico, badge, pinIco, spacer, plus);
        const ttl = document.createElement("div");
        ttl.className = "node-title";
        const prev = document.createElement("div");
        prev.className = "node-preview";
        const foot = document.createElement("div");
        foot.className = "node-foot";
        const mPill = document.createElement("span");
        mPill.className = "mastery-pill";
        const mDot = document.createElement("span");
        mDot.className = "mastery-dot";
        const mTxt = document.createElement("span");
        mTxt.className = "mastery-txt";
        mPill.append(mDot, mTxt);
        const hcPill = document.createElement("span");
        hcPill.className = "hc-pill hidden";
        hcPill.textContent = "HC";
        hcPill.title = "高自信錯題（最優先溫習）";
        const srsPill = document.createElement("span");
        srsPill.className = "srs-pill hidden";
        const pill = document.createElement("span");
        pill.className = "stack-pill";
        foot.append(mPill, hcPill, srsPill, pill);
        card.append(metaTop, ttl, prev, foot);
        layer.appendChild(card);
      }

      const srs = sanitizeSrsState(n.srs);
      const isHc = Boolean(srs && srs.hc);
      card.style.transform = "translate(" + n.x + "px," + n.y + "px)";
      card.dataset.mastery = n.mastery || "none";
      card.dataset.pinned = n.pinned ? "true" : "false";
      card.dataset.hc = isHc ? "true" : "false";
      applyColorAttr(card, n.color || "");
      const cnt = (n.items || []).length;
      card.dataset.stack = cnt >= 2 ? "multi" : "single";
      card.classList.toggle("selected", this.engine.ui.selectedNodeIds.has(n.id));
      card.classList.toggle("active", this.engine.ui.activeNodeId === n.id);
      card.classList.toggle("connect-src", this.engine.ui.connectFromId === n.id);
      const inFocus = !focusSet || focusSet.has(n.id);
      const inColorMatch = !colorFocus || colorFocus.matchNodeIds.has(n.id);
      const inColorNeighbor = Boolean(colorFocus && colorFocus.neighborNodeIds.has(n.id));
      const isDimmed = !inFocus || (!inColorMatch && !inColorNeighbor);
      const isNeighbor = !isDimmed && Boolean(colorFocus) && !inColorMatch && inColorNeighbor;
      card.classList.toggle("dimmed", isDimmed);
      card.classList.toggle("filter-neighbor", isNeighbor);

      const first = (n.items && n.items[0]) || { type: "text", text: "" };
      const icoBox = card.querySelector(".node-type-ico");
      if (icoBox.dataset.ico !== first.type) {
        icoBox.dataset.ico = first.type;
        icoBox.replaceChildren(makeIcon(first.type === "photo" ? "photo" : first.type === "pdf" ? "pdf" : "text", 14));
      }
      const split = splitTitleBadge(n.title);
      const badgeEl = card.querySelector(".title-badge");
      badgeEl.textContent = split.badge;
      badgeEl.classList.toggle("hidden", !split.badge);
      card.querySelector(".node-pin-ico").classList.toggle("hidden", !n.pinned);
      const shownTitle = split.cleanTitle || n.title;
      const ttlEl = card.querySelector(".node-title");
      if (ttlEl.textContent !== shownTitle) ttlEl.textContent = shownTitle;

      const prev = card.querySelector(".node-preview");
      const sx = n.x * vp.scale + vp.x;
      const sy = n.y * vp.scale + vp.y;
      const inView = sx > -320 && sy > -240 && sx < stageRect.width + 320 && sy < stageRect.height + 240;
      const photoItem = (n.items || []).find((x) => x.type === "photo" && (x.blobId || x.cloudUrl));
      if (photoItem && inView) {
        const key = photoItem.blobId || photoItem.cloudUrl;
        if (prev.dataset.mediaKey !== key) {
          prev.dataset.mediaKey = key;
          prev.replaceChildren();
          const img = document.createElement("img");
          img.className = "node-thumb";
          img.alt = photoItem.name || "筆記相片";
          prev.appendChild(img);
          this.resolveMediaUrl(photoItem).then((u) => { if (u) img.src = u; });
        }
      } else {
        prev.dataset.mediaKey = "";
        const rawTxt = String(first.text || "").trim() || (first.name || "");
        const shown = this.engine.ui.selfTestMask ? rawTxt.replace(/\{\{[^}]+\}\}/g, "[遮罩]") : rawTxt.replace(/\{\{([^}]+)\}\}/g, "$1");
        if (prev.textContent !== shown || prev.querySelector("img")) prev.textContent = shown;
      }

      const metaTxt = n.mastery === "red" ? "未熟" : n.mastery === "yellow" ? "溫習中" : n.mastery === "green" ? "已熟" : "";
      const foot = card.querySelector(".node-foot");
      card.querySelector(".mastery-txt").textContent = metaTxt;
      const hcPill = card.querySelector(".hc-pill");
      if (hcPill) hcPill.classList.toggle("hidden", !isHc);
      const srsPill = card.querySelector(".srs-pill");
      let srsTxt = "";
      if (isStudy && srs && srs.reps > 0) {
        const isDue = srs.due <= now;
        srsTxt = isDue ? "到期" : formatDueBrief(srs, now);
        srsPill.classList.toggle("is-due", isDue);
      }
      if (srsPill) {
        srsPill.textContent = srsTxt;
        srsPill.classList.toggle("hidden", !srsTxt);
      }
      const pill = card.querySelector(".stack-pill");
      pill.textContent = cnt >= 2 ? "×" + cnt : "";
      pill.classList.toggle("hidden", cnt < 2);
      foot.classList.toggle("hidden", !metaTxt && !isHc && !srsTxt && cnt < 2);
    }

    for (const [id, el] of existing.entries()) { if (!keep.has(id)) el.remove(); }
  }

  renderEdges() {
    const svg = this.els.edgesLayer;
    const lblSvg = this.els.edgeLabelsLayer;
    const b = this.engine.getBoard();
    const edges = this.engine.getLiveEdges(b);
    const focusSet = this.engine.getFocusSet();
    const colorFocus = this.engine.getColorFilterFocus();
    const existing = new Map();
    for (const el of [...svg.children]) existing.set(el.dataset.id, el);
    const existingLabels = new Map();
    for (const el of [...lblSvg.children]) existingLabels.set(el.dataset.id, el);
    const keep = new Set();
    const pendingLabels = [];
    const liveNodes = this.engine.getLiveNodes(b);
    const pairBuckets = new Map();
    for (const ed of edges) {
      const pk = ed.from < ed.to ? (ed.from + "|" + ed.to) : (ed.to + "|" + ed.from);
      if (!pairBuckets.has(pk)) pairBuckets.set(pk, []);
      pairBuckets.get(pk).push(ed.id);
    }
    let detourSlot = 0;
    const activeId = this.engine.ui.activeNodeId;
    const selIds = this.engine.ui.selectedNodeIds;

    for (const e of edges) {
      const a = b.nodes[e.from];
      const z = b.nodes[e.to];
      if (!a || !z) continue;
      if (this.engine.ui.unreadOnly && ((a.mastery !== "red" && !(a.srs && a.srs.hc)) || (z.mastery !== "red" && !(z.srs && z.srs.hc)))) continue;
      keep.add(e.id);
      let g = existing.get(e.id);
      if (!g) {
        g = document.createElementNS(SVG_NS, "g");
        g.setAttribute("class", "edge-group");
        g.dataset.id = e.id;
        const hit = document.createElementNS(SVG_NS, "path");
        hit.setAttribute("class", "edge-hit");
        const line = document.createElementNS(SVG_NS, "path");
        line.setAttribute("class", "edge-line");
        const arrEnd = document.createElementNS(SVG_NS, "path");
        arrEnd.setAttribute("class", "edge-line edge-arrow-end");
        const arrStart = document.createElementNS(SVG_NS, "path");
        arrStart.setAttribute("class", "edge-line edge-arrow-start");
        g.append(hit, line, arrEnd, arrStart);
        hit.addEventListener("dblclick", (ev) => { ev.stopPropagation(); this.handlers.onEditEdge(e.id); });
        svg.appendChild(g);
      }
      let lg = existingLabels.get(e.id);
      if (!lg) {
        lg = document.createElementNS(SVG_NS, "g");
        lg.setAttribute("class", "edge-label-g");
        lg.dataset.id = e.id;
        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("class", "edge-label-bg");
        rect.setAttribute("rx", "12");
        const txt = document.createElementNS(SVG_NS, "text");
        txt.setAttribute("class", "edge-label-txt");
        lg.append(rect, txt);
        lg.addEventListener("click", (ev) => { ev.stopPropagation(); this.handlers.onEditEdge(e.id); });
        lblSvg.appendChild(lg);
      }
      const ep = sanitizeEdgeProps(e);
      const pk = e.from < e.to ? (e.from + "|" + e.to) : (e.to + "|" + e.from);
      const bucket = pairBuckets.get(pk) || [e.id];
      const bIdx = bucket.indexOf(e.id);
      const pairOffset = bucket.length > 1 ? (bIdx - (bucket.length - 1) / 2) * 24 : 0;
      const geo = computeEdgeGeometry(a, z, ep.style, { obstacles: liveNodes, pairOffset, detourSlot });
      if (geo.detoured) detourSlot++;
      const isFocusedByFocus = Boolean(focusSet && focusSet.has(e.from) && focusSet.has(e.to));
      const isFocusedByColor = Boolean(colorFocus && colorFocus.edgeIds.has(e.id));
      const hasFocus = Boolean(focusSet || colorFocus);
      const isFocusedEdge = hasFocus && (!focusSet || isFocusedByFocus) && (!colorFocus || isFocusedByColor);
      const dimmed = hasFocus && !isFocusedEdge;
      const isRelated = !dimmed && (
        isFocusedEdge ||
        (Boolean(activeId) && (e.from === activeId || e.to === activeId)) ||
        (Boolean(selIds && selIds.size) && (selIds.has(e.from) || selIds.has(e.to)))
      );
      g.setAttribute("class", "edge-group" + (isRelated ? " is-related" : ""));
      applyColorAttr(g, ep.color);
      g.dataset.dash = ep.dash;
      applyColorAttr(lg, ep.color);
      lg.dataset.dash = ep.dash;
      lg.classList.toggle("dimmed", dimmed);
      lg.classList.toggle("is-focused", isFocusedEdge);
      lg.classList.toggle("is-related", isRelated);
      g.querySelector(".edge-hit").setAttribute("d", geo.d);
      const lineEl = g.querySelector(".edge-line");
      lineEl.setAttribute("d", geo.d);
      lineEl.dataset.dash = ep.dash;
      applyColorAttr(lineEl, ep.color);
      lineEl.classList.toggle("dimmed", dimmed);
      const arrEnd = g.querySelector(".edge-arrow-end");
      const showEnd = ep.arrow === "end" || ep.arrow === "both";
      arrEnd.classList.toggle("hidden", !showEnd);
      arrEnd.classList.toggle("dimmed", dimmed);
      applyColorAttr(arrEnd, ep.color);
      if (showEnd) arrEnd.setAttribute("d", arrowPathD(geo.x2, geo.y2, geo.endAngle));
      const arrStart = g.querySelector(".edge-arrow-start");
      const showStart = ep.arrow === "both";
      arrStart.classList.toggle("hidden", !showStart);
      arrStart.classList.toggle("dimmed", dimmed);
      applyColorAttr(arrStart, ep.color);
      if (showStart) arrStart.setAttribute("d", arrowPathD(geo.x1, geo.y1, geo.startAngle));
      const hasLabel = Boolean(e.label && e.label.trim());
      const shownLabel = hasLabel ? e.label.trim() : "+";
      const w = hasLabel ? estimateEdgeLabelWidth(shownLabel) : 24;
      lg.classList.toggle("is-empty-lbl", !hasLabel);
      pendingLabels.push({ lg, mx: geo.mx, my: geo.my, w, hasLabel, shownLabel, color: ep.color });
    }

    pendingLabels.sort((a, z) => (z.hasLabel ? 1 : 0) - (a.hasLabel ? 1 : 0) || a.mx - z.mx || a.my - z.my);
    const placed = [];
    const yOffsets = [0, 28, -28, 56, -56, 84, -84, 112, -112];
    for (const item of pendingLabels) {
      let cy = item.my;
      for (const dy of yOffsets) {
        const candY = item.my + dy;
        const hitLabel = placed.some((p) => Math.abs(item.mx - p.mx) < (item.w + p.w) / 2 + 6 && Math.abs(candY - p.cy) < 26);
        const hitNode = liveNodes.some((n) => {
          const nw = Number(n.w) || NODE_LAYOUT_W, nh = Math.max(NODE_LAYOUT_H, Number(n.h) || NODE_LAYOUT_H);
          return (item.mx + item.w / 2 > n.x - 4) && (item.mx - item.w / 2 < n.x + nw + 4) && (candY + 13 > n.y - 4) && (candY - 13 < n.y + nh + 4);
        });
        const hit = hitLabel || hitNode;
        if (!hit) { cy = candY; break; }
      }
      placed.push({ mx: item.mx, cy, w: item.w });
      const rect = item.lg.querySelector(".edge-label-bg");
      rect.setAttribute("x", String((item.mx - item.w / 2).toFixed(1)));
      rect.setAttribute("y", String((cy - 12).toFixed(1)));
      rect.setAttribute("width", String(item.w));
      rect.setAttribute("height", "24");
      applyColorAttr(rect, item.color);
      rect.classList.toggle("is-badge", item.hasLabel);
      const txt = item.lg.querySelector(".edge-label-txt");
      txt.setAttribute("x", String(item.mx.toFixed(1)));
      txt.setAttribute("y", String(cy.toFixed(1)));
      txt.classList.toggle("is-badge", item.hasLabel);
      txt.classList.toggle("is-empty", !item.hasLabel);
      txt.textContent = item.shownLabel;
    }
    for (const [id, el] of existing.entries()) { if (!keep.has(id)) el.remove(); }
    for (const [id, el] of existingLabels.entries()) { if (!keep.has(id)) el.remove(); }
  }

  renderMinimap() {
    const canvas = this.els.minimapCanvas;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cssW = canvas.clientWidth || 162;
    const cssH = canvas.clientHeight || 108;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const nodes = this.engine.getLiveNodes();
    if (!nodes.length) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + (n.w || NODE_LAYOUT_W)); maxY = Math.max(maxY, n.y + (n.h || NODE_LAYOUT_H));
    }
    minX -= 120; minY -= 120; maxX += 120; maxY += 120;
    const scale = Math.min(cssW / Math.max(1, maxX - minX), cssH / Math.max(1, maxY - minY));
    this.minimapBounds = { minX, minY, scale };
    const mmColorFocus = this.engine.getColorFilterFocus();
    for (const n of nodes) {
      ctx.globalAlpha = !mmColorFocus ? 1 : (mmColorFocus.matchNodeIds.has(n.id) ? 1 : (mmColorFocus.neighborNodeIds.has(n.id) ? 0.65 : 0.16));
      ctx.fillStyle = n.mastery === "red" ? "#d64545" : n.mastery === "yellow" ? "#c9971c" : n.mastery === "green" ? "#2d935c" : "#6c7a76";
      ctx.fillRect((n.x - minX) * scale, (n.y - minY) * scale, Math.max(5, (n.w || NODE_LAYOUT_W) * scale), Math.max(4, (n.h || NODE_LAYOUT_H) * scale));
    }
    ctx.globalAlpha = 1;
    const vp = this.engine.getBoard().viewport || { x: 0, y: 0, scale: 1 };
    const st = this.els.stage.getBoundingClientRect();
    const vx = (-vp.x / vp.scale - minX) * scale;
    const vy = (-vp.y / vp.scale - minY) * scale;
    const vw = (st.width / vp.scale) * scale;
    const vh = (st.height / vp.scale) * scale;
    const isDark = document.documentElement.dataset.theme === "dark";
    ctx.fillStyle = isDark ? "rgba(91, 196, 158, 0.16)" : "rgba(47, 111, 94, 0.14)";
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeStyle = isDark ? "rgba(18, 22, 28, 0.85)" : "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = 4.2;
    ctx.strokeRect(vx, vy, vw, vh);
    ctx.strokeStyle = isDark ? "#6be0b6" : "#1f594a";
    ctx.lineWidth = 2.4;
    ctx.strokeRect(vx, vy, vw, vh);
  }

  buildTtsBar(textGetter, opts = {}) {
    const bar = document.createElement("div");
    bar.className = "tts-bar";
    const langSeg = document.createElement("div");
    langSeg.className = "tts-lang-seg";
    const langBtns = [];
    const syncLangBtns = () => {
      const cur = TTS_LANGS.includes(this.engine.ui.ttsLang) ? this.engine.ui.ttsLang : "zh-HK";
      for (const b of langBtns) b.classList.toggle("active", b.dataset.lang === cur);
    };
    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "chip-btn";
    setBtnContent(playBtn, "play", "朗讀");
    const statusLine = document.createElement("div");
    statusLine.className = "tts-status-line hidden";
    let isLocalSpeaking = false;
    const resetLocal = () => {
      isLocalSpeaking = false;
      playBtn.classList.remove("active");
      setBtnContent(playBtn, "play", "朗讀");
      statusLine.classList.add("hidden");
      statusLine.textContent = "";
    };
    for (const lang of TTS_LANGS) {
      const lb = document.createElement("button");
      lb.type = "button";
      lb.className = "tts-lang-btn";
      lb.dataset.lang = lang;
      lb.textContent = TTS_LABELS[lang] || lang;
      lb.addEventListener("click", () => {
        this.engine.ui.ttsLang = lang;
        try { localStorage.setItem("notes_tts_lang", lang); } catch (_) {}
        this.stopSpeech();
        syncLangBtns();
      });
      langBtns.push(lb);
      langSeg.appendChild(lb);
    }
    syncLangBtns();
    const supported = this.speech.isSupported();
    if (!supported) {
      playBtn.disabled = true;
      playBtn.title = "此瀏覽器唔支援朗讀";
    }
    playBtn.addEventListener("click", () => {
      if (isLocalSpeaking) { this.stopSpeech(); return; }
      this.stopSpeech();
      const curLang = TTS_LANGS.includes(this.engine.ui.ttsLang) ? this.engine.ui.ttsLang : "zh-HK";
      const maskCloze = typeof opts.maskCloze === "function" ? opts.maskCloze() : Boolean(opts.maskCloze);
      const raw = String(textGetter() || "");
      const chunks = splitSpeechSentences(raw, { lang: curLang, maskCloze });
      if (!chunks.length) {
        statusLine.textContent = "暫無可朗讀文字";
        statusLine.classList.remove("hidden");
        return;
      }
      this.activeTtsReset = resetLocal;
      isLocalSpeaking = true;
      playBtn.classList.add("active");
      setBtnContent(playBtn, "stop", "停止");
      statusLine.classList.remove("hidden");
      this.speech.speak(raw, {
        lang: curLang,
        maskCloze,
        onState: (st) => {
          if (st.unsupported) {
            resetLocal();
            statusLine.textContent = "此瀏覽器唔支援語音朗讀";
            statusLine.classList.remove("hidden");
            return;
          }
          if (!st.speaking) {
            if (this.activeTtsReset === resetLocal) this.activeTtsReset = null;
            resetLocal();
            return;
          }
          const line = chunks[st.index] || "";
          statusLine.textContent = "[" + (st.index + 1) + "/" + st.total + "] " + line;
        }
      });
    });
    bar.append(langSeg, playBtn);
    const wrap = document.createElement("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "6px";
    wrap.append(bar, statusLine);
    return wrap;
  }

  buildPhotoOccludeBlock(node, item, opts = {}) {
    const box = document.createElement("div");
    box.style.display = "flex";
    box.style.flexDirection = "column";
    box.style.gap = "7px";
    const masks = Array.isArray(item.masks) ? item.masks : [];
    const mState = this.getMaskState(item.id);
    const studyMode = Boolean(opts.studyMode);
    const maskEls = [];

    const tb = document.createElement("div");
    tb.className = "img-mask-toolbar";

    const wrap = document.createElement("div");
    wrap.className = "img-occlude-wrap";
    const img = document.createElement("img");
    img.alt = item.name || "手寫筆記相片";
    wrap.appendChild(img);
    this.resolveMediaUrl(item).then((u) => { if (u) img.src = u; });

    const stepBtn = document.createElement("button");
    stepBtn.type = "button";
    stepBtn.className = "tour-btn";
    const syncMaskUI = () => {
      for (let i = 0; i < maskEls.length; i++) {
        const entry = maskEls[i];
        const rev = mState.revealed.has(entry.id);
        const isTarget = mState.stepMode && !rev && i === mState.stepIdx;
        entry.el.classList.toggle("revealed", rev);
        entry.el.classList.toggle("active-target", isTarget);
        const lbl = entry.el.querySelector(".mask-idx-lbl");
        if (lbl) lbl.textContent = rev ? "" : String(i + 1);
      }
      stepBtn.textContent = mState.stepMode && mState.revealed.size < masks.length ? ("揭開 #" + (mState.stepIdx + 1)) : "逐格測";
    };

    if (masks.length > 0) {
      const hideAllBtn = document.createElement("button");
      hideAllBtn.type = "button";
      hideAllBtn.className = "tour-btn";
      hideAllBtn.textContent = "全遮";
      hideAllBtn.addEventListener("click", () => {
        mState.revealed.clear();
        mState.stepIdx = 0;
        mState.stepMode = false;
        syncMaskUI();
      });
      stepBtn.addEventListener("click", () => {
        if (!mState.stepMode || mState.revealed.size >= masks.length) {
          mState.revealed.clear();
          mState.stepIdx = 0;
          mState.stepMode = true;
          syncMaskUI();
          return;
        }
        const cur = masks[mState.stepIdx];
        if (cur) mState.revealed.add(cur.id);
        let next = -1;
        for (let i = 0; i < masks.length; i++) {
          if (!mState.revealed.has(masks[i].id)) { next = i; break; }
        }
        if (next === -1) { mState.stepMode = false; mState.stepIdx = 0; }
        else { mState.stepIdx = next; }
        syncMaskUI();
      });
      const peekBtn = document.createElement("button");
      peekBtn.type = "button";
      peekBtn.className = "tour-btn";
      peekBtn.title = "撳住暫時透視底部原圖";
      peekBtn.appendChild(makeIcon("eye", 14));
      const peekSp = document.createElement("span");
      peekSp.textContent = " 提示眼";
      peekBtn.appendChild(peekSp);
      const endPeek = () => wrap.classList.remove("peek-active");
      peekBtn.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        wrap.classList.add("peek-active");
        try { peekBtn.setPointerCapture(ev.pointerId); } catch (_) {}
      });
      peekBtn.addEventListener("pointerup", endPeek);
      peekBtn.addEventListener("pointercancel", endPeek);
      peekBtn.addEventListener("lostpointercapture", endPeek);
      peekBtn.addEventListener("keydown", (ev) => {
        if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); wrap.classList.toggle("peek-active"); }
      });
      const showAllBtn = document.createElement("button");
      showAllBtn.type = "button";
      showAllBtn.className = "tour-btn";
      showAllBtn.textContent = "全開";
      showAllBtn.addEventListener("click", () => {
        for (const m of masks) mState.revealed.add(m.id);
        mState.stepMode = false;
        syncMaskUI();
      });
      tb.append(hideAllBtn, stepBtn, peekBtn, showAllBtn);
    }

    if (!studyMode) {
      const drawBtn = document.createElement("button");
      drawBtn.type = "button";
      drawBtn.className = "chip-btn" + (this.drawMaskItemId === item.id ? " active" : "");
      setBtnContent(drawBtn, "box", this.drawMaskItemId === item.id ? "拖拉畫框中" : "畫遮罩");
      drawBtn.addEventListener("click", () => {
        this.drawMaskItemId = this.drawMaskItemId === item.id ? null : item.id;
        if (this.drawMaskItemId) this.expandedItemIds.add(item.id);
        this.renderDrawer();
      });
      tb.appendChild(drawBtn);
    }

    for (let i = 0; i < masks.length; i++) {
      const mk = masks[i];
      const rectEl = document.createElement("div");
      rectEl.className = "img-mask-rect";
      rectEl.style.left = (mk.x * 100) + "%";
      rectEl.style.top = (mk.y * 100) + "%";
      rectEl.style.width = (mk.w * 100) + "%";
      rectEl.style.height = (mk.h * 100) + "%";
      const idxLbl = document.createElement("span");
      idxLbl.className = "mask-idx-lbl";
      rectEl.appendChild(idxLbl);
      rectEl.addEventListener("click", (e) => {
        e.stopPropagation();
        if (mState.revealed.has(mk.id)) mState.revealed.delete(mk.id);
        else mState.revealed.add(mk.id);
        if (mState.stepMode && i === mState.stepIdx && mState.revealed.has(mk.id)) {
          const next = masks.findIndex((m) => !mState.revealed.has(m.id));
          if (next === -1) { mState.stepMode = false; mState.stepIdx = 0; }
          else { mState.stepIdx = next; }
        }
        syncMaskUI();
      });
      if (!studyMode && !this.engine.ui.selfTestMask) {
        const rx = document.createElement("button");
        rx.type = "button";
        rx.className = "img-mask-x";
        rx.textContent = "x";
        rx.addEventListener("click", (e) => {
          e.stopPropagation();
          mState.revealed.delete(mk.id);
          this.engine.removeImageMask(node.id, item.id, mk.id);
        });
        rectEl.appendChild(rx);
      }
      maskEls.push({ id: mk.id, el: rectEl });
      wrap.appendChild(rectEl);
    }
    syncMaskUI();

    if (!studyMode && this.drawMaskItemId === item.id) {
      let startPt = null;
      let previewEl = null;
      const clearPreview = () => {
        if (previewEl) { previewEl.remove(); previewEl = null; }
        startPt = null;
      };
      const toUnitRect = (pt, clientX, clientY) => {
        const r = wrap.getBoundingClientRect();
        const ex = Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
        const ey = Math.max(0, Math.min(1, (clientY - r.top) / Math.max(1, r.height)));
        return { x: Math.min(pt.x, ex), y: Math.min(pt.y, ey), w: Math.abs(ex - pt.x), h: Math.abs(ey - pt.y) };
      };
      wrap.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".img-mask-rect")) return;
        e.preventDefault();
        const r = wrap.getBoundingClientRect();
        startPt = {
          pid: e.pointerId,
          x: Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))),
          y: Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)))
        };
        previewEl = document.createElement("div");
        previewEl.className = "img-mask-preview";
        wrap.appendChild(previewEl);
        try { wrap.setPointerCapture(e.pointerId); } catch (_) {}
      });
      wrap.addEventListener("pointermove", (e) => {
        if (!startPt || startPt.pid !== e.pointerId || !previewEl) return;
        const rect = toUnitRect(startPt, e.clientX, e.clientY);
        previewEl.style.left = (rect.x * 100) + "%";
        previewEl.style.top = (rect.y * 100) + "%";
        previewEl.style.width = (rect.w * 100) + "%";
        previewEl.style.height = (rect.h * 100) + "%";
      });
      wrap.addEventListener("pointerup", (e) => {
        if (!startPt || startPt.pid !== e.pointerId) return;
        const rect = toUnitRect(startPt, e.clientX, e.clientY);
        clearPreview();
        if (rect.w >= 0.04 && rect.h >= 0.03) this.engine.addImageMask(node.id, item.id, rect);
      });
      wrap.addEventListener("pointercancel", (e) => {
        if (!startPt || startPt.pid !== e.pointerId) return;
        clearPreview();
      });
    }

    if (tb.children.length > 0) box.appendChild(tb);
    box.appendChild(wrap);
    return box;
  }

  buildHqaSection(node, opts = {}) {
    const studyMode = Boolean(opts.studyMode);
    const hqas = sanitizeHqas(node.hqas);
    if (studyMode && !hqas.length) return null;
    const key = (studyMode ? "study:" : "edit:") + node.id;
    const isOpen = studyMode ? Boolean(opts.defaultOpen || this.expandedHqaIds.has(key)) : this.expandedHqaIds.has(key);
    const sec = document.createElement("section");
    sec.className = "hqa-section" + (isOpen ? "" : " collapsed");
    const head = document.createElement("div");
    head.className = "hqa-head";
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "hqa-title-btn";
    toggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    const chev = makeIcon(isOpen ? "chevronDown" : "chevronRight", 15);
    const lbl = document.createElement("span");
    lbl.textContent = "HQ&A 問答 (" + hqas.length + ")";
    toggleBtn.append(chev, lbl);
    toggleBtn.addEventListener("click", () => {
      const openNow = sec.classList.contains("collapsed");
      if (openNow) this.expandedHqaIds.add(key);
      else this.expandedHqaIds.delete(key);
      sec.classList.toggle("collapsed", !openNow);
      toggleBtn.setAttribute("aria-expanded", openNow ? "true" : "false");
      toggleBtn.replaceChildren(makeIcon(openNow ? "chevronDown" : "chevronRight", 15), lbl);
    });
    head.appendChild(toggleBtn);

    if (!studyMode) {
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "tour-btn";
      addBtn.textContent = "+ 問答";
      addBtn.addEventListener("click", () => {
        const entry = this.engine.addHqa(node.id, "", "");
        if (entry) { this.expandedHqaIds.add(key); this.renderDrawer(); }
      });
      head.appendChild(addBtn);
    }

    const body = document.createElement("div");
    body.className = "hqa-body";
    for (const hq of hqas) {
      const row = document.createElement("div");
      row.className = "hqa-item";
      if (studyMode) {
        const qDiv = document.createElement("div");
        qDiv.className = "hqa-q-txt";
        qDiv.textContent = "Q: " + (hq.q || "(無問題文字)");
        const aDiv = document.createElement("div");
        aDiv.className = "hqa-a-txt" + (opts.revealAnswers ? "" : " hidden");
        aDiv.textContent = String(hq.a || "").replace(/\{\{([^}]+)\}\}/g, "$1");
        const aBtn = document.createElement("button");
        aBtn.type = "button";
        aBtn.className = "hqa-a-toggle";
        aBtn.textContent = opts.revealAnswers ? "收起答案" : "睇答案";
        aBtn.addEventListener("click", () => {
          const show = aDiv.classList.contains("hidden");
          aDiv.classList.toggle("hidden", !show);
          aBtn.textContent = show ? "收起答案" : "睇答案";
        });
        row.append(qDiv, aBtn, aDiv);
      } else {
        const top = document.createElement("div");
        top.className = "hqa-item-row";
        const qInp = document.createElement("input");
        qInp.className = "hqa-q-inp";
        qInp.value = hq.q;
        qInp.placeholder = "問題（例如：借代同借喻點分？）";
        let qSnap = false;
        qInp.addEventListener("focus", () => { qSnap = false; });
        qInp.addEventListener("input", () => {
          const rec = !qSnap;
          qSnap = true;
          this.engine.updateHqa(node.id, hq.id, { q: qInp.value }, rec);
        });
        qInp.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); qInp.blur(); }
        });
        const del = document.createElement("button");
        del.type = "button";
        del.className = "frame-del-btn";
        del.setAttribute("aria-label", "刪除問答");
        del.appendChild(makeIcon("trash", 14));
        del.addEventListener("click", () => this.engine.deleteHqa(node.id, hq.id));
        top.append(qInp, del);
        const aInp = document.createElement("textarea");
        aInp.className = "hqa-a-inp";
        aInp.value = hq.a;
        aInp.placeholder = "精簡答案...";
        let aSnap = false;
        aInp.addEventListener("focus", () => { aSnap = false; });
        aInp.addEventListener("input", () => {
          const rec = !aSnap;
          aSnap = true;
          this.engine.updateHqa(node.id, hq.id, { a: aInp.value }, rec);
        });
        row.append(top, aInp);
      }
      body.appendChild(row);
    }
    sec.append(head, body);
    return sec;
  }

  renderDrawer() {
    const drawer = this.els.detailDrawer;
    const nid = this.engine.ui.activeNodeId;
    const b = this.engine.getBoard();
    const node = nid && b && b.nodes[nid];
    if (!node || node.deletedAt) {
      this.lastDrawerNodeId = null;
      drawer.classList.add("hidden");
      drawer.replaceChildren();
      return;
    }
    if (this.lastDrawerNodeId !== node.id) {
      this.lastDrawerNodeId = node.id;
      this.colorWheelOpen = false;
      this.expandedItemIds.clear();
      if (node.items && node.items[0]) this.expandedItemIds.add(node.items[0].id);
    }
    drawer.classList.remove("hidden");
    drawer.replaceChildren();

    const head = document.createElement("div");
    head.className = "drawer-head";
    const topRow = document.createElement("div");
    topRow.className = "drawer-row";
    const titleInp = document.createElement("input");
    titleInp.className = "drawer-title-inp";
    titleInp.value = node.title;
    titleInp.setAttribute("aria-label", "節點標題");
    let titleSnap = false;
    const commitTitle = () => {
      const board = this.engine.getBoard();
      const cur = board && board.nodes && board.nodes[node.id];
      if (!cur || cur.deletedAt) return;
      cur.title = String(titleInp.value || "").slice(0, 48);
      cur.updatedAt = Date.now();
      this.engine.touchBoard(board);
      this.engine.emit("item");
    };
    titleInp.addEventListener("focus", () => { titleSnap = false; });
    titleInp.addEventListener("input", () => {
      if (!titleSnap) { this.engine.pushHistory(); titleSnap = true; }
      commitTitle();
    });
    titleInp.addEventListener("change", commitTitle);
    titleInp.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); titleInp.blur(); }
    });
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "icon-btn";
    closeBtn.setAttribute("aria-label", "關閉詳情");
    closeBtn.appendChild(makeIcon("close", 17));
    closeBtn.addEventListener("click", () => { this.stopSpeech(); this.engine.ui.activeNodeId = null; this.renderAll(); });
    topRow.append(titleInp, closeBtn);

    const ctrlRow = document.createElement("div");
    ctrlRow.className = "drawer-row";
    for (const [key, lbl] of [["none", "未標"], ["red", "紅未熟"], ["yellow", "黃溫習"], ["green", "綠已熟"]]) {
      const mb = document.createElement("button");
      mb.type = "button";
      mb.className = "mastery-btn" + (node.mastery === key ? " on-" + key : "");
      mb.textContent = lbl;
      mb.addEventListener("click", () => this.engine.updateNode(node.id, { mastery: key }));
      ctrlRow.appendChild(mb);
    }
    const pinBtn = document.createElement("button");
    pinBtn.type = "button";
    pinBtn.className = "chip-btn" + (node.pinned ? " active" : "");
    pinBtn.title = "固定位置後，自動整理唔會搬走呢張卡";
    setBtnContent(pinBtn, "pin", node.pinned ? "已固定" : "固定");
    pinBtn.addEventListener("click", () => this.engine.updateNode(node.id, { pinned: !node.pinned }));
    const focusBtn = document.createElement("button");
    focusBtn.type = "button";
    focusBtn.className = "chip-btn" + (this.engine.ui.focusNodeId === node.id ? " active" : "");
    setBtnContent(focusBtn, "focus", "專注");
    focusBtn.addEventListener("click", () => {
      this.engine.ui.focusFrameId = null;
      this.engine.ui.focusNodeId = this.engine.ui.focusNodeId === node.id ? null : node.id;
      this.renderAll();
    });
    const addStackBtn = document.createElement("button");
    addStackBtn.type = "button";
    addStackBtn.className = "chip-btn";
    setBtnContent(addStackBtn, "plus", "疊檔");
    addStackBtn.addEventListener("click", () => this.handlers.onStackAdd(node.id));
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "icon-btn";
    delBtn.setAttribute("aria-label", "刪除節點");
    delBtn.appendChild(makeIcon("trash", 16));
    delBtn.addEventListener("click", () => { this.stopSpeech(); this.engine.deleteNodes([node.id]); });
    ctrlRow.append(pinBtn, focusBtn, addStackBtn, delBtn);

    const nodeFilterKey = node.color || "none";
    const isFilteringThis = this.engine.ui.colorFilter === nodeFilterKey;
    const onlyColorBtn = document.createElement("button");
    onlyColorBtn.type = "button";
    onlyColorBtn.className = "color-tool-btn" + (isFilteringThis ? " active" : "");
    onlyColorBtn.setAttribute("aria-pressed", isFilteringThis ? "true" : "false");
    onlyColorBtn.title = isFilteringThis ? "恢復顯示全部顏色" : ("只睇「" + formatColorLabel(node.color) + "」卡片");
    onlyColorBtn.textContent = isFilteringThis ? "顯示全部" : "只睇此色";
    onlyColorBtn.addEventListener("click", () => {
      if (this.handlers.onToggleColorFilter) {
        this.handlers.onToggleColorFilter(nodeFilterKey);
      } else {
        this.engine.ui.colorFilter = isFilteringThis ? "" : nodeFilterKey;
        this.renderAll();
      }
    });
    const previewLiveCard = (val) => {
      const cardEl = [...this.els.nodesLayer.children].find((el) => el.dataset.id === node.id);
      if (cardEl) applyColorAttr(cardEl, val);
    };
    const colorRow = buildColorPicker({
      value: node.color || "",
      allowClear: true,
      clearLabel: "預設",
      open: this.colorWheelOpen,
      extraTools: [onlyColorBtn],
      onToggleWheel: (isOpen) => { this.colorWheelOpen = isOpen; },
      onCancel: () => previewLiveCard(node.color || ""),
      onChange: (val, commit) => {
        if (commit) this.engine.updateNode(node.id, { color: val }, true);
        else previewLiveCard(val);
      }
    });

    const srs = sanitizeSrsState(node.srs);
    const isHc = Boolean(srs && srs.hc);
    const srsStrip = document.createElement("div");
    srsStrip.className = "drawer-srs-strip";
    const srsMeta = document.createElement("span");
    const now = Date.now();
    if (srs && srs.reps > 0) {
      srsMeta.textContent = "S " + srs.s.toFixed(1) + "d · D " + srs.d.toFixed(1) + " · 忘 " + srs.lapses + " · " + formatDueBrief(srs, now);
    } else {
      srsMeta.textContent = "FSRS-6：尚未溫習";
    }
    const hcBtn = document.createElement("button");
    hcBtn.type = "button";
    hcBtn.className = "hc-toggle-btn" + (isHc ? " active" : "");
    hcBtn.title = "高自信答錯標記（排在溫習最前）";
    hcBtn.textContent = isHc ? "已標 HC" : "標 HC 錯題";
    hcBtn.addEventListener("click", () => this.engine.toggleNodeHc(node.id));
    srsStrip.append(srsMeta, hcBtn);

    const ttsBar = this.buildTtsBar(() => {
      const board = this.engine.getBoard();
      const cur = board && board.nodes[node.id];
      if (!cur) return "";
      return [cur.title, ...(cur.items || []).map((x) => x.text || "")].join("。");
    }, { maskCloze: () => this.engine.ui.selfTestMask });

    head.append(topRow, ctrlRow, colorRow, srsStrip, ttsBar);

    const body = document.createElement("div");
    body.className = "drawer-body";
    const items = node.items || [];
    const useAccordion = items.length >= 2;

    for (const item of items) {
      const isExpanded = !useAccordion || this.drawMaskItemId === item.id || this.expandedItemIds.has(item.id);
      const sc = document.createElement("section");
      sc.className = "stack-card" + (isExpanded ? "" : " collapsed");
      const sh = document.createElement("div");
      sh.className = "stack-card-head";
      if (useAccordion) {
        const accBtn = document.createElement("button");
        accBtn.type = "button";
        accBtn.className = "stack-acc-toggle";
        accBtn.setAttribute("aria-expanded", isExpanded ? "true" : "false");
        accBtn.setAttribute("aria-label", isExpanded ? "收合此份筆記" : "展開此份筆記");
        accBtn.appendChild(makeIcon(isExpanded ? "chevronDown" : "chevronRight", 15));
        accBtn.addEventListener("click", () => {
          const openNow = !this.expandedItemIds.has(item.id);
          if (openNow) this.expandedItemIds.add(item.id);
          else this.expandedItemIds.delete(item.id);
          sc.classList.toggle("collapsed", !openNow);
          accBtn.setAttribute("aria-expanded", openNow ? "true" : "false");
          accBtn.setAttribute("aria-label", openNow ? "收合此份筆記" : "展開此份筆記");
          accBtn.replaceChildren(makeIcon(openNow ? "chevronDown" : "chevronRight", 15));
        });
        sh.appendChild(accBtn);
      }
      sh.appendChild(makeIcon(item.type === "photo" ? "photo" : item.type === "pdf" ? "pdf" : "text", 15));
      const nameInp = document.createElement("input");
      nameInp.className = "stack-name-inp";
      nameInp.value = item.name;
      let nameSnap = false;
      nameInp.addEventListener("focus", () => { nameSnap = false; });
      nameInp.addEventListener("input", () => {
        const rec = !nameSnap;
        nameSnap = true;
        this.engine.updateItem(node.id, item.id, { name: nameInp.value }, rec);
      });
      nameInp.addEventListener("change", () => this.engine.updateItem(node.id, item.id, { name: nameInp.value }, false));
      nameInp.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); nameInp.blur(); }
      });
      sh.appendChild(nameInp);
      if (items.length > 1) {
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "frame-del-btn";
        rm.setAttribute("aria-label", "移除此檔案");
        rm.appendChild(makeIcon("trash", 14));
        rm.addEventListener("click", () => this.engine.deleteItem(node.id, item.id));
        sh.appendChild(rm);
      }
      sc.appendChild(sh);

      const accBody = document.createElement("div");
      accBody.className = "stack-acc-body";
      if (item.type === "photo") {
        accBody.appendChild(this.buildPhotoOccludeBlock(node, item, { studyMode: false }));
      } else if (item.type === "pdf" || item.type === "word") {
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "chip-btn";
        setBtnContent(openBtn, "pdf", "開啟原檔");
        openBtn.addEventListener("click", async () => {
          try {
            const u = await this.resolveMediaUrl(item);
            if (!u) {
              setBtnContent(openBtn, "pdf", "此裝置無原檔");
              openBtn.title = "原檔僅存於原上傳裝置";
              setTimeout(() => setBtnContent(openBtn, "pdf", "開啟原檔"), 2400);
              return;
            }
            if (/^blob:/i.test(u) || /^https:\/\//i.test(u)) window.open(u, "_blank", "noopener,noreferrer");
          } catch (_) {
            setBtnContent(openBtn, "pdf", "開啟失敗");
            setTimeout(() => setBtnContent(openBtn, "pdf", "開啟原檔"), 2400);
          }
        });
        accBody.appendChild(openBtn);
      }

      if (this.engine.ui.selfTestMask) {
        const cb = document.createElement("div");
        cb.className = "cloze-box";
        const parts = String(item.text || "").split(/(\{\{[^}]+\}\})/g);
        for (const p of parts) {
          if (p.startsWith("{{") && p.endsWith("}}")) {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "cloze-chip";
            btn.textContent = p.slice(2, -2);
            btn.addEventListener("click", () => btn.classList.toggle("revealed"));
            cb.appendChild(btn);
          } else if (p) {
            cb.appendChild(document.createTextNode(p));
          }
        }
        accBody.appendChild(cb);
      } else {
        const ta = document.createElement("textarea");
        ta.className = "note-textarea";
        ta.value = item.text || "";
        ta.placeholder = "輸入筆記（用 {{關鍵詞}} 建立自測遮罩）";
        ta.addEventListener("input", () => this.engine.updateItem(node.id, item.id, { text: ta.value }, false));
        accBody.appendChild(ta);
      }
      sc.appendChild(accBody);
      body.appendChild(sc);
    }

    const hqaSec = this.buildHqaSection(node, { studyMode: false });
    if (hqaSec) body.appendChild(hqaSec);
    drawer.append(head, body);
  }
}
