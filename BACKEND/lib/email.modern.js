/**
 * lib/email.modern.js
 *
 * Review #22 / #39 - the shared shell of the new transactional email design:
 * "LOCAL GIFTS" header, hero photo, content, one red button, quiet footer.
 * Each email (purchase confirmed, gift received, ...) only supplies its own
 * content and calls this.
 *
 * Email-safe on purpose: one centred 560px table, inline styles only, no
 * background images (renders the same in Gmail, Apple Mail and Outlook), and a
 * bulletproof button (VML fallback for Outlook desktop).
 */

export const BRAND_RED = '#E8344E';
export const INK = '#1B1F3B';
export const FONT = "'Helvetica Neue',Helvetica,Arial,sans-serif";

/** Public bucket the email images live in (uploaded with the Supabase CLI). */
export const EMAIL_ASSET_BASE =
  'https://slcihhzhwbodncrxnohi.supabase.co/storage/v1/object/public/location-images/email';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// A2: a Dutch email writes €12,50.
export const euro = (cents, locale = 'en') => {
  const amount = (Number(cents ?? 0) / 100).toFixed(2);
  return `€${locale === 'nl' ? amount.replace('.', ',') : amount}`;
};
// whole amounts read nicer in a sentence: "€50 Gift", not "€50.00 Gift"
export const euroShort = (cents, locale = 'en') => (Number(cents) % 100 === 0 ? `€${Number(cents) / 100}` : euro(cents, locale));

const FOOTER = {
  en: { help: 'Help &amp; contact' },
  nl: { help: 'Hulp &amp; contact' },
};

/**
 * @param {object} o
 * @param {'en'|'nl'} o.locale
 * @param {string} o.title            <title> / preview text
 * @param {string} o.heroUrl          public image URL (1120px wide for sharp retina rendering)
 * @param {string} o.bodyHtml         the content between the hero and the button (already escaped HTML)
 * @param {string} o.ctaLabel
 * @param {string} o.ctaUrl
 * @param {string} o.helpUrl
 * @param {string} [o.afterButtonHtml] small grey line under the button (e.g. a reference)
 * @param {string} [o.preheader]      the inbox preview line; hidden in the email itself
 * @param {boolean} [o.showWordmark=true] the "LOCAL GIFTS" text above the photo (hidden when the photo already carries the logo)
 * The button is optional: without `ctaUrl` / `ctaLabel` no button is rendered.
 */
export function modernEmailHtml({ locale, title, heroUrl, bodyHtml, ctaLabel, ctaUrl, helpUrl, afterButtonHtml = '', showWordmark = true, preheader = '' }) {
  const f = FOOTER[locale] ?? FOOTER.nl;
  return /* html */ `<!DOCTYPE html>
<html lang="${locale === 'en' ? 'en' : 'nl'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <title>${esc(title)}</title>
  <style>
    @media only screen and (max-width: 600px) {
      .lg-wrap { width: 100% !important; }
      .lg-pad { padding-left: 20px !important; padding-right: 20px !important; }
      .lg-h1 { font-size: 24px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f4f5f9;-webkit-text-size-adjust:100%;">
  ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;font-size:1px;line-height:1px;color:#f4f5f9;">${esc(preheader)}</div>` : ''}
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background:#f4f5f9;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" class="lg-wrap" width="560" border="0" cellspacing="0" cellpadding="0" style="width:560px;max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">
          ${showWordmark ? `<tr>
            <td align="center" style="padding:22px 24px 18px;font-family:${FONT};font-size:13px;font-weight:700;letter-spacing:4px;color:${INK};">LOCAL GIFTS</td>
          </tr>` : ''}
          <tr>
            <td style="padding:${showWordmark ? '0' : '20px'} 20px 0;">
              <img src="${esc(heroUrl)}" width="520" alt="" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:12px;" />
            </td>
          </tr>
          ${bodyHtml}
          ${ctaUrl && ctaLabel ? `<tr>
            <td class="lg-pad" align="center" style="padding:20px 28px 8px;">
              <!--[if mso]>
              <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${esc(ctaUrl)}" style="height:52px;v-text-anchor:middle;width:504px;" arcsize="30%" stroke="f" fillcolor="${BRAND_RED}">
                <w:anchorlock/><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:17px;font-weight:bold;">${esc(ctaLabel)}</center>
              </v:roundrect>
              <![endif]-->
              <!--[if !mso]><!-- -->
              <a href="${esc(ctaUrl)}" style="display:block;background:${BRAND_RED};color:#ffffff;text-decoration:none;text-align:center;padding:16px 24px;border-radius:14px;font-family:${FONT};font-size:17px;font-weight:700;">${esc(ctaLabel)}</a>
              <!--<![endif]-->
            </td>
          </tr>` : ''}
          ${afterButtonHtml ? `<tr><td align="center" style="padding:6px 28px 0;font-family:${FONT};font-size:12px;color:#9096aa;">${afterButtonHtml}</td></tr>` : ''}
          <tr>
            <td align="center" style="padding:14px 28px 24px;font-family:${FONT};font-size:13px;color:#7b8096;">
              <a href="https://localgifts.nl" style="color:#7b8096;text-decoration:none;">LocalGifts.nl</a> &nbsp;·&nbsp; <a href="${esc(helpUrl)}" style="color:#7b8096;text-decoration:none;">${f.help}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** A padded content row (heading + paragraphs). */
export const contentRow = (innerHtml) =>
  `<tr><td class="lg-pad" style="padding:26px 28px 8px;font-family:${FONT};">${innerHtml}</td></tr>`;
