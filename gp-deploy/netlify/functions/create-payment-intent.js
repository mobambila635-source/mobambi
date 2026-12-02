exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  try {
    const {
      amount,
      currency,
      description,
      customer_email,
      metadata
    } = JSON.parse(event.body);

    if (!amount || amount < 50) {
      return {
        statusCode: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Invalid amount' })
      };
    }

    const params = new URLSearchParams();
    params.append('amount', String(amount));
    params.append('currency', currency || 'gbp');
    params.append('description', description || 'GP Jewellers Order');
    params.append('automatic_payment_methods[enabled]', 'true');

    if (customer_email) {
      params.append('receipt_email', customer_email);
    }

    if (metadata && typeof metadata === 'object') {
      Object.entries(metadata).forEach(([k, v]) => {
        if (v) params.append(`metadata[${k}]`, String(v));
      });
    }

    const stripeRes = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });

    const data = await stripeRes.json();

    if (!stripeRes.ok) {
      return {
        statusCode: stripeRes.status,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: (data.error && data.error.message) || 'Stripe error' })
      };
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSecret: data.client_secret })
    };

  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message })
    };
  }
};
