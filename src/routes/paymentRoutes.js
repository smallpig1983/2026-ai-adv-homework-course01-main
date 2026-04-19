const express = require('express');
const db = require('../database');

const router = express.Router();

function resolveOrderFromResult(req) {
  const queryOrderId = typeof req.query.orderId === 'string' ? req.query.orderId : '';
  const merchantTradeNo = req.body?.MerchantTradeNo || '';

  if (queryOrderId) {
    const byId = db.prepare('SELECT id FROM orders WHERE id = ?').get(queryOrderId);
    if (byId) return byId;
  }

  if (merchantTradeNo) {
    const byTradeNo = db.prepare('SELECT id FROM orders WHERE merchant_trade_no = ?').get(merchantTradeNo);
    if (byTradeNo) return byTradeNo;
  }

  const resultData = req.body?.ResultData;
  if (typeof resultData === 'string' && resultData) {
    try {
      const parsed = JSON.parse(resultData);
      const fallbackTradeNo = parsed?.MerchantTradeNo;
      if (fallbackTradeNo) {
        return db.prepare('SELECT id FROM orders WHERE merchant_trade_no = ?').get(fallbackTradeNo);
      }
    } catch (_error) {
      return null;
    }
  }

  return null;
}

router.post('/payments/ecpay/order-result', (req, res) => {
  const order = resolveOrderFromResult(req);

  if (!order) {
    return res.redirect(303, '/orders?payment=failed');
  }

  return res.redirect(303, `/orders/${order.id}?payment=processing`);
});

router.post('/payments/ecpay/server-notify', (_req, res) => {
  res.type('text/plain').send('1|OK');
});

module.exports = router;
