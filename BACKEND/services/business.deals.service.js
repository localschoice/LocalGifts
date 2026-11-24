/**
 * services/business.deals.service.js
 *
 * Data layer for the Business OS "Benefits" page. These are the exact same
 * `deals` rows admin/locations/[id]'s "Deals" tab manages — this module
 * just gives partners scoped, ownership-checked access to their own
 * location's rows, mirroring business.offers.service.js.
 *
 * Unlike admin's 3-physical-card model, Benefits has no cap on total rows
 * per location — a location can accumulate any number of paused/ended/
 * archived benefits. The only cap is on how many can be ACTIVE at once
 * (3, see MAX_ACTIVE_BENEFITS/countActiveDeals, checked both when
 * creating a benefit — new ones go live immediately — and when
 * reactivating one via setManagementStatus), matching a partner's mental
 * model: pausing a benefit frees room for a new one, no need to delete
 * history to make space.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

/**
 * @returns {Promise<object|null>} the location row if owned by this partner, else null
 */
export async function assertOwnedLocation(locationId, partnerId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, partner_id, pickup_available, delivery_available, dine_in_available')
    .eq('id', locationId)
    .eq('partner_id', partnerId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// Merges each deal's redemption count from deal_usages onto the row as
// `uses_count`, in a single grouped query rather than one query per deal.
async function withUsageCounts(deals) {
  if (!deals.length) return deals;

  const { data: usageRows, error } = await supabaseAdmin
    .from('deal_usages')
    .select('deal_id')
    .in('deal_id', deals.map((d) => d.id));

  if (error) throw error;

  const counts = {};
  for (const row of usageRows ?? []) {
    counts[row.deal_id] = (counts[row.deal_id] ?? 0) + 1;
  }

  return deals.map((d) => ({ ...d, uses_count: counts[d.id] ?? 0 }));
}

export async function getDealsForLocation(locationId) {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('*')
    .eq('location_id', locationId)
    .order('position', { ascending: true });

  if (error) throw error;
  return withUsageCounts(data ?? []);
}

export async function getDealByIdAndLocation(dealId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('*')
    .eq('id', dealId)
    .eq('location_id', locationId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// Lowest position not already occupied by a deal at this location — no
// upper bound, since Benefits doesn't cap total rows (only concurrent
// active ones). Business partners never pick a position themselves; the
// server just needs a value that satisfies the UNIQUE(location_id, position)
// constraint deals still carries.
export async function findFreePosition(locationId) {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .select('position')
    .eq('location_id', locationId);

  if (error) throw error;
  const taken = new Set((data ?? []).map((d) => d.position));
  let p = 1;
  while (taken.has(p)) p++;
  return p;
}

export const MAX_ACTIVE_BENEFITS = 3;

export async function countActiveDeals(locationId) {
  const { count, error } = await supabaseAdmin
    .from('deals')
    .select('id', { count: 'exact', head: true })
    .eq('location_id', locationId)
    .eq('management_status', 'active');

  if (error) throw error;
  return count ?? 0;
}

export async function createDeal(dealData) {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .insert(dealData)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateDeal(dealId, locationId, updateData) {
  const { data, error } = await supabaseAdmin
    .from('deals')
    .update(updateData)
    .eq('id', dealId)
    .eq('location_id', locationId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// draft → planned → active ⇄ paused → ended → archived, with ended/archived
// both reactivatable straight back to active (e.g. a seasonal benefit
// brought back next year, or an archived one revived) rather than being
// dead ends.
const ALLOWED_TRANSITIONS = {
  draft: ['planned'],
  planned: ['active'],
  active: ['paused', 'ended'],
  paused: ['active', 'ended'],
  ended: ['archived', 'active'],
  archived: ['active'],
};

export function isValidStatusTransition(from, to) {
  return (ALLOWED_TRANSITIONS[from] ?? []).includes(to);
}

// Thrown by setManagementStatus when a transition into 'active' would push
// a location past MAX_ACTIVE_BENEFITS. Controller maps this to a 409.
export class ActiveCapError extends Error {
  constructor() {
    super(`This location already has ${MAX_ACTIVE_BENEFITS} active benefits — pause or end one first.`);
    this.name = 'ActiveCapError';
  }
}

export async function setManagementStatus(dealId, locationId, status) {
  if (status === 'active') {
    const activeCount = await countActiveDeals(locationId);
    if (activeCount >= MAX_ACTIVE_BENEFITS) throw new ActiveCapError();
  }

  const { data, error } = await supabaseAdmin
    .from('deals')
    .update({ management_status: status, active: status === 'active' })
    .eq('id', dealId)
    .eq('location_id', locationId)
    .select()
    .single();

  if (error) throw error;
  return data;
}
