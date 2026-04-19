const crypto = require('crypto');

function ecpayUrlEncode(source) {
  let encoded = encodeURIComponent(source)
    .replace(/%20/g, '+')
    .replace(/~/g, '%7e')
    .replace(/'/g, '%27');

  encoded = encoded.toLowerCase();

  const replacements = {
    '%2d': '-',
    '%5f': '_',
    '%2e': '.',
    '%21': '!',
    '%2a': '*',
    '%28': '(',
    '%29': ')'
  };

  for (const [oldValue, newValue] of Object.entries(replacements)) {
    encoded = encoded.split(oldValue).join(newValue);
  }

  return encoded;
}

function generateCheckMacValue(params, hashKey, hashIv, method = 'sha256') {
  const filtered = Object.fromEntries(
    Object.entries(params).filter(([key, value]) => key !== 'CheckMacValue' && value !== undefined)
  );

  const sortedKeys = Object.keys(filtered)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

  const paramString = sortedKeys
    .map((key) => `${key}=${filtered[key]}`)
    .join('&');

  const raw = `HashKey=${hashKey}&${paramString}&HashIV=${hashIv}`;
  const encoded = ecpayUrlEncode(raw);

  return crypto
    .createHash(method)
    .update(encoded, 'utf8')
    .digest('hex')
    .toUpperCase();
}

function verifyCheckMacValue(params, hashKey, hashIv, method = 'sha256') {
  const received = String(params.CheckMacValue || '').toUpperCase();
  const calculated = generateCheckMacValue(params, hashKey, hashIv, method);

  const a = Buffer.from(received);
  const b = Buffer.from(calculated);

  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function parseUrlEncodedResponse(rawText) {
  const params = new URLSearchParams(rawText);
  const result = {};

  for (const [key, value] of params.entries()) {
    result[key] = value;
  }

  return result;
}

function generateMerchantTradeNo() {
  const timestamp = String(Date.now()).slice(-10);
  const random = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `FL${timestamp}${random}`;
}

function getEnvConfig() {
  const {
    ECPAY_MERCHANT_ID,
    ECPAY_HASH_KEY,
    ECPAY_HASH_IV,
    ECPAY_ENV,
    BASE_URL
  } = process.env;

  const missing = [];
  if (!ECPAY_MERCHANT_ID) missing.push('ECPAY_MERCHANT_ID');
  if (!ECPAY_HASH_KEY) missing.push('ECPAY_HASH_KEY');
  if (!ECPAY_HASH_IV) missing.push('ECPAY_HASH_IV');
  if (!BASE_URL) missing.push('BASE_URL');

  if (missing.length > 0) {
    const error = new Error(`ECPay 設定缺失：${missing.join(', ')}`);
    error.status = 500;
    error.code = 'ECPAY_CONFIG_ERROR';
    throw error;
  }

  const normalizedEnv = (ECPAY_ENV || 'staging').toLowerCase();
  const baseUrl = normalizedEnv === 'production'
    ? 'https://payment.ecpay.com.tw'
    : 'https://payment-stage.ecpay.com.tw';

  return {
    merchantId: ECPAY_MERCHANT_ID,
    hashKey: ECPAY_HASH_KEY,
    hashIv: ECPAY_HASH_IV,
    baseUrl,
    appBaseUrl: BASE_URL.replace(/\/$/, '')
  };
}

function formatMerchantTradeDate(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return [
    `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  ].join(' ');
}

function buildAioCheckoutPayload({ merchantTradeNo, totalAmount, itemName, tradeDesc, returnUrl, orderResultUrl, clientBackUrl }) {
  const config = getEnvConfig();

  const fields = {
    MerchantID: config.merchantId,
    MerchantTradeNo: merchantTradeNo,
    MerchantTradeDate: formatMerchantTradeDate(),
    PaymentType: 'aio',
    TotalAmount: totalAmount,
    TradeDesc: tradeDesc,
    ItemName: itemName,
    ReturnURL: returnUrl,
    OrderResultURL: orderResultUrl,
    ClientBackURL: clientBackUrl,
    ChoosePayment: 'ALL',
    EncryptType: 1
  };

  fields.CheckMacValue = generateCheckMacValue(fields, config.hashKey, config.hashIv, 'sha256');

  return {
    action: `${config.baseUrl}/Cashier/AioCheckOut/V5`,
    method: 'POST',
    fields
  };
}

function normalizeQueryTradeInfoResult(result) {
  return {
    merchantTradeNo: result.MerchantTradeNo || '',
    tradeNo: result.TradeNo || '',
    tradeStatus: String(result.TradeStatus ?? ''),
    rtnCode: String(result.RtnCode ?? ''),
    rtnMsg: result.RtnMsg || result.TradeMsg || '',
    paymentType: result.PaymentType || '',
    raw: result
  };
}

async function queryTradeInfo(merchantTradeNo) {
  if (typeof fetch !== 'function') {
    const error = new Error('當前 Node.js 環境不支援 fetch');
    error.status = 500;
    error.code = 'FETCH_UNAVAILABLE';
    throw error;
  }

  const config = getEnvConfig();
  const params = {
    MerchantID: config.merchantId,
    MerchantTradeNo: merchantTradeNo,
    TimeStamp: Math.floor(Date.now() / 1000)
  };

  params.CheckMacValue = generateCheckMacValue(params, config.hashKey, config.hashIv, 'sha256');

  const response = await fetch(`${config.baseUrl}/Cashier/QueryTradeInfo/V5`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams(params).toString()
  });

  const rawText = await response.text();

  if (!response.ok) {
    const error = new Error(`ECPay QueryTradeInfo 呼叫失敗，HTTP ${response.status}`);
    error.status = 502;
    error.code = 'ECPAY_QUERY_FAILED';
    error.meta = { rawText };
    throw error;
  }

  const result = parseUrlEncodedResponse(rawText);

  if (!result.CheckMacValue) {
    const error = new Error('ECPay QueryTradeInfo 回應缺少 CheckMacValue');
    error.status = 502;
    error.code = 'ECPAY_INVALID_RESPONSE';
    error.meta = { result };
    throw error;
  }

  if (!verifyCheckMacValue(result, config.hashKey, config.hashIv, 'sha256')) {
    const error = new Error('ECPay QueryTradeInfo 回應驗章失敗');
    error.status = 502;
    error.code = 'ECPAY_CHECKMAC_INVALID';
    error.meta = { result };
    throw error;
  }

  return result;
}

function mapTradeStatusToOrderStatus(tradeStatus) {
  const normalized = String(tradeStatus ?? '');

  if (normalized === '1') return 'paid';
  if (normalized === '0') return 'pending';
  return 'failed';
}

module.exports = {
  buildAioCheckoutPayload,
  generateMerchantTradeNo,
  generateCheckMacValue,
  getEnvConfig,
  mapTradeStatusToOrderStatus,
  normalizeQueryTradeInfoResult,
  queryTradeInfo,
  verifyCheckMacValue
};
