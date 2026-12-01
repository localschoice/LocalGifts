/**
 * services/likes.service.js
 *
 * Data layer for the customer "likes" (save/favorite) feature.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { consumerAvailability } from '../lib/availability.js';
import { hasNoSellableAmounts } from '../lib/giftAmounts.js';
import { getEquivalentGiftAlternatives } from './lg.public.service.js';

function serviceError(code, message) {
  const err = new Error(message);
  err.status = 400;
  err.code = code;
  return err;
}

// ─── Review #10 - optional person / occasion link on a favorite ──────────────
// A favorite can be saved person-first, occasion-first, with both, or with
// neither. `person_name` is free text (typically one of Give's recent
// recipients); `occasion_key` is a Give occasion's stable system_key.

const MAX_PERSON_NAME = 60;

async function normalizeLink({ person_name, occasion_key }) {
  const out = {};
  if (person_name !== undefined) {
    const name = typeof person_name === 'string' ? person_name.replace(/\s+/g, ' ').trim() : '';
    if (name.length > MAX_PERSON_NAME) throw serviceError('invalid_person', `person_name must be at most ${MAX_PERSON_NAME} characters`);
    out.person_name = name || null;
  }
  if (occasion_key !== undefined) {
    if (occasion_key === null || occasion_key === '') {
      out.occasion_key = null;
    } else {
      const { data, error } = await supabaseAdmin
        .from('give_taxonomy_items')
        .select('system_key')
        .eq('group', 'occasion')
        .eq('system_key', occasion_key)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw serviceError('invalid_occasion', 'occasion_key must be a Give occasion');
      out.occasion_key = occasion_key;
    }
  }
  return out;
}

// ─── Minimal preference signals (category / type / price band / occasion) ────
// Saving a Gift strengthens them by 1; removing it weakens them by 1. They are
// weakened, never deleted, and never go below 0.

function priceBand(cents) {
  if (cents == null) return null;
  if (cents < 2500) return 'lt_25';
  if (cents < 5000) return '25_50';
  if (cents < 10000) return '50_100';
  return '100_plus';
}

async function adjustSignals(customer_id, signals, delta) {
  for (const { dimension, value } of signals.filter((s) => s.value)) {
    const { data: existing } = await supabaseAdmin
      .from('lg_customer_favorite_signals')
      .select('weight')
      .eq('customer_id', customer_id)
      .eq('dimension', dimension)
      .eq('value', value)
      .maybeSingle();
    const weight = Math.max(0, (existing?.weight ?? 0) + delta);
    const { error } = await supabaseAdmin
      .from('lg_customer_favorite_signals')
      .upsert({ customer_id, dimension, value, weight, updated_at: new Date().toISOString() }, { onConflict: 'customer_id,dimension,value' });
    // Signals are a nice-to-have: never let them fail a save/unsave.
    if (error) console.error('[likes] signal update failed:', error.message);
  }
}

async function giftSignals(gift_id, occasion_key) {
  const { data } = await supabaseAdmin.from('gifts').select('category, type, price_cents').eq('id', gift_id).maybeSingle();
  if (!data) return [];
  return [
    { dimension: 'category', value: data.category },
    { dimension: 'type', value: data.type },
    { dimension: 'price_band', value: priceBand(data.price_cents) },
    { dimension: 'occasion', value: occasion_key ?? null },
  ];
}

/** Likes & Wishlist V3 (1 Dec 2026): a wish likes its source Gift inside lg_wishlist_put; this strengthens the signals for that new Like. */
export async function strengthenGiftSignals(customer_id, gift_id) {
  await adjustSignals(customer_id, await giftSignals(gift_id, null), +1);
}

// ─── Like an entity (idempotent) ─────────────────────────────────────────────

export async function likeEntity(customer_id, entity_type, entity_id, link = {}) {
  const fields = await normalizeLink(link);

  const { data: existing, error: existingError } = await supabaseAdmin
    .from('likes')
    .select('id, occasion_key')
    .eq('customer_id', customer_id)
    .eq('entity_type', entity_type)
    .eq('entity_id', entity_id)
    .maybeSingle();
  if (existingError) throw existingError;

  const { data, error } = await supabaseAdmin
    .from('likes')
    .upsert(
      { customer_id, entity_type, entity_id, ...fields },
      { onConflict: 'customer_id,entity_type,entity_id', ignoreDuplicates: false },
    )
    .select('entity_type, entity_id, created_at, person_name, occasion_key')
    .single();

  if (error) throw error;

  // Only a genuinely NEW save strengthens the signals (a repeat save changes nothing).
  if (!existing && entity_type === 'gift') {
    await adjustSignals(customer_id, await giftSignals(entity_id, data.occasion_key), +1);
  }
  return data;
}

// ─── Edit the person / occasion link of an existing favorite ─────────────────

export async function updateLikeLink(customer_id, entity_type, entity_id, link) {
  const fields = await normalizeLink(link);
  if (!Object.keys(fields).length) throw serviceError('no_fields', 'person_name or occasion_key is required');

  const { data: existing, error: existingError } = await supabaseAdmin
    .from('likes')
    .select('occasion_key')
    .eq('customer_id', customer_id)
    .eq('entity_type', entity_type)
    .eq('entity_id', entity_id)
    .maybeSingle();
  if (existingError) throw existingError;
  if (!existing) return null;

  const { data, error } = await supabaseAdmin
    .from('likes')
    .update(fields)
    .eq('customer_id', customer_id)
    .eq('entity_type', entity_type)
    .eq('entity_id', entity_id)
    .select('entity_type, entity_id, created_at, person_name, occasion_key')
    .single();
  if (error) throw error;

  // The occasion signal follows the favorite's occasion.
  if (entity_type === 'gift' && fields.occasion_key !== undefined && fields.occasion_key !== existing.occasion_key) {
    await adjustSignals(customer_id, [{ dimension: 'occasion', value: existing.occasion_key }], -1);
    await adjustSignals(customer_id, [{ dimension: 'occasion', value: fields.occasion_key }], +1);
  }
  return data;
}

// ─── Unlike an entity (idempotent) ───────────────────────────────────────────

export async function unlikeEntity(customer_id, entity_type, entity_id) {
  const { data: existing } = await supabaseAdmin
    .from('likes')
    .select('occasion_key')
    .eq('customer_id', customer_id)
    .eq('entity_type', entity_type)
    .eq('entity_id', entity_id)
    .maybeSingle();

  const { error } = await supabaseAdmin
    .from('likes')
    .delete()
    .eq('customer_id', customer_id)
    .eq('entity_type', entity_type)
    .eq('entity_id', entity_id);

  if (error) throw error;

  // Removing a favorite WEAKENS its signals (never deletes them).
  if (existing && entity_type === 'gift') {
    await adjustSignals(customer_id, await giftSignals(entity_id, existing.occasion_key), -1);
  }
}

// ─── Lightweight bulk-status: just the liked ID sets ─────────────────────────

export async function getLikedIds(customer_id) {
  const { data, error } = await supabaseAdmin
    .from('likes')
    .select('entity_type, entity_id')
    .eq('customer_id', customer_id);

  if (error) throw error;

  const location_ids = [];
  const deal_ids = [];
  const gift_ids = []; // TASK 20 (LocalGifts Favorites)
  for (const row of data ?? []) {
    if (row.entity_type === 'location') location_ids.push(row.entity_id);
    else if (row.entity_type === 'deal') deal_ids.push(row.entity_id);
    else if (row.entity_type === 'gift') gift_ids.push(row.entity_id);
  }
  // Likes & Wishlist V3 (1 Dec 2026): the wish identities ride along so every heart knows when an unlike needs the "remove from both"
  // confirmation, and every Gift page knows its Wishlist state, without a second request. Never fails the liked-ids read.
  let wish = { wish_source_gift_ids: [], wish_choice_location_ids: [], wish_surprise_gift_ids: [] };
  try {
    const { getWishIdentities } = await import('./lg.wishlist.service.js');
    wish = await getWishIdentities(customer_id);
  } catch (err) {
    console.error('[likes] wish identities unavailable:', err.message);
  }
  return { location_ids, deal_ids, gift_ids, ...wish };
}

// ─── Full hydrated list for the Settings → Likes page ────────────────────────
// Joins against locations/deals at read time; rows whose target no longer
// exists (deleted location or deal) are silently excluded.

export async function getLikedItems(customer_id, entity_type) {
  let query = supabaseAdmin
    .from('likes')
    .select('entity_type, entity_id, created_at, person_name, occasion_key')
    .eq('customer_id', customer_id)
    .order('created_at', { ascending: false });

  if (entity_type) {
    query = query.eq('entity_type', entity_type);
  }

  const { data: likes, error } = await query;
  if (error) throw error;
  if (!likes?.length) return [];

  const locationIds = likes.filter((l) => l.entity_type === 'location').map((l) => l.entity_id);
  const dealIds = likes.filter((l) => l.entity_type === 'deal').map((l) => l.entity_id);
  const giftIds = likes.filter((l) => l.entity_type === 'gift').map((l) => l.entity_id); // TASK 20

  const [locationsById, dealsById, giftsById] = await Promise.all([
    fetchLocationsById(locationIds),
    fetchDealsById(dealIds),
    fetchGiftsById(giftIds),
  ]);

  const items = [];
  for (const like of likes) {
    if (like.entity_type === 'location') {
      const location = locationsById.get(like.entity_id);
      if (!location) continue; // deleted location — exclude
      items.push({
        entity_type: 'location',
        entity_id: like.entity_id,
        liked_at: like.created_at,
        location,
      });
    } else if (like.entity_type === 'deal') {
      const deal = dealsById.get(like.entity_id);
      if (!deal) continue; // deleted deal — exclude
      const location = locationsById.get(deal.location_id) ?? await fetchLocationById(deal.location_id);
      if (!location) continue; // deal's location was deleted — exclude
      items.push({
        entity_type: 'deal',
        entity_id: like.entity_id,
        liked_at: like.created_at,
        deal: {
          id: deal.id,
          title: deal.title_en ?? deal.title_nl ?? deal.title ?? 'Benefit',
          image: deal.image_url ?? null,
          valid_time_end: deal.valid_time_end ?? null,
        },
        location: {
          id: location.id,
          name: location.name,
          slug: location.slug,
        },
      });
    } else if (like.entity_type === 'gift') {
      // TASK 20 (LocalGifts Favorites) — previously a 'gift' row silently
      // fell through to neither branch here and was dropped from every
      // list; this is the real fix, not just the CHECK-constraint widening.
      const gift = giftsById.get(like.entity_id);
      if (!gift) continue; // the Gift row itself no longer exists — nothing to show
      // Direct user decision (2026-09-15): a favorited gift past its
      // `end_date` still shows here (favoriting is a personal record, not a
      // live discovery surface — see the discovery-surface audit that
      // prompted this) but must read as un-clickable/expired rather than a
      // live listing. `expired` is computed here, once, so the frontend
      // never has to re-derive it from a raw timestamp.
      // Review #10 - an unavailable favorite is KEPT and labeled (never silently
      // dropped): its consumer state + reason, and similar Gifts to switch to.
      const availability = consumerAvailability({ gift, location: gift.location });
      items.push({
        entity_type: 'gift',
        entity_id: like.entity_id,
        liked_at: like.created_at,
        person_name: like.person_name ?? null,
        occasion_key: like.occasion_key ?? null,
        gift: {
          ...gift,
          expired: Boolean(gift.end_date && new Date(gift.end_date) < new Date()),
          availability_state: availability.state,
          unavailability_reason: availability.reason,
        }, // same card shape as GET /api/lg/gifts (services/lg.public.service.js:GIFT_CARD_FIELDS) plus `expired` — not reinvented
        similar_gifts: [],
      });
    }
  }

  // Review #10 - similar Gifts for every unavailable favorite (a few each).
  await Promise.all(
    items
      .filter((item) => item.entity_type === 'gift' && item.gift.availability_state !== 'live')
      .map(async (item) => {
        item.similar_gifts = (await getEquivalentGiftAlternatives(item.gift, null)).slice(0, 3);
      })
  );

  return items;
}

async function fetchLocationsById(ids) {
  const map = new Map();
  if (!ids.length) return map;

  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, slug, images, city:cities(name), category, rating')
    .in('id', ids);

  if (error) throw error;
  for (const loc of data ?? []) map.set(loc.id, { ...loc, city: loc.city?.name ?? null });
  return map;
}

async function fetchLocationById(id) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, slug, images, city:cities(name), category, rating')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return data ? { ...data, city: data.city?.name ?? null } : null;
}

// TASK 20 (LocalGifts Favorites) — same field shape as
// services/lg.public.service.js:GIFT_CARD_FIELDS (the Discover gift-card
// shape), not reinvented. Only published gifts are returned — an
// unpublished/paused gift a customer favorited earlier simply drops out of
// their Favorites list while unpublished, same "target no longer valid →
// silently excluded" posture the location/deal branches already use, rather
// than exposing a merchant's draft/paused listing to a customer.
async function fetchGiftsById(ids) {
  const map = new Map();
  if (!ids.length) return map;

  const { data, error } = await supabaseAdmin
    .from('gifts')
    .select('id, type, title_nl, title_en, category, category_label_id, price_cents, value_cents, image_url, end_date, status, quantity_limit, quantity_sold, is_flexible_value, enabled_value_cents, flexible_markup_cents, availability_state, location:locations(id, slug, name, images, city:cities(name), coordinates, active, availability_state, partner_id, partner:partners(onboarding_status, active))')
    .in('id', ids);

  if (error) throw error;
  // Review 16 Oct #45: a favorited Flexible Voucher is no longer shown anywhere (the caller skips Gifts missing from this map).
  for (const gift of data ?? []) if (!hasNoSellableAmounts(gift)) map.set(gift.id, gift); // the old Flexible Voucher stays hidden (11 Nov)
  return map;
}

async function fetchDealsById(ids) {
  const map = new Map();
  if (!ids.length) return map;

  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('id, location_id, title_en, title_nl, title, image_url, valid_time_end')
    .in('id', ids);

  if (error) throw error;
  for (const deal of data ?? []) map.set(deal.id, deal);
  return map;
}
