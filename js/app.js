import { NODE_LAYOUT_W, NODE_LAYOUT_H, SEMANTIC_COLORS, createInitialState, sanitizeEdgeProps, uid } from './data.js?v=v7';
import { putBlob, uploadToCloudinary } from './idb.js?v=v7';
import { NotesEngine } from './engine.js?v=v7';
import { getCurrentUser, loadLocalState, saveLocalState, signInGoogle, syncWithCloud } from './net.js?v=v7';
import { compileBoardMarkdown } from './export.js?v=v7';
import { CanvasController } from './canvas.js?v=v7';
import { WhiteboardView, makeIcon, setBtnContent, setPopoverRow } from './view.js?v=v7';

const els = {
  sidebar: document.getElementById("sidebar"),
  sidebarScrim: document.getElementById("sidebarScrim"),
  boardList: document.getElementById("boardList"),
  activeBoardTitle: document.getElementById("activeBoardTitle"),
  stage: document.getElementById("canvasStage"),
  world: document.getElementById("worldLayer"),
  framesLayer: document.getElementById("framesLayer"),
  edgesLayer: document.getElementById("edgesLayer"),
  nodesLayer: document.getElementById("nodesLayer"),
  edgeLabelsLayer: document.getElementById("edgeLabelsLayer"),
  guideH: document.getElementById("snapGuideH"),
  guideV: document.getElementById("snapGuideV"),
  marquee: document.getElementById("marqueeBox"),
  emptyHint: document.getElementById("emptyHint"),
  healthBar: document.getElementById("healthBar"),
  healthBarTxt: document.getElementById("healthBarTxt"),
  healthBarUndo: document.getElementById("healthBarUndo"),
  healthBarClose: document.getElementById("healthBarClose"),
  morePopover: document.getElementById("morePopover"),
  aiPopover: document.getElementById("aiPopover"),
  btnMoreMenu: document.getElementById("btnMoreMenu"),
  btnAIMenu: document.getElementById("btnAIMenu"),
  backupAgeNote: document.getElementById("backupAgeNote"),
  syncDot: document.getElementById("syncDot"),
  zoomHud: document.getElementById("zoomHud"),
  minimapBox: document.getElementById("minimapBox"),
  minimapCanvas: document.getElementById("minimapCanvas"),
  detailDrawer: document.getElementById("detailDrawer"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  toastBox: document.getElementById("toastBox"),
  searchInput: document.getElementById("searchInput"),
  btnSearchScope: document.getElementById("btnSearchScope"),
  searchResults: document.getElementById("searchResults"),
  hiddenFileInput: document.getElementById("hiddenFileInput"),
  hiddenJsonInput: document.getElementById("hiddenJsonInput")
};

const saved = loadLocalState();
const engine = new NotesEngine(saved || createInitialState());
let pendingStackNodeId = null;
let toastTimer = 0;
let healthTimer = 0;

function toast(msg) {
  els.toastBox.textContent = String(msg).slice(0, 18);
  els.toastBox.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toastBox.classList.add("hidden"), 2000);
}

function hideHealthBar() {
  if (healthTimer) { clearTimeout(healthTimer); healthTimer = 0; }
  els.healthBar.classList.add("hidden");
}

function showHealthBar(text, allowUndo = false) {
  els.healthBarTxt.textContent = String(text || "");
  els.healthBarUndo.classList.toggle("hidden", !allowUndo);
  els.healthBar.classList.remove("hidden");
  if (healthTimer) clearTimeout(healthTimer);
  healthTimer = setTimeout(hideHealthBar, 9000);
}

function closeAllPopovers() {
  els.morePopover.classList.add("hidden");
  els.aiPopover.classList.add("hidden");
  els.btnMoreMenu.setAttribute("aria-expanded", "false");
  els.btnAIMenu.setAttribute("aria-expanded", "false");
}

function togglePopover(popEl, triggerBtn) {
  const willOpen = popEl.classList.contains("hidden");
  closeAllPopovers();
  if (willOpen) {
    popEl.classList.remove("hidden");
    triggerBtn.setAttribute("aria-expanded", "true");
  }
}

function closeModal() {
  els.modalBackdrop.classList.add("hidden");
  els.modalBackdrop.replaceChildren();
}

function openModal(title, builder) {
  closeAllPopovers();
  els.modalBackdrop.replaceChildren();
  const card = document.createElement("div");
  card.className = "modal-card";
  const h = document.createElement("h2");
  h.className = "modal-title";
  h.textContent = title;
  card.appendChild(h);
  builder(card);
  els.modalBackdrop.appendChild(card);
  els.modalBackdrop.classList.remove("hidden");
}

els.modalBackdrop.addEventListener("click", (e) => {
  if (e.target === els.modalBackdrop) closeModal();
});

const COLOR_LABELS = { slate: '岩灰', blue: '靛藍', purple: '煙紫', rose: '莓紅', amber: '琥珀', sage: '苔綠' };

function buildSegGroup(labelText, options, initialVal, onPick) {
  const fg = document.createElement("div");
  fg.className = "field-group";
  const lbl = document.createElement("span");
  lbl.className = "field-label";
  lbl.textContent = labelText;
  const grp = document.createElement("div");
  grp.className = "seg-group";
  const btns = [];
  for (const [val, txt] of options) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "seg-btn" + (val === initialVal ? " active" : "");
    b.textContent = txt;
    b.addEventListener("click", () => {
      for (const x of btns) x.classList.remove("active");
      b.classList.add("active");
      onPick(val);
    });
    btns.push(b);
    grp.appendChild(b);
  }
  fg.append(lbl, grp);
  return fg;
}

function buildColorSwatches(labelText, initialVal, onPick) {
  const fg = document.createElement("div");
  fg.className = "field-group";
  const lbl = document.createElement("span");
  lbl.className = "field-label";
  lbl.textContent = labelText;
  const row = document.createElement("div");
  row.className = "color-swatch-row";
  const btns = [];
  for (const c of SEMANTIC_COLORS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "color-swatch" + (c === initialVal ? " active" : "");
    b.dataset.color = c;
    b.setAttribute("aria-label", COLOR_LABELS[c]);
    b.addEventListener("click", () => {
      for (const x of btns) x.classList.remove("active");
      b.classList.add("active");
      onPick(c);
    });
    btns.push(b);
    row.appendChild(b);
  }
  fg.append(lbl, row);
  return fg;
}

function updateBackupAgeNote() {
  if (!els.backupAgeNote) return;
  let ts = 0;
  try { ts = Number(localStorage.getItem("notes_last_backup_at")) || 0; } catch (_) {}
  if (!ts) {
    els.backupAgeNote.textContent = "離線備份：尚未匯出 JSON";
    return;
  }
  const days = Math.floor((Date.now() - ts) / 86400000);
  els.backupAgeNote.textContent = days <= 0 ? "上次離線備份：今日" : "距離上次備份：" + days + " 日";
}

const view = new WhiteboardView(engine, els, {
  onSelectBoard: (bid) => {
    engine.setActiveBoard(bid);
    closeSidebarOnTablet();
  },
  onStackAdd: (nid) => {
    openAddContentModal(nid);
  },
  onEditEdge: (eid) => {
    const e = engine.getBoard().edges[eid];
    if (!e || e.deletedAt) return;
    const cur = sanitizeEdgeProps(e);
    const draft = { label: e.label || "", style: cur.style, dash: cur.dash, arrow: cur.arrow, color: cur.color };
    openModal("聯繫線與比對徽章設定", (card) => {
      const lg = document.createElement("div");
      lg.className = "field-group";
      const ll = document.createElement("span");
      ll.className = "field-label";
      ll.textContent = "關係標籤 / 比對徽章";
      const inp = document.createElement("input");
      inp.className = "modal-input";
      inp.maxLength = 24;
      inp.value = draft.label;
      inp.placeholder = "例如：因果、對比、≈4.3x、=";
      lg.append(ll, inp);
      const styleSeg = buildSegGroup("線型", [["curve", "曲線"], ["straight", "直線"], ["elbow", "直角折線"]], draft.style, (v) => { draft.style = v; });
      const dashSeg = buildSegGroup("線條樣式", [["solid", "實線"], ["dashed", "虛線"]], draft.dash, (v) => { draft.dash = v; });
      const arrowSeg = buildSegGroup("箭頭", [["end", "單向"], ["both", "雙向"], ["none", "無箭頭"]], draft.arrow, (v) => { draft.arrow = v; });
      const colorSeg = buildColorSwatches("語義顏色", draft.color, (v) => { draft.color = v; });
      const acts = document.createElement("div");
      acts.className = "modal-actions";
      const del = document.createElement("button");
      del.type = "button"; del.className = "chip-btn btn-danger"; del.textContent = "刪除連線";
      del.addEventListener("click", () => { engine.deleteEdge(eid); closeModal(); });
      const save = () => { engine.updateEdge(eid, { label: inp.value, style: draft.style, dash: draft.dash, arrow: draft.arrow, color: draft.color }, true); closeModal(); };
      const ok = document.createElement("button");
      ok.type = "button"; ok.className = "dock-btn accent"; ok.textContent = "儲存";
      ok.addEventListener("click", save);
      inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); save(); } });
      acts.append(del, ok);
      card.append(lg, styleSeg, dashSeg, arrowSeg, colorSeg, acts);
      setTimeout(() => inp.focus(), 20);
    });
  },
  onEditFrame: (fid) => {
    const f = engine.getBoard().frames[fid];
    if (!f || f.deletedAt) return;
    const draft = { title: f.title || "單元分區", color: f.color || "slate", locked: Boolean(f.locked), moveMembers: f.moveMembers !== false };
    openModal("分區框設定", (card) => {
      const tg = document.createElement("div");
      tg.className = "field-group";
      const tl = document.createElement("span");
      tl.className = "field-label";
      tl.textContent = "分區名稱";
      const inp = document.createElement("input");
      inp.className = "modal-input";
      inp.maxLength = 24;
      inp.value = draft.title;
      inp.placeholder = "例如：微積分重點";
      tg.append(tl, inp);
      const colorSeg = buildColorSwatches("分區顏色", draft.color, (v) => { draft.color = v; });
      const lockRow = document.createElement("label");
      lockRow.className = "toggle-row";
      const lockSp = document.createElement("span"); lockSp.textContent = "鎖定分區框（防誤拖及隱藏控點）";
      const lockCb = document.createElement("input"); lockCb.type = "checkbox"; lockCb.checked = draft.locked;
      lockRow.append(lockSp, lockCb);
      const mvRow = document.createElement("label");
      mvRow.className = "toggle-row";
      const mvSp = document.createElement("span"); mvSp.textContent = "拖動時連框內筆記一齊搬";
      const mvCb = document.createElement("input"); mvCb.type = "checkbox"; mvCb.checked = draft.moveMembers;
      mvRow.append(mvSp, mvCb);
      const acts = document.createElement("div");
      acts.className = "modal-actions";
      const del = document.createElement("button");
      del.type = "button"; del.className = "chip-btn btn-danger"; del.textContent = "刪除分區框（保留筆記）";
      del.addEventListener("click", () => { engine.deleteFrame(fid); closeModal(); toast("已刪分區框"); });
      const save = () => {
        engine.updateFrame(fid, { title: inp.value, color: draft.color, locked: lockCb.checked, moveMembers: mvCb.checked }, true);
        closeModal();
      };
      const ok = document.createElement("button");
      ok.type = "button"; ok.className = "dock-btn accent"; ok.textContent = "儲存";
      ok.addEventListener("click", save);
      inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); save(); } });
      acts.append(del, ok);
      card.append(tg, colorSeg, lockRow, mvRow, acts);
      setTimeout(() => inp.focus(), 20);
    });
  }
});

const canvas = new CanvasController(engine, els, {
  onTransform: () => { view.renderNodes(); view.renderMinimap(); },
  onLiveMove: () => { view.renderLiveGeometry(); },
  onStageTap: () => {
    closeAllPopovers();
    engine.ui.selectedNodeIds.clear();
    engine.ui.connectFromId = null;
    view.renderAll();
  },
  onNodeTap: (nid) => {
    closeAllPopovers();
    if (engine.ui.connectMode) {
      if (!engine.ui.connectFromId) {
        engine.ui.connectFromId = nid;
        toast("揀目標節點");
        view.renderAll();
      } else if (engine.ui.connectFromId === nid) {
        engine.ui.connectFromId = null;
        view.renderAll();
      } else {
        engine.addEdge(engine.ui.connectFromId, nid, "");
        engine.ui.connectFromId = null;
        toast("已拉聯繫線");
      }
      return;
    }
    engine.ui.activeNodeId = nid;
    view.renderAll();
  }
});

function closeSidebarOnTablet() {
  if (document.documentElement.dataset.uiMode === "tablet") {
    els.sidebar.classList.remove("open");
    els.sidebarScrim.classList.add("hidden");
  }
}

function applySceneMode(mode) {
  const m = mode === "study" ? "study" : "build";
  engine.ui.sceneMode = m;
  if (m === "study") {
    engine.ui.connectMode = false;
    engine.ui.connectFromId = null;
    canvas.boxSelectMode = false;
  } else {
    engine.ui.unreadOnly = false;
  }
  document.documentElement.dataset.scene = m;
  try { localStorage.setItem("notes_scene_mode", m); } catch (_) {}
  syncToolbarState();
  view.renderAll();
}

function applyUiMode(mode) {
  const m = mode === "desktop" ? "desktop" : "tablet";
  document.documentElement.dataset.uiMode = m;
  try { localStorage.setItem("notes_ui_mode", m); } catch (_) {}
  setPopoverRow(document.getElementById("btnUiMode"), m === "tablet" ? "tablet" : "desktop", "操作介面", m === "tablet" ? "平板" : "電腦", false);
  els.sidebar.classList.remove("open", "collapsed");
  els.sidebarScrim.classList.add("hidden");
}

function applyTheme(theme) {
  const t = theme === "dark" ? "dark" : "paper";
  document.documentElement.dataset.theme = t;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", t === "dark" ? "#151a21" : "#f6f5f0");
  try { localStorage.setItem("notes_theme", t); } catch (_) {}
  setPopoverRow(document.getElementById("btnTheme"), t === "dark" ? "moon" : "sun", "色彩主題", t === "dark" ? "深色" : "紙色", false);
  view.renderMinimap();
}

function syncToolbarState() {
  document.getElementById("btnUndo").disabled = !engine.undoStack.length;
  document.getElementById("btnRedo").disabled = !engine.redoStack.length;
  setPopoverRow(document.getElementById("btnMagnet"), "magnet", "磁吸對齊", engine.ui.magnetOn ? "開" : "關", engine.ui.magnetOn);
  setPopoverRow(document.getElementById("btnBoxSelect"), "box", "框選多拉", canvas.boxSelectMode ? "開" : "關", canvas.boxSelectMode);
  document.getElementById("btnUnread").classList.toggle("active", engine.ui.unreadOnly);
  document.getElementById("btnMaskMode").classList.toggle("active", engine.ui.selfTestMask);
  document.getElementById("btnConnect").classList.toggle("active", engine.ui.connectMode);
  els.stage.classList.toggle("connect-mode", engine.ui.connectMode);
  const scene = engine.ui.sceneMode === "study" ? "study" : "build";
  document.documentElement.dataset.scene = scene;
  const bBuild = document.getElementById("btnSceneBuild");
  const bStudy = document.getElementById("btnSceneStudy");
  bBuild.classList.toggle("active", scene === "build");
  bBuild.setAttribute("aria-selected", scene === "build" ? "true" : "false");
  bStudy.classList.toggle("active", scene === "study");
  bStudy.setAttribute("aria-selected", scene === "study" ? "true" : "false");
  els.btnSearchScope.textContent = engine.ui.searchAllBoards ? "全科" : "本科";
  els.btnSearchScope.classList.toggle("active", engine.ui.searchAllBoards);
  if (els.syncDot) els.syncDot.classList.toggle("online", Boolean(getCurrentUser()));
  updateBackupAgeNote();
}

function getViewportCenter() {
  const r = els.stage.getBoundingClientRect();
  return canvas.screenToWorld(r.left + r.width / 2 - NODE_LAYOUT_W / 2, r.top + r.height / 2 - NODE_LAYOUT_H / 2);
}

async function ingestFiles(fileList, targetNodeId = null) {
  const arr = [...fileList];
  if (!arr.length) return;
  const pt = getViewportCenter();
  for (let i = 0; i < arr.length; i++) {
    const f = arr[i];
    const mime = f.type || "";
    const lower = (f.name || "").toLowerCase();
    let type = "text";
    if (mime.startsWith("image/")) type = "photo";
    else if (mime === "application/pdf" || lower.endsWith(".pdf")) type = "pdf";
    else if (lower.endsWith(".doc") || lower.endsWith(".docx")) type = "word";
    let text = "";
    let blobId = "";
    if (type === "text" && f.size < 250000) {
      text = await f.text();
    } else {
      blobId = uid("blob");
      try { await putBlob(blobId, f, { name: f.name, mime }); } catch (_) {}
    }
    const item = { type, name: f.name || "貼上檔案", text, blobId, cloudUrl: "", mime };
    let ownerNodeId = targetNodeId;
    let createdItem = null;
    if (targetNodeId) {
      createdItem = engine.addItemToNode(targetNodeId, item);
      if (createdItem) view.expandItem(createdItem.id);
    } else {
      const n = engine.addNode({ title: (f.name || "新檔案").replace(/\.[^.]+$/, ""), x: Math.round(pt.x + i * 24), y: Math.round(pt.y + i * 24), item });
      ownerNodeId = n && n.id;
      createdItem = n && n.items[0];
    }
    if (blobId && ownerNodeId && createdItem) {
      uploadToCloudinary(f, f.name).then((res) => {
        if (res && res.url) engine.updateItem(ownerNodeId, createdItem.id, { cloudUrl: res.url }, false);
      });
    }
  }
  toast(targetNodeId ? "已疊加檔案" : "已加入白板");
}

function openAddContentModal(targetNodeId = null) {
  openModal(targetNodeId ? "疊加資料到此節點" : "新增筆記檔案", (card) => {
    const row = document.createElement("div");
    row.className = "drawer-row";
    const fileBtn = document.createElement("button");
    fileBtn.type = "button"; fileBtn.className = "dock-btn primary";
    setBtnContent(fileBtn, "photo", "揀相片 / PDF / Word");
    fileBtn.addEventListener("click", () => {
      pendingStackNodeId = targetNodeId;
      closeModal();
      els.hiddenFileInput.value = "";
      els.hiddenFileInput.click();
    });
    row.appendChild(fileBtn);
    const titleInp = document.createElement("input");
    titleInp.className = "modal-input";
    titleInp.placeholder = "文字筆記標題";
    const bodyInp = document.createElement("textarea");
    bodyInp.className = "note-textarea";
    bodyInp.placeholder = "輸入重點（用 {{詞語}} 設遮罩自測）";
    const acts = document.createElement("div");
    acts.className = "modal-actions";
    const ok = document.createElement("button");
    ok.type = "button"; ok.className = "dock-btn accent"; ok.textContent = "建立文字筆記";
    ok.addEventListener("click", () => {
      const name = titleInp.value.trim() || "文字筆記";
      const item = { type: "text", name, text: bodyInp.value };
      if (targetNodeId) {
        const added = engine.addItemToNode(targetNodeId, item);
        if (added) view.expandItem(added.id);
      } else {
        const pt = getViewportCenter();
        const n = engine.addNode({ title: name, x: Math.round(pt.x), y: Math.round(pt.y), item });
        if (n) engine.ui.activeNodeId = n.id;
      }
      closeModal();
      view.renderAll();
    });
    acts.appendChild(ok);
    card.append(row, titleInp, bodyInp, acts);
  });
}

function runSearchDropdown() {
  const q = els.searchInput.value.trim();
  if (!q) { els.searchResults.classList.add("hidden"); return; }
  els.searchResults.replaceChildren();
  if (engine.ui.searchAllBoards) {
    const hits = engine.searchNodesAllBoards(q);
    for (const h of hits.slice(0, 10)) {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "search-row";
      const nameSp = document.createElement("span");
      nameSp.textContent = h.node.title;
      const metaSp = document.createElement("span");
      metaSp.className = "search-row-meta";
      metaSp.textContent = h.boardName;
      btn.append(nameSp, metaSp);
      btn.addEventListener("click", () => {
        els.searchResults.classList.add("hidden");
        if (h.boardId !== engine.state.activeBoardId) engine.setActiveBoard(h.boardId);
        const target = engine.getBoard().nodes[h.node.id];
        if (target) {
          canvas.panToWorld(target.x + NODE_LAYOUT_W / 2, target.y + NODE_LAYOUT_H / 2);
          engine.ui.activeNodeId = target.id;
          view.renderAll();
        }
      });
      els.searchResults.appendChild(btn);
    }
    els.searchResults.classList.toggle("hidden", !hits.length);
    return;
  }
  const hits = engine.searchNodes(q);
  for (const n of hits.slice(0, 8)) {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "search-row";
    btn.textContent = n.title;
    btn.addEventListener("click", () => {
      els.searchResults.classList.add("hidden");
      canvas.panToWorld(n.x + NODE_LAYOUT_W / 2, n.y + NODE_LAYOUT_H / 2);
      engine.ui.activeNodeId = n.id;
      view.renderAll();
    });
    els.searchResults.appendChild(btn);
  }
  els.searchResults.classList.toggle("hidden", !hits.length);
}

function initIconsAndBindings() {
  setBtnContent(document.getElementById("btnSidebarToggle"), "menu", "");
  setBtnContent(document.getElementById("btnUndo"), "undo", "");
  setBtnContent(document.getElementById("btnRedo"), "redo", "");
  setBtnContent(document.getElementById("btnUnread"), "filter", "未熟");
  setBtnContent(document.getElementById("btnMaskMode"), "eyeOff", "自測");
  setBtnContent(els.btnMoreMenu, "sliders", "更多");
  setBtnContent(document.getElementById("btnAddBoard"), "plus", "新科目");
  setBtnContent(document.getElementById("btnZoomOut"), "minus", "");
  setBtnContent(document.getElementById("btnZoomIn"), "plus", "");
  setBtnContent(document.getElementById("btnAutoLayout"), "layout", "整理");
  setBtnContent(document.getElementById("btnConnect"), "link", "連線");
  setBtnContent(document.getElementById("btnAddFile"), "plus", "新增");
  setBtnContent(els.btnAIMenu, "ai", "AI ↕");
  setPopoverRow(document.getElementById("btnAddFrame"), "frame", "新增分區框", "", false);
  setPopoverRow(document.getElementById("btnImportAI"), "import", "匯入 AI JSON", "", false);
  setPopoverRow(document.getElementById("btnExportAI"), "export", "匯出 Markdown", "", false);

  document.getElementById("btnSidebarToggle").addEventListener("click", () => {
    if (document.documentElement.dataset.uiMode === "tablet") {
      const open = els.sidebar.classList.toggle("open");
      els.sidebarScrim.classList.toggle("hidden", !open);
    } else {
      els.sidebar.classList.toggle("collapsed");
    }
  });
  els.sidebarScrim.addEventListener("click", closeSidebarOnTablet);

  document.getElementById("btnSceneBuild").addEventListener("click", () => applySceneMode("build"));
  document.getElementById("btnSceneStudy").addEventListener("click", () => applySceneMode("study"));

  els.btnMoreMenu.addEventListener("click", (e) => { e.stopPropagation(); togglePopover(els.morePopover, els.btnMoreMenu); });
  els.btnAIMenu.addEventListener("click", (e) => { e.stopPropagation(); togglePopover(els.aiPopover, els.btnAIMenu); });

  document.getElementById("btnUndo").addEventListener("click", () => { if (engine.undo()) toast("已復原"); });
  document.getElementById("btnRedo").addEventListener("click", () => { if (engine.redo()) toast("已重做"); });
  document.getElementById("btnMagnet").addEventListener("click", () => { engine.ui.magnetOn = !engine.ui.magnetOn; syncToolbarState(); toast(engine.ui.magnetOn ? "磁吸開" : "磁吸關"); });
  document.getElementById("btnBoxSelect").addEventListener("click", () => { canvas.boxSelectMode = !canvas.boxSelectMode; syncToolbarState(); closeAllPopovers(); });
  document.getElementById("btnUnread").addEventListener("click", () => { engine.ui.unreadOnly = !engine.ui.unreadOnly; syncToolbarState(); view.renderAll(); });
  document.getElementById("btnMaskMode").addEventListener("click", () => { engine.ui.selfTestMask = !engine.ui.selfTestMask; syncToolbarState(); view.renderAll(); });
  document.getElementById("btnUiMode").addEventListener("click", () => { applyUiMode(document.documentElement.dataset.uiMode === "tablet" ? "desktop" : "tablet"); closeAllPopovers(); });
  document.getElementById("btnTheme").addEventListener("click", () => { applyTheme(document.documentElement.dataset.theme === "dark" ? "paper" : "dark"); closeAllPopovers(); });

  els.healthBarUndo.addEventListener("click", () => { if (engine.undo()) { hideHealthBar(); toast("已復原"); } });
  els.healthBarClose.addEventListener("click", hideHealthBar);

  document.getElementById("btnZoomOut").addEventListener("click", () => canvas.zoomCenter(0.84));
  document.getElementById("btnZoomIn").addEventListener("click", () => canvas.zoomCenter(1.19));
  els.zoomHud.addEventListener("click", () => canvas.fitView());

  document.getElementById("btnAutoLayout").addEventListener("click", () => {
    const res = engine.autoLayoutEdgesOnly();
    if (res && res.ok) {
      canvas.fitView();
      showHealthBar(res.overlapCount + " 重疊｜" + res.unmaskedCount + " 卡未設遮罩", true);
    }
  });
  document.getElementById("btnConnect").addEventListener("click", () => {
    engine.ui.connectMode = !engine.ui.connectMode;
    engine.ui.connectFromId = null;
    syncToolbarState();
    toast(engine.ui.connectMode ? "揀起點節點" : "結束連線");
  });
  document.getElementById("btnAddFile").addEventListener("click", () => openAddContentModal(null));
  document.getElementById("btnAddFrame").addEventListener("click", () => {
    closeAllPopovers();
    const pt = getViewportCenter();
    engine.addFrame({ title: "單元分區", x: Math.round(pt.x - 120), y: Math.round(pt.y - 80) });
    toast("已加分區框");
  });

  document.getElementById("btnAddBoard").addEventListener("click", () => {
    openModal("新增獨立科目", (card) => {
      const inp = document.createElement("input");
      inp.className = "modal-input";
      inp.placeholder = "例如：ICT、PHY、HIST";
      const acts = document.createElement("div");
      acts.className = "modal-actions";
      const ok = document.createElement("button");
      ok.type = "button"; ok.className = "dock-btn accent"; ok.textContent = "建立科目";
      const submitAdd = () => { if (engine.addBoard(inp.value)) { closeModal(); closeSidebarOnTablet(); } };
      ok.addEventListener("click", submitAdd);
      inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); submitAdd(); } });
      acts.appendChild(ok);
      card.append(inp, acts);
      setTimeout(() => inp.focus(), 20);
    });
  });

  function openEditBoardModal(bid) {
    const b = engine.getBoard(bid);
    if (!b || b.deletedAt) return;
    openModal("科目設定", (card) => {
      const inp = document.createElement("input");
      inp.className = "modal-input";
      inp.value = b.name;
      inp.maxLength = 32;
      inp.placeholder = "科目名稱";
      const acts = document.createElement("div");
      acts.className = "modal-actions";
      const del = document.createElement("button");
      del.type = "button";
      del.className = "chip-btn btn-danger";
      const canDel = engine.getLiveBoards().length > 1;
      del.disabled = !canDel;
      del.textContent = canDel ? "刪除科目" : "最少留 1 科";
      let confirmDel = false;
      del.addEventListener("click", () => {
        if (!canDel) return;
        if (!confirmDel) {
          confirmDel = true;
          del.textContent = "確認刪除";
          return;
        }
        if (engine.deleteBoard(bid)) { closeModal(); toast("已刪除科目"); }
      });
      const save = () => {
        if (engine.renameBoard(bid, inp.value)) { closeModal(); toast("已更新科目"); }
      };
      const ok = document.createElement("button");
      ok.type = "button"; ok.className = "dock-btn accent"; ok.textContent = "儲存";
      ok.addEventListener("click", save);
      inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); save(); } });
      acts.append(del, ok);
      card.append(inp, acts);
      setTimeout(() => inp.focus(), 20);
    });
  }
  view.handlers.onEditBoard = openEditBoardModal;

  document.getElementById("btnImportAI").addEventListener("click", () => {
    closeAllPopovers();
    openModal("匯入 Gemini JSON (notes-board-import/v1)", (card) => {
      const ta = document.createElement("textarea");
      ta.className = "export-pre";
      ta.placeholder = "貼上 Gemini 輸出嘅 JSON（支援 board / node / flow）...";
      const errLine = document.createElement("div");
      errLine.style.color = "var(--red)";
      errLine.style.fontSize = "12.5px";
      errLine.style.minHeight = "18px";
      const acts = document.createElement("div");
      acts.className = "modal-actions";
      const pasteBtn = document.createElement("button");
      pasteBtn.type = "button"; pasteBtn.className = "chip-btn"; pasteBtn.textContent = "從剪貼簿貼上";
      pasteBtn.addEventListener("click", async () => {
        try {
          ta.value = await navigator.clipboard.readText();
          errLine.textContent = "";
        } catch (_) { ta.focus(); errLine.textContent = "瀏覽器限制讀取剪貼簿，請直接 Ctrl+V"; }
      });
      const ok = document.createElement("button");
      ok.type = "button"; ok.className = "dock-btn accent"; ok.textContent = "匯入白板";
      ok.addEventListener("click", () => {
        try {
          const pt = getViewportCenter();
          const res = engine.importGeminiPayload(ta.value, { anchorX: Math.round(pt.x), anchorY: Math.round(pt.y) });
          closeModal();
          closeSidebarOnTablet();
          if (res.mode === "board" || res.mode === "flow") {
            setTimeout(() => canvas.fitView(), 30);
          } else if (res.firstNodeId) {
            const n = engine.getBoard().nodes[res.firstNodeId];
            if (n) canvas.panToWorld(n.x + NODE_LAYOUT_W / 2, n.y + NODE_LAYOUT_H / 2, true);
          }
          const h = res.health || { overlapCount: 0, expandedCount: 0, unmaskedCount: 0 };
          showHealthBar(h.overlapCount + " 重疊｜已撐開 " + (h.expandedCount || 0) + " 處｜" + h.unmaskedCount + " 卡未設遮罩", true);
        } catch (err) {
          errLine.textContent = String(err && err.message || err);
        }
      });
      acts.append(pasteBtn, ok);
      card.append(ta, errLine, acts);
      setTimeout(() => ta.focus(), 20);
    });
  });

  document.getElementById("btnExportAI").addEventListener("click", () => {
    closeAllPopovers();
    const md = compileBoardMarkdown(engine.getBoard());
    openModal("匯出文檔 AI 分析 (Gemini Markdown)", (card) => {
      const ta = document.createElement("textarea");
      ta.className = "export-pre";
      ta.readOnly = true;
      ta.value = md;
      const acts = document.createElement("div");
      acts.className = "modal-actions";
      const copyBtn = document.createElement("button");
      copyBtn.type = "button"; copyBtn.className = "dock-btn accent"; copyBtn.textContent = "複製貼去 Gemini";
      copyBtn.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(md); toast("已複製 Markdown"); } catch (_) { ta.select(); }
      });
      const dlBtn = document.createElement("button");
      dlBtn.type = "button"; dlBtn.className = "chip-btn"; dlBtn.textContent = "下載 .md";
      dlBtn.addEventListener("click", () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
        a.download = (engine.getBoard().name || "notes") + "-gemini.md";
        a.click();
      });
      acts.append(dlBtn, copyBtn);
      card.append(ta, acts);
    });
  });

  document.getElementById("btnCloudModal").addEventListener("click", () => {
    openModal("雲端合併同步 & JSON 離線備份", (card) => {
      const user = getCurrentUser();
      const info = document.createElement("div");
      info.textContent = user ? "已登入：" + (user.email || user.uid) : "目前為本機離線模式（填入 firebase-config.js 即啟用雲端）";
      const row = document.createElement("div");
      row.className = "drawer-row";
      const loginBtn = document.createElement("button");
      loginBtn.type = "button"; loginBtn.className = "dock-btn accent"; loginBtn.textContent = "Google 登入並合併同步";
      loginBtn.addEventListener("click", async () => {
        const res = await signInGoogle();
        if (!res.ok) { toast(res.reason); return; }
        const sr = await syncWithCloud(engine);
        syncToolbarState();
        toast(sr.ok ? "雲端合併完成" : sr.reason);
        closeModal();
      });
      const expBtn = document.createElement("button");
      expBtn.type = "button"; expBtn.className = "chip-btn"; expBtn.textContent = "匯出 JSON 備份";
      expBtn.addEventListener("click", () => {
        const blob = new Blob([JSON.stringify(engine.exportState(), null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "notes-board-backup.json";
        a.click();
        try { localStorage.setItem("notes_last_backup_at", String(Date.now())); } catch (_) {}
        updateBackupAgeNote();
        toast("已下載備份");
      });
      const impBtn = document.createElement("button");
      impBtn.type = "button"; impBtn.className = "chip-btn"; impBtn.textContent = "匯入 JSON 合併";
      impBtn.addEventListener("click", () => { els.hiddenJsonInput.value = ""; els.hiddenJsonInput.click(); });
      row.append(loginBtn, expBtn, impBtn);
      card.append(info, row);
    });
  });

  els.hiddenFileInput.addEventListener("change", () => {
    if (els.hiddenFileInput.files && els.hiddenFileInput.files.length) {
      ingestFiles(els.hiddenFileInput.files, pendingStackNodeId);
    }
    pendingStackNodeId = null;
  });

  els.hiddenJsonInput.addEventListener("change", async () => {
    const f = els.hiddenJsonInput.files && els.hiddenJsonInput.files[0];
    if (!f) return;
    try {
      engine.importState(JSON.parse(await f.text()));
      closeModal();
      toast("已合併備份");
    } catch (_) { toast("JSON 格式錯誤"); }
  });

  let miniDragId = null;
  let miniRaf = 0;
  let miniPt = null;
  const applyMiniPan = (clientX, clientY) => {
    if (!view.minimapBounds) return;
    const r = (els.minimapCanvas || els.minimapBox).getBoundingClientRect();
    if (!r.width || !r.height) return;
    const wx = (clientX - r.left) / view.minimapBounds.scale + view.minimapBounds.minX;
    const wy = (clientY - r.top) / view.minimapBounds.scale + view.minimapBounds.minY;
    canvas.panToWorld(wx, wy, false);
  };
  els.minimapBox.addEventListener("pointerdown", (e) => {
    if (!view.minimapBounds) return;
    e.preventDefault();
    e.stopPropagation();
    miniDragId = e.pointerId;
    els.minimapBox.classList.add("dragging");
    try { els.minimapBox.setPointerCapture(e.pointerId); } catch (_) {}
    applyMiniPan(e.clientX, e.clientY);
  });
  els.minimapBox.addEventListener("pointermove", (e) => {
    if (miniDragId !== e.pointerId) return;
    e.preventDefault();
    miniPt = { x: e.clientX, y: e.clientY };
    if (miniRaf) return;
    miniRaf = requestAnimationFrame(() => {
      miniRaf = 0;
      if (miniPt) applyMiniPan(miniPt.x, miniPt.y);
    });
  });
  const endMiniDrag = (e) => {
    if (miniDragId !== e.pointerId) return;
    if (miniRaf) { cancelAnimationFrame(miniRaf); miniRaf = 0; }
    miniPt = null;
    miniDragId = null;
    els.minimapBox.classList.remove("dragging");
    try { els.minimapBox.releasePointerCapture(e.pointerId); } catch (_) {}
  };
  els.minimapBox.addEventListener("pointerup", endMiniDrag);
  els.minimapBox.addEventListener("pointercancel", endMiniDrag);

  els.searchInput.addEventListener("input", runSearchDropdown);
  els.btnSearchScope.addEventListener("click", () => {
    engine.ui.searchAllBoards = !engine.ui.searchAllBoards;
    syncToolbarState();
    runSearchDropdown();
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".menu-anchor")) closeAllPopovers();
    if (!e.target.closest(".topbar-search")) els.searchResults.classList.add("hidden");
  });

  window.addEventListener("paste", (e) => {
    if (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    const cd = e.clipboardData;
    if (!cd) return;
    if (cd.files && cd.files.length) {
      e.preventDefault();
      ingestFiles(cd.files, null);
      return;
    }
    const txt = cd.getData("text/plain").trim();
    if (txt) {
      e.preventDefault();
      const pt = getViewportCenter();
      engine.addNode({ title: txt.slice(0, 18), x: Math.round(pt.x), y: Math.round(pt.y), item: { type: "text", name: "貼上筆記", text: txt } });
      toast("已秒貼筆記");
    }
  });

  els.stage.addEventListener("dragover", (e) => e.preventDefault());
  els.stage.addEventListener("drop", (e) => {
    e.preventDefault();
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) ingestFiles(e.dataTransfer.files, null);
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeAllPopovers();
      els.searchResults.classList.add("hidden");
      if (!els.modalBackdrop.classList.contains("hidden")) closeModal();
      if (engine.ui.connectMode) { engine.ui.connectMode = false; engine.ui.connectFromId = null; syncToolbarState(); }
      return;
    }
    if (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); engine.undo(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); engine.redo(); }
    if (e.key === "Delete" && engine.ui.selectedNodeIds.size) engine.deleteNodes([...engine.ui.selectedNodeIds]);
  });
}

let saveTimer = 0;
function flushLocalSave() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
  saveLocalState(engine.exportState());
}
window.addEventListener("pagehide", flushLocalSave);
document.addEventListener("visibilitychange", () => { if (document.hidden) flushLocalSave(); });

engine.subscribe((reason) => {
  if (reason === "item") {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flushLocalSave, 240);
    syncToolbarState();
    view.renderNodes();
    view.renderMinimap();
    return;
  }
  flushLocalSave();
  syncToolbarState();
  if (reason === "board") canvas.applyViewport();
  if (reason === "move") {
    view.renderLiveGeometry();
    return;
  }
  view.renderAll();
});

initIconsAndBindings();
applyUiMode(localStorage.getItem("notes_ui_mode") || "tablet");
applyTheme(localStorage.getItem("notes_theme") || "dark");
applySceneMode(localStorage.getItem("notes_scene_mode") || "build");
canvas.applyViewport(true);
view.renderAll();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
