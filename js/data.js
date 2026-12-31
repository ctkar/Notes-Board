import { mergeStudyLog, sanitizeHqas, sanitizeSrsState, sanitizeStudyLog } from './study.js?v=v13';

export const SCHEMA_VER = 1;
export const DEFAULT_SUBJECTS = ['CHIN', 'ENG', 'MATH'];
export const SEMANTIC_COLORS = ['slate', 'blue', 'sky', 'indigo', 'purple', 'plum', 'rose', 'coral', 'amber', 'olive', 'sage', 'teal'];
export const COLOR_LABELS = {
  slate: '岩灰', blue: '靛藍', sky: '晴藍', indigo: '深靛',
  purple: '煙紫', plum: '梅粉', rose: '莓紅', coral: '珊瑚',
  amber: '琥珀', olive: '橄欖', sage: '苔綠', teal: '松石'
};
export const CUSTOM_HUE_RE = /^h:(?:[0-9]|[1-9]\d|[12]\d\d|3[0-5]\d)$/;
export const EDGE_STYLES = ['curve', 'straight', 'elbow'];
export const EDGE_DASHES = ['solid', 'dashed'];
export const EDGE_ARROWS = ['end', 'both', 'none'];
export const NODE_LAYOUT_W = 224;
export const NODE_LAYOUT_H = 148;

export function isCustomHue(val) {
  return CUSTOM_HUE_RE.test(String(val || '').trim().toLowerCase());
}

export function parseCustomHue(val) {
  const s = String(val || '').trim().toLowerCase();
  if (!CUSTOM_HUE_RE.test(s)) return null;
  return Number(s.slice(2));
}

export function hexToHueToken(raw, requireHash = false) {
  const re = requireHash ? /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/ : /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
  const m = String(raw || '').trim().match(re);
  if (!m) return null;
  let hex = m[1].toLowerCase();
  if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const lr = lin(r);
  const lg = lin(g);
  const lb = lin(b);
  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_;
  const okb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;
  if (Math.hypot(a, okb) < 0.008) return 'slate';
  let hue = Math.round((Math.atan2(okb, a) * 180) / Math.PI);
  if (hue < 0) hue += 360;
  if (hue >= 360) hue -= 360;
  return 'h:' + hue;
}

export function sanitizeColor(val, fallback = 'slate') {
  const s = String(val || '').trim().toLowerCase();
  if (!s) return fallback;
  if (SEMANTIC_COLORS.includes(s) || CUSTOM_HUE_RE.test(s)) return s;
  const hx = hexToHueToken(s, true);
  return hx || fallback;
}

export function formatColorLabel(val) {
  const s = String(val || '').trim().toLowerCase();
  if (!s || s === 'none') return '預設無色';
  if (Object.prototype.hasOwnProperty.call(COLOR_LABELS, s)) return COLOR_LABELS[s];
  const h = parseCustomHue(s);
  return h === null ? '預設無色' : ('色相 ' + h + '°');
}

export function matchesColorFilter(nodeColor, filterVal) {
  const f = String(filterVal || '').trim().toLowerCase();
  if (!f) return true;
  const nc = String(nodeColor || '').trim().toLowerCase();
  if (f === 'none') return !nc;
  return nc === f;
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
    studyLog: { day: '', count: 0 },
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
    id: 'n_demo_1', title: '文言文核心實詞', x: 80, y: 120, w: NODE_LAYOUT_W, h: NODE_LAYOUT_H,
    mastery: 'yellow', frameId: null, updatedAt: now, deletedAt: 0,
    items: [{
      id: 'it_demo_1', type: 'text', name: '實詞筆記',
      text: '「顧」可解作 {{回頭看}} 或 {{拜訪}}；「走」古義係 {{跑}}。',
      blobId: '', cloudUrl: '', mime: 'text/plain', masks: []
    }]
  };
  const n2 = {
    id: 'n_demo_2', title: '課堂重點疊檔', x: 480, y: 70, w: NODE_LAYOUT_W, h: NODE_LAYOUT_H,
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
    studyLog: mergeStudyLog(localB.studyLog, remoteB.studyLog),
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
    cb.studyLog = sanitizeStudyLog(b.studyLog);
    for (const n of Object.values(cb.nodes)) {
      if (n && typeof n === 'object') {
        n.color = sanitizeColor(n.color, '');
        n.pinned = Boolean(n.pinned);
        n.w = NODE_LAYOUT_W;
        if (n.srs) n.srs = sanitizeSrsState(n.srs);
        if (Array.isArray(n.hqas)) n.hqas = sanitizeHqas(n.hqas);
      }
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
      pinned: Boolean(n.pinned),
      hc: Boolean(n.hc),
      hqas: sanitizeHqas(n.hqas),
      frameKey: frameKeys.has(fk) ? fk : null,
      x: Number.isFinite(Number(n.x)) ? Math.round(Number(n.x)) : (i % 3) * 400,
      y: Number.isFinite(Number(n.y)) ? Math.round(Number(n.y)) : Math.floor(i / 3) * 232,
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
        label: String(e.label || '').trim().slice(0, 24),
        style: ep.style,
        dash: ep.dash,
        arrow: ep.arrow,
        color: ep.color
      });
    }
  }

  return { mode, boardName, frames, nodes, edges };
}

export function estimateEdgeLabelWidth(str) {
  const s = String(str || '').trim();
  if (!s) return 24;
  let units = 0;
  for (const ch of s) units += ch.charCodeAt(0) > 127 ? 13.4 : 8.0;
  return Math.max(40, Math.ceil(units + 26));
}

export function edgeLabelGap(label) {
  const s = String(label || '').trim();
  if (!s) return 112;
  return Math.max(168, estimateEdgeLabelWidth(s) + 56);
}

export function splitTitleBadge(rawTitle) {
  const s = String(rawTitle || '').trim();
  if (!s) return { badge: '', cleanTitle: '' };
  const m = s.match(/^(?:Note\s+|Step\s+|Ch\.?\s*|Part\s+)?([A-Za-z]?\d+[A-Za-z]?|Note\s+[A-Za-z0-9.\-]+)\s*[：:\-—]\s*(.+)$/i);
  if (m && m[2] && m[2].trim()) {
    const b = m[1].replace(/^Note\s+/i, '').trim().slice(0, 10);
    return { badge: b, cleanTitle: m[2].trim() };
  }
  return { badge: '', cleanTitle: s };
}

export function computeEdgeMidpoint(a, z, style = "curve") {
  const aw = NODE_LAYOUT_W;
  const ah = Math.max(NODE_LAYOUT_H, Number(a.h) || NODE_LAYOUT_H);
  const zw = NODE_LAYOUT_W;
  const zh = Math.max(NODE_LAYOUT_H, Number(z.h) || NODE_LAYOUT_H);
  const acx = a.x + aw / 2;
  const acy = a.y + ah / 2;
  const zcx = z.x + zw / 2;
  const zcy = z.y + zh / 2;
  const dx = zcx - acx;
  const dy = zcy - acy;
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
  return { mx: (x1 + x2) / 2, my: (y1 + y2) / 2, dir };
}

export function auditBoardClearance(board) {
  if (!board) return { overlapCount: 0, nodeLabelOverlaps: 0, labelCollisions: 0, unmaskedCount: 0, totalNodes: 0, totalEdges: 0 };
  const nodes = Object.values(board.nodes || {}).filter((n) => n && !n.deletedAt);
  const edges = Object.values(board.edges || {}).filter((e) => e && !e.deletedAt && board.nodes[e.from] && !board.nodes[e.from].deletedAt && board.nodes[e.to] && !board.nodes[e.to].deletedAt);
  const nodeBoxes = nodes.map((n) => {
    const multi = (n.items || []).length >= 2;
    const h = Math.max(NODE_LAYOUT_H, Number(n.h) || NODE_LAYOUT_H);
    return {
      id: n.id,
      x1: n.x - 2,
      y1: n.y - (multi ? 10 : 0) - 2,
      x2: n.x + NODE_LAYOUT_W + (multi ? 10 : 0) + 2,
      y2: n.y + h + 2
    };
  });
  let unmaskedCount = 0;
  for (const n of nodes) {
    const hasMask = (n.items || []).some((it) => /\{\{[^}]+\}\}/.test(String(it.text || "")) || (Array.isArray(it.masks) && it.masks.length > 0));
    if (!hasMask) unmaskedCount++;
  }
  const pending = [];
  for (const e of edges) {
    const lbl = String(e.label || "").trim();
    if (!lbl) continue;
    const a = board.nodes[e.from];
    const z = board.nodes[e.to];
    const mid = computeEdgeMidpoint(a, z, e.style);
    pending.push({ id: e.id, mx: mid.mx, my: mid.my, w: estimateEdgeLabelWidth(lbl) });
  }
  pending.sort((a, z) => a.mx - z.mx || a.my - z.my);
  const placed = [];
  let labelCollisions = 0;
  let nodeLabelOverlaps = 0;
  const yOffsets = [0, 28, -28, 56, -56, 84, -84, 112, -112];
  for (const item of pending) {
    let cy = item.my;
    let foundFree = false;
    for (const dy of yOffsets) {
      const candY = item.my + dy;
      const hitLbl = placed.some((p) => Math.abs(item.mx - p.mx) < (item.w + p.w) / 2 + 6 && Math.abs(candY - p.cy) < 26);
      if (!hitLbl) { cy = candY; foundFree = true; break; }
    }
    if (!foundFree) labelCollisions++;
    placed.push({ mx: item.mx, cy, w: item.w });
    const lx1 = item.mx - item.w / 2;
    const lx2 = item.mx + item.w / 2;
    const ly1 = cy - 12;
    const ly2 = cy + 12;
    for (const nb of nodeBoxes) {
      if (lx2 > nb.x1 && lx1 < nb.x2 && ly2 > nb.y1 && ly1 < nb.y2) {
        nodeLabelOverlaps++;
        break;
      }
    }
  }
  return {
    overlapCount: nodeLabelOverlaps + labelCollisions,
    nodeLabelOverlaps,
    labelCollisions,
    unmaskedCount,
    totalNodes: nodes.length,
    totalEdges: edges.length
  };
}
