import { getBlob } from './idb.js?v=v2';
import { sanitizeCloudUrl } from './data.js?v=v2';

const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_PATHS = {
  menu: [["line", { x1: 3, y1: 6, x2: 21, y2: 6 }], ["line", { x1: 3, y1: 12, x2: 21, y2: 12 }], ["line", { x1: 3, y1: 18, x2: 21, y2: 18 }]],
  undo: [["path", { d: "M3 7v6h6" }], ["path", { d: "M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" }]],
  redo: [["path", { d: "M21 7v6h-6" }], ["path", { d: "M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" }]],
  magnet: [["path", { d: "m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" }]],
  box: [["rect", { x: 3, y: 3, width: 18, height: 18, rx: 2, "stroke-dasharray": "4 3" }]],
  filter: [["polygon", { points: "22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" }]],
  eyeOff: [["path", { d: "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" }], ["line", { x1: 1, y1: 1, x2: 23, y2: 23 }]],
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
  focus: [["circle", { cx: 12, cy: 12, r: 3 }], ["path", { d: "M12 2v3M12 19v3M2 12h3M19 12h3" }]]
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

export class WhiteboardView {
  constructor(engine, els, handlers) {
    this.engine = engine;
    this.els = els;
    this.handlers = handlers;
    this.blobUrlCache = new Map();
    this.drawMaskItemId = null;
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
      if (f) el.style.transform = "translate3d(" + f.x + "px," + f.y + "px,0)";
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
      let btn = existing.get(b.id);
      if (!btn) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.className = "board-item";
        btn.dataset.id = b.id;
        const nameSp = document.createElement("span");
        nameSp.className = "board-name";
        const cntSp = document.createElement("span");
        cntSp.className = "board-cnt";
        btn.append(nameSp, cntSp);
        btn.addEventListener("click", () => this.handlers.onSelectBoard(b.id));
        list.appendChild(btn);
      }
      btn.classList.toggle("active", b.id === activeId);
      btn.querySelector(".board-name").textContent = b.name;
      btn.querySelector(".board-cnt").textContent = String(this.engine.getLiveNodes(b).length);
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
        const del = document.createElement("button");
        del.type = "button";
        del.className = "frame-del-btn";
        del.setAttribute("aria-label", "刪除分區框");
        del.appendChild(makeIcon("close", 14));
        del.addEventListener("click", (e) => { e.stopPropagation(); this.engine.deleteFrame(f.id); });
        head.append(title, del);
        el.appendChild(head);
        layer.appendChild(el);
      }
      el.style.transform = "translate3d(" + f.x + "px," + f.y + "px,0)";
      el.style.width = f.w + "px";
      el.style.height = f.h + "px";
      el.querySelector(".frame-title").textContent = f.title;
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
        const head = document.createElement("div");
        head.className = "node-head";
        const ico = document.createElement("span");
        ico.className = "node-type-ico";
        const ttl = document.createElement("span");
        ttl.className = "node-title";
        const plus = document.createElement("button");
        plus.type = "button";
        plus.className = "node-plus-btn";
        plus.dataset.action = "stack-add";
        plus.setAttribute("aria-label", "疊加檔案到此節點");
        plus.appendChild(makeIcon("plus", 15));
        plus.addEventListener("click", (e) => { e.stopPropagation(); this.handlers.onStackAdd(n.id); });
        head.append(ico, ttl, plus);
        const prev = document.createElement("div");
        prev.className = "node-preview";
        const foot = document.createElement("div");
        foot.className = "node-foot";
        const metaL = document.createElement("span");
        metaL.className = "node-meta-l";
        const pill = document.createElement("span");
        pill.className = "stack-pill";
        foot.append(metaL, pill);
        card.append(head, prev, foot);
        layer.appendChild(card);
      }

      card.style.transform = "translate3d(" + n.x + "px," + n.y + "px,0)";
      card.dataset.mastery = n.mastery || "none";
      card.dataset.stack = (n.items && n.items.length >= 2) ? "multi" : "single";
      card.classList.toggle("selected", this.engine.ui.selectedNodeIds.has(n.id));
      card.classList.toggle("active", this.engine.ui.activeNodeId === n.id);
      card.classList.toggle("connect-src", this.engine.ui.connectFromId === n.id);
      card.classList.toggle("dimmed", Boolean(focusSet && !focusSet.has(n.id)));

      const first = (n.items && n.items[0]) || { type: "text", text: "" };
      const icoBox = card.querySelector(".node-type-ico");
      if (icoBox.dataset.ico !== first.type) {
        icoBox.dataset.ico = first.type;
        icoBox.replaceChildren(makeIcon(first.type === "photo" ? "photo" : first.type === "pdf" ? "pdf" : "text", 15));
      }
      card.querySelector(".node-title").textContent = n.title;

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

      const cnt = (n.items || []).length;
      const pill = card.querySelector(".stack-pill");
      pill.textContent = cnt >= 2 ? cnt + " 份疊檔" : (first.type || "text").toUpperCase();
      card.querySelector(".node-meta-l").textContent = n.mastery === "red" ? "未熟" : n.mastery === "yellow" ? "溫習中" : n.mastery === "green" ? "已熟" : "";
    }

    for (const [id, el] of existing.entries()) { if (!keep.has(id)) el.remove(); }
  }

  renderEdges() {
    const svg = this.els.edgesLayer;
    const b = this.engine.getBoard();
    const edges = this.engine.getLiveEdges(b);
    const focusSet = this.engine.getFocusSet();
    const existing = new Map();
    for (const el of [...svg.children]) existing.set(el.dataset.id, el);
    const keep = new Set();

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
        const lg = document.createElementNS(SVG_NS, "g");
        lg.setAttribute("class", "edge-label-g");
        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("class", "edge-label-bg");
        rect.setAttribute("rx", "6");
        const txt = document.createElementNS(SVG_NS, "text");
        txt.setAttribute("class", "edge-label-txt");
        lg.append(rect, txt);
        g.append(hit, line, lg);
        const openEdit = (ev) => { ev.stopPropagation(); this.handlers.onEditEdge(e.id); };
        hit.addEventListener("dblclick", openEdit);
        lg.addEventListener("click", openEdit);
        svg.appendChild(g);
      }

      const x1 = a.x + (a.w || 220) / 2;
      const y1 = a.y + (a.h || 112) / 2;
      const x2 = z.x + (z.w || 220) / 2;
      const y2 = z.y + (z.h || 112) / 2;
      const dx = Math.max(48, Math.abs(x2 - x1) * 0.42);
      const d = "M " + x1 + " " + y1 + " C " + (x1 + dx) + " " + y1 + ", " + (x2 - dx) + " " + y2 + ", " + x2 + " " + y2;
      g.querySelector(".edge-hit").setAttribute("d", d);
      const lineEl = g.querySelector(".edge-line");
      lineEl.setAttribute("d", d);
      const dimmed = Boolean(focusSet && (!focusSet.has(e.from) || !focusSet.has(e.to)));
      lineEl.classList.toggle("dimmed", dimmed);

      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const label = e.label || "+";
      const w = Math.max(24, label.length * 13 + 14);
      const rect = g.querySelector(".edge-label-bg");
      rect.setAttribute("x", String(mx - w / 2));
      rect.setAttribute("y", String(my - 11));
      rect.setAttribute("width", String(w));
      rect.setAttribute("height", "22");
      const txt = g.querySelector(".edge-label-txt");
      txt.setAttribute("x", String(mx));
      txt.setAttribute("y", String(my));
      txt.textContent = label;
    }

    for (const [id, el] of existing.entries()) { if (!keep.has(id)) el.remove(); }
  }

  renderMinimap() {
    const canvas = this.els.minimapCanvas;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cssW = canvas.clientWidth || 156;
    const cssH = canvas.clientHeight || 104;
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
      maxX = Math.max(maxX, n.x + (n.w || 220)); maxY = Math.max(maxY, n.y + (n.h || 112));
    }
    minX -= 120; minY -= 120; maxX += 120; maxY += 120;
    const scale = Math.min(cssW / Math.max(1, maxX - minX), cssH / Math.max(1, maxY - minY));
    this.minimapBounds = { minX, minY, scale };
    for (const n of nodes) {
      ctx.fillStyle = n.mastery === "red" ? "#d64545" : n.mastery === "yellow" ? "#c9971c" : n.mastery === "green" ? "#2d935c" : "#6c7a76";
      ctx.fillRect((n.x - minX) * scale, (n.y - minY) * scale, Math.max(5, (n.w || 220) * scale), Math.max(4, (n.h || 112) * scale));
    }
    const vp = this.engine.getBoard().viewport || { x: 0, y: 0, scale: 1 };
    const st = this.els.stage.getBoundingClientRect();
    const vx = (-vp.x / vp.scale - minX) * scale;
    const vy = (-vp.y / vp.scale - minY) * scale;
    const vw = (st.width / vp.scale) * scale;
    const vh = (st.height / vp.scale) * scale;
    ctx.strokeStyle = "#2f6f5e";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, vy, vw, vh);
  }

  renderDrawer() {
    const drawer = this.els.detailDrawer;
    const nid = this.engine.ui.activeNodeId;
    const b = this.engine.getBoard();
    const node = nid && b && b.nodes[nid];
    if (!node || node.deletedAt) {
      drawer.classList.add("hidden");
      drawer.replaceChildren();
      return;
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
    titleInp.addEventListener("change", () => this.engine.updateNode(node.id, { title: titleInp.value }));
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
    ctrlRow.append(focusBtn, addStackBtn, delBtn);
    head.append(topRow, ctrlRow);

    const body = document.createElement("div");
    body.className = "drawer-body";

    for (const item of (node.items || [])) {
      const sc = document.createElement("section");
      sc.className = "stack-card";
      const sh = document.createElement("div");
      sh.className = "stack-card-head";
      sh.appendChild(makeIcon(item.type === "photo" ? "photo" : item.type === "pdf" ? "pdf" : "text", 15));
      const nameInp = document.createElement("input");
      nameInp.className = "stack-name-inp";
      nameInp.value = item.name;
      nameInp.addEventListener("change", () => this.engine.updateItem(node.id, item.id, { name: nameInp.value }, true));
      sh.appendChild(nameInp);
      if (node.items.length > 1) {
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "frame-del-btn";
        rm.setAttribute("aria-label", "移除此檔案");
        rm.appendChild(makeIcon("trash", 14));
        rm.addEventListener("click", () => this.engine.deleteItem(node.id, item.id));
        sh.appendChild(rm);
      }
      sc.appendChild(sh);

      if (item.type === "photo") {
        const drawRow = document.createElement("div");
        drawRow.className = "drawer-row";
        const drawBtn = document.createElement("button");
        drawBtn.type = "button";
        drawBtn.className = "chip-btn" + (this.drawMaskItemId === item.id ? " active" : "");
        setBtnContent(drawBtn, "box", this.drawMaskItemId === item.id ? "拖拉畫遮罩中" : "畫圖片遮罩");
        drawBtn.addEventListener("click", () => {
          this.drawMaskItemId = this.drawMaskItemId === item.id ? null : item.id;
          this.renderDrawer();
        });
        drawRow.appendChild(drawBtn);
        sc.appendChild(drawRow);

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
        sc.appendChild(wrap);
      } else if (item.type === "pdf" || item.type === "word") {
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "chip-btn";
        setBtnContent(openBtn, "pdf", "開啟原檔");
        openBtn.addEventListener("click", async () => {
          const u = await this.resolveMediaUrl(item);
          if (u && (/^blob:/i.test(u) || /^https:\/\//i.test(u))) window.open(u, "_blank", "noopener,noreferrer");
        });
        sc.appendChild(openBtn);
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
        sc.appendChild(cb);
      } else {
        const ta = document.createElement("textarea");
        ta.className = "note-textarea";
        ta.value = item.text || "";
        ta.placeholder = "輸入筆記（用 {{關鍵詞}} 建立自測遮罩）";
        ta.addEventListener("input", () => this.engine.updateItem(node.id, item.id, { text: ta.value }, false));
        sc.appendChild(ta);
      }
      body.appendChild(sc);
    }
    drawer.append(head, body);
  }
}
