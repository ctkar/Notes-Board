import assert from 'node:assert/strict';
import fsV9 from 'node:fs';
import { computeEdgeGeometry } from '../js/view.js';
import { SEMANTIC_COLORS, COLOR_LABELS, isCustomHue, parseCustomHue, hexToHueToken, sanitizeColor, formatColorLabel, matchesColorFilter, parseImportPayload, createInitialState, mergeAllBoards, sanitizeCloudUrl, stripBinaryForCloud, validateBackupPayload, NODE_LAYOUT_W, NODE_LAYOUT_H, estimateEdgeLabelWidth, splitTitleBadge, auditBoardClearance } from '../js/data.js';
import { NotesEngine, MAX_HISTORY } from '../js/engine.js';
import { compileBoardMarkdown, compileWeaknessMarkdown } from '../js/export.js';
import { FSRS6_W, DAILY_CAP_PER_BOARD, DAY_MS, fsrsRetrievability, fsrsIntervalDays, reviewNodeFsrs, splitSpeechSentences, createStaticStudyTimer, getLocalDayKey } from '../js/study.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  [PASS] ' + name);
}

console.log('Running Notes-Board Headless Invariant Suite...');

test('1. Subject boards strictly isolated (CHIN vs ENG)', () => {
  const eng = new NotesEngine(createInitialState(1000));
  eng.setActiveBoard('ENG');
  eng.addNode({ title: 'Grammar Tenses', x: 50, y: 50 });
  assert.equal(eng.getLiveNodes(eng.getBoard('ENG')).length, 1);
  assert.equal(eng.getLiveNodes(eng.getBoard('CHIN')).length, 2);
});

test('2. Stacked folder >=2 heterogeneous items conservation', () => {
  const eng = new NotesEngine(createInitialState(1000));
  const n = eng.addNode({ title: '物理公式', item: { type: 'text', name: '口訣', text: 'F={{ma}}' } });
  eng.addItemToNode(n.id, { type: 'photo', name: '黑板相.jpg', blobId: 'b1' });
  eng.addItemToNode(n.id, { type: 'pdf', name: 'PastPaper.pdf', blobId: 'b2' });
  assert.equal(eng.getBoard().nodes[n.id].items.length, 3);
  eng.deleteItem(n.id, eng.getBoard().nodes[n.id].items[2].id);
  assert.equal(eng.getBoard().nodes[n.id].items.length, 2);
});

test('3. 20-step Undo/Redo cap & exact state restoration', () => {
  const eng = new NotesEngine(createInitialState(1000));
  const startCount = eng.getLiveNodes().length;
  for (let i = 0; i < MAX_HISTORY + 5; i++) {
    eng.addNode({ title: 'N' + i, x: i * 10, y: i * 10 });
  }
  assert.equal(eng.undoStack.length, MAX_HISTORY);
  assert.equal(eng.getLiveNodes().length, startCount + MAX_HISTORY + 5);
  assert.equal(eng.undo(), true);
  assert.equal(eng.getLiveNodes().length, startCount + MAX_HISTORY + 4);
  assert.equal(eng.redo(), true);
  assert.equal(eng.getLiveNodes().length, startCount + MAX_HISTORY + 5);
});

test('4. Edge label edit & Image Occlusion mask conservation', () => {
  const eng = new NotesEngine(createInitialState(1000));
  const e = eng.getLiveEdges()[0];
  eng.updateEdgeLabel(e.id, '因果推理');
  assert.equal(eng.getBoard().edges[e.id].label, '因果推理');
  const n = eng.getLiveNodes()[0];
  const mk = eng.addImageMask(n.id, n.items[0].id, { x: 0.1, y: 0.2, w: 0.3, h: 0.1 });
  assert.equal(eng.getBoard().nodes[n.id].items[0].masks.length, 1);
  eng.removeImageMask(n.id, n.items[0].id, mk.id);
  assert.equal(eng.getBoard().nodes[n.id].items[0].masks.length, 0);
});

test('5. AI autoLayoutEdgesOnly untangles positions without altering manual frame grouping', () => {
  const eng = new NotesEngine(createInitialState(1000));
  eng.setActiveBoard('MATH');
  const f = eng.addFrame({ title: '微積分', x: 0, y: 0, w: 400, h: 300 });
  const a = eng.addNode({ title: '極限', x: 100, y: 100 });
  const b = eng.addNode({ title: '導數', x: 100, y: 100 });
  eng.addEdge(a.id, b.id, '推導');
  assert.equal(eng.getBoard().nodes[a.id].frameId, f.id);
  assert.equal(eng.getBoard().nodes[b.id].frameId, f.id);
  eng.autoLayoutEdgesOnly();
  const na = eng.getBoard().nodes[a.id];
  const nb = eng.getBoard().nodes[b.id];
  assert.equal(na.frameId, f.id);
  assert.equal(nb.frameId, f.id);
  assert.notEqual(na.x, nb.x);
});

test('6. Cloud-Local updatedAt union merge never wipes newer local offline notes', () => {
  const local = createInitialState(1000);
  const remote = createInitialState(1000);
  local.boards.CHIN.nodes.n_local = { id: 'n_local', title: '本機新筆記', x: 10, y: 10, w: 200, h: 100, mastery: 'red', frameId: null, updatedAt: 2000, deletedAt: 0, items: [] };
  remote.boards.CHIN.nodes.n_cloud = { id: 'n_cloud', title: '雲端舊機筆記', x: 20, y: 20, w: 200, h: 100, mastery: 'green', frameId: null, updatedAt: 2500, deletedAt: 0, items: [] };
  remote.boards.CHIN.nodes.n_demo_1.title = '雲端更新版';
  remote.boards.CHIN.nodes.n_demo_1.updatedAt = 3000;
  const merged = mergeAllBoards(local, remote.boards);
  assert.ok(merged.boards.CHIN.nodes.n_local, 'local note must survive');
  assert.ok(merged.boards.CHIN.nodes.n_cloud, 'remote note must survive');
  assert.equal(merged.boards.CHIN.nodes.n_demo_1.title, '雲端更新版');
});

test('7. stripBinaryForCloud blocks Base64 data URLs from Firestore', () => {
  const st = createInitialState(1000);
  st.boards.CHIN.nodes.n_demo_1.items[0].cloudUrl = 'data:image/png;base64,AAA';
  st.boards.CHIN.nodes.n_demo_2.items[0].cloudUrl = 'https://res.cloudinary.com/demo/image/upload/v1/note.webp';
  const safe = stripBinaryForCloud(st.boards.CHIN);
  assert.equal(safe.nodes.n_demo_1.items[0].cloudUrl, '');
  assert.ok(safe.nodes.n_demo_2.items[0].cloudUrl.startsWith('https://'));
});

test('8. Gemini Markdown export compiles stacked items + labeled edges', () => {
  const st = createInitialState(1000);
  const md = compileBoardMarkdown(st.boards.CHIN);
  assert.ok(md.includes('文言文核心實詞'));
  assert.ok(md.includes('歷屆例題.pdf'));
  assert.ok(md.includes('--[例題對比]-->'));
  assert.ok(!md.includes('{{'));
});

test('9. Security: sanitizeCloudUrl & validateBackupPayload block javascript:/data:/http: URLs', () => {
  assert.equal(sanitizeCloudUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeCloudUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeCloudUrl('http://insecure.example.com/a.pdf'), '');
  assert.equal(sanitizeCloudUrl('https://res.cloudinary.com/demo/image/upload/note.webp'), 'https://res.cloudinary.com/demo/image/upload/note.webp');
  const bad = createInitialState(1000);
  bad.boards.CHIN.nodes.n_demo_1.items[0].cloudUrl = 'javascript:alert(1)';
  const clean = validateBackupPayload(bad);
  assert.equal(clean.boards.CHIN.nodes.n_demo_1.items[0].cloudUrl, '');
});

test('10. Frame resize/rename/color/lock + Undo/Redo never deletes nodes', () => {
  const eng = new NotesEngine(createInitialState(1000));
  eng.setActiveBoard('MATH');
  const f = eng.addFrame({ title: '舊分區', x: 0, y: 0, w: 500, h: 400 });
  const n1 = eng.addNode({ title: '框內卡', x: 20, y: 20 });
  const n2 = eng.addNode({ title: '邊緣卡', x: 250, y: 200 });
  assert.equal(eng.getBoard().nodes[n1.id].frameId, f.id);
  assert.equal(eng.getBoard().nodes[n2.id].frameId, f.id);
  eng.updateFrame(f.id, { title: '微積分', color: 'purple', locked: true, moveMembers: false, w: 260, h: 200 });
  assert.equal(eng.getLiveNodes().length, 2);
  assert.equal(eng.getBoard().frames[f.id].title, '微積分');
  assert.equal(eng.getBoard().frames[f.id].color, 'purple');
  assert.equal(eng.getBoard().frames[f.id].locked, true);
  assert.equal(eng.getBoard().frames[f.id].w, 260);
  assert.equal(eng.getBoard().nodes[n1.id].frameId, f.id);
  assert.equal(eng.getBoard().nodes[n2.id].frameId, null);
  const stackBeforeLockedMove = eng.undoStack.length;
  eng.moveFrameWithNodes(f.id, 120, 120);
  assert.equal(eng.getBoard().frames[f.id].x, 0);
  assert.equal(eng.undoStack.length, stackBeforeLockedMove);
  assert.equal(eng.undo(), true);
  assert.equal(eng.getBoard().frames[f.id].title, '舊分區');
  assert.equal(eng.getBoard().frames[f.id].w, 500);
  assert.equal(eng.getBoard().frames[f.id].locked, false);
  assert.equal(eng.getBoard().nodes[n2.id].frameId, f.id);
  assert.equal(eng.redo(), true);
  assert.equal(eng.getBoard().frames[f.id].title, '微積分');
  assert.equal(eng.getBoard().nodes[n2.id].frameId, null);
});

test('11. Edge 5-props & validateBackupPayload sanitize invalid enums/colors', () => {
  const eng = new NotesEngine(createInitialState(1000));
  const e = eng.getLiveEdges()[0];
  eng.updateEdge(e.id, { label: '推導', style: 'elbow', dash: 'dashed', arrow: 'both', color: 'blue' });
  const savedE = eng.getBoard().edges[e.id];
  assert.equal(savedE.style, 'elbow');
  assert.equal(savedE.dash, 'dashed');
  assert.equal(savedE.arrow, 'both');
  assert.equal(savedE.color, 'blue');
  const bad = createInitialState(1000);
  bad.boards.CHIN.nodes.n_demo_1.color = 'amber';
  bad.boards.CHIN.nodes.n_demo_2.color = 'neon';
  bad.boards.CHIN.edges.e_demo_1.style = 'zigzag';
  bad.boards.CHIN.edges.e_demo_1.dash = 'evil';
  bad.boards.CHIN.edges.e_demo_1.arrow = 'none';
  bad.boards.CHIN.edges.e_demo_1.color = 'bad_color';
  bad.boards.CHIN.frames.f1 = { id: 'f1', title: 'F', x: 0, y: 0, w: 50, h: 50, color: 'bad', updatedAt: 1000, deletedAt: 0 };
  const clean = validateBackupPayload(bad);
  assert.equal(clean.boards.CHIN.nodes.n_demo_1.color, 'amber');
  assert.equal(clean.boards.CHIN.nodes.n_demo_2.color, '');
  assert.equal(clean.boards.CHIN.edges.e_demo_1.style, 'curve');
  assert.equal(clean.boards.CHIN.edges.e_demo_1.dash, 'solid');
  assert.equal(clean.boards.CHIN.edges.e_demo_1.arrow, 'none');
  assert.equal(clean.boards.CHIN.edges.e_demo_1.color, 'slate');
  assert.equal(clean.boards.CHIN.frames.f1.color, 'slate');
  assert.equal(clean.boards.CHIN.frames.f1.w, 220);
  assert.equal(clean.boards.CHIN.frames.f1.h, 140);
});

test('12. notes-board-import/v1 handles board/flow/node, sanitizes enums & supports 1-step Undo', () => {
  const eng = new NotesEngine(createInitialState(1000));
  const flowJson = [
    '```json',
    JSON.stringify({
      format: 'notes-board-import/v1',
      mode: 'flow',
      frames: [{ key: 'f1', title: 'Unit 1', color: 'bad_c', x: 0, y: 0, w: 80, h: 90 }],
      nodes: [
        { key: 'a', title: 'A', mastery: 'red', color: 'blue', frameKey: 'f1', x: 20, y: 40, items: [{ type: 'photo', name: 'Evil', text: '{{key}}', rawBase64: 'AAA', cloudUrl: 'javascript:alert(1)' }] },
        { key: 'b', title: 'B', mastery: 'invalid', color: 'neon', frameKey: 'missing', x: 320, y: 40, items: [{ type: 'text', name: 'Note', text: 'Body' }] }
      ],
      edges: [{ from: 'a', to: 'b', label: '因果', style: 'elbow', dash: 'dashed', arrow: 'both', color: 'purple' }, { from: 'a', to: 'ghost', label: 'drop' }]
    }),
    '```'
  ].join('\n');
  const res = eng.importGeminiPayload(flowJson, { anchorX: 100, anchorY: 100 });
  assert.equal(res.mode, 'flow');
  assert.equal(res.frameCount, 1);
  assert.equal(res.nodeCount, 2);
  assert.equal(res.edgeCount, 1);
  const importedNode = eng.getBoard().nodes[res.firstNodeId];
  assert.equal(importedNode.items[0].type, 'text');
  assert.equal(importedNode.items[0].cloudUrl, '');
  assert.equal(importedNode.items[0].rawBase64, undefined);
  const f = eng.getBoard().frames[importedNode.frameId];
  assert.equal(f.color, 'slate');
  assert.equal(f.w, 220);
  assert.equal(eng.undo(), true);
  assert.equal(eng.getLiveNodes().length, 2);
  const bRes = eng.importGeminiPayload(JSON.stringify({
    format: 'notes-board-import/v1', mode: 'board', boardName: 'ICT_New',
    nodes: [{ key: 'n1', title: 'HTML', mastery: 'yellow', items: [{ type: 'text', name: 'Tag', text: '<div>' }] }]
  }));
  assert.equal(bRes.mode, 'board');
  assert.equal(eng.getLiveNodes(eng.getBoard('CHIN')).length, 2);
  assert.equal(eng.getLiveNodes(eng.getBoard(bRes.boardId)).length, 1);
});

test('13. renameBoard & deleteBoard soft-delete with last-board guard & Undo', () => {
  const eng = new NotesEngine(createInitialState(1000));
  const tmpB = eng.addBoard('xcv x');
  assert.equal(eng.renameBoard(tmpB.id, 'ICT'), true);
  assert.equal(eng.getBoard(tmpB.id).name, 'ICT');
  assert.equal(eng.deleteBoard(tmpB.id), true);
  assert.ok(eng.getBoard(tmpB.id).deletedAt > 0);
  assert.equal(eng.getLiveBoards().some((b) => b.id === tmpB.id), false);
  assert.equal(eng.undo(), true);
  assert.equal(eng.getBoard(tmpB.id).deletedAt, 0);
  for (const b of eng.getLiveBoards().slice(0, -1)) eng.deleteBoard(b.id);
  const last = eng.getLiveBoards()[0];
  assert.equal(eng.deleteBoard(last.id), false);
});

test('14. v6 edge label clearance & vertical stagger on import & autoLayout', () => {
  const eng = new NotesEngine(createInitialState(1000));
  eng.setActiveBoard('ENG');
  const longLbl = '十二個中文字嘅超長標籤測試';
  const flow = JSON.stringify({
    format: 'notes-board-import/v1', mode: 'flow',
    frames: [{ key: 'f1', title: 'Chain', color: 'blue', x: 0, y: 0, w: 720, h: 220 }],
    nodes: [
      { key: 'a', title: 'A', frameKey: 'f1', x: 30, y: 60, items: [{ type: 'text', name: 'N', text: '1' }] },
      { key: 'b', title: 'B', frameKey: 'f1', x: 290, y: 60, items: [{ type: 'text', name: 'N', text: '2' }] },
      { key: 'c', title: 'C', frameKey: 'f1', x: 550, y: 60, items: [{ type: 'text', name: 'N', text: '3' }] },
      { key: 'd', title: 'D', frameKey: 'f1', x: 810, y: 60, items: [{ type: 'text', name: 'N', text: '4' }] }
    ],
    edges: [
      { from: 'a', to: 'b', label: '觸發惡性循環' },
      { from: 'b', to: 'c', label: '四層模架' },
      { from: 'c', to: 'd', label: longLbl },
      { from: 'a', to: 'c', label: '黃金五步' }
    ]
  });
  const r = eng.importGeminiPayload(flow, { anchorX: 0, anchorY: 0 });
  assert.equal(r.nodeCount, 4);
  const impNodes = eng.getLiveNodes().sort((x, y) => x.x - y.x);
  const [na, nb, nc, nd] = impNodes;
  const gapAB = nb.x - (na.x + NODE_LAYOUT_W);
  const gapBC = nc.x - (nb.x + NODE_LAYOUT_W);
  const gapCD = nd.x - (nc.x + NODE_LAYOUT_W);
  assert.ok(gapAB >= estimateEdgeLabelWidth('觸發惡性循環') + 40, 'gapAB too small: ' + gapAB);
  assert.ok(gapBC >= estimateEdgeLabelWidth('四層模架') + 40, 'gapBC too small: ' + gapBC);
  assert.ok(gapCD >= estimateEdgeLabelWidth(longLbl) + 40, 'gapCD too small: ' + gapCD);
  const fr = eng.getBoard().frames[na.frameId];
  assert.ok(fr.x + fr.w >= nd.x + NODE_LAYOUT_W + 24, "frame did not expand horizontally");
  const mxAC = (na.x + nc.x + NODE_LAYOUT_W) / 2;
  const myAC = (na.y + NODE_LAYOUT_H / 2 + nc.y + NODE_LAYOUT_H / 2) / 2;
  const hitB = (mxAC > nb.x && mxAC < nb.x + NODE_LAYOUT_W && myAC + 11 > nb.y && myAC - 11 < nb.y + NODE_LAYOUT_H);
  assert.equal(hitB, false, "skip-edge label overlaps intermediate card B");
  assert.equal(eng.undo(), true);
  assert.equal(eng.getLiveNodes().length, 0);

  const f2 = eng.addFrame({ title: 'Cross', x: 0, y: 0, w: 420, h: 320 });
  const a1 = eng.addNode({ title: 'A1', x: 20, y: 20 });
  const a2 = eng.addNode({ title: 'A2', x: 20, y: 120 });
  const b1 = eng.addNode({ title: 'B1', x: 200, y: 20 });
  const b2 = eng.addNode({ title: 'B2', x: 200, y: 120 });
  eng.addEdge(a1.id, b1.id, '觸發惡性循環');
  eng.addEdge(a1.id, b2.id, '四層模架');
  eng.addEdge(a2.id, b1.id, '黃金五步');
  eng.addEdge(a2.id, b2.id, '因果');
  const prevX = b1.x;
  eng.autoLayoutEdgesOnly();
  const bObj = eng.getBoard();
  for (const id of [a1.id, a2.id, b1.id, b2.id]) assert.equal(bObj.nodes[id].frameId, f2.id);
  assert.ok(bObj.nodes[b1.id].x - (bObj.nodes[a1.id].x + NODE_LAYOUT_W) >= 156, 'autoLayout gap < 156');
  const mids = eng.getLiveEdges().map((e) => {
    const u = bObj.nodes[e.from];
    const v = bObj.nodes[e.to];
    return { mx: (u.x + v.x + NODE_LAYOUT_W) / 2, my: (u.y + v.y + NODE_LAYOUT_H) / 2, w: estimateEdgeLabelWidth(e.label) };
  });
  for (let i = 0; i < mids.length; i++) {
    for (let j = i + 1; j < mids.length; j++) {
      const overlap = Math.abs(mids[i].mx - mids[j].mx) < (mids[i].w + mids[j].w) / 2 && Math.abs(mids[i].my - mids[j].my) < 24;
      assert.equal(overlap, false, "autoLayout edge labels collide: " + i + " vs " + j);
    }
  }
  const f2After = bObj.frames[f2.id];
  for (const id of [a1.id, a2.id, b1.id, b2.id]) {
    const n = bObj.nodes[id];
    assert.ok(f2After.x + f2After.w >= n.x + NODE_LAYOUT_W + 20);
    assert.ok(f2After.y + f2After.h >= n.y + NODE_LAYOUT_H + 20);
  }
  assert.equal(eng.undo(), true);
  assert.equal(eng.getBoard().nodes[b1.id].x, prevX);
});

test('15. v7 AABB zero-overlap (horizontal+vertical+stack), pin preservation, title badge & all-board search', () => {
  const b1 = splitTitleBadge('Note 1A：PTCG-Arena 架構');
  assert.equal(b1.badge, '1A');
  assert.equal(b1.cleanTitle, 'PTCG-Arena 架構');
  const b2 = splitTitleBadge('普通無編號標題');
  assert.equal(b2.badge, '');
  assert.equal(b2.cleanTitle, '普通無編號標題');

  const eng = new NotesEngine(createInitialState(1000));
  eng.setActiveBoard('MATH');
  const gridJson = JSON.stringify({
    format: 'notes-board-import/v1', mode: 'flow',
    frames: [{ key: 'f4', title: 'PTCG 憲法', color: 'slate', x: 0, y: 0, w: 720, h: 360 }],
    nodes: [
      { key: 'n1a', title: 'Note 1A：PTCG-Arena 架構', frameKey: 'f4', x: 20, y: 40, items: [{ type: 'text', name: '1', text: '{{key}}' }, { type: 'text', name: '2', text: 'b' }, { type: 'text', name: '3', text: 'c' }] },
      { key: 'n1b', title: 'Note 1B：四層模組拆分', frameKey: 'f4', x: 310, y: 40, items: [{ type: 'text', name: '1', text: 'a' }, { type: 'text', name: '2', text: 'b' }] },
      { key: 'n1c', title: 'Note 1C：紅線維護閉環', frameKey: 'f4', x: 600, y: 40, items: [{ type: 'text', name: '1', text: 'a' }, { type: 'text', name: '2', text: 'b' }] },
      { key: 'n2a', title: 'Note 2A：閱讀障礙規約', frameKey: 'f4', x: 20, y: 210, items: [{ type: 'text', name: '1', text: 'a' }, { type: 'text', name: '2', text: 'b' }] },
      { key: 'n2b', title: 'Note 2B：雙核思維總律', frameKey: 'f4', x: 310, y: 210, items: [{ type: 'text', name: '1', text: 'a' }, { type: 'text', name: '2', text: 'b' }] },
      { key: 'n2c', title: 'Note 2C：跨專案通用憲法', frameKey: 'f4', x: 600, y: 210, items: [{ type: 'text', name: '1', text: 'a' }, { type: 'text', name: '2', text: 'b' }] }
    ],
    edges: [
      { from: 'n1a', to: 'n1b', label: '拆解四層模組架構' },
      { from: 'n1b', to: 'n1c', label: '鎖死紅線與維護閉環' },
      { from: 'n1a', to: 'n2a', label: '套用四步公式實戰' },
      { from: 'n2a', to: 'n2b', label: '配對核心思維與分段鎖' },
      { from: 'n2b', to: 'n2c', label: '輸出黃金四步公式' }
    ]
  });
  const imp = eng.importGeminiPayload(gridJson, { anchorX: 0, anchorY: 0 });
  assert.equal(imp.health.overlapCount, 0, "import AABB overlap: " + JSON.stringify(imp.health));
  assert.equal(imp.health.unmaskedCount, 5);
  const auditAfterImport = auditBoardClearance(eng.getBoard());
  assert.equal(auditAfterImport.overlapCount, 0);

  const pinNode = eng.getLiveNodes()[0];
  eng.updateNode(pinNode.id, { pinned: true, x: 55, y: 77 });
  const layRes = eng.autoLayoutEdgesOnly();
  assert.equal(layRes.ok, true);
  assert.equal(eng.getBoard().nodes[pinNode.id].x, 55, "pinned node x must not move");
  assert.equal(eng.getBoard().nodes[pinNode.id].y, 77, "pinned node y must not move");

  const hits = eng.searchNodesAllBoards('文言文');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].boardId, 'CHIN');
  assert.equal(eng.state.activeBoardId, 'MATH');
});

test('16. v8 FSRS-6 21-weight math, 90% retention, HC priority, 15/day cap & Undo', () => {
  assert.equal(FSRS6_W.length, 21);
  assert.ok(Math.abs(fsrsRetrievability(10, 10) - 0.9) < 0.0001);
  assert.equal(fsrsIntervalDays(10, 0.9), 10);
  const t0 = new Date(2026, 11, 31, 9, 0, 0).getTime();
  const firstGood = reviewNodeFsrs(null, 3, { now: t0 });
  assert.ok(Math.abs(firstGood.srs.s - 2.3065) < 0.001);
  assert.equal(firstGood.intervalDays, 2);
  assert.equal(firstGood.suggestedMastery, 'yellow');
  const laterGood = reviewNodeFsrs(firstGood.srs, 3, { now: t0 + 3 * DAY_MS });
  assert.ok(laterGood.srs.s > firstGood.srs.s);
  const lapseHc = reviewNodeFsrs(laterGood.srs, 1, { now: t0 + 10 * DAY_MS, hc: true });
  assert.ok(lapseHc.srs.s < laterGood.srs.s);
  assert.equal(lapseHc.srs.hc, true);
  assert.equal(lapseHc.suggestedMastery, 'red');
  assert.equal(lapseHc.intervalDays, 0);
  assert.equal(lapseHc.srs.due, t0 + 10 * DAY_MS + 600000);
  const sameDayGood = reviewNodeFsrs(lapseHc.srs, 3, { now: t0 + 10 * DAY_MS + 900000 });
  assert.ok(sameDayGood.srs.s >= lapseHc.srs.s);
  assert.equal(sameDayGood.srs.hc, false);

  const eng = new NotesEngine(createInitialState(t0));
  eng.setActiveBoard('MATH');
  const ids = [];
  for (let i = 0; i < 18; i++) ids.push(eng.addNode({ title: "Card " + i, x: i * 10, y: 0 }).id);
  eng.toggleNodeHc(ids[12], true);
  const q0 = eng.getStudyQueue({ now: t0 });
  assert.equal(q0.cap, DAILY_CAP_PER_BOARD);
  assert.equal(q0.queue.length, 15);
  assert.equal(q0.queue[0].id, ids[12]);
  const rev = eng.recordStudyReview(ids[12], 3, { now: t0 });
  assert.equal(rev.doneToday, 1);
  assert.equal(eng.getBoard().nodes[ids[12]].srs.hc, false);
  assert.equal(eng.undo(), true);
  assert.equal(eng.getBoard().nodes[ids[12]].srs.hc, true);
  assert.equal(eng.getBoard().studyLog.count, 0);
});

test('17. v8 HQ&A CRUD, studyLog merge, import sanitization & single-frame focus tour', () => {
  const t0 = new Date(2026, 11, 31, 10, 0, 0).getTime();
  const eng = new NotesEngine(createInitialState(t0));
  eng.setActiveBoard('ENG');
  const f1 = eng.addFrame({ title: "Unit A", x: 0, y: 0, w: 400, h: 300 });
  const f2 = eng.addFrame({ title: "Unit B", x: 500, y: 0, w: 400, h: 300 });
  const n1 = eng.addNode({ title: "Grammar 1", x: 40, y: 40 });
  const n2 = eng.addNode({ title: "Grammar 2", x: 540, y: 40 });
  const hq = eng.addHqa(n1.id, "Why past tense?", "Completed {{action}}.");
  assert.equal(eng.getBoard().nodes[n1.id].hqas.length, 1);
  eng.updateHqa(n1.id, hq.id, { a: "Finished {{event}}." }, false);
  assert.ok(eng.getBoard().nodes[n1.id].hqas[0].a.includes("Finished"));
  const local = eng.exportState();
  local.boards.ENG.studyLog = { day: getLocalDayKey(t0), count: 6 };
  const remote = eng.exportState();
  remote.boards.ENG.studyLog = { day: getLocalDayKey(t0), count: 11 };
  const merged = mergeAllBoards(local, remote.boards);
  assert.equal(merged.boards.ENG.studyLog.count, 11);
  const clean = validateBackupPayload(merged);
  assert.equal(clean.boards.ENG.nodes[n1.id].hqas[0].a, "Finished {{event}}.");
  eng.deleteHqa(n1.id, hq.id);
  assert.equal(eng.getBoard().nodes[n1.id].hqas.length, 0);

  const t1 = eng.stepFrameTour(1);
  assert.equal(t1.id, f1.id);
  const fs1 = eng.getFocusSet();
  assert.equal(fs1.has(n1.id), true);
  assert.equal(fs1.has(n2.id), false);
  const t2 = eng.stepFrameTour(1);
  assert.equal(t2.id, f2.id);
  const imp = eng.importGeminiPayload(JSON.stringify({
    format: 'notes-board-import/v1', mode: 'node',
    nodes: [{ key: 'k1', title: 'HC Card', hc: true, hqas: [{ q: 'Q1', a: 'A1' }], items: [{ type: 'text', name: 'N', text: '{{ans}}' }] }]
  }));
  const impNode = eng.getBoard().nodes[imp.firstNodeId];
  assert.equal(impNode.srs.hc, true);
  assert.equal(impNode.hqas.length, 1);
});

test('18. v8 TTS sentence splitter, 60s static timer & weakness Gemini export', () => {
  const zhChunks = splitSpeechSentences('第一句講{{核心概念}}。第二句好長好長，需要按標點分開，確保平板朗讀唔會截斷！', { lang: 'zh-HK', maskCloze: true, maxLen: 22 });
  assert.ok(zhChunks.length >= 2);
  assert.ok(zhChunks[0].includes('空格'));
  assert.ok(!zhChunks[0].includes('核心概念'));
  const enChunks = splitSpeechSentences('Memory uses {{stability}}. Review at ninety percent.', { lang: 'en-US', maskCloze: false });
  assert.equal(enChunks.length, 2);
  assert.ok(enChunks[0].includes('stability'));

  let fakeNow = 1000000;
  let activeTimers = 0;
  const timer = createStaticStudyTimer({
    nowFn: () => fakeNow,
    setIntervalFn: (fn, ms) => { assert.equal(ms, 60000); activeTimers++; return activeTimers; },
    clearIntervalFn: () => { activeTimers = Math.max(0, activeTimers - 1); }
  });
  timer.start('15m');
  assert.equal(activeTimers, 1);
  assert.equal(timer.snapshot().label, '15m');
  fakeNow += 5 * 60000;
  assert.equal(timer.tick().label, '10m');
  fakeNow += 10 * 60000;
  const fin = timer.tick();
  assert.equal(fin.done, true);
  assert.equal(fin.label, '夠鐘唞下');
  assert.equal(activeTimers, 0);
  timer.start('flow');
  fakeNow += 4 * 60000;
  assert.equal(timer.snapshot().label, '+4m');
  timer.pause();
  assert.equal(activeTimers, 0);

  const st = createInitialState(fakeNow);
  st.boards.CHIN.nodes.n_demo_1.mastery = "green";
  st.boards.CHIN.nodes.n_demo_1.srs = { s: 40, d: 3, due: fakeNow + 40 * DAY_MS, last: fakeNow, reps: 5, lapses: 0, hc: false, lastGrade: 3, lastDay: getLocalDayKey(fakeNow) };
  st.boards.CHIN.nodes.n_demo_2.srs = { s: 0.2, d: 8.5, due: fakeNow, last: fakeNow, reps: 2, lapses: 1, hc: true, lastGrade: 1, lastDay: getLocalDayKey(fakeNow) };
  st.boards.CHIN.nodes.n_demo_2.hqas = [{ id: "h1", q: "分別係咩？", a: "借代靠{{相關}}，借喻靠{{相似}}" }];
  const wmd = compileWeaknessMarkdown(st.boards.CHIN, { now: fakeNow });
  assert.ok(wmd.includes("課堂重點疊檔"));
  assert.ok(wmd.includes("[HQ&A]"));
  assert.ok(!wmd.includes("{{"));
  assert.ok(!wmd.includes("### 文言文核心實詞"));
});

test('19. v9 obstacle-avoiding edges, parallel split, frame CSS color & dock button', () => {
  const n1 = { id: 'n1', x: 100, y: 60, w: 224, h: 150 };
  const n2 = { id: 'n2', x: 100, y: 320, w: 224, h: 150 };
  const n3 = { id: 'n3', x: 100, y: 580, w: 224, h: 150 };
  const direct = computeEdgeGeometry(n1, n2, 'elbow', { obstacles: [n1, n2, n3] });
  assert.equal(direct.detoured, false);
  const jump = computeEdgeGeometry(n1, n3, 'elbow', { obstacles: [n1, n2, n3] });
  assert.equal(jump.detoured, true);
  assert.equal(jump.hitCount, 0);
  assert.ok(jump.mx > n2.x + n2.w || jump.mx < n2.x);
  const pA = computeEdgeGeometry(n1, n2, 'elbow', { obstacles: [n1, n2], pairOffset: -18 });
  const pB = computeEdgeGeometry(n2, n1, 'elbow', { obstacles: [n1, n2], pairOffset: 18 });
  assert.ok(Math.abs(pA.x1 - pB.x2) >= 20);
  const cssTxt = fsV9.readFileSync(new URL('../css/app.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(cssTxt.includes(':where(.group-frame)'));
  const frameRule = cssTxt.match(/(?:^|\n)\.group-frame\s*\{([^}]*)\}/);
  assert.ok(frameRule, 'Missing .group-frame rule in css/app.css');
  assert.ok(frameRule[1].includes('var(--sc-border)'), '.group-frame border must use var(--sc-border)');
  assert.ok(!frameRule[1].includes('var(--border-strong)'), '.group-frame must not hardcode var(--border-strong)');
  assert.ok(!frameRule[1].includes('--sc-line:'), '.group-frame must not reset --sc-line at class specificity');
  const lockedRule = cssTxt.match(/\.group-frame\[data-locked="true"\]\s*\{([^}]*)\}/);
  assert.ok(lockedRule && lockedRule[1].includes('var(--sc-border)'), 'Locked .group-frame must use var(--sc-border)');
  const htmlTxt = fsV9.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(htmlTxt.indexOf('id="btnAddFrame"') > 0 && htmlTxt.indexOf('id="btnAddFrame"') < htmlTxt.indexOf('id="aiPopover"'));
});

test('20. v13 single-source 12 colors, strict #hex sanitizer, negative word cases & filter', () => {
  assert.equal(SEMANTIC_COLORS.length, 12);
  for (const c of SEMANTIC_COLORS) {
    assert.ok(Object.prototype.hasOwnProperty.call(COLOR_LABELS, c) && COLOR_LABELS[c].length > 0, 'Missing label for ' + c);
  }
  const viewTxt = fsV9.readFileSync(new URL('../js/view.js', import.meta.url), 'utf8');
  const appTxt = fsV9.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  assert.ok(!/\b(?:const|let|var)\s+COLOR_LABELS\b/.test(viewTxt), 'js/view.js must not duplicate COLOR_LABELS');
  assert.ok(!/\b(?:const|let|var)\s+COLOR_LABELS\b/.test(appTxt), 'js/app.js must not duplicate COLOR_LABELS');

  assert.equal(hexToHueToken('#DDEEFF', true), 'h:248');
  assert.equal(hexToHueToken('#DEF', true), 'h:248');
  assert.equal(hexToHueToken('ddeeff', false), 'h:248');
  assert.equal(hexToHueToken('ddeeff', true), null);
  assert.equal(hexToHueToken('bad', true), null);
  assert.equal(hexToHueToken('ace', true), null);
  assert.equal(hexToHueToken('add', true), null);
  assert.equal(hexToHueToken('facade', true), null);
  assert.equal(hexToHueToken('bad', false), 'h:300');
  assert.equal(hexToHueToken('#808080', true), 'slate');
  assert.equal(hexToHueToken('#FFFFFF', true), 'slate');
  assert.equal(hexToHueToken('#000000', true), 'slate');
  assert.equal(hexToHueToken('javascript:1', false), null);
  assert.equal(isCustomHue('h:0'), true);
  assert.equal(isCustomHue('h:359'), true);
  assert.equal(isCustomHue('h:360'), false);
  assert.equal(isCustomHue('h:-1'), false);
  assert.equal(isCustomHue('h:05'), false);
  assert.equal(parseCustomHue('h:0'), 0);
  assert.equal(parseCustomHue('blue'), null);

  for (const badWord of ['bad', 'ace', 'add', 'facade', 'ddeeff', 'h:360', 'h:05', 'bad;color:red']) {
    assert.equal(sanitizeColor(badWord, 'slate'), 'slate', 'sanitizeColor must reject: ' + badWord);
    assert.equal(sanitizeColor(badWord, ''), '', 'sanitizeColor empty fallback must reject: ' + badWord);
  }
  assert.equal(sanitizeColor('#DDEEFF', ''), 'h:248');
  assert.equal(sanitizeColor('#DEF', ''), 'h:248');
  assert.match(sanitizeColor('#BAD', 'slate'), /^h:\d+$/);
  assert.equal(formatColorLabel('teal'), '松石');
  assert.equal(formatColorLabel('h:0'), '色相 0°');
  assert.equal(formatColorLabel('h:248'), '色相 248°');
  assert.equal(formatColorLabel('none'), '預設無色');

  assert.equal(matchesColorFilter('rose', ''), true);
  assert.equal(matchesColorFilter('', 'none'), true);
  assert.equal(matchesColorFilter('rose', 'none'), false);
  assert.equal(matchesColorFilter('h:248', 'h:248'), true);
  assert.equal(matchesColorFilter('h:247', 'h:248'), false);
  const eng = new NotesEngine(createInitialState(1000));
  assert.equal(eng.ui.colorFilter, '');
  const n1 = eng.addNode({ title: 'Hex卡', color: '#DDEEFF', x: 20, y: 20 });
  assert.equal(eng.getBoard().nodes[n1.id].color, 'h:248');
  eng.updateNode(n1.id, { color: 'facade' });
  assert.equal(eng.getBoard().nodes[n1.id].color, '');
  eng.updateNode(n1.id, { color: '#DDEEFF' });
  assert.equal(eng.getBoard().nodes[n1.id].color, 'h:248');
  const e1 = eng.getLiveEdges()[0];
  eng.updateEdge(e1.id, { color: 'ace' });
  assert.equal(eng.getBoard().edges[e1.id].color, 'slate');
  eng.updateEdge(e1.id, { color: '#DDEEFF' });
  assert.equal(eng.getBoard().edges[e1.id].color, 'h:248');
  const f1 = eng.addFrame({ title: 'Hex框', color: '#DDEEFF', x: 0, y: 0, w: 320, h: 240 });
  assert.equal(eng.getBoard().frames[f1.id].color, 'h:248');
  eng.updateFrame(f1.id, { color: 'bad' });
  assert.equal(eng.getBoard().frames[f1.id].color, 'slate');

  const imp = parseImportPayload(JSON.stringify({
    format: 'notes-board-import/v1',
    mode: 'flow',
    frames: [{ key: 'f1', title: 'F', color: '#DDEEFF', x: 0, y: 0, w: 300, h: 240 }],
    nodes: [
      { key: 'n1', title: 'N1', color: 'h:120', frameKey: 'f1', x: 36, y: 56, items: [{ type: 'text', name: 'T', text: 'ok' }] },
      { key: 'n2', title: 'N2', color: 'facade', frameKey: 'f1', x: 300, y: 56, items: [{ type: 'text', name: 'T', text: 'ok' }] }
    ],
    edges: []
  }));
  assert.equal(imp.frames[0].color, 'h:248');
  assert.equal(imp.nodes[0].color, 'h:120');
  assert.equal(imp.nodes[1].color, '');

  const cssTxt = fsV9.readFileSync(new URL('../css/app.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const lightCustom = cssTxt.match(/(?:^|\n)\[data-color="custom"\]\s*\{([^}]*)\}/);
  const darkCustom = cssTxt.match(/html\[data-theme="dark"\]\s+\[data-color="custom"\]\s*\{([^}]*)\}/);
  const wheelBlock = cssTxt.match(/\.hue-wheel\s*\{([^}]*)\}/);
  assert.ok(lightCustom && lightCustom[1].includes('--sc-h') && lightCustom[1].includes('oklch('), 'Missing light custom hue rule');
  assert.ok(darkCustom && darkCustom[1].includes('--sc-h') && darkCustom[1].includes('oklch('), 'Missing dark custom hue rule');
  assert.ok(wheelBlock && wheelBlock[1].includes('conic-gradient('), 'Missing conic-gradient wheel');
  const htmlTxt = fsV9.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const btnMatch = htmlTxt.match(/<button[^>]*id="btnColorFilter"[^>]*>/);
  assert.ok(btnMatch && !btnMatch[0].includes('only-study'), '#btnColorFilter must be universal (no only-study)');
  assert.ok(htmlTxt.includes('id="colorFilterPopover"'), 'Missing #colorFilterPopover');
});

test('21. v14 color filter 1-hop context focus, same-color dashed edge, no neighbor-pair leak & intersections', () => {
  const eng = new NotesEngine(createInitialState(1000));
  const demoIds = eng.getLiveNodes().map((n) => n.id);
  if (demoIds.length) eng.deleteNodes(demoIds);
  assert.equal(eng.getLiveNodes().length, 0);
  assert.equal(eng.getLiveEdges().length, 0);

  const nTarget = eng.addNode({ title: 'T', color: 'rose', mastery: 'red', x: 20, y: 40 });
  const nNbr1 = eng.addNode({ title: 'N1', color: 'blue', mastery: 'red', x: 420, y: 40 });
  const nNbr2 = eng.addNode({ title: 'N2', color: 'amber', mastery: 'green', x: 700, y: 40 });
  const nFar = eng.addNode({ title: 'F', color: 'olive', mastery: 'green', x: 20, y: 400 });
  const nIso = eng.addNode({ title: 'I', color: 'sage', mastery: 'green', x: 320, y: 400 });
  const nDashSrc = eng.addNode({ title: 'DS', color: 'teal', mastery: 'green', x: 1080, y: 40 });
  const nDashDst = eng.addNode({ title: 'DD', color: 'plum', mastery: 'green', x: 1380, y: 40 });
  const nNone = eng.addNode({ title: 'NONE', color: '', mastery: 'green', x: 1080, y: 380 });
  const nHex = eng.addNode({ title: 'HEX', color: '#DDEEFF', mastery: 'green', x: 1380, y: 380 });

  const fTarget = eng.addFrame({ title: 'FT', color: 'slate', x: 0, y: 0, w: 320, h: 240 });
  const fNbr = eng.addFrame({ title: 'FN', color: 'slate', x: 400, y: 0, w: 620, h: 240 });
  const fFar = eng.addFrame({ title: 'FF', color: 'slate', x: 0, y: 360, w: 620, h: 240 });

  const b = eng.getBoard();
  b.edges.e_t1 = { id: 'e_t1', from: nTarget.id, to: nNbr1.id, label: 'L1', style: 'curve', dash: 'solid', arrow: 'end', color: 'blue', updatedAt: 1000, deletedAt: 0 };
  b.edges.e_t2 = { id: 'e_t2', from: nNbr2.id, to: nTarget.id, label: 'L2', style: 'curve', dash: 'solid', arrow: 'end', color: 'amber', updatedAt: 1000, deletedAt: 0 };
  b.edges.e_t3 = { id: 'e_t3', from: nNbr1.id, to: nNbr2.id, label: 'LEAK', style: 'curve', dash: 'solid', arrow: 'end', color: 'blue', updatedAt: 1000, deletedAt: 0 };
  b.edges.e_t4 = { id: 'e_t4', from: nDashSrc.id, to: nDashDst.id, label: 'TRIP', style: 'curve', dash: 'dashed', arrow: 'end', color: 'rose', updatedAt: 1000, deletedAt: 0 };
  b.edges.e_t5 = { id: 'e_t5', from: nFar.id, to: nIso.id, label: 'DEF', style: 'curve', dash: 'solid', arrow: 'end', color: 'slate', updatedAt: 1000, deletedAt: 0 };
  b.edges.e_t6 = { id: 'e_t6', from: nNone.id, to: nIso.id, label: 'N0', style: 'curve', dash: 'solid', arrow: 'end', color: 'slate', updatedAt: 1000, deletedAt: 0 };
  b.edges.e_t7 = { id: 'e_t7', from: nHex.id, to: nFar.id, label: 'HX', style: 'curve', dash: 'solid', arrow: 'end', color: 'h:248', updatedAt: 1000, deletedAt: 0 };

  eng.ui.colorFilter = '';
  assert.equal(eng.getColorFilterFocus(), null);

  eng.ui.colorFilter = 'rose';
  const cf = eng.getColorFilterFocus();
  assert.ok(cf);
  assert.equal(cf.matchNodeIds.size, 1);
  assert.equal(cf.matchNodeIds.has(nTarget.id), true);
  assert.equal(cf.edgeIds.has('e_t1'), true);
  assert.equal(cf.edgeIds.has('e_t2'), true);
  assert.equal(cf.edgeIds.has('e_t3'), false, 'Neighbor-to-neighbor unrelated edge must stay dimmed');
  assert.equal(cf.edgeIds.has('e_t4'), true, 'Same-color dashed edge must highlight');
  assert.equal(cf.edgeIds.has('e_t5'), false);
  assert.equal(cf.edgeIds.has('e_t6'), false);
  assert.equal(cf.edgeIds.has('e_t7'), false);
  assert.equal(cf.neighborNodeIds.has(nNbr1.id), true);
  assert.equal(cf.neighborNodeIds.has(nNbr2.id), true);
  assert.equal(cf.neighborNodeIds.has(nDashSrc.id), true);
  assert.equal(cf.neighborNodeIds.has(nDashDst.id), true);
  assert.equal(cf.neighborNodeIds.has(nFar.id), false);
  assert.equal(cf.neighborNodeIds.has(nIso.id), false);
  assert.equal(cf.neighborNodeIds.has(nNone.id), false);
  assert.equal(cf.neighborNodeIds.has(nHex.id), false);
  assert.equal(cf.frameIds.has(fTarget.id), true);
  assert.equal(cf.frameIds.has(fNbr.id), true);
  assert.equal(cf.frameIds.has(fFar.id), false);

  eng.ui.unreadOnly = true;
  const cfUnread = eng.getColorFilterFocus();
  assert.equal(cfUnread.edgeIds.has('e_t1'), true);
  assert.equal(cfUnread.edgeIds.has('e_t2'), false, 'Green neighbor hidden by unreadOnly must drop edge');
  assert.equal(cfUnread.neighborNodeIds.has(nNbr1.id), true);
  assert.equal(cfUnread.neighborNodeIds.has(nNbr2.id), false);
  eng.ui.unreadOnly = false;

  eng.ui.colorFilter = 'none';
  const cfNone = eng.getColorFilterFocus();
  assert.equal(cfNone.matchNodeIds.has(nNone.id), true);
  assert.equal(cfNone.edgeIds.has('e_t6'), true);
  assert.equal(cfNone.edgeIds.has('e_t5'), false, 'none filter must not light unrelated default slate edges');
  assert.equal(cfNone.neighborNodeIds.has(nIso.id), true);

  eng.ui.colorFilter = 'h:248';
  const cfHex = eng.getColorFilterFocus();
  assert.equal(cfHex.matchNodeIds.has(nHex.id), true);
  assert.equal(cfHex.edgeIds.has('e_t7'), true);
  assert.equal(cfHex.neighborNodeIds.has(nFar.id), true);

  eng.ui.focusNodeId = nTarget.id;
  const fs = eng.getFocusSet();
  assert.equal(fs.has(nTarget.id), true);
  assert.equal(fs.has(nNbr1.id), true);
  assert.equal(fs.has(nNbr2.id), true);
  assert.equal(fs.has(nDashSrc.id), false);

  const cssTxtV14 = fsV9.readFileSync(new URL('../css/app.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const nbrRule = cssTxtV14.match(/(?:^|\n)\.node-card\.filter-neighbor\s*\{([^}]*)\}/);
  assert.ok(nbrRule && /opacity\s*:\s*0\.85\b/.test(nbrRule[1]), "Missing .node-card.filter-neighbor opacity: 0.85");
  const viewTxtV14 = fsV9.readFileSync(new URL('../js/view.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(viewTxtV14.includes('if (colorFilter && !matchesColorFilter('), false);
  assert.equal(viewTxtV14.includes('if (colorFilter && (!matchesColorFilter('), false);
  assert.equal(viewTxtV14.includes('const isRelated = !dimmed && ('), true);
});

console.log('ALL ' + passed + ' TESTS PASSED.');
