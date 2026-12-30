import { getBlob } from './idb.js?v=v7';
import { SEMANTIC_COLORS, NODE_LAYOUT_W, NODE_LAYOUT_H, sanitizeCloudUrl, sanitizeEdgeProps, estimateEdgeLabelWidth, splitTitleBadge } from './data.js?v=v7';

const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_PATHS = {
  menu: [["line", { x1: 3, y1: 6, x2: 21, y2: 6 }], ["line", { x1: 3, y1: 12, x2: 21, y2: 12 }], ["line", { x1: 3, y1: 18, x2: 21, y2: 18 }]],
  undo: [["path", { d: "M3 7v6h6" }], ["path", { d: "M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" }]],
  redo: [["path", { d: "M21 7v6h-6" }], ["path", { d: "M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" }]],
  magnet: [["path", { d: "m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" }]],
  box: [["rect", { x: 3, y: 3, width: 18, height: 18, rx: 2, "stroke-dasharray": "4 3" }]],
  filter: [["polygon", { points: "22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" }]],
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
  sliders: [["line", { x1: 4, y1: 6, x2: 20, y2: 6 }], ["line", { x1: 4, y1: 12, x2: 20, y2: 12 }], ["line", { x1: 4, y1: 18, x2: 20, y2: 18 }], ["circle", { cx: 8, cy: 6, r: 2 }], ["circle", { cx: 16, cy: 12, r: 2 }], ["circle", { cx: 10, cy: 18, r: 2 }]],
  ai: [["path", { d: "M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z" }]]
};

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

const COLOR_LABELS = { slate: '岩灰', blue: '靛藍', purple: '煙紫', rose: '莓紅', amber: '琥珀', sage: '苔綠' };

function computeEdgeGeometry(a, z, style) {
  const aw = NODE_LAYOUT_W, ah = Math.max(NODE_LAYOUT_H, Number(a.h) || NODE_LAYOUT_H);
  const zw = NODE_LAYOUT_W, zh = Math.max(NODE_LAYOUT_H, Number(z.h) || NODE_LAYOUT_H);
  const acx = a.x + aw / 2, acy = a.y + ah / 2;
  const zcx = z.x + zw / 2, zcy = z.y + zh / 2;
  const dx = zcx - acx, dy = zcy - acy;
  let x1, y1, x2, y2, dir;
  if (Math.abs(dx) >= Math.abs(dy) * 0.85) {
    dir = "h";
    if (dx >= 0) { x1 = a.x + aw; y1 = acy; x2 = z.x; y2 = zcy; }
    else { x1 = a.x; y1 = acy; x2 = z.x + zw; y2 = zcy; }
  } else {
    dir = "v";
    if (dy >= 0) { x1 = acx; y1 = a.y + ah; x2 = zcx; y2 = z.y; }
    else { x1 = acx; y1 = a.y; x2 = zcx; y2 = z.y + zh; }
  }
  let d, mx, my, endAngle, startAngle;
  if (style === "straight") {
    d = "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " L " + x2.toFixed(1) + " " + y2.toFixed(1);
    mx = (x1 + x2) / 2; my = (y1 + y2) / 2;
    endAngle = Math.atan2(y2 - y1, x2 - x1);
    startAngle = Math.atan2(y1 - y2, x1 - x2);
  } else if (style === "elbow") {
    if (dir === "h") {
      const midX = (x1 + x2) / 2;
      d = "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " L " + midX.toFixed(1) + " " + y1.toFixed(1) + " L " + midX.toFixed(1) + " " + y2.toFixed(1) + " L " + x2.toFixed(1) + " " + y2.toFixed(1);
      mx = midX; my = (y1 + y2) / 2;
      endAngle = x2 >= midX ? 0 : Math.PI;
      startAngle = x1 >= midX ? 0 : Math.PI;
    } else {
      const midY = (y1 + y2) / 2;
      d = "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " L " + x1.toFixed(1) + " " + midY.toFixed(1) + " L " + x2.toFixed(1) + " " + midY.toFixed(1) + " L " + x2.toFixed(1) + " " + y2.toFixed(1);
      mx = (x1 + x2) / 2; my = midY;
      endAngle = y2 >= midY ? Math.PI / 2 : -Math.PI / 2;
      startAngle = y1 >= midY ? Math.PI / 2 : -Math.PI / 2;
    }
  } else {
    if (dir === "h") {
      const sign = dx >= 0 ? 1 : -1;
      const off = Math.max(44, Math.abs(x2 - x1) * 0.48);
      const c1x = x1 + sign * off, c1y = y1;
      const c2x = x2 - sign * off, c2y = y2;
      d = "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " C " + c1x.toFixed(1) + " " + c1y.toFixed(1) + ", " + c2x.toFixed(1) + " " + c2y.toFixed(1) + ", " + x2.toFixed(1) + " " + y2.toFixed(1);
      mx = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
      my = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;
      endAngle = Math.atan2(y2 - c2y, x2 - c2x);
      startAngle = Math.atan2(y1 - c1y, x1 - c1x);
    } else {
      const sign = dy >= 0 ? 1 : -1;
      const off = Math.max(44, Math.abs(y2 - y1) * 0.48);
      const c1x = x1, c1y = y1 + sign * off;
      const c2x = x2, c2y = y2 - sign * off;
      d = "M " + x1.toFixed(1) + " " + y1.toFixed(1) + " C " + c1x.toFixed(1) + " " + c1y.toFixed(1) + ", " + c2x.toFixed(1) + " " + c2y.toFixed(1) + ", " + x2.toFixed(1) + " " + y2.toFixed(1);
      mx = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
      my = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;
      endAngle = Math.atan2(y2 - c2y, x2 - c2x);
      startAngle = Math.atan2(y1 - c1y, x1 - c1x);
    }
  }
  return { d, x1, y1, x2, y2, mx, my, endAngle, startAngle };
}

function arrowPathD(x, y, angle, size = 9) {
  const a1 = angle + Math.PI - 0.48;
  const a2 = angle + Math.PI + 0.48;
  return "M " + (x + Math.cos(a1) * size).toFixed(1) + " " + (y + Math.sin(a1) * size).toFixed(1) +
         " L " + x.toFixed(1) + " " + y.toFixed(1) +
         " L " + (x + Math.cos(a2) * size).toFixed(1) + " " + (y + Math.sin(a2) * size).toFixed(1);
}

export class WhiteboardView {
  constructor(engine, els, handlers) {
    this.engine = engine;
    this.els = els;
    this.handlers = handlers;
    this.blobUrlCache = new Map();
    this.drawMaskItemId = null;
    this.expandedItemIds = new Set();
    this.lastDrawerNodeId = null;
  }

  expandItem(itemId) {
    if (itemId) this.expandedItemIds.add(itemId);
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
      el.dataset.color = f.color || "slate";
      el.dataset.locked = f.locked ? "true" : "false";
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
    const stageRect = this.els.stage.getBoundingClientRect();
    const vp = this.engine.getBoard().viewport || { x: 0, y: 0, scale: 1 };
    const existing = new Map();
    for (const el of [...layer.children]) existing.set(el.dataset.id, el);
    const keep = new Set();

    for (const n of nodes) {
      if (this.engine.ui.unreadOnly && n.mastery !== "red") continue;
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
        const pill = document.createElement("span");
        pill.className = "stack-pill";
        foot.append(mPill, pill);
        card.append(metaTop, ttl, prev, foot);
        layer.appendChild(card);
      }

      card.style.transform = "translate(" + n.x + "px," + n.y + "px)";
      card.dataset.mastery = n.mastery || "none";
      card.dataset.pinned = n.pinned ? "true" : "false";
      if (n.color) card.dataset.color = n.color; else card.removeAttribute("data-color");
      const cnt = (n.items || []).length;
      card.dataset.stack = cnt >= 2 ? "multi" : "single";
      card.classList.toggle("selected", this.engine.ui.selectedNodeIds.has(n.id));
      card.classList.toggle("active", this.engine.ui.activeNodeId === n.id);
      card.classList.toggle("connect-src", this.engine.ui.connectFromId === n.id);
      card.classList.toggle("dimmed", Boolean(focusSet && !focusSet.has(n.id)));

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
      const pill = card.querySelector(".stack-pill");
      pill.textContent = cnt >= 2 ? "×" + cnt : "";
      pill.classList.toggle("hidden", cnt < 2);
      foot.classList.toggle("hidden", !metaTxt && cnt < 2);
    }

    for (const [id, el] of existing.entries()) { if (!keep.has(id)) el.remove(); }
  }

  renderEdges() {
    const svg = this.els.edgesLayer;
    const lblSvg = this.els.edgeLabelsLayer;
    const b = this.engine.getBoard();
    const edges = this.engine.getLiveEdges(b);
    const focusSet = this.engine.getFocusSet();
    const existing = new Map();
    for (const el of [...svg.children]) existing.set(el.dataset.id, el);
    const existingLabels = new Map();
    for (const el of [...lblSvg.children]) existingLabels.set(el.dataset.id, el);
    const keep = new Set();
    const pendingLabels = [];

    for (const e of edges) {
      const a = b.nodes[e.from];
      const z = b.nodes[e.to];
      if (!a || !z) continue;
      if (this.engine.ui.unreadOnly && (a.mastery !== "red" || z.mastery !== "red")) continue;
      keep.add(e.id);
      let g = existing.get(e.id);
      if (!g) {
        g = document.createElementNS(SVG_NS, "g");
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
      const geo = computeEdgeGeometry(a, z, ep.style);
      const isFocusedEdge = Boolean(focusSet && focusSet.has(e.from) && focusSet.has(e.to));
      const dimmed = Boolean(focusSet && !isFocusedEdge);
      g.dataset.color = ep.color;
      lg.dataset.color = ep.color;
      lg.classList.toggle("dimmed", dimmed);
      lg.classList.toggle("is-focused", isFocusedEdge);

      g.querySelector(".edge-hit").setAttribute("d", geo.d);
      const lineEl = g.querySelector(".edge-line");
      lineEl.setAttribute("d", geo.d);
      lineEl.dataset.dash = ep.dash;
      lineEl.dataset.color = ep.color;
      lineEl.classList.toggle("dimmed", dimmed);

      const arrEnd = g.querySelector(".edge-arrow-end");
      const showEnd = ep.arrow === "end" || ep.arrow === "both";
      arrEnd.classList.toggle("hidden", !showEnd);
      arrEnd.classList.toggle("dimmed", dimmed);
      arrEnd.dataset.color = ep.color;
      if (showEnd) arrEnd.setAttribute("d", arrowPathD(geo.x2, geo.y2, geo.endAngle));

      const arrStart = g.querySelector(".edge-arrow-start");
      const showStart = ep.arrow === "both";
      arrStart.classList.toggle("hidden", !showStart);
      arrStart.classList.toggle("dimmed", dimmed);
      arrStart.dataset.color = ep.color;
      if (showStart) arrStart.setAttribute("d", arrowPathD(geo.x1, geo.y1, geo.startAngle));

      const hasLabel = Boolean(e.label && e.label.trim());
      const shownLabel = hasLabel ? e.label.trim() : "+";
      const w = hasLabel ? estimateEdgeLabelWidth(shownLabel) : 24;
      pendingLabels.push({ lg, mx: geo.mx, my: geo.my, w, hasLabel, shownLabel, color: ep.color });
    }

    pendingLabels.sort((a, z) => (z.hasLabel ? 1 : 0) - (a.hasLabel ? 1 : 0) || a.mx - z.mx || a.my - z.my);
    const placed = [];
    const yOffsets = [0, 28, -28, 56, -56, 84, -84, 112, -112];
    for (const item of pendingLabels) {
      let cy = item.my;
      for (const dy of yOffsets) {
        const candY = item.my + dy;
        const hit = placed.some((p) => Math.abs(item.mx - p.mx) < (item.w + p.w) / 2 + 6 && Math.abs(candY - p.cy) < 26);
        if (!hit) { cy = candY; break; }
      }
      placed.push({ mx: item.mx, cy, w: item.w });
      const rect = item.lg.querySelector(".edge-label-bg");
      rect.setAttribute("x", String((item.mx - item.w / 2).toFixed(1)));
      rect.setAttribute("y", String((cy - 12).toFixed(1)));
      rect.setAttribute("width", String(item.w));
      rect.setAttribute("height", "24");
      rect.dataset.color = item.color;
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
    for (const n of nodes) {
      ctx.fillStyle = n.mastery === "red" ? "#d64545" : n.mastery === "yellow" ? "#c9971c" : n.mastery === "green" ? "#2d935c" : "#6c7a76";
      ctx.fillRect((n.x - minX) * scale, (n.y - minY) * scale, Math.max(5, (n.w || NODE_LAYOUT_W) * scale), Math.max(4, (n.h || NODE_LAYOUT_H) * scale));
    }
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
    closeBtn.addEventListener("click", () => { this.engine.ui.activeNodeId = null; this.renderAll(); });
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
    delBtn.addEventListener("click", () => this.engine.deleteNodes([node.id]));
    ctrlRow.append(pinBtn, focusBtn, addStackBtn, delBtn);

    const colorRow = document.createElement("div");
    colorRow.className = "color-swatch-row";
    const clrBtn = document.createElement("button");
    clrBtn.type = "button";
    clrBtn.className = "color-swatch is-clear" + (!node.color ? " active" : "");
    clrBtn.textContent = "預設";
    clrBtn.addEventListener("click", () => this.engine.updateNode(node.id, { color: "" }));
    colorRow.appendChild(clrBtn);
    for (const c of SEMANTIC_COLORS) {
      const sw = document.createElement("button");
      sw.type = "button";
      sw.className = "color-swatch" + (node.color === c ? " active" : "");
      sw.dataset.color = c;
      sw.setAttribute("aria-label", "節點顏色 " + COLOR_LABELS[c]);
      sw.addEventListener("click", () => this.engine.updateNode(node.id, { color: c }));
      colorRow.appendChild(sw);
    }
    head.append(topRow, ctrlRow, colorRow);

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
        const drawRow = document.createElement("div");
        drawRow.className = "drawer-row";
        const drawBtn = document.createElement("button");
        drawBtn.type = "button";
        drawBtn.className = "chip-btn" + (this.drawMaskItemId === item.id ? " active" : "");
        setBtnContent(drawBtn, "box", this.drawMaskItemId === item.id ? "拖拉畫遮罩中" : "畫圖片遮罩");
        drawBtn.addEventListener("click", () => {
          this.drawMaskItemId = this.drawMaskItemId === item.id ? null : item.id;
          if (this.drawMaskItemId) this.expandedItemIds.add(item.id);
          this.renderDrawer();
        });
        drawRow.appendChild(drawBtn);
        accBody.appendChild(drawRow);

        const wrap = document.createElement("div");
        wrap.className = "img-occlude-wrap";
        const img = document.createElement("img");
        img.alt = item.name || "手寫筆記相片";
        wrap.appendChild(img);
        this.resolveMediaUrl(item).then((u) => { if (u) img.src = u; });

        for (const mk of (item.masks || [])) {
          const box = document.createElement("div");
          box.className = "img-mask-rect";
          box.style.left = (mk.x * 100) + "%";
          box.style.top = (mk.y * 100) + "%";
          box.style.width = (mk.w * 100) + "%";
          box.style.height = (mk.h * 100) + "%";
          box.addEventListener("click", (e) => { e.stopPropagation(); box.classList.toggle("revealed"); });
          if (!this.engine.ui.selfTestMask) {
            const rx = document.createElement("button");
            rx.type = "button";
            rx.className = "img-mask-x";
            rx.textContent = "x";
            rx.addEventListener("click", (e) => { e.stopPropagation(); this.engine.removeImageMask(node.id, item.id, mk.id); });
            box.appendChild(rx);
          }
          wrap.appendChild(box);
        }

        if (this.drawMaskItemId === item.id) {
          let startPt = null;
          wrap.addEventListener("pointerdown", (e) => {
            if (e.target.closest(".img-mask-rect")) return;
            const r = wrap.getBoundingClientRect();
            startPt = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
          });
          wrap.addEventListener("pointerup", (e) => {
            if (!startPt) return;
            const r = wrap.getBoundingClientRect();
            const ex = (e.clientX - r.left) / r.width;
            const ey = (e.clientY - r.top) / r.height;
            const rect = {
              x: Math.min(startPt.x, ex), y: Math.min(startPt.y, ey),
              w: Math.abs(ex - startPt.x), h: Math.abs(ey - startPt.y)
            };
            startPt = null;
            if (rect.w >= 0.04 && rect.h >= 0.03) this.engine.addImageMask(node.id, item.id, rect);
          });
        }
        accBody.appendChild(wrap);
      } else if (item.type === "pdf" || item.type === "word") {
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "chip-btn";
        setBtnContent(openBtn, "pdf", "開啟原檔");
        openBtn.addEventListener("click", async () => {
          const u = await this.resolveMediaUrl(item);
          if (u && (/^blob:/i.test(u) || /^https:\/\//i.test(u))) window.open(u, "_blank", "noopener,noreferrer");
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
    drawer.append(head, body);
  }
}
