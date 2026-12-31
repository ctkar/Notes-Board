import fs from 'node:fs';
import path from 'node:path';
import cp from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
}

console.log("Running Notes-Board 5-Channel Release & Security Gate...");

const sw = read("sw.js");
const verMatch = sw.match(/APP_VER\s*=\s*['"](v\d+)['"]/);
if (!verMatch) errors.push("sw.js missing APP_VER");
const APP_VER = verMatch ? verMatch[1] : "";
if (!sw.includes("notes-' + APP_VER") && !sw.includes("notes-\" + APP_VER")) {
  errors.push("sw.js CACHE must derive from APP_VER");
}
if (!sw.includes("| " + APP_VER + " */")) errors.push("sw.js header version mismatch");

const html = read("index.html");
const badgeMatch = html.match(/id="appVerBadge">(v\d+)</);
if (!badgeMatch || badgeMatch[1] !== APP_VER) errors.push("index.html visible badge != " + APP_VER);
const titleMatch = html.match(/<title>[^<]*(v\d+)[^<]*<\/title>/);
if (!titleMatch || titleMatch[1] !== APP_VER) errors.push("index.html <title> version != " + APP_VER);

const jsFiles = fs.readdirSync(path.join(root, "js")).filter((f) => f.endsWith(".js")).map((f) => "js/" + f);
const cssFiles = fs.readdirSync(path.join(root, "css")).filter((f) => f.endsWith(".css")).map((f) => "css/" + f);
const scanTargets = ["index.html", "sw.js", ...jsFiles, ...cssFiles];

for (const rel of scanTargets) {
  const src = read(rel);
  for (const m of src.matchAll(/\?v=(v\d+)/g)) {
    if (m[1] !== APP_VER) errors.push(rel + " stale query ?v=" + m[1] + " (expected " + APP_VER + ")");
  }
}

const coreMatch = sw.match(/const CORE = \[([\s\S]*?)\];/);
if (!coreMatch) {
  errors.push("sw.js CORE list missing");
} else {
  const coreItems = [...coreMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  const coreClean = new Set();
  for (const item of coreItems) {
    if (item === "./") continue;
    const rel = item.replace(/^\.\//, "").split("?")[0];
    coreClean.add(rel);
    if (!fs.existsSync(path.join(root, rel))) errors.push("sw.js CORE missing file on disk: " + rel);
  }
  for (const asset of [...jsFiles, ...cssFiles]) {
    if (!coreClean.has(asset)) errors.push("Asset missing from sw.js CORE: " + asset);
  }
}

const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
for (const rel of ["index.html", ...jsFiles]) {
  const src = read(rel);
  if (emojiRe.test(src)) errors.push("Emoji UI clutter detected in " + rel);
}

for (const rel of jsFiles) {
  const src = read(rel);
  if (/\.innerHTML\b|document\.write\s*\(/.test(src)) errors.push("XSS sink forbidden in " + rel);
  const chk = cp.spawnSync(process.execPath, ["--input-type=module", "--check"], { input: src, encoding: "utf8" });
  if (chk.status !== 0) errors.push("ESM syntax error in " + rel + ": " + chk.stderr);
}

const swChk = cp.spawnSync(process.execPath, ["--input-type=commonjs", "--check"], { input: sw, encoding: "utf8" });
if (swChk.status !== 0) errors.push("sw.js syntax error: " + swChk.stderr);
for (const jf of ["manifest.json", "package.json"]) {
  try { JSON.parse(read(jf)); } catch (e) { errors.push(jf + " invalid JSON: " + e.message); }
}

const viewSrc = read("js/view.js");
if (!viewSrc.includes("sanitizeCloudUrl") || !viewSrc.includes("noopener,noreferrer")) {
  errors.push("js/view.js missing https:// cloudUrl sanitizer or noopener,noreferrer guard");
}

const cssClean = read("css/app.css").replace(/\/\*[\s\S]*?\*\//g, "");
if (/backdrop-filter/i.test(cssClean)) errors.push("Forbidden backdrop-filter in css/app.css");
if (/@keyframes|\banimation\s*:/i.test(cssClean)) errors.push("Forbidden idle animation in css/app.css");
if (emojiRe.test(cssClean)) errors.push("Emoji UI clutter detected in css/app.css");
const dataSrcChk = read("js/data.js");
if (!dataSrcChk.includes("sanitizeEdgeProps") || !dataSrcChk.includes("sanitizeFrameProps")) {
  errors.push("js/data.js missing sanitizeEdgeProps or sanitizeFrameProps");
}

const appSrcChk = read("js/app.js");
if (!appSrcChk.includes("isComposing") || !appSrcChk.includes('meta[name="theme-color"]')) {
  errors.push("js/app.js missing IME isComposing guard or theme-color sync");
}

if (!dataSrcChk.includes("parseImportPayload")) {
  errors.push("js/data.js missing parseImportPayload adapter");
}
const canvasSrcChk = read("js/canvas.js");
if (!canvasSrcChk.includes("getMaxScale") || !appSrcChk.includes("btnImportAI") || !appSrcChk.includes("pointermove")) {
  errors.push("v5 guard failed: missing dynamic getMaxScale, btnImportAI, or minimap pointermove drag");
}
if (/\.world-layer\s*\{[^}]*will-change\s*:\s*transform/i.test(cssClean)) {
  errors.push("Permanent will-change on .world-layer causes zoom blur");
}
if (!html.includes('id="edgeLabelsLayer"') || !/\.edge-labels-layer\s*\{[^}]*z-index\s*:\s*4/i.test(cssClean) || !/pointer-events\s*:\s*none/i.test(cssClean)) {
  errors.push("v6 guard failed: missing independent .edge-labels-layer z-index:4 / pointer-events:none");
}
if (!viewSrc.includes("edgeLabelsLayer") || (!viewSrc.includes("lg.dataset.color") && !viewSrc.includes("applyColorAttr(lg,")) || !canvasSrcChk.includes(".edge-label-g") || !dataSrcChk.includes("estimateEdgeLabelWidth")) {
  errors.push("v6 guard failed: missing edgeLabelsLayer wiring, color inherit, pointerdown guard, or estimateEdgeLabelWidth");
}

if (/invert\s*\(/i.test(cssClean)) errors.push("Forbidden invert() filter in css/app.css");
if (!dataSrcChk.includes("splitTitleBadge") || !dataSrcChk.includes("auditBoardClearance")) {
  errors.push("v7 guard failed: js/data.js missing splitTitleBadge or auditBoardClearance");
}
if (!canvasSrcChk.includes("zoomTier") || !canvasSrcChk.includes("this.drag && this.drag.pointerId === e.pointerId")) {
  errors.push("v7 guard failed: js/canvas.js missing zoomTier or symmetric pointercancel drag rollback");
}
if (!html.includes('id="sceneSwitch"') || !html.includes('id="healthBar"')) {
  errors.push("v7 guard failed: index.html missing sceneSwitch or healthBar");
}
if (!viewSrc.includes("splitTitleBadge") || !viewSrc.includes("stack-acc-toggle")) {
  errors.push("v7 guard failed: js/view.js missing splitTitleBadge or accordion toggle");
}
if (!appSrcChk.includes("searchAllBoards") || !appSrcChk.includes("applySceneMode")) {
  errors.push("v7 guard failed: js/app.js missing all-board search or applySceneMode");
}

const studyPath = path.join(root, "js/study.js");
if (!fs.existsSync(studyPath)) {
  errors.push("v8 guard failed: js/study.js missing");
} else {
  const studySrcChk = read("js/study.js");
  if (!studySrcChk.includes("FSRS6_W") || !studySrcChk.includes("DAILY_CAP_PER_BOARD") || !studySrcChk.includes("splitSpeechSentences") || !studySrcChk.includes("createStaticStudyTimer")) {
    errors.push("v8 guard failed: js/study.js missing core exports");
  }
}
const exportSrcChk = read("js/export.js");
if (!exportSrcChk.includes("compileWeaknessMarkdown")) {
  errors.push("v8 guard failed: js/export.js missing compileWeaknessMarkdown");
}
if (!html.includes('id="studyBackdrop"') || !html.includes('id="tourBar"') || !html.includes('id="btnTimerMenu"') || !html.includes('id="btnExportWeakness"')) {
  errors.push("v8 guard failed: index.html missing studyBackdrop, tourBar, btnTimerMenu, or btnExportWeakness");
}
if (!viewSrc.includes("buildPhotoOccludeBlock") || !viewSrc.includes("buildHqaSection") || !viewSrc.includes("buildTtsBar") || !viewSrc.includes("pointercancel")) {
  errors.push("v8 guard failed: js/view.js missing full-mask/HQ&A/TTS/pointercancel");
}
if (!appSrcChk.includes("startStudySession") || !appSrcChk.includes("createStaticStudyTimer") || !appSrcChk.includes("compileWeaknessMarkdown")) {
  errors.push("v8 guard failed: js/app.js missing study session, timer, or weakness export wiring");
}
if (!read("css/app.css").includes("/* v8-study-loop-styles */") || !cssClean.includes(".study-backdrop")) {
  errors.push("v8 guard failed: css/app.css missing v8 study loop styles");
}
if (!read("css/app.css").includes("/* v9-frame-color-and-edge-routing */") || !cssClean.includes(":where(.group-frame)")) {
  errors.push("v9 guard failed: css/app.css missing zero-specificity :where(.group-frame) color fix");
}
const aiPopIdx = html.indexOf('id="aiPopover"');
const addFrIdx = html.indexOf('id="btnAddFrame"');
if (addFrIdx < 0 || (aiPopIdx >= 0 && addFrIdx > aiPopIdx)) {
  errors.push("v9 guard failed: btnAddFrame must live in bottomDock, not inside aiPopover");
}
if (!viewSrc.includes("export function computeEdgeGeometry") || !viewSrc.includes("detoured")) {
  errors.push("v9 guard failed: js/view.js missing obstacle-aware computeEdgeGeometry");
}
const bannedRe = /SpeechRecognition|webkitSpeechRecognition|OpenDyslexic|elkjs|bionic/i;
for (const rel of scanTargets) {
  if (bannedRe.test(read(rel))) errors.push("Forbidden dependency/mode detected in " + rel);
}

// v10 guard: brace-scoped async event handlers + cloud auth & openBtn checks
function v10IsRegexStart(src, slashIdx) {
  let j = slashIdx - 1;
  while (j >= 0 && /\s/.test(src[j])) j--;
  if (j < 0) return true;
  if ("([{},;=!?&|+-*%^~:".includes(src[j])) return true;
  const tail = src.slice(Math.max(0, j - 8), j + 1);
  return /\b(?:return|throw|case|typeof|void|delete|in|of)$/.test(tail);
}
function v10FindBlockEnd(src, openIdx) {
  if (src[openIdx] !== "{") return -1;
  let depth = 0, i = openIdx;
  const sq = String.fromCharCode(39), dq = String.fromCharCode(34), bt = String.fromCharCode(96);
  while (i < src.length) {
    const ch = src[i], nx = src[i + 1];
    if (ch === "/" && nx === "/") { const nl = src.indexOf("\n", i + 2); i = nl < 0 ? src.length : nl + 1; continue; }
    if (ch === "/" && nx === "*") { const cl = src.indexOf("*/", i + 2); i = cl < 0 ? src.length : cl + 2; continue; }
    if (ch === sq || ch === dq || ch === bt) {
      const q = ch; i++;
      while (i < src.length) { if (src[i] === "\\") { i += 2; continue; } if (src[i] === q) { i++; break; } i++; }
      continue;
    }
    if (ch === "/" && v10IsRegexStart(src, i)) {
      i++; let inC = false;
      while (i < src.length) {
        if (src[i] === "\\") { i += 2; continue; }
        if (src[i] === "[") inC = true;
        else if (src[i] === "]") inC = false;
        else if (src[i] === "/" && !inC) { i++; break; }
        else if (src[i] === "\n") break;
        i++;
      }
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) return i; }
    i++;
  }
  return -1;
}
const v10AsyncRe = /(?:addEventListener\s*\([^,]+,\s*|onclick\s*=\s*)async\s*(?:function\s*(?:\w+\s*)?\([^)]*\)|(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>)\s*\{/g;
for (const rel of jsFiles) {
  const src = read(rel);
  let am;
  v10AsyncRe.lastIndex = 0;
  while ((am = v10AsyncRe.exec(src)) !== null) {
    const bi = am.index + am[0].length - 1;
    const ei = v10FindBlockEnd(src, bi);
    const body = ei > bi ? src.slice(bi, ei + 1) : "";
    if (!/\btry\s*\{/.test(body) && !/\.catch\s*\(/.test(body)) {
      const ln = src.slice(0, am.index).split("\n").length;
      errors.push("v10 guard failed: unguarded async handler in " + rel + ":" + ln);
    }
  }
}
const v10Net = read("js/net.js");
for (const fn of ["preloadFirebase", "initAuthState", "signInGoogleRedirect", "signOutGoogle", "formatFirebaseError", "isCloudConfigured"]) {
  if (!v10Net.includes("export " + (fn.startsWith("sign") ? "async " : "") + "function " + fn)) {
    errors.push("v10 guard failed: js/net.js missing " + fn);
  }
}
const v10App = read("js/app.js");
if (!v10App.includes("unhandledrejection") || !v10App.includes("preloadFirebase") || !v10App.includes("signInGoogleRedirect")) {
  errors.push("v10 guard failed: js/app.js missing unhandledrejection, preloadFirebase, or redirect fallback");
}
if (v10App.includes("目前為本機離線模式（填入 firebase-config.js 即啟用雲端）")) {
  errors.push("v10 guard failed: js/app.js still contains stale offline message");
}
if (!read("js/view.js").includes("此裝置無原檔")) {
  errors.push("v10 guard failed: js/view.js openBtn missing local-file-missing feedback");
}
if (!read("css/app.css").includes("/* v10-cloud-auth-status */")) {
  errors.push("v10 guard failed: css/app.css missing v10-cloud-auth-status");
}

// v13 guard: single-source 12 colors, strict #hex sanitizer, universal filter & custom OKLCH wheel
const v13DupRe = /\b(?:const|let|var)\s+COLOR_LABELS\b/;
if (!dataSrcChk.includes("export const COLOR_LABELS =")) {
  errors.push("v13 guard failed: js/data.js missing single-source COLOR_LABELS");
}
for (const rel of jsFiles) {
  if (rel === "js/data.js") continue;
  if (v13DupRe.test(read(rel))) errors.push("v13 guard failed: duplicate COLOR_LABELS in " + rel);
}
const v13SanSig = "export function sanitizeColor(val, fallback = 'slate') {";
const v13SanIdx = dataSrcChk.indexOf(v13SanSig);
const v13SanEnd = v13SanIdx >= 0 ? v10FindBlockEnd(dataSrcChk, v13SanIdx + v13SanSig.length - 1) : -1;
const v13SanBody = v13SanEnd > v13SanIdx ? dataSrcChk.slice(v13SanIdx, v13SanEnd + 1) : "";
if (!v13SanBody.includes("hexToHueToken(s, true)") || /hexToHueToken\s*\(\s*[^,)]+\s*\)/.test(v13SanBody) || v13SanBody.includes("false")) {
  errors.push("v13 guard failed: sanitizeColor must strictly call hexToHueToken(s, true)");
}
if (!dataSrcChk.includes("hexToHueToken(raw, requireHash = false)") || !dataSrcChk.includes("export function matchesColorFilter(")) {
  errors.push("v13 guard failed: js/data.js missing requireHash or matchesColorFilter");
}
if (!read("js/engine.js").includes("colorFilter:")) {
  errors.push("v13 guard failed: js/engine.js missing ui.colorFilter");
}
const v13BtnMatch = html.match(/<button[^>]*id="btnColorFilter"[^>]*>/);
if (!v13BtnMatch || v13BtnMatch[0].includes("only-study") || !html.includes('id="colorFilterPopover"')) {
  errors.push("v13 guard failed: index.html #btnColorFilter must be universal (no only-study) with #colorFilterPopover");
}
for (const tok of ["export function applyColorAttr", "export function buildColorPicker", "matchesColorFilter", "formatColorLabel", "只睇此色", "pointercancel"]) {
  if (!viewSrc.includes(tok)) errors.push("v13 guard failed: js/view.js missing " + tok);
}
for (const tok of ["btnColorFilter", "colorFilterPopover", "buildColorPicker", "renderColorFilterMenu", "onToggleColorFilter"]) {
  if (!v10App.includes(tok)) errors.push("v13 guard failed: js/app.js missing " + tok);
}
const v13SceneSig = "function applySceneMode(mode) {";
const v13SceneIdx = v10App.indexOf(v13SceneSig);
const v13SceneEnd = v13SceneIdx >= 0 ? v10FindBlockEnd(v10App, v13SceneIdx + v13SceneSig.length - 1) : -1;
const v13SceneBody = v13SceneEnd > v13SceneIdx ? v10App.slice(v13SceneIdx, v13SceneEnd + 1) : "";
if (!v13SceneBody || v13SceneBody.includes("colorFilter")) {
  errors.push("v13 guard failed: applySceneMode must not reset colorFilter");
}
const v13LightCss = cssClean.match(/(?:^|\n)\[data-color="custom"\]\s*\{([^}]*)\}/);
const v13DarkCss = cssClean.match(/html\[data-theme="dark"\]\s+\[data-color="custom"\]\s*\{([^}]*)\}/);
const v13WheelCss = cssClean.match(/\.hue-wheel\s*\{([^}]*)\}/);
const v13DimCss = cssClean.match(/\.group-frame\.filter-dim\s*\{([^}]*)\}/);
if (!read("css/app.css").includes("/* v13-custom-hue-and-color-filter */") || !v13LightCss || !v13LightCss[1].includes("--sc-h") || !v13LightCss[1].includes("oklch(") || !v13DarkCss || !v13DarkCss[1].includes("--sc-h") || !v13DarkCss[1].includes("oklch(") || !v13WheelCss || !v13WheelCss[1].includes("conic-gradient(") || !v13DimCss || !v13DimCss[1].includes("pointer-events: none")) {
  errors.push("v13 guard failed: css/app.css missing dual-theme custom hue, conic-gradient wheel, or filter-dim rule");
}

// v14 guard: color filter 1-hop context focus, same-color edge highlight & specificity-safe dim
const v14Eng = read("js/engine.js");
const v14GfSig = "getColorFilterFocus() {";
const v14GfIdx = v14Eng.indexOf(v14GfSig);
const v14GfEnd = v14GfIdx >= 0 ? v10FindBlockEnd(v14Eng, v14GfIdx + v14GfSig.length - 1) : -1;
const v14GfBody = v14GfEnd > v14GfIdx ? v14Eng.slice(v14GfIdx, v14GfEnd + 1) : "";
if (!v14GfBody.includes("matchNodeIds.has(e.from) || matchNodeIds.has(e.to) || matchesColorFilter(ep.color, cf)")) {
  errors.push("v14 guard failed: js/engine.js getColorFilterFocus missing independent edge match rule");
}
const v14ViewHits = (viewSrc.match(/this\.engine\.getColorFilterFocus\(\)/g) || []).length;
if (v14ViewHits < 4 || viewSrc.includes("if (colorFilter && !matchesColorFilter(") || viewSrc.includes("if (colorFilter && (!matchesColorFilter(")) {
  errors.push("v14 guard failed: js/view.js must use getColorFilterFocus across 4 renderers with zero hard-hide color continue");
}
if (!viewSrc.includes("const isRelated = !dimmed && (") || !viewSrc.includes("filter-neighbor")) {
  errors.push("v14 guard failed: js/view.js missing dimmed-gated isRelated or filter-neighbor class");
}
const v14NbrCss = cssClean.match(/(?:^|\n)\.node-card\.filter-neighbor\s*\{([^}]*)\}/);
if (!read("css/app.css").includes("/* v14-color-filter-focus */") || !v14NbrCss || !/opacity\s*:\s*0\.85\b/.test(v14NbrCss[1])) {
  errors.push("v14 guard failed: css/app.css missing /* v14-color-filter-focus */ or .node-card.filter-neighbor opacity: 0.85");
}

if (errors.length) {
  console.error("VALIDATE FAILED (" + errors.length + "):");
  for (const err of errors) console.error("  [FAIL] " + err);
  process.exit(1);
}
console.log("VALIDATE PASS: APP_VER=" + APP_VER + " | 5-channel parity, 0 emoji, 0 innerHTML, all " + jsFiles.length + " JS modules clean.");
