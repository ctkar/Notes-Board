import { NODE_LAYOUT_W, NODE_LAYOUT_H, SEMANTIC_COLORS, createInitialState, formatColorLabel, parseCustomHue, sanitizeEdgeProps, uid } from './data.js?v=v15';
import { putBlob, uploadToCloudinary } from './idb.js?v=v15';
import { NotesEngine } from './engine.js?v=v15';
import { getCloudProjectId, getCurrentUser, initAuthState, isCloudConfigured, loadLocalState, preloadFirebase, saveLocalState, signInGoogle, signInGoogleRedirect, signOutGoogle, syncWithCloud } from './net.js?v=v15';
import { compileBoardMarkdown, compileWeaknessMarkdown } from './export.js?v=v15';
import { TTS_LANGS, createStaticStudyTimer, reviewNodeFsrs, sanitizeSrsState } from './study.js?v=v15';
import { CanvasController } from './canvas.js?v=v15';
import { WhiteboardView, applyColorAttr, buildColorPicker, makeIcon, setBtnContent, setPopoverRow } from './view.js?v=v15';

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
  tourBar: document.getElementById("tourBar"),
  btnTourPrev: document.getElementById("btnTourPrev"),
  tourTitle: document.getElementById("tourTitle"),
  tourCount: document.getElementById("tourCount"),
  btnTourNext: document.getElementById("btnTourNext"),
  btnTourStudy: document.getElementById("btnTourStudy"),
  btnTourExit: document.getElementById("btnTourExit"),
  btnStudyStart: document.getElementById("btnStudyStart"),
  btnTourToggle: document.getElementById("btnTourToggle"),
  btnTimerMenu: document.getElementById("btnTimerMenu"),
  timerPopover: document.getElementById("timerPopover"),
  btnTimerOff: document.getElementById("btnTimerOff"),
  btnTimer15: document.getElementById("btnTimer15"),
  btnTimer25: document.getElementById("btnTimer25"),
  btnTimerFlow: document.getElementById("btnTimerFlow"),
  btnTimerPause: document.getElementById("btnTimerPause"),
  btnTimerReset: document.getElementById("btnTimerReset"),
  btnColorFilter: document.getElementById("btnColorFilter"),
  colorFilterPopover: document.getElementById("colorFilterPopover"),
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
  studyBackdrop: document.getElementById("studyBackdrop"),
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
const studySession = {
  active: false,
  frameId: null,
  queue: [],
  index: 0,
  reviewed: 0,
  revealed: false,
  confidence: "unsure",
  capped: false,
  includeAll: false
};

function toast(msg) {
  els.toastBox.textContent = String(msg).slice(0, 28);
  els.toastBox.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toastBox.classList.add("hidden"), 2600);
}

window.addEventListener("unhandledrejection", (ev) => {
  const msg = ev && ev.reason ? (ev.reason.code || ev.reason.message || String(ev.reason)) : "非同步錯誤";
  try { console.error("[Notes-Board unhandledrejection]", ev.reason); } catch (_) {}
  toast("錯誤：" + String(msg).slice(0, 22));
});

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
  els.colorFilterPopover.classList.add("hidden");
  els.morePopover.classList.add("hidden");
  els.aiPopover.classList.add("hidden");
  els.timerPopover.classList.add("hidden");
  els.btnColorFilter.setAttribute("aria-expanded", "false");
  els.btnMoreMenu.setAttribute("aria-expanded", "false");
  els.btnAIMenu.setAttribute("aria-expanded", "false");
  els.btnTimerMenu.setAttribute("aria-expanded", "false");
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

function openMarkdownModal(title, md, filename) {
  openModal(title, (card) => {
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
      const url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    acts.append(dlBtn, copyBtn);
    card.append(ta, acts);
  });
}

els.modalBackdrop.addEventListener("click", (e) => {
  if (e.target === els.modalBackdrop) closeModal();
});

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
  return buildColorPicker({
    labelText,
    value: initialVal,
    allowClear: false,
    autoOpenCustom: true,
    onChange: (v) => onPick(v)
  });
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
    view.stopSpeech();
    closeStudySession();
    engine.setActiveBoard(bid);
    closeSidebarOnTablet();
  },
  onStackAdd: (nid) => {
    openAddContentModal(nid);
  },
  onToggleColorFilter: (val) => {
    const key = String(val || "").trim().toLowerCase();
    engine.ui.colorFilter = engine.ui.colorFilter === key ? "" : key;
    syncToolbarState();
    view.renderAll();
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

function syncTimerUI(snap) {
  const s = snap || studyTimer.snapshot();
  engine.ui.timerMode = s.mode;
  setBtnContent(els.btnTimerMenu, "clock", s.label);
  els.btnTimerMenu.classList.toggle("timer-running", s.running);
  els.btnTimerMenu.classList.toggle("timer-done", s.done);
  setPopoverRow(els.btnTimerOff, "close", "關閉計時", "", s.mode === "off");
  setPopoverRow(els.btnTimer15, "clock", "15 分鐘", s.mode === "15m" ? s.label : "", s.mode === "15m");
  setPopoverRow(els.btnTimer25, "clock", "25 分鐘", s.mode === "25m" ? s.label : "", s.mode === "25m");
  setPopoverRow(els.btnTimerFlow, "clock", "Flowtime 正計", s.mode === "flow" ? s.label : "", s.mode === "flow");
  els.btnTimerPause.textContent = s.running ? "暫停" : "繼續";
  els.btnTimerPause.disabled = s.mode === "off" || s.done;
  if (s.done) toast("夠鐘唞下");
}

const studyTimer = createStaticStudyTimer({
  onChange: (snap) => syncTimerUI(snap)
});

function focusCameraOnFrame(frame) {
  if (!frame) return;
  const rect = els.stage.getBoundingClientRect();
  const padX = 48;
  const padTop = 76;
  const padBot = 86;
  const scale = Math.max(0.35, Math.min(Math.min(canvas.getMaxScale(), 1.25), Math.min((rect.width - padX * 2) / Math.max(220, frame.w), (rect.height - padTop - padBot) / Math.max(140, frame.h))));
  const tx = rect.width / 2 - (frame.x + frame.w / 2) * scale;
  const ty = padTop + (rect.height - padTop - padBot) / 2 - (frame.y + frame.h / 2) * scale;
  canvas.animateViewportTo(tx, ty, scale, 220);
}

function renderTourBar() {
  const frames = engine.getTourFrames();
  const fid = engine.ui.focusFrameId;
  if (!fid || !frames.length) {
    els.tourBar.classList.add("hidden");
    if (fid) engine.ui.focusFrameId = null;
    setBtnContent(els.btnTourToggle, "layers", "巡覽");
    els.btnTourToggle.classList.remove("active");
    return;
  }
  const idx = frames.findIndex((f) => f.id === fid);
  if (idx === -1) {
    engine.ui.focusFrameId = null;
    els.tourBar.classList.add("hidden");
    setBtnContent(els.btnTourToggle, "layers", "巡覽");
    els.btnTourToggle.classList.remove("active");
    return;
  }
  els.tourTitle.textContent = frames[idx].title;
  els.tourCount.textContent = (idx + 1) + "/" + frames.length;
  els.tourBar.classList.remove("hidden");
  setBtnContent(els.btnTourToggle, "layers", "退巡覽");
  els.btnTourToggle.classList.add("active");
}

function resetCurrentStudyMasks() {
  const curId = studySession.queue[studySession.index];
  const b = engine.getBoard();
  const n = curId && b && b.nodes[curId];
  if (!n || !Array.isArray(n.items)) return;
  for (const it of n.items) {
    if (it && it.type === "photo") {
      const ms = view.getMaskState(it.id);
      ms.revealed.clear();
      ms.stepIdx = 0;
      ms.stepMode = false;
    }
  }
}

function closeStudySession() {
  view.stopSpeech();
  studySession.active = false;
  studySession.queue = [];
  studySession.index = 0;
  studySession.revealed = false;
  studySession.confidence = "unsure";
  engine.ui.studyActive = false;
  engine.ui.studyNodeId = null;
  engine.ui.studyFrameId = null;
  els.studyBackdrop.classList.add("hidden");
  els.studyBackdrop.replaceChildren();
  syncToolbarState();
}

function startStudySession(frameId = null, ignoreCap = false, includeAll = false) {
  closeAllPopovers();
  view.stopSpeech();
  const qRes = engine.getStudyQueue({ frameId: frameId || null, ignoreCap, includeAll });
  studySession.active = true;
  studySession.frameId = frameId || null;
  studySession.queue = qRes.queue.map((n) => n.id);
  studySession.index = 0;
  studySession.reviewed = 0;
  studySession.revealed = false;
  studySession.confidence = "unsure";
  studySession.includeAll = includeAll;
  studySession.capped = !ignoreCap && qRes.remaining === 0 && qRes.totalEligible > 0;
  engine.ui.studyActive = true;
  engine.ui.studyFrameId = studySession.frameId;
  resetCurrentStudyMasks();
  renderStudyOverlay();
}

function submitStudyGrade(grade) {
  const curId = studySession.queue[studySession.index];
  if (!curId) return;
  view.stopSpeech();
  const hcArg = grade === 1 ? (studySession.confidence === "sure" ? true : undefined) : false;
  const res = engine.recordStudyReview(curId, grade, { hc: hcArg });
  if (res) {
    studySession.reviewed++;
    if (grade === 1) toast(res.srs.hc ? "已標 HC｜10m 重測" : "10m 後再重測");
    else toast(res.intervalDays + "日後再見");
  }
  studySession.index++;
  studySession.revealed = false;
  studySession.confidence = "unsure";
  resetCurrentStudyMasks();
  renderStudyOverlay();
}

function renderStudyOverlay() {
  if (!studySession.active) {
    els.studyBackdrop.classList.add("hidden");
    els.studyBackdrop.replaceChildren();
    return;
  }
  const b = engine.getBoard();
  while (studySession.index < studySession.queue.length) {
    const cand = b && b.nodes[studySession.queue[studySession.index]];
    if (cand && !cand.deletedAt) break;
    studySession.index++;
  }
  const qMeta = engine.getStudyQueue({ frameId: studySession.frameId, includeAll: studySession.includeAll });
  const total = studySession.queue.length;
  const curId = studySession.queue[studySession.index];
  const node = curId && b && b.nodes[curId];
  const frameTitle = (studySession.frameId && b && b.frames[studySession.frameId]) ? b.frames[studySession.frameId].title : "";
  const scopeText = frameTitle ? ("單框：" + frameTitle) : (b ? b.name : "溫習");

  els.studyBackdrop.replaceChildren();
  const card = document.createElement("div");
  card.className = "study-card";

  const head = document.createElement("div");
  head.className = "study-head";
  const hl = document.createElement("div");
  hl.className = "study-head-l";
  const scopeChip = document.createElement("span");
  scopeChip.className = "ver-badge";
  scopeChip.textContent = scopeText;
  const capChip = document.createElement("span");
  capChip.className = "srs-pill";
  capChip.textContent = "今日 " + qMeta.doneToday + "/" + qMeta.cap;
  hl.append(scopeChip, capChip);
  if (node && total > 0) {
    const progChip = document.createElement("span");
    progChip.className = "tour-count";
    progChip.textContent = (studySession.index + 1) + "/" + total;
    hl.appendChild(progChip);
  }
  const srs = node ? sanitizeSrsState(node.srs) : null;
  if (srs && srs.hc) {
    const hcBadge = document.createElement("span");
    hcBadge.className = "hc-pill";
    hcBadge.textContent = "HC";
    hl.appendChild(hcBadge);
  }
  const hr = document.createElement("div");
  hr.className = "study-head-r";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "icon-btn";
  closeBtn.setAttribute("aria-label", "關閉溫習面板");
  closeBtn.appendChild(makeIcon("close", 17));
  closeBtn.addEventListener("click", closeStudySession);
  hr.appendChild(closeBtn);
  head.append(hl, hr);

  const track = document.createElement("div");
  track.className = "study-progress-track";
  const fill = document.createElement("div");
  fill.className = "study-progress-fill";
  const pct = total > 0 ? Math.round((studySession.index / total) * 100) : 100;
  fill.style.width = pct + "%";
  track.appendChild(fill);

  const body = document.createElement("div");
  body.className = "study-body";

  if (!node) {
    const empty = document.createElement("div");
    empty.className = "study-empty";
    const msg = document.createElement("div");
    const acts = document.createElement("div");
    acts.className = "drawer-row";
    if (studySession.capped) {
      msg.textContent = "今日呢科已達上限（" + qMeta.doneToday + "/" + qMeta.cap + " 題），留返聽日記更穩！";
      const extraBtn = document.createElement("button");
      extraBtn.type = "button"; extraBtn.className = "chip-btn"; extraBtn.textContent = "加練到期卡";
      extraBtn.addEventListener("click", () => startStudySession(studySession.frameId, true, false));
      const doneBtn = document.createElement("button");
      doneBtn.type = "button"; doneBtn.className = "dock-btn accent"; doneBtn.textContent = "今日收工";
      doneBtn.addEventListener("click", closeStudySession);
      acts.append(extraBtn, doneBtn);
    } else if (total === 0) {
      msg.textContent = "呢個範圍暫無到期或未熟卡片。";
      const allBtn = document.createElement("button");
      allBtn.type = "button"; allBtn.className = "chip-btn"; allBtn.textContent = "重溫全部卡片";
      allBtn.addEventListener("click", () => startStudySession(studySession.frameId, true, true));
      const backBtn = document.createElement("button");
      backBtn.type = "button"; backBtn.className = "dock-btn accent"; backBtn.textContent = "返白板";
      backBtn.addEventListener("click", closeStudySession);
      acts.append(allBtn, backBtn);
    } else {
      msg.textContent = "呢輪完成 " + studySession.reviewed + " 題（今日累計 " + qMeta.doneToday + "/" + qMeta.cap + "）";
      const weakBtn = document.createElement("button");
      weakBtn.type = "button"; weakBtn.className = "chip-btn"; weakBtn.textContent = "匯出弱點畀 Gemini";
      weakBtn.addEventListener("click", () => {
        const md = compileWeaknessMarkdown(engine.getBoard());
        openMarkdownModal("弱點診斷匯出 (Gemini Markdown)", md, (engine.getBoard().name || "notes") + "-weakness.md");
      });
      const backBtn = document.createElement("button");
      backBtn.type = "button"; backBtn.className = "dock-btn accent"; backBtn.textContent = "返白板";
      backBtn.addEventListener("click", closeStudySession);
      acts.append(weakBtn, backBtn);
    }
    empty.append(msg, acts);
    body.appendChild(empty);
    card.append(head, track, body);
    els.studyBackdrop.appendChild(card);
    els.studyBackdrop.classList.remove("hidden");
    return;
  }

  engine.ui.studyNodeId = node.id;
  const titleRow = document.createElement("div");
  titleRow.className = "study-title-row";
  const h3 = document.createElement("h3");
  h3.className = "study-node-title";
  h3.textContent = node.title;
  titleRow.appendChild(h3);
  body.appendChild(titleRow);

  const ttsBar = view.buildTtsBar(() => [node.title, ...(node.items || []).map((x) => x.text || "")].join("。"), { maskCloze: () => !studySession.revealed });
  body.appendChild(ttsBar);

  for (const item of (node.items || [])) {
    const box = document.createElement("section");
    box.className = "study-item-box";
    const ih = document.createElement("div");
    ih.className = "study-item-head";
    ih.appendChild(makeIcon(item.type === "photo" ? "photo" : item.type === "pdf" ? "pdf" : "text", 14));
    const nameSp = document.createElement("span");
    nameSp.textContent = item.name || "筆記";
    ih.appendChild(nameSp);
    const ib = document.createElement("div");
    ib.className = "study-item-body";
    if (item.type === "photo") {
      ib.appendChild(view.buildPhotoOccludeBlock(node, item, { studyMode: true }));
    } else if (item.type === "pdf" || item.type === "word") {
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "chip-btn";
      setBtnContent(openBtn, "pdf", "開啟原檔");
      openBtn.addEventListener("click", async () => {
        try {
          const u = await view.resolveMediaUrl(item);
          if (!u) { toast("此裝置無原檔"); return; }
          if (/^blob:/i.test(u) || /^https:\/\//i.test(u)) window.open(u, "_blank", "noopener,noreferrer");
          else toast("檔案連結格式無效");
        } catch (_) {
          toast("開啟原檔失敗");
        }
      });
      ib.appendChild(openBtn);
    }
    const rawTxt = String(item.text || "").trim();
    if (rawTxt) {
      if (!studySession.revealed && /\{\{[^}]+\}\}/.test(rawTxt)) {
        const cb = document.createElement("div");
        cb.className = "cloze-box";
        for (const p of rawTxt.split(/(\{\{[^}]+\}\})/g)) {
          if (p.startsWith("{{") && p.endsWith("}}")) {
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "cloze-chip";
            chip.textContent = p.slice(2, -2);
            chip.addEventListener("click", () => chip.classList.toggle("revealed"));
            cb.appendChild(chip);
          } else if (p) {
            cb.appendChild(document.createTextNode(p));
          }
        }
        ib.appendChild(cb);
      } else {
        const txtDiv = document.createElement("div");
        txtDiv.className = "study-text";
        txtDiv.textContent = rawTxt.replace(/\{\{([^}]+)\}\}/g, "$1");
        ib.appendChild(txtDiv);
      }
    }
    box.append(ih, ib);
    body.appendChild(box);
  }

  const hqaSec = view.buildHqaSection(node, { studyMode: true, defaultOpen: true, revealAnswers: studySession.revealed });
  if (hqaSec) body.appendChild(hqaSec);

  const foot = document.createElement("div");
  foot.className = "study-foot";
  const confRow = document.createElement("div");
  confRow.className = "conf-row";
  const confLbl = document.createElement("span");
  confLbl.className = "conf-label";
  confLbl.textContent = "把握：";
  const bUnsure = document.createElement("button");
  bUnsure.type = "button";
  bUnsure.className = "conf-btn" + (studySession.confidence === "unsure" ? " active" : "");
  bUnsure.textContent = "唔肯定";
  const bSure = document.createElement("button");
  bSure.type = "button";
  bSure.className = "conf-btn is-sure" + (studySession.confidence === "sure" ? " active" : "");
  bSure.textContent = "好有信心";
  const syncConfUI = () => {
    bUnsure.classList.toggle("active", studySession.confidence === "unsure");
    bSure.classList.toggle("active", studySession.confidence === "sure");
    const subA = foot.querySelector(".again-sub");
    if (subA) subA.textContent = studySession.confidence === "sure" ? "10m 重測 · 標 HC" : "10m 重測";
  };
  bUnsure.addEventListener("click", () => { studySession.confidence = "unsure"; syncConfUI(); });
  bSure.addEventListener("click", () => { studySession.confidence = "sure"; syncConfUI(); });
  confRow.append(confLbl, bUnsure, bSure);
  foot.appendChild(confRow);

  if (!studySession.revealed) {
    const revBtn = document.createElement("button");
    revBtn.type = "button";
    revBtn.className = "study-reveal-btn";
    revBtn.textContent = "顯示答案";
    revBtn.addEventListener("click", () => { view.stopSpeech(); studySession.revealed = true; renderStudyOverlay(); });
    foot.appendChild(revBtn);
  } else {
    const now = Date.now();
    const goodPrev = reviewNodeFsrs(node.srs, 3, { now });
    const gRow = document.createElement("div");
    gRow.className = "grade-row";
    const bAgain = document.createElement("button");
    bAgain.type = "button";
    bAgain.className = "grade-btn grade-again";
    const aLbl = document.createElement("span"); aLbl.textContent = "唔記得";
    const aSub = document.createElement("span"); aSub.className = "grade-sub again-sub";
    aSub.textContent = studySession.confidence === "sure" ? "10m 重測 · 標 HC" : "10m 重測";
    bAgain.append(aLbl, aSub);
    bAgain.addEventListener("click", () => submitStudyGrade(1));
    const bGood = document.createElement("button");
    bGood.type = "button";
    bGood.className = "grade-btn grade-good";
    const gLbl = document.createElement("span"); gLbl.textContent = "記得";
    const gSub = document.createElement("span"); gSub.className = "grade-sub";
    gSub.textContent = goodPrev.intervalDays + "日後";
    bGood.append(gLbl, gSub);
    bGood.addEventListener("click", () => submitStudyGrade(3));
    gRow.append(bAgain, bGood);
    foot.appendChild(gRow);
  }

  card.append(head, track, body, foot);
  els.studyBackdrop.appendChild(card);
  els.studyBackdrop.classList.remove("hidden");
}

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
    hideHealthBar();
  } else {
    view.stopSpeech();
    closeStudySession();
    engine.ui.unreadOnly = false;
    engine.ui.focusFrameId = null;
  }
  document.documentElement.dataset.scene = m;
  try { localStorage.setItem("notes_scene_mode", m); } catch (_) {}
  syncToolbarState();
  renderTourBar();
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

function renderColorFilterMenu() {
  const pop = els.colorFilterPopover;
  if (!pop) return;
  pop.replaceChildren();
  const cf = engine.ui.colorFilter || "";
  const nodes = engine.getLiveNodes();
  const counts = new Map();
  let noneCount = 0;
  for (const n of nodes) {
    const c = String(n.color || "").trim().toLowerCase();
    if (!c) noneCount++;
    else counts.set(c, (counts.get(c) || 0) + 1);
  }
  const makeRow = (val, label, count, showDot) => {
    const active = cf === val;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "color-filter-row" + (active ? " active" : "");
    btn.setAttribute("role", "menuitemradio");
    btn.setAttribute("aria-checked", active ? "true" : "false");
    const left = document.createElement("span");
    left.className = "color-filter-left";
    if (showDot) {
      const dot = document.createElement("span");
      dot.className = "color-dot" + (val === "none" ? " is-none" : "");
      if (val !== "none") applyColorAttr(dot, val);
      left.appendChild(dot);
    } else {
      left.appendChild(makeIcon("layers", 14));
    }
    const txt = document.createElement("span");
    txt.textContent = label;
    left.appendChild(txt);
    const cnt = document.createElement("span");
    cnt.className = "color-filter-count";
    cnt.textContent = String(count);
    btn.append(left, cnt);
    btn.addEventListener("click", () => {
      engine.ui.colorFilter = (val && cf === val) ? "" : val;
      syncToolbarState();
      closeAllPopovers();
      view.renderAll();
    });
    return btn;
  };

  pop.appendChild(makeRow("", "全部顏色", nodes.length, false));
  const entries = [];
  if (noneCount > 0 || cf === "none") entries.push(["none", noneCount]);
  for (const c of SEMANTIC_COLORS) {
    const cnt = counts.get(c) || 0;
    if (cnt > 0 || cf === c) entries.push([c, cnt]);
  }
  const customKeys = [];
  for (const k of counts.keys()) {
    if (parseCustomHue(k) !== null) customKeys.push(k);
  }
  if (parseCustomHue(cf) !== null && !customKeys.includes(cf)) customKeys.push(cf);
  customKeys.sort((a, z) => (parseCustomHue(a) || 0) - (parseCustomHue(z) || 0));
  for (const k of customKeys) entries.push([k, counts.get(k) || 0]);

  if (entries.length) {
    const sep = document.createElement("div");
    sep.className = "popover-sep";
    pop.appendChild(sep);
    for (const [val, cnt] of entries) {
      pop.appendChild(makeRow(val, formatColorLabel(val), cnt, true));
    }
  } else {
    const note = document.createElement("div");
    note.className = "popover-note";
    note.textContent = "呢科暫無筆記卡片";
    pop.appendChild(note);
  }
}

function syncToolbarState() {
  document.getElementById("btnUndo").disabled = !engine.undoStack.length;
  document.getElementById("btnRedo").disabled = !engine.redoStack.length;
  setPopoverRow(document.getElementById("btnMagnet"), "magnet", "磁吸對齊", engine.ui.magnetOn ? "開" : "關", engine.ui.magnetOn);
  setPopoverRow(document.getElementById("btnBoxSelect"), "box", "框選多拉", canvas.boxSelectMode ? "開" : "關", canvas.boxSelectMode);
  const cf = engine.ui.colorFilter || "";
  els.btnColorFilter.classList.toggle("active", Boolean(cf));
  els.btnColorFilter.replaceChildren();
  if (cf) {
    const dot = document.createElement("span");
    dot.className = "color-dot" + (cf === "none" ? " is-none" : "");
    if (cf !== "none") applyColorAttr(dot, cf);
    const lbl = document.createElement("span");
    const h = parseCustomHue(cf);
    lbl.textContent = cf === "none" ? "無色" : (h !== null ? h + "°" : formatColorLabel(cf));
    els.btnColorFilter.append(dot, lbl);
    els.btnColorFilter.setAttribute("aria-label", "按顏色篩選：目前 " + formatColorLabel(cf));
  } else {
    setBtnContent(els.btnColorFilter, "filter", "篩色");
    els.btnColorFilter.setAttribute("aria-label", "按顏色篩選");
  }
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
  const qMeta = engine.getStudyQueue({ frameId: null });
  let studyLbl = "溫習";
  if (qMeta.remaining === 0 && qMeta.doneToday >= qMeta.cap) studyLbl = "溫習 (滿)";
  else if (qMeta.totalEligible > 0) studyLbl = "溫習 " + Math.min(qMeta.totalEligible, qMeta.remaining);
  setBtnContent(els.btnStudyStart, "book", studyLbl);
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
        if (h.boardId !== engine.state.activeBoardId) { view.stopSpeech(); closeStudySession(); engine.setActiveBoard(h.boardId); }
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
  setBtnContent(els.btnColorFilter, "filter", "篩色");
  setBtnContent(document.getElementById("btnUnread"), "filter", "未熟");
  setBtnContent(document.getElementById("btnMaskMode"), "eyeOff", "自測");
  setBtnContent(els.btnMoreMenu, "sliders", "更多");
  setBtnContent(document.getElementById("btnAddBoard"), "plus", "新科目");
  setBtnContent(document.getElementById("btnZoomOut"), "minus", "");
  setBtnContent(document.getElementById("btnZoomIn"), "plus", "");
  setBtnContent(document.getElementById("btnAutoLayout"), "layout", "整理");
  setBtnContent(document.getElementById("btnConnect"), "link", "連線");
  setBtnContent(document.getElementById("btnAddFile"), "plus", "新增");
  setBtnContent(els.btnTourToggle, "layers", "巡覽");
  setBtnContent(els.btnTourPrev, "chevronLeft", "");
  setBtnContent(els.btnTourNext, "chevronRight", "");
  setBtnContent(document.getElementById("btnAddFrame"), "frame", "分區框");
  setBtnContent(els.btnAIMenu, "ai", "AI ↕");
  setPopoverRow(document.getElementById("btnImportAI"), "import", "匯入 AI JSON", "", false);
  setPopoverRow(document.getElementById("btnExportAI"), "export", "匯出 Markdown", "", false);
  setPopoverRow(document.getElementById("btnExportWeakness"), "alert", "匯出弱點畀 Gemini", "", false);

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

  els.btnColorFilter.addEventListener("click", (e) => {
    e.stopPropagation();
    const wasOpen = !els.colorFilterPopover.classList.contains("hidden");
    if (!wasOpen) renderColorFilterMenu();
    togglePopover(els.colorFilterPopover, els.btnColorFilter);
  });
  els.btnMoreMenu.addEventListener("click", (e) => { e.stopPropagation(); togglePopover(els.morePopover, els.btnMoreMenu); });
  els.btnAIMenu.addEventListener("click", (e) => { e.stopPropagation(); togglePopover(els.aiPopover, els.btnAIMenu); });
  els.btnTimerMenu.addEventListener("click", (e) => { e.stopPropagation(); togglePopover(els.timerPopover, els.btnTimerMenu); });

  els.btnStudyStart.addEventListener("click", () => startStudySession(engine.ui.focusFrameId || null, false, false));
  els.btnTourToggle.addEventListener("click", () => {
    if (engine.ui.focusFrameId) {
      engine.ui.focusFrameId = null;
      renderTourBar();
      view.renderAll();
      return;
    }
    const f = engine.stepFrameTour(1);
    if (!f) { toast("呢科暫無分區框"); return; }
    renderTourBar();
    focusCameraOnFrame(f);
  });
  els.btnTourPrev.addEventListener("click", () => { const f = engine.stepFrameTour(-1); if (f) { renderTourBar(); focusCameraOnFrame(f); } });
  els.btnTourNext.addEventListener("click", () => { const f = engine.stepFrameTour(1); if (f) { renderTourBar(); focusCameraOnFrame(f); } });
  els.btnTourStudy.addEventListener("click", () => { if (engine.ui.focusFrameId) startStudySession(engine.ui.focusFrameId, false, false); });
  els.btnTourExit.addEventListener("click", () => { engine.ui.focusFrameId = null; renderTourBar(); view.renderAll(); });

  els.btnTimerOff.addEventListener("click", () => { studyTimer.start("off"); closeAllPopovers(); });
  els.btnTimer15.addEventListener("click", () => { studyTimer.start("15m"); closeAllPopovers(); });
  els.btnTimer25.addEventListener("click", () => { studyTimer.start("25m"); closeAllPopovers(); });
  els.btnTimerFlow.addEventListener("click", () => { studyTimer.start("flow"); closeAllPopovers(); });
  els.btnTimerPause.addEventListener("click", () => {
    const s = studyTimer.snapshot();
    if (s.running) studyTimer.pause();
    else studyTimer.resume();
  });
  els.btnTimerReset.addEventListener("click", () => studyTimer.reset());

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

  document.getElementById("btnZoomOut").addEventListener("click", () => canvas.zoomStep(-1));
  document.getElementById("btnZoomIn").addEventListener("click", () => canvas.zoomStep(1));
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
    const b = engine.getBoard();
    openMarkdownModal("匯出文檔 AI 分析 (Gemini Markdown)", compileBoardMarkdown(b), (b.name || "notes") + "-gemini.md");
  });

  document.getElementById("btnExportWeakness").addEventListener("click", () => {
    closeAllPopovers();
    const b = engine.getBoard();
    openMarkdownModal("匯出弱點診斷 (Gemini Markdown)", compileWeaknessMarkdown(b), (b.name || "notes") + "-weakness.md");
  });

  document.getElementById("btnCloudModal").addEventListener("click", () => {
    preloadFirebase();
    openModal("雲端合併同步 & JSON 離線備份", (card) => {
      const configured = isCloudConfigured();
      const user = getCurrentUser();
      const proj = getCloudProjectId();
      const info = document.createElement("div");
      info.textContent = user
        ? "已登入：" + (user.email || user.uid)
        : (configured ? "雲端已設定（" + proj + "），尚未登入" : "目前為本機離線模式（未填 Firebase 設定）");
      const statusEl = document.createElement("div");
      statusEl.className = "cloud-status hidden";
      const setStatus = (msg, isErr) => {
        statusEl.textContent = String(msg || "");
        statusEl.classList.toggle("hidden", !msg);
        statusEl.classList.toggle("is-err", Boolean(isErr));
      };
      const row = document.createElement("div");
      row.className = "drawer-row";
      const loginBtn = document.createElement("button");
      loginBtn.type = "button";
      loginBtn.className = "dock-btn accent";
      loginBtn.disabled = !configured;
      loginBtn.textContent = !configured ? "離線模式（未設雲端）" : (user ? "立即雲端合併同步" : "Google 登入並合併同步");
      const redirectBtn = document.createElement("button");
      redirectBtn.type = "button";
      redirectBtn.className = "chip-btn hidden";
      redirectBtn.textContent = "改用跳轉登入";
      redirectBtn.addEventListener("click", async () => {
        try {
          redirectBtn.disabled = true;
          saveLocalState(engine.exportState());
          setStatus("正在跳轉至 Google 登入...", false);
          const rr = await signInGoogleRedirect();
          if (rr && !rr.ok) { setStatus(rr.reason, true); toast(rr.reason); }
        } catch (_) {
          setStatus("跳轉登入失敗", true);
          toast("跳轉登入失敗");
        } finally {
          redirectBtn.disabled = false;
        }
      });
      loginBtn.addEventListener("click", async () => {
        if (loginBtn.disabled) return;
        loginBtn.disabled = true;
        loginBtn.textContent = "連接中...";
        setStatus("正在連接 Google 並準備同步...", false);
        try {
          if (!getCurrentUser()) {
            const res = await signInGoogle();
            if (!res.ok) {
              setStatus(res.reason, true);
              toast(res.reason);
              if (res.code === "auth/popup-blocked" || res.code === "auth/operation-not-supported-in-this-environment") {
                redirectBtn.classList.remove("hidden");
              }
              return;
            }
          }
          const sr = await syncWithCloud(engine);
          if (!sr.ok) {
            setStatus(sr.reason, true);
            toast(sr.reason);
            return;
          }
          syncToolbarState();
          toast("雲端合併完成");
          closeModal();
        } catch (err) {
          const em = (err && (err.code || err.message)) || "未知錯誤";
          setStatus("同步失敗：" + em, true);
          toast("同步失敗：" + em);
        } finally {
          loginBtn.disabled = !isCloudConfigured();
          loginBtn.textContent = getCurrentUser() ? "立即雲端合併同步" : "Google 登入並合併同步";
        }
      });
      const expBtn = document.createElement("button");
      expBtn.type = "button"; expBtn.className = "chip-btn"; expBtn.textContent = "匯出 JSON 備份";
      expBtn.addEventListener("click", () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(engine.exportState(), null, 2)], { type: "application/json" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = "notes-board-backup.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        try { localStorage.setItem("notes_last_backup_at", String(Date.now())); } catch (_) {}
        updateBackupAgeNote();
        toast("已下載備份");
      });
      const impBtn = document.createElement("button");
      impBtn.type = "button"; impBtn.className = "chip-btn"; impBtn.textContent = "匯入 JSON 合併";
      impBtn.addEventListener("click", () => { els.hiddenJsonInput.value = ""; els.hiddenJsonInput.click(); });
      row.append(loginBtn, redirectBtn, expBtn, impBtn);
      if (user) {
        const logoutBtn = document.createElement("button");
        logoutBtn.type = "button"; logoutBtn.className = "chip-btn"; logoutBtn.textContent = "登出";
        logoutBtn.addEventListener("click", async () => {
          try {
            const lr = await signOutGoogle();
            if (!lr.ok) { setStatus(lr.reason, true); toast(lr.reason); return; }
            syncToolbarState();
            toast("已登出雲端");
            closeModal();
          } catch (_) {
            setStatus("登出失敗", true);
            toast("登出失敗");
          }
        });
        row.appendChild(logoutBtn);
      }
      card.append(info, statusEl, row);
    });
  });

  initAuthState(
    () => { if (typeof syncToolbarState === "function") syncToolbarState(); },
    async (redirRes) => {
      if (!redirRes) return;
      if (!redirRes.ok) { toast(redirRes.reason); return; }
      try {
        const sr = await syncWithCloud(engine);
        syncToolbarState();
        toast(sr.ok ? "雲端合併完成" : sr.reason);
      } catch (_) {
        toast("雲端合併失敗");
      }
    }
  );
  preloadFirebase();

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
    if (studySession.active) return;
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
      if (!els.modalBackdrop.classList.contains("hidden")) { closeModal(); return; }
      if (studySession.active) { closeStudySession(); return; }
      if (engine.ui.connectMode) { engine.ui.connectMode = false; engine.ui.connectFromId = null; syncToolbarState(); }
      return;
    }
    if (studySession.active) return;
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
window.addEventListener("pagehide", () => { view.stopSpeech(); flushLocalSave(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flushLocalSave();
  else studyTimer.tick();
});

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
  if (reason === "board") {
    view.stopSpeech();
    if (studySession.active) closeStudySession();
    canvas.applyViewport();
  }
  if (reason === "move") {
    view.renderLiveGeometry();
    return;
  }
  renderTourBar();
  view.renderAll();
});

initIconsAndBindings();
const savedTts = localStorage.getItem("notes_tts_lang") || "zh-HK";
engine.ui.ttsLang = TTS_LANGS.includes(savedTts) ? savedTts : "zh-HK";
applyUiMode(localStorage.getItem("notes_ui_mode") || "tablet");
applyTheme(localStorage.getItem("notes_theme") || "dark");
applySceneMode(localStorage.getItem("notes_scene_mode") || "build");
syncTimerUI(studyTimer.snapshot());
canvas.applyViewport(true);
view.renderAll();
renderTourBar();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
