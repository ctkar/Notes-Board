# Notes-Board 工程教訓紀錄 (LESSONS.md)

## 1. ESM 模組必須配 `package.json` `"type": "module"`
- **現象**：Node v20 執行 `tools/test.mjs` 匯入 `../js/engine.js` 時報 `Named export not found (CommonJS)`。
- **根因**：新建空倉缺少 `package.json` 宣告 `"type": "module"`。
- **防範**：任何 ES Module 靜態網頁倉，Wave 1 必須內建 `"type": "module"` 嘅 `package.json`。

## 2. 補丁腳本不可盲目重跑，先查 `SW_APP_VER` 與實碟錨點
- **現象**：Mission 1 重跑時報 `Anchor mismatch (0 hits)`。
- **根因**：首輪已成功升至 `v2` 並替換錨點，重跑時仍匹配舊 `v1` 錨點。
- **防範**：重跑前先唯讀確認 `sw.js` `APP_VER`，並確保安全鎖與版號由 `tools/validate.mjs` 自動驗證。

## 3. 單元測試斷言 undo 次數前必核對 pushHistory() 邊界
- **現象**：v3 Part 1 `test.mjs` Test 10 報 `TypeError: Cannot read properties of undefined (reading frameId)`。
- **根因**：`moveFrameWithNodes()` 本身唔呼叫 `pushHistory()`（由畫布拖拉層負責），但測試誤 call 兩次 `eng.undo()`，第 2 次 undo 刪走咗 `n2`。
- **防範**：撰寫 Undo/Redo 測試前必記錄 `undoStack.length` 並核對目標方法有冇呼叫 `pushHistory()`。

## 3. 中文 IME 與抽屜 blur 吞點擊 / theme-color 同步
- **現象**：`Enter` 未攔 `isComposing`/`keyCode===229` 會誤關彈窗；抽屜標題 `change` 發 `"node"` 重建 DOM 會吞掉鄰掣首擊；`index.html` 殘留 `paper` 引致首幀閃白。
- **根因**：`renderAll()` 同步 `replaceChildren()` 毀掉點擊目標；`applyTheme()` 未更新 `meta[name="theme-color"]`；`pointercancel` 共用 `endPointer` 提交半途框架變更。
- **防範**：所有 `Enter` 快捷鍵強制攔 `isComposing || keyCode===229`；抽屜輸入框改 `input` 發 `"item"` 走 240ms 防抖；由 `tools/validate.mjs` 鎖死防回歸。

## 4. 放大起糊（永久 GPU 貼圖鎖）、小地圖僅綁 click 與 Gemini Adapter 消毒
- **現象**：`400%` 放大時疊檔卡起糊；小地圖拖拉唔跟手、鬆掣先跳；左欄無更多選項刪科目掣。
- **根因**：`.world-layer` 寫死 `will-change: transform` 加疊層 `translate3d` 鎖死 `1x` 點陣圖再硬拉；`minimapBox` 僅監聽 `click`。
- **防範**：改為拖拉先掛 `.in-motion` 停手 `120ms` 還原 2D 整數 `translate`；`getMaxScale()` 隨螢幕鎖定一屏 1 卡；`parseImportPayload()` 強制白名單與純文字消毒。

## 5. mustRep1 單行錨點碰撞（Anchor mismatch 4 hits）
- **現象**：`v5` 初版補丁報 `Anchor mismatch (4 hits): canvas.js motion/anim state`（寫碟前已截停）。
- **根因**：單行 `this.frameDrag = null;` 重複出現於 constructor、`cleanDrag()`、`endPointer()` 及 `pointercancel()`，5 行連寫亦與 `cleanDrag()` 重疊。
- **防範**：`mustRep1` 嚴禁傳單行賦值或共用清理區；必附唯一鄰行（如 `this.pointers = new Map();`），並在寫碟前斷言零殘留舊常數（如 `MAX_SCALE`）。

## 6. 對稱交叉邊膠囊避讓禁止整欄同移（X-Crossing Symmetry）
- **現象**：v6 首輪 `tools/test.mjs` Test 14 報 `autoLayout edge labels collide: 1 vs 2` 並觸發全數回滾。
- **根因**：`a1->b2` 與 `a2->b1` 對稱 X 交叉邊中點相同，對較上嘅 `b1` 整欄下推會同時移動 `b1` 同 `b2`，令兩邊中點同步下移 `32px` 永遠唔會拉開。
- **防範**：`separateEdgeLabels()` 共用於 `resolveImportClearance` 同 `autoLayoutEdgesOnly`：碰撞時比較 `R1.id !== R2.id`（同右端則比 `L`）並嚴格只下推較大 `y` 嘅獨立端點及其下方節點，再最多重算 8 輪。

## 7. v7 語義縮放、pointercancel 漏回滾節點拖拉與疊檔外廓避讓
- **現象**：`68%` 縮放下 18/18 張卡標題出現 `…` 截斷、13 條框內膠囊壓卡及重複 `STACK / N` 雜訊；`canvas.js` `pointercancel` 只回滾分區框，中斷節點拖拉或 marquee 會誤提交半途狀態。
- **根因**：4 個檔案殘留 `w: 220`／`h: 112`（與 CSS `224px` 脫節）、匯入器預設欄距 `290px`、垂直邊淨空僅 `56px` 且未計入疊檔 `translate(10px,-10px)` 外廓；`pointercancel` 缺 `this.drag` 與 `this.marquee` 分支。
- **防範**：統一 `NODE_LAYOUT_W=224`／`NODE_LAYOUT_H=148`、補齊 `auditBoardClearance`＋Test 15 零重疊斷言、純 CSS 3 級語義縮放、場景工具列收斂及 `validate.mjs` v7 全鏈回歸鎖。

## 8. Markdown 匯出頁尾字面 `{{` 觸發 Test 18 斷言失敗
- **現象**：`v8` Part 1 首輪 `tools/test.mjs` Test 18 報 `assert.ok(!wmd.includes("{{"))` 失敗並回滾 6 檔。
- **根因**：`compileWeaknessMarkdown()` 內文已過 `stripCloze()`，但頁尾給 AI 嘅提示句字面寫咗 `{{遮罩詞}}`，誤污染輸出。
- **防範**：凡匯出器承諾剝離 Cloze 語法，頁尾提示一律用中文描述「雙大括號」而非字面 `{{`，維持整份輸出零殘留語法標記。

## 9. 補丁前置掃描誤中 `tools/validate.mjs` 自身 XSS 正則
- **現象**：`v8` Part 3B 預檢報 `XSS sink detected in tools/validate.mjs` 並中止（零寫碟）。
- **根因**：記憶體預檢迴圈對 `allTargets`（含 `tools/validate.mjs`）套用 XSS 正則，誤撞門禁腳本自身嘅檢測字面量。
- **防範**：前置 XSS／禁詞掃描排除門禁自身（`rel !== "tools/validate.mjs"`），與 `validate.mjs` 只掃 `js/*.js` 保持一致；門禁腳本繼續過 ESM 語法預檢。

## 10. `git status --porcelain` 呼叫 `.trim()` 削走首行前導空格導致漏提交
- **現象**：`v8` Part 3B 顯示 `Written (12)` 含 `LESSONS.md`，但 `GIT COMMIT OK (14 files)` 漏咗 `LESSONS.md`。
- **根因**：`runGit()` 對輸出執行 `.trim()`，削走第 1 行 ` M LESSONS.md` 開頭空格，令 `line.slice(3)` 變成 `ESSONS.md` 而無法命中白名單。
- **防範**：解析 `git status --porcelain` 嚴禁先 `.trim()`；僅標準化換行後逐行切片（或用正則剝除狀態欄）。
- **v9 #11（分區框甩灰＋錯塞 AI 掣＋連線穿卡）**：`.group-frame` 與 `[data-color]` 同權重後蓋前洗走語義色 -> 永久規則：凡含 `[data-color]` 嘅元件只用 `:where(...)` 兜底，邊框用 `var(--sc-border)`；非 AI 建圖動作禁塞入 `aiPopover`；連線必做 AABB 避障外繞＋雙向分距＋虛線靜態淡化。
- **v9 #12（Test 19 假全綠＋全檔 CSS 字串誤殺）**：`test()` 屬同步執行函式唔支援 `async`，致 `await import` 失敗遲發拋錯；全檔禁用 `dashed var(--border-strong)` 誤中其他非分區框元件 -> 永久規則：無頭測試必保持同步頂層 import，CSS 斷言必用區塊正則鎖定目標選擇器。

## 13. Google 登入彈窗手勢遺失與靜默 async 失敗（v10）
- **現象**：撳「Google 登入並合併同步」完全無反應，彈窗唔關亦無錯誤提示；「開啟原檔」無原檔時同樣靜默。
- **根因**：首次點擊先順序 `await import()` 3 個 Firebase SDK 再呼 `signInWithPopup`（消耗瀏覽器手勢授權觸發 `auth/popup-blocked`）；`loginBtn` 與兩處 `openBtn` 缺 `try/catch`、全站零 `unhandledrejection`；舊稽核腳本用固定行數視窗掃 `try` 誤中鄰近按鈕。
- **防範**：`js/net.js` 啟動／開彈窗即並行預載 SDK 令彈窗同步發出，並統一 `formatFirebaseError`；`tools/validate.mjs` 加入大括號作用域 `async` 掃描（忽略正則 `{}`），全倉禁任何未保護 `async` 事件監聽。

## 14. sanitizeColor 誤收無 # 前綴英文字串（bad 被轉成 h:300）
- 症狀：v13 Part 1 跑 tools/test.mjs Test 11 失敗（實際 h:300，預期 slate）。
- 根因：hexToHueToken 用 ^#? 令 3/6 字母 [a-f] 無效字串（如 bad -> #bbaadd）被誤當 Hex 色。
- 永久防線：enum/JSON/備份消毒必呼叫 hexToHueToken(s, true) 強制 # 前綴；UI Hex 框才開 requireHash=false，並必測 bad/ace/add/facade/ddeeff 反例。

## 15. 篩色專注誤亮鄰居邊與箭頭特異性覆蓋（v14）
- **現象**：舊版篩色以 `continue` 硬隱藏非該色方塊與連線，睇唔到邊條線連去邊；若直接將鄰居塞入 `focusSet` 再做 `&&`，兩張無關鄰居卡之間嘅線會誤亮。
- **根因**：`css/app.css` 入面 `.edge-group.is-related .edge-arrow-end` `(0,3,0)` 特異性高過 `.edge-line.dimmed` `(0,2,0)`，若 `isRelated` 無閘住 `!dimmed`，無關箭頭唔會變淡。
- **防範**：`js/engine.js` 新增 `getColorFilterFocus()` 以 `matchNodeIds.has(e.from) || matchNodeIds.has(e.to) || matchesColorFilter(ep.color, cf)` 獨立計邊；`js/view.js` 改用 `const isRelated = !dimmed && (`，並以 `.node-card.filter-neighbor`（`opacity: 0.85`）區分主次。
