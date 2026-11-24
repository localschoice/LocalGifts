/**
 * services/business.availability.service.js
 *
 * Data layer for the Business OS "Availability & Fulfilment" page —
 * pickup/delivery toggles, capacity/scheduling config, and the location's
 * assigned central delivery areas (099_central_delivery_areas.sql). Every
 * write is scoped through a location owned by the calling partner —
 * callers must resolve the location with assertOwnedLocation() first, same
 * as business.offers.service.js.
 *
 * Delivery area *definitions* (radius bands / postcodes, which locations
 * they're assigned to, fee, priority) are Admin-only now — see
 * admin.deliveryAreas.service.js. The only field a partner can still edit
 * here is minimum_order_amount on their own assignment row.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  isAcceptingOrders,
  currentSlotBucket,
  countBookedSlots,
  generateSlotTimes,
  minutesFromNowUntil,
  haversineKm,
  effectivePrepMinutes,
} from './fulfilment.service.js';
import { BUSY_MODE_DURATION_MINUTES } from '../constants/fulfilment.js';

export { assertOwnedLocation } from './business.offers.service.js';

const FULFILMENT_SETTINGS_SELECT =
  'id, pickup_available, delivery_available, delivery_minimum_order, fulfilment_capacity_per_slot, ' +
  'fulfilment_prep_minutes, fulfilment_slot_interval_minutes, fulfilment_schedule_horizon_days, coordinates, ' +
  'opening_hours, weekly_hours, timezone, accepting_orders, busy_mode_until, ' +
  'dine_in_available, dine_in_slot_interval_minutes, dine_in_max_guests_per_slot, dine_in_prep_minutes, ' +
  'dine_in_auto_accept_enabled, dine_in_table_numbers_enabled';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

// ---------- settings ----------

export async function getFulfilmentSettings(locationId) {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select(FULFILMENT_SETTINGS_SELECT)
    .eq('id', locationId)
    .single();
  if (error) throw error;
  return data;
}

// delivery_minimum_order is no longer partner-editable here — minimum order
// now lives per assigned delivery area (delivery_area_locations), see
// updateAssignedMinimumOrder() below. The column stays in `locations`
// unused, matching this codebase's convention of not dropping superseded
// columns.
const SETTINGS_EDITABLE_FIELDS = [
  'pickup_available', 'delivery_available', 'accepting_orders', 'fulfilment_capacity_per_slot', 'fulfilment_schedule_horizon_days',
  'dine_in_available', 'dine_in_slot_interval_minutes', 'dine_in_max_guests_per_slot', 'dine_in_prep_minutes',
  'dine_in_auto_accept_enabled', 'dine_in_table_numbers_enabled',
];

export async function updateFulfilmentSettings(locationId, fields) {
  const patch = {};
  for (const key of SETTINGS_EDITABLE_FIELDS) {
    if (fields[key] !== undefined) patch[key] = fields[key];
  }

  if (Object.keys(patch).length > 0) {
    const { error } = await supabaseAdmin.from('locations').update(patch).eq('id', locationId);
    if (error) throw error;
  }

  return getFulfilmentSettings(locationId);
}

/**
 * Toggles busy mode — a temporary self-service prep-time bump (see
 * constants/fulfilment.js). Enabling sets busy_mode_until to
 * BUSY_MODE_DURATION_MINUTES from now; disabling clears it. There's no
 * cron job — a stale `busy_mode_until` in the past is just treated as
 * inactive everywhere it's read (fulfilment.service.js#effectivePrepMinutes,
 * getFulfilmentOverview below).
 */
export async function setBusyMode(locationId, enabled) {
  const busy_mode_until = enabled ? new Date(Date.now() + BUSY_MODE_DURATION_MINUTES * 60 * 1000).toISOString() : null;

  const { error } = await supabaseAdmin.from('locations').update({ busy_mode_until }).eq('id', locationId);
  if (error) throw error;

  return getFulfilmentSettings(locationId);
}

/**
 * Combined settings + stat-tile data for the Availability & Fulfilment
 * page header. `capacity.current` and `asap_estimate_minutes` are now real
 * — counted from carts.status = 'active' carts currently holding a slot
 * (a soft reservation from the moment a customer picks a slot, not a
 * paid/confirmed order — there's no checkout/order system yet, see
 * fulfilment.service.js's header comment for the gap that leaves).
 */
export async function getFulfilmentOverview(locationId) {
  const [settings, zones, dineInOfferCount] = await Promise.all([
    getFulfilmentSettings(locationId),
    listZones(locationId),
    countDineInOffers(locationId),
  ]);

  const isOpen = isAcceptingOrders(settings);
  const busyModeActive = !!settings.busy_mode_until && new Date(settings.busy_mode_until) > new Date();
  const activeZoneCount = zones.filter((z) => z.status === 'active').length;
  const capacityLimit = settings.fulfilment_capacity_per_slot || 0;


  const bucket = currentSlotBucket(settings);
  const todayCounts = await countBookedSlots(locationId, bucket.date);
  const currentBooked = todayCounts.get(bucket.time) ?? 0;

  const nextAvailableTime = generateSlotTimes(settings, bucket.date).find((t) => (todayCounts.get(t) ?? 0) < capacityLimit);
  const asapEstimateMinutes = nextAvailableTime != null ? minutesFromNowUntil(bucket.date, nextAvailableTime) : null;

  return {
    ...settings,
    zones,
    stats: {
      order_status: isOpen ? 'open' : 'closed',
      channels: [settings.pickup_available && 'pickup', settings.delivery_available && 'delivery', settings.dine_in_available && 'dine_in'].filter(Boolean),
      asap_estimate_minutes: asapEstimateMinutes,
      zone_count: zones.length,
      active_zone_count: activeZoneCount,
      busy_mode_active: busyModeActive,
      prep_minutes: settings.fulfilment_prep_minutes,
      effective_prep_minutes: effectivePrepMinutes(settings),
      dine_in_offer_count: dineInOfferCount,
      capacity: {
        current: currentBooked,
        limit: capacityLimit,
        percent: capacityLimit > 0 ? Math.round((currentBooked / capacityLimit) * 100) : null,
        interval_minutes: settings.fulfilment_slot_interval_minutes,
        note: 'Active carts holding this slot, not confirmed/paid orders — there is no checkout system yet',
      },
    },
  };
}

/**
 * How many of this location's offers currently have Dine-in enabled — the
 * Availability page shows this as a read-only "N items available for
 * dine-in" link to Menu & Services rather than duplicating the per-item
 * toggle (see OfferForm.jsx's "Order channels" panel).
 */
async function countDineInOffers(locationId) {
  const { count, error } = await supabaseAdmin
    .from('offers')
    .select('id', { count: 'exact', head: true })
    .eq('location_id', locationId)
    .eq('dine_in_available', true);
  if (error) throw error;
  return count ?? 0;
}

// ---------- zones (read-only here — definitions live in delivery_areas,
// managed by Admin via admin.deliveryAreas.service.js) ----------

const ASSIGNMENT_SELECT =
  'id, delivery_fee, minimum_order_amount, estimated_delivery_minutes, estimated_delivery_max_minutes, is_enabled, priority, ' +
  'free_delivery_enabled, free_delivery_threshold, ' +
  'delivery_area:delivery_areas(id, name, center_source, match_type, radius_min_km, radius_max_km, postcodes, is_active, ' +
  'center_area:areas(id, name, coordinates), center_city:cities(id, name, coordinates))';

function resolveAreaCenter(area) {
  const source = area.center_source === 'city' ? area.center_city : area.center_area;
  return source?.coordinates?.lat != null && source?.coordinates?.lng != null
    ? { lat: Number(source.coordinates.lat), lng: Number(source.coordinates.lng) }
    : null;
}

// Shaped close to the old vendor-owned zone object (name/radius/fee/status)
// plus the new location-specific fields, so the Business OS UI keeps
// mostly the same read shape it had before — see
// DELIVERY_AREAS_MIGRATION_GUIDE.md for the exact diff.
function serializeAssignment(row) {
  const area = row.delivery_area;
  return {
    id: row.id, // the assignment id — used for the minimum-order PATCH
    delivery_area_id: area?.id ?? null,
    name: area?.name ?? 'Delivery area',
    match_type: area?.match_type ?? 'radius',
    radius_min_km: area?.radius_min_km ?? null,
    radius_max_km: area?.radius_max_km ?? null,
    postcodes: area?.postcodes ?? null,
    center: area ? resolveAreaCenter(area) : null,
    fee: Number(row.delivery_fee ?? 0),
    minimum_order_amount: Number(row.minimum_order_amount ?? 0),
    estimated_delivery_minutes: row.estimated_delivery_minutes,
    estimated_delivery_max_minutes: row.estimated_delivery_max_minutes,
    status: row.is_enabled && area?.is_active ? 'active' : 'paused',
    free_delivery_enabled: row.free_delivery_enabled,
    free_delivery_threshold: row.free_delivery_threshold != null ? Number(row.free_delivery_threshold) : null,
  };
}

export async function listZones(locationId) {
  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .select(ASSIGNMENT_SELECT)
    .eq('location_id', locationId)
    .order('priority', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(serializeAssignment);
}

/**
 * The only delivery-area field a partner can still edit — everything else
 * (fee, ETA, enabled/disabled, which locations an area is assigned to, the
 * area's own radius/postcode definition) is Admin-only now.
 */
export async function updateAssignedMinimumOrder(locationId, deliveryAreaId, minimumOrderAmount) {
  if (isNaN(Number(minimumOrderAmount)) || Number(minimumOrderAmount) < 0) {
    throw serviceError('invalid_request', 'minimum_order_amount must be a non-negative number');
  }

  const { data: existing, error: findError } = await supabaseAdmin
    .from('delivery_area_locations')
    .select('id')
    .eq('location_id', locationId)
    .eq('delivery_area_id', deliveryAreaId)
    .maybeSingle();
  if (findError) throw findError;
  if (!existing) throw serviceError('zone_not_found', 'Delivery area not found for this location', 404);

  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .update({ minimum_order_amount: Number(minimumOrderAmount) })
    .eq('id', existing.id)
    .select(ASSIGNMENT_SELECT)
    .single();
  if (error) throw error;
  return serializeAssignment(data);
}

/**
 * Free delivery — a threshold above which delivery_fee drops to €0 for
 * that (delivery_area, location) assignment, applied when the cart's
 * fulfilment is set (cart.service.js#setFulfilment). `enabled` and
 * `threshold` are independent: a partner can enter/keep a threshold and
 * still toggle the feature off without losing the number, but can't turn
 * it on without one set (mirrors Team & Access's "Staff needs at least one
 * template" validation shape).
 */
export async function updateFreeDelivery(locationId, deliveryAreaId, { enabled, threshold }) {
  if (typeof enabled !== 'boolean') {
    throw serviceError('invalid_request', 'enabled must be a boolean');
  }
  const hasThreshold = threshold !== undefined && threshold !== null && threshold !== '';
  if (hasThreshold && (isNaN(Number(threshold)) || Number(threshold) < 0)) {
    throw serviceError('invalid_request', 'threshold must be a non-negative number');
  }
  if (enabled && !hasThreshold) {
    throw serviceError('threshold_required', 'Set a threshold before enabling free delivery');
  }

  const { data: existing, error: findError } = await supabaseAdmin
    .from('delivery_area_locations')
    .select('id, free_delivery_threshold')
    .eq('location_id', locationId)
    .eq('delivery_area_id', deliveryAreaId)
    .maybeSingle();
  if (findError) throw findError;
  if (!existing) throw serviceError('zone_not_found', 'Delivery area not found for this location', 404);

  const patch = { free_delivery_enabled: enabled };
  // Keep the previously-saved threshold when just toggling the switch
  // without also sending a new value (e.g. re-enabling after a pause).
  if (hasThreshold) patch.free_delivery_threshold = Number(threshold);
  else if (existing.free_delivery_threshold == null) patch.free_delivery_threshold = null;

  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .update(patch)
    .eq('id', existing.id)
    .select(ASSIGNMENT_SELECT)
    .single();
  if (error) throw error;
  return serializeAssignment(data);
}

// Re-exported for anything still importing haversineKm from this file.
export { haversineKm };
