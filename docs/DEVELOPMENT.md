# 開發規範（DEVELOPMENT.md）

## 1. 模組系統與程式風格
- 伺服器端程式（`app.js`、`server.js`、`src/**/*.js`、`tests/**/*.js`）採 **CommonJS**：`require` / `module.exports`。
- `vitest.config.js` 採 ESM（`import { defineConfig } from 'vitest/config'`）。
- API 寫法以同步 DB 呼叫（better-sqlite3）為主，透過 route handler 直接回傳 JSON。
- API 訊息語系為繁中；錯誤代碼使用英數常數（如 `VALIDATION_ERROR`、`NOT_FOUND`）。

## 2. 命名規則對照表
| 範疇 | 規則 | 專案實例 |
| --- | --- | --- |
| 路由檔名 | `*Routes.js` | `authRoutes.js`、`adminProductRoutes.js` |
| 中介層檔名 | `*Middleware.js` | `authMiddleware.js`、`sessionMiddleware.js` |
| DB 欄位命名 | `snake_case` | `password_hash`、`created_at` |
| API Request Body（前端送） | `camelCase` | `recipientName`、`productId` |
| API Response 欄位（多數） | 以 DB 原生欄位為主（多為 `snake_case`） | `order_no`、`total_amount` |
| 錯誤代碼 | 全大寫底線 | `UNAUTHORIZED`、`STOCK_INSUFFICIENT` |
| 常數 key（前端 localStorage） | 全大寫底線 | `TOKEN_KEY`、`SESSION_KEY` |
| CSS 自訂色票 | `--color-*` | `--color-rose-primary` |

### 2.1 Body 與 DB 命名轉換原則
- 前端提交結帳資訊使用 `recipientName/recipientEmail/recipientAddress`。
- 後端寫入 `orders` 時轉換為 `recipient_name/recipient_email/recipient_address`。
- 新增 API 時需明確記錄此映射，避免前後端欄位對不上。

## 3. 新增 API 的標準步驟
1. 在 `src/routes/` 新增或擴充對應 route file。
2. 在 `app.js` 掛載 API prefix。
3. 實作輸入驗證（必要欄位、格式、整數/範圍）。
4. 實作授權：
   - 需要登入則掛 `authMiddleware`
   - 需要管理員則再掛 `adminMiddleware`
   - 若要支援訪客/登入雙模式，參考 `cartRoutes.js` 的 `dualAuth` 模式
5. 回應格式統一為 `{ data, error, message }`。
6. 在 route 上方補 `@openapi` 註解，讓 `npm run openapi` 可生成文件。
7. 新增對應測試（成功 + 失敗 + 權限）。
8. 同步更新：
   - `docs/FEATURES.md`
   - `docs/ARCHITECTURE.md`（若影響路由/資料流）
   - `docs/CHANGELOG.md`

## 4. 新增 Middleware 的步驟
1. 在 `src/middleware/` 新增檔案，單一責任（auth、role、request parsing、error transform）。
2. 先定義失敗時回應格式與 status code。
3. 明確決定掛載層級：
   - 全域（`app.use`）
   - 路由群組（`router.use`）
   - 單一路由（`router.get(..., middleware, handler)`）
4. 若 middleware 會寫入 `req.*`，需在文件註明輸出欄位（如 `req.user`, `req.sessionId`）。
5. 新增測試覆蓋成功與失敗分支。

## 5. 新增/修改 DB 的步驟
1. 於 `src/database.js` 的 `initializeDatabase()` 調整 schema（`CREATE TABLE IF NOT EXISTS ...`）。
2. 若有欄位變更，需設計 migration 策略（目前專案為 demo，未獨立 migration system）。
3. 檢查所有 SQL query 是否需要同步更新。
4. 補測試（至少驗證 CRUD 與關聯資料行為）。
5. 更新 `docs/ARCHITECTURE.md` schema 區塊與 `docs/CHANGELOG.md`。

## 6. 環境變數表
| 變數 | 用途 | 必要性 | 預設值 | 程式碼使用位置 |
| --- | --- | --- | --- | --- |
| `JWT_SECRET` | JWT 簽章驗證金鑰 | **必填** | 無 | `server.js` 啟動檢查、`authRoutes.js`、`authMiddleware.js`、`cartRoutes.js` |
| `PORT` | HTTP 監聽埠 | 選填 | `3001` | `server.js` |
| `FRONTEND_URL` | CORS `origin` | 選填 | `http://localhost:3001` | `app.js` |
| `ADMIN_EMAIL` | 種子管理員帳號 | 選填 | `admin@hexschool.com` | `src/database.js` |
| `ADMIN_PASSWORD` | 種子管理員密碼 | 選填 | `12345678` | `src/database.js` |
| `NODE_ENV` | 測試/環境分支控制 | 選填 | Node 預設 | `src/database.js`（`test` 時 saltRounds=1）、`src/routes/orderRoutes.js`（舊付款 API 僅 `test` 可用） |
| `BASE_URL` | 組合 ECPay 導回與通知 URL 的站台根網址 | 啟用 ECPay 時必填 | 無（需自行設定） | `src/services/ecpayService.js`、`src/routes/orderRoutes.js` |
| `ECPAY_MERCHANT_ID` | 綠界商店代號 | 啟用 ECPay 時必填 | 無（`.env.example` 提供測試示例值） | `src/services/ecpayService.js` |
| `ECPAY_HASH_KEY` | 綠界 HashKey（CheckMacValue） | 啟用 ECPay 時必填 | 無（`.env.example` 提供測試示例值） | `src/services/ecpayService.js` |
| `ECPAY_HASH_IV` | 綠界 HashIV（CheckMacValue） | 啟用 ECPay 時必填 | 無（`.env.example` 提供測試示例值） | `src/services/ecpayService.js` |
| `ECPAY_ENV` | 綠界環境切換（staging/production） | 選填 | `staging` | `src/services/ecpayService.js` |

## 7. JSDoc / OpenAPI 註解格式
目前採 `@openapi` 內嵌在 routes 檔案，作為 API 文件來源。

### 7.1 格式要點
- 每個 endpoint 都要有 `summary`、`tags`、`responses`。
- 需要授權時補 `security`。
- 有 query/path/body 時需明確列出 schema 與必填欄位。
- 錯誤回應至少列主要 status code。

### 7.2 範例
```js
/**
 * @openapi
 * /api/products:
 *   get:
 *     summary: 取得商品列表
 *     tags: [Products]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *     responses:
 *       200:
 *         description: 成功
 */
router.get('/', handler);
```

## 8. 開發檢查清單
提交前至少確認：
1. `npm test` 全綠
2. 無破壞統一回應格式
3. 權限路由有掛正確 middleware
4. 新功能已更新 `docs/FEATURES.md`
5. 有變更行為已更新 `docs/CHANGELOG.md`
6. 若改動 API 註解，執行 `npm run openapi`

## 9. 計畫歸檔流程
1. 計畫檔案命名格式：`YYYY-MM-DD-<feature-name>.md`
2. 計畫文件結構：`User Story → Spec → Tasks`
3. 功能完成後：移至 `docs/plans/archive/`
4. 更新 `docs/FEATURES.md` 和 `docs/CHANGELOG.md`

### 9.1 實務執行建議
- 開發前：先在 `docs/plans/` 建立計畫，明確定義 API、資料庫、測試變更點。
- 開發中：任務完成即回填 Tasks 勾選與實際差異說明。
- 開發後：搬移到 `docs/plans/archive/`，並在 changelog 留下對應版本/日期。
