const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../database');
const authMiddleware = require('../middleware/authMiddleware');
const {
  buildAioCheckoutPayload,
  generateMerchantTradeNo,
  getEnvConfig,
  mapTradeStatusToOrderStatus,
  normalizeQueryTradeInfoResult,
  queryTradeInfo
} = require('../services/ecpayService');

const router = express.Router();

router.use(authMiddleware);

function generateOrderNo() {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const random = uuidv4().slice(0, 5).toUpperCase();
  return `ORD-${dateStr}-${random}`;
}

function findOrderWithItemsForUser(orderId, userId) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(orderId, userId);
  if (!order) return null;

  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  return { ...order, items };
}

function ensureMerchantTradeNo(orderId) {
  const existing = db.prepare('SELECT merchant_trade_no FROM orders WHERE id = ?').get(orderId);
  if (existing?.merchant_trade_no) return existing.merchant_trade_no;

  for (let i = 0; i < 8; i += 1) {
    const candidate = generateMerchantTradeNo();

    try {
      const result = db.prepare(
        `UPDATE orders
         SET merchant_trade_no = ?, payment_provider = 'ecpay'
         WHERE id = ? AND merchant_trade_no IS NULL`
      ).run(candidate, orderId);

      if (result.changes > 0) return candidate;

      const latest = db.prepare('SELECT merchant_trade_no FROM orders WHERE id = ?').get(orderId);
      if (latest?.merchant_trade_no) return latest.merchant_trade_no;
    } catch (error) {
      if (!String(error.message || '').includes('UNIQUE')) throw error;
    }
  }

  const error = new Error('無法建立唯一的 MerchantTradeNo');
  error.status = 500;
  error.code = 'ECPAY_TRADE_NO_GENERATE_FAILED';
  throw error;
}

function buildItemName(orderItems) {
  const names = orderItems.map((item) => `${item.product_name}x${item.quantity}`).join('#');
  if (!names) return 'FlowerLife Order';
  return names.slice(0, 200);
}

/**
 * @openapi
 * /api/orders:
 *   post:
 *     summary: 從購物車建立訂單
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [recipientName, recipientEmail, recipientAddress]
 *             properties:
 *               recipientName:
 *                 type: string
 *               recipientEmail:
 *                 type: string
 *                 format: email
 *               recipientAddress:
 *                 type: string
 *     responses:
 *       201:
 *         description: 訂單建立成功
 *       400:
 *         description: 購物車為空或庫存不足或收件資訊缺失
 */
router.post('/', (req, res) => {
  const { recipientName, recipientEmail, recipientAddress } = req.body;
  const userId = req.user.userId;

  if (!recipientName || !recipientEmail || !recipientAddress) {
    return res.status(400).json({
      data: null,
      error: 'VALIDATION_ERROR',
      message: '收件人姓名、Email 和地址為必填欄位'
    });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(recipientEmail)) {
    return res.status(400).json({
      data: null,
      error: 'VALIDATION_ERROR',
      message: 'Email 格式不正確'
    });
  }

  const cartItems = db.prepare(
    `SELECT ci.id, ci.product_id, ci.quantity,
            p.name as product_name, p.price as product_price, p.stock as product_stock
     FROM cart_items ci
     JOIN products p ON ci.product_id = p.id
     WHERE ci.user_id = ?`
  ).all(userId);

  if (cartItems.length === 0) {
    return res.status(400).json({
      data: null,
      error: 'CART_EMPTY',
      message: '購物車為空'
    });
  }

  const insufficientItems = cartItems.filter(item => item.quantity > item.product_stock);
  if (insufficientItems.length > 0) {
    const names = insufficientItems.map(i => i.product_name).join(', ');
    return res.status(400).json({
      data: null,
      error: 'STOCK_INSUFFICIENT',
      message: `以下商品庫存不足：${names}`
    });
  }

  const totalAmount = cartItems.reduce(
    (sum, item) => sum + item.product_price * item.quantity, 0
  );

  const orderId = uuidv4();
  const orderNo = generateOrderNo();

  const createOrder = db.transaction(() => {
    db.prepare(
      `INSERT INTO orders (id, order_no, user_id, recipient_name, recipient_email, recipient_address, total_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(orderId, orderNo, userId, recipientName, recipientEmail, recipientAddress, totalAmount);

    const insertItem = db.prepare(
      `INSERT INTO order_items (id, order_id, product_id, product_name, product_price, quantity)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    const updateStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');

    for (const item of cartItems) {
      insertItem.run(uuidv4(), orderId, item.product_id, item.product_name, item.product_price, item.quantity);
      updateStock.run(item.quantity, item.product_id);
    }

    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
  });

  createOrder();

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const orderItems = db.prepare(
    'SELECT product_name, product_price, quantity FROM order_items WHERE order_id = ?'
  ).all(orderId);

  res.status(201).json({
    data: {
      id: order.id,
      order_no: order.order_no,
      total_amount: order.total_amount,
      status: order.status,
      items: orderItems,
      created_at: order.created_at
    },
    error: null,
    message: '訂單建立成功'
  });
});

/**
 * @openapi
 * /api/orders:
 *   get:
 *     summary: 自己的訂單列表
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 成功
 */
router.get('/', (req, res) => {
  const orders = db.prepare(
    'SELECT id, order_no, total_amount, status, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC'
  ).all(req.user.userId);

  res.json({
    data: { orders },
    error: null,
    message: '成功'
  });
});

/**
 * @openapi
 * /api/orders/{id}/payments/ecpay/checkout:
 *   post:
 *     summary: 建立綠界 AIO 付款導轉資料
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 成功
 */
router.post('/:id/payments/ecpay/checkout', (req, res) => {
  const userId = req.user.userId;
  const order = findOrderWithItemsForUser(req.params.id, userId);

  if (!order) {
    return res.status(404).json({ data: null, error: 'NOT_FOUND', message: '訂單不存在' });
  }

  if (order.status !== 'pending') {
    return res.status(400).json({
      data: null,
      error: 'INVALID_STATUS',
      message: '僅 pending 訂單可建立付款'
    });
  }

  try {
    const config = getEnvConfig();
    const merchantTradeNo = ensureMerchantTradeNo(order.id);

    const payload = buildAioCheckoutPayload({
      merchantTradeNo,
      totalAmount: order.total_amount,
      itemName: buildItemName(order.items),
      tradeDesc: `FlowerLife-${order.order_no}`,
      returnUrl: `${config.appBaseUrl}/payments/ecpay/server-notify`,
      orderResultUrl: `${config.appBaseUrl}/payments/ecpay/order-result?orderId=${encodeURIComponent(order.id)}`,
      clientBackUrl: `${config.appBaseUrl}/orders/${order.id}`
    });

    res.json({
      data: {
        orderId: order.id,
        orderNo: order.order_no,
        merchantTradeNo,
        ...payload
      },
      error: null,
      message: '已建立 ECPay 付款資料'
    });
  } catch (error) {
    res.status(error.status || 500).json({
      data: null,
      error: error.code || 'ECPAY_CHECKOUT_FAILED',
      message: error.message || '建立 ECPay 付款資料失敗'
    });
  }
});

/**
 * @openapi
 * /api/orders/{id}/payments/ecpay/verify:
 *   post:
 *     summary: 主動查詢綠界付款狀態
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 成功
 */
router.post('/:id/payments/ecpay/verify', async (req, res) => {
  const userId = req.user.userId;
  const finalCheck = Boolean(req.body?.finalCheck);
  const order = findOrderWithItemsForUser(req.params.id, userId);

  if (!order) {
    return res.status(404).json({ data: null, error: 'NOT_FOUND', message: '訂單不存在' });
  }

  if (!order.merchant_trade_no) {
    return res.status(400).json({
      data: null,
      error: 'ECPAY_PAYMENT_NOT_STARTED',
      message: '此訂單尚未建立綠界付款'
    });
  }

  try {
    const queryResult = await queryTradeInfo(order.merchant_trade_no);
    const normalized = normalizeQueryTradeInfoResult(queryResult);

    let nextStatus = mapTradeStatusToOrderStatus(normalized.tradeStatus);
    if (finalCheck && nextStatus === 'pending') {
      nextStatus = 'failed';
    }

    const now = new Date().toISOString();

    db.prepare(
      `UPDATE orders
       SET status = ?,
           payment_provider = 'ecpay',
           ecpay_trade_no = ?,
           payment_type = ?,
           payment_message = ?,
           verify_attempts = COALESCE(verify_attempts, 0) + 1,
           last_verified_at = ?,
           paid_at = CASE WHEN ? = 'paid' AND paid_at IS NULL THEN ? ELSE paid_at END,
           failed_at = CASE WHEN ? = 'failed' AND failed_at IS NULL THEN ? ELSE failed_at END
       WHERE id = ?`
    ).run(
      nextStatus,
      normalized.tradeNo || null,
      normalized.paymentType || null,
      normalized.rtnMsg || null,
      now,
      nextStatus,
      now,
      nextStatus,
      now,
      order.id
    );

    const updated = findOrderWithItemsForUser(order.id, userId);

    res.json({
      data: {
        ...updated,
        verification: {
          finalCheck,
          tradeStatus: normalized.tradeStatus,
          rtnCode: normalized.rtnCode,
          rtnMsg: normalized.rtnMsg,
          paymentType: normalized.paymentType
        }
      },
      error: null,
      message: nextStatus === 'paid' ? '付款成功' : (nextStatus === 'failed' ? '付款失敗' : '付款尚未完成')
    });
  } catch (error) {
    res.status(error.status || 502).json({
      data: null,
      error: error.code || 'ECPAY_QUERY_FAILED',
      message: error.message || '查詢 ECPay 付款狀態失敗'
    });
  }
});

/**
 * @openapi
 * /api/orders/{id}:
 *   get:
 *     summary: 訂單詳情
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 成功
 *       404:
 *         description: 訂單不存在
 */
router.get('/:id', (req, res) => {
  const order = findOrderWithItemsForUser(req.params.id, req.user.userId);

  if (!order) {
    return res.status(404).json({ data: null, error: 'NOT_FOUND', message: '訂單不存在' });
  }

  res.json({
    data: order,
    error: null,
    message: '成功'
  });
});

/**
 * @openapi
 * /api/orders/{id}/pay:
 *   patch:
 *     summary: 模擬付款（僅測試環境）
 *     tags: [Orders]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 成功
 *       410:
 *         description: 非測試環境停用
 */
router.patch('/:id/pay', (req, res) => {
  if (process.env.NODE_ENV !== 'test') {
    return res.status(410).json({
      data: null,
      error: 'LEGACY_PAYMENT_DISABLED',
      message: '模擬付款 API 已停用，請改用 ECPay 付款流程'
    });
  }

  const { action } = req.body;
  const userId = req.user.userId;

  const actionMap = { success: 'paid', fail: 'failed' };
  if (!action || !actionMap[action]) {
    return res.status(400).json({
      data: null,
      error: 'VALIDATION_ERROR',
      message: 'action 必須為 success 或 fail'
    });
  }

  const order = db.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?').get(req.params.id, userId);
  if (!order) {
    return res.status(404).json({ data: null, error: 'NOT_FOUND', message: '訂單不存在' });
  }

  if (order.status !== 'pending') {
    return res.status(400).json({
      data: null,
      error: 'INVALID_STATUS',
      message: '訂單狀態不是 pending，無法付款'
    });
  }

  const newStatus = actionMap[action];
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(newStatus, order.id);

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);

  res.json({
    data: { ...updated, items },
    error: null,
    message: action === 'success' ? '付款成功' : '付款失敗'
  });
});

module.exports = router;
