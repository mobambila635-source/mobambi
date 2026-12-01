/* Clean Smiles by Ari — client confirmation emails (Google Apps Script)
 *
 * DEPLOY:
 * 1. script.google.com → open your existing project (or New Project) → paste this
 *    whole file in, replacing Code.gs
 * 2. Deploy → Manage deployments → edit the existing Web app deployment → New version
 *    (keeps the same /exec URL, so GAS_URL in index.html doesn't need to change)
 *      Execute as: Me
 *      Who has access: Anyone
 *
 * index.html calls this with: ?to=&name=&service=&date=&time=&isPreBook=&isPkg=&customMsg=
 * for THREE flows, no extra wiring needed on the site side:
 *   - normal paid booking          (isPreBook=0)
 *   - admin "pre-book" a client    (isPreBook=1)
 *   - cancel/reschedule request    (customMsg set → sends the short version instead)
 *
 * Matches the plain, unbranded format Ari already sends (see her screenshots) —
 * no logo/colour wrapper, just bold section headers. It also detects returning
 * clients itself by counting past bookings for that email in Firebase, and swaps
 * in the "second/third/etc appointment" wording automatically — nothing extra
 * needs to be sent from the site for that.
 */

var FB = 'https://zpvisuals2-da861-default-rtdb.firebaseio.com/cleansmilesbyari';
var SALON_NAME = 'Maison Diamond Salon';
var SALON_ADDRESS_LINES = ['542 Mansfield Road', 'Sherwood', 'Nottingham', 'NG5 2FR'];
var ORDINAL_WORDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

function doGet(e) {
  try {
    var p = e.parameter;
    var to = p.to;
    if (!to) return ContentService.createTextOutput('missing to');

    var service = p.service || 'Appointment';
    var date = p.date || 'To be confirmed';
    var time = p.time || 'To be confirmed';
    var isPreBook = p.isPreBook === '1';
    var isPkg = p.isPkg === '1';
    var customMsg = p.customMsg || '';

    var subject, body;
    if (customMsg) {
      subject = service + ' — CleanSmilesByAri';
      body = buildSimpleEmail(customMsg);
    } else {
      var visitNum = getVisitNumber(to);
      subject = service + ' Appointment — Confirmed';
      body = buildBookingEmail(service, date, time, isPreBook, isPkg, visitNum);
    }

    MailApp.sendEmail({ to: to, subject: subject, htmlBody: body });
    return ContentService.createTextOutput('OK');
  } catch (err) {
    return ContentService.createTextOutput('error: ' + err.message);
  }
}

function ordinalWord(n) {
  if (n >= 1 && n <= 10) return ORDINAL_WORDS[n - 1];
  var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function extractDuration(service) {
  var m = service.match(/(\d+)\s*Minute/i);
  return m ? m[1] + '-minute' : '';
}

function getVisitNumber(email) {
  try {
    var url = FB + '/bookings.json?orderBy=' + encodeURIComponent('"email"') + '&equalTo=' + encodeURIComponent('"' + email + '"');
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    var data = JSON.parse(res.getContentText() || '{}');
    var count = data ? Object.keys(data).length : 0;
    return count > 0 ? count : 1;
  } catch (err) {
    return 1;
  }
}

function buildSimpleEmail(msg) {
  return (
    '<p>Dear Client,</p>' +
    '<p>' + String(msg).replace(/\n/g, '<br>') + '</p>' +
    '<p>Kind regards,<br>Ari<br>CleanSmilesByAri</p>'
  );
}

function buildBookingEmail(service, date, time, isPreBook, isPkg, visitNum) {
  var returning = visitNum >= 2;
  var ord = ordinalWord(visitNum);
  var duration = extractDuration(service);

  var intro;
  if (isPreBook) {
    intro = returning
      ? 'Ari has booked you in again — thank you for continuing your whitening journey with CleanSmilesByAri. We\'re looking forward to seeing you for your ' + ord + ' appointment with us.'
      : 'Ari has booked you in for your upcoming appointment with CleanSmilesByAri. Here are your appointment details:';
  } else if (isPkg) {
    intro = returning
      ? 'Thank you so much for booking your package with CleanSmilesByAri again. We absolutely love welcoming our returning clients back, and we\'re looking forward to seeing you for your ' + ord + ' appointment with us.'
      : 'Thank you so much for booking your package with CleanSmilesByAri. We\'re looking forward to seeing you for your first session.';
  } else {
    intro = returning
      ? 'Thank you so much for booking with CleanSmilesByAri again. We absolutely love welcoming our returning clients back, and we\'re looking forward to seeing you for your ' + ord + ' appointment with us.'
      : 'Thank you so much for booking with CleanSmilesByAri. We\'re looking forward to seeing you for your appointment.';
  }

  var contextParagraph = returning
    ? '<p>As this is your ' + ord + ' whitening appointment with us, your session will continue to build on your previous results. Every client\'s teeth respond differently depending on their natural tooth shade, lifestyle, staining and enamel, so results and the number of shades lifted can vary.</p>'
    : '';

  var closing = returning
    ? 'Thank you again for choosing CleanSmilesByAri for your ' + ord + ' session. Returning clients mean so much to us, and we can\'t wait to welcome you back.'
    : 'Thank you again for choosing CleanSmilesByAri. We can\'t wait to welcome you.';

  var addressHtml = SALON_ADDRESS_LINES.join('<br>');

  return (
    '<p>Dear Client,</p>' +
    '<p>' + intro + '</p>' +

    '<p><b>Your Appointment Details</b><br>' +
    'Service: ' + service + '<br>' +
    'Date: ' + date + '<br>' +
    'Time: ' + time + '</p>' +

    '<p><b>Salon Address</b><br>' +
    SALON_NAME + '<br>' + addressHtml + '</p>' +

    contextParagraph +

    '<p><b>Before Your Appointment</b><br>' +
    'For the best experience, we recommend:</p>' +
    '<ul>' +
      '<li>Brushing and flossing your teeth as normal before attending.</li>' +
      '<li>Avoiding heavily staining foods and drinks immediately before your appointment where possible, such as coffee, tea, red wine and dark sauces.</li>' +
      '<li>Eating beforehand if needed, as you may want to avoid food and drinks for a short period after your session.</li>' +
      '<li>Letting us know before treatment if you have experienced any new dental concerns, pain, sensitivity, gum irritation or dental work since your previous appointment.</li>' +
      '<li>Arriving on time so you can receive your full ' + (duration ? duration + ' ' : '') + 'treatment.</li>' +
    '</ul>' +

    '<p><b>During Your Whitening Session</b></p>' +
    '<p>Cosmetic teeth whitening is designed to help lift staining and brighten the appearance of your natural teeth. During your appointment, your gums will be protected before the whitening product is applied, and your session will be completed in stages so that your comfort and progress can be monitored throughout.</p>' +
    '<p>Some clients may experience temporary sensitivity during or after whitening. This can vary from person to person and usually settles following treatment.</p>' +
    '<p>Please also remember that whitening works on <b>natural tooth structure</b>. Existing crowns, veneers, composite bonding, fillings and other restorations will not whiten in the same way as natural teeth.</p>' +

    '<p><b>Aftercare</b></p>' +
    '<p>The first <b>24–48 hours</b> following whitening are important for maintaining your results. We recommend avoiding or limiting strongly coloured foods and drinks such as:</p>' +
    '<ul>' +
      '<li>Coffee and tea</li>' +
      '<li>Red wine</li>' +
      '<li>Cola and dark fizzy drinks</li>' +
      '<li>Curry and heavily coloured sauces</li>' +
      '<li>Tomato-based sauces</li>' +
      '<li>Berries and other deeply pigmented foods</li>' +
      '<li>Smoking or vaping where possible</li>' +
    '</ul>' +
    '<p>A good rule to follow is that if something could strongly stain a white T-shirt, it may also contribute to staining your teeth shortly after whitening.</p>' +
    '<p>Drink plenty of water and continue maintaining good oral hygiene. If you experience sensitivity afterwards, try to avoid extremely hot or cold foods and drinks until it settles.</p>' +
    '<p>Your results can be maintained for longer with regular brushing, good dental hygiene and reducing frequent exposure to staining foods, drinks and smoking.</p>' +

    '<p>As always, if you have any questions before your appointment, please feel free to get in touch. We want you to feel completely comfortable and informed throughout your whitening journey with us.</p>' +
    '<p>' + closing + '</p>' +

    '<p>Kind regards,<br>Ari<br>CleanSmilesByAri</p>'
  );
}
