# AGENTS.md

## 專案概述
Flower Life 花漾生活電商示範專案 — Node.js (Express 4) + EJS + Vue 3 (CDN) + SQLite (better-sqlite3) + JWT + Tailwind CSS v4 + Vitest/Supertest。

## 常用指令
| 指令 | 用途 |
| --- | --- |
| `npm start` | 先編譯 Tailwind (`css:build`)，再啟動伺服器 (`node server.js`) |
| `npm run dev:server` | 只啟動 Node 伺服器 |
| `npm run dev:css` | 監看 `public/css/input.css` 並即時輸出 `public/css/output.css` |
| `npm run css:build` | 一次性建置並壓縮 Tailwind 輸出 |
| `npm run openapi` | 依 `src/routes/*.js` 的 `@openapi` 註解生成 `openapi.json` |
| `npm test` | 執行 Vitest 測試（目前 6 個測試檔、32 個測試） |

## 關鍵規則
- `JWT_SECRET` 為必要環境變數：`server.js` 在主程式啟動時檢查，缺少會直接 `process.exit(1)`。
- API 統一回應格式：成功與失敗皆使用 `{ data, error, message }` 三欄位；各路由與 404/error handler 都遵循此格式。
- 購物車採雙模式認證：優先使用 Bearer JWT，沒有 Bearer 才允許 `X-Session-Id`；若 Bearer 存在但無效，直接 401，不回退 Session。
- 訂單建立採 SQLite transaction：同一交易中建立訂單、寫入明細、扣庫存、清空購物車，避免半套資料。
- 功能開發使用 `docs/plans/` 記錄計畫；完成後移至 `docs/plans/archive/`，並同步更新 `docs/FEATURES.md`、`docs/CHANGELOG.md`。

## @docs 詳細文件
- `./docs/README.md` — 專案介紹、快速開始、技術棧、文件索引
- `./docs/ARCHITECTURE.md` — 架構、目錄結構、資料流、API/DB/認證
- `./docs/DEVELOPMENT.md` — 開發規範、命名規則、JSDoc 與計畫歸檔流程
- `./docs/FEATURES.md` — 功能列表、完成狀態與行為規格
- `./docs/TESTING.md` — 測試規範、順序、依賴與撰寫指南
- `./docs/CHANGELOG.md` — 版本變更記錄
