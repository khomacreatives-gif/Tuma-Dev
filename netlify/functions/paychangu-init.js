/**
 * TUMA Netlify Serverless Function: PayChangu Payment Initiation (/api/paychangu-init)
 */

export async function handler(event, context) {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { Allow: 'POST', 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: 'Method Not Allowed' }),
    };
  }

  const secretKey = process.env.PAYCHANGU_SECRET_KEY?.trim();
  if (!secretKey) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: 'PAYCHANGU_SECRET_KEY is not configured on Netlify.' }),
    };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: 'Invalid JSON body.' }),
    };
  }

  const { amount, currency = 'MWK', tx_ref, first_name, last_name, email, callback_url, return_url, meta } = body;

  if (!amount || !tx_ref || !email) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: 'Missing required payment fields (amount, tx_ref, email).' }),
    };
  }

  const payload = {
    amount,
    currency: currency || 'MWK',
    email,
    first_name: first_name || 'TUMA',
    last_name: last_name || 'Customer',
    tx_ref,
    callback_url: callback_url || 'https://api.tumamw.com/webhook',
    return_url: return_url || 'https://www.tumamw.com/customer?payment=returned',
    meta: meta || {},
  };

  try {
    const response = await fetch('https://api.paychangu.com/payment', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('[PayChanguInit] API Error:', data);
      return {
        statusCode: response.status,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, message: data?.message || 'PayChangu payment creation failed.' }),
      };
    }

    const checkoutUrl = data?.data?.checkout_url || data?.checkout_url || `https://checkout.paychangu.com/pay/${tx_ref}`;

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: true,
        checkout_url: checkoutUrl,
        tx_ref,
        amountMWK: amount,
      }),
    };
  } catch (err) {
    console.error('[PayChanguInit] Network error calling PayChangu:', err);
    return {
      statusCode: 502,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        success: false,
        message: 'PayChangu API request failed.',
        checkout_url: `https://checkout.paychangu.com/pay/${tx_ref}`,
      }),
    };
  }
}
