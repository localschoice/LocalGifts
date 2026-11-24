/**
 * services/customer.places.service.js
 *
 * "Your places" — locations a member has a real relationship with (liked
 * and/or ordered from), scoped to one category. Backs the My LC category
 * detail view's second section. Deliberately separate from the admin-only
 * member_location_relationships table (Rank/Engagement engine, Module D) —
 * that table's rank tiers/scores must never reach a customer-facing
 * endpoint, so this derives "has a relationship" straight from likes +
 * completed orders instead.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { ORDER_STATUS } from '../constants/orders.js';

export async function getCustomerPlaces(customerId, categorySlug) {
  const [likedIds, orderRows] = await Promise.all([
    getLikedLocationIds(customerId),
    getCompletedOrderLocations(customerId),
  ]);

  const lastOrderAtByLocation = new Map();
  for (const row of orderRows) {
    const at = row.paid_at ?? row.processed_at ?? row.created_at;
    const existing = lastOrderAtByLocation.get(row.location_id);
    if (!existing || new Date(at) > new Date(existing)) {
      lastOrderAtByLocation.set(row.location_id, at);
    }
  }

  const locationIds = [...new Set([...likedIds, ...lastOrderAtByLocation.keys()])];
  if (!locationIds.length) return [];

  let query = supabaseAdmin
    .from('locations')
    .select('id, name, slug, images, city:cities(name), category, main_category:main_categories(slug)')
    .in('id', locationIds);

  const { data: locations, error } = await query;
  if (error) throw error;

  const scoped = categorySlug
    ? (locations ?? []).filter((loc) => loc.main_category?.slug === categorySlug)
    : (locations ?? []);

  return scoped.map((loc) => ({
    id: loc.id,
    name: loc.name,
    slug: loc.slug,
    images: loc.images ?? [],
    city: loc.city?.name ?? null,
    category: loc.category ?? null,
    liked: likedIds.has(loc.id),
    last_order_at: lastOrderAtByLocation.get(loc.id) ?? null,
  }));
}

async function getLikedLocationIds(customerId) {
  const { data, error } = await supabaseAdmin
    .from('likes')
    .select('entity_id')
    .eq('customer_id', customerId)
    .eq('entity_type', 'location');

  if (error) throw error;
  return new Set((data ?? []).map((row) => row.entity_id));
}

async function getCompletedOrderLocations(customerId) {
  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('location_id, paid_at, processed_at, created_at')
    .eq('customer_id', customerId)
    .eq('status', ORDER_STATUS.COMPLETED);

  if (error) throw error;
  return data ?? [];
}
