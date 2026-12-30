export const SCHEMA_VER = 1;
export const DEFAULT_SUBJECTS = ['CHIN', 'ENG', 'MATH'];
export const SEMANTIC_COLORS = ['slate', 'blue', 'purple', 'rose', 'amber', 'sage'];
export const EDGE_STYLES = ['curve', 'straight', 'elbow'];
export const EDGE_DASHES = ['solid', 'dashed'];
export const EDGE_ARROWS = ['end', 'both', 'none'];

export function sanitizeColor(val, fallback = 'slate') {
  const s = String(val || '').trim().toLowerCase();
  return SEMANTIC_COLORS.includes(s) ? s : fallback;
}

export function sanitizeEdgeProps(edge = {}) {
  const style = EDGE_STYLES.includes(edge.style) ? edge.style : 'curve';
  const dash = EDGE_DASHES.includes(edge.dash) ? edge.dash : 'solid';
  const arrow = EDGE_ARROWS.includes(edge.arrow) ? edge.arrow : 'end';
  const color = sanitizeColor(edge.color, 'slate');
  return { style, dash, arrow, color };
}

export function sanitizeFrameProps(frame = {}) {
  return {
    color: sanitizeColor(frame.color, 'slate'),
    locked: Boolean(frame.locked),
    moveMembers: frame.moveMembers !== false
  };
}

export function uid(prefix = 'id') {
  return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

export function cloneData(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function createEmptyBoard(id, name, now = Date.now()) {
  return {
    id,
    name,
    updatedAt: now,
    deletedAt: 0,
    viewport: { x: 80, y: 80, scale: 1 },
    nodes: {},
    edges: {},
    frames: {}
  };
}

export function createInitialState(now = Date.now()) {
  const boards = {};
  for (const sub of DEFAULT_SUBJECTS) {
    boards[sub] = createEmptyBoard(sub, sub, now);
  }
  const n1 = {
    id: 'n_demo_1', title: '文言文核心實詞', x: 80, y: 120, w: 220, h: 112,
    mastery: 'yellow', frameId: null, updatedAt: now, deletedAt: 0,
    items: [{
      id: 'it_demo_1', type: 'text', name: '實詞筆記',
      text: '「顧」可解作 {{回頭看}} 或 {{拜訪}}；「走」古義係 {{跑}}。',
      blobId: '', cloudUrl: '', mime: 'text/plain', masks: []
    }]
  };
  const n2 = {
    id: 'n_demo_2', title: '課堂重點疊檔', x: 380, y: 70, w: 220, h: 118,
    mastery: 'red', frameId: null, updatedAt: now, deletedAt: 0,
    items: [
      {
        id: 'it_demo_2a', type: 'text', name: '修辭重點',
        text: '借代同借喻分別：借代靠 {{相關性}}，借喻靠 {{相似性}}。',
        blobId: '', cloudUrl: '', mime: 'text/plain', masks: []
      },
      {
        id: 'it_demo_2b', type: 'pdf', name: '歷屆例題.pdf',
        text: '可按右上角 + 號繼續疊加相片、PDF 或 Word。',
        blobId: '', cloudUrl: '', mime: 'application/pdf', masks: []
      }
    ]
  };
  const e1 = {
    id: 'e_demo_1', from: 'n_demo_1', to: 'n_demo_2', label: '例題對比', updatedAt: now, deletedAt: 0
  };
  boards.CHIN.nodes[n1.id] = n1;
  boards.CHIN.nodes[n2.id] = n2;
  boards.CHIN.edges[e1.id] = e1;
  return {
    schemaVer: SCHEMA_VER,
    activeBoardId: 'CHIN',
    boards
  };
}

export function sanitizeCloudUrl(url) {
  const s = String(url || '').trim();
  if (!s || !/^https:\/\//i.test(s)) return "";
  try {
    const u = new URL(s);
    return u.protocol === "https:" ? u.href : "";
  } catch (_) {
    return "";
  }
}

export function stripBinaryForCloud(board) {
  const copy = cloneData(board);
  const nodes = copy.nodes || {};
  for (const nid of Object.keys(nodes)) {
    const items = nodes[nid].items || [];
    for (const it of items) {
      it.cloudUrl = sanitizeCloudUrl(it.cloudUrl);
      if (it.rawBase64) delete it.rawBase64;
    }
  }
  return copy;
}

function mergeRecordMap(localMap = {}, remoteMap = {}) {
  const out = {};
  const keys = new Set([...Object.keys(localMap), ...Object.keys(remoteMap)]);
  for (const k of keys) {
    const a = localMap[k];
    const b = remoteMap[k];
    if (!a) { out[k] = cloneData(b); continue; }
    if (!b) { out[k] = cloneData(a); continue; }
    const ta = Math.max(Number(a.updatedAt) || 0, Number(a.deletedAt) || 0);
    const tb = Math.max(Number(b.updatedAt) || 0, Number(b.deletedAt) || 0);
    out[k] = tb > ta ? cloneData(b) : cloneData(a);
  }
  return out;
}

export function mergeBoard(localB, remoteB) {
  if (!localB) return cloneData(remoteB);
  if (!remoteB) return cloneData(localB);
  const la = Number(localB.updatedAt) || 0;
  const ra = Number(remoteB.updatedAt) || 0;
  const newer = ra > la ? remoteB : localB;
  return {
    id: localB.id || remoteB.id,
    name: newer.name,
    updatedAt: Math.max(la, ra),
    deletedAt: Math.max(Number(localB.deletedAt) || 0, Number(remoteB.deletedAt) || 0),
    viewport: cloneData(localB.viewport || remoteB.viewport || { x: 80, y: 80, scale: 1 }),
    nodes: mergeRecordMap(localB.nodes, remoteB.nodes),
    edges: mergeRecordMap(localB.edges, remoteB.edges),
    frames: mergeRecordMap(localB.frames, remoteB.frames)
  };
}

export function mergeAllBoards(localState, remoteBoards) {
  const next = cloneData(localState);
  if (!next.boards) next.boards = {};
  const rMap = remoteBoards || {};
  const ids = new Set([...Object.keys(next.boards), ...Object.keys(rMap)]);
  for (const bid of ids) {
    next.boards[bid] = mergeBoard(next.boards[bid], rMap[bid]);
  }
  if (!next.boards[next.activeBoardId] || next.boards[next.activeBoardId].deletedAt) {
    const live = Object.values(next.boards).find((b) => !b.deletedAt);
    next.activeBoardId = live ? live.id : 'CHIN';
  }
  return next;
}

export function validateBackupPayload(raw) {
  if (!raw || typeof raw !== 'object' || !raw.boards || typeof raw.boards !== 'object') {
    throw new Error('無效嘅備份 JSON 結構');
  }
  const clean = { schemaVer: SCHEMA_VER, activeBoardId: String(raw.activeBoardId || ""), boards: {} };
  for (const [bid, b] of Object.entries(raw.boards)) {
    if (!b || typeof b !== 'object') continue;
    clean.boards[bid] = {
      id: String(b.id || bid),
      name: String(b.name || bid).slice(0, 32),
      updatedAt: Number(b.updatedAt) || Date.now(),
      deletedAt: Number(b.deletedAt) || 0,
      viewport: b.viewport && typeof b.viewport === "object" ? {
        x: Number(b.viewport.x) || 0, y: Number(b.viewport.y) || 0, scale: Number(b.viewport.scale) || 1
      } : { x: 80, y: 80, scale: 1 },
      nodes: b.nodes && typeof b.nodes === "object" ? cloneData(b.nodes) : {},
      edges: b.edges && typeof b.edges === "object" ? cloneData(b.edges) : {},
      frames: b.frames && typeof b.frames === "object" ? cloneData(b.frames) : {}
    };
    const cb = stripBinaryForCloud(clean.boards[bid]);
    for (const n of Object.values(cb.nodes)) {
      if (n && typeof n === 'object') n.color = sanitizeColor(n.color, '');
    }
    for (const e of Object.values(cb.edges)) {
      if (e && typeof e === 'object') {
        const ep = sanitizeEdgeProps(e);
        e.style = ep.style;
        e.dash = ep.dash;
        e.arrow = ep.arrow;
        e.color = ep.color;
      }
    }
    for (const f of Object.values(cb.frames)) {
      if (f && typeof f === 'object') {
        const fp = sanitizeFrameProps(f);
        f.color = fp.color;
        f.locked = fp.locked;
        f.moveMembers = fp.moveMembers;
        f.w = Math.max(220, Number(f.w) || 520);
        f.h = Math.max(140, Number(f.h) || 340);
      }
    }
    clean.boards[bid] = cb;
  }
  if (!Object.keys(clean.boards).length) throw new Error("備份無任何科目白板");
  if (!clean.boards[clean.activeBoardId]) clean.activeBoardId = Object.keys(clean.boards)[0];
  return clean;
}

const IMPORT_FORMAT = 'notes-board-import/v1';
const IMPORT_MODES = ['board', 'node', 'flow'];
const VALID_MASTERIES = ['none', 'red', 'yellow', 'green'];

export function parseImportPayload(rawInput) {
  let text = String(rawInput || '').replace(/^\uFEFF/, '').trim();
  if (!text) throw new Error('請貼上 JSON 內容');
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('搵唔到有效 JSON 物件');
  let raw;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch (e) {
    throw new Error('JSON 格式錯誤：' + (e && e.message || e));
  }
  if (!raw || typeof raw !== 'object' || raw.format !== IMPORT_FORMAT) {
    throw new Error('必須係 notes-board-import/v1 格式');
  }
  const mode = IMPORT_MODES.includes(raw.mode) ? raw.mode : '';
  if (!mode) throw new Error('mode 必須係 board、node 或 flow');
  const boardName = String(raw.boardName || '').trim().slice(0, 32) || '匯入科目';

  const frames = [];
  const frameKeys = new Set();
  if (mode !== "node" && Array.isArray(raw.frames)) {
    for (const f of raw.frames.slice(0, 30)) {
      if (!f || typeof f !== 'object') continue;
      const key = String(f.key || '').trim().slice(0, 32);
      if (!key || frameKeys.has(key)) continue;
      frameKeys.add(key);
      const fp = sanitizeFrameProps(f);
      frames.push({
        key,
        title: String(f.title || '單元分區').trim().slice(0, 24) || '單元分區',
        color: fp.color,
        locked: fp.locked,
        moveMembers: fp.moveMembers,
        x: Number.isFinite(Number(f.x)) ? Math.round(Number(f.x)) : 0,
        y: Number.isFinite(Number(f.y)) ? Math.round(Number(f.y)) : 0,
        w: Math.max(220, Number.isFinite(Number(f.w)) ? Math.round(Number(f.w)) : 520),
        h: Math.max(140, Number.isFinite(Number(f.h)) ? Math.round(Number(f.h)) : 340)
      });
    }
  }

  const nodes = [];
  const nodeKeys = new Set();
  const srcNodes = Array.isArray(raw.nodes) ? (mode === "node" ? raw.nodes.slice(0, 1) : raw.nodes.slice(0, 120)) : [];
  for (let i = 0; i < srcNodes.length; i++) {
    const n = srcNodes[i];
    if (!n || typeof n !== 'object') continue;
    const key = String(n.key || ('n_' + (i + 1))).trim().slice(0, 32);
    if (!key || nodeKeys.has(key)) continue;
    nodeKeys.add(key);
    const rawItems = Array.isArray(n.items) ? n.items.slice(0, 20) : [];
    const items = [];
    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue;
      items.push({
        type: 'text',
        name: String(it.name || '筆記').trim().slice(0, 48) || '筆記',
        text: String(it.text || '')
      });
    }
    if (!items.length) items.push({ type: 'text', name: '筆記', text: '' });
    const mastery = VALID_MASTERIES.includes(n.mastery) ? n.mastery : 'none';
    const color = n.color ? sanitizeColor(n.color, '') : '';
    const fk = String(n.frameKey || '').trim();
    nodes.push({
      key,
      title: String(n.title || items[0].name || '新筆記').trim().slice(0, 48) || '新筆記',
      mastery,
      color,
      frameKey: frameKeys.has(fk) ? fk : null,
      x: Number.isFinite(Number(n.x)) ? Math.round(Number(n.x)) : (i % 3) * 290,
      y: Number.isFinite(Number(n.y)) ? Math.round(Number(n.y)) : Math.floor(i / 3) * 185,
      items
    });
  }
  if (mode !== 'board' && !nodes.length) throw new Error('JSON 內沒有任何節點');

  const edges = [];
  if (mode !== "node" && Array.isArray(raw.edges)) {
    for (const e of raw.edges.slice(0, 240)) {
      if (!e || typeof e !== 'object') continue;
      const from = String(e.from || '').trim();
      const to = String(e.to || '').trim();
      if (!from || !to || from === to || !nodeKeys.has(from) || !nodeKeys.has(to)) continue;
      const ep = sanitizeEdgeProps(e);
      edges.push({
        from,
        to,
        label: String(e.label || '').trim().slice(0, 20),
        style: ep.style,
        dash: ep.dash,
        arrow: ep.arrow,
        color: ep.color
      });
    }
  }

  return { mode, boardName, frames, nodes, edges };
}

export const NODE_LAYOUT_W = 224;
export const NODE_LAYOUT_H = 140;

export function estimateEdgeLabelWidth(str) {
  const s = String(str || '').trim();
  if (!s) return 24;
  let units = 0;
  for (const ch of s) units += ch.charCodeAt(0) > 127 ? 12.6 : 7.4;
  return Math.max(36, Math.ceil(units + 22));
}

export function edgeLabelGap(label) {
  const s = String(label || '').trim();
  if (!s) return 104;
  return Math.max(156, estimateEdgeLabelWidth(s) + 52);
}
