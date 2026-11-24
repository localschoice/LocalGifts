/**
 * lib/email.templates.js
 *
 * Template strings and HTML builder for the pass confirmation email.
 * Kept separate from the transport logic so templates can be updated
 * without touching the sending infrastructure.
 */

// ─── i18n ─────────────────────────────────────────────────────────────────────

const COPY = {
  en: {
    subject: (passType) => `Your Locals Choice ${passType} Pass is Ready`,
    greeting: (name) => `Hi ${name},`,
    intro: 'Your pass is confirmed and active. Show the QR code below at any participating venue.',
    passLabel: 'Pass type',
    expiresLabel: 'Valid until',
    myPassCta: 'View My Pass',
    myPassNote: 'The link above is private — only share it with yourself.',
    qrNote: '📱 Show this QR code at the venue entrance.',
    footer: 'Thanks for choosing Locals Choice.',
  },
  nl: {
    subject: (passType) => `Jouw Locals Choice ${passType} pas is klaar`,
    greeting: (name) => `Hoi ${name},`,
    intro: 'Jouw pas is bevestigd en actief. Laat de QR-code hieronder zien bij een deelnemend evenement.',
    passLabel: 'Pas type',
    expiresLabel: 'Geldig tot',
    myPassCta: 'Bekijk mijn pas',
    myPassNote: 'De bovenstaande link is privé — deel hem alleen met jezelf.',
    qrNote: '📱 Laat deze QR-code zien bij de ingang van het evenement.',
    footer: 'Bedankt voor het kiezen van Locals Choice.',
  },
};

// ─── Pass type display labels ─────────────────────────────────────────────────

const PASS_TYPE_LABELS = {
  '3days':   '3 Days',
  '3weeks':  '3 Weeks',
  '3months': '3 Months',
  '1year':   '1 Year',
};

// ─── HTML builder ─────────────────────────────────────────────────────────────

/**
 * Builds the full HTML email string for a pass confirmation.
 *
 * @param {object} opts
 * @param {string} opts.name            - Customer's first name
 * @param {string} opts.pass_type       - '3days' | '3weeks' | '3months'
 * @param {string} opts.formattedExpiry - Pre-formatted expiry string, e.g. "05 Jun 2026"
 * @param {string} opts.myPassUrl       - Private My Pass URL (APP_URL + /pass/ + secure_token)
 * @param {'en'|'nl'} opts.locale
 * @returns {string} Full HTML document
 */
export function buildPassConfirmationHtml({ name, pass_type, formattedExpiry, myPassUrl, qrDataUrl, locale }) {
  const c = COPY[locale] || COPY.nl;
  const passLabel = PASS_TYPE_LABELS[pass_type] || pass_type;

  return /* html */ `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${c.subject(passLabel)}</title>
  <style>
    body        { margin: 0; padding: 0; background: #f4f4f5; font-family: 'Helvetica Neue', Arial, sans-serif; color: #18181b; }
    .wrapper    { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 12px rgba(0,0,0,.08); }
    .header     { background: linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%); padding: 36px 40px; text-align: center; }
    .header h1  { margin: 0; color: #ffffff; font-size: 22px; letter-spacing: 0.5px; }
    .header p   { margin: 6px 0 0; color: #a1a1aa; font-size: 13px; }
    .body       { padding: 36px 40px; }
    .greeting   { font-size: 18px; font-weight: 600; margin: 0 0 12px; }
    .intro      { font-size: 15px; color: #52525b; line-height: 1.6; margin: 0 0 28px; }
    .meta-table { width: 100%; border-collapse: collapse; margin: 0 0 28px; }
    .meta-table td { padding: 10px 14px; font-size: 14px; border-bottom: 1px solid #f4f4f5; }
    .meta-table td:first-child { color: #71717a; width: 40%; }
    .meta-table td:last-child  { font-weight: 600; }
    .btn-wrap   { text-align: center; margin: 0 0 28px; }
    .btn        { display: inline-block; padding: 13px 32px; background: #0f3460; color: #ffffff !important; text-decoration: none; border-radius: 8px; font-size: 15px; font-weight: 600; letter-spacing: 0.3px; }
    .private-note { font-size: 12px; color: #a1a1aa; text-align: center; margin: -18px 0 28px; }
    .qr-wrap    { text-align: center; margin: 0 0 24px; }
    .qr-wrap img { width: 200px; height: 200px; border-radius: 8px; border: 1px solid #e4e4e7; }
    .qr-note    { text-align: center; font-size: 13px; color: #52525b; margin: 0 0 28px; }
    .divider    { border: none; border-top: 1px solid #f4f4f5; margin: 0 0 24px; }
    .footer     { text-align: center; font-size: 12px; color: #a1a1aa; padding: 0 40px 32px; }
  </style>
</head>
<body>
  <div class="wrapper">
    <!-- Header -->
    <div class="header">
      <h1>Locals Choice</h1>
      <p>Pass Confirmation</p>
    </div>

    <!-- Body -->
    <div class="body">
      <p class="greeting">${c.greeting(name)}</p>
      <p class="intro">${c.intro}</p>

      <!-- Pass meta -->
      <table class="meta-table">
        <tr>
          <td>${c.passLabel}</td>
          <td>${passLabel}</td>
        </tr>
        <tr>
          <td>${c.expiresLabel}</td>
          <td>${formattedExpiry}</td>
        </tr>
      </table>

      <!-- My Pass CTA -->
      <div class="btn-wrap">
        <a href="${myPassUrl}" class="btn">${c.myPassCta}</a>
      </div>
      <p class="private-note">${c.myPassNote}</p>

      <hr class="divider" />

      <!-- QR Code -->
      <div class="qr-wrap">
        <img src="${qrDataUrl}" alt="Your Locals Choice QR Code" />
      </div>
      <p class="qr-note">${c.qrNote}</p>
    </div>

    <!-- Footer -->
    <div class="footer">
      <p>${c.footer}</p>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Returns the translated email subject line.
 *
 * @param {string} pass_type
 * @param {'en'|'nl'} locale
 * @returns {string}
 */
export function buildSubject(pass_type, locale) {
  const c = COPY[locale] || COPY.nl;
  const passLabel = PASS_TYPE_LABELS[pass_type] || pass_type;
  return c.subject(passLabel);
}
