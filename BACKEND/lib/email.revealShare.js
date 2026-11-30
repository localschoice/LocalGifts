/**
 * lib/email.revealShare.js
 *
 * Receive Yourself + optional Gift Reveal (checkout brief 02, 30 Nov 2026): the ONE email the Reveal recipient gets after payment. It links
 * to the Reveal-only page (/reveal-share/<token>?via=email), never to the secure Gift link. Like the Gift invite (email.giftReceived.js)
 * it names the sender, and says nothing about the Gift, its value, QR code or code. The buyer keeps the Gift; the copy says so plainly,
 * so the recipient never expects to redeem it.
 */
import { modernEmailHtml, contentRow, esc, INK, EMAIL_ASSET_BASE } from './email.modern.js';
import { cleanSenderName } from './email.occasion.js';

const HERO_URL = `${EMAIL_ASSET_BASE}/send-you-a-gift.jpg`;

const COPY = {
  nl: {
    subject: (s) => `${s} heeft een Gift Reveal voor je klaargezet.`,
    preheader: 'Er wacht een persoonlijke verrassing op je.',
    eyebrow: 'Een Gift Reveal voor jou',
    headline: 'Er wacht een verrassing op je.',
    hi: (n) => `Hoi ${n},`,
    body: (s) => `${s} heeft iets bijzonders geregeld en wil het je op een persoonlijke manier laten zien. Open de Gift Reveal om te ontdekken wat het is.`,
    cta: 'Bekijk de Gift Reveal',
    micro: (s) => `${s} beheert de Gift zelf. Deze link toont alleen de Gift Reveal.`,
    someone: 'Iemand',
  },
  en: {
    subject: (s) => `${s} has a Gift Reveal for you.`,
    preheader: 'A personal surprise is waiting for you.',
    eyebrow: 'A Gift Reveal for you',
    headline: 'A surprise is waiting for you.',
    hi: (n) => `Hi ${n},`,
    body: (s) => `${s} has arranged something special and wants to show it to you in a personal way. Open the Gift Reveal to find out what it is.`,
    cta: 'View the Gift Reveal',
    micro: (s) => `${s} manages the Gift. This link only shows the Gift Reveal.`,
    someone: 'Someone',
  },
};

/**
 * @param {object} p
 * @param {'nl'|'en'} p.locale
 * @param {string|null} p.senderName     the name on the Gift (sender_name ?? buyer_name); an email address is never shown
 * @param {string|null} p.recipientName  the Reveal recipient's name as typed on Step 3
 * @param {string} p.shareUrl            the Reveal-only link
 * @param {string} p.helpUrl
 * @returns {{ subject: string, html: string, text: string }}
 */
export function buildRevealShareEmail(p) {
  const locale = p.locale === 'en' ? 'en' : 'nl';
  const c = COPY[locale];
  const sender = cleanSenderName(p.senderName) ?? c.someone;
  const name = String(p.recipientName ?? '').trim();
  const html = modernEmailHtml({
    locale,
    title: c.subject(sender),
    preheader: c.preheader,
    heroUrl: HERO_URL,
    bodyHtml: contentRow(`
              <p style="margin:0 0 6px;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;font-weight:700;color:#E8344E;">${esc(c.eyebrow)}</p>
              <h1 class="lg-h1" style="margin:0 0 12px;font-size:26px;line-height:1.2;font-weight:800;color:${INK};">${esc(c.headline)}</h1>
              ${name ? `<p style="margin:0 0 8px;font-size:16px;line-height:1.5;color:#3d4156;">${esc(c.hi(name))}</p>` : ''}
              <p style="margin:0;font-size:16px;line-height:1.55;color:#3d4156;">${esc(c.body(sender))}</p>`),
    ctaLabel: c.cta,
    ctaUrl: p.shareUrl,
    helpUrl: p.helpUrl,
    afterButtonHtml: esc(c.micro(sender)),
  });
  const text = [c.headline, name ? c.hi(name) : '', c.body(sender), `${c.cta}: ${p.shareUrl}`, c.micro(sender)].filter(Boolean).join('\n\n');
  return { subject: c.subject(sender), html, text };
}
