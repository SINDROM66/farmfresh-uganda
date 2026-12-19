const crypto = require('node:crypto');

class MockPaymentProvider {
  async createIntent({ orderId, amountUgx }) {
    return {
      reference: `demo_${orderId}`,
      status: 'pending',
      checkoutUrl: null,
      payload: { mode: 'demo', amount_ugx: amountUgx },
    };
  }

  verifyWebhook() {
    return false;
  }

  normalizeWebhook() {
    throw new Error('The mock provider does not accept webhooks.');
  }
}

class HttpPaymentProvider {
  constructor({ baseUrl, apiKey, webhookSecret }) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.webhookSecret = webhookSecret;
  }

  async createIntent({ orderId, amountUgx, currency, idempotencyKey }) {
    const response = await fetch(`${this.baseUrl}/payments`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/json',
        'idempotency-key': idempotencyKey,
      },
      body: JSON.stringify({ reference: orderId, amount: amountUgx, currency }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.message || `Payment provider returned HTTP ${response.status}.`);
    if (!result.reference || !['pending', 'succeeded'].includes(result.status)) {
      throw new Error('Payment provider response must include reference and a supported status.');
    }
    return {
      reference: result.reference,
      status: result.status,
      checkoutUrl: result.checkout_url || null,
      payload: result,
    };
  }

  verifyWebhook(rawBody, signature) {
    if (!this.webhookSecret || !signature) return false;
    const expected = crypto.createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    const supplied = signature.replace(/^sha256=/i, '');
    const expectedBuffer = Buffer.from(expected);
    const suppliedBuffer = Buffer.from(supplied);
    return expectedBuffer.length === suppliedBuffer.length && crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
  }

  normalizeWebhook(event) {
    const normalized = {
      eventId: event.event_id,
      reference: event.reference,
      status: event.status,
    };
    if (!normalized.eventId || !normalized.reference || !['succeeded', 'failed', 'refunded'].includes(normalized.status)) {
      throw new Error('Webhook payload must contain event_id, reference, and a supported status.');
    }
    return normalized;
  }
}

function getPaymentProvider() {
  const providerName = process.env.PAYMENT_PROVIDER || 'mock';
  if (providerName === 'mock') return new MockPaymentProvider();
  if (providerName === 'http') {
    if (!process.env.PAYMENT_API_URL || !process.env.PAYMENT_API_KEY || !process.env.PAYMENT_WEBHOOK_SECRET) {
      throw new Error('HTTP payment provider requires PAYMENT_API_URL, PAYMENT_API_KEY, and PAYMENT_WEBHOOK_SECRET.');
    }
    return new HttpPaymentProvider({
      baseUrl: process.env.PAYMENT_API_URL,
      apiKey: process.env.PAYMENT_API_KEY,
      webhookSecret: process.env.PAYMENT_WEBHOOK_SECRET,
    });
  }
  throw new Error(`Unsupported PAYMENT_PROVIDER "${providerName}". Add a provider adapter in api/_lib/payments.js.`);
}

function jsonResponse(res, status, body) {
  res.status(status).setHeader('content-type', 'application/json; charset=utf-8').end(JSON.stringify(body));
}

async function getSupabaseAdmin() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Server payment endpoints require SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function authorizeUser(req, supabase) {
  const authorization = req.headers.authorization || '';
  const token = authorization.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

module.exports = {
  HttpPaymentProvider,
  MockPaymentProvider,
  authorizeUser,
  getPaymentProvider,
  getSupabaseAdmin,
  jsonResponse,
};
