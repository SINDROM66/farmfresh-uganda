const { authorizeUser, getSupabaseAdmin, jsonResponse } = require('../_lib/payments');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return jsonResponse(res, 405, { error: 'Method not allowed.' });
  if ((process.env.PAYMENT_PROVIDER || 'mock') !== 'mock') {
    return jsonResponse(res, 404, { error: 'Demo payment confirmation is disabled for live providers.' });
  }
  try {
    const { order_id: orderId } = req.body || {};
    if (typeof orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(orderId)) {
      return jsonResponse(res, 400, { error: 'A valid order_id is required.' });
    }
    const supabase = await getSupabaseAdmin();
    const user = await authorizeUser(req, supabase);
    if (!user) return jsonResponse(res, 401, { error: 'Sign in is required.' });

    const { error } = await supabase.rpc('confirm_demo_payment', {
      p_order_id: orderId,
      p_customer_id: user.id,
    });
    if (error) {
      if (error.message.includes('not found')) return jsonResponse(res, 404, { error: error.message });
      if (error.message.includes('not pending') || error.message.includes('not awaiting')) return jsonResponse(res, 409, { error: error.message });
      throw error;
    }
    return jsonResponse(res, 200, { status: 'succeeded', order_id: orderId });
  } catch (error) {
    console.error('Demo payment confirmation failed:', error);
    return jsonResponse(res, 500, { error: error.message || 'Unable to confirm demo payment.' });
  }
};
