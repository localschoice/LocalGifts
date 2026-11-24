/**
 * services/business.profile.service.js
 *
 * Data layer for the Business OS "Profile" page — partner self-management
 * of their own location's public data. Same `locations` row admin already
 * manages via admin.locations.service.js; every write is scoped through a
 * location owned by the calling partner (assertOwnedLocation), mirroring
 * business.offers.service.js / business.deals.service.js.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { resolveNearestCityId } from './cityResolver.service.js';
import { assertFieldsNotLocked, MATERIAL_LOCATION_FIELDS, REVIEWED_LOCATION_FIELDS } from './business.onboarding.service.js';
import { getActiveChangeRequest, stageOrMergeProfileChange } from './locationProfileChange.service.js';
import { sameFieldValue } from './changeRequest.stage.js';
import * as gallery from './business.gallery.service.js';
import { getWeeklyPeriods } from '../lib/openingHours.js';

const PROFILE_SELECT = `
  id, name, kvk_number, category, main_category_id, description_nl, description_en,
  why_selected_intro_nl, why_selected_intro_en,
  address, city_id, coordinates, website, contact, images,
  opening_hours, weekly_hours, timezone, image_meta, social_links, active,
  cuisine_tags, place_type, meal_times, dietary_tags,
  store_type, product_tags, features, experience_type, suitable_for, indoor_outdoor, service_location,
  main_category:main_categories(id, name, slug),
  city_detail:cities(id, name, area:areas(id, name))
`;

/**
 * @returns {Promise<object|null>} the location row if owned by this partner, else null
 */
export async function assertOwnedLocation(locationId, partnerId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, partner_id')
    .eq('id', locationId)
    .eq('partner_id', partnerId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function getProfile(locationId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select(PROFILE_SELECT)
    .eq('id', locationId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * For the business's own screens: the live row, plus what is waiting for Admin. `pending_change.fields` is what the form shows and sends back;
 * everything else in the app keeps reading the live values.
 */
export async function getProfileForBusiness(locationId) {
  const profile = await getProfile(locationId);
  if (!profile) return null;
  const active = await getActiveChangeRequest(locationId);
  return { ...profile, pending_change: active ? { id: active.id, status: active.status, fields: active.proposed_fields } : null };
}

// Fields a partner may set directly on their own location. Deliberately
// excludes slug, partner_id, rating(_count), category labels, order/book
// links, dine_in/pickup/delivery_available (see the Profile plan for why),
// and dietary_tags — that one is system-derived only, recomputed from this
// location's offers by services/locations.tags.service.js, and must never
// be accepted from a partner PATCH body even if present.
const PROFILE_EDITABLE_FIELDS = [
  // Client message (LG_20 section 2): a business does not choose a category, Admin does per Gift. `category`/`main_category_id` are
  // gone from this list; controllers/business.profile.controller.js rejects any attempt to change them.
  'name', 'kvk_number', 'description_nl', 'description_en',
  'why_selected_intro_nl', 'why_selected_intro_en',
  'address', 'city_id', 'coordinates', 'website', 'contact',
  'opening_hours', 'social_links', 'active',
  'cuisine_tags', 'place_type', 'meal_times',
  'store_type', 'product_tags', 'features', 'experience_type', 'suitable_for', 'indoor_outdoor', 'service_location',
];

export async function updateProfile(locationId, fields) {
  // Onboarding State Machine Rework (Tracks 03+04, TASK 1) — material-field
  // lock. Only relevant to a self-registered business's own location, which
  // is why this reads onboarding_status via the location's partner rather
  // than assuming — an admin-managed location (partner_id null, or a
  // 'live'-by-default partner, see migration 136's own header comment) is
  // never in a locked range and this is a harmless no-op for it.
  const { data: currentLocation, error: ownerErr } = await supabaseAdmin
    .from('locations')
    .select(`id, partner_id, ${REVIEWED_LOCATION_FIELDS.join(', ')}, partner:partners(onboarding_status)`)
    .eq('id', locationId)
    .maybeSingle();
  if (ownerErr) throw ownerErr;
  const onboardingStatus = currentLocation?.partner?.onboarding_status;
  assertFieldsNotLocked(onboardingStatus, fields, MATERIAL_LOCATION_FIELDS);

  const patch = {};
  for (const key of PROFILE_EDITABLE_FIELDS) {
    if (fields[key] !== undefined) patch[key] = fields[key];
  }

  // A4: once saved per day (PUT /hours), `weekly_hours` is the source. An old one-range-for-all-days form must not flatten it.
  if (currentLocation?.weekly_hours) delete patch.opening_hours;

  // 2026-09-07, direct user bug fix: auto-resolve city_id from the real
  // coordinates whenever they're being set/changed AND the caller didn't
  // already explicitly send a city_id of their own — see
  // cityResolver.service.js's own doc comment for why this data gap
  // exists in the first place. Never overrides an explicit city_id.
  //
  // Client doc "LG - Review" point 7 fix: this used to only ASSIGN
  // `city_id` when a match was found (`if (nearestCityId) ...`), which left
  // a STALE, now-wrong city_id in place whenever the pin moved somewhere
  // with no real nearby city (e.g. re-picking the address moved the pin
  // from near Zandvoort to Katwijk, ~25km away) — the coordinates would
  // update but the old city_id would silently survive unrelated to them.
  // Now always assigns, including `null`, so an address update that no
  // longer matches any real active city correctly clears it instead of
  // leaving a wrong fallback behind.
  // A live business's form resends its unchanged pin on every save. Resolving again could then propose a different city for a description edit.
  const pinUnchanged = onboardingStatus === 'live' && sameFieldValue(patch.coordinates, currentLocation?.coordinates);
  if (patch.coordinates && fields.city_id === undefined && !pinUnchanged) {
    patch.city_id = await resolveNearestCityId(patch.coordinates.lat, patch.coordinates.lng);
  }

  // Direct client request (2026-09-16), since extended to every customer-visible field: once LIVE these go through Admin review before they
  // take effect — see locationProfileChange.service.js's own header comment. The pre-live lock above governs every earlier status. Only
  // what is left in `restPatch` (`active`) still applies immediately.
  let restPatch = patch;
  let changeRequest = null;
  if (onboardingStatus === 'live' && currentLocation) {
    ({ restPatch, changeRequest } = await stageOrMergeProfileChange(locationId, currentLocation.partner_id, patch, currentLocation, { baseRequestId: fields.pending_change_id }));
  }

  if (Object.keys(restPatch).length > 0) {
    const { error } = await supabaseAdmin
      .from('locations')
      .update(restPatch)
      .eq('id', locationId);
    if (error) throw error;
  }

  const profile = await getProfileForBusiness(locationId);
  return { ...profile, pending_change_request: changeRequest };
}

// ---------- gallery images ----------
// The older profile-page buttons. Same `locations.images` as the A4 gallery screen, so they go through business.gallery.service.js: one path
// for the review rule, on whichever screen a photo is changed.

const photoUrls = (photos) => ({ images: photos.map((photo) => photo.url) });

export async function addImage(locationId, url) {
  return photoUrls(await gallery.addPhoto(locationId, url));
}

// "Cover" = images[0] — the Public profile preview always shows that one.
// Moves the given url to the front of the array rather than adding a
// separate cover_image column, so it stays consistent with every other
// place in this codebase that already treats images[0] as the primary image.
export async function setCoverImage(locationId, url) {
  const existing = (await gallery.getGallery(locationId)).map((photo) => photo.url);
  if (!existing.includes(url)) return null;
  return photoUrls(await gallery.reorderPhotos(locationId, [url, ...existing.filter((img) => img !== url)]));
}

export async function removeImage(locationId, url) {
  return photoUrls(await gallery.removePhoto(locationId, url));
}

// ---------- weekly hours ----------

export async function getHours(locationId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, opening_hours, weekly_hours, timezone')
    .eq('id', locationId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** What the hours screen shows: the proposed week while one is waiting for Admin. */
export async function getHoursForBusiness(locationId) {
  const location = await getHours(locationId);
  if (!location) return null;
  const proposed = (await getActiveChangeRequest(locationId))?.proposed_fields ?? {};
  const pendingReview = 'weekly_hours' in proposed || 'opening_hours' in proposed;
  return {
    ...location,
    // Pre-deploy crawl, 23 Nov 2026: every live location still had weekly_hours NULL (only the older opening_hours filled), and the hours
    // screen crashed on it. The week is now always a full object: the saved weekly hours, else derived from opening_hours.
    weekly_hours: 'weekly_hours' in proposed ? proposed.weekly_hours : getWeeklyPeriods(location),
    timezone: location.timezone || 'Europe/Amsterdam',
    opening_hours: 'opening_hours' in proposed ? proposed.opening_hours : location.opening_hours,
    pending_review: pendingReview,
  };
}

// `weekly` is lib/openingHours.js:normalizeWeeklyHours's output. `opening_hours` is rewritten alongside it for readers that only understand
// one range per day (see migration 202). Once LIVE the week goes to Admin, like every other customer-visible field; a temporary change that
// cannot wait goes in a dated exception. The timezone always applies at once (see REVIEWED_LOCATION_FIELDS).
export async function saveHours(locationId, { weekly, legacy, timezone }) {
  const { data: current, error: currentErr } = await supabaseAdmin
    .from('locations')
    .select('id, partner_id, opening_hours, weekly_hours, timezone, partner:partners(onboarding_status)')
    .eq('id', locationId)
    .single();
  if (currentErr) throw currentErr;

  if (!current.partner_id || current.partner?.onboarding_status !== 'live') {
    const { data, error } = await supabaseAdmin
      .from('locations')
      .update({ weekly_hours: weekly, opening_hours: legacy, ...(timezone ? { timezone } : {}) })
      .eq('id', locationId)
      .select('id, opening_hours, weekly_hours, timezone')
      .single();
    if (error) throw error;
    return { ...data, pending_review: false };
  }

  // A location still on one-range `opening_hours` reads back as a week, so saving that same week is no change.
  const patch = { weekly_hours: weekly, opening_hours: legacy };
  const sameAsLive = sameFieldValue(weekly, getWeeklyPeriods(current));
  const { changeRequest } = await stageOrMergeProfileChange(locationId, current.partner_id, patch, sameAsLive ? patch : current, { allowRevert: true });

  if (timezone && timezone !== current.timezone) {
    const { error } = await supabaseAdmin.from('locations').update({ timezone }).eq('id', locationId);
    if (error) throw error;
  }
  const pendingReview = !!changeRequest && 'weekly_hours' in changeRequest.proposed_fields;
  return { id: current.id, weekly_hours: pendingReview ? weekly : current.weekly_hours ?? weekly, opening_hours: legacy, timezone: timezone || current.timezone, pending_review: pendingReview };
}

// ---------- special dates ----------

export async function listSpecialDates(locationId) {
  const { data, error } = await supabaseAdmin
    .from('location_special_dates')
    .select('*')
    .eq('location_id', locationId)
    .order('date', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

// `row` is lib/openingHours.js:normalizeException's already-validated output.
export async function createSpecialDate(locationId, row) {
  const { data, error } = await supabaseAdmin
    .from('location_special_dates')
    .insert({ ...row, location_id: locationId })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getSpecialDateById(dateId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('location_special_dates')
    .select('*')
    .eq('id', dateId)
    .eq('location_id', locationId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function updateSpecialDate(dateId, locationId, row) {
  const { data, error } = await supabaseAdmin
    .from('location_special_dates')
    .update({ ...row, updated_at: new Date().toISOString() })
    .eq('id', dateId)
    .eq('location_id', locationId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSpecialDate(dateId, locationId) {
  const { error } = await supabaseAdmin
    .from('location_special_dates')
    .delete()
    .eq('id', dateId)
    .eq('location_id', locationId);

  if (error) throw error;
}
