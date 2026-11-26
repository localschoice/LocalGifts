/**
 * Fixed sample data for the public demo Gift Reveal (/demo-reveal, client request 25 Nov 2026). Static on purpose: the demo needs no
 * token, account or backend, so it also plays when the API is down. Every shape matches what the real Reveal components receive:
 *   - DEMO_OCCASION = the universal occasion ("Universeel" / "Any occasion") exactly as the backend's own fallback snapshot
 *     (BACKEND/services/lg.revealOccasion.service.js FALLBACK_SNAPSHOT, copy from migrations 219/220).
 *   - demoTeaser() = the teaser shape GiftRevealPreview reads; the card is the occasion's own default card (#24, frontFromOccasion /
 *     backFromOccasion), the same texts checkout uses when the buyer changes nothing.
 *   - demoVoucherCard() = a preview voucher (lib/voucher/model fromGiftPreview): no Gift code, no QR code, no expiry, no Gift ID.
 * The sample business and Gift do not exist and nothing here can be bought, claimed or redeemed.
 */
import { fromGiftPreview } from '@/lib/voucher/model';
import { backFromOccasion, frontFromOccasion, DEFAULT_EMOJI } from '@/lib/reveal/cardCopy';

export const DEMO_OCCASION = Object.freeze({
  key: 'occasion.general',
  name: { nl: 'Universeel', en: 'Any occasion' },
  icon_asset: '00_general.svg',
  icon_background: '#FFF3F2',
  copy: {
    nl: { overline: 'IETS PERSOONLIJKS', headline_black: 'Er wacht iets', headline_accent: 'leuks op je', preview_label: 'SPECIAAL VOOR JOU', preview_text: 'Een klein gebaar. Met aandacht.', icon_alt: 'Hartje' },
    en: { overline: 'SOMETHING PERSONAL', headline_black: 'Something lovely', headline_accent: 'is waiting for you', preview_label: 'JUST FOR YOU', preview_text: 'A little gesture. Made with care.', icon_alt: 'Heart' },
  },
});

/** The sample Surprise Gift. The photo is an existing local brand-page image (surprise breakfast). */
export const DEMO_GIFT = Object.freeze({
  type: 'offer',
  title_nl: 'Ontbijt voor twee',
  title_en: 'Breakfast for two',
  business_name: { nl: 'Jouw lokale zaak', en: 'Your local business' },
  city: 'Haarlem',
  reference_value_cents: 3500,
  image_url: '/brand-pages/01/02_Verrassingsontbijt.webp',
});

const loc = (locale) => (locale === 'en' ? 'en' : 'nl');

/** @param {'nl'|'en'} locale @param {string} senderName the sample sender (brand.demo.sender) */
export function demoTeaser(locale, senderName) {
  const l = loc(locale);
  const front = frontFromOccasion(DEMO_OCCASION, l, null);
  const back = backFromOccasion(DEMO_OCCASION, l);
  return {
    is_gift: true,
    occasion_reveal: DEMO_OCCASION,
    // no recipient name: the envelope and the last page say "Voor jou" / "For you"
    recipient_name: null,
    card_display_name: null,
    sender_name: senderName,
    personal_message: null,
    video_message_url: null,
    card_enabled: true,
    card_emoji: DEFAULT_EMOJI,
    card_copy: {
      set_id: null,
      locale: l,
      front: front ? { kicker: front.kicker, headline: front.headline, accent: '', closing: front.closing } : null,
      back_suggestion: back?.text ?? null,
      back_variant: null,
      card_label: back?.label ?? null,
      front_edited: false,
      giver_joins: false,
    },
  };
}

export function demoVoucherCard(locale) {
  const l = loc(locale);
  return fromGiftPreview({ ...DEMO_GIFT, business_name: DEMO_GIFT.business_name[l] }, l);
}

/** The page-4 summary GiftRevealPreview prints under the voucher. */
export function demoGiftSummary(locale) {
  const l = loc(locale);
  return {
    businessName: DEMO_GIFT.business_name[l],
    city: DEMO_GIFT.city,
    isValue: false,
    amountCents: null,
    offerTitle: l === 'en' ? DEMO_GIFT.title_en : DEMO_GIFT.title_nl,
  };
}
