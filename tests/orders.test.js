const { app, request, registerUser } = require('./setup');
const { generateCheckMacValue } = require('../src/services/ecpayService');

function buildQueryTradeInfoRaw({ merchantTradeNo, tradeStatus = '1', tradeNo = 'ECPAYTRADE123' }) {
  const params = {
    MerchantID: process.env.ECPAY_MERCHANT_ID,
    MerchantTradeNo: merchantTradeNo,
    StoreID: '',
    RtnCode: tradeStatus === '1' ? '1' : '0',
    RtnMsg: tradeStatus === '1' ? '交易成功' : '尚未付款',
    TradeNo: tradeNo,
    TradeAmt: '1680',
    PaymentDate: '2026/04/19 12:00:00',
    PaymentType: tradeStatus === '1' ? 'Credit_CreditCard' : '',
    TradeDate: '2026/04/19 11:59:00',
    SimulatePaid: '0',
    TradeStatus: tradeStatus
  };

  params.CheckMacValue = generateCheckMacValue(
    params,
    process.env.ECPAY_HASH_KEY,
    process.env.ECPAY_HASH_IV,
    'sha256'
  );

  return new URLSearchParams(params).toString();
}

describe('Orders API', () => {
  let userToken;
  let productId;
  let orderId;
  let merchantTradeNo;
  const originalFetch = global.fetch;

  async function createPendingOrder() {
    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ productId, quantity: 1 });

    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
      });

    return res.body.data.id;
  }

  beforeAll(async () => {
    const { token } = await registerUser();
    userToken = token;

    const prodRes = await request(app).get('/api/products');
    productId = prodRes.body.data.products[0].id;

    await request(app)
      .post('/api/cart')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ productId, quantity: 1 });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('should create an order from cart', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body).toHaveProperty('message');
    expect(res.body.data).toHaveProperty('id');
    expect(res.body.data).toHaveProperty('order_no');
    expect(res.body.data).toHaveProperty('total_amount');
    expect(res.body.data).toHaveProperty('status', 'pending');
    expect(res.body.data).toHaveProperty('items');
    expect(Array.isArray(res.body.data.items)).toBe(true);

    orderId = res.body.data.id;
  });

  it('should fail to create order with empty cart', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
      });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body).toHaveProperty('error');
  });

  it('should fail to create order without auth', async () => {
    const res = await request(app)
      .post('/api/orders')
      .send({
        recipientName: '測試收件人',
        recipientEmail: 'recipient@example.com',
        recipientAddress: '台北市測試路 123 號',
      });

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).not.toBeNull();
  });

  it('should get order list', async () => {
    const res = await request(app)
      .get('/api/orders')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data).toHaveProperty('orders');
    expect(Array.isArray(res.body.data.orders)).toBe(true);
    expect(res.body.data.orders.length).toBeGreaterThan(0);
  });

  it('should get order detail', async () => {
    const res = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data).toHaveProperty('id', orderId);
    expect(res.body.data).toHaveProperty('order_no');
    expect(res.body.data).toHaveProperty('items');
    expect(Array.isArray(res.body.data.items)).toBe(true);
  });

  it('should create ECPay checkout payload for pending order', async () => {
    const res = await request(app)
      .post(`/api/orders/${orderId}/payments/ecpay/checkout`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data).toHaveProperty('orderId', orderId);
    expect(res.body.data).toHaveProperty('merchantTradeNo');
    expect(res.body.data).toHaveProperty('action');
    expect(res.body.data).toHaveProperty('method', 'POST');
    expect(res.body.data).toHaveProperty('fields');
    expect(res.body.data.fields).toHaveProperty('MerchantTradeNo');
    expect(res.body.data.fields).toHaveProperty('CheckMacValue');

    merchantTradeNo = res.body.data.merchantTradeNo;
  });

  it('should redirect order-result callback to order detail page', async () => {
    const res = await request(app)
      .post('/payments/ecpay/order-result')
      .type('form')
      .send({ MerchantTradeNo: merchantTradeNo });

    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(`/orders/${orderId}?payment=processing`);
  });

  it('should verify payment and mark order as paid', async () => {
    const rawText = buildQueryTradeInfoRaw({ merchantTradeNo, tradeStatus: '1', tradeNo: 'TRADE-PAID-001' });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => rawText
    });

    const res = await request(app)
      .post(`/api/orders/${orderId}/payments/ecpay/verify`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ finalCheck: false });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('error', null);
    expect(res.body.data).toHaveProperty('status', 'paid');
    expect(res.body.data).toHaveProperty('ecpay_trade_no', 'TRADE-PAID-001');
    expect(res.body.data).toHaveProperty('payment_provider', 'ecpay');
  });

  it('should mark order as failed when finalCheck is true and trade is still pending', async () => {
    const anotherOrderId = await createPendingOrder();

    const checkoutRes = await request(app)
      .post(`/api/orders/${anotherOrderId}/payments/ecpay/checkout`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({});

    const anotherTradeNo = checkoutRes.body.data.merchantTradeNo;
    const rawText = buildQueryTradeInfoRaw({
      merchantTradeNo: anotherTradeNo,
      tradeStatus: '0',
      tradeNo: 'TRADE-PENDING-001'
    });

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => rawText
    });

    const verifyRes = await request(app)
      .post(`/api/orders/${anotherOrderId}/payments/ecpay/verify`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ finalCheck: true });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data).toHaveProperty('status', 'failed');
  });

  it('should return 410 for legacy pay api outside test environment', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';

    const res = await request(app)
      .patch(`/api/orders/${orderId}/pay`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ action: 'success' });

    process.env.NODE_ENV = previousNodeEnv;

    expect(res.status).toBe(410);
    expect(res.body).toHaveProperty('error', 'LEGACY_PAYMENT_DISABLED');
  });

  it('should return 404 for non-existent order', async () => {
    const res = await request(app)
      .get('/api/orders/non-existent-order-id')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('data', null);
    expect(res.body).toHaveProperty('error');
  });
});
