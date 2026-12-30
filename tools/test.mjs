import assert from 'node:assert/strict';
import { createInitialState, mergeAllBoards, sanitizeCloudUrl, stripBinaryForCloud, validateBackupPayload } from '../js/data.js';
import { NotesEngine, MAX_HISTORY } from '../js/engine.js';
import { compileBoardMarkdown } from '../js/export.js';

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

console.log('ALL ' + passed + ' TESTS PASSED.');
