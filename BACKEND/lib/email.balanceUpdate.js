/**
 * lib/email.balanceUpdate.js
 *
 * Review #22 / #39 - "You've used €20 of your Gift" email, sent to the
 * recipient (or to the buyer, for a Gift bought for themselves) after a
 * PARTIAL redemption of a Value Gift: the business, how much was used and what
 * is left, with a "View Gift" button.
 */
import { modernEmailHtml, contentRow, esc, euro, euroShort, INK, FONT, EMAIL_ASSET_BASE } from './email.modern.js';

export const BALANCE_HERO_URL = `${EMAIL_ASSET_BASE}/gift-redemption.jpg`;

const COPY = {
  en: {
    subject: (used) => `You've used ${used} of your Gift`,
    heading: (used) => `You've used ${used} of your Gift`,
    body: (business) => `Thanks for visiting ${business || 'us'}! Here's an update on your Gift balance.`,
    amountUsed: 'Amount used',
    remaining: 'Remaining balance',
    cta: 'View Gift',
  },
  nl: {
    subject: (used) => `Je hebt ${used} van je cadeau gebruikt`,
    heading: (used) => `Je hebt ${used} van je cadeau gebruikt`,
    body: (business) => `Bedankt voor je bezoek${business ? ` aan ${business}` : ''}! Hier is een update over het saldo van je cadeau.`,
    amountUsed: 'Gebruikt bedrag',
    remaining: 'Resterend saldo',
    cta: 'Cadeau bekijken',
  },
};

export const balanceUpdateSubject = (usedCents, locale = 'nl') => (COPY[locale] ?? COPY.nl).subject(euroShort(usedCents, locale));

/**
 * @param {object} p
 * @param {'en'|'nl'} p.locale
 * @param {string|null} p.businessName
 * @param {string|null} p.city
 * @param {string|null} p.thumbUrl     photo of the business
 * @param {number} p.usedCents
 * @param {number} p.remainingCents
 * @param {string} p.viewUrl
 * @param {string} p.helpUrl
 */
export function buildBalanceUpdateHtml(p) {
  const locale = p.locale === 'en' ? 'en' : 'nl';
  const t = COPY[locale];

  const thumb = p.thumbUrl
    ? `<td width="96" valign="middle" style="padding:14px 0 14px 14px;"><img src="${esc(p.thumbUrl)}" width="96" height="72" alt="" style="display:block;width:96px;height:72px;object-fit:cover;border-radius:8px;border:0;" /></td>`
    : '';
  const place = [
    p.businessName ? `<div style="font-size:18px;font-weight:700;color:${INK};line-height:1.3;">${esc(p.businessName)}</div>` : '',
    p.city ? `<div style="font-size:16px;color:#3d4156;line-height:1.5;">${esc(p.city)}</div>` : '',
  ].join('');

  const row = (label, value, { strong = false, top = false } = {}) => `
                  <tr>
                    <td style="padding:${strong ? '12px' : '10px'} 0;${top ? 'border-top:1px solid #dfe2ec;' : ''}font-size:16px;color:${strong ? INK : '#52566b'};font-weight:${strong ? '700' : '400'};">${label}</td>
                    <td align="right" style="padding:${strong ? '12px' : '10px'} 0;${top ? 'border-top:1px solid #dfe2ec;' : ''}font-size:16px;color:${INK};font-weight:700;white-space:nowrap;">${value}</td>
                  </tr>`;

  return modernEmailHtml({
    locale,
    title: t.heading(euroShort(p.usedCents, locale)),
    heroUrl: BALANCE_HERO_URL,
    bodyHtml:
      contentRow(`
              <h1 class="lg-h1" style="margin:0 0 12px;font-size:26px;line-height:1.2;font-weight:800;color:${INK};">${esc(t.heading(euroShort(p.usedCents, locale)))}</h1>
              <p style="margin:0;font-size:16px;line-height:1.55;color:#3d4156;">${esc(t.body(p.businessName))}</p>`) +
      `<tr>
            <td class="lg-pad" style="padding:18px 28px 6px;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background:#f2f4f9;border-radius:12px;font-family:${FONT};">
                ${place ? `<tr>${thumb}<td valign="middle" style="padding:14px 16px;">${place}</td></tr>` : ''}
                <tr><td colspan="2" style="padding:${place ? '0' : '8px'} 18px 8px;">
                  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="${place ? 'border-top:1px solid #dfe2ec;' : ''}">${row(t.amountUsed, euro(p.usedCents, locale))}${row(t.remaining, euro(p.remainingCents, locale), { strong: true, top: true })}
                  </table>
                </td></tr>
              </table>
            </td>
          </tr>`,
    ctaLabel: t.cta,
    ctaUrl: p.viewUrl,
    helpUrl: p.helpUrl,
  });
}
