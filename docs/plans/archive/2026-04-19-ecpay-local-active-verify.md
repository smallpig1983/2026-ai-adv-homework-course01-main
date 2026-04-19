# ECPay 串接（本地端主動查詢驗證）

## 目標
- 將原本模擬付款流程改為 ECPay AIO 真實串接。
- 因本地端無法接收 Server Notify，改為前端導回後由後端主動呼叫 QueryTradeInfo 驗證。

## 實作摘要
1. 後端新增付款 API：
   - `POST /api/orders/:id/payments/ecpay/checkout`
   - `POST /api/orders/:id/payments/ecpay/verify`
   - `POST /payments/ecpay/order-result`
2. `orders` 表新增 ECPay 追蹤欄位（trade no、verify 次數、時間戳等），啟動時自動 migration。
3. 前端訂單詳情頁改為：前往綠界付款、自動輪詢查詢、手動重查。
4. 舊模擬付款 API 僅保留 test 環境，非 test 回 410。
5. 測試新增 checkout/verify/redirect/legacy 停用分支。

## 已採用策略
- `ChoosePayment=ALL`（包含離線付款方式）。
- 短輪詢最後一次仍未成功時，`finalCheck=true` 會將訂單狀態標記為 `failed`。

## 完成日期
- 2026-04-19
