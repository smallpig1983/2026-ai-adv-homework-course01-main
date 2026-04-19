# 變更日誌（CHANGELOG.md）

本檔案記錄本專案的重要變更。

格式參考 Keep a Changelog，版本遵循語意化版本（SemVer）。

## [Unreleased]

### Added
- ECPay 本地端主動驗證流程補齊文件：
  - `POST /api/orders/:id/payments/ecpay/checkout`
  - `POST /api/orders/:id/payments/ecpay/verify`
  - `POST /payments/ecpay/order-result`
  - `POST /payments/ecpay/server-notify`（保留入口）
- `ARCHITECTURE.md` 補充 `orders` 金流欄位 migration 與唯一索引說明。

### Changed
- `FEATURES.md` 更新付款章節行為描述與錯誤情境（含 `ECPAY_CONFIG_ERROR`、對單失敗轉址）。
- `DEVELOPMENT.md` 修正 ECPay 環境變數預設值說明：改為「無程式預設，`.env.example` 僅示例值」。
- `README.md` 快速開始新增 ECPay 啟用所需環境變數說明。

### Fixed
- 變更紀錄格式補齊 `Unreleased` 區塊，與目前開發流程一致。

### Removed
- 無。

## [1.0.0] - 2026-04-19

### Added
- 建立完整電商示範流程：
  - 使用者註冊/登入/JWT 驗證
  - 商品列表與商品詳情 API
  - 訪客/會員雙模式購物車（Bearer + `X-Session-Id`）
  - 從購物車建立訂單（含交易與扣庫存）
  - 我的訂單列表/詳情
  - 後台商品管理（CRUD）
  - 後台訂單列表/篩選/詳情
- 建立前台與後台 EJS 頁面，搭配 Vue 3 實作互動。
- 建立 SQLite schema 與 seed 機制：
  - 預設管理員帳號
  - 預設花卉商品資料
- 建立 OpenAPI 生成流程（`npm run openapi`）。
- 建立 Vitest + Supertest API 測試套件（目前 37 tests）。
- 串接 ECPay AIO 金流流程：
  - 建立付款導轉 API：`POST /api/orders/:id/payments/ecpay/checkout`
  - 主動查詢驗證 API：`POST /api/orders/:id/payments/ecpay/verify`
  - 前景導回路由：`POST /payments/ecpay/order-result`
- `orders` 新增付款相關欄位（`merchant_trade_no`、`ecpay_trade_no`、`verify_attempts` 等）並於啟動時自動 migration。

### Changed
- 購物車授權策略採「Bearer 優先」：
  - Bearer 無效時不回退 Session，直接 401。
- 商品刪除增加 pending 訂單保護（避免刪除尚未完成交易中的商品）。
- 訂單詳情頁付款互動由「模擬成功/失敗」改為「前往綠界付款 + 自動輪詢查詢 + 手動重查」。
- 舊模擬付款 API `PATCH /api/orders/:id/pay` 僅在 `NODE_ENV=test` 開放，其他環境回 410。

### Security
- 伺服器啟動要求 `JWT_SECRET`，避免使用空金鑰運行。
- `errorHandler` 使用安全訊息映射，避免將內部錯誤細節直接暴露給客戶端。

### Known Limitations
- 本地端通常無法接收 ECPay Server Notify，付款狀態以主動查詢為主。
- 啟用離線付款方式時（ATM/CVS/BARCODE），若短輪詢未成功會依目前策略標記為 `failed`。
- 測試使用實體 SQLite 檔案，未隔離獨立測試 DB。

[1.0.0]: https://example.invalid/releases/1.0.0
[Unreleased]: https://example.invalid/releases/unreleased
