/**
 * controllers/lg.public.controller.js
 *
 * Handles Localgifts' public Discover (Gifts + Places) / Gift Detail /
 * Business page and the recipient reveal page. No auth anywhere in this file.
 *
 * TASK 21 — Discover Backend Extension: getDiscoverGifts now supports
 * gift_type/price/location-distance/sort/search; getDiscoverPlaces and
 * getReferenceLocation are new. See services/lg.public.service.js's header
 * for the full design writeup.
 */

import { publicGiftVideo } from '../services/business.giftVideo.service.js';
import { cardForInstance } from '../services/lg.cardCopy.service.js';
import { getPurchaseFlowForInstance, getRevealShareByToken, getRevealShareDelivery, markRevealShareOpened } from '../services/lg.purchaseFlow.service.js';
import { getGiftDeliveryPublic } from '../services/lg.homeDelivery.service.js';
import { invitationForInstance } from '../services/lg.giftInvitation.service.js';
import { revealOccasionForInstance } from '../services/lg.revealOccasion.service.js';
import { getStoryById, toRecipientStory } from '../services/wrapped.story.service.js';
import { withPlayableVideo, getPlaybackUrl } from '../services/wrapped.video.service.js';
import {
  listPublishedGifts,
  listPlaces,
  getPublishedGiftById,
  getLgLocationPage,
  getHaarlemReferenceCoordinates,
  getHaarlemCoastCities,
} from '../services/lg.public.service.js';
import { getRevealByToken, isRevealable, markGiftRevealed } from '../services/lg.reveal.service.js';
import { usageGuideForInstance } from '../services/usageContact.service.js';
import { accessTokenFrom, giftLinkAccess, RECEIPT_ACCESS } from '../services/lg.giftReceiptCode.service.js';
import { getFrozenCardLook } from '../services/lg.cardTemplates.service.js';
import { buildVoucherPayload, exposableGiftIdPublic, getPurchasedTerms, getVoucherSource, isVoucherUsable, qrCredential, sendVoucherDownloadBlock, voucherDownloadBlock } from '../services/lg.voucher.service.js';
import { regionSelectionFromQuery } from '../lib/regionFilter.js';
import { USAGE_FILTER_OPTIONS } from '../services/lg.discoverFilters.service.js';
import { getLatestRedemptionAt } from '../services/lg.customer.service.js';
import { getOptionalCustomer } from '../middleware/requireCustomerAuth.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { generateLgGiftQRBuffer, generateMarketingQRDataUrl } from '../lib/qr.js';
import { sendLgGiftRevealedEmail } from '../lib/email.js';
import { GIFT_CATEGORIES, GIFT_TYPES, GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { KIDS_USE, getKidsEligibleGiftIds, getPublicKidsFacts } from '../services/kids.service.js';

// Store fields the Kids world may show: facts of the business, no free text from reviews, menu, external links or contact.
const KIDS_STORE_FIELDS = ['id', 'slug', 'name', 'category', 'main_category', 'availability_state', 'description_nl', 'description_en', 'address', 'images', 'city', 'coordinates', 'opening_hours', 'weekly_hours', 'timezone', 'location_special_dates', 'indoor_outdoor', 'logo_url', 'store_facts'];
export function kidsStoreProjection(location, gifts) {
  const out = {};
  for (const k of KIDS_STORE_FIELDS) if (location[k] !== undefined) out[k] = location[k];
  return { ...out, gifts, world: 'kids' };
}

const SORT_MODES = ['recommended', 'nearest', 'highest_rated', 'name_asc'];
// Gifts-only extra sort, backing the Discover "New Gifts in [city]" curated
// row (UXUI pack §2) — not offered in the Filters sheet's sort dropdown,
// just a direct param the frontend's preview-row fetch uses. Places has no
// equivalent row in the pack, so getDiscoverPlaces keeps the plain list.
const GIFT_SORT_MODES = [...SORT_MODES, 'newest', 'price_asc', 'price_desc'];
const OCCASION_KEY_RE = /^[a-z0-9_-]{1,64}$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Parses/validates the query params shared by Discover Gifts and Places.
 * Returns `{ error }` on a validation failure, or the parsed filter object.
 */
export function parseDiscoverQuery(query, allowedSorts = SORT_MODES) {
  const { category, gift_type: giftType, search, sort = 'recommended' } = query;

  // Review #9 — `category` is now a comma-separated multi-select (a single
  // value still works exactly as before, so old links/Home tiles are fine).
  const categories = category
    ? String(category).split(',').map((c) => c.trim()).filter(Boolean)
    : undefined;
  if (categories && !categories.every((c) => GIFT_CATEGORIES.includes(c))) {
    return { error: `category must be one of: ${GIFT_CATEGORIES.join(', ')}` };
  }
  // Review #9 — occasion filter: comma-separated Give-taxonomy system_keys
  // (any-of). The same admin-managed occasion list Give uses.
  const occasions = query.occasion
    ? String(query.occasion).split(',').map((s) => s.trim()).filter(Boolean)
    : undefined;
  if (occasions && !occasions.every((k) => OCCASION_KEY_RE.test(k))) {
    return { error: 'occasion must be a comma-separated list of occasion keys' };
  }

  // Second filter level (direct user request) — one or more
  // category_labels.id under the selected main `category`. Comma-joined,
  // same convention as activity.controller.js/locations.controller.js's
  // own multi-value params.
  const subcategories = query.subcategories
    ? String(query.subcategories).split(',').map((s) => s.trim()).filter(Boolean)
    : undefined;
  if (subcategories && !subcategories.every((id) => UUID_RE.test(id))) {
    return { error: 'subcategories must be a comma-separated list of category ids' };
  }
  // Ontdek filters (brief 1 Dec 2026, #7): subcategories to leave out of their own category ("all experiences except Workshops") and the
  // usage options ("Waar te gebruiken", any-of). Both comma-separated; see services/lg.discoverFilters.service.js.
  const excludeSubcategories = query.exclude_subcategories
    ? String(query.exclude_subcategories).split(',').map((s) => s.trim()).filter(Boolean)
    : undefined;
  if (excludeSubcategories && !excludeSubcategories.every((id) => UUID_RE.test(id))) {
    return { error: 'exclude_subcategories must be a comma-separated list of category ids' };
  }
  const usage = query.usage ? String(query.usage).split(',').map((s) => s.trim()).filter(Boolean) : undefined;
  if (usage && !usage.every((u) => USAGE_FILTER_OPTIONS.includes(u))) {
    return { error: `usage must be a comma-separated list of: ${USAGE_FILTER_OPTIONS.join(', ')}` };
  }
  if (giftType && !GIFT_TYPES.includes(giftType)) {
    return { error: `gift_type must be one of: ${GIFT_TYPES.join(', ')}` };
  }
  if (!allowedSorts.includes(sort)) {
    return { error: `sort must be one of: ${allowedSorts.join(', ')}` };
  }

  const priceMin = query.price_min != null ? Number(query.price_min) : undefined;
  const priceMax = query.price_max != null ? Number(query.price_max) : undefined;
  if (priceMin != null && Number.isNaN(priceMin)) return { error: 'price_min must be a number (cents)' };
  if (priceMax != null && Number.isNaN(priceMax)) return { error: 'price_max must be a number (cents)' };

  const lat = query.lat != null ? Number(query.lat) : undefined;
  const lng = query.lng != null ? Number(query.lng) : undefined;
  if (query.lat != null && Number.isNaN(lat)) return { error: 'lat must be a number' };
  if (query.lng != null && Number.isNaN(lng)) return { error: 'lng must be a number' };
  if ((lat != null) !== (lng != null)) return { error: 'lat and lng must be given together' };

  // radius_km omitted (while lat/lng ARE given) = spec §20.1's "25+ km" —
  // the broadest option, no cap, not a min-distance filter. Explicit,
  // documented "no cap" signal rather than a very-large-number hack.
  const radiusKm = query.radius_km != null ? Number(query.radius_km) : undefined;
  if (query.radius_km != null && Number.isNaN(radiusKm)) return { error: 'radius_km must be a number' };

  const page = Math.max(1, parseInt(query.page) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit) || 20));

  // Region / place selection (30 Nov 2026): area_ids / city_ids, comma-separated uuids (lib/regionFilter.js).
  const region = regionSelectionFromQuery(query);

  // LocalGifts for Kids (migration 270): world=kids limits every result to Admin-approved Kids Gifts (services/kids.service.js).
  // kids_use=display = Gifts a child may see as a present for an adult (Give); default child = a child's own use.
  const kids = parseKidsWorld(query);
  if (kids?.error) return kids;

  return { categories, occasions, subcategories, excludeSubcategories, usage, giftType, search, priceMin, priceMax, lat, lng, radiusKm, region, sort, page, limit, kids };
}

/** `{ use }` for world=kids, null for the regular world, `{ error }` for a bad value. */
export function parseKidsWorld(query = {}) {
  if (query.world == null || query.world === '' || query.world === 'regular') return null;
  if (query.world !== 'kids') return { error: 'world must be regular or kids' };
  const use = query.kids_use ?? KIDS_USE.CHILD;
  if (!Object.values(KIDS_USE).includes(use)) return { error: 'kids_use must be child or display' };
  return { use };
}

/**
 * parseKidsWorld + the one eligibility read a Kids request needs: `{ kids, ids }` (ids = Set of Kids Gift ids, null in the regular
 * world) or `{ error }` for a bad world / kids_use value. Used by the catalogue endpoints outside this file (themes, collections,
 * occasion pages, home carousels).
 */
export async function kidsGiftIdsFromQuery(query = {}) {
  const kids = parseKidsWorld(query);
  if (kids?.error) return { error: kids.error };
  return { kids, ids: kids ? await getKidsEligibleGiftIds({ use: kids.use }) : null };
}

// ─── GET /api/lg/gifts ────────────────────────────────────────────────────────

export async function getDiscoverGifts(req, res) {
  try {
    const parsed = parseDiscoverQuery(req.query, GIFT_SORT_MODES);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const result = await listPublishedGifts(parsed);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[lg.public] getDiscoverGifts error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/places ───────────────────────────────────────────────────────

export async function getDiscoverPlaces(req, res) {
  try {
    const parsed = parseDiscoverQuery(req.query);
    if (parsed.error) return res.status(400).json({ error: parsed.error });

    const result = await listPlaces(parsed);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[lg.public] getDiscoverPlaces error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/reference-location ────────────────────────────────────────────

/**
 * Exposes the real, configured Haarlem reference point (cities.coordinates)
 * so the frontend has one canonical source for its own default — never
 * hardcoded client-side, never guessed/defaulted server-side either (the
 * backend still requires the client to send lat/lng explicitly on every
 * /gifts or /places call, per this task's own "backend doesn't guess a
 * location" decision).
 */
export async function getReferenceLocation(req, res) {
  try {
    const coordinates = await getHaarlemReferenceCoordinates();
    if (!coordinates) {
      return res.status(404).json({ error: 'Reference location not configured' });
    }
    return res.status(200).json({ label: 'Haarlem', ...coordinates });
  } catch (err) {
    console.error('[lg.public] getReferenceLocation error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/cities ─────────────────────────────────────────────────────

/**
 * UXUI pack §15 ("Profile") — the real city list backing Preferences'
 * location picker. See getHaarlemCoastCities's own doc comment for the
 * disclosed "Lahore" data anomaly this returns as-is, not filtered.
 */
export async function getCities(req, res) {
  try {
    const cities = await getHaarlemCoastCities();
    return res.status(200).json({ cities });
  } catch (err) {
    console.error('[lg.public] getCities error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// "LG - Review 300926.pdf" §4 — the /business marketing page's own Day One
// QR, real and functional (see lib/qr.js:generateMarketingQRDataUrl's own
// comment for why it's not tied to a specific business).
export async function getMarketingQR(req, res) {
  try {
    const { url, dataUrl } = await generateMarketingQRDataUrl();
    return res.status(200).json({ url, data_url: dataUrl });
  } catch (err) {
    console.error('[lg.public] getMarketingQR error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/** True only for a signed-in owner / active team member of the business that owns this Gift's location. */
async function canPreviewGift(req, giftId) {
  const viewer = await getOptionalCustomer(req);
  if (!viewer) return false;
  const { data: gift } = await supabaseAdmin.from('gifts').select('location:locations(partner_id)').eq('id', giftId).maybeSingle();
  const partnerId = gift?.location?.partner_id;
  if (!partnerId) return false;
  const [{ data: owner }, { data: member }] = await Promise.all([
    supabaseAdmin.from('partners').select('id').eq('id', partnerId).eq('profile_id', viewer.id).maybeSingle(),
    supabaseAdmin.from('partner_members').select('id').eq('partner_id', partnerId).eq('profile_id', viewer.id).eq('status', 'active').maybeSingle(),
  ]);
  return !!(owner || member);
}

// ─── GET /api/lg/gifts/:id ────────────────────────────────────────────────────

export async function getGiftDetail(req, res) {
  try {
    // TASK 23: optional lat/lng for distance_m — same param shape as
    // /api/lg/gifts, no validation needed beyond what resolveReferencePoint
    // already does (silently ignores non-numeric/partial values).
    const allowUnavailable =
      req.query.allow_unavailable === '1' ||
      req.query.allow_unavailable === 'true' ||
      req.query.include_unavailable === '1';

    // Review #16 - owner preview of an unpublished Gift: only a signed-in member of the business that
    // owns it (owner or active team member). Everyone else gets the normal public behaviour (404).
    const allowDraft = req.query.preview === '1' && (await canPreviewGift(req, req.params.id));

    // Kids: a Gift outside the approved Kids catalogue does not exist in the Kids world (deep links included).
    const kids = parseKidsWorld(req.query);
    if (kids?.error) return res.status(400).json({ error: kids.error });
    const kidsIds = kids ? await getKidsEligibleGiftIds({ use: kids.use }) : null;
    if (kidsIds && !kidsIds.has(req.params.id)) return res.status(404).json({ error: 'Gift not found' });

    const gift = await getPublishedGiftById(req.params.id, {
      lat: req.query.lat,
      lng: req.query.lng,
      allowUnavailable: allowUnavailable || allowDraft,
      allowDraft,
    });
    if (!gift) {
      return res.status(404).json({ error: 'Gift not found' });
    }
    // Home Delivery (migration 227): delivery terms + allergens of a Gift on sale with delivery (never the PC4 areas themselves).
    const homeDelivery = gift.type === 'offer' ? await getGiftDeliveryPublic(gift.id).catch(() => null) : null;
    // #9 (migration 259): the Gift's optional video, played through a signed link (null when none / before the migration).
    const video = await publicGiftVideo(gift.id).catch(() => null);
    const payload = { ...gift, home_delivery: homeDelivery, video };
    if (kidsIds) {
      // Kids: the other Gifts this page links to (amount buttons, alternatives) are limited to Kids-approved Gifts too.
      if (Array.isArray(payload.sibling_vouchers)) payload.sibling_vouchers = payload.sibling_vouchers.filter((v) => kidsIds.has(v.id));
      if (Array.isArray(payload.equivalent_alternatives)) payload.equivalent_alternatives = payload.equivalent_alternatives.filter((g) => kidsIds.has(g.id));
      // Verified age range / supervision from the Admin Kids review (shown on the Kids Gift page only when set).
      payload.kids = await getPublicKidsFacts(gift.id).catch(() => null);
      res.set('Cache-Control', 'no-store');
    }
    return res.status(200).json(allowDraft ? { ...payload, is_preview: true } : payload);
  } catch (err) {
    console.error('[lg.public] getGiftDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/gift-terms/:terms_token (Voucher 1.0) ───────────────────────

/** Public: the link on the card. Holds no credential, see getPurchasedTerms. */
export async function getGiftTerms(req, res) {
  try {
    const terms = await getPurchasedTerms(req.params.terms_token);
    if (!terms) return res.status(404).json({ error: 'not_found' });
    return res.status(200).json(terms);
  } catch (err) {
    console.error('[lg.public] getGiftTerms error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/locations/:id ────────────────────────────────────────────────

export async function getLocationPage(req, res) {
  try {
    const kids = parseKidsWorld(req.query);
    if (kids?.error) return res.status(400).json({ error: kids.error });
    const location = await getLgLocationPage(req.params.id, { lat: req.query.lat, lng: req.query.lng, lang: req.query.lang === 'en' ? 'en' : 'nl' }); // TASK 23
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }
    if (kids) {
      // Kids: only the approved Kids Gifts, and only the store's factual basics; menu, reviews, links and contact stay in the
      // regular world (brief P07: hide what cannot be verified as safe). No eligible Gift = no store in Kids.
      const eligible = await getKidsEligibleGiftIds({ use: kids.use });
      const gifts = (location.gifts ?? []).filter((g) => eligible.has(g.id));
      if (!gifts.length) return res.status(404).json({ error: 'Location not found' });
      return res.status(200).json(kidsStoreProjection(location, gifts));
    }
    return res.status(200).json(location);
  } catch (err) {
    console.error('[lg.public] getLocationPage error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/reveal/:secure_token/voucher-download ───────────────────────

/**
 * 27 Nov 2026 (client item 2): the Gift link's card download. The link may be old, so the Gift is read again here on every request:
 * an expired, cancelled, refunded or used Gift answers 410 with a code (a Gift on hold 409) and never the code or QR. A scheduled
 * Gift stays a surprise (404, as an unknown link), and the sender opening the link never gets the recipient's credential (403).
 */
export async function getRevealVoucherDownload(req, res) {
  try {
    const reveal = await getRevealByToken(req.params.secure_token);
    if (!reveal || reveal.status === GIFT_INSTANCE_STATUS.SCHEDULED) return res.status(404).json({ error: 'Gift not found', code: 'not_found' });
    const voucherSource = await getVoucherSource(reveal.id);
    const block = voucherDownloadBlock(voucherSource);
    if (block) return sendVoucherDownloadBlock(res, block);
    const viewer = await getOptionalCustomer(req);
    const viewerIsSender = !!viewer
      && reveal.is_gift === true
      && reveal.buyer_profile_id === viewer.id
      && reveal.recipient_profile_id !== viewer.id
      && (reveal.recipient_email ?? '').trim().toLowerCase() !== (viewer.email ?? '').trim().toLowerCase();
    if (viewerIsSender) return res.status(403).json({ error: 'Only the recipient can save this Gift', code: 'not_holder' });
    const qrBuffer = await generateLgGiftQRBuffer(qrCredential(voucherSource));
    const qrDataUrl = `data:image/png;base64,${qrBuffer.toString('base64')}`;
    const voucher = buildVoucherPayload(voucherSource, { viewerIsHolder: true, viewerIsPurchaser: reveal.is_gift === false, qrDataUrl });
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ voucher });
  } catch (err) {
    console.error('[lg.public] getRevealVoucherDownload error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/reveal/:secure_token ─────────────────────────────────────────

// A real gift, but not in a state where its actual contents (value,
// personal message, QR) should still be shown — TASK 26 Part A's fix.
const DEAD_STATUSES = [GIFT_INSTANCE_STATUS.REFUNDED, GIFT_INSTANCE_STATUS.CANCELLED];

/**
 * Returns the recipient reveal payload — sender, message, gift/business,
 * value-or-offer, remaining balance, validity, and a QR staff will scan to
 * redeem. Never includes internal ids or the secure_token itself.
 *
 * ⚠️ TASK 26 (Part A): a real, existing token whose gift is refunded/
 * cancelled now returns a distinct, minimal payload (`status` + title/
 * location only — no value/message/QR) instead of the same 404 a
 * genuinely nonexistent token gets — see getRevealByToken's own updated
 * comment for the full "why this was a real gap" writeup. `expired`/
 * `redeemed` needed no such fix (both already carried a real `status` in
 * the full payload); `redeemed` additionally gets `redeemed_at` here
 * (mock 052's "Used 25 Aug 2026"), reusing the exact same lookup
 * `lg.customer.service.js`'s own My Gifts "Used" tab already relies on.
 */
export async function getReveal(req, res) {
  try {
    const reveal = await getRevealByToken(req.params.secure_token);
    if (!reveal) {
      return res.status(404).json({ error: 'Gift not found' });
    }
    // Gift security (7 Dec 2026): a shared Gift needs its Receipt code on this device; a saved Gift answers only its owner.
    const viewer = await getOptionalCustomer(req);
    const gate = await giftLinkAccess(reveal, { viewer, accessToken: accessTokenFrom(req) });
    if (gate.access !== RECEIPT_ACCESS.OPEN) {
      res.set('Cache-Control', 'no-store');
      return res.status(403).json({ error: gate.access === RECEIPT_ACCESS.OWNER_ONLY ? 'owner_only' : 'receipt_code_required', code: gate.access });
    }

    // Pre-launch QA fix (point 18) — real, live-confirmed premature-reveal
    // bug: this used to only check `DEAD_STATUSES` (refunded/cancelled),
    // which let a `scheduled` instance (not yet due, no delivery has
    // happened) fall through to the full-detail branch below and get a
    // REAL, working redemption QR code generated and returned before its
    // own scheduled delivery time. Now gated on the exact same
    // `isRevealable()` the service itself uses to decide whether to
    // return the full row or the minimal one — one source of truth,
    // covering scheduled/refunded/cancelled (and any future non-revealable
    // status) uniformly, not a second, narrower list that can drift.
    if (!isRevealable(reveal.status)) {
      // A refunded or cancelled Gift keeps its read-only card (no code, no QR); a scheduled one must stay a surprise.
      const deadSource = reveal.status === GIFT_INSTANCE_STATUS.SCHEDULED ? null : await getVoucherSource(reveal.id);
      return res.status(200).json({
        status: reveal.status,
        gift_id_public: exposableGiftIdPublic(reveal, false),
        voucher: deadSource ? buildVoucherPayload(deadSource, { viewerIsHolder: false, viewerIsPurchaser: reveal.is_gift === false }) : null,
        type: reveal.type,
        gift: reveal.gift,
        location: reveal.location,
        // Manager-verification correction (2026-09-04): refunded_at is a
        // real column, already set on every refund (services/lg.refund.service.js) —
        // KNOWN_ISSUES.md #14's "no such column exists" claim was wrong.
        // null for a cancelled/scheduled instance (no cancelled_at column
        // exists — that half of the original finding was accurate; a
        // scheduled instance simply has no refunded_at yet either).
        refunded_at: reveal.status === GIFT_INSTANCE_STATUS.REFUNDED ? reveal.refunded_at : null,
        locale: reveal.payment?.locale ?? 'nl',
      });
    }

    // Review #21 (Prevent sender redemption) - the reveal link is a
    // recipient credential. If it is opened inside the SENDER's own signed-in
    // session, they still see their gift's story but never the QR / code.
    const viewerIsSender = !!viewer
      && reveal.is_gift === true
      && reveal.buyer_profile_id === viewer.id
      && reveal.recipient_profile_id !== viewer.id
      && (reveal.recipient_email ?? '').trim().toLowerCase() !== (viewer.email ?? '').trim().toLowerCase();

    // Voucher 1.0: the QR carries the opaque token, and a refund-locked or Admin-blocked Gift gets none.
    const voucherSource = await getVoucherSource(reveal.id);
    const qrBuffer = viewerIsSender || !isVoucherUsable(voucherSource) ? null : await generateLgGiftQRBuffer(qrCredential(voucherSource));
    const qrCodeBase64 = qrBuffer ? `data:image/png;base64,${qrBuffer.toString('base64')}` : null;
    // "Toon waarde op de cadeaubon": the Reveal of a gift is the recipient's, so it never carries a Surprise's value (not even when the
    // sender opens it: it shows what the recipient gets). Only a Self Receive Gift's Reveal is the purchaser's own.
    const voucher = buildVoucherPayload(voucherSource, { viewerIsHolder: !viewerIsSender, viewerIsPurchaser: reveal.is_gift === false, qrDataUrl: qrCodeBase64 });

    const redeemedAt = reveal.status === GIFT_INSTANCE_STATUS.REDEEMED
      ? (await getLatestRedemptionAt([reveal.id])).get(reveal.id) ?? null
      : null;

    // Review-doc item 5 ("Modern Email Templates") E12 "Gift Revealed" —
    // fire-and-forget, never blocks this response. `markGiftRevealed`'s own
    // atomic `revealed_at IS NULL` guard means this only actually sends on
    // the recipient's FIRST real unwrap, never a repeat visit. Scoped to a
    // real gift with a real recipient address — a "For Myself" purchase has
    // no sender/recipient story to tell (buyer already got E14) and nothing
    // in `reveal` identifies who'd receive this if it fired anyway.
    // (Not for the sender previewing their own link - that isn't the recipient opening it.)
    // LocalGifts 1.0 section 8: "Gift Opened" is recorded for EVERY gift the recipient opens - including a gift the buyer shared as a link
    // (no recipient email) - because sent and opened are separate events. Only the "Gift Revealed" email needs an address.
    if (reveal.is_gift && !viewerIsSender) {
      const locale = reveal.payment?.locale ?? 'nl';
      const giftTitle = locale === 'en' ? reveal.gift?.title_en : reveal.gift?.title_nl;
      markGiftRevealed(reveal.id)
        .then((justRevealed) => {
          // A2: "Enjoy your Gift" must not go out for a Gift a refund or a block has made unusable.
          if (!justRevealed || !reveal.recipient_email || !isVoucherUsable(voucherSource)) return;
          return sendLgGiftRevealedEmail({
            to: reveal.recipient_email,
            recipientName: reveal.recipient_name,
            senderName: reveal.sender_name ?? reveal.buyer_name,
            giftTitle,
            locationName: reveal.location?.name,
            valueCents: reveal.type === 'value' ? (reveal.balance_cents ?? reveal.value_cents) : null, // an Offer has no monetary balance
            expiresAt: reveal.expires_at,
            viewUrl: `${process.env.LG_FRONTEND_URL}/gifts/reveal/${req.params.secure_token}/gift`,
            locale,
          });
        })
        .catch((err) => console.error('[lg.public] Gift Revealed email failed (non-fatal):', err.message));
    }

    // Gift Flow V4.4 (migration 228): the card as bought; a skipped card carries no message / video.
    const card = await cardForInstance(reveal.id).catch(() => null);
    const cardOff = card?.card_enabled === false;
    // Gebruik & Contact V2.6: "Zo gebruik je jouw Gift" (null when unreadable)
    const usageGuide = await usageGuideForInstance(reveal.id);
    return res.status(200).json({
      usage_guide: usageGuide,
      gift_id_public:  viewerIsSender ? null : exposableGiftIdPublic(reveal, isVoucherUsable(voucherSource)),
      gift_code:       voucher.gift_code,
      voucher,
      sender_view:     viewerIsSender,
      type:            reveal.type,
      // Client doc "LG - Review" point 6 — lets the frontend pick the
      // "For Myself" opening-page variant directly from the real purchase
      // choice, instead of inferring it from `recipient_name` being null.
      is_gift:         reveal.is_gift,
      sender_name:     reveal.sender_name ?? reveal.buyer_name,
      card:            await toRevealCard(reveal),
      recipient_name:  reveal.recipient_name,
      personal_message: cardOff ? null : reveal.personal_message,
      video_message_url: cardOff ? null : await getPlaybackUrl(reveal.video_message_url ?? null), // private bucket: a fresh signed link, never the raw stored URL
      card_enabled: !cardOff,
      card_copy: card?.card_copy ?? null,
      card_emoji: card?.card_emoji ?? null,
      card_display_name: card?.card_display_name ?? null,
      // UXUI pack §10 ("Card experience") — see getRevealTeaser's own
      // comment on this same field; included here too so the `reveal`-phase
      // route (always-unwrapped, e.g. post-signup redirect — no teaser
      // fetch happens there) still gets the right card style.
      occasion:        reveal.occasion ?? null,
      gift:            reveal.gift,
      location:        reveal.location,
      value_cents:     reveal.value_cents,
      balance_cents:   reveal.balance_cents,
      status:          reveal.status,
      expires_at:      reveal.expires_at,
      delivered_at:    reveal.delivered_at,
      redeemed_at:     redeemedAt,
      qr_code_base64:  qrCodeBase64,
      locale:          reveal.payment?.locale ?? 'nl',
      // Gift Wrapped 2.0 (#52 part B): the recipient gets exactly the presentation that was bought. For Wrapped, the immutable story
      // version that was previewed and paid (without anything about what the buyer paid); Classic is unchanged (story null).
      card_style:      reveal.card_style ?? 'classic',
      story:           reveal.card_style === 'wrapped' ? await withPlayableVideo(toRecipientStory(await getStoryById(reveal.wrapped_story_id))) : null,
    });
  } catch (err) {
    console.error('[lg.public] getReveal error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/**
 * GET /api/lg/reveal/:secure_token/teaser — the client's "pre-reveal page"
 * (item 7): the recipient lands here straight from the email's "Open your
 * gift" button and must NOT be able to see the gift's name, business,
 * value, image, QR, or secret code until they explicitly tap "Unwrap your
 * gift" — at which point the frontend calls the real `getReveal` above for
 * the full payload.
 *
 * A REAL, pre-existing gap this closes, not just new-feature plumbing:
 * `getReveal` above always returned the ENTIRE payload — including the
 * actual QR/redemption code — the moment the token's owner GET the page at
 * all, regardless of which frontend "phase" it was rendered as. The old
 * Landing screen only chose not to DISPLAY those fields; they were already
 * sitting in the browser's network response and JS memory, inspectable via
 * devtools before ever clicking through. This endpoint is the actual fix —
 * the sensitive fields now never leave the server until the recipient has
 * genuinely taken the unwrap action.
 *
 * For a dead status (refunded/cancelled/expired/redeemed) there's no
 * surprise left to protect, so this returns the exact same shape `getReveal`
 * does for those cases (title/location included) — the frontend can render
 * the dead-state screen directly from teaser data with no second call.
 */
/**
 * The Gift Card as bought (LocalGifts 1.0 section 6, A1): the frozen title / subtitle + the theme and art of the content version that was sold,
 * not of the live template (CARD01 on an old Gift is the Birthday card, not Noir). null = no card (older gifts).
 */
async function toRevealCard(reveal) {
  if (!reveal.card_template_id) return null;
  const look = await getFrozenCardLook({ templateId: reveal.card_template_id, contentVersion: reveal.card_content_version });
  return {
    template_code: reveal.card_template?.code ?? null,
    theme: look.theme,
    art_version: look.art_version,
    title: reveal.card_title ?? null,
    subtitle: reveal.card_subtitle ?? null,
    content_version: reveal.card_content_version ?? null,
  };
}

export async function getRevealTeaser(req, res) {
  try {
    const reveal = await getRevealByToken(req.params.secure_token);
    if (!reveal) {
      return res.status(404).json({ error: 'Gift not found' });
    }

    const locale = reveal.payment?.locale ?? 'nl';

    // Gift security (7 Dec 2026): before the Receipt code is entered on this device (shared Gift), or for anyone but the owner of a saved
    // Gift, nothing about the Gift goes out: no names, message, video, card, occasion or status. `access` tells the page which screen to show.
    const viewer = req.headers?.authorization || req.cookies?.customer_token ? await getOptionalCustomer(req) : null;
    const gate = await giftLinkAccess(reveal, { viewer, accessToken: accessTokenFrom(req) });
    if (gate.access !== RECEIPT_ACCESS.OPEN) {
      res.set('Cache-Control', 'no-store');
      return res.status(200).json({ access: gate.access, status: null, locale });
    }

    if (DEAD_STATUSES.includes(reveal.status)) {
      return res.status(200).json({
        status: reveal.status,
        gift_id_public: exposableGiftIdPublic(reveal, false),
        type: reveal.type,
        gift: reveal.gift,
        location: reveal.location,
        locale,
        refunded_at: reveal.status === GIFT_INSTANCE_STATUS.REFUNDED ? reveal.refunded_at : null,
      });
    }

    if (reveal.status === GIFT_INSTANCE_STATUS.EXPIRED || reveal.status === GIFT_INSTANCE_STATUS.REDEEMED) {
      // Same reasoning — an expired/already-used gift has nothing left to
      // "surprise" the recipient with, so the dead-state screen can render
      // straight from this call too.
      const redeemedAt = reveal.status === GIFT_INSTANCE_STATUS.REDEEMED
        ? (await getLatestRedemptionAt([reveal.id])).get(reveal.id) ?? null
        : null;
      return res.status(200).json({
        status: reveal.status,
        gift_id_public: exposableGiftIdPublic(reveal, false),
        type: reveal.type,
        gift: reveal.gift,
        location: reveal.location,
        locale,
        card_style: reveal.card_style ?? 'classic', // a used / expired Wrapped gift can still replay its story
        expires_at: reveal.expires_at,
        redeemed_at: redeemedAt,
      });
    }

    // Pre-launch QA fix (point 18) — explicit now, not accidental: a
    // `scheduled` instance (not yet due) previously fell straight into the
    // "alive" fallback below, which only happened to be safe because the
    // service's own minimal payload for a non-revealable status doesn't
    // carry `buyer_name`/`recipient_name`/`personal_message` at all (they
    // read as `undefined` and got silently dropped by JSON.stringify) —
    // fragile, not a real guarantee. Made explicit via the same
    // `isRevealable()` source of truth `getReveal` above now uses: nothing
    // but the bare status goes out before delivery has actually happened.
    if (!isRevealable(reveal.status)) {
      return res.status(200).json({ status: reveal.status, locale });
    }

    // Alive (delivered / partially_redeemed / delivery_failed) — the ONLY
    // fields safe to hand over before the recipient has actually unwrapped.
    // Gift Flow V4.4 (migration 228): the card as bought. Texts only, nothing about the Gift itself; a skipped card has no message/video.
    const card = await cardForInstance(reveal.id).catch(() => null);
    const cardOff = card?.card_enabled === false;
    const purchaseFlow = await getPurchaseFlowForInstance(reveal.id).catch(() => ({ mode: null, token: null }));
    return res.status(200).json({
      status: reveal.status,
      card_style: reveal.card_style ?? 'classic', // Wrapped opens as a story after Unwrap; the story itself comes with the full reveal
      // Client doc "LG - Review" point 6 — same reasoning as getReveal above.
      is_gift: reveal.is_gift,
      sender_name: reveal.sender_name ?? reveal.buyer_name,
      card: await toRevealCard(reveal),
      recipient_name: reveal.recipient_name,
      personal_message: cardOff ? null : reveal.personal_message,
      video_message_url: cardOff ? null : await getPlaybackUrl(reveal.video_message_url ?? null), // private bucket: a fresh signed link, never the raw stored URL
      card_enabled: !cardOff,
      card_copy: card?.card_copy ?? null,
      card_emoji: card?.card_emoji ?? null,
      card_display_name: card?.card_display_name ?? null,
      // UXUI pack §10 ("Card experience") — "card style selected
      // automatically based on the chosen occasion," direct user request.
      // Safe to hand over pre-unwrap (unlike the gift's own name/value/QR)
      // — it's cosmetic, not something that spoils the surprise, and the
      // closed/open card art needs it immediately (before unwrap) to
      // render the right style from the very first paint.
      occasion: reveal.occasion ?? null,
      // Gift Reveal V10: page 1/4 copy for the buyer's occasion (frozen at purchase; universal fallback). Contains nothing about the Gift.
      occasion_reveal: await revealOccasionForInstance(reveal.id, reveal.occasion),
      // First opening plays the four-stage Reveal; later visits open the static Gift page (client answer 7, 10 Nov 2026).
      opened: !!reveal.revealed_at,
      // 23 Nov 2026: Self Receive + Gift Reveal - the owner (whoever holds this secure link) gets the separate Reveal-only share link.
      reveal_share_token: reveal.is_gift === false && !cardOff ? purchaseFlow.token : null,
      // 30 Nov 2026: the owner sees to whom the Reveal was emailed and whether it was opened (never the Reveal recipient's email address)
      reveal_share_delivery: reveal.is_gift === false && !cardOff && purchaseFlow.token ? await revealShareDeliveryForOwner(reveal.id) : null,
      // a Self Receive Gift with a chosen Gift Reveal reads like any personal Reveal (not the automatic self-gift wording)
      personalised: purchaseFlow.mode === 'guided' || purchaseFlow.mode === 'editor',
      // V9 (3 Dec 2026): a Gift sent with an Invitation opens as that invitation (envelope -> front -> back -> "Bekijk de Gift"). The
      // invitation's own public view only: it carries nothing of the Gift and never changes who owns or redeems it.
      invitation: cardOff ? null : await invitationForInstance(reveal.id).catch(() => null),
      locale,
    });
  } catch (err) {
    console.error('[lg.public] getRevealTeaser error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/**
 * GET /api/lg/reveal-share/:share_token - the Reveal-only link of a Self Receive Gift (client brief 23 Nov 2026, section 10).
 *
 * Returns exactly what the four-part Gift Reveal shows (occasion copy, the card texts, names, message, video, and a code-free Gift summary
 * for slide 4) and NOTHING that gives access to the Gift: no secure Gift link, QR code, Gift code, public Gift id, balance, expiry, owner or
 * claim. Opening it never marks the Gift as revealed and never attaches it to an account (there is no claim endpoint on this token).
 */
export async function getRevealShare(req, res) {
  try {
    const found = await getRevealShareByToken(req.params.share_token);
    if (found.state === 'not_found') return res.status(404).json({ error: 'not_found' });
    if (found.state === 'unavailable') return res.status(410).json({ error: 'unavailable', status: 'unavailable' });
    const r = found.row;
    const card = await cardForInstance(r.id).catch(() => null);
    if (card?.card_enabled === false) return res.status(404).json({ error: 'not_found' }); // no Gift Reveal was chosen: nothing to share
    const delivery = await getRevealShareDelivery(r.id).catch(() => null); // 30 Nov 2026: the person named on Step 3 (name only)
    return res.status(200).json({
      status: 'ok',
      shared: true,
      sender_name: r.sender_name ?? r.buyer_name ?? null,
      recipient_name: delivery?.recipient_name ?? r.recipient_name ?? null,
      personal_message: r.personal_message ?? null,
      video_message_url: await getPlaybackUrl(r.video_message_url ?? null),
      card_enabled: true,
      card_copy: card?.card_copy ?? null,
      card_emoji: card?.card_emoji ?? null,
      card_display_name: card?.card_display_name ?? null,
      occasion: r.occasion ?? null,
      occasion_reveal: await revealOccasionForInstance(r.id, r.occasion),
      invitation: await invitationForInstance(r.id).catch(() => null), // V9: the invitation sequence, then the code-free Gift below
      gift: {
        type: r.type,
        title_nl: r.gift?.title_nl ?? null,
        title_en: r.gift?.title_en ?? null,
        value_cents: r.type === 'value' ? (r.value_cents ?? null) : null,
        business_name: r.location?.name ?? null,
        city: r.location?.city?.name ?? null,
      },
      locale: r.payment?.locale ?? 'nl',
    });
  } catch (err) {
    console.error('[lg.public] getRevealShare error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/** The owner's view of the Reveal email: name + sent / opened moments, no email address. */
async function revealShareDeliveryForOwner(instanceId) {
  const d = await getRevealShareDelivery(instanceId).catch(() => null);
  return d ? { recipient_name: d.recipient_name, sent_at: d.sent_at, opened_at: d.opened_at } : null;
}

/**
 * POST /api/lg/reveal-share/:share_token/opened - the Reveal recipient opened the link from their email (30 Nov 2026, checkout brief 02).
 * Marks the REVEAL as opened (gift_instances.reveal_share_opened_at, first time only); the Gift's own revealed_at, delivered_at and status
 * are never touched, and nothing about the Gift is returned. Always 204 for a well-formed token, so it reveals nothing either way.
 */
export async function markRevealShareOpenedHandler(req, res) {
  try {
    await markRevealShareOpened(req.params.share_token);
    return res.status(204).end();
  } catch (err) {
    console.error('[lg.public] markRevealShareOpened error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
