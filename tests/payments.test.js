const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const test = require('node:test');
const { HttpPaymentProvider, MockPaymentProvider } = require('../api/_lib/payments');
const createPayment = require('../api/payments/create');
const confirmDemoPayment = require('../api/payments/confirm-demo');
const paymentWebhook = require('../api/payments/webhook');

function responseRecorder() {
  return {
    statusCode: 0,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; return this; },
    end(body) { this.body = JSON.parse(body); },
  };
}

test('mock payment provider returns a pending no-charge test intent', async () => {
  const provider = new MockPaymentProvider();
  const intent = await provider.createIntent({ orderId: 'test-order', amountUgx: 9000 });
  assert.equal(intent.status, 'pending');
  assert.equal(intent.reference, 'demo_test-order');
  assert.equal(intent.payload.mode, 'demo');
  assert.equal(intent.checkoutUrl, null);
});

test('HTTP provider maps the stable intent contract and sends idempotency key', async (context) => {
  const originalFetch = global.fetch;
  context.after(() => { global.fetch = originalFetch; });
  let request;
  global.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ reference: 'gateway-ref-1', status: 'pending', checkout_url: 'https://pay.example/1' }) };
  };
  const provider = new HttpPaymentProvider({ baseUrl: 'https://gateway.example/', apiKey: 'test-key', webhookSecret: 'test-secret' });
  const intent = await provider.createIntent({ orderId: 'order-1', amountUgx: 12000, currency: 'UGX', idempotencyKey: 'order-1' });
  assert.equal(request.url, 'https://gateway.example/payments');
  assert.equal(request.options.headers['idempotency-key'], 'order-1');
  assert.deepEqual(JSON.parse(request.options.body), { reference: 'order-1', amount: 12000, currency: 'UGX' });
  assert.equal(intent.reference, 'gateway-ref-1');
  assert.equal(intent.checkoutUrl, 'https://pay.example/1');
});

test('HTTP provider verifies signed normalized webhook payloads', () => {
  const secret = 'test-secret';
  const rawBody = JSON.stringify({ event_id: 'evt-1', reference: 'gw-1', status: 'succeeded' });
  const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provider = new HttpPaymentProvider({ baseUrl: 'https://gateway.example', apiKey: 'key', webhookSecret: secret });
  assert.equal(provider.verifyWebhook(rawBody, `sha256=${signature}`), true);
  assert.equal(provider.verifyWebhook(rawBody, 'sha256=bad'), false);
  assert.deepEqual(provider.normalizeWebhook(JSON.parse(rawBody)), {
    eventId: 'evt-1',
    reference: 'gw-1',
    status: 'succeeded',
  });
  assert.throws(() => provider.normalizeWebhook({ event_id: 'evt-2', reference: 'gw-2', status: 'processing' }));
});

test('payment create rejects invalid request shapes before touching Supabase', async () => {
  const req = { method: 'POST', body: { order_id: 'not-an-order-id' }, headers: {} };
  const res = responseRecorder();
  await createPayment(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /valid order_id/);
});

test('demo confirmation is unavailable when a live provider is selected', async (context) => {
  const previous = process.env.PAYMENT_PROVIDER;
  context.after(() => {
    if (previous === undefined) delete process.env.PAYMENT_PROVIDER;
    else process.env.PAYMENT_PROVIDER = previous;
  });
  process.env.PAYMENT_PROVIDER = 'http';
  const res = responseRecorder();
  await confirmDemoPayment({ method: 'POST', body: {}, headers: {} }, res);
  assert.equal(res.statusCode, 404);
});

test('payment webhook rejects unsigned mock events', async () => {
  process.env.PAYMENT_PROVIDER = 'mock';
  const raw = JSON.stringify({ event_id: 'evt-1', reference: 'demo-1', status: 'succeeded' });
  const req = Readable.from([raw]);
  req.method = 'POST';
  req.headers = {};
  const res = responseRecorder();
  await paymentWebhook(req, res);
  assert.equal(res.statusCode, 401);
});
