# 系統架構（ARCHITECTURE.md）

## 1. 架構總覽
本專案是單體應用（Monolith），以 Express 同時提供：
- REST API（`/api/*`）
- SSR 頁面（EJS templates）
- 靜態檔（`public/`）

核心流：
1. `server.js` 檢查必要環境變數並啟動 `app`
2. `app.js` 載入中介層、初始化資料庫、掛載 API 與頁面路由
3. API 經中介層進入 route handlers，讀寫 SQLite
4. 頁面透過 Vue + `apiFetch` 呼叫後端 API

## 2. 目錄與檔案結構（專案內實際檔案）
> 以下只列專案核心碼與測試碼；`node_modules/` 省略。

### 根目錄
| 路徑 | 用途 |
| --- | --- |
| `server.js` | 啟動入口；檢查 `JWT_SECRET`、設定 `PORT`、啟動 HTTP server |
| `app.js` | Express app 建立、middleware 掛載、API/Page routes、404 與 error handler |
| `src/database.js` | SQLite 連線、schema 建立、seed admin 與 seed products |
| `generate-openapi.js` | 讀取 `swagger-config.js` 生成 `openapi.json` |
| `swagger-config.js` | OpenAPI 全域設定（securitySchemes、servers、掃描路徑） |
| `vitest.config.js` | 測試執行設定（順序、序列化執行、timeout） |
| `.env.example` | 環境變數範例 |
| `database.sqlite` | SQLite 資料庫檔（runtime） |

### `src/middleware/`
| 檔案 | 用途 |
| --- | --- |
| `authMiddleware.js` | Bearer JWT 驗證、載入 `req.user` |
| `adminMiddleware.js` | 驗證 `req.user.role === 'admin'` |
| `sessionMiddleware.js` | 從 `x-session-id` header 讀取並掛到 `req.sessionId` |
| `errorHandler.js` | 全域錯誤處理，輸出安全訊息避免洩漏內部錯誤 |

### `src/routes/`
| 檔案 | 主要職責 |
| --- | --- |
| `authRoutes.js` | 註冊、登入、個人資料 |
| `productRoutes.js` | 前台商品列表、商品詳情 |
| `cartRoutes.js` | 購物車（雙模式認證） |
| `orderRoutes.js` | 建立訂單、我的訂單、ECPay checkout/verify |
| `paymentRoutes.js` | ECPay 導回頁與 server-notify 入口 |
| `adminProductRoutes.js` | 後台商品 CRUD |
| `adminOrderRoutes.js` | 後台訂單列表/篩選/詳情 |
| `pageRoutes.js` | EJS 前後台頁面路由 |

### `public/js/`
| 檔案 | 用途 |
| --- | --- |
| `auth.js` | 前端 token/user/session 儲存與權限判斷 |
| `api.js` | fetch wrapper，統一帶入 auth headers、401 自動導向登入 |
| `header-init.js` | 初始化 header 狀態（登入、購物車 badge、後台入口） |
| `notification.js` | 全站 toast 提示 |

### `public/js/pages/`
| 檔案 | 用途 |
| --- | --- |
| `index.js` | 首頁商品載入、分頁、加入購物車 |
| `product-detail.js` | 商品詳情載入、數量控制、加入購物車 |
| `cart.js` | 購物車載入、改量、刪除、前往結帳 |
| `checkout.js` | 結帳表單驗證與建立訂單 |
| `login.js` | 登入/註冊 tab 與提交 |
| `orders.js` | 我的訂單列表 |
| `order-detail.js` | 訂單詳情與 ECPay 付款/查詢 |
| `admin-products.js` | 後台商品清單、建立、編輯、刪除 |
| `admin-orders.js` | 後台訂單清單、狀態篩選、詳情 modal |

### `views/`
- `layouts/front.ejs`：前台共用骨架
- `layouts/admin.ejs`：後台共用骨架
- `partials/*`：header/footer/head/notification 等共用區塊
- `pages/*`：前台頁面
- `pages/admin/*`：後台頁面

### `tests/`
| 檔案 | 驗證範圍 |
| --- | --- |
| `setup.js` | 測試輔助工具（admin token、註冊測試用戶） |
| `auth.test.js` | 註冊、登入、profile |
| `products.test.js` | 商品列表、分頁、詳情、404 |
| `cart.test.js` | 訪客/登入購物車行為與錯誤情境 |
| `orders.test.js` | 建單、ECPay checkout/verify/導回、舊付款 API 停用 |
| `adminProducts.test.js` | 後台商品 CRUD 與權限 |
| `adminOrders.test.js` | 後台訂單列表/篩選/詳情與權限 |

## 3. 啟動流程
1. `server.js` 載入 `app`，判斷是否主程式執行。
2. 主程式模式下，若 `JWT_SECRET` 未設定：
   - 印出 `Fatal: JWT_SECRET is not set`
   - 直接退出（避免在無簽章金鑰下啟動）
3. `app.js` 先 `dotenv.config()`，再 `require('./src/database')`：
   - 建立資料表
   - seed 管理員與商品
4. Express 中介層順序：
   - `cors`（origin 來自 `FRONTEND_URL`，預設 `http://localhost:3001`）
   - `express.json()`
   - `express.urlencoded({ extended: false })`
   - `sessionMiddleware`
5. 掛載 API routes。
6. 掛載頁面 routes。
7. 404：`/api/*` 回 JSON；其他路徑渲染前台 404 頁。
8. `errorHandler` 處理未捕獲錯誤。

## 4. API 路由總覽
### 4.1 API 前綴與授權
| 前綴 | 檔案 | 認證 | 說明 |
| --- | --- | --- | --- |
| `/api/auth` | `src/routes/authRoutes.js` | `/profile` 需 Bearer；其餘不需 | 帳號註冊/登入/取個資 |
| `/api/products` | `src/routes/productRoutes.js` | 不需 | 前台商品瀏覽 |
| `/api/cart` | `src/routes/cartRoutes.js` | Bearer 或 `X-Session-Id` | 購物車雙模式 |
| `/api/orders` | `src/routes/orderRoutes.js` | Bearer 必須 | 建單、查單、ECPay checkout/verify |
| `/payments` | `src/routes/paymentRoutes.js` | 不需 | ECPay 導回與通知入口（非 API JSON） |
| `/api/admin/products` | `src/routes/adminProductRoutes.js` | Bearer + admin | 後台商品管理 |
| `/api/admin/orders` | `src/routes/adminOrderRoutes.js` | Bearer + admin | 後台訂單管理 |

### 4.2 完整路由清單
| Method | Path | 實作檔案 | 認證 | 說明 |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | `authRoutes.js` | 無 | 註冊並回 token |
| POST | `/api/auth/login` | `authRoutes.js` | 無 | 登入並回 token |
| GET | `/api/auth/profile` | `authRoutes.js` | Bearer | 取得登入者資料 |
| GET | `/api/products` | `productRoutes.js` | 無 | 商品列表（分頁） |
| GET | `/api/products/:id` | `productRoutes.js` | 無 | 商品詳情 |
| GET | `/api/cart` | `cartRoutes.js` | Bearer 或 Session | 查看購物車 |
| POST | `/api/cart` | `cartRoutes.js` | Bearer 或 Session | 加入購物車（同商品累加） |
| PATCH | `/api/cart/:itemId` | `cartRoutes.js` | Bearer 或 Session | 更新購物車數量 |
| DELETE | `/api/cart/:itemId` | `cartRoutes.js` | Bearer 或 Session | 刪除購物車項目 |
| POST | `/api/orders` | `orderRoutes.js` | Bearer | 由購物車建立訂單 |
| GET | `/api/orders` | `orderRoutes.js` | Bearer | 我的訂單列表 |
| POST | `/api/orders/:id/payments/ecpay/checkout` | `orderRoutes.js` | Bearer | 產生 ECPay AIO 導轉資料 |
| POST | `/api/orders/:id/payments/ecpay/verify` | `orderRoutes.js` | Bearer | 主動查詢 ECPay 付款狀態 |
| GET | `/api/orders/:id` | `orderRoutes.js` | Bearer | 我的訂單詳情 |
| PATCH | `/api/orders/:id/pay` | `orderRoutes.js` | Bearer | 模擬付款（僅 test 環境） |
| POST | `/payments/ecpay/order-result` | `paymentRoutes.js` | 無 | 綠界前景導回並轉址至訂單頁 |
| POST | `/payments/ecpay/server-notify` | `paymentRoutes.js` | 無 | 綠界背景通知入口（本地端預設不依賴） |
| GET | `/api/admin/products` | `adminProductRoutes.js` | Bearer + admin | 後台商品列表 |
| POST | `/api/admin/products` | `adminProductRoutes.js` | Bearer + admin | 新增商品 |
| PUT | `/api/admin/products/:id` | `adminProductRoutes.js` | Bearer + admin | 編輯商品 |
| DELETE | `/api/admin/products/:id` | `adminProductRoutes.js` | Bearer + admin | 刪除商品（含 pending 訂單保護） |
| GET | `/api/admin/orders` | `adminOrderRoutes.js` | Bearer + admin | 後台訂單列表/狀態篩選 |
| GET | `/api/admin/orders/:id` | `adminOrderRoutes.js` | Bearer + admin | 後台訂單詳情 |

## 5. Page 路由總覽
| Path | 說明 | Script |
| --- | --- | --- |
| `/` | 首頁 | `index` |
| `/products/:id` | 商品詳情頁 | `product-detail` |
| `/cart` | 購物車頁 | `cart` |
| `/checkout` | 結帳頁 | `checkout` |
| `/login` | 登入/註冊頁 | `login` |
| `/orders` | 我的訂單 | `orders` |
| `/orders/:id` | 訂單詳情 | `order-detail` |
| `/admin/products` | 後台商品管理頁 | `admin-products` |
| `/admin/orders` | 後台訂單管理頁 | `admin-orders` |

> 後台頁面權限檢查主要在前端 `Auth.requireAdmin()`，後端 API 才是最終授權保護。

## 6. 統一回應格式
### 成功範例
```json
{
  "data": {
    "orders": [],
    "pagination": { "total": 0, "page": 1, "limit": 10, "totalPages": 0 }
  },
  "error": null,
  "message": "成功"
}
```

### 驗證錯誤範例
```json
{
  "data": null,
  "error": "VALIDATION_ERROR",
  "message": "quantity 必須為正整數"
}
```

### 未授權範例
```json
{
  "data": null,
  "error": "UNAUTHORIZED",
  "message": "請先登入"
}
```

### 路由不存在（API 404）
```json
{
  "data": null,
  "error": "NOT_FOUND",
  "message": "找不到該路徑"
}
```

## 7. 認證與授權機制
### 7.1 JWT
- 簽章：`HS256`
- payload：`{ userId, email, role }`
- 有效期：`7d`
- header：`Authorization: Bearer <token>`

### 7.2 `authMiddleware` 行為
1. 檢查 Authorization 是否存在且以 `Bearer ` 開頭
2. `jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] })`
3. 以 `decoded.userId` 檢查 `users` 是否仍存在
4. 成功後設定 `req.user = { userId, email, role }`
5. 失敗回 401（訊息包含：未登入、token 無效/過期、使用者不存在）

### 7.3 `adminMiddleware` 行為
- 要求 `req.user.role === 'admin'`
- 否則回 403 `FORBIDDEN`

### 7.4 `sessionMiddleware` 行為
- 讀取 `x-session-id` 到 `req.sessionId`
- 不自行產生 session，不寫 cookie；session 由前端 `Auth.getSessionId()` 存 localStorage

### 7.5 購物車雙模式（`cartRoutes.js`）
- 優先 JWT：
  - 有 Bearer 且驗證通過 -> 使用 `user_id`
  - 有 Bearer 但驗證失敗 -> 直接 401（不回退 session）
- 無 Bearer 時：
  - 若有 `X-Session-Id` -> 使用 `session_id`
  - 否則 401

## 8. 資料庫 Schema（SQLite）
> 所有時間欄位型別為 `TEXT`，預設 `datetime('now')`（UTC 字串）。

### 8.1 `users`
| 欄位 | 型別 | 約束/預設 |
| --- | --- | --- |
| `id` | TEXT | PK |
| `email` | TEXT | UNIQUE, NOT NULL |
| `password_hash` | TEXT | NOT NULL |
| `name` | TEXT | NOT NULL |
| `role` | TEXT | NOT NULL, DEFAULT `'user'`, CHECK in (`user`,`admin`) |
| `created_at` | TEXT | NOT NULL, DEFAULT `datetime('now')` |

### 8.2 `products`
| 欄位 | 型別 | 約束/預設 |
| --- | --- | --- |
| `id` | TEXT | PK |
| `name` | TEXT | NOT NULL |
| `description` | TEXT | 可空 |
| `price` | INTEGER | NOT NULL, CHECK `price > 0` |
| `stock` | INTEGER | NOT NULL, DEFAULT `0`, CHECK `stock >= 0` |
| `image_url` | TEXT | 可空 |
| `created_at` | TEXT | NOT NULL, DEFAULT `datetime('now')` |
| `updated_at` | TEXT | NOT NULL, DEFAULT `datetime('now')` |

### 8.3 `cart_items`
| 欄位 | 型別 | 約束/預設 |
| --- | --- | --- |
| `id` | TEXT | PK |
| `session_id` | TEXT | 可空（訪客模式使用） |
| `user_id` | TEXT | 可空（登入模式使用，FK users.id） |
| `product_id` | TEXT | NOT NULL, FK products.id |
| `quantity` | INTEGER | NOT NULL, DEFAULT `1`, CHECK `quantity > 0` |

### 8.4 `orders`
| 欄位 | 型別 | 約束/預設 |
| --- | --- | --- |
| `id` | TEXT | PK |
| `order_no` | TEXT | UNIQUE, NOT NULL |
| `user_id` | TEXT | NOT NULL, FK users.id |
| `recipient_name` | TEXT | NOT NULL |
| `recipient_email` | TEXT | NOT NULL |
| `recipient_address` | TEXT | NOT NULL |
| `total_amount` | INTEGER | NOT NULL |
| `status` | TEXT | NOT NULL, DEFAULT `'pending'`, CHECK in (`pending`,`paid`,`failed`) |
| `payment_provider` | TEXT | 可空（目前使用 `ecpay`） |
| `merchant_trade_no` | TEXT | UNIQUE，可空 |
| `ecpay_trade_no` | TEXT | 可空 |
| `payment_type` | TEXT | 可空 |
| `payment_message` | TEXT | 可空 |
| `verify_attempts` | INTEGER | NOT NULL, DEFAULT `0` |
| `last_verified_at` | TEXT | 可空 |
| `paid_at` | TEXT | 可空 |
| `failed_at` | TEXT | 可空 |
| `created_at` | TEXT | NOT NULL, DEFAULT `datetime('now')` |

### 8.5 `order_items`
| 欄位 | 型別 | 約束/預設 |
| --- | --- | --- |
| `id` | TEXT | PK |
| `order_id` | TEXT | NOT NULL, FK orders.id |
| `product_id` | TEXT | NOT NULL, FK products.id |
| `product_name` | TEXT | NOT NULL（下單快照） |
| `product_price` | INTEGER | NOT NULL（下單快照） |
| `quantity` | INTEGER | NOT NULL |

### 8.6 索引與 migration 補充
- `orders.merchant_trade_no` 透過 migration 建立唯一索引：`idx_orders_merchant_trade_no`。
- 啟動時會先 `PRAGMA table_info(orders)`，缺欄位才 `ALTER TABLE ADD COLUMN`，避免重複 migration 失敗。

## 9. 資料流
### 9.1 前台加車（訪客）
1. 前端 `Auth.getAuthHeaders()` 永遠帶 `X-Session-Id`
2. `POST /api/cart`
3. 後端以 `session_id` 查/寫 `cart_items`

### 9.2 前台下單（登入）
1. 使用者登入取得 JWT
2. `POST /api/orders`（必填收件資訊）
3. 後端讀取 `user_id` 購物車項目
4. 檢查庫存與空車
5. transaction 完成建單、明細、扣庫存、清車
6. 回傳訂單摘要供前端導向詳情頁

### 9.3 ECPay 付款（本地主動查詢驗證）
1. 前端呼叫 `POST /api/orders/:id/payments/ecpay/checkout` 取得 AIO 表單資料
2. 瀏覽器送出表單至 ECPay 付款頁
3. ECPay 前景導回 `POST /payments/ecpay/order-result`
4. 後端嘗試用 `orderId` / `MerchantTradeNo` / `ResultData.MerchantTradeNo` 對應訂單
5. 找到訂單則 303 轉址至 `/orders/:id?payment=processing`；找不到則 303 到 `/orders?payment=failed`
6. 前端自動輪詢 `POST /api/orders/:id/payments/ecpay/verify`
7. 後端呼叫 `QueryTradeInfo/V5` 驗章後更新 `orders.status`
8. 若最後一次查詢仍未完成且 `finalCheck=true`，訂單轉 `failed`

### 9.4 ECPay 背景通知（保留入口）
1. ECPay 可呼叫 `POST /payments/ecpay/server-notify`
2. 目前路由固定回應 `1|OK`，不直接更新訂單狀態
3. 本專案本地開發預設不依賴此流程

## 10. 金流/第三方整合現況
### 已實作
- 已串接 ECPay AIO 建單與查詢：
  - `POST /api/orders/:id/payments/ecpay/checkout`
  - `POST /api/orders/:id/payments/ecpay/verify`
  - `POST /payments/ecpay/order-result`
  - `POST /payments/ecpay/server-notify`（保留入口）
- `QueryTradeInfo` 回應皆做 `CheckMacValue` 驗章。
- 本地端流程以「前景導回 + 主動查詢」為主，不依賴 server notify。

### 限制與注意
1. 本機環境通常無法接收綠界背景通知，因此僅將 `/payments/ecpay/server-notify` 作為保留入口。
2. 若啟用離線付款方式（ATM/CVS/BARCODE）但短輪詢仍未成功，本專案策略會在 final check 後標記為 `failed`。
3. 舊 `PATCH /api/orders/:id/pay` 僅保留於 `NODE_ENV=test`。
