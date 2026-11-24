/**
 * services/business.offers.service.js
 *
 * Data layer for the Business OS "Menu & Services" catalog (offers,
 * their categories, and their option groups/options). Every write is
 * scoped through a location owned by the calling partner — callers
 * must resolve the location with assertOwnedLocation() first so a
 * partner can never touch another partner's catalog, even across
 * their own multiple locations.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { recomputeDietaryTags } from './locations.tags.service.js';

const OFFER_SELECT = `
  *,
  category:offer_categories(id, name_nl, name_en),
  main_category:main_categories(id, name, slug),
  offer_option_groups(
    id, name_nl, name_en, selection_type, is_required, min_select, max_select, sort_order,
    offer_options(id, name_nl, name_en, description_nl, description_en, price_delta, is_default, sort_order, active)
  )
`;

function normalizeOffer(row) {
  if (!row) return row;
  const groups = (row.offer_option_groups ?? [])
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((g) => ({
      ...g,
      options: (g.offer_options ?? []).slice().sort((a, b) => a.sort_order - b.sort_order),
      offer_options: undefined,
    }));
  return { ...row, option_groups: groups, offer_option_groups: undefined };
}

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

// ---------- categories ----------

export async function listOfferCategories(locationId) {
  const { data, error } = await supabaseAdmin
    .from('offer_categories')
    .select('*')
    .eq('location_id', locationId)
    .order('sort_order', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function createOfferCategory(locationId, fields) {
  const { data, error } = await supabaseAdmin
    .from('offer_categories')
    .insert({ location_id: locationId, ...fields })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getOfferCategoryById(categoryId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('offer_categories')
    .select('*')
    .eq('id', categoryId)
    .eq('location_id', locationId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function updateOfferCategory(categoryId, locationId, fields) {
  const { data, error } = await supabaseAdmin
    .from('offer_categories')
    .update(fields)
    .eq('id', categoryId)
    .eq('location_id', locationId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteOfferCategory(categoryId, locationId) {
  const { error } = await supabaseAdmin
    .from('offer_categories')
    .delete()
    .eq('id', categoryId)
    .eq('location_id', locationId);

  if (error) throw error;
}

// ---------- offers ----------

export async function listOffers(locationId) {
  const { data, error } = await supabaseAdmin
    .from('offers')
    .select(OFFER_SELECT)
    .eq('location_id', locationId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []).map(normalizeOffer);
}

export async function getOfferById(offerId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('offers')
    .select(OFFER_SELECT)
    .eq('id', offerId)
    .eq('location_id', locationId)
    .maybeSingle();

  if (error) throw error;
  return normalizeOffer(data);
}

async function replaceOptionGroups(offerId, groups) {
  const { error: deleteError } = await supabaseAdmin
    .from('offer_option_groups')
    .delete()
    .eq('offer_id', offerId);
  if (deleteError) throw deleteError;

  if (!groups?.length) return;

  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const { data: groupRow, error: groupError } = await supabaseAdmin
      .from('offer_option_groups')
      .insert({
        offer_id: offerId,
        name_nl: g.name_nl,
        name_en: g.name_en,
        selection_type: g.selection_type,
        is_required: !!g.is_required,
        min_select: g.min_select ?? 0,
        max_select: g.max_select ?? null,
        sort_order: g.sort_order ?? i,
      })
      .select()
      .single();
    if (groupError) throw groupError;

    const options = g.options ?? [];
    if (!options.length) continue;

    const optionRows = options.map((o, j) => ({
      group_id: groupRow.id,
      name_nl: o.name_nl,
      name_en: o.name_en,
      description_nl: o.description_nl || null,
      description_en: o.description_en || null,
      price_delta: o.price_delta ?? 0,
      is_default: !!o.is_default,
      sort_order: o.sort_order ?? j,
      active: o.active ?? true,
    }));

    const { error: optionsError } = await supabaseAdmin
      .from('offer_options')
      .insert(optionRows);
    if (optionsError) throw optionsError;
  }
}

export async function createOffer(locationId, fields, optionGroups) {
  const { data, error } = await supabaseAdmin
    .from('offers')
    .insert({ location_id: locationId, ...fields })
    .select()
    .single();

  if (error) throw error;

  if (optionGroups !== undefined) {
    await replaceOptionGroups(data.id, optionGroups);
  }

  await recomputeDietaryTags(locationId);

  return getOfferById(data.id, locationId);
}

export async function updateOffer(offerId, locationId, fields, optionGroups) {
  if (Object.keys(fields).length > 0) {
    const { error } = await supabaseAdmin
      .from('offers')
      .update(fields)
      .eq('id', offerId)
      .eq('location_id', locationId);
    if (error) throw error;
  }

  if (optionGroups !== undefined) {
    await replaceOptionGroups(offerId, optionGroups);
  }

  // Only recompute the location's rolled-up dietary_tags when a field that
  // actually affects the aggregate changed — no need to hit offers+locations
  // again for an unrelated edit like price or description.
  if ('allergen_tags' in fields || 'active' in fields) {
    await recomputeDietaryTags(locationId);
  }

  return getOfferById(offerId, locationId);
}

export async function setOfferActive(offerId, locationId, active) {
  const { data, error } = await supabaseAdmin
    .from('offers')
    .update({ active })
    .eq('id', offerId)
    .eq('location_id', locationId)
    .select()
    .single();

  if (error) throw error;
  await recomputeDietaryTags(locationId);
  return data;
}

export async function setOfferAvailability(offerId, locationId, isAvailable) {
  const { data, error } = await supabaseAdmin
    .from('offers')
    .update({ is_available: isAvailable })
    .eq('id', offerId)
    .eq('location_id', locationId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteOffer(offerId, locationId) {
  const { error } = await supabaseAdmin
    .from('offers')
    .delete()
    .eq('id', offerId)
    .eq('location_id', locationId);

  if (error) throw error;
  await recomputeDietaryTags(locationId);
}
