const MASTERY_LABEL = { red: '未熟(紅)', yellow: '溫習中(黃)', green: '已熟(綠)', none: '未標記' };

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
    const grp = n.frameId && frameMap.has(n.frameId) ? "｜分區：" + frameMap.get(n.frameId) : "";
    lines.push('### [' + tag + '] ' + n.title + grp);
    for (const it of (n.items || [])) {
      const head = '- **[' + String(it.type || 'text').toUpperCase() + '] ' + it.name + '**';
      const body = String(it.text || "").replace(/\{\{([^}]+)\}\}/g, "$1").trim();
      const link = it.cloudUrl ? " (圖床: " + it.cloudUrl + ")" : "";
      lines.push(head + (body ? ": " + body : "") + link);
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
