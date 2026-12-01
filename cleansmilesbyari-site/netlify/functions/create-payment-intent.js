/* Clean Smiles by Ari — booking payment
 *
 * Creates a Stripe PaymentIntent for a booking (deposit, duo deposit, full session,
 * or package). Card, Apple Pay, Google Pay and Klarna are all enabled automatically
 * via automatic_payment_methods — which ones actually show depends on what's turned
 * on in the Stripe Dashboard for this account.
 *
 * The amount is trusted from the client here (service/package prices are managed by
 * the site owner via the admin panel, not fixed like a flat deposit), but it is still
 * clamped to a sane range and every other field is sanitized/whitelisted before being
 * sent to Stripe.
 *
 * DEPLOY:
 * 1. Netlify dashboard → Site → Environment Variables → add STRIPE_SECRET_KEY = sk_live_...
 * 2. Deploy — endpoint available at /api/create-payment-intent
 */

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';

const MIN_PENCE = 500;     // £5 floor — guards against a bogus/zero amount
const MAX_PENCE = 100000;  // £1000 ceiling — guards against a wildly inflated amount

function sanitize(s, max) {
  return String(s == null ? '' : s).replace(/<[^>]*>/g, '').trim().slice(0, max || 300);
}

function corsHeaders() {
  return { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' };
}

const ipLog = new Map();
function rateLimited(ip, max, windowMs) {
  const now = Date.now();
  const hits = (ipLog.get(ip) || []).filter(t => now - t < windowMs);
  hits.push(now);
  ipLog.set(ip, hits);
  return hits.length > max;
}

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: corsHeaders(), body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: corsHeaders(), body: 'Method Not Allowed' };

  if (!STRIPE_SECRET_KEY) {
    return { statusCode: 500, headers: corsHeaders(), body: JSON.stringify({ error: 'Stripe is not configured yet.' }) };
  }

  const ip = (event.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  // 5 checkout attempts per IP per 10 minutes
  if (rateLimited(ip, 5, 10 * 60 * 1000)) {
    return { statusCode: 429, headers: corsHeaders(), body: JSON.stringify({ error: 'Too many requests — please wait a few minutes.' }) };
  }

  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch (e) { return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ error: 'Invalid request body' }) }; }

  const { amount, customer_email, description, metadata } = body;

  const amountPence = Math.round(Number(amount) || 0);
  if (!amountPence || amountPence < MIN_PENCE || amountPence > MAX_PENCE) {
    return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ error: 'Invalid payment amount.' }) };
  }

  const params = new URLSearchParams({
    amount: String(amountPence),
    currency: 'gbp',
    description: sanitize(description, 140) || 'Clean Smiles by Ari — Booking',
    receipt_email: sanitize(customer_email, 100),
  });
  params.append('automatic_payment_methods[enabled]', 'true');

  // Whitelist + sanitize metadata fields — never forward arbitrary client-supplied keys into Stripe metadata.
  if (metadata) {
    params.append('metadata[bookingId]', sanitize(metadata.bookingId, 40).replace(/[^A-Za-z0-9_-]/g, ''));
    params.append('metadata[name]', sanitize(metadata.name, 80));
    params.append('metadata[phone]', sanitize(metadata.phone, 20));
    params.append('metadata[email]', sanitize(metadata.email, 120));
    params.append('metadata[service]', sanitize(metadata.service, 120));
    params.append('metadata[date]', sanitize(metadata.date, 20));
    params.append('metadata[time]', sanitize(metadata.time, 20));
    params.append('metadata[notes]', sanitize(metadata.notes, 400));
  }

  try {
    const res = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + STRIPE_SECRET_KEY,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Stripe-Version': '2023-10-16',
      },
      body: params.toString(),
    });
    const data = await res.json();

    if (data.error) {
      return { statusCode: 400, headers: corsHeaders(), body: JSON.stringify({ error: data.error.message }) };
    }

    return { statusCode: 200, headers: corsHeaders(), body: JSON.stringify({ clientSecret: data.client_secret }) };
  } catch (err) {
    return { statusCode: 500, headers: corsHeaders(), body: JSON.stringify({ error: err.message || 'Internal error' }) };
  }
};
