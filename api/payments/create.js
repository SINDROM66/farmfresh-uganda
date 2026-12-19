const { authorizeUser, getPaymentProvider, getSupabaseAdmin, jsonResponse } = require('../_lib/payments');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return jsonResponse(res, 405, { error: 'Method not allowed.' });
  try {
    const { order_id: orderId } = req.body || {};
    if (typeof orderId !== 'string' || !/^[0-9a-f-]{36}$/i.test(orderId)) {
      return jsonResponse(res, 400, { error: 'A valid order_id is required.' });
    }

    const provider = getPaymentProvider();
    const supabase = await getSupabaseAdmin();
    const user = await authorizeUser(req, supabase);
    if (!user) return jsonResponse(res, 401, { error: 'Sign in is required.' });

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .select('id,customer_id,total_ugx,payment_status,status')
      .eq('id', orderId)
      .eq('customer_id', user.id)
      .single();
    if (orderError || !order) return jsonResponse(res, 404, { error: 'Order not found.' });
    if (order.payment_status === 'paid' || order.status !== 'awaiting_payment') {
      return jsonResponse(res, 409, { error: 'This order is not awaiting payment.' });
    }

    const { data: existing } = await supabase.from('payments').select('*').eq('order_id', orderId).maybeSingle();
    if (existing?.status === 'pending') {
      return jsonResponse(res, 200, {
        order_id: orderId,
        reference: existing.provider_reference,
        status: existing.status,
        checkout_url: existing.checkout_url,
        provider: existing.provider,
        amount_ugx: existing.amount_ugx,
      });
    }

    const intent = await provider.createIntent({
      orderId,
      amountUgx: order.total_ugx,
      currency: 'UGX',
      idempotencyKey: orderId,
    });
    const providerName = process.env.PAYMENT_PROVIDER || 'mock';
    const { error: paymentError } = await supabase.from('payments').upsert({
      order_id: orderId,
      customer_id: user.id,
      provider: providerName,
      provider_reference: intent.reference,
      status: intent.status,
      amount_ugx: order.total_ugx,
      currency: 'UGX',
      checkout_url: intent.checkoutUrl,
      provider_payload: intent.payload,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'order_id' });
    if (paymentError) throw paymentError;
    if (intent.status === 'succeeded') {
      const { error: orderUpdateError } = await supabase.from('orders')
        .update({ payment_provider: providerName, payment_status: 'paid', status: 'placed', updated_at: new Date().toISOString() })
        .eq('id', orderId)
        .eq('customer_id', user.id);
      if (orderUpdateError) throw orderUpdateError;
    } else {
      const { error: providerUpdateError } = await supabase.from('orders')
        .update({ payment_provider: providerName, updated_at: new Date().toISOString() })
        .eq('id', orderId)
        .eq('customer_id', user.id);
      if (providerUpdateError) throw providerUpdateError;
    }
    return jsonResponse(res, 201, {
      order_id: orderId,
      reference: intent.reference,
      status: intent.status,
      checkout_url: intent.checkoutUrl,
      provider: providerName,
      amount_ugx: order.total_ugx,
    });
  } catch (error) {
    console.error('Payment intent creation failed:', error);
    return jsonResponse(res, 500, { error: error.message || 'Unable to start payment.' });
  }
};
