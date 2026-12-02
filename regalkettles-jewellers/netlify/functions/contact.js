// ============================================================
// LZ The Jeweller — Netlify Function
// Relays on-site enquiry form submissions to Web3Forms (owner email)
// ============================================================
// DEPLOY:
// 1. This file lives at: netlify/functions/contact.js
// 2. Netlify dashboard -> Site -> Environment Variables
//    Add: WEB3FORMS_KEY = <your Web3Forms access key>
// 3. Deploy — endpoint available at /.netlify/functions/contact
// ============================================================

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 10 per hour
const hits = new Map(); // ip -> [timestamps]

function sanitize(str, maxLen) {
  if (typeof str !== 'string') return '';
  return str.replace(/<[^>]*>/g, '').trim().slice(0, maxLen || 500);
}

function checkRateLimit(ip) {
  const now = Date.now();
  const timestamps = (hits.get(ip) || []).filter(t => now - t < RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= RATE_LIMIT_MAX) return false;
  timestamps.push(now);
  hits.set(ip, timestamps);
  return true;
}

exports.handler = async function(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const ip = event.headers['x-forwarded-for']?.split(',')[0].trim() || event.headers['client-ip'] || 'unknown';
  if (!checkRateLimit(ip)) {
    return { statusCode: 429, body: JSON.stringify({ error: 'Too many enquiries — please try again later.' }) };
  }

  const key = process.env.WEB3FORMS_KEY;
  if (!key) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Contact form is not configured yet.' }) };
  }

  let body;
  try { body = JSON.parse(event.body); }
  catch (e) { return { statusCode: 400, body: JSON.stringify({ error: 'Invalid request body' }) }; }

  const name = sanitize(body.name, 80) || 'Website visitor';
  const contact = sanitize(body.contact, 120);
  const message = sanitize(body.message, 500);

  if (!contact) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Please provide an email or phone number.' }) };
  }

  try {
    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_key: key,
        subject: 'New Enquiry — LZ The Jeweller',
        from_name: 'LZ The Jeweller Website',
        name,
        contact,
        message: message || '(no message provided)'
      })
    });
    const data = await res.json();
    if (!data.success) {
      return { statusCode: 502, body: JSON.stringify({ error: 'Could not send enquiry right now.' }) };
    }
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: true })
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: 'Internal error' }) };
  }
};
