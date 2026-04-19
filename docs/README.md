# 文件總覽（docs/README.md）

## 專案介紹
本專案是花卉電商示範系統，提供：
- 前台：商品瀏覽、商品詳情、購物車、結帳、會員登入/註冊、訂單查詢、ECPay 付款與狀態查詢
- 後台：商品管理（CRUD）、訂單管理（列表/篩選/詳情）

系統同時支援：
- 前端頁面渲染：EJS + Vue 3 CDN
- 後端 API：Express REST
- 資料儲存：SQLite（better-sqlite3）
- 身分機制：JWT + 訪客 Session Header

## 技術棧
| 層級 | 技術 |
| --- | --- |
| Runtime | Node.js |
| Web Framework | Express 4 |
| Template Engine | EJS |
| Frontend Runtime | Vue 3（`vue.global.prod.js`，CDN） |
| Database | SQLite + `better-sqlite3` |
| Auth | JWT (`jsonwebtoken`) + `Authorization: Bearer` |
| 密碼雜湊 | bcrypt |
| 樣式 | Tailwind CSS v4（`@tailwindcss/cli`） |
| API 文件 | `swagger-jsdoc` + `generate-openapi.js` |
| Test | Vitest + Supertest |

## 快速開始
### 1) 安裝依賴
```bash
npm install
```

### 2) 建立環境變數
```bash
cp .env.example .env
```

最少必填：
- `JWT_SECRET`（必填）

可選（有預設值）：
- `FRONTEND_URL`（CORS origin）
- `ADMIN_EMAIL` / `ADMIN_PASSWORD`（種子管理員）

若要啟用 ECPay 付款流程，另需設定：
- `BASE_URL`
- `ECPAY_MERCHANT_ID`
- `ECPAY_HASH_KEY`
- `ECPAY_HASH_IV`
- `ECPAY_ENV`（預設 `staging`）

### 3) 啟動伺服器
```bash
npm start
```
- 預設 URL：`http://localhost:3001`

### 4) 開發時建議雙終端
終端 A（伺服器）
```bash
npm run dev:server
```

終端 B（Tailwind watch）
```bash
npm run dev:css
```

### 5) 執行測試
```bash
npm test
```

### 6) 產生 OpenAPI
```bash
npm run openapi
```

## 常用指令表
| 指令 | 說明 |
| --- | --- |
| `npm start` | 生產啟動：先建 CSS 再啟動 server |
| `npm run dev:server` | 僅啟動 server |
| `npm run dev:css` | Tailwind 即時編譯 |
| `npm run css:build` | Tailwind 壓縮編譯 |
| `npm run openapi` | 輸出 `openapi.json` |
| `npm test` | 執行 API 測試 |

## 文件索引
| 文件 | 內容 |
| --- | --- |
| `docs/ARCHITECTURE.md` | 系統架構、資料流、路由、認證、DB schema、金流流程 |
| `docs/DEVELOPMENT.md` | 開發規範、命名規則、擴充步驟、環境變數、JSDoc、計畫歸檔 |
| `docs/FEATURES.md` | 功能規格、參數、業務邏輯、錯誤情境、完成狀態 |
| `docs/TESTING.md` | 測試結構、執行順序、依賴、範例與陷阱 |
| `docs/CHANGELOG.md` | 版本更新紀錄 |

## 目錄用途
- `docs/plans/`：開發中的規劃文件
- `docs/plans/archive/`：已完成且歸檔的計畫
