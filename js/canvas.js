import { NODE_LAYOUT_W, NODE_LAYOUT_H } from './data.js?v=v14';

const DRAG_THRESHOLD = 5;
const SNAP_THRESHOLD = 10;
const MIN_SCALE = 0.2;
const DEFAULT_MAX_SCALE = 4.0;
const ZOOM_STEP = 1.1;
const WHEEL_DISCRETE_PX = 40;
const WHEEL_TRACKPAD_K = 0.008;
const ZOOM_SNAP_LO = 0.96;
const ZOOM_SNAP_HI = 1.04;

export function computeWheelZoom(deltaY, deltaMode = 0) {
  if (!deltaY || !Number.isFinite(deltaY)) return { factor: 1, discrete: false };
  const discrete = deltaMode !== 0 || Math.abs(deltaY) >= WHEEL_DISCRETE_PX;
  if (discrete) {
    return { factor: deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, discrete: true };
  }
  const raw = Math.exp(-deltaY * WHEEL_TRACKPAD_K);
  const factor = Math.max(1 / ZOOM_STEP, Math.min(ZOOM_STEP, raw));
  return { factor, discrete: false };
}

export function resolveZoomScale(baseScale, factor, minScale, maxScale, snap100 = false) {
  const safeBase = Number.isFinite(baseScale) && baseScale > 0 ? baseScale : 1;
  let next = safeBase * factor;
  if (snap100 && factor !== 1) {
    if (factor > 1 && safeBase < 0.999 && next >= ZOOM_SNAP_LO && next <= 1.15) next = 1;
    else if (factor < 1 && safeBase > 1.001 && next <= ZOOM_SNAP_HI && next >= 0.85) next = 1;
  }
  return Math.max(minScale, Math.min(maxScale, next));
}

export class CanvasController {
  constructor(engine, els, hooks = {}) {
    this.engine = engine;
    this.els = els;
    this.hooks = hooks;
    this.pointers = new Map();
    this.pinch = null;
    this.drag = null;
    this.pan = null;
    this.marquee = null;
    this.frameDrag = null;
    this.animRafId = 0;
    this.animVp = null;
    this.settleTimer = 0;
    this.inMotion = false;
    this.frameResize = null;
    this.boxSelectMode = false;
    this.blockClickUntil = 0;
    this.rafId = 0;
    this.liveRafId = 0;
    this.bindEvents();
    this.applyViewport();
  }

  getViewport() {
    const b = this.engine.getBoard();
    if (!b.viewport) b.viewport = { x: 80, y: 80, scale: 1 };
    return b.viewport;
  }

  screenToWorld(clientX, clientY) {
    const rect = this.els.stage.getBoundingClientRect();
    const vp = this.getViewport();
    return {
      x: (clientX - rect.left - vp.x) / vp.scale,
      y: (clientY - rect.top - vp.y) / vp.scale
    };
  }

  scheduleRender() {
    if (this.rafId || document.hidden) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0;
      this.applyViewport();
      if (this.hooks.onTransform) this.hooks.onTransform();
    });
  }

  scheduleLiveMove() {
    if (this.liveRafId || document.hidden) return;
    this.liveRafId = requestAnimationFrame(() => {
      this.liveRafId = 0;
      if (this.hooks.onLiveMove) this.hooks.onLiveMove();
    });
  }

  flushLiveMove() {
    if (this.liveRafId) {
      cancelAnimationFrame(this.liveRafId);
      this.liveRafId = 0;
    }
  }

  getMaxScale() {
    const rect = this.els.stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return DEFAULT_MAX_SCALE;
    const usableW = Math.max(240, rect.width * 0.86);
    const usableH = Math.max(148, (rect.height - 92) * 0.82);
    return Math.max(1.25, Math.min(DEFAULT_MAX_SCALE, Math.min(usableW / 240, usableH / 148)));
  }

  clampScale(s) {
    return Math.max(MIN_SCALE, Math.min(this.getMaxScale(), s));
  }

  cancelAnim() {
    if (this.animRafId) { cancelAnimationFrame(this.animRafId); this.animRafId = 0; }
    this.animVp = null;
  }

  markMotion() {
    if (!this.inMotion) {
      this.inMotion = true;
      this.els.world.classList.add("in-motion");
    }
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = 0;
      this.inMotion = false;
      this.els.world.classList.remove("in-motion");
      this.applyViewport(true);
    }, 120);
  }

  animateViewportTo(tx, ty, ts, dur = 190) {
    this.cancelAnim();
    const vp = this.getViewport();
    const fx = vp.x;
    const fy = vp.y;
    const fs = vp.scale;
    const targetS = this.clampScale(ts);
    if (Math.abs(tx - fx) < 0.5 && Math.abs(ty - fy) < 0.5 && Math.abs(targetS - fs) < 0.001) {
      vp.x = tx; vp.y = ty; vp.scale = targetS;
      this.applyViewport(true);
      if (this.hooks.onTransform) this.hooks.onTransform();
      return;
    }
    const start = performance.now();
    this.animVp = { tx, ty, ts: targetS };
    this.inMotion = true;
    this.els.world.classList.add("in-motion");
    if (this.settleTimer) { clearTimeout(this.settleTimer); this.settleTimer = 0; }
    const tick = (now) => {
      const rawT = Math.min(1, (now - start) / dur);
      const ease = 1 - Math.pow(1 - rawT, 3);
      vp.x = fx + (tx - fx) * ease;
      vp.y = fy + (ty - fy) * ease;
      vp.scale = fs + (targetS - fs) * ease;
      this.applyViewport(rawT >= 1);
      if (this.hooks.onTransform) this.hooks.onTransform();
      if (rawT < 1) {
        this.animRafId = requestAnimationFrame(tick);
      } else {
        this.animRafId = 0;
        this.animVp = null;
        this.markMotion();
      }
    };
    this.animRafId = requestAnimationFrame(tick);
  }

  applyViewport(forceSharp = false) {
    const vp = this.getViewport();
    const maxS = this.getMaxScale();
    if (vp.scale > maxS) vp.scale = maxS;
    if (vp.scale < MIN_SCALE) vp.scale = MIN_SCALE;
    const sharp = forceSharp || !this.inMotion;
    if (sharp) {
      this.els.world.style.transform = "translate(" + Math.round(vp.x) + "px," + Math.round(vp.y) + "px) scale(" + vp.scale.toFixed(4) + ")";
    } else {
      this.els.world.style.transform = "translate3d(" + vp.x.toFixed(1) + "px," + vp.y.toFixed(1) + "px,0) scale(" + vp.scale.toFixed(4) + ")";
    }
    if (this.els.zoomHud) this.els.zoomHud.textContent = Math.round(vp.scale * 100) + "%";
    const tier = vp.scale >= 0.85 ? "detail" : (vp.scale >= 0.36 ? "overview" : "map");
    if (this.els.stage && this.els.stage.dataset.zoomTier !== tier) this.els.stage.dataset.zoomTier = tier;
  }

  hideGuides() {
    this.els.guideH.classList.add("hidden");
    this.els.guideV.classList.add("hidden");
  }

  showGuide(axis, worldCoord) {
    const vp = this.getViewport();
    if (axis === "h") {
      this.els.guideH.style.transform = "translate3d(0," + (worldCoord * vp.scale + vp.y).toFixed(1) + "px,0)";
      this.els.guideH.classList.remove("hidden");
    } else {
      this.els.guideV.style.transform = "translate3d(" + (worldCoord * vp.scale + vp.x).toFixed(1) + "px,0,0)";
      this.els.guideV.classList.remove("hidden");
    }
  }

  cleanDrag() {
    this.pointers.clear();
    this.pinch = null;
    this.drag = null;
    this.pan = null;
    this.marquee = null;
    this.frameDrag = null;
    this.frameResize = null;
    this.els.stage.classList.remove("dragging");
    for (const el of this.els.stage.querySelectorAll(".group-frame.resizing")) el.classList.remove("resizing");
    this.els.marquee.classList.add("hidden");
    this.hideGuides();
    if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = 0; }
    this.cancelAnim();
    if (this.settleTimer) { clearTimeout(this.settleTimer); this.settleTimer = 0; }
    this.inMotion = false;
    this.els.world.classList.remove("in-motion");
    this.flushLiveMove();
  }

  zoomAt(factor, clientX, clientY, snap100 = false) {
    this.cancelAnim();
    const rect = this.els.stage.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const vp = this.getViewport();
    const nextScale = resolveZoomScale(vp.scale, factor, MIN_SCALE, this.getMaxScale(), snap100);
    if (Math.abs(nextScale - vp.scale) < 1e-6) return;
    const ratio = nextScale / vp.scale;
    vp.x = px - (px - vp.x) * ratio;
    vp.y = py - (py - vp.y) * ratio;
    vp.scale = nextScale;
    this.markMotion();
    this.scheduleRender();
  }

  zoomCenter(factor, snap100 = true) {
    const rect = this.els.stage.getBoundingClientRect();
    const px = rect.width / 2;
    const py = rect.height / 2;
    const vp = this.getViewport();
    const baseX = this.animVp ? this.animVp.tx : vp.x;
    const baseY = this.animVp ? this.animVp.ty : vp.y;
    const baseS = this.animVp ? this.animVp.ts : vp.scale;
    const nextScale = resolveZoomScale(baseS, factor, MIN_SCALE, this.getMaxScale(), snap100);
    if (Math.abs(nextScale - baseS) < 1e-6) return;
    const ratio = nextScale / baseS;
    const tx = px - (px - baseX) * ratio;
    const ty = py - (py - baseY) * ratio;
    this.animateViewportTo(tx, ty, nextScale, 160);
  }

  zoomStep(dir) {
    this.zoomCenter(dir > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, true);
  }

  fitView() {
    const nodes = this.engine.getLiveNodes();
    if (!nodes.length) {
      this.animateViewportTo(80, 80, this.clampScale(1), 200);
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + (n.w || NODE_LAYOUT_W));
      maxY = Math.max(maxY, n.y + (n.h || NODE_LAYOUT_H));
    }
    const rect = this.els.stage.getBoundingClientRect();
    const pad = 72;
    const bw = Math.max(220, maxX - minX);
    const bh = Math.max(120, maxY - minY);
    const scale = Math.max(0.35, Math.min(Math.min(this.getMaxScale(), 1.25), Math.min((rect.width - pad * 2) / bw, (rect.height - pad * 2) / bh)));
    const tx = rect.width / 2 - ((minX + maxX) / 2) * scale;
    const ty = rect.height / 2 - ((minY + maxY) / 2) * scale;
    this.animateViewportTo(tx, ty, scale, 220);
  }

  panToWorld(wx, wy, smooth = true) {
    const rect = this.els.stage.getBoundingClientRect();
    const vp = this.getViewport();
    const tx = rect.width / 2 - wx * vp.scale;
    const ty = rect.height / 2 - wy * vp.scale;
    if (smooth) {
      this.animateViewportTo(tx, ty, vp.scale, 200);
      return;
    }
    this.cancelAnim();
    vp.x = tx;
    vp.y = ty;
    this.markMotion();
    this.scheduleRender();
  }

  computeSnap(movingIds, primaryId, rawX, rawY) {
    const b = this.engine.getBoard();
    const me = b.nodes[primaryId];
    const mw = me.w || NODE_LAYOUT_W;
    const mh = me.h || NODE_LAYOUT_H;
    let snapX = rawX;
    let snapY = rawY;
    let guideX = null;
    let guideY = null;
    let bestDx = SNAP_THRESHOLD;
    let bestDy = SNAP_THRESHOLD;
    for (const o of this.engine.getLiveNodes(b)) {
      if (movingIds.has(o.id)) continue;
      const ow = o.w || NODE_LAYOUT_W;
      const oh = o.h || NODE_LAYOUT_H;
      const xPairs = [
        [rawX, o.x, o.x],
        [rawX + mw / 2, o.x + ow / 2, o.x + ow / 2],
        [rawX + mw, o.x + ow, o.x + ow]
      ];
      for (const [mVal, oVal, line] of xPairs) {
        const diff = oVal - mVal;
        if (Math.abs(diff) < bestDx) { bestDx = Math.abs(diff); snapX = rawX + diff; guideX = line; }
      }
      const yPairs = [
        [rawY, o.y, o.y],
        [rawY + mh / 2, o.y + oh / 2, o.y + oh / 2],
        [rawY + mh, o.y + oh, o.y + oh]
      ];
      for (const [mVal, oVal, line] of yPairs) {
        const diff = oVal - mVal;
        if (Math.abs(diff) < bestDy) { bestDy = Math.abs(diff); snapY = rawY + diff; guideY = line; }
      }
    }
    return { x: snapX, y: snapY, guideX, guideY };
  }

  bindEvents() {
    const st = this.els.stage;
    st.addEventListener("click", (e) => {
      if (Date.now() < this.blockClickUntil) { e.stopPropagation(); e.preventDefault(); }
    }, true);

    st.addEventListener("contextmenu", (e) => { e.preventDefault(); });
    st.addEventListener("gesturestart", (e) => { e.preventDefault(); });
    st.addEventListener("gesturechange", (e) => { e.preventDefault(); });

    st.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.cancelAnim();
      if (e.ctrlKey || e.metaKey) {
        const z = computeWheelZoom(e.deltaY, e.deltaMode);
        if (z.factor === 1) return;
        this.zoomAt(z.factor, e.clientX, e.clientY, z.discrete);
      } else {
        const vp = this.getViewport();
        vp.x -= e.deltaX;
        vp.y -= e.deltaY;
        this.markMotion();
        this.scheduleRender();
      }
    }, { passive: false });

    st.addEventListener("pointerdown", (e) => {
      if (e.button === 2) return;
      if (e.target.closest("button, input, textarea, .zoom-hud, .minimap-box, .bottom-dock, .edge-label-g")) return;
      this.cancelAnim();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 2) {
        this.drag = null; this.pan = null; this.marquee = null; this.frameDrag = null; this.frameResize = null;
        this.hideGuides();
        this.els.marquee.classList.add("hidden");
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const vp = this.getViewport();
        this.pinch = { dist, midX, midY, startScale: vp.scale, startX: vp.x, startY: vp.y };
        return;
      }

      const nodeEl = e.target.closest(".node-card");
      if (nodeEl) {
        const nodeId = nodeEl.dataset.id;
        const b = this.engine.getBoard();
        const ids = this.engine.ui.selectedNodeIds.has(nodeId) ? [...this.engine.ui.selectedNodeIds] : [nodeId];
        const starts = {};
        for (const id of ids) {
          const n = b.nodes[id];
          if (n) starts[id] = { x: n.x, y: n.y };
        }
        this.drag = {
          pointerId: e.pointerId, nodeId, ids: new Set(ids), starts,
          startX: e.clientX, startY: e.clientY, moved: false, historyPushed: false
        };
        return;
      }

      const resizeHandle = e.target.closest(".frame-resize-handle");
      if (resizeHandle) {
        const frEl = resizeHandle.closest(".group-frame");
        const frameId = frEl && frEl.dataset.id;
        const b = this.engine.getBoard();
        const f = b && b.frames[frameId];
        if (f && !f.deletedAt && !f.locked) {
          this.frameResize = {
            pointerId: e.pointerId, frameId, dir: resizeHandle.dataset.dir || "se",
            frEl, fx: f.x, fy: f.y, fw: Math.max(220, f.w || 520), fh: Math.max(140, f.h || 340),
            startX: e.clientX, startY: e.clientY, moved: false, historyPushed: false
          };
          try { st.setPointerCapture(e.pointerId); } catch (_) {}
          return;
        }
      }

      const frameHead = e.target.closest(".frame-head");
      if (frameHead) {
        const frEl = frameHead.closest(".group-frame");
        const frameId = frEl && frEl.dataset.id;
        const b = this.engine.getBoard();
        const f = b && b.frames[frameId];
        if (f && !f.deletedAt && !f.locked) {
          const moveMembers = f.moveMembers !== false;
          const memberStarts = {};
          if (moveMembers) {
            for (const n of this.engine.getLiveNodes(b)) {
              if (n.frameId === frameId) memberStarts[n.id] = { x: n.x, y: n.y };
            }
          }
          this.frameDrag = {
            pointerId: e.pointerId, frameId, fx: f.x, fy: f.y, memberStarts, moveMembers,
            startX: e.clientX, startY: e.clientY, moved: false, historyPushed: false
          };
          return;
        }
      }

      if (e.shiftKey || this.boxSelectMode) {
        const rect = st.getBoundingClientRect();
        this.marquee = { pointerId: e.pointerId, x0: e.clientX - rect.left, y0: e.clientY - rect.top, x1: e.clientX - rect.left, y1: e.clientY - rect.top };
        st.setPointerCapture(e.pointerId);
        return;
      }

      const vp = this.getViewport();
      this.pan = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, vpX: vp.x, vpY: vp.y, moved: false };
    });

    st.addEventListener("pointermove", (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pinch && this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const rect = st.getBoundingClientRect();
        const vp = this.getViewport();
        const nextScale = this.clampScale(this.pinch.startScale * (dist / this.pinch.dist));
        const ratio = nextScale / this.pinch.startScale;
        const ox = this.pinch.midX - rect.left;
        const oy = this.pinch.midY - rect.top;
        vp.scale = nextScale;
        vp.x = (midX - rect.left) - (ox - this.pinch.startX) * ratio;
        vp.y = (midY - rect.top) - (oy - this.pinch.startY) * ratio;
        this.markMotion();
        this.scheduleRender();
        return;
      }

      if (this.drag && this.drag.pointerId === e.pointerId) {
        const dxScreen = e.clientX - this.drag.startX;
        const dyScreen = e.clientY - this.drag.startY;
        if (!this.drag.moved) {
          if (Math.hypot(dxScreen, dyScreen) < DRAG_THRESHOLD) return;
          this.drag.moved = true;
          try { st.setPointerCapture(e.pointerId); } catch (_) {}
          st.classList.add("dragging");
          if (!this.drag.historyPushed) { this.engine.pushHistory(); this.drag.historyPushed = true; }
        }
        const vp = this.getViewport();
        let dxW = dxScreen / vp.scale;
        let dyW = dyScreen / vp.scale;
        const p0 = this.drag.starts[this.drag.nodeId];
        this.hideGuides();
        if (this.engine.ui.magnetOn && !e.altKey) {
          const snap = this.computeSnap(this.drag.ids, this.drag.nodeId, p0.x + dxW, p0.y + dyW);
          dxW = snap.x - p0.x;
          dyW = snap.y - p0.y;
          if (snap.guideX !== null) this.showGuide("v", snap.guideX);
          if (snap.guideY !== null) this.showGuide("h", snap.guideY);
        }
        const b = this.engine.getBoard();
        for (const id of this.drag.ids) {
          const n = b.nodes[id];
          const s = this.drag.starts[id];
          if (!n || !s) continue;
          n.x = Math.round(s.x + dxW);
          n.y = Math.round(s.y + dyW);
        }
        this.scheduleLiveMove();
        return;
      }

      if (this.frameResize && this.frameResize.pointerId === e.pointerId) {
        const fr = this.frameResize;
        const dxScreen = e.clientX - fr.startX;
        const dyScreen = e.clientY - fr.startY;
        if (!fr.moved) {
          if (Math.hypot(dxScreen, dyScreen) < DRAG_THRESHOLD) return;
          fr.moved = true;
          if (fr.frEl) fr.frEl.classList.add("resizing");
          if (!fr.historyPushed) { this.engine.pushHistory(); fr.historyPushed = true; }
        }
        const vp = this.getViewport();
        const dxW = Math.round(dxScreen / vp.scale);
        const dyW = Math.round(dyScreen / vp.scale);
        const b = this.engine.getBoard();
        const f = b && b.frames[fr.frameId];
        if (!f) return;
        const minW = 220;
        const minH = 140;
        let nx = fr.fx, ny = fr.fy, nw = fr.fw, nh = fr.fh;
        if (fr.dir.includes("e")) nw = Math.max(minW, fr.fw + dxW);
        if (fr.dir.includes("s")) nh = Math.max(minH, fr.fh + dyW);
        if (fr.dir.includes("w")) {
          const rawW = fr.fw - dxW;
          if (rawW >= minW) { nx = fr.fx + dxW; nw = rawW; }
          else { nx = fr.fx + (fr.fw - minW); nw = minW; }
        }
        if (fr.dir.includes("n")) {
          const rawH = fr.fh - dyW;
          if (rawH >= minH) { ny = fr.fy + dyW; nh = rawH; }
          else { ny = fr.fy + (fr.fh - minH); nh = minH; }
        }
        f.x = nx; f.y = ny; f.w = nw; f.h = nh;
        this.scheduleLiveMove();
        return;
      }

      if (this.frameDrag && this.frameDrag.pointerId === e.pointerId) {
        const dxScreen = e.clientX - this.frameDrag.startX;
        const dyScreen = e.clientY - this.frameDrag.startY;
        if (!this.frameDrag.moved) {
          if (Math.hypot(dxScreen, dyScreen) < DRAG_THRESHOLD) return;
          this.frameDrag.moved = true;
          try { st.setPointerCapture(e.pointerId); } catch (_) {}
          if (!this.frameDrag.historyPushed) { this.engine.pushHistory(); this.frameDrag.historyPushed = true; }
        }
        const vp = this.getViewport();
        const dxW = Math.round(dxScreen / vp.scale);
        const dyW = Math.round(dyScreen / vp.scale);
        const b = this.engine.getBoard();
        const f = b.frames[this.frameDrag.frameId];
        if (f) { f.x = this.frameDrag.fx + dxW; f.y = this.frameDrag.fy + dyW; }
        for (const [nid, s] of Object.entries(this.frameDrag.memberStarts)) {
          if (b.nodes[nid]) { b.nodes[nid].x = s.x + dxW; b.nodes[nid].y = s.y + dyW; }
        }
        this.scheduleLiveMove();
        return;
      }

      if (this.marquee && this.marquee.pointerId === e.pointerId) {
        const rect = st.getBoundingClientRect();
        this.marquee.x1 = e.clientX - rect.left;
        this.marquee.y1 = e.clientY - rect.top;
        const x = Math.min(this.marquee.x0, this.marquee.x1);
        const y = Math.min(this.marquee.y0, this.marquee.y1);
        const w = Math.abs(this.marquee.x1 - this.marquee.x0);
        const h = Math.abs(this.marquee.y1 - this.marquee.y0);
        this.els.marquee.style.transform = "translate3d(" + x + "px," + y + "px,0)";
        this.els.marquee.style.width = w + "px";
        this.els.marquee.style.height = h + "px";
        this.els.marquee.classList.remove("hidden");
        return;
      }

      if (this.pan && this.pan.pointerId === e.pointerId) {
        const dx = e.clientX - this.pan.startX;
        const dy = e.clientY - this.pan.startY;
        if (!this.pan.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD) {
          this.pan.moved = true;
          try { st.setPointerCapture(e.pointerId); } catch (_) {}
          st.classList.add("dragging");
        }
        if (this.pan.moved) {
          const vp = this.getViewport();
          vp.x = this.pan.vpX + dx;
          vp.y = this.pan.vpY + dy;
          this.markMotion();
          this.scheduleRender();
        }
      }
    });

    const endPointer = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pinch && this.pointers.size < 2) {
        this.pinch = null;
        this.blockClickUntil = Date.now() + 280;
        return;
      }
      if (this.drag && this.drag.pointerId === e.pointerId) {
        const d = this.drag;
        this.drag = null;
        this.flushLiveMove();
        st.classList.remove("dragging");
        this.hideGuides();
        if (d.moved) {
          this.blockClickUntil = Date.now() + 280;
          const posMap = {};
          const b = this.engine.getBoard();
          for (const id of d.ids) { if (b.nodes[id]) posMap[id] = { x: b.nodes[id].x, y: b.nodes[id].y }; }
          this.engine.commitNodePositions(posMap);
        } else if (this.hooks.onNodeTap) {
          this.hooks.onNodeTap(d.nodeId, e);
        }
        return;
      }
      if (this.frameResize && this.frameResize.pointerId === e.pointerId) {
        const fr = this.frameResize;
        this.frameResize = null;
        this.flushLiveMove();
        if (fr.frEl) fr.frEl.classList.remove("resizing");
        if (fr.moved) {
          this.blockClickUntil = Date.now() + 280;
          const b = this.engine.getBoard();
          const f = b && b.frames[fr.frameId];
          if (f) this.engine.updateFrame(fr.frameId, { x: f.x, y: f.y, w: f.w, h: f.h, resyncNodes: true }, false);
        }
        return;
      }
      if (this.frameDrag && this.frameDrag.pointerId === e.pointerId) {
        const fd = this.frameDrag;
        this.frameDrag = null;
        this.flushLiveMove();
        if (fd.moved) {
          this.blockClickUntil = Date.now() + 280;
          const b = this.engine.getBoard();
          const f = b && b.frames[fd.frameId];
          if (!fd.moveMembers && f) {
            this.engine.updateFrame(fd.frameId, { x: f.x, y: f.y, resyncNodes: true }, false);
          } else {
            this.engine.touchBoard();
            this.engine.emit("move");
          }
        }
        return;
      }
      if (this.marquee && this.marquee.pointerId === e.pointerId) {
        const mq = this.marquee;
        this.marquee = null;
        this.els.marquee.classList.add("hidden");
        const rect = st.getBoundingClientRect();
        const a = this.screenToWorld(rect.left + Math.min(mq.x0, mq.x1), rect.top + Math.min(mq.y0, mq.y1));
        const z = this.screenToWorld(rect.left + Math.max(mq.x0, mq.x1), rect.top + Math.max(mq.y0, mq.y1));
        this.engine.ui.selectedNodeIds.clear();
        for (const n of this.engine.getLiveNodes()) {
          const cx = n.x + (n.w || NODE_LAYOUT_W) / 2;
          const cy = n.y + (n.h || NODE_LAYOUT_H) / 2;
          if (cx >= a.x && cx <= z.x && cy >= a.y && cy <= z.y) this.engine.ui.selectedNodeIds.add(n.id);
        }
        this.blockClickUntil = Date.now() + 280;
        this.engine.emit("select");
        return;
      }
      if (this.pan && this.pan.pointerId === e.pointerId) {
        const wasMoved = this.pan.moved;
        this.pan = null;
        st.classList.remove("dragging");
        if (wasMoved) {
          this.blockClickUntil = Date.now() + 280;
        } else if (this.hooks.onStageTap) {
          this.hooks.onStageTap();
        }
      }
    };

    st.addEventListener("pointerup", endPointer);
    st.addEventListener("pointercancel", (e) => {
      this.pointers.delete(e.pointerId);
      if (this.drag && this.drag.pointerId === e.pointerId) {
        const d = this.drag;
        this.drag = null;
        this.flushLiveMove();
        st.classList.remove("dragging");
        this.hideGuides();
        const b = this.engine.getBoard();
        if (d.moved && b) {
          for (const [nid, s] of Object.entries(d.starts)) {
            if (b.nodes[nid]) { b.nodes[nid].x = s.x; b.nodes[nid].y = s.y; }
          }
        }
        if (d.historyPushed && this.engine.undoStack && this.engine.undoStack.length) this.engine.undoStack.pop();
        if (this.hooks.onLiveMove) this.hooks.onLiveMove();
        return;
      }
      if (this.marquee && this.marquee.pointerId === e.pointerId) {
        this.marquee = null;
        this.els.marquee.classList.add("hidden");
        return;
      }
      if (this.frameResize && this.frameResize.pointerId === e.pointerId) {
        const fr = this.frameResize;
        this.frameResize = null;
        this.flushLiveMove();
        if (fr.frEl) fr.frEl.classList.remove("resizing");
        const b = this.engine.getBoard();
        const f = b && b.frames[fr.frameId];
        if (f && fr.moved) { f.x = fr.fx; f.y = fr.fy; f.w = fr.fw; f.h = fr.fh; }
        if (fr.historyPushed && this.engine.undoStack && this.engine.undoStack.length) this.engine.undoStack.pop();
        if (this.hooks.onLiveMove) this.hooks.onLiveMove();
        return;
      }
      if (this.frameDrag && this.frameDrag.pointerId === e.pointerId) {
        const fd = this.frameDrag;
        this.frameDrag = null;
        this.flushLiveMove();
        const b = this.engine.getBoard();
        const f = b && b.frames[fd.frameId];
        if (f && fd.moved) {
          f.x = fd.fx; f.y = fd.fy;
          for (const [nid, s] of Object.entries(fd.memberStarts)) {
            if (b.nodes[nid]) { b.nodes[nid].x = s.x; b.nodes[nid].y = s.y; }
          }
        }
        if (fd.historyPushed && this.engine.undoStack && this.engine.undoStack.length) this.engine.undoStack.pop();
        if (this.hooks.onLiveMove) this.hooks.onLiveMove();
        return;
      }
      endPointer(e);
    });
    window.addEventListener("blur", () => this.cleanDrag());
    window.addEventListener("resize", () => {
      const vp = this.getViewport();
      const maxS = this.getMaxScale();
      if (vp.scale > maxS) {
        vp.scale = maxS;
        this.applyViewport(true);
        if (this.hooks.onTransform) this.hooks.onTransform();
      }
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.cleanDrag(); });
  }
}
