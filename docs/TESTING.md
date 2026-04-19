# 測試指南（TESTING.md）

## 1. 測試工具與原則
- 測試框架：Vitest
- HTTP 測試：Supertest
- 測試層級：以 API 整合測試為主（透過 `app` 直接打路由）
- 目前無 mock DB；直接使用專案 SQLite（啟動時會 seed）

## 2. 測試檔案表
| 檔案 | 重點覆蓋 |
| --- | --- |
| `tests/setup.js` | 測試共用 helper：取得 admin token、註冊隨機用戶 |
| `tests/auth.test.js` | register/login/profile 成功與失敗 |
| `tests/products.test.js` | 商品列表、分頁、詳情、不存在商品 |
| `tests/cart.test.js` | 訪客購物車流程、會員購物車流程、無效商品 |
| `tests/orders.test.js` | 從購物車建單、ECPay checkout/verify、導回轉址、舊付款 API 停用 |
| `tests/adminProducts.test.js` | admin 商品 CRUD、一般用戶與未登入拒絕 |
| `tests/adminOrders.test.js` | admin 訂單列表/篩選/詳情、一般用戶拒絕 |

## 3. 執行方式
```bash
npm test
```

執行結果：請以最新 `npm test` 輸出為準。

## 4. 執行順序與依賴關係
`vitest.config.js` 設定：
- `fileParallelism: false`：檔案不平行，避免共享狀態互相污染
- `sequence.files` 固定順序：
  1. `tests/auth.test.js`
  2. `tests/products.test.js`
  3. `tests/cart.test.js`
  4. `tests/orders.test.js`
  5. `tests/adminProducts.test.js`
  6. `tests/adminOrders.test.js`

### 為何要固定順序
- 多數測試需要已有商品 seed。
- `orders` 測試依賴 `cart` 行為正確。
- admin 訂單測試會先建立實際訂單再驗證後台查詢。

## 5. 測試輔助函式說明（`tests/setup.js`）
### `getAdminToken()`
- 行為：以 seed 帳號 `admin@hexschool.com / 12345678` 呼叫 `/api/auth/login`
- 回傳：admin JWT token
- 主要用於：admin API 測試前置

### `registerUser(overrides)`
- 行為：
  - 預設建立隨機 email 使用者
  - 可透過 `overrides` 覆寫 `email/password/name`
- 回傳：`{ token, user }`
- 主要用於：需要一般使用者身份的測試

## 6. 新增測試的步驟
1. 確認要驗證的是哪個 API 功能與哪種失敗情境。
2. 在 `tests/` 建立或擴充對應 `*.test.js`。
3. 盡量重用 `setup.js` helper，避免重複建立登入流程。
4. 每個 endpoint 至少包含：
   - 成功路徑（200/201）
   - 驗證失敗（400）
   - 權限失敗（401/403，若適用）
   - 資源不存在（404，若適用）
5. 若新測試檔有跨檔依賴，更新 `vitest.config.js` 的 `sequence.files`。
6. 執行 `npm test`，確認既有測試不回歸。

## 7. 測試範例模板
```js
const { app, request, registerUser } = require('./setup');

describe('Example API', () => {
  it('should succeed', async () => {
    const { token } = await registerUser();
    const res = await request(app)
      .get('/api/example')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
  });

  it('should fail validation', async () => {
    const res = await request(app)
      .post('/api/example')
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.error).not.toBeNull();
  });
});
```

## 8. 常見陷阱
1. **忘記設定 `JWT_SECRET`**
   - `server.js` 會拒絕啟動。
2. **測試資料共享造成誤判**
   - 本專案 DB 為持久化檔案，測試會改動資料（例如扣庫存、新增商品）。
   - 建議固定測試順序並避免寫互斥假設。
3. **購物車雙模式誤用**
   - 若同時送 Bearer 與 Session，但 Bearer 無效，後端會直接 401。
4. **前端欄位命名與 DB 欄位命名不同**
   - 測試 payload 請用 API 規格中的 camelCase 欄位。
5. **admin 測試依賴 seed 帳號**
   - 若調整 `ADMIN_EMAIL/ADMIN_PASSWORD`，需同步更新測試或測試環境。

## 9. 建議擴充測試清單（目前未覆蓋）
- ECPay `checkout` 請求參數邊界（`ItemName` 長度、特殊字元）
- ECPay `verify` 在上游回傳無效資料時的 fallback 行為
- `/payments/ecpay/order-result` 的異常輸入（缺少可辨識訂單資訊）
- `DELETE /api/admin/products/:id` 的 409（pending 訂單保護）
- `cartRoutes` 在「Bearer 無效 + 有 Session」時應回 401 的非標準分支
- 全域 `errorHandler` 的 500 fallback 行為
