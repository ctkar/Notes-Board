import { cloneData, createEmptyBoard, createInitialState, mergeAllBoards, parseImportPayload, sanitizeColor, sanitizeEdgeProps, uid, validateBackupPayload, NODE_LAYOUT_W, NODE_LAYOUT_H, estimateEdgeLabelWidth, edgeLabelGap, computeEdgeMidpoint, auditBoardClearance, matchesColorFilter } from './data.js?v=v14';
import { DAILY_CAP_PER_BOARD, buildStudyQueue, getLocalDayKey, reviewNodeFsrs, sanitizeHqas, sanitizeSrsState, sanitizeStudyLog } from './study.js?v=v14';

export const MAX_HISTORY = 20;

export class NotesEngine {
  constructor(initialState = null) {
    this.state = initialState ? cloneData(initialState) : createInitialState();
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = new Set();
    this.ui = {
      selectedNodeIds: new Set(),
      activeNodeId: null,
      connectFromId: null,
      connectMode: false,
      magnetOn: true,
      unreadOnly: false,
      colorFilter: '',
      focusNodeId: null,
      selfTestMask: false,
      searchQuery: '',
      sceneMode: 'build',
      searchAllBoards: false,
      focusFrameId: null,
      studyActive: false,
      studyNodeId: null,
      studyFrameId: null,
      ttsLang: 'zh-HK',
      timerMode: 'off'
    };
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(reason = "change") {
    for (const fn of this.listeners) fn(reason, this);
  }

  getBoard(boardId = this.state.activeBoardId) {
    return this.state.boards[boardId];
  }

  getLiveBoards() {
    return Object.values(this.state.boards).filter((b) => !b.deletedAt);
  }

  getLiveNodes(board = this.getBoard()) {
    if (!board) return [];
    return Object.values(board.nodes || {}).filter((n) => !n.deletedAt);
  }

  getLiveEdges(board = this.getBoard()) {
    if (!board) return [];
    const nodes = board.nodes || {};
    return Object.values(board.edges || {}).filter((e) => !e.deletedAt && nodes[e.from] && !nodes[e.from].deletedAt && nodes[e.to] && !nodes[e.to].deletedAt);
  }

  getLiveFrames(board = this.getBoard()) {
    if (!board) return [];
    return Object.values(board.frames || {}).filter((f) => !f.deletedAt);
  }

  pushHistory() {
    this.undoStack.push(cloneData(this.state));
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(cloneData(this.state));
    if (this.redoStack.length > MAX_HISTORY) this.redoStack.shift();
    this.state = this.undoStack.pop();
    this.ui.selectedNodeIds.clear();
    this.emit("undo");
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(cloneData(this.state));
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.state = this.redoStack.pop();
    this.ui.selectedNodeIds.clear();
    this.emit("redo");
    return true;
  }

  touchBoard(board = this.getBoard()) {
    if (board) board.updatedAt = Date.now();
  }

  setActiveBoard(boardId) {
    const b = this.state.boards[boardId];
    if (!b || b.deletedAt) return false;
    this.state.activeBoardId = boardId;
    this.ui.selectedNodeIds.clear();
    this.ui.activeNodeId = null;
    this.ui.focusNodeId = null;
    this.ui.focusFrameId = null;
    this.ui.studyNodeId = null;
    this.ui.studyFrameId = null;
    this.ui.connectFromId = null;
    this.emit("board");
    return true;
  }

  addBoard(name) {
    const clean = String(name || "").trim().slice(0, 32);
    if (!clean) return null;
    this.pushHistory();
    const id = uid("sub");
    this.state.boards[id] = createEmptyBoard(id, clean);
    this.state.activeBoardId = id;
    this.ui.activeNodeId = null;
    this.ui.focusNodeId = null;
    this.ui.focusFrameId = null;
    this.ui.studyNodeId = null;
    this.ui.studyFrameId = null;
    this.emit("board");
    return this.state.boards[id];
  }

  renameBoard(boardId, name) {
    const clean = String(name || "").trim().slice(0, 32);
    const b = this.state.boards[boardId];
    if (!clean || !b || b.deletedAt) return false;
    this.pushHistory();
    b.name = clean;
    b.updatedAt = Date.now();
    this.emit("board");
    return true;
  }

  deleteBoard(boardId) {
    const live = this.getLiveBoards();
    const b = this.state.boards[boardId];
    if (live.length <= 1 || !b || b.deletedAt) return false;
    this.pushHistory();
    const now = Date.now();
    b.deletedAt = now;
    b.updatedAt = now;
    if (this.state.activeBoardId === boardId) {
      const nextBoard = live.find((x) => x.id !== boardId);
      this.state.activeBoardId = nextBoard ? nextBoard.id : "CHIN";
      this.ui.selectedNodeIds.clear();
      this.ui.activeNodeId = null;
      this.ui.focusNodeId = null;
      this.ui.focusFrameId = null;
      this.ui.studyNodeId = null;
      this.ui.studyFrameId = null;
      this.ui.connectFromId = null;
    }
    this.emit("board");
    return true;
  }

  importGeminiPayload(rawInput, opts = {}) {
    const parsed = parseImportPayload(rawInput);
    this.pushHistory();
    const now = Date.now();
    let targetBoard = null;
    if (parsed.mode === "board") {
      const id = uid("sub");
      targetBoard = createEmptyBoard(id, parsed.boardName || "匯入科目", now);
      this.state.boards[id] = targetBoard;
      this.state.activeBoardId = id;
      this.ui.selectedNodeIds.clear();
      this.ui.activeNodeId = null;
      this.ui.focusNodeId = null;
      this.ui.focusFrameId = null;
      this.ui.studyNodeId = null;
      this.ui.studyFrameId = null;
      this.ui.connectFromId = null;
    } else {
      targetBoard = this.getBoard();
      if (!targetBoard) throw new Error("搵唔到目前科目白板");
    }
    let offX = 0;
    let offY = 0;
    if (parsed.mode !== "board" && Number.isFinite(opts.anchorX) && Number.isFinite(opts.anchorY)) {
      let minX = Infinity;
      let minY = Infinity;
      for (const f of parsed.frames) { minX = Math.min(minX, f.x); minY = Math.min(minY, f.y); }
      for (const n of parsed.nodes) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); }
      if (Number.isFinite(minX) && Number.isFinite(minY)) {
        offX = Math.round(opts.anchorX - minX);
        offY = Math.round(opts.anchorY - minY);
      }
    }
    const frameKeyMap = new Map();
    for (const f of parsed.frames) {
      const fid = uid("fr");
      frameKeyMap.set(f.key, fid);
      targetBoard.frames[fid] = {
        id: fid,
        title: f.title,
        color: f.color,
        locked: f.locked,
        moveMembers: f.moveMembers,
        x: Math.round(f.x + offX),
        y: Math.round(f.y + offY),
        w: f.w,
        h: f.h,
        updatedAt: now,
        deletedAt: 0
      };
    }
    const nodeKeyMap = new Map();
    let firstNodeId = null;
    for (const n of parsed.nodes) {
      const nid = uid("n");
      if (!firstNodeId) firstNodeId = nid;
      nodeKeyMap.set(n.key, nid);
      const node = {
        id: nid,
        title: n.title,
        x: Math.round(n.x + offX),
        y: Math.round(n.y + offY),
        w: NODE_LAYOUT_W,
        h: NODE_LAYOUT_H,
        pinned: Boolean(n.pinned),
        mastery: n.mastery,
        color: n.color,
        frameId: (n.frameKey && frameKeyMap.has(n.frameKey)) ? frameKeyMap.get(n.frameKey) : null,
        srs: n.hc ? { s: 0, d: 0, due: now, last: now, reps: 0, lapses: 1, hc: true, lastGrade: 1, lastDay: getLocalDayKey(now) } : null,
        hqas: sanitizeHqas(n.hqas),
        updatedAt: now,
        deletedAt: 0,
        items: n.items.map((it) => ({
          id: uid("it"),
          type: "text",
          name: it.name,
          text: it.text,
          blobId: "",
          cloudUrl: "",
          mime: "text/plain",
          masks: []
        }))
      };
      targetBoard.nodes[nid] = node;
      if (!node.frameId) this.syncSingleNodeFrame(targetBoard, node);
    }
    let edgeCount = 0;
    for (const e of parsed.edges) {
      const fromId = nodeKeyMap.get(e.from);
      const toId = nodeKeyMap.get(e.to);
      if (!fromId || !toId || fromId === toId) continue;
      const eid = uid("e");
      targetBoard.edges[eid] = {
        id: eid,
        from: fromId,
        to: toId,
        label: e.label,
        style: e.style,
        dash: e.dash,
        arrow: e.arrow,
        color: e.color,
        updatedAt: now,
        deletedAt: 0
      };
      edgeCount++;
    }
    const health = this.resolveImportClearance(targetBoard, [...nodeKeyMap.values()], [...frameKeyMap.values()]);
    this.touchBoard(targetBoard);
    this.emit(parsed.mode === "board" ? "board" : "import");
    return {
      mode: parsed.mode,
      boardId: targetBoard.id,
      boardName: targetBoard.name,
      firstNodeId,
      frameCount: parsed.frames.length,
      nodeCount: parsed.nodes.length,
      edgeCount,
      health
    };
  }

  addNode(opts = {}) {
    const b = this.getBoard();
    if (!b) return null;
    this.pushHistory();
    const now = Date.now();
    const id = uid("n");
    const firstItem = opts.item ? {
      id: uid("it"),
      type: opts.item.type || "text",
      name: String(opts.item.name || "筆記").slice(0, 48),
      text: String(opts.item.text || ""),
      blobId: String(opts.item.blobId || ""),
      cloudUrl: String(opts.item.cloudUrl || ""),
      mime: String(opts.item.mime || ""),
      masks: Array.isArray(opts.item.masks) ? cloneData(opts.item.masks) : []
    } : {
      id: uid("it"), type: "text", name: "筆記", text: "", blobId: "", cloudUrl: "", mime: "text/plain", masks: []
    };
    const node = {
      id,
      title: String(opts.title || firstItem.name || "新筆記").slice(0, 48),
      x: Number.isFinite(opts.x) ? opts.x : 120,
      y: Number.isFinite(opts.y) ? opts.y : 120,
      w: Number.isFinite(opts.w) ? opts.w : NODE_LAYOUT_W,
      h: Number.isFinite(opts.h) ? opts.h : NODE_LAYOUT_H,
      mastery: opts.mastery || "none",
      color: opts.color ? sanitizeColor(opts.color, "") : "",
      pinned: Boolean(opts.pinned),
      frameId: opts.frameId || null,
      srs: sanitizeSrsState(opts.srs),
      hqas: sanitizeHqas(opts.hqas),
      updatedAt: now,
      deletedAt: 0,
      items: [firstItem]
    };
    b.nodes[id] = node;
    this.syncSingleNodeFrame(b, node);
    this.touchBoard(b);
    this.emit("node");
    return node;
  }

  addItemToNode(nodeId, item) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    if (!n || n.deletedAt) return null;
    this.pushHistory();
    const next = {
      id: uid("it"),
      type: item.type || "text",
      name: String(item.name || "附加檔").slice(0, 48),
      text: String(item.text || ""),
      blobId: String(item.blobId || ""),
      cloudUrl: String(item.cloudUrl || ""),
      mime: String(item.mime || ""),
      masks: Array.isArray(item.masks) ? cloneData(item.masks) : []
    };
    n.items.push(next);
    n.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("stack");
    return next;
  }

  updateNode(nodeId, patch, recordHistory = true) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    if (!n || n.deletedAt) return false;
    if (recordHistory) this.pushHistory();
    if (patch.title !== undefined) n.title = String(patch.title).slice(0, 48);
    if (patch.mastery !== undefined) n.mastery = patch.mastery;
    if (Number.isFinite(patch.x)) n.x = patch.x;
    if (Number.isFinite(patch.y)) n.y = patch.y;
    if (patch.color !== undefined) n.color = sanitizeColor(patch.color, "");
    if (patch.pinned !== undefined) n.pinned = Boolean(patch.pinned);
    if (patch.frameId !== undefined) n.frameId = patch.frameId;
    n.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("node");
    return true;
  }

  updateItem(nodeId, itemId, patch, recordHistory = false) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    if (!n || n.deletedAt) return false;
    const it = n.items.find((x) => x.id === itemId);
    if (!it) return false;
    if (recordHistory) this.pushHistory();
    if (patch.name !== undefined) it.name = String(patch.name).slice(0, 48);
    if (patch.text !== undefined) it.text = String(patch.text);
    if (patch.cloudUrl !== undefined) it.cloudUrl = String(patch.cloudUrl);
    if (patch.masks !== undefined) it.masks = cloneData(patch.masks);
    n.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("item");
    return true;
  }

  deleteItem(nodeId, itemId) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    if (!n || n.deletedAt || n.items.length <= 1) return false;
    this.pushHistory();
    n.items = n.items.filter((x) => x.id !== itemId);
    n.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("stack");
    return true;
  }

  addImageMask(nodeId, itemId, rect) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    const it = n && n.items.find((x) => x.id === itemId);
    if (!it) return null;
    this.pushHistory();
    const m = {
      id: uid("mk"),
      x: Math.max(0, Math.min(0.95, Number(rect.x) || 0)),
      y: Math.max(0, Math.min(0.95, Number(rect.y) || 0)),
      w: Math.max(0.04, Math.min(1, Number(rect.w) || 0.15)),
      h: Math.max(0.04, Math.min(1, Number(rect.h) || 0.08))
    };
    it.masks = it.masks || [];
    it.masks.push(m);
    n.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("mask");
    return m;
  }

  removeImageMask(nodeId, itemId, maskId) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    const it = n && n.items.find((x) => x.id === itemId);
    if (!it || !it.masks) return false;
    this.pushHistory();
    it.masks = it.masks.filter((m) => m.id !== maskId);
    n.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("mask");
    return true;
  }

  commitNodePositions(posMap) {
    const b = this.getBoard();
    if (!b) return;
    const now = Date.now();
    for (const [id, pt] of Object.entries(posMap)) {
      const n = b.nodes[id];
      if (!n || n.deletedAt) continue;
      n.x = Math.round(pt.x);
      n.y = Math.round(pt.y);
      this.syncSingleNodeFrame(b, n);
      n.updatedAt = now;
    }
    this.touchBoard(b);
    this.emit("move");
  }

  deleteNodes(ids) {
    const b = this.getBoard();
    if (!b || !ids.length) return false;
    this.pushHistory();
    const now = Date.now();
    const idSet = new Set(ids);
    for (const id of idSet) {
      if (b.nodes[id]) { b.nodes[id].deletedAt = now; b.nodes[id].updatedAt = now; }
    }
    for (const e of Object.values(b.edges || {})) {
      if (!e.deletedAt && (idSet.has(e.from) || idSet.has(e.to))) {
        e.deletedAt = now;
        e.updatedAt = now;
      }
    }
    if (idSet.has(this.ui.activeNodeId)) this.ui.activeNodeId = null;
    if (idSet.has(this.ui.focusNodeId)) this.ui.focusNodeId = null;
    for (const id of idSet) this.ui.selectedNodeIds.delete(id);
    this.touchBoard(b);
    this.emit("delete");
    return true;
  }

  addEdge(from, to, label = "", opts = {}) {
    const b = this.getBoard();
    if (!b || !from || !to || from === to) return null;
    if (!b.nodes[from] || !b.nodes[to] || b.nodes[from].deletedAt || b.nodes[to].deletedAt) return null;
    const dup = this.getLiveEdges(b).find((e) => (e.from === from && e.to === to) || (e.from === to && e.to === from));
    if (dup) return dup;
    this.pushHistory();
    const now = Date.now();
    const ep = sanitizeEdgeProps(opts);
    const edge = {
      id: uid("e"), from, to, label: String(label || "").trim().slice(0, 24),
      style: ep.style, dash: ep.dash, arrow: ep.arrow, color: ep.color,
      updatedAt: now, deletedAt: 0
    };
    b.edges[edge.id] = edge;
    this.touchBoard(b);
    this.emit("edge");
    return edge;
  }

  updateEdge(edgeId, patch = {}, recordHistory = true) {
    const b = this.getBoard();
    const e = b && b.edges[edgeId];
    if (!e || e.deletedAt) return false;
    if (recordHistory) this.pushHistory();
    if (patch.label !== undefined) e.label = String(patch.label || "").trim().slice(0, 24);
    const nextProps = sanitizeEdgeProps({
      style: patch.style !== undefined ? patch.style : e.style,
      dash: patch.dash !== undefined ? patch.dash : e.dash,
      arrow: patch.arrow !== undefined ? patch.arrow : e.arrow,
      color: patch.color !== undefined ? patch.color : e.color
    });
    e.style = nextProps.style;
    e.dash = nextProps.dash;
    e.arrow = nextProps.arrow;
    e.color = nextProps.color;
    e.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("edge");
    return true;
  }

  updateEdgeLabel(edgeId, label) {
    return this.updateEdge(edgeId, { label }, true);
  }

  deleteEdge(edgeId) {
    const b = this.getBoard();
    const e = b && b.edges[edgeId];
    if (!e || e.deletedAt) return false;
    this.pushHistory();
    const now = Date.now();
    e.deletedAt = now;
    e.updatedAt = now;
    this.touchBoard(b);
    this.emit("edge");
    return true;
  }

  addFrame(opts = {}) {
    const b = this.getBoard();
    if (!b) return null;
    this.pushHistory();
    const now = Date.now();
    const f = {
      id: uid("fr"),
      title: String(opts.title || "單元分區").trim().slice(0, 24) || "單元分區",
      color: sanitizeColor(opts.color, "slate"),
      locked: Boolean(opts.locked),
      moveMembers: opts.moveMembers !== false,
      x: Number.isFinite(opts.x) ? Math.round(opts.x) : 60,
      y: Number.isFinite(opts.y) ? Math.round(opts.y) : 60,
      w: Math.max(220, Number.isFinite(opts.w) ? Math.round(opts.w) : 520),
      h: Math.max(140, Number.isFinite(opts.h) ? Math.round(opts.h) : 340),
      updatedAt: now,
      deletedAt: 0
    };
    b.frames[f.id] = f;
    for (const n of this.getLiveNodes(b)) this.syncSingleNodeFrame(b, n);
    this.touchBoard(b);
    this.emit("frame");
    return f;
  }

  updateFrame(frameId, patch = {}, recordHistory = true) {
    const b = this.getBoard();
    const f = b && b.frames[frameId];
    if (!f || f.deletedAt) return false;
    if (recordHistory) this.pushHistory();
    if (patch.title !== undefined) {
      const t = String(patch.title || "").trim().slice(0, 24);
      if (t) f.title = t;
    }
    if (patch.color !== undefined) f.color = sanitizeColor(patch.color, "slate");
    if (patch.locked !== undefined) f.locked = Boolean(patch.locked);
    if (patch.moveMembers !== undefined) f.moveMembers = Boolean(patch.moveMembers);
    let geoChanged = false;
    if (Number.isFinite(patch.x)) { f.x = Math.round(patch.x); geoChanged = true; }
    if (Number.isFinite(patch.y)) { f.y = Math.round(patch.y); geoChanged = true; }
    if (Number.isFinite(patch.w)) { f.w = Math.max(220, Math.round(patch.w)); geoChanged = true; }
    if (Number.isFinite(patch.h)) { f.h = Math.max(140, Math.round(patch.h)); geoChanged = true; }
    if (geoChanged && patch.resyncNodes !== false) {
      for (const n of this.getLiveNodes(b)) this.syncSingleNodeFrame(b, n);
    }
    f.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("frame");
    return true;
  }

  syncSingleNodeFrame(board, node) {
    const cx = node.x + (node.w || NODE_LAYOUT_W) / 2;
    const cy = node.y + (node.h || NODE_LAYOUT_H) / 2;
    let hit = null;
    for (const f of this.getLiveFrames(board)) {
      if (cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h) { hit = f.id; break; }
    }
    node.frameId = hit;
  }

  moveFrameWithNodes(frameId, dx, dy) {
    const b = this.getBoard();
    const f = b && b.frames[frameId];
    if (!f || f.deletedAt || f.locked) return;
    const now = Date.now();
    f.x = Math.round(f.x + dx);
    f.y = Math.round(f.y + dy);
    f.updatedAt = now;
    if (f.moveMembers !== false) {
      for (const n of this.getLiveNodes(b)) {
        if (n.frameId === frameId) {
          n.x = Math.round(n.x + dx);
          n.y = Math.round(n.y + dy);
          n.updatedAt = now;
        }
      }
    } else {
      for (const n of this.getLiveNodes(b)) this.syncSingleNodeFrame(b, n);
    }
    this.touchBoard(b);
    this.emit("move");
  }

  deleteFrame(frameId) {
    const b = this.getBoard();
    const f = b && b.frames[frameId];
    if (!f || f.deletedAt) return false;
    this.pushHistory();
    const now = Date.now();
    f.deletedAt = now;
    f.updatedAt = now;
    for (const n of this.getLiveNodes(b)) {
      if (n.frameId === frameId) { n.frameId = null; n.updatedAt = now; }
    }
    this.touchBoard(b);
    this.emit("frame");
    return true;
  }

  separateEdgeLabels(board, edgesToCheck, effH, shiftColDownFn) {
    const labeled = (edgesToCheck || []).filter((e) => Boolean(e.label && e.label.trim()));
    if (labeled.length < 2) return;
    for (let pass = 0; pass < 8; pass++) {
      let changed = false;
      const metas = labeled.map((e) => {
        const na = board.nodes[e.from];
        const nb = board.nodes[e.to];
        if (!na || !nb) return null;
        const L = na.x <= nb.x ? na : nb;
        const R = na.x <= nb.x ? nb : na;
        return {
          e, L, R,
          mx: (L.x + R.x + NODE_LAYOUT_W) / 2,
          my: (L.y + effH(L) / 2 + R.y + effH(R) / 2) / 2,
          w: estimateEdgeLabelWidth(e.label)
        };
      }).filter(Boolean).sort((p, q) => p.mx - q.mx || p.my - q.my);
      for (let i = 0; i < metas.length && !changed; i++) {
        for (let j = i + 1; j < metas.length; j++) {
          const p = metas[i];
          const q = metas[j];
          if (Math.abs(q.mx - p.mx) >= (p.w + q.w) / 2 + 8) continue;
          if (Math.abs(p.my - q.my) >= 28) continue;
          let mover = null;
          if (p.R.id !== q.R.id) {
            mover = p.R.y > q.R.y ? p.R : (q.R.y > p.R.y ? q.R : (p.R.id > q.R.id ? p.R : q.R));
          } else if (p.L.id !== q.L.id) {
            mover = p.L.y > q.L.y ? p.L : (q.L.y > p.L.y ? q.L : (p.L.id > q.L.id ? p.L : q.L));
          }
          if (mover) {
            shiftColDownFn(mover, 72);
            changed = true;
            break;
          }
        }
      }
      if (!changed) break;
    }
  }

  resolveImportClearance(board, nodeIds, frameIds) {
    const nSet = new Set(nodeIds || []);
    const fSet = new Set(frameIds || []);
    if (!nSet.size) return { expandedCount: 0, ...auditBoardClearance(board) };
    const impEdges = this.getLiveEdges(board).filter((e) => nSet.has(e.from) && nSet.has(e.to));
    if (!impEdges.length) return { expandedCount: 0, ...auditBoardClearance(board) };
    const now = Date.now();
    const movedIds = new Set();
    let expandedCount = 0;
    const effH = (n) => Math.max(NODE_LAYOUT_H, Number(n.h) || NODE_LAYOUT_H);
    const getGroupNodes = (frameId) => {
      const list = [];
      for (const nid of nSet) {
        const n = board.nodes[nid];
        if (n && !n.deletedAt && (n.frameId || null) === (frameId || null)) list.push(n);
      }
      return list;
    };
    const shiftSubtreeRight = (anchorNode, dx) => {
      if (dx <= 0) return;
      const fid = anchorNode.frameId || null;
      const minX = anchorNode.x - 16;
      if ((fid && fSet.has(fid) && board.frames[fid]) || !fid) {
        for (const n of getGroupNodes(fid)) {
          if (n.x >= minX) { n.x = Math.round(n.x + dx); n.updatedAt = now; movedIds.add(n.id); }
        }
      } else {
        anchorNode.x = Math.round(anchorNode.x + dx);
        anchorNode.updatedAt = now;
        movedIds.add(anchorNode.id);
      }
    };
    const shiftColumnDown = (fid, baseNode, dy) => {
      if (dy <= 0) return;
      for (const n of getGroupNodes(fid)) {
        if (n.y >= baseNode.y - 4 && Math.abs(n.x - baseNode.x) < NODE_LAYOUT_W * 0.85) {
          n.y = Math.round(n.y + dy);
          n.updatedAt = now;
          movedIds.add(n.id);
        }
      }
    };
    const sorted = [...impEdges].sort((e1, e2) => {
      const a1 = board.nodes[e1.from];
      const b1 = board.nodes[e1.to];
      const a2 = board.nodes[e2.from];
      const b2 = board.nodes[e2.to];
      return Math.min(a1.x, b1.x) - Math.min(a2.x, b2.x) || Math.min(a1.y, b1.y) - Math.min(a2.y, b2.y);
    });
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (const e of sorted) {
        const na = board.nodes[e.from];
        const nb = board.nodes[e.to];
        if (!na || !nb) continue;
        const hasLabel = Boolean(e.label && e.label.trim());
        if (Math.abs(na.x - nb.x) >= NODE_LAYOUT_W * 0.65) {
          const L = na.x <= nb.x ? na : nb;
          const R = na.x <= nb.x ? nb : na;
          const gap = R.x - (L.x + NODE_LAYOUT_W);
          const need = edgeLabelGap(e.label);
          if (gap < need) {
            const dx = Math.ceil(need - gap);
            if (L.frameId !== R.frameId && R.frameId && fSet.has(R.frameId) && board.frames[R.frameId]) {
              const startFx = board.frames[R.frameId].x;
              for (const fid of fSet) {
                const f = board.frames[fid];
                if (f && !f.deletedAt && f.x >= startFx - 4) {
                  f.x = Math.round(f.x + dx);
                  f.updatedAt = now;
                  for (const n of getGroupNodes(fid)) { n.x = Math.round(n.x + dx); n.updatedAt = now; movedIds.add(n.id); }
                }
              }
            } else {
              shiftSubtreeRight(R, dx);
            }
            expandedCount++;
            changed = true;
          }
        } else {
          const T = na.y <= nb.y ? na : nb;
          const B = na.y <= nb.y ? nb : na;
          const vGap = B.y - (T.y + effH(T));
          const needV = hasLabel ? 84 : 44;
          if (vGap < needV) {
            const dy = Math.ceil(needV - vGap);
            if (T.frameId !== B.frameId && B.frameId && fSet.has(B.frameId) && board.frames[B.frameId]) {
              const startFy = board.frames[B.frameId].y;
              for (const fid of fSet) {
                const f = board.frames[fid];
                if (f && !f.deletedAt && f.y >= startFy - 4) {
                  f.y = Math.round(f.y + dy);
                  f.updatedAt = now;
                  for (const n of getGroupNodes(fid)) { n.y = Math.round(n.y + dy); n.updatedAt = now; movedIds.add(n.id); }
                }
              }
            } else {
              shiftColumnDown(B.frameId || null, B, dy);
            }
            expandedCount++;
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    for (const e of sorted) {
      const na = board.nodes[e.from];
      const nb = board.nodes[e.to];
      if (!na || !nb || !(e.label && e.label.trim())) continue;
      const midPt = computeEdgeMidpoint(na, nb, e.style);
      const lw = estimateEdgeLabelWidth(e.label);
      for (const nid of nSet) {
        if (nid === na.id || nid === nb.id) continue;
        const mid = board.nodes[nid];
        if (!mid || mid.deletedAt || (mid.frameId || null) !== (na.frameId || null)) continue;
        const multi = (mid.items || []).length >= 2;
        const mh = effH(mid);
        const mx1 = mid.x - 2;
        const mx2 = mid.x + NODE_LAYOUT_W + (multi ? 10 : 0) + 2;
        const my1 = mid.y - (multi ? 10 : 0) - 2;
        const my2 = mid.y + mh + 2;
        if (midPt.mx + lw / 2 > mx1 && midPt.mx - lw / 2 < mx2 && midPt.my + 14 > my1 && midPt.my - 14 < my2) {
          const dy = Math.max(0, Math.round(midPt.my + 44) - (mid.y - (multi ? 10 : 0)));
          if (dy > 0) { shiftColumnDown(mid.frameId || null, mid, dy); expandedCount++; }
        }
      }
    }
    this.separateEdgeLabels(board, sorted, effH, (mover, dy) => shiftColumnDown(mover.frameId || null, mover, dy));
    const expanded = [];
    for (const fid of fSet) {
      const f = board.frames[fid];
      if (!f || f.deletedAt) continue;
      const members = getGroupNodes(fid);
      if (!members.some((n) => movedIds.has(n.id))) continue;
      let maxR = f.x + f.w;
      let maxB = f.y + f.h;
      for (const n of members) {
        maxR = Math.max(maxR, n.x + NODE_LAYOUT_W + 36);
        maxB = Math.max(maxB, n.y + effH(n) + 36);
      }
      const nw = Math.round(maxR - f.x);
      const nh = Math.round(maxB - f.y);
      if (nw > f.w || nh > f.h) {
        f.w = Math.max(f.w, nw);
        f.h = Math.max(f.h, nh);
        f.updatedAt = now;
        expanded.push(f);
      }
    }
    if (expanded.length) {
      const liveF = [...fSet].map((id) => board.frames[id]).filter((f) => f && !f.deletedAt).sort((a, b) => a.x - b.x);
      for (let i = 0; i < liveF.length; i++) {
        const f1 = liveF[i];
        for (let j = i + 1; j < liveF.length; j++) {
          const f2 = liveF[j];
          const yOverlap = f1.y < f2.y + f2.h && f1.y + f1.h > f2.y;
          if (yOverlap && f2.x < f1.x + f1.w + 48) {
            const pushX = Math.round(f1.x + f1.w + 48 - f2.x);
            f2.x += pushX;
            f2.updatedAt = now;
            for (const n of getGroupNodes(f2.id)) { n.x = Math.round(n.x + pushX); n.updatedAt = now; }
          }
        }
      }
    }
    return { expandedCount, ...auditBoardClearance(board) };
  }

  autoLayoutEdgesOnly() {
    const b = this.getBoard();
    const nodes = this.getLiveNodes(b);
    if (!nodes.length) return false;
    this.pushHistory();
    const edges = this.getLiveEdges(b);
    const groups = new Map();
    for (const n of nodes) {
      const gk = n.frameId || "__free__";
      if (!groups.has(gk)) groups.set(gk, []);
      groups.get(gk).push(n);
    }
    const now = Date.now();
    const effH = (n) => Math.max(NODE_LAYOUT_H, Number(n.h) || NODE_LAYOUT_H);
    let cursorY = 80;
    for (const [gk, gNodes] of groups.entries()) {
      const idSet = new Set(gNodes.map((n) => n.id));
      const gEdges = edges.filter((e) => idSet.has(e.from) && idSet.has(e.to));
      const adj = new Map();
      const indeg = new Map();
      for (const n of gNodes) { adj.set(n.id, []); indeg.set(n.id, 0); }
      for (const e of gEdges) {
        adj.get(e.from).push(e.to);
        indeg.set(e.to, (indeg.get(e.to) || 0) + 1);
      }
      const layer = new Map();
      const queue = gNodes.filter((n) => (indeg.get(n.id) || 0) === 0).map((n) => n.id);
      for (const q of queue) layer.set(q, 0);
      let head = 0;
      while (head < queue.length) {
        const u = queue[head++];
        const lu = layer.get(u) || 0;
        for (const v of adj.get(u) || []) {
          if (!layer.has(v)) { layer.set(v, lu + 1); queue.push(v); }
        }
      }
      for (const n of gNodes) { if (!layer.has(n.id)) layer.set(n.id, 0); }
      const cols = new Map();
      for (const n of gNodes) {
        const c = layer.get(n.id);
        if (!cols.has(c)) cols.set(c, []);
        cols.get(c).push(n);
      }
      const colKeys = [...cols.keys()].sort((a, z) => a - z);
      const baseX = gk === "__free__" ? 80 : 112;
      const baseY = gk === "__free__" ? cursorY : cursorY + 52;
      const colX = new Map();
      if (colKeys.length) colX.set(colKeys[0], baseX);
      for (let i = 0; i < colKeys.length - 1; i++) {
        const c1 = colKeys[i];
        const c2 = colKeys[i + 1];
        let gap = 112;
        for (const e of gEdges) {
          const lf = layer.get(e.from);
          const lt = layer.get(e.to);
          if ((lf === c1 && lt === c2) || (lf === c2 && lt === c1)) {
            gap = Math.max(gap, edgeLabelGap(e.label));
          }
        }
        colX.set(c2, colX.get(c1) + NODE_LAYOUT_W + gap);
      }
      const colPos = new Map();
      for (const ck of colKeys) {
        const arr = cols.get(ck);
        arr.sort((a, z) => {
          const avgY = (nid) => {
            const parents = gEdges.filter((e) => e.to === nid && colPos.has(e.from)).map((e) => colPos.get(e.from));
            return parents.length ? parents.reduce((s, v) => s + v, 0) / parents.length : 0;
          };
          return avgY(a.id) - avgY(z.id) || a.y - z.y;
        });
        const hasColLabel = gEdges.some((e) => layer.get(e.from) === ck && layer.get(e.to) === ck && Boolean(e.label && e.label.trim()));
        const rowStep = hasColLabel ? 240 : 192;
        arr.forEach((n, idx) => {
          if (!n.pinned) {
            n.x = colX.get(ck);
            n.y = baseY + idx * rowStep;
            n.updatedAt = now;
          }
          colPos.set(n.id, n.y);
        });
      }
      const shiftColDown = (anchor, dy) => {
        if (anchor.pinned) return;
        const arr = cols.get(layer.get(anchor.id)) || [];
        for (const n of arr) {
          if (!n.pinned && n.y >= anchor.y - 4) { n.y = Math.round(n.y + dy); n.updatedAt = now; }
        }
      };
      const sortedEdges = [...gEdges].sort((e1, e2) => {
        const a1 = b.nodes[e1.from];
        const b1 = b.nodes[e1.to];
        const a2 = b.nodes[e2.from];
        const b2 = b.nodes[e2.to];
        return (a1.x + b1.x) - (a2.x + b2.x) || (a1.y + b1.y) - (a2.y + b2.y);
      });
      for (const e of sortedEdges) {
        if (!(e.label && e.label.trim())) continue;
        const na = b.nodes[e.from];
        const nb = b.nodes[e.to];
        const midPt = computeEdgeMidpoint(na, nb, e.style);
        const lw = estimateEdgeLabelWidth(e.label);
        for (const mid of gNodes) {
          if (mid.id === na.id || mid.id === nb.id || mid.pinned) continue;
          const multi = (mid.items || []).length >= 2;
          const mh = effH(mid);
          const mx1 = mid.x - 2;
          const mx2 = mid.x + NODE_LAYOUT_W + (multi ? 10 : 0) + 2;
          const my1 = mid.y - (multi ? 10 : 0) - 2;
          const my2 = mid.y + mh + 2;
          if (midPt.mx + lw / 2 > mx1 && midPt.mx - lw / 2 < mx2 && midPt.my + 14 > my1 && midPt.my - 14 < my2) {
            const dy = Math.max(0, Math.round(midPt.my + 44) - (mid.y - (multi ? 10 : 0)));
            if (dy > 0) shiftColDown(mid, dy);
          }
        }
      }
      this.separateEdgeLabels(b, sortedEdges, effH, shiftColDown);
      const pinnedList = gNodes.filter((n) => n.pinned);
      if (pinnedList.length) {
        for (const n of gNodes) {
          if (n.pinned) continue;
          for (const p of pinnedList) {
            const xHit = n.x < p.x + NODE_LAYOUT_W + 32 && n.x + NODE_LAYOUT_W + 32 > p.x;
            const yHit = n.y < p.y + effH(p) + 32 && n.y + effH(n) + 32 > p.y;
            if (xHit && yHit) {
              n.y = Math.round(p.y + effH(p) + 44);
              n.updatedAt = now;
            }
          }
        }
      }
      for (const ck of colKeys) {
        const arr = (cols.get(ck) || []).sort((a, z) => a.y - z.y);
        for (let i = 1; i < arr.length; i++) {
          if (arr[i].pinned) continue;
          const minTop = arr[i - 1].y + effH(arr[i - 1]) + 44;
          if (arr[i].y < minTop) { arr[i].y = Math.round(minTop); arr[i].updatedAt = now; }
        }
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const n of gNodes) {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + NODE_LAYOUT_W);
        maxY = Math.max(maxY, n.y + effH(n));
      }
      if (gk !== "__free__" && b.frames[gk] && !b.frames[gk].deletedAt && !b.frames[gk].locked) {
        b.frames[gk].x = minX - 36;
        b.frames[gk].y = minY - 52;
        b.frames[gk].w = Math.max(280, (maxX - minX) + 72);
        b.frames[gk].h = Math.max(180, (maxY - minY) + 88);
        b.frames[gk].updatedAt = now;
      }
      cursorY = maxY + 124;
    }
    this.touchBoard(b);
    this.emit("layout");
    return { ok: true, ...auditBoardClearance(b) };
  }

  searchNodes(query) {
    const q = String(query || "").trim().toLowerCase();
    const nodes = this.getLiveNodes();
    if (!q) return nodes;
    return nodes.filter((n) => {
      if ((n.title || "").toLowerCase().includes(q)) return true;
      return (n.items || []).some((it) => (it.name || "").toLowerCase().includes(q) || (it.text || "").toLowerCase().includes(q));
    });
  }

  searchNodesAllBoards(query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return [];
    const hits = [];
    for (const b of this.getLiveBoards()) {
      for (const n of this.getLiveNodes(b)) {
        const match = (n.title || "").toLowerCase().includes(q) || (n.items || []).some((it) => (it.name || "").toLowerCase().includes(q) || (it.text || "").toLowerCase().includes(q));
        if (match) hits.push({ boardId: b.id, boardName: b.name, node: n });
      }
    }
    return hits;
  }

  recordStudyReview(nodeId, grade, opts = {}) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    if (!n || n.deletedAt) return null;
    const g = grade === 1 ? 1 : 3;
    const now = Number.isFinite(opts.now) ? Math.round(opts.now) : Date.now();
    this.pushHistory();
    const res = reviewNodeFsrs(n.srs, g, { now, hc: opts.hc });
    n.srs = res.srs;
    n.mastery = res.suggestedMastery;
    n.updatedAt = now;
    const today = getLocalDayKey(now);
    const curLog = sanitizeStudyLog(b.studyLog);
    const prevCount = curLog.day === today ? curLog.count : 0;
    const nextCount = opts.countTowardCap === false ? prevCount : (prevCount + 1);
    b.studyLog = { day: today, count: nextCount };
    this.touchBoard(b);
    this.emit("study");
    return { node: n, srs: res.srs, intervalDays: res.intervalDays, doneToday: nextCount, cap: DAILY_CAP_PER_BOARD };
  }

  toggleNodeHc(nodeId, forcedVal) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    if (!n || n.deletedAt) return false;
    const now = Date.now();
    const prev = sanitizeSrsState(n.srs);
    const nextHc = forcedVal !== undefined ? Boolean(forcedVal) : !(prev && prev.hc);
    this.pushHistory();
    n.srs = {
      s: prev ? prev.s : 0,
      d: prev ? prev.d : 0,
      due: nextHc ? now : (prev ? prev.due : 0),
      last: prev ? prev.last : now,
      reps: prev ? prev.reps : 0,
      lapses: prev ? (prev.lapses + (nextHc && !prev.hc ? 1 : 0)) : (nextHc ? 1 : 0),
      hc: nextHc,
      lastGrade: nextHc ? 1 : (prev ? prev.lastGrade : 0),
      lastDay: getLocalDayKey(now)
    };
    if (nextHc) n.mastery = 'red';
    n.updatedAt = now;
    this.touchBoard(b);
    this.emit("study");
    return nextHc;
  }

  addHqa(nodeId, q = "", a = "") {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    if (!n || n.deletedAt) return null;
    if (!Array.isArray(n.hqas)) n.hqas = [];
    if (n.hqas.length >= 20) return null;
    this.pushHistory();
    const entry = { id: uid("hq"), q: String(q || "").trim().slice(0, 160), a: String(a || "").trim().slice(0, 600) };
    n.hqas.push(entry);
    n.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("stack");
    return entry;
  }

  updateHqa(nodeId, hqaId, patch = {}, recordHistory = false) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    if (!n || n.deletedAt || !Array.isArray(n.hqas)) return false;
    const entry = n.hqas.find((x) => x.id === hqaId);
    if (!entry) return false;
    if (recordHistory) this.pushHistory();
    if (patch.q !== undefined) entry.q = String(patch.q || "").slice(0, 160);
    if (patch.a !== undefined) entry.a = String(patch.a || "").slice(0, 600);
    n.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("item");
    return true;
  }

  deleteHqa(nodeId, hqaId) {
    const b = this.getBoard();
    const n = b && b.nodes[nodeId];
    if (!n || n.deletedAt || !Array.isArray(n.hqas)) return false;
    const next = n.hqas.filter((x) => x.id !== hqaId);
    if (next.length === n.hqas.length) return false;
    this.pushHistory();
    n.hqas = next;
    n.updatedAt = Date.now();
    this.touchBoard(b);
    this.emit("stack");
    return true;
  }

  getStudyQueue(opts = {}) {
    return buildStudyQueue(this.getBoard(), { ...opts, frameId: opts.frameId !== undefined ? opts.frameId : this.ui.studyFrameId });
  }

  getTourFrames(board = this.getBoard()) {
    return this.getLiveFrames(board).sort((a, b) => (a.y - b.y) || (a.x - b.x));
  }

  stepFrameTour(dir = 1) {
    const frames = this.getTourFrames();
    if (!frames.length) { this.ui.focusFrameId = null; return null; }
    const curIdx = frames.findIndex((f) => f.id === this.ui.focusFrameId);
    const nextIdx = curIdx === -1 ? 0 : (curIdx + (dir < 0 ? -1 : 1) + frames.length) % frames.length;
    const target = frames[nextIdx];
    this.ui.focusNodeId = null;
    this.ui.focusFrameId = target.id;
    this.emit("focus");
    return target;
  }

  getFocusSet() {
    const fid = this.ui.focusNodeId;
    if (fid) {
      const set = new Set([fid]);
      for (const e of this.getLiveEdges()) {
        if (e.from === fid) set.add(e.to);
        if (e.to === fid) set.add(e.from);
      }
      return set;
    }
    const frameId = this.ui.focusFrameId;
    if (frameId) {
      const set = new Set();
      for (const n of this.getLiveNodes()) {
        if (n.frameId === frameId) set.add(n.id);
      }
      return set;
    }
    return null;
  }

  getColorFilterFocus() {
    const cf = String(this.ui.colorFilter || "").trim().toLowerCase();
    if (!cf) return null;
    const b = this.getBoard();
    const liveNodes = this.getLiveNodes(b);
    const unreadOnly = Boolean(this.ui.unreadOnly);
    const visibleIds = new Set();
    const matchNodeIds = new Set();
    const neighborNodeIds = new Set();
    const edgeIds = new Set();
    const frameIds = new Set();
    for (const n of liveNodes) {
      if (unreadOnly && n.mastery !== "red" && !(n.srs && n.srs.hc)) continue;
      visibleIds.add(n.id);
      if (matchesColorFilter(n.color, cf)) {
        matchNodeIds.add(n.id);
        if (n.frameId) frameIds.add(n.frameId);
      }
    }
    const nodeMap = b && b.nodes ? b.nodes : {};
    for (const e of this.getLiveEdges(b)) {
      if (!visibleIds.has(e.from) || !visibleIds.has(e.to)) continue;
      const ep = sanitizeEdgeProps(e);
      if (matchNodeIds.has(e.from) || matchNodeIds.has(e.to) || matchesColorFilter(ep.color, cf)) {
        edgeIds.add(e.id);
        if (!matchNodeIds.has(e.from)) neighborNodeIds.add(e.from);
        if (!matchNodeIds.has(e.to)) neighborNodeIds.add(e.to);
      }
    }
    for (const nid of neighborNodeIds) {
      const nn = nodeMap[nid];
      if (nn && nn.frameId) frameIds.add(nn.frameId);
    }
    return { colorFilter: cf, matchNodeIds, neighborNodeIds, edgeIds, frameIds };
  }

  exportState() {
    return cloneData(this.state);
  }

  importState(rawPayload) {
    const valid = validateBackupPayload(rawPayload);
    this.pushHistory();
    this.state = mergeAllBoards(this.state, valid.boards);
    this.emit("import");
    return true;
  }

  mergeRemoteState(remoteBoards) {
    this.state = mergeAllBoards(this.state, remoteBoards);
    this.emit("sync");
    return this.state;
  }
}
