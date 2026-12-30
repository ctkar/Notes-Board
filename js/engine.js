import { cloneData, createEmptyBoard, createInitialState, mergeAllBoards, parseImportPayload, sanitizeColor, sanitizeEdgeProps, uid, validateBackupPayload } from './data.js?v=v5';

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
      focusNodeId: null,
      selfTestMask: false,
      searchQuery: ''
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
        w: 220,
        h: n.items.length >= 2 ? 118 : 112,
        mastery: n.mastery,
        color: n.color,
        frameId: (n.frameKey && frameKeyMap.has(n.frameKey)) ? frameKeyMap.get(n.frameKey) : null,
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
    this.touchBoard(targetBoard);
    this.emit(parsed.mode === "board" ? "board" : "import");
    return {
      mode: parsed.mode,
      boardId: targetBoard.id,
      boardName: targetBoard.name,
      firstNodeId,
      frameCount: parsed.frames.length,
      nodeCount: parsed.nodes.length,
      edgeCount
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
      w: Number.isFinite(opts.w) ? opts.w : 220,
      h: Number.isFinite(opts.h) ? opts.h : 112,
      mastery: opts.mastery || "none",
      color: opts.color ? sanitizeColor(opts.color, "") : "",
      frameId: opts.frameId || null,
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
      id: uid("e"), from, to, label: String(label || "").trim().slice(0, 20),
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
    if (patch.label !== undefined) e.label = String(patch.label || "").trim().slice(0, 20);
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
    const cx = node.x + (node.w || 220) / 2;
    const cy = node.y + (node.h || 112) / 2;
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
    let cursorY = 80;
    for (const [gk, gNodes] of groups.entries()) {
      const idSet = new Set(gNodes.map((n) => n.id));
      const adj = new Map();
      const indeg = new Map();
      for (const n of gNodes) { adj.set(n.id, []); indeg.set(n.id, 0); }
      for (const e of edges) {
        if (idSet.has(e.from) && idSet.has(e.to)) {
          adj.get(e.from).push(e.to);
          indeg.set(e.to, (indeg.get(e.to) || 0) + 1);
        }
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
      const baseX = gk === "__free__" ? 80 : 110;
      const baseY = gk === "__free__" ? cursorY : cursorY + 46;
      let maxRows = 1;
      const colPos = new Map();
      for (const ck of colKeys) {
        const arr = cols.get(ck);
        arr.sort((a, z) => {
          const avgY = (nid) => {
            const parents = edges.filter((e) => e.to === nid && colPos.has(e.from)).map((e) => colPos.get(e.from));
            return parents.length ? parents.reduce((s, v) => s + v, 0) / parents.length : 0;
          };
          return avgY(a.id) - avgY(z.id) || a.y - z.y;
        });
        if (arr.length > maxRows) maxRows = arr.length;
        arr.forEach((n, idx) => {
          n.x = baseX + ck * 290;
          n.y = baseY + idx * 164;
          n.updatedAt = now;
          colPos.set(n.id, n.y);
        });
      }
      const blockW = Math.max(1, colKeys.length) * 290 + 40;
      const blockH = maxRows * 164 + 40;
      if (gk !== "__free__" && b.frames[gk] && !b.frames[gk].deletedAt) {
        b.frames[gk].x = baseX - 30;
        b.frames[gk].y = baseY - 46;
        b.frames[gk].w = blockW;
        b.frames[gk].h = blockH + 36;
        b.frames[gk].updatedAt = now;
      }
      cursorY += blockH + 96;
    }
    this.touchBoard(b);
    this.emit("layout");
    return true;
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

  getFocusSet() {
    const fid = this.ui.focusNodeId;
    if (!fid) return null;
    const set = new Set([fid]);
    for (const e of this.getLiveEdges()) {
      if (e.from === fid) set.add(e.to);
      if (e.to === fid) set.add(e.from);
    }
    return set;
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
