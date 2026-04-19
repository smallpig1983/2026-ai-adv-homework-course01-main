# 功能清單與狀態（FEATURES.md）

> 狀態定義：
- ✅ 已完成：程式碼與測試已覆蓋
- 🚧 進行中：功能已開發部分流程，但尚未達到可上線驗收標準

## 1. 身分驗證（Auth） ✅
### 1.1 註冊 `POST /api/auth/register`
- 必填欄位：`email`, `password`, `name`
- 驗證規則：
  - `email` 必須符合基本 email regex
  - `password.length >= 6`
  - `email` 不可重複
- 成功行為：
  - 建立 `users` 資料（role 固定 `user`）
  - 立即簽發 JWT（7 天）
  - 回傳 `user` + `token`
- 錯誤情境：
  - 400 `VALIDATION_ERROR`：缺欄位、email 格式錯、密碼太短
  - 409 `CONFLICT`：Email 已註冊

### 1.2 登入 `POST /api/auth/login`
- 必填欄位：`email`, `password`
- 業務邏輯：
  - 先查使用者（by email）
  - 用 bcrypt 比對密碼
  - 成功後回 JWT + user
- 錯誤情境：
  - 400 `VALIDATION_ERROR`：缺欄位
  - 401 `UNAUTHORIZED`：帳號不存在或密碼錯誤

### 1.3 取得個資 `GET /api/auth/profile`
- 認證：Bearer JWT
- 行為：以 `req.user.userId` 查 user，回傳 `id/email/name/role/created_at`
- 錯誤情境：
  - 401 `UNAUTHORIZED`：未登入、token 無效/過期
  - 404 `NOT_FOUND`：token 使用者不存在

## 2. 商品瀏覽（前台） ✅
### 2.1 商品列表 `GET /api/products`
- Query 參數：
  - `page`（預設 1，最低 1）
  - `limit`（預設 10，範圍 1~100）
- 行為：`ORDER BY created_at DESC` 分頁查詢
- 回傳：`products[]` + `pagination`

### 2.2 商品詳情 `GET /api/products/:id`
- 行為：單筆查詢商品
- 錯誤情境：
  - 404 `NOT_FOUND`：商品不存在

## 3. 購物車（雙模式認證） ✅

### 3.1 非標準機制：Dual Auth
- 路由：`/api/cart*`
- 認證策略：
  1. 若有 Bearer，必須先驗證 Bearer
  2. Bearer 若無效，直接 401，不改用 Session
  3. 沒有 Bearer 才看 `X-Session-Id`
- owner 鍵：
  - 登入：`cart_items.user_id`
  - 訪客：`cart_items.session_id`

### 3.2 查看購物車 `GET /api/cart`
- 行為：join `products` 取得商品名稱/價格/庫存/圖
- 計算：`total = Σ(price * quantity)`

### 3.3 加入購物車 `POST /api/cart`
- Body：
  - 必填：`productId`
  - 選填：`quantity`（預設 1）
- 驗證：`quantity` 必須正整數
- 業務邏輯：
  - 若該 owner 已有同商品，數量採「累加」
  - 累加後或首次新增都不可超過 `products.stock`
- 錯誤情境：
  - 400 `VALIDATION_ERROR`：缺 productId 或 quantity 非正整數
  - 400 `STOCK_INSUFFICIENT`：超出庫存
  - 404 `NOT_FOUND`：商品不存在

### 3.4 修改數量 `PATCH /api/cart/:itemId`
- Body 必填：`quantity`（正整數）
- 業務邏輯：
  - 只能改屬於該 owner 的 cart item
  - 新數量不能超過庫存
- 錯誤情境：
  - 400 `VALIDATION_ERROR`
  - 400 `STOCK_INSUFFICIENT`
  - 404 `NOT_FOUND`（item 不存在或不屬於該 owner）

### 3.5 移除項目 `DELETE /api/cart/:itemId`
- 行為：只刪屬於該 owner 的項目
- 錯誤情境：
  - 404 `NOT_FOUND`

## 4. 訂單與付款（會員） ✅

### 4.1 建立訂單 `POST /api/orders` ✅
- 認證：Bearer JWT 必須
- Body 必填：`recipientName`, `recipientEmail`, `recipientAddress`
- 驗證：
  - 收件欄位不可空
  - `recipientEmail` 需符合 email regex
- 業務邏輯：
  1. 讀取該使用者購物車（join 產品資訊）
  2. 檢查空車
  3. 檢查每項庫存是否足夠
  4. 計算 total amount
  5. transaction（同交易）
     - 建立 `orders`
     - 建立 `order_items`（下單快照）
     - 扣 `products.stock`
     - 清空該使用者購物車
- 錯誤情境：
  - 400 `VALIDATION_ERROR`（收件資訊錯誤）
  - 400 `CART_EMPTY`
  - 400 `STOCK_INSUFFICIENT`（回覆缺貨商品名稱）

### 4.2 我的訂單列表 `GET /api/orders` ✅
- 認證：Bearer
- 行為：按 `created_at DESC` 回傳目前 user 的訂單摘要

### 4.3 我的訂單詳情 `GET /api/orders/:id` ✅
- 認證：Bearer
- 行為：必須同時符合 `id` 與 `user_id`
- 錯誤情境：
  - 404 `NOT_FOUND`（不存在或非本人訂單）

### 4.4 建立綠界付款導轉資料 `POST /api/orders/:id/payments/ecpay/checkout` ✅
- 認證：Bearer
- Body：無（可送空物件 `{}`）
- 業務邏輯：
  - 僅能操作本人訂單
  - 僅 `pending` 訂單可建立付款
  - 建立/重用 `merchant_trade_no`（寫入 `orders.payment_provider='ecpay'`）
  - 回傳 ECPay `AioCheckOut` 表單資料（`action/method/fields`）
- 錯誤情境：
  - 400 `INVALID_STATUS`（訂單非 pending）
  - 500 `ECPAY_CONFIG_ERROR`（缺少 `BASE_URL` 或 ECPay 金流參數）
  - 500 `ECPAY_TRADE_NO_GENERATE_FAILED`（無法產生唯一 `merchant_trade_no`）
  - 404 `NOT_FOUND`

### 4.5 主動查詢付款狀態 `POST /api/orders/:id/payments/ecpay/verify` ✅
- 認證：Bearer
- Body 選填：`finalCheck`（boolean）
- 業務邏輯：
  - 呼叫 ECPay `QueryTradeInfo/V5`
  - 驗證回傳 `CheckMacValue`
  - 狀態映射：`TradeStatus=1 -> paid`、`TradeStatus=0 -> pending`、其餘 -> `failed`
  - 當 `finalCheck=true` 且仍 `pending`，直接轉 `failed`
  - 紀錄查詢次數、最後查詢時間、交易編號、付款方式與訊息，並在首次成功/失敗時寫入 `paid_at` 或 `failed_at`
- 錯誤情境：
  - 400 `ECPAY_PAYMENT_NOT_STARTED`
  - 404 `NOT_FOUND`
  - 502 `ECPAY_QUERY_FAILED` / `ECPAY_INVALID_RESPONSE` / `ECPAY_CHECKMAC_INVALID`（上游查詢或驗章失敗）

### 4.6 綠界前景導回 `POST /payments/ecpay/order-result` ✅
- 認證：無
- Query 參數：`orderId`（選填）
- 行為：
  - 依序用 `orderId`、`MerchantTradeNo`、`ResultData.MerchantTradeNo` 對應訂單
  - 找到訂單：303 導回 `/orders/:id?payment=processing`
  - 找不到訂單：303 導回 `/orders?payment=failed`
  - 由前端觸發主動查詢輪詢

### 4.7 綠界背景通知入口 `POST /payments/ecpay/server-notify` ✅
- 認證：無
- 行為：固定回傳 `text/plain` 內容 `1|OK`
- 說明：本機開發通常不依賴此路徑更新訂單狀態，保留作為正式環境可擴充入口

### 4.8 舊模擬付款 API `PATCH /api/orders/:id/pay` ✅（測試用途保留）
- `NODE_ENV=test` 才可用（保留測試用途）
- 非測試環境回 410 `LEGACY_PAYMENT_DISABLED`

## 5. 後台商品管理（Admin Products） ✅

### 5.1 權限
- 全路由都套 `authMiddleware + adminMiddleware`

### 5.2 商品列表 `GET /api/admin/products`
- Query：`page` 預設 1、`limit` 預設 10（1~100）

### 5.3 新增商品 `POST /api/admin/products`
- Body 必填：`name`, `price`, `stock`
- Body 選填：`description`, `image_url`
- 驗證：
  - `name` 不可空
  - `price` 正整數
  - `stock` 非負整數

### 5.4 編輯商品 `PUT /api/admin/products/:id`
- 可部分更新（partial update by optional fields）
- 驗證：
  - 若傳 `name`，不可空字串
  - 若傳 `price`，必須正整數
  - 若傳 `stock`，必須非負整數
- 額外行為：更新 `updated_at = datetime('now')`

### 5.5 刪除商品 `DELETE /api/admin/products/:id`
- 刪除前檢查：該商品是否存在於任何 `pending` 訂單
- 若存在 pending 訂單：回 409 `CONFLICT`
- 錯誤情境：
  - 404 `NOT_FOUND`
  - 409 `CONFLICT`（未完成訂單保護）

## 6. 後台訂單管理（Admin Orders） ✅

### 6.1 訂單列表 `GET /api/admin/orders`
- Query：
  - `page`（預設 1）
  - `limit`（預設 10，1~100）
  - `status`（可選：`pending | paid | failed`）
- 行為：
  - 若 `status` 合法才套過濾
  - 依 `created_at DESC` 分頁

### 6.2 訂單詳情 `GET /api/admin/orders/:id`
- 行為：
  - 查 order
  - 查 `order_items`
  - 查該訂單 user 的 `name/email`
- 錯誤情境：
  - 404 `NOT_FOUND`

## 7. 前端頁面與互動 ✅
- Header 會依登入狀態顯示：登入按鈕、會員名稱、後台入口、登出。
- `apiFetch` 對 401 統一行為：清 token/user 並導向 `/login`。
- 加入購物車後會即時更新 badge（前端以 +1 更新視覺，非重新拉取）。
- 結帳頁未登入會導向 `/login?redirect=/checkout`。
- 訂單詳情改為「前往綠界付款 + 自動查詢 + 手動重查」。

## 8. 完成狀態總表
| 功能區塊 | 狀態 | 備註 |
| --- | --- | --- |
| Auth 註冊/登入/個資 | ✅ | JWT 7 天 |
| 商品瀏覽（前台） | ✅ | 支援分頁 |
| 購物車（訪客+會員） | ✅ | Dual Auth 已完成 |
| 訂單建立與查詢 | ✅ | 含 transaction 扣庫存 |
| 付款流程 | ✅ | 已串 ECPay AIO，採前景導回 + 主動查詢驗證 |
| 後台商品管理 | ✅ | 含 pending 訂單刪除保護 |
| 後台訂單管理 | ✅ | 含狀態篩選與詳情 |
| API 測試 | ✅ | 含 ECPay checkout/verify/redirect 與舊 API 停用分支 |
