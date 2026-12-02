// ============================================================
// GP Jewellers — customer emails via Resend (replaces the Google Apps Script)
// ============================================================
// Netlify → Site configuration → Environment variables:
//   RESEND_API_KEY  = re_...            (Resend → API Keys)
//   EMAIL_FROM      = GP Jewellers <orders@gpjewellerz.co.uk>   (optional — this is the default)
//   EMAIL_REPLY_TO  = gpjewellerz@gmail.com                     (optional — this is the default)
//   ADMIN_PASSWORD  = the admin password                        (needed for the two admin-only emails)
// The domain in EMAIL_FROM must be verified in Resend (Domains), or Resend will refuse to send.
// ============================================================

const FROM = process.env.EMAIL_FROM || 'GP Jewellers <orders@gpjewellerz.co.uk>';
const REPLY_TO = process.env.EMAIL_REPLY_TO || 'gpjewellerz@gmail.com';
const SITE = 'https://gpjewellerz.co.uk';

// basic per-instance rate limit so the endpoint can't be used to spam people
const hits = new Map();
function limited(ip, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  return list.length > max;
}

const esc = v => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const okEmail = e => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e || '');

function layout(title, bodyHtml) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f4f1ee;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ee;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:4px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#1f1510;">
<tr><td style="background:#0c0c0c;padding:22px 28px;text-align:center;">
<img src="${SITE}/img/gp-logo-white.png" alt="Graham Phillip Jewellers" width="150" style="display:inline-block;width:150px;height:auto;border:0;">
</td></tr>
<tr><td style="padding:28px 28px 8px;">
<h1 style="margin:0 0 14px;font-family:Georgia,serif;font-weight:normal;font-size:22px;color:#1f1510;">${esc(title)}</h1>
${bodyHtml}
</td></tr>
<tr><td style="padding:18px 28px 26px;font-size:12px;color:#8a7d74;line-height:1.6;border-top:1px solid #eee;">
GP Jewellers &middot; Graham Phillip Jewellers Ltd<br>
<a href="${SITE}" style="color:#C4571A;text-decoration:none;">gpjewellerz.co.uk</a> &middot; 07301 021518 &middot; @gpjewellerz<br>
Questions? Just reply to this email.
</td></tr>
</table></td></tr></table></body></html>`;
}
const p = t => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">${t}</p>`;
function rows(pairs) {
  return '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:6px 0 16px;border-collapse:collapse;">' +
    pairs.filter(r => r[1]).map(r => `<tr><td style="padding:7px 0;border-bottom:1px solid #f0ebe6;font-size:13px;color:#8a7d74;width:38%;">${esc(r[0])}</td><td style="padding:7px 0;border-bottom:1px solid #f0ebe6;font-size:14px;color:#1f1510;">${esc(r[1])}</td></tr>`).join('') +
    '</table>';
}
const toText = html => html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|tr|h1)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&middot;/g, '·').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\n{3,}/g, '\n\n').trim();

function build(type, d) {
  const name = clip(d.name, 80) || 'there';
  if (type === 'order') {
    const html = layout('Thank you for your order', p(`Hi ${esc(name)},`) +
      p('We\'ve received your order and will be in touch shortly with the next steps.') +
      rows([['Item', clip(d.service, 160)], ['Metal', clip(d.metal, 60)], ['Total', clip(d.price, 30)], ['Phone', clip(d.phone, 30)], ['Delivery address', clip(d.address, 300)], ['Notes', clip(d.notes, 600)]]) +
      p('If anything above looks wrong, just reply to this email.'));
    return { subject: 'Your GP Jewellers order', html };
  }
  if (type === 'consultation') {
    const html = layout('Your consultation is booked', p(`Hi ${esc(name)},`) +
      p('Thanks for booking a consultation. We\'ll call you at your chosen time to talk through your idea and quote your piece.') +
      rows([['Date', clip(d.date, 40)], ['Time', clip(d.time, 60)], ['Your idea', clip(d.brief, 600)]]) +
      p('Need to change the time? Just reply to this email.'));
    return { subject: 'Your GP Jewellers consultation', html };
  }
  if (type === 'cancel') {
    const html = layout('We\'ve received your request', p(`Hi ${esc(name)},`) +
      p('Thanks for getting in touch. We\'ve received your request and will get back to you shortly.') +
      rows([['Request', clip(d.service, 80)], ['Your message', clip(d.message, 600)]]));
    return { subject: 'We received your request — GP Jewellers', html };
  }
  if (type === 'order_close') {
    const html = layout('Your order is almost ready', p(`Hi ${esc(name)},`) +
      p('Good news — your order is nearly finished and will be with you soon.') +
      rows([['Item', clip(d.service, 160)], ['Total', clip(d.price, 30)]]) +
      p('We\'ll be in touch with delivery or collection details. Any questions, just reply to this email.'));
    return { subject: 'Your GP Jewellers order is almost ready', html };
  }
  if (type === 'announcement') {
    const subject = clip(d.subject, 120) || 'News from GP Jewellers';
    const msg = esc(clip(d.message, 5000)).replace(/\n/g, '<br>');
    const html = layout(subject, p(`Hi ${esc(name)},`) + p(msg));
    return { subject, html };
  }
  return null;
}

const json = (code, obj) => ({ statusCode: code, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  if (!process.env.RESEND_API_KEY) return json(500, { error: 'Email is not set up yet (RESEND_API_KEY missing in Netlify).' });

  let d;
  try { d = JSON.parse(event.body || '{}'); } catch (e) { return json(400, { error: 'Bad request' }); }

  const type = String(d.type || '');
  const ip = (event.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';

  // the two admin-only emails need the admin password (set as ADMIN_PASSWORD in Netlify)
  if (type === 'announcement' || type === 'order_close') {
    if (!process.env.ADMIN_PASSWORD || d.adminKey !== process.env.ADMIN_PASSWORD) return json(401, { error: 'Not allowed' });
  } else if (limited(ip, 6, 10 * 60 * 1000)) {
    return json(429, { error: 'Too many emails — please try again later.' });
  }

  const to = clip(d.to, 120);
  if (!okEmail(to)) return json(400, { error: 'Invalid email address' });

  const mail = build(type, d);
  if (!mail) return json(400, { error: 'Unknown email type' });

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject: mail.subject, html: mail.html, text: toText(mail.html) })
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) return json(502, { error: (out && out.message) || 'Email failed to send' });
  return json(200, { ok: true, id: out.id });
};
