/**
 * lib/email.purchaseConfirmed.js
 *
 * Review #22 / #39 - "Your purchase is confirmed" email (buyer receipt), built
 * from the approved mock: LOCAL GIFTS header, a hero photo, a short thank-you,
 * a small summary box (gift amount, Gift Card, optional video, total paid), a single
 * "View order" button and a quiet footer.
 *
 * Email-safe on purpose: one centred 560px table, inline styles only, no
 * background images (so Outlook and Gmail render it the same), and a bulletproof
 * button. The hero image is a normal <img> (1120px wide for sharp retina
 * rendering at 560px) hosted in the public Supabase bucket.
 */

import { modernEmailHtml, contentRow, esc, euro, euroShort, INK, FONT, EMAIL_ASSET_BASE } from './email.modern.js';

export const PURCHASE_HERO_URL = `${EMAIL_ASSET_BASE}/purchase-confirmed.jpg`;

const COPY = {
  en: {
    subject: (title) => `Your purchase is confirmed — ${title}`,
    heading: 'Your purchase is confirmed',
    greeting: (name) => (name ? `Hi ${name},` : ''),
    thanks: (what, business) =>
      `Thank you! You've just purchased ${what}${business ? ` for ${business}` : ''}. A great choice to support a local business.`,
    giftValue: (euros) => `a ${euros} Gift`,
    giftOffer: (title) => `“${title}”`,
    sentTo: (recipient) => `It has been sent to <strong>${recipient}</strong>.`,
    scheduledOn: (recipient, date) => `It will be delivered to <strong>${recipient}</strong> on <strong>${date}</strong>.`,
    forYou: 'It is ready for you to use in your account.',
    giftAmount: 'Gift amount',
    giftCredit: 'Gift · Choice',
    classicCard: 'Gift service',
    wrappedCard: 'Gift service',
    cardFeeHint: 'Incl. unique QR code, digital Gift management & Gift Reveal.',
    videoFee: 'Gift service – video',
    shareTitle: 'Share your Gift Reveal',
    shareBody: 'Let others discover what you have arranged. This link only shows the Gift Reveal: never the QR code or the Gift code.',
    shareCta: 'Open the Gift Reveal link',
    receiptTitle: 'Receipt code',
    receiptBody: 'The recipient needs this code to open the Gift. Send it separately, not in the same message as the Gift link.',
    totalPaid: 'Total paid',
    reference: 'Reference',
    viewOrder: 'View order',
    footer: 'Help &amp; contact',
  },
  nl: {
    subject: (title) => `Je aankoop is bevestigd — ${title}`,
    heading: 'Je aankoop is bevestigd',
    greeting: (name) => (name ? `Hoi ${name},` : ''),
    thanks: (what, business) =>
      `Bedankt! Je hebt zojuist ${what} gekocht${business ? ` bij ${business}` : ''}. Een mooie keuze om een lokale ondernemer te steunen.`,
    giftValue: (euros) => `een cadeau van ${euros}`,
    giftOffer: (title) => `“${title}”`,
    sentTo: (recipient) => `Het is verstuurd naar <strong>${recipient}</strong>.`,
    scheduledOn: (recipient, date) => `Het wordt op <strong>${date}</strong> bezorgd bij <strong>${recipient}</strong>.`,
    forYou: 'Het staat klaar om te gebruiken in je account.',
    giftAmount: 'Cadeaubedrag',
    giftCredit: 'Gift · Zelf kiezen',
    classicCard: 'Gift service',
    wrappedCard: 'Gift service',
    cardFeeHint: 'Incl. unieke QR-code, digitaal Gift-beheer & Gift Reveal.',
    videoFee: 'Gift service – video',
    shareTitle: 'Deel je Gift Reveal',
    shareBody: 'Laat anderen ontdekken wat je hebt geregeld. Deze link toont alleen de Gift Reveal: nooit de QR-code of de Gift-code.',
    shareCta: 'Open de Gift Reveal-link',
    receiptTitle: 'Ontvangstcode',
    receiptBody: 'De ontvanger heeft deze code nodig om het cadeau te openen. Stuur hem apart, niet in hetzelfde bericht als de cadeaulink.',
    totalPaid: 'Totaal betaald',
    reference: 'Referentie',
    viewOrder: 'Bestelling bekijken',
    footer: 'Hulp &amp; contact',
  },
};



export const purchaseConfirmedSubject = (title, locale = 'nl') => (COPY[locale] ?? COPY.nl).subject(title);

/**
 * @param {object} p
 * @param {string} p.locale 'en' | 'nl'
 * @param {string|null} p.buyerName
 * @param {string} p.giftTitle
 * @param {boolean} p.isValueGift   true -> "a €50 Gift", false -> "“Dinner for Two”"
 * @param {number|null} p.valueCents  face value of a Value gift
 * @param {string|null} p.businessName
 * @param {boolean} p.isGift        bought for someone else
 * @param {string|null} p.recipientName
 * @param {string|null} p.deliveryLine  already-localised "sent to / delivered on" sentence (optional)
 * @param {number} p.giftAmountCents
 * @param {number} p.serviceFeeCents   the fixed card fee (Classic/Wrapped Giftcard)
 * @param {'classic'|'wrapped'} [p.cardStyle]
 * @param {number} p.videoFeeCents
 * @param {number} p.totalCents
 * @param {string|null} p.reference
 * @param {string} p.viewOrderUrl
 * @param {string|null} [p.revealShareUrl]  Self Receive + Gift Reveal: the Reveal-only share link (23 Nov 2026), never the Gift link itself
 * @param {string} p.helpUrl
 * @param {string|null} [p.receiptCode]  Gift security (7 Dec 2026): the six-digit Receipt code of a shared Gift (guest buyers only)
 */
export function buildPurchaseConfirmedHtml(p) {
  const t = COPY[p.locale] ?? COPY.nl;
  const lang = p.locale === 'en' ? 'en' : 'nl';
  const what = p.isValueGift && p.valueCents != null ? t.giftValue(euroShort(p.valueCents, lang)) : t.giftOffer(esc(p.giftTitle));
  const greeting = t.greeting(esc(p.buyerName));

  const row = (label, value, { strong = false, top = false } = {}) => `
          <tr>
            <td style="padding:${strong ? '14px' : '8px'} 0 ${strong ? '2px' : '8px'};${top ? 'border-top:1px solid #dfe2ec;' : ''}font-size:${strong ? '16px' : '15px'};color:${strong ? INK : '#52566b'};font-weight:${strong ? '700' : '400'};">${label}</td>
            <td align="right" style="padding:${strong ? '14px' : '8px'} 0 ${strong ? '2px' : '8px'};${top ? 'border-top:1px solid #dfe2ec;' : ''}font-size:${strong ? '18px' : '15px'};color:${INK};font-weight:700;white-space:nowrap;">${value}</td>
          </tr>`;

  const rows = [
    row(t.giftAmount, euro(p.giftAmountCents, lang)),
    // 23 Nov 2026: the one fixed fee is the Gift Service (EUR 1.99 on every purchase).
    p.serviceFeeCents > 0 ? row(p.cardStyle === 'wrapped' ? t.wrappedCard : t.classicCard, euro(p.serviceFeeCents, lang)) + `
          <tr><td colspan="2" style="padding:0 0 8px;font-size:12px;line-height:1.4;color:#7b8096;">${esc(t.cardFeeHint)}</td></tr>` : '',
    p.videoFeeCents > 0 ? row(t.videoFee, euro(p.videoFeeCents, lang)) : '',
    row(t.totalPaid, euro(p.totalCents, lang), { strong: true, top: true }),
  ].join('');

  const deliveryLine = p.deliveryLine ?? (p.isGift ? '' : t.forYou);

  return modernEmailHtml({
    locale: lang,
    title: t.heading,
    heroUrl: PURCHASE_HERO_URL,
    bodyHtml:
      contentRow(`
              <h1 class="lg-h1" style="margin:0 0 12px;font-size:26px;line-height:1.2;font-weight:800;color:${INK};">${esc(t.heading)}</h1>
              ${greeting ? `<p style="margin:0 0 8px;font-size:16px;line-height:1.5;color:#3d4156;">${greeting}</p>` : ''}
              <p style="margin:0;font-size:16px;line-height:1.55;color:#3d4156;">${t.thanks(what, esc(p.businessName))}${deliveryLine ? ` ${deliveryLine}` : ''}</p>${p.revealShareUrl ? `
              <p style="margin:16px 0 4px;font-size:16px;font-weight:700;color:${INK};">${esc(t.shareTitle)}</p>
              <p style="margin:0 0 6px;font-size:14px;line-height:1.5;color:#52566b;">${esc(t.shareBody)}</p>
              <p style="margin:0;font-size:14px;"><a href="${esc(p.revealShareUrl)}" style="color:#d4001e;font-weight:700;">${esc(t.shareCta)}</a></p>` : ''}${/^\d{6}$/.test(p.receiptCode ?? '') ? `
              <p style="margin:16px 0 4px;font-size:16px;font-weight:700;color:${INK};">${esc(t.receiptTitle)}</p>
              <p data-receipt-code style="margin:0 0 6px;font-size:28px;font-weight:800;letter-spacing:6px;color:${INK};">${p.receiptCode.slice(0, 3)} ${p.receiptCode.slice(3)}</p>
              <p style="margin:0;font-size:14px;line-height:1.5;color:#52566b;">${esc(t.receiptBody)}</p>` : ''}`) +
      `<tr>
            <td class="lg-pad" style="padding:18px 28px 6px;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background:#f2f4f9;border-radius:12px;font-family:${FONT};">
                <tr><td style="padding:10px 18px 14px;">
                  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">${rows}
                  </table>
                </td></tr>
              </table>
            </td>
          </tr>`,
    ctaLabel: t.viewOrder,
    ctaUrl: p.viewOrderUrl,
    helpUrl: p.helpUrl,
    afterButtonHtml: p.reference ? `${esc(t.reference)}: ${esc(p.reference)}` : '',
  });
}
