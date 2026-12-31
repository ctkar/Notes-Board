import { DAY_MS, fsrsRetrievability, getLocalDayKey, sanitizeHqas, sanitizeSrsState } from './study.js?v=v12';

const MASTERY_LABEL = { red: '未熟(紅)', yellow: '溫習中(黃)', green: '已熟(綠)', none: '未標記' };

function stripCloze(s) {
  return String(s || '').replace(/\{\{([^}]+)\}\}/g, '$1').trim();
}

export function compileBoardMarkdown(board) {
  if (!board) return "";
  const lines = [];
  lines.push('# 溫習白板知識圖譜：' + board.name);
  lines.push('');
  const frames = Object.values(board.frames || {}).filter((f) => !f.deletedAt);
  const frameMap = new Map(frames.map((f) => [f.id, f.title]));
  const nodes = Object.values(board.nodes || {}).filter((n) => !n.deletedAt);
  const edges = Object.values(board.edges || {}).filter((e) => !e.deletedAt);

  lines.push('## 1. 筆記節點與疊起資料夾 (' + nodes.length + ')');
  for (const n of nodes) {
    const tag = MASTERY_LABEL[n.mastery] || MASTERY_LABEL.none;
    const srs = sanitizeSrsState(n.srs);
    const hcTag = srs && srs.hc ? " [HC]" : "";
    const grp = n.frameId && frameMap.has(n.frameId) ? "｜分區：" + frameMap.get(n.frameId) : "";
    lines.push('### [' + tag + ']' + hcTag + ' ' + n.title + grp);
    for (const it of (n.items || [])) {
      const head = '- **[' + String(it.type || 'text').toUpperCase() + '] ' + it.name + '**';
      const body = stripCloze(it.text);
      const link = it.cloudUrl ? " (圖床: " + it.cloudUrl + ")" : "";
      lines.push(head + (body ? ": " + body : "") + link);
    }
    const hqas = sanitizeHqas(n.hqas);
    for (const hq of hqas) {
      lines.push('- **HQ&A**: Q: ' + hq.q + ' | A: ' + stripCloze(hq.a));
    }
    lines.push('');
  }

  lines.push('## 2. 脈絡聯繫線 (' + edges.length + ')');
  if (!edges.length) {
    lines.push('- (暫無聯繫線)');
  } else {
    const nodeTitle = (id) => (board.nodes[id] ? board.nodes[id].title : id);
    for (const e of edges) {
      const rel = e.label ? "--[" + e.label + "]-->" : "-->";
      lines.push('- ' + nodeTitle(e.from) + ' ' + rel + ' ' + nodeTitle(e.to));
    }
  }
  lines.push('');
  lines.push('---');
  lines.push('請根據以上筆記節點、疊起檔案與聯繫線脈絡：1) 整理核心考點表；2) 針對「未熟(紅)」節點出 5 條針對性自測題。');
  return lines.join('\n');
}

export function compileWeaknessMarkdown(board, opts = {}) {
  if (!board) return "";
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const today = getLocalDayKey(now);
  const frames = Object.values(board.frames || {}).filter((f) => !f.deletedAt);
  const frameMap = new Map(frames.map((f) => [f.id, f.title]));
  const nodes = Object.values(board.nodes || {}).filter((n) => !n.deletedAt);
  const hcList = [];
  const weakList = [];
  for (const n of nodes) {
    const srs = sanitizeSrsState(n.srs);
    const isHc = Boolean(srs && srs.hc);
    const isDue = Boolean(srs && srs.due && srs.due <= now);
    const isRed = n.mastery === 'red';
    if (!isHc && !isDue && !isRed) continue;
    const rPct = srs && srs.s > 0 ? Math.round(fsrsRetrievability(Math.max(0, (now - (srs.last || now)) / DAY_MS), srs.s) * 100) : null;
    const item = { n, srs, rPct };
    if (isHc) hcList.push(item);
    else weakList.push(item);
  }
  weakList.sort((a, b) => (a.rPct === null ? 50 : a.rPct) - (b.rPct === null ? 50 : b.rPct));
  const renderEntry = (entry) => {
    const { n, srs, rPct } = entry;
    const grp = n.frameId && frameMap.has(n.frameId) ? "｜分區：" + frameMap.get(n.frameId) : "";
    const stats = [];
    if (srs && srs.s > 0) stats.push("S=" + srs.s.toFixed(1) + "d");
    if (srs && srs.d > 0) stats.push("D=" + srs.d.toFixed(1));
    if (rPct !== null) stats.push("R=" + rPct + "%");
    if (srs && srs.lapses > 0) stats.push("忘=" + srs.lapses);
    const out = ["### " + n.title + grp + (stats.length ? " (" + stats.join(", ") + ")" : "")];
    for (const it of (n.items || [])) {
      const body = stripCloze(it.text);
      if (body) out.push("- [" + it.name + "] " + body);
    }
    for (const hq of sanitizeHqas(n.hqas)) {
      out.push("- [HQ&A] Q: " + hq.q + " | A: " + stripCloze(hq.a));
    }
    out.push('');
    return out;
  };
  const lines = [
    '# 弱點診斷清單：' + board.name + ' (' + today + ')',
    '',
    '## 1. Hypercorrection [HC] 自信錯題（最優先） (' + hcList.length + ')'
  ];
  if (!hcList.length) lines.push("- (暫無 HC 錯題)", "");
  else for (const entry of hcList) lines.push(...renderEntry(entry));
  lines.push('## 2. 未熟 / FSRS-6 到期卡片 (' + weakList.length + ')');
  if (!weakList.length) lines.push("- (今日暫無到期弱點卡)", "");
  else for (const entry of weakList) lines.push(...renderEntry(entry));
  const targetIds = new Set([...hcList, ...weakList].map((x) => x.n.id));
  const edges = Object.values(board.edges || {}).filter((e) => !e.deletedAt && (targetIds.has(e.from) || targetIds.has(e.to)));
  lines.push('## 3. 相關聯繫脈絡 (' + edges.length + ')');
  if (!edges.length) lines.push("- (暫無相關聯繫線)");
  else {
    const nodeTitle = (id) => (board.nodes[id] ? board.nodes[id].title : id);
    for (const e of edges) lines.push("- " + nodeTitle(e.from) + " " + (e.label ? "--[" + e.label + "]-->" : "-->") + " " + nodeTitle(e.to));
  }
  lines.push('', '---', '請用廣東話幫我分析：1) [HC] 自信錯題嘅核心誤區同防錯口訣；2) 用 notes-board-import/v1 格式輸出最多 5 張針對性補強卡（以雙大括號標記遮罩詞，並附 HQ&A）。');
  return lines.join('\n');
}
