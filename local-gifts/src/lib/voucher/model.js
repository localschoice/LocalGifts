/**
 * Maps the two real sources onto the one shape the card components take:
 *   fromIssuedVoucher - the server's `voucher` payload (BACKEND/services/lg.voucher.service.js) for a purchased Gift
 *   fromGiftPreview   - a Gift that has not been bought yet (Gift maker, onboarding modal, business pages). `preview` makes the back show
 *                       placeholders only, so nothing on it can pass for a redeemable voucher.
 * No demo business, date or code lives here: W02/W03 can call these with their own data.
 */
import { resolveVoucherTheme } from '@/lib/voucher/theme';
import { giftWorthCents } from '@/lib/worthValue';

const pick = (locale, nl, en) => (locale === 'en' ? en || nl : nl || en) ?? '';

export function fromIssuedVoucher(voucher, locale) {
  if (!voucher) return null;
  return {
    type: voucher.type,
    theme: voucher.theme,
    status: voucher.status ?? 'ACTIVE',
    statusReason: voucher.status_reason ?? null,
    businessName: voucher.business_name ?? '',
    city: voucher.city ?? '',
    slogan: pick(locale, voucher.slogan_nl, voucher.slogan_en),
    imageUrl: voucher.image_url ?? null,
    title: pick(locale, voucher.title_nl, voucher.title_en),
    originalCents: voucher.original_cents ?? null,
    remainingCents: voucher.remaining_cents ?? null,
    referenceValueCents: voucher.reference_value_cents ?? null,
    issuedAt: voucher.issued_at ?? null,
    expiresAt: voucher.expires_at ?? null,
    giftId: voucher.gift_id ?? null,
    giftCode: voucher.gift_code ?? null,
    qrDataUrl: voucher.qr_data_url ?? null,
    termsPath: voucher.terms_path ?? null,
    preview: false,
  };
}

/** The approved Gift image first, then the business's own photo; never a stock placeholder (spec section 1). */
export function giftCardImage(gift) {
  return gift?.image_url || gift?.images?.[0] || gift?.gift?.image_url || gift?.location?.images?.[0] || null;
}

/** @param {object} gift gifts-row shape, plus optional business_name/city/slogan_* (onboarding_gift) or location (public shapes) */
export function fromGiftPreview(gift, locale, overrides = {}) {
  if (!gift) return null;
  const isValue = gift.type === 'value';
  const reference = gift.reference_value_cents ?? null;
  const location = gift.location ?? {};
  return {
    type: gift.type,
    theme: resolveVoucherTheme(isValue ? gift.value_cents : reference) ?? 'neutral',
    status: 'ACTIVE',
    statusReason: null,
    businessName: gift.business_name ?? location.name ?? '',
    city: gift.city ?? (typeof location.city === 'string' ? location.city : location.city?.name) ?? '',
    slogan: pick(locale, gift.slogan_nl ?? location.card_slogan_nl, gift.slogan_en ?? location.card_slogan_en),
    imageUrl: giftCardImage(gift),
    title: pick(locale, gift.title_nl ?? gift.gift?.title_nl, gift.title_en ?? gift.gift?.title_en),
    originalCents: isValue ? gift.value_cents : null,
    remainingCents: null,
    // Gift Page V2: the t.w.v. line only when the verified value is higher than the selling price (the colour above still follows `reference`).
    // 26 Nov 2026 ("Toon waarde op de cadeaubon"): and only when the business switched it on; a recipient-facing preview passes it off.
    referenceValueCents: isValue || gift.show_value_on_voucher !== true ? null : giftWorthCents({ ...gift, type: 'offer' }),
    issuedAt: null,
    expiresAt: null,
    giftId: null,
    giftCode: null,
    qrDataUrl: null,
    termsPath: null,
    preview: true,
    ...overrides,
  };
}
