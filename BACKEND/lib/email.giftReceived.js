/**
 * lib/email.giftReceived.js
 *
 * The email a Gift recipient gets before opening: G01 (sent now), G04 (scheduled) and G02 (the one reminder). A2: it may say who it is
 * from and the occasion, and nothing about the Gift itself. So this builder takes no business, amount, title, picture or message at
 * all: what it is never given, it cannot leak. The copy comes only from the client's occasion file (lib/email.occasion.js); the hero is
 * the existing wrapped-gift photo.
 */
import { modernEmailHtml, contentRow, esc, INK, EMAIL_ASSET_BASE } from './email.modern.js';
import { resolveOccasionCopy } from './email.occasion.js';

export const GIFT_RECEIVED_HERO_URL = `${EMAIL_ASSET_BASE}/send-you-a-gift.jpg`;

const GREETING = {
  en: (name) => (name ? `Hi ${name},` : ''),
  nl: (name) => (name ? `Hoi ${name},` : ''),
};

/**
 * @param {object} p
 * @param {'first'|'reminder'} p.phase
 * @param {string|null} p.occasion     the occasion saved at checkout
 * @param {'en'|'nl'} p.locale
 * @param {string|null} p.senderName   shown only if it is a real name; see cleanSenderName
 * @param {string|null} p.recipientName
 * @param {string} p.revealUrl
 * @param {string} p.helpUrl
 * @returns {{subject: string, preheader: string, html: string, text: string, occasionId: string}}
 */
export function buildGiftInviteEmail(p) {
  const locale = p.locale === 'en' ? 'en' : 'nl';
  const { copy, occasionId } = resolveOccasionCopy({ phase: p.phase, occasion: p.occasion, locale, senderName: p.senderName });
  const name = String(p.recipientName ?? '').trim();
  const hi = GREETING[locale](esc(name));

  const html = modernEmailHtml({
    locale,
    title: copy.subject,
    preheader: copy.preheader,
    heroUrl: GIFT_RECEIVED_HERO_URL,
    bodyHtml: contentRow(`
              <p style="margin:0 0 6px;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;font-weight:700;color:#E8344E;">${esc(copy.eyebrow)}</p>
              <h1 class="lg-h1" style="margin:0 0 12px;font-size:26px;line-height:1.2;font-weight:800;color:${INK};">${esc(copy.headline)}</h1>
              ${hi ? `<p style="margin:0 0 8px;font-size:16px;line-height:1.5;color:#3d4156;">${hi}</p>` : ''}
              <p style="margin:0;font-size:16px;line-height:1.55;color:#3d4156;">${esc(copy.body)}</p>`),
    ctaLabel: copy.cta,
    ctaUrl: p.revealUrl,
    helpUrl: p.helpUrl,
    afterButtonHtml: esc(copy.microcopy),
  });

  const text = [copy.headline, GREETING[locale](name), copy.body, `${copy.cta}: ${p.revealUrl}`, copy.microcopy].filter(Boolean).join('\n\n');
  return { subject: copy.subject, preheader: copy.preheader, html, text, occasionId };
}
