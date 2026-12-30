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
