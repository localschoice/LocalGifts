/**
 * lib/email.payout.js
 *
 * Review #22 / #39 - "Your payout has been sent" email (to the business), built
 * from the approved mock: hero photo, a short thank-you, a card with the payout
 * amount and the date it was sent, and a "View payout" button.
 */
import { modernEmailHtml, contentRow, esc, euro, INK, FONT, EMAIL_ASSET_BASE } from './email.modern.js';

export const PAYOUT_HERO_URL = `${EMAIL_ASSET_BASE}/payout.jpg`;
const BANK_ICON_URL = `${EMAIL_ASSET_BASE}/icons/bank.png`;
const TIMEZONE = 'Europe/Amsterdam';

const COPY = {
  en: {
    subject: 'Your payout has been sent',
    heading: 'Your payout has been sent',
    hi: (name) => (name ? `Hi ${name},` : ''),
    body: "We've just sent your payout to your bank account. Thank you for being part of LocalGifts and supporting your local community.",
    amount: 'Payout amount',
    sentOn: (date) => `Sent on ${date}`,
    reference: 'Reference',
    cta: 'View payout',
    locale: 'en-GB',
  },
  nl: {
    subject: 'Je uitbetaling is verzonden',
    heading: 'Je uitbetaling is verzonden',
    hi: (name) => (name ? `Hoi ${name},` : ''),
    body: 'We hebben zojuist je uitbetaling naar je bankrekening verstuurd. Bedankt dat je deel uitmaakt van LocalGifts en je lokale gemeenschap steunt.',
    amount: 'Uitbetalingsbedrag',
    sentOn: (date) => `Verzonden op ${date}`,
    reference: 'Referentie',
    cta: 'Uitbetaling bekijken',
    locale: 'nl-NL',
  },
};

export const payoutSubject = (locale = 'nl') => (COPY[locale] ?? COPY.nl).subject;

const formatSent = (iso, loc) =>
  new Date(iso ?? Date.now()).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIMEZONE });

/**
 * @param {object} p
 * @param {'en'|'nl'} p.locale
 * @param {string|null} p.name
 * @param {number} p.amountCents
 * @param {string|null} p.paidAt     ISO date the payout was marked paid
 * @param {string|null} p.reference
 * @param {string} p.viewUrl
 * @param {string} p.helpUrl
 */
export function buildPayoutHtml(p) {
  const locale = p.locale === 'en' ? 'en' : 'nl';
  const t = COPY[locale];
  const hi = t.hi(esc(p.name));

  return modernEmailHtml({
    locale,
    title: t.heading,
    heroUrl: PAYOUT_HERO_URL,
    bodyHtml:
      contentRow(`
              <h1 class="lg-h1" style="margin:0 0 12px;font-size:26px;line-height:1.2;font-weight:800;color:${INK};">${esc(t.heading)}</h1>
              ${hi ? `<p style="margin:0 0 8px;font-size:16px;line-height:1.5;color:#3d4156;">${hi}</p>` : ''}
              <p style="margin:0;font-size:16px;line-height:1.55;color:#3d4156;">${esc(t.body)}</p>`) +
      `<tr>
            <td class="lg-pad" style="padding:18px 28px 6px;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background:#f2f4f9;border-radius:12px;font-family:${FONT};">
                <tr>
                  <td width="64" valign="middle" align="center" style="padding:16px 0 16px 16px;"><img src="${BANK_ICON_URL}" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border:0;" /></td>
                  <td valign="middle" style="padding:16px 12px;">
                    <div style="font-size:16px;font-weight:700;color:${INK};line-height:1.3;">${esc(t.amount)}</div>
                    <div style="font-size:14px;color:#52566b;line-height:1.5;">${esc(t.sentOn(formatSent(p.paidAt, t.locale)))}</div>
                  </td>
                  <td valign="middle" align="right" style="padding:16px 18px 16px 0;font-size:22px;font-weight:800;color:${INK};white-space:nowrap;">${euro(p.amountCents, p.locale === 'en' ? 'en' : 'nl')}</td>
                </tr>
              </table>
            </td>
          </tr>`,
    ctaLabel: t.cta,
    ctaUrl: p.viewUrl,
    helpUrl: p.helpUrl,
    afterButtonHtml: p.reference ? `${esc(t.reference)}: ${esc(p.reference)}` : '',
  });
}
