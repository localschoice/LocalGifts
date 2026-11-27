/**
 * services/lg.voucher.service.js
 *
 * Voucher Strategy 1.0: issued-Gift credentials, the purchase-time terms snapshot, and the `voucher` payload the card components render.
 * What a Gift's card shows is frozen at purchase: the snapshot wins over the live Gift and business rows, so later edits or removal
 * never change it. A Gift issued before this release has no snapshot and no gift_code; it falls back to live data and keeps its old
 * gift_id_public as code (see legacy below).
 */

import crypto from 'crypto';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { AVAILABILITY, adminAvailability } from '../lib/availability.js';
import {
  GIFT_CODE_ALPHABET, GIFT_CODE_LENGTH, VOUCHER_STATUS, VOUCHER_STATUS_REASON, VOUCHER_THEME_NEUTRAL,
  formatGiftCode, isReferenceValueVerified, resolveVoucherStatus, resolveVoucherTheme,
} from '../constants/voucher.js';

export const TERMS_SNAPSHOT_VERSION = 1;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function randomCode(length) {
  let out = '';
  for (const byte of crypto.randomBytes(length)) out += GIFT_CODE_ALPHABET[byte & 31];
  return out;
}

export const generateGiftCode = () => randomCode(GIFT_CODE_LENGTH);
export const generatePublicGiftId = () => `LG-${randomCode(GIFT_CODE_LENGTH)}`;
export const generateRedemptionToken = () => crypto.randomBytes(32).toString('base64url');

const firstImage = (images) => (Array.isArray(images) ? images.find((i) => typeof i === 'string' && i) ?? null : null);

/**
 * The conditions accepted by the buyer. Holds only purchase facts and public business details: no buyer, recipient, code or token.
 * `theme` comes from the face value (Value) or the Admin-verified t.w.v. (Offer), never from the price. An unverified t.w.v. is not frozen.
 *
 * @param {object} gift - getGiftTemplateById shape
 * @param {object} location - the same row's `location`
 * @param {{valueCents: number|null, priceCents: number}} amounts
 */
export function buildTermsSnapshot(gift, location, { valueCents, priceCents }) {
  const referenceValueCents = isReferenceValueVerified(gift) ? gift.reference_value_cents : null;
  const theme = resolveVoucherTheme(gift.type === 'value' ? valueCents : referenceValueCents);
  return {
    version: TERMS_SNAPSHOT_VERSION,
    captured_at: new Date().toISOString(),
    gift: {
      id: gift.id,
      type: gift.type,
      title_nl: gift.title_nl,
      title_en: gift.title_en,
      description_nl: gift.description_nl ?? null,
      description_en: gift.description_en ?? null,
      conditions_nl: gift.offer_conditions_nl ?? null,
      conditions_en: gift.offer_conditions_en ?? null,
      inclusions: gift.inclusions ?? null,
      image_url: gift.image_url ?? firstImage(gift.images) ?? firstImage(location?.images),
    },
    business: {
      location_id: gift.location_id,
      name: location?.name ?? null,
      city: location?.city?.name ?? null,
      address: location?.address ?? null,
      slogan_nl: location?.card_slogan_nl ?? null,
      slogan_en: location?.card_slogan_en ?? null,
    },
    amounts: {
      value_cents: gift.type === 'value' ? (valueCents ?? null) : null,
      price_cents: priceCents ?? null,
      reference_value_cents: referenceValueCents,
      // Client request 26 Nov 2026 (migration 242): the business's "Toon waarde op de cadeaubon", frozen at purchase. Surprise only.
      show_value_on_voucher: gift.type === 'offer' && gift.show_value_on_voucher === true,
    },
    theme,
  };
}

/**
 * Gift Page V2 (25 Nov 2026, platform-wide): the t.w.v. line only shows when the verified value is HIGHER than what the Gift sold for (equal
 * = hidden). The stored value and the voucher colour are untouched; only the printed line is gated. The sale price comes from the terms
 * snapshot; an instance without one (issued before snapshots) keeps its value as before.
 */
function shownReferenceCents(instance, { viewerIsPurchaser = false } = {}) {
  if (!valueShownTo(instance, { viewerIsPurchaser })) return null;
  const ref = instance.reference_value_cents ?? null;
  if (ref == null) return null;
  const price = instance.terms_snapshot?.amounts?.price_cents;
  return Number.isInteger(price) && ref <= price ? null : ref;
}

/**
 * Client request 26 Nov 2026 ("Toon waarde op de cadeaubon", migration 242): a Surprise voucher prints its t.w.v. only when the business
 * switched this on for the Gift AND the viewer is the purchaser (the buyer's Given view, or the buyer's own Self Receive Gift). The
 * recipient of a gift never gets it: not in the Reveal, not on their voucher, not on the terms page. The choice is read from the terms
 * snapshot, so a later edit of the Gift never changes a sold voucher; an instance without it (sold before this release) counts as off.
 * The voucher colour is not affected (instanceTheme reads the stored value).
 */
export function valueShownTo(instance, { viewerIsPurchaser = false } = {}) {
  return viewerIsPurchaser === true && instance?.terms_snapshot?.amounts?.show_value_on_voucher === true;
}

/** Purchased facts for one instance: its snapshot, or the live rows for a Gift issued before snapshots existed. */
function purchasedFacts(instance) {
  const s = instance.terms_snapshot;
  if (s) {
    return {
      business_name: s.business?.name ?? null,
      city: s.business?.city ?? null,
      address: s.business?.address ?? null,
      slogan_nl: s.business?.slogan_nl ?? null,
      slogan_en: s.business?.slogan_en ?? null,
      image_url: s.gift?.image_url ?? null,
      title_nl: s.gift?.title_nl ?? null,
      title_en: s.gift?.title_en ?? null,
      description_nl: s.gift?.description_nl ?? null,
      description_en: s.gift?.description_en ?? null,
      conditions_nl: s.gift?.conditions_nl ?? null,
      conditions_en: s.gift?.conditions_en ?? null,
      inclusions: s.gift?.inclusions ?? null,
    };
  }
  const g = instance.gift ?? {};
  const l = instance.location ?? {};
  return {
    business_name: l.name ?? null,
    city: l.city?.name ?? null,
    address: l.address ?? null,
    slogan_nl: l.card_slogan_nl ?? null,
    slogan_en: l.card_slogan_en ?? null,
    image_url: g.image_url ?? firstImage(g.images) ?? firstImage(l.images),
    title_nl: g.title_nl ?? null,
    title_en: g.title_en ?? null,
    description_nl: g.description_nl ?? null,
    description_en: g.description_en ?? null,
    conditions_nl: g.offer_conditions_nl ?? null,
    conditions_en: g.offer_conditions_en ?? null,
    inclusions: g.inclusions ?? null,
  };
}

function instanceTheme(instance) {
  if (instance.voucher_theme) return instance.voucher_theme;
  const cents = instance.type === 'value' ? instance.value_cents : instance.reference_value_cents;
  return resolveVoucherTheme(cents) ?? VOUCHER_THEME_NEUTRAL;
}

function instanceStatus(instance) {
  const adminBlocked = adminAvailability({ gift: instance.gift, location: instance.location }) === AVAILABILITY.NOT_REDEEMABLE;
  return resolveVoucherStatus(instance, { adminBlocked });
}

/** The credential the QR encodes: the opaque token, or for an older Gift the gift_id_public it was issued with. */
export const qrCredential = (instance) => instance.redemption_token ?? instance.gift_id_public;

export function isVoucherUsable(instance) {
  const { status } = instanceStatus(instance);
  return status === VOUCHER_STATUS.ACTIVE || status === VOUCHER_STATUS.PARTIALLY_REDEEMED;
}

/**
 * 27 Nov 2026 (client item 2): codes a voucher download is refused with. The card image is drawn in the browser, so every download
 * first asks the server for the voucher as it is NOW; a link or a page opened before the Gift expired or was cancelled cannot still
 * produce a file. Ended Gifts answer 410 (gone for good); a Gift on hold (refund in progress, chargeback, Admin block) answers 409,
 * because the hold can be lifted again.
 */
export const VOUCHER_DOWNLOAD_ERROR = {
  EXPIRED: 'voucher_expired',
  CANCELLED: 'voucher_cancelled',
  REFUNDED: 'voucher_refunded',
  REDEEMED: 'voucher_redeemed',
  UNAVAILABLE: 'voucher_unavailable',
};

/**
 * @param {object|null} instance - getVoucherSource shape (the current row, never a cached payload)
 * @returns {{httpStatus: number, code: string, status: string}|null} null when the voucher may be downloaded
 */
export function voucherDownloadBlock(instance) {
  if (!instance) return { httpStatus: 404, code: 'not_found', status: null };
  const { status, reason } = instanceStatus(instance);
  if (status === VOUCHER_STATUS.ACTIVE || status === VOUCHER_STATUS.PARTIALLY_REDEEMED) {
    // A scheduled Gift has not been delivered yet: its card stays a surprise until then.
    return instance.status === 'scheduled'
      ? { httpStatus: 409, code: VOUCHER_DOWNLOAD_ERROR.UNAVAILABLE, status }
      : null;
  }
  const gone = (code) => ({ httpStatus: 410, code, status });
  if (status === VOUCHER_STATUS.EXPIRED) return gone(VOUCHER_DOWNLOAD_ERROR.EXPIRED);
  if (status === VOUCHER_STATUS.REFUNDED) return gone(VOUCHER_DOWNLOAD_ERROR.REFUNDED);
  if (status === VOUCHER_STATUS.REDEEMED) return gone(VOUCHER_DOWNLOAD_ERROR.REDEEMED);
  if (status === VOUCHER_STATUS.BLOCKED && reason === VOUCHER_STATUS_REASON.CANCELLED) return gone(VOUCHER_DOWNLOAD_ERROR.CANCELLED);
  return { httpStatus: 409, code: VOUCHER_DOWNLOAD_ERROR.UNAVAILABLE, status };
}

/** Sends the refusal for a blocked download (no file, no code, no QR). */
export function sendVoucherDownloadBlock(res, block) {
  res.set?.('Cache-Control', 'no-store');
  return res.status(block.httpStatus).json({ error: 'Voucher download not available', code: block.code, voucher_status: block.status });
}

/**
 * @param {object} instance - getVoucherSource shape
 * @param {{viewerIsHolder: boolean, viewerIsPurchaser?: boolean, qrDataUrl?: string|null}} opts - only the holder ever gets a code or QR,
 *   and only while usable; only the purchaser can ever get a Surprise's t.w.v. (valueShownTo)
 */
export function buildVoucherPayload(instance, { viewerIsHolder, viewerIsPurchaser = false, qrDataUrl = null }) {
  const facts = purchasedFacts(instance);
  const { status, reason } = instanceStatus(instance);
  const legacy = !instance.gift_code;
  const usable = status === VOUCHER_STATUS.ACTIVE || status === VOUCHER_STATUS.PARTIALLY_REDEEMED;
  const showCredential = viewerIsHolder && usable;
  const isValue = instance.type === 'value';
  return {
    type: instance.type,
    theme: instanceTheme(instance),
    status,
    status_reason: reason,
    business_name: facts.business_name,
    city: facts.city,
    slogan_nl: facts.slogan_nl,
    slogan_en: facts.slogan_en,
    image_url: facts.image_url,
    title_nl: facts.title_nl,
    title_en: facts.title_en,
    original_cents: isValue ? (instance.value_cents ?? null) : null,
    remaining_cents: isValue ? (instance.balance_cents ?? null) : null,
    reference_value_cents: isValue ? null : shownReferenceCents(instance, { viewerIsPurchaser }),
    issued_at: instance.delivered_at ?? instance.created_at ?? null,
    expires_at: instance.expires_at ?? null,
    // An older Gift's gift_id_public IS its redemption code, so a non-holder must not get it, not even as "the ID".
    gift_id: legacy && !viewerIsHolder ? null : instance.gift_id_public,
    gift_code: showCredential ? (legacy ? instance.gift_id_public : formatGiftCode(instance.gift_code)) : null,
    qr_data_url: showCredential ? qrDataUrl : null,
    terms_path: `/gift-terms/${instance.terms_token}`,
    has_terms_snapshot: !!instance.terms_snapshot,
    legacy,
    conditions_nl: facts.conditions_nl,
    conditions_en: facts.conditions_en,
    inclusions: facts.inclusions,
  };
}

const VOUCHER_SOURCE_FIELDS = `
  id, type, status, is_gift, gift_id_public, gift_code, redemption_token, voucher_theme, value_cents, balance_cents, reference_value_cents,
  terms_snapshot, terms_snapshot_version, terms_token, refund_lock, expires_at, delivered_at, created_at,
  gift:gifts(title_nl, title_en, description_nl, description_en, offer_conditions_nl, offer_conditions_en, inclusions, image_url, images, availability_state),
  location:locations(name, address, images, card_slogan_nl, card_slogan_en, availability_state, city:cities(name))
`;

/** Deliberately its own read: the caller's response object never receives these columns, so a code or token cannot leak by spreading a row. */
export async function getVoucherSource(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select(VOUCHER_SOURCE_FIELDS)
    .eq('id', instanceId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * GET /api/lg/gift-terms/:terms_token. The link printed on the card, so it carries no credential and shows nothing that could redeem the
 * Gift: no code, token, price paid or names. It answers from the snapshot alone when one exists, which is what keeps it working after
 * the public Gift is edited or removed.
 */
export async function getPurchasedTerms(termsToken) {
  if (!UUID_PATTERN.test(termsToken ?? '')) return null;
  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .select(VOUCHER_SOURCE_FIELDS)
    .eq('terms_token', termsToken)
    .maybeSingle();
  if (error) throw error;
  if (!instance) return null;

  const facts = purchasedFacts(instance);
  const { status, reason } = instanceStatus(instance);
  const isValue = instance.type === 'value';
  const legacy = !instance.gift_code;
  return {
    is_snapshot: !!instance.terms_snapshot,
    snapshot_version: instance.terms_snapshot_version ?? null,
    captured_at: instance.terms_snapshot?.captured_at ?? null,
    business: { name: facts.business_name, city: facts.city, address: facts.address },
    slogan_nl: facts.slogan_nl,
    slogan_en: facts.slogan_en,
    gift: {
      type: instance.type,
      title_nl: facts.title_nl,
      title_en: facts.title_en,
      description_nl: facts.description_nl,
      description_en: facts.description_en,
      conditions_nl: facts.conditions_nl,
      conditions_en: facts.conditions_en,
      inclusions: facts.inclusions,
      image_url: facts.image_url,
    },
    theme: instanceTheme(instance),
    original_cents: isValue ? (instance.value_cents ?? null) : null,
    // The card's link has no viewer: anyone holding a gift's voucher (the recipient) can open it, so only a Self Receive Gift's purchaser
    // (who is also the holder) can see the value here.
    reference_value_cents: isValue ? null : shownReferenceCents(instance, { viewerIsPurchaser: instance.is_gift === false }),
    status,
    status_reason: reason,
    remaining_cents: isValue ? (instance.balance_cents ?? null) : null,
    issued_at: instance.delivered_at ?? instance.created_at ?? null,
    expires_at: instance.expires_at ?? null,
    gift_id: legacy ? null : instance.gift_id_public,
  };
}

/**
 * Points 1-4 mapping row 26 (10 Nov). For a Gift issued before Voucher 1.0 (no gift_code) the public id IS the redemption code, so it is
 * only handed out while the Gift can be used. For newer Gifts it is a plain reference and stays visible. `null` row -> null.
 */
export function exposableGiftIdPublic(row, usable) {
  if (!row?.gift_id_public) return null;
  if (row.gift_code) return row.gift_id_public;
  return usable ? row.gift_id_public : null;
}
