const { getPaymentProvider, getSupabaseAdmin, jsonResponse } = require('../_lib/payments');

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return jsonResponse(res, 405, { error: 'Method not allowed.' });
  try {
    const rawBody = await readRawBody(req);
    const provider = getPaymentProvider();
    const signature = req.headers['x-payment-signature'];
    if (!provider.verifyWebhook(rawBody, signature)) return jsonResponse(res, 401, { error: 'Invalid webhook signature.' });

    const event = provider.normalizeWebhook(JSON.parse(rawBody));
    const supabase = await getSupabaseAdmin();
    const { data: processed, error } = await supabase.rpc('process_payment_event', {
      p_event_id: event.eventId,
      p_provider: process.env.PAYMENT_PROVIDER || 'http',
      p_reference: event.reference,
      p_status: event.status,
    });
    if (error) throw error;
    return jsonResponse(res, 200, { received: true, duplicate: !processed });
  } catch (error) {
    console.error('Payment webhook failed:', error);
    return jsonResponse(res, 500, { error: error.message || 'Unable to process payment webhook.' });
  }
};

module.exports.config = { api: { bodyParser: false } };
