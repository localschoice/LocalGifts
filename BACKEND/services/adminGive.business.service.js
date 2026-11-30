/**
 * services/adminGive.business.service.js
 *
 * Give Admin (track 02) — TASK 2: Business Detail (spec §4). Admin reads
 * existing business/location data plus Give-derived readiness — computed
 * live by the SAME production functions the customer Give engine and
 * track 02 TASK 1's Match Preview precedent (`getGivePlaces`) already use
 * (`services/lg.give.service.js:isHardEligible`/`hasFiniteCoordinates`),
 * never a second hand-rolled eligibility pass (spec §2: "these values are
 * derived by the same production service used by the customer Give flow").
 *
 * `selectableForGive = business LIVE + valid location + at least one
 * Give-eligible Gift` (spec §4) — the three checks below map 1:1 onto that
 * formula and its three named reason codes.
 */

import { getBusinessPreferences } from './business.preferences.service.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { googlePlacesEnabled, placeLocation, placeRating } from '../lib/googlePlaces.js';
import { getLocationLinks, linkPlaceManually } from './googlePlaceLinks.service.js';
import { fetchGiveCandidateGifts, isHardEligible, hasFiniteCoordinates } from './lg.give.service.js';
import { GIVE_ROUTE, GIVE_BUDGET } from '../constants/give.js';
import { CAPABILITY } from '../constants/businessCapabilities.js';

const REASON = {
  BUSINESS_NOT_LIVE: 'BUSINESS_NOT_LIVE',
  INVALID_LOCATION: 'INVALID_LOCATION',
  NO_ELIGIBLE_GIFTS: 'NO_ELIGIBLE_GIFTS',
};

/**
 * Admin "LocalGifts vs LocalChoice" locations split, direct user request —
 * there is no `locations`-level product flag anywhere in this schema (both
 * products share one `locations` table). The most defensible real signal,
 * checked directly rather than assumed: a location is a genuine LocalGifts
 * business if it either (a) has at least one row in `gifts`, or (b) its
 * owning partner has the `gifts` business capability enabled — (b) alone
 * would miss a real, common case this project's own LG test fixtures hit
 * constantly: a location with real Gifts but no partner account at all
 * (partner_id null — 82/119 real locations, per this file's own
 * getBusinessDetail comment), and (a) alone would miss a LIVE LG business
 * that's onboarded but hasn't created its first Gift yet. Exported so both
 * this file's own `listBusinesses` (the Give Admin Businesses directory —
 * genuinely, this list should only ever show real LG businesses, not
 * stray LocalChoice locations that happened to match a name search; a real
 * gap this task's own investigation surfaced) and the new `/admin/locations`
 * LocalGifts toggle (`admin.locations.service.js`) can filter identically
 * without duplicating the query.
 *
 * @returns {Promise<Set<string>>}
 */
export async function getLgLocationIds() {
  const { data: giftLocations, error: giftErr } = await supabaseAdmin.from('gifts').select('location_id');
  if (giftErr) throw giftErr;
  const ids = new Set((giftLocations ?? []).map((g) => g.location_id));

  const { data: capablePartners, error: capErr } = await supabaseAdmin
    .from('business_capabilities')
    .select('partner_id')
    .eq('capability', CAPABILITY.GIFTS)
    .eq('enabled', true);
  if (capErr) throw capErr;
  const capablePartnerIds = (capablePartners ?? []).map((c) => c.partner_id);

  if (capablePartnerIds.length) {
    const { data: locationsByPartner, error: locErr } = await supabaseAdmin
      .from('locations')
      .select('id')
      .in('partner_id', capablePartnerIds);
    if (locErr) throw locErr;
    (locationsByPartner ?? []).forEach((l) => ids.add(l.id));
  }

  return ids;
}

/**
 * `geocoding_status` — real design call (this task's own brief, stated
 * again here): computed live, not a stored column, matching this
 * codebase's established "live computation, no materialized column"
 * precedent (`lg.public.service.js`, cited across track 01). `FAILED` is
 * part of the enum for forward-compatibility with a future automated
 * geocoding backfill job (`docs/KNOWN_ISSUES.md` #10) but is NOT reachable
 * by any real code path today — no automated geocoding attempt exists
 * anywhere in this codebase; the only two write paths (self-registration's
 * map picker, and this task's own admin re-geocode action below) always
 * require a human to pick a real result before saving. Stated plainly, not
 * silently built as dead code with no way to verify it.
 */
function geocodingStatus(coordinates) {
  return hasFiniteCoordinates(coordinates) ? 'VALID' : 'NEEDS_REVIEW';
}

/**
 * Direct user request — a real browse/search entry point into Business
 * Detail, living inside the Give section's own nav instead of only being
 * reachable via a "Give →" link bolted onto `/admin/locations`' unrelated
 * list (track 02 TASK 6's own nav-gap fix, now superseded by this). Kept
 * deliberately lean — this is a directory, not a second Overview: just
 * enough to find and click through to the real Business Detail page,
 * which already computes the full derived Give readiness.
 *
 * @param {{ search?: string, onboardingStatus?: string, page?: number, limit?: number }} opts
 */
export async function listBusinesses({ search, onboardingStatus, page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  // Real bug fix found while building the /admin/locations LocalGifts
  // toggle: this directory used to run over the ENTIRE shared `locations`
  // table with no product filter at all — a plain LocalChoice location
  // that happened to match a name search showed up here too, even though
  // "Give Admin Businesses" only ever means real LocalGifts businesses.
  const lgLocationIds = await getLgLocationIds();
  if (lgLocationIds.size === 0) return { businesses: [], page, limit, total: 0 };

  // Admin cleanup (client review 2023-10-26): dashboard cards open this list
  // filtered by the business's onboarding status (e.g. "Businesses LIVE").
  let idsToList = [...lgLocationIds];
  if (onboardingStatus) {
    const { data: partnerRows, error: pErr } = await supabaseAdmin.from('partners').select('id').eq('onboarding_status', onboardingStatus);
    if (pErr) throw pErr;
    if (!partnerRows?.length) return { businesses: [], page, limit, total: 0 };
    const { data: locRows, error: lErr } = await supabaseAdmin.from('locations').select('id').in('partner_id', partnerRows.map((r) => r.id)).in('id', idsToList);
    if (lErr) throw lErr;
    idsToList = (locRows ?? []).map((r) => r.id);
    if (idsToList.length === 0) return { businesses: [], page, limit, total: 0 };
  }

  let query = supabaseAdmin
    .from('locations')
    .select('id, name, category, active, coordinates, city:cities(id, name)', { count: 'exact' })
    .in('id', idsToList)
    .order('name', { ascending: true })
    .range(from, to);

  if (search) query = query.ilike('name', `%${search}%`);

  const { data, error, count } = await query;
  if (error) throw error;

  const businesses = (data ?? []).map((loc) => ({
    id: loc.id,
    name: loc.name,
    category: loc.category,
    active: loc.active,
    city: loc.city?.name ?? null,
    geocoding_status: geocodingStatus(loc.coordinates),
  }));

  return { businesses, page, limit, total: count ?? 0 };
}

export async function getBusinessDetail(locationId) {
  const { data: location, error: locationError } = await supabaseAdmin
    .from('locations')
    .select('id, name, category, description_nl, description_en, address, postcode, city_id, website, contact, opening_hours, weekly_hours, images, order_link, book_link, coordinates, active, partner_id, give_admin_notes, card_slogan_nl, card_slogan_en, created_at, updated_at, city:cities(id, name)')
    .eq('id', locationId)
    .maybeSingle();
  if (locationError) throw locationError;
  if (!location) return null;

  let partner = null;
  if (location.partner_id) {
    const { data, error } = await supabaseAdmin
      .from('partners')
      .select('id, name, onboarding_status, status, active')
      .eq('id', location.partner_id)
      .maybeSingle();
    if (error) throw error;
    partner = data;
  }

  const { data: gifts, error: giftsError } = await supabaseAdmin
    .from('gifts')
    .select('id, title_en, title_nl, status')
    .eq('location_id', locationId)
    .order('created_at', { ascending: false });
  if (giftsError) throw giftsError;

  // Reuses the exact engine the customer flow and getGivePlaces() both call
  // — no reference point needed (`lat`/`lng: null`) since PLACE-route
  // eligibility never applies a radius (see lg.give.service.js:eligibilityReasons,
  // the same rule TASK 11's own cross-task verification confirmed live).
  const candidates = await fetchGiveCandidateGifts({ lat: null, lng: null });
  const businessCandidates = candidates.filter((c) => c.business_id === locationId);
  const placeQuery = {
    route: GIVE_ROUTE.PLACE,
    budget: GIVE_BUDGET.ANY, // readiness has no budget qualifier — spec §4's formula is budget-blind, matching isPlaceEligible()'s own precedent
    selected_place_id: locationId,
    radius_km: undefined,
    category: null,
    preferences: new Set(),
    occasion: null,
  };
  const hasEligibleGift = businessCandidates.some((gift) => isHardEligible(gift, placeQuery));

  const reasons = [];
  if (!location.active) reasons.push(REASON.BUSINESS_NOT_LIVE);
  if (!hasFiniteCoordinates(location.coordinates)) reasons.push(REASON.INVALID_LOCATION);
  if (!hasEligibleGift) reasons.push(REASON.NO_ELIGIBLE_GIFTS);

  // Zaakvoorkeuren (client answer 10): what the business chose, read-only for Admin. Never blocks this page.
  const businessPreferences = await getBusinessPreferences(location.id).catch(() => null);

  return {
    id: location.id,
    name: location.name,
    active: location.active,
    business_preferences: businessPreferences,
    // Direct user request ("it should show all info and admin be able to
    // edit any") — this used to return only the fields the read-only
    // Status/Location/Give-Settings sections needed. Now surfaces every
    // real, LG-relevant field on this shared `locations` row (name,
    // category, bilingual description, website, contact, opening hours,
    // photos) — the SAME columns the business's own self-service profile
    // page (`local-gifts` app, `business.profile.service.js`) already
    // reads/writes, deliberately excluding only the genuinely LC-only
    // concepts (main_category_id/labels, deals, menu, order/book links,
    // fulfilment flags, "why selected") this task's own investigation
    // confirmed don't apply to a LocalGifts business.
    category: location.category,
    description_nl: location.description_nl,
    description_en: location.description_en,
    website: location.website,
    contact: location.contact ?? {},
    opening_hours: location.opening_hours ?? {},
    weekly_hours: location.weekly_hours ?? null,
    images: location.images ?? [],
    card_slogan_nl: location.card_slogan_nl ?? null,
    card_slogan_en: location.card_slogan_en ?? null,
    // Surfaced ONLY so the edit form can re-assert a consistent
    // order_active/book_active pair on every save (see
    // GiveBusinessEditForm.jsx's own comment) — genuinely LC-only
    // ordering/booking concepts otherwise, never shown/editable here.
    order_link: location.order_link,
    book_link: location.book_link,
    // `partners.onboarding_status` is a genuinely DIFFERENT concept from
    // `locations.active` (confirmed: 82/119 real locations have no
    // `partner_id` at all — admin-managed directly, never went through
    // self-registration) — null, not a guessed default, when there's no
    // partner to have an onboarding lifecycle in the first place.
    partner: partner ? { id: partner.id, name: partner.name, onboarding_status: partner.onboarding_status, status: partner.status } : null,
    location: {
      address: location.address,
      postcode: location.postcode,
      city: location.city?.name ?? null,
      // No `country` column exists anywhere in this schema — this product
      // is NL-only today (geocode.service.js's own Nominatim call already
      // hardcodes `countrycodes=nl`) — not fabricated as a stored field.
      coordinates: location.coordinates ?? null,
      updated_at: location.updated_at,
    },
    geocoding_status: geocodingStatus(location.coordinates),
    give_admin_notes: location.give_admin_notes,
    find_here: await getFindHereSetting(location.id),
    google_place: await getGooglePlaceSetting(location.id),
    selectable_for_give: reasons.length === 0,
    selectable_for_give_reasons: reasons,
    // TASK 6 NL/EN audit fix: this used to resolve down to a single `title`
    // (title_en || title_nl), silently dropping whichever locale wasn't
    // picked — a real content field (spec §10), not UI chrome, so both
    // must stay available. `title` kept for display-order convenience;
    // both real fields also included now.
    gifts: (gifts ?? []).map((g) => ({ id: g.id, title: g.title_en || g.title_nl, title_en: g.title_en, title_nl: g.title_nl, status: g.status })),
  };
}

/**
 * Store Page tile 4 "Hier kom je voor" (ONE MASTER 13 Nov 2026 §08, migration 222): Admin picks and orders 1-3 existing canonical
 * offerings (give3_options, kind offer or cuisine). `available: false` until migration 222 is applied.
 */
export async function getFindHereSetting(locationId) {
  const [{ data: loc, error }, { data: options, error: optErr }] = await Promise.all([
    supabaseAdmin.from('locations').select('find_here_option_ids').eq('id', locationId).maybeSingle(),
    supabaseAdmin.from('give3_options').select('id, kind, key, label_nl, label_en, display_order').in('kind', ['offer', 'cuisine']).eq('active', true).order('kind').order('display_order'),
  ]);
  if (error && /find_here_option_ids/.test(error.message ?? '')) return { available: false, selected: [], options: [] };
  if (error) throw error;
  if (optErr) throw optErr;
  return { available: true, selected: loc?.find_here_option_ids ?? [], options: options ?? [] };
}

export const FIND_HERE_MAX = 3;

/** Validates and stores the ordered ids. Returns { ok: true } or { ok: false, error }. */
export async function setFindHere(locationId, optionIds) {
  if (!Array.isArray(optionIds)) return { ok: false, error: 'invalid_body' };
  const ids = optionIds.filter(Boolean);
  if (ids.length > FIND_HERE_MAX) return { ok: false, error: 'max_3' };
  if (new Set(ids).size !== ids.length) return { ok: false, error: 'duplicate' };
  if (ids.length) {
    const { data, error } = await supabaseAdmin.from('give3_options').select('id').in('kind', ['offer', 'cuisine']).eq('active', true).in('id', ids);
    if (error) throw error;
    if ((data ?? []).length !== ids.length) return { ok: false, error: 'invalid_option' };
  }
  const { error } = await supabaseAdmin.from('locations').update({ find_here_option_ids: ids.length ? ids : null }).eq('id', locationId);
  if (error) throw error;
  return { ok: true };
}

/**
 * Store Page Google rating (migration 226): the Google listing linked to this business. `available: false` until 226 is applied;
 * `configured: false` while no Google key is set.
 */
export async function getGooglePlaceSetting(locationId) {
  const { data, error } = await supabaseAdmin.from('locations').select('google_place_id').eq('id', locationId).maybeSingle();
  if (error && /google_place_id/.test(error.message ?? '')) return { available: false, configured: googlePlacesEnabled(), place_id: null, rating: null };
  if (error) throw error;
  // Client answer 4 (30 Nov 2026, migration 253): the link in use (auto / approved), uncertain suggestions and rejected / unlinked ones.
  const links = await getLocationLinks(locationId).catch((e) => { console.error('[adminGive] google links not read:', e.message); return null; });
  const placeId = links?.available ? (links.live?.place_id ?? null) : (data?.google_place_id ?? null);
  const rating = placeId ? await placeRating(placeId).catch(() => null) : null;
  return { available: true, configured: googlePlacesEnabled(), place_id: placeId, rating, links };
}

/** Links (or with null unlinks) the Google listing. The ID is checked against Google before it is saved. With migration 253 this is an
 * Admin-approved link (services/googlePlaceLinks.service.js); before it, only locations.google_place_id is written. */
export async function setGooglePlace(locationId, placeId, { adminId } = {}) {
  try {
    return await linkPlaceManually(locationId, placeId, { adminId });
  } catch (e) {
    if (e?.code !== 'links_unavailable') throw e;
  }
  if (placeId == null || placeId === '') {
    const { error } = await supabaseAdmin.from('locations').update({ google_place_id: null }).eq('id', locationId);
    if (error) throw error;
    return { ok: true };
  }
  if (typeof placeId !== 'string' || !/^[A-Za-z0-9_-]{10,300}$/.test(placeId)) return { ok: false, error: 'invalid_place_id' };
  if (!googlePlacesEnabled()) return { ok: false, error: 'google_not_configured' };
  const place = await placeLocation(placeId).catch(() => null);
  if (!place?.place_id) return { ok: false, error: 'place_not_found' };
  const { error } = await supabaseAdmin.from('locations').update({ google_place_id: place.place_id }).eq('id', locationId);
  if (error) throw error;
  return { ok: true };
}
