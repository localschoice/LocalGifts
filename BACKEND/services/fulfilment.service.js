/**
 * services/fulfilment.service.js
 *
 * Pickup/delivery option + time-slot generation for a location. Slots are
 * generated from opening_hours + a prep buffer, then checked against
 * locations.fulfilment_capacity_per_slot — a single combined cap per
 * (location, slot_date, slot_time) across pickup + delivery together
 * (matches the Business OS "Orders per 15 min" field, which isn't split
 * by channel).
 *
 * Capacity is counted from carts.status = 'active' carts currently holding
 * that slot — i.e. a soft reservation the moment a customer picks a slot,
 * not a paid/confirmed order (there is no checkout/order system yet). It
 * has no expiry: an abandoned cart that never proceeds to checkout keeps
 * occupying its slot until the customer changes it or the cart is cleared.
 * That's a real gap or checkout, when built, to fix (release/expire stale
 * holds) — flagged here rather than silently assumed away.
 */

import { addDays, format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { BUSY_MODE_EXTRA_PREP_MINUTES } from '../constants/fulfilment.js';
import { resolveDayHours, getLocalNow, isOpenAt, periodCovers } from '../lib/openingHours.js';

const TIMEZONE = 'Europe/Amsterdam';
const DATE_VALUES = ['today', 'tomorrow'];
const EARTH_RADIUS_KM = 6371;

function timeToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(mins) {
  const h = Math.floor(mins / 60).toString().padStart(2, '0');
  const m = (mins % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

/**
 * @param {'today'|'tomorrow'} date
 * @returns {string} "YYYY-MM-DD" in Europe/Amsterdam
 */
export function resolveTargetDate(date, nowUtc = new Date()) {
  const nowZoned = toZonedTime(nowUtc, TIMEZONE);
  const target = date === 'tomorrow' ? addDays(nowZoned, 1) : nowZoned;
  return format(target, 'yyyy-MM-dd');
}

/**
 * Whether this location is open right now, in its own timezone: weekly
 * hours (one or more periods per day) overridden by any exception for
 * today, see lib/openingHours.js. Used for the "Order status: Open/Closed"
 * stat on the Business OS Availability & Fulfilment page, and — via
 * isAcceptingOrders — to gate the public cart/checkout flow.
 *
 * `location.special_dates` is the already-joined array services/
 * locations.service.js (and cart.service.js's location fetches) attach —
 * omitted/undefined just means "no overrides known", not "none exist".
 */
export function isLocationOpenNow(location, nowUtc = new Date()) {
  return isOpenAt(location, nowUtc);
}

/**
 * Soft "is this location open on `dateStr`" check for LC Home Discover's
 * date/time filter (no capacity/slot backing — see the filtering plan).
 *
 * @param {object} location
 * @param {{ date: string, closed: boolean, open_time: string|null, close_time: string|null }[]} [location.special_dates]
 * @param {string} dateStr - "YYYY-MM-DD"
 * @param {string} [timeStr] - "HH:MM"; if omitted, "has an opening window that day" is enough
 */
export function isLocationOpenOnDate(location, dateStr, timeStr) {
  const { periods } = resolveDayHours(location, dateStr);
  if (!timeStr) return periods.length > 0;
  return periods.some((p) => periodCovers(p, timeStr));
}

/**
 * Prep time actually in effect right now — the configured
 * fulfilment_prep_minutes, bumped by BUSY_MODE_EXTRA_PREP_MINUTES while
 * `location.busy_mode_until` is still in the future. Shared by slot
 * generation below and the Overview page's Prep time stat (see
 * business.availability.service.js#getFulfilmentOverview).
 */
export function effectivePrepMinutes(location, nowUtc = new Date()) {
  const base = location.fulfilment_prep_minutes || 20;
  const busyModeActive = !!location.busy_mode_until && new Date(location.busy_mode_until) > nowUtc;
  return busyModeActive ? base + BUSY_MODE_EXTRA_PREP_MINUTES : base;
}

/**
 * Whether this location can actually take a new order right now — the
 * master `accepting_orders` toggle AND at least one channel enabled AND
 * open per opening_hours. Single source of truth for "Order status" on the
 * Business OS Overview/Availability pages *and* for gating the public
 * cart/checkout flow (services/cart.service.js) — a location that's
 * "closed" here must never be checkout-able.
 */
export function isAcceptingOrders(location, nowUtc = new Date()) {
  return !!location.accepting_orders
    && (!!location.pickup_available || !!location.delivery_available || !!location.dine_in_available)
    && isLocationOpenNow(location, nowUtc);
}

/**
 * Shared slot-generation math for both pickup/delivery and dine-in — the
 * only difference between the two channels is which interval/prep config
 * they read (see generateSlotTimes / generateDineInSlotTimes below).
 */
function generateSlotTimesForConfig(location, dateStr, interval, prep, nowUtc) {
  const local = getLocalNow(location.timezone, nowUtc);
  const isToday = dateStr === local.date;

  const slots = [];
  for (const period of resolveDayHours(location, dateStr).periods) {
    const openMins = timeToMinutes(period.open);
    const closeMins = timeToMinutes(period.close);

    let earliestMins = openMins;
    if (isToday) {
      const nowMins = timeToMinutes(local.time);
      earliestMins = Math.max(openMins, nowMins + prep);
    }
    earliestMins = Math.ceil(earliestMins / interval) * interval;

    for (let m = earliestMins; m < closeMins; m += interval) {
      slots.push(minutesToTime(m));
    }
  }
  return slots;
}

/**
 * Generates "HH:MM" slots for `dateStr` at the location's configured
 * interval, starting from opening time (or "now + prep", rounded up to
 * the next interval, if `dateStr` is today) through closing time.
 */
export function generateSlotTimes(location, dateStr, nowUtc = new Date()) {
  const interval = location.fulfilment_slot_interval_minutes || 15;
  const prep = effectivePrepMinutes(location, nowUtc);
  return generateSlotTimesForConfig(location, dateStr, interval, prep, nowUtc);
}

/**
 * Prep time actually in effect right now for dine-in — mirrors
 * effectivePrepMinutes but reads dine_in_prep_minutes, since a vendor can
 * run a different lead time for the dining room than for pickup/delivery.
 */
export function effectiveDineInPrepMinutes(location, nowUtc = new Date()) {
  const base = location.dine_in_prep_minutes || 20;
  const busyModeActive = !!location.busy_mode_until && new Date(location.busy_mode_until) > nowUtc;
  return busyModeActive ? base + BUSY_MODE_EXTRA_PREP_MINUTES : base;
}

/**
 * Same as generateSlotTimes but for the dine-in channel — its own interval
 * (dine_in_slot_interval_minutes) and prep buffer (dine_in_prep_minutes),
 * independent of the pickup/delivery settings.
 */
export function generateDineInSlotTimes(location, dateStr, nowUtc = new Date()) {
  const interval = location.dine_in_slot_interval_minutes || 30;
  const prep = effectiveDineInPrepMinutes(location, nowUtc);
  return generateSlotTimesForConfig(location, dateStr, interval, prep, nowUtc);
}

// ---------- slot capacity ----------

/**
 * @returns Map<"HH:MM", count> of active carts currently holding each slot
 * on `slotDate` for this location. `excludeCartId` omits a specific cart's
 * own existing hold (used when a cart re-confirms/changes its own slot, so
 * it isn't counted against itself).
 */
export async function countBookedSlots(locationId, slotDate, excludeCartId) {
  let query = supabaseAdmin
    .from('carts')
    .select('id, slot_time')
    .eq('location_id', locationId)
    .eq('slot_date', slotDate)
    .eq('status', 'active')
    .not('slot_time', 'is', null);
  if (excludeCartId) query = query.neq('id', excludeCartId);

  const { data, error } = await query;
  if (error) throw error;

  const counts = new Map();
  for (const row of data ?? []) {
    const t = row.slot_time?.slice(0, 5); // "HH:MM:SS" -> "HH:MM"
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return counts;
}

/**
 * @returns Map<"HH:MM", guestCount> of guests already holding each slot on
 * `slotDate` for this location's dine-in channel. Guest-count based (not
 * row-count, unlike countBookedSlots) since dine-in capacity is "how many
 * covers can we seat", not "how many orders". Counts both active carts
 * (soft holds, pre-checkout) and orders that already reached the Location
 * — placed/accepted/preparing — so an accepted dine-in order keeps holding
 * its seats even after its cart is gone. `excludeCartId` omits a specific
 * cart's own existing hold, same convention as countBookedSlots.
 */
export async function countBookedDineInGuests(locationId, slotDate, excludeCartId) {
  let cartQuery = supabaseAdmin
    .from('carts')
    .select('id, slot_time, party_size')
    .eq('location_id', locationId)
    .eq('slot_date', slotDate)
    .eq('status', 'active')
    .eq('fulfilment_method', 'dine_in')
    .not('slot_time', 'is', null);
  if (excludeCartId) cartQuery = cartQuery.neq('id', excludeCartId);

  const [{ data: cartRows, error: cartError }, { data: orderRows, error: orderError }] = await Promise.all([
    cartQuery,
    supabaseAdmin
      .from('orders')
      .select('fulfilment')
      .eq('location_id', locationId)
      .in('status', ['placed', 'accepted', 'preparing']),
  ]);
  if (cartError) throw cartError;
  if (orderError) throw orderError;

  const counts = new Map();
  for (const row of cartRows ?? []) {
    const t = row.slot_time?.slice(0, 5);
    counts.set(t, (counts.get(t) ?? 0) + (row.party_size ?? 0));
  }
  for (const row of orderRows ?? []) {
    const fulfilment = typeof row.fulfilment === 'string' ? JSON.parse(row.fulfilment) : row.fulfilment;
    if (fulfilment?.method !== 'dine_in' || fulfilment?.slot_date !== slotDate) continue;
    const t = fulfilment?.slot_time?.slice(0, 5);
    counts.set(t, (counts.get(t) ?? 0) + Number(fulfilment?.party_size ?? 0));
  }
  return counts;
}

/**
 * The "HH:MM" slot bucket "now" falls into, floored to the location's
 * interval — used for the Business OS "Current capacity" stat (how full
 * is the slot covering this exact moment), independent of opening hours.
 */
export function currentSlotBucket(location, nowUtc = new Date()) {
  const nowZoned = toZonedTime(nowUtc, TIMEZONE);
  const interval = location.fulfilment_slot_interval_minutes || 15;
  const nowMins = timeToMinutes(format(nowZoned, 'HH:mm'));
  const flooredMins = Math.floor(nowMins / interval) * interval;
  return { date: format(nowZoned, 'yyyy-MM-dd'), time: minutesToTime(flooredMins) };
}

/**
 * Minutes from now until `timeStr` on `dateStr` (today or tomorrow only —
 * matches this system's date range). Used for the "ASAP estimate" stat.
 */
export function minutesFromNowUntil(dateStr, timeStr, nowUtc = new Date()) {
  const nowZoned = toZonedTime(nowUtc, TIMEZONE);
  const nowMins = timeToMinutes(format(nowZoned, 'HH:mm'));
  const targetMins = timeToMinutes(timeStr);

  if (dateStr === format(nowZoned, 'yyyy-MM-dd')) {
    return Math.max(0, targetMins - nowMins);
  }
  return (24 * 60 - nowMins) + targetMins; // dateStr === tomorrow
}

// ---------- delivery areas (Admin-owned central definitions, assigned to
// this location — see 099_central_delivery_areas.sql /
// admin.deliveryAreas.service.js) ----------

const DELIVERY_AREA_ASSIGNMENT_SELECT =
  'id, delivery_fee, minimum_order_amount, estimated_delivery_minutes, estimated_delivery_max_minutes, is_enabled, priority, ' +
  'free_delivery_enabled, free_delivery_threshold, ' +
  'delivery_area:delivery_areas(id, name, center_source, match_type, radius_min_km, radius_max_km, postcodes, is_active, ' +
  'center_area:areas(id, coordinates), center_city:cities(id, coordinates))';

/**
 * @returns this location's delivery-area assignments (enabled side + active
 * area only), ordered by priority (lowest number = tried first).
 */
export async function listDeliveryAreaAssignments(locationId) {
  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .select(DELIVERY_AREA_ASSIGNMENT_SELECT)
    .eq('location_id', locationId)
    .eq('is_enabled', true)
    .order('priority', { ascending: true });
  if (error) throw error;
  return (data ?? []).filter((row) => row.delivery_area?.is_active);
}

/**
 * Bulk sibling of listDeliveryAreaAssignments — one query for many
 * locations' assignments instead of one query per location, so a results
 * list can compute per-location delivery eligibility without N+1 requests
 * (see GET /api/locations' `delivery_eligible` field). Same
 * enabled-assignment / active-area filtering as the single-location path;
 * each location's assignments come back priority-ordered, matching what
 * matchDeliveryArea() expects.
 *
 * @param {string[]} locationIds
 * @returns {Promise<Map<string, object[]>>} location_id -> its assignments
 */
export async function listDeliveryAreaAssignmentsForLocations(locationIds) {
  if (!locationIds?.length) return new Map();

  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .select(`location_id, ${DELIVERY_AREA_ASSIGNMENT_SELECT}`)
    .in('location_id', locationIds)
    .eq('is_enabled', true)
    .order('priority', { ascending: true });
  if (error) throw error;

  const byLocation = new Map();
  for (const row of data ?? []) {
    if (!row.delivery_area?.is_active) continue;
    if (!byLocation.has(row.location_id)) byLocation.set(row.location_id, []);
    byLocation.get(row.location_id).push(row);
  }
  return byLocation;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const normalizePostcode = (pc) => (pc ? String(pc).replace(/\s+/g, '').toUpperCase() : null);

function resolveAreaCenter(area) {
  const source = area.center_source === 'city' ? area.center_city : area.center_area;
  return source?.coordinates?.lat != null && source?.coordinates?.lng != null
    ? { lat: Number(source.coordinates.lat), lng: Number(source.coordinates.lng) }
    : null;
}

/**
 * @returns the assigned area (delivery_area_locations row, with its
 * `delivery_area` joined) whose geometry contains the customer's point,
 * preferring the lowest `priority` when more than one matches — Admin's
 * way of resolving overlapping areas for this location. Radius-type areas
 * match on distance from the *area's own* center (an Area/City's
 * coordinates, not the location's); postcode-type areas match on
 * `customerPostcode`. Returns null if nothing matches (or neither lat/lng
 * nor postcode was given).
 */
export function matchDeliveryArea(assignments, { lat, lng, postcode } = {}) {
  const hasPoint = lat != null && lng != null && !isNaN(Number(lat)) && !isNaN(Number(lng));
  const normalizedPostcode = normalizePostcode(postcode);

  return (
    (assignments ?? []).find((row) => {
      const area = row.delivery_area;
      if (!area) return false;

      if (area.match_type === 'radius') {
        if (!hasPoint) return false;
        const center = resolveAreaCenter(area);
        if (!center) return false;
        const distanceKm = haversineKm(center.lat, center.lng, Number(lat), Number(lng));
        const min = Number(area.radius_min_km ?? 0);
        const max = area.radius_max_km != null ? Number(area.radius_max_km) : null;
        return distanceKm >= min && (max == null || distanceKm < max);
      }

      if (area.match_type === 'postcode') {
        if (!normalizedPostcode) return false;
        return (area.postcodes ?? []).includes(normalizedPostcode);
      }

      return false;
    }) ?? null
  );
}

/**
 * @param {{ method?: 'pickup'|'delivery'|'dine_in', lat?: number|string, lng?: number|string, postcode?: string, date?: 'today'|'tomorrow' }} opts
 *   lat/lng: the customer's picked delivery point (geocoded client-side,
 *   same as how Admin captures an Area/City's own coordinates). postcode:
 *   optional, only needed to match postcode-type delivery areas. Omit all
 *   three to get pickup-only info / delivery availability without a
 *   specific eligibility check yet (eligible: null). `method` itself isn't
 *   actually branched on here — like `delivery`, the `dine_in` block below
 *   is only computed when the location supports it, all channels are
 *   returned together so the frontend can switch between them without a
 *   refetch.
 */
export async function getFulfilmentOptions(location, { lat, lng, postcode, date = 'today' } = {}) {
  const safeDate = DATE_VALUES.includes(date) ? date : 'today';
  const dateStr = resolveTargetDate(safeDate);
  const generatedTimes = generateSlotTimes(location, dateStr);

  const capacity = location.fulfilment_capacity_per_slot || 0;
  const bookedCounts = generatedTimes.length ? await countBookedSlots(location.id, dateStr) : new Map();
  const slots = generatedTimes.map((time) => ({ time, available: (bookedCounts.get(time) ?? 0) < capacity }));

  const pickupAvailable = !!location.pickup_available;
  const deliveryAvailable = !!location.delivery_available;

  let delivery = null;
  if (deliveryAvailable) {
    const hasPoint = lat != null && lng != null && lat !== '' && lng !== '' && !isNaN(Number(lat)) && !isNaN(Number(lng));
    const hasPostcode = !!postcode;
    let assignment = null;
    if (hasPoint || hasPostcode) {
      const assignments = await listDeliveryAreaAssignments(location.id);
      assignment = matchDeliveryArea(assignments, { lat, lng, postcode });
    }
    const area = assignment?.delivery_area ?? null;

    delivery = {
      eligible: hasPoint || hasPostcode ? !!assignment : null,
      area: area
        ? {
            id: area.id,
            name: area.name,
            match_type: area.match_type,
            radius_min_km: area.radius_min_km != null ? Number(area.radius_min_km) : null,
            radius_max_km: area.radius_max_km != null ? Number(area.radius_max_km) : null,
            estimated_delivery_minutes: assignment.estimated_delivery_minutes,
            estimated_delivery_max_minutes: assignment.estimated_delivery_max_minutes,
          }
        : null,
      fee: assignment ? Number(assignment.delivery_fee) : null,
      minimum_order: assignment ? Number(assignment.minimum_order_amount) : null,
      // Static config only — no cart/subtotal exists yet at this point (this
      // endpoint is called before/without a cart, e.g. while browsing), so
      // there's no `qualifies`/`amount_remaining` here the way there is on
      // GET .../cart's `free_delivery` block. `fee` above stays the flat
      // fee regardless — actual waiving only happens once a cart exists and
      // its subtotal is known (cart.service.js#setFulfilment).
      free_delivery: assignment && assignment.free_delivery_enabled && assignment.free_delivery_threshold != null
        ? { enabled: true, threshold: Number(assignment.free_delivery_threshold) }
        : null,
    };
  }

  // Dine-in — its own slot list (own interval/prep, see generateDineInSlotTimes)
  // and its own guest-count capacity pool, independent of the shared
  // pickup+delivery `slots` above. `available` on each slot is a soft
  // "any room at all" indicator (booked guests < max) since the actual
  // party size isn't known yet at this point — the real check happens
  // against the chosen party_size when the cart's fulfilment is set
  // (cart.service.js#setFulfilment), same as delivery eligibility.
  const dineInAvailable = !!location.dine_in_available;
  let dineIn = null;
  if (dineInAvailable) {
    const dineInTimes = generateDineInSlotTimes(location, dateStr);
    const maxGuestsPerSlot = location.dine_in_max_guests_per_slot ?? null;
    const bookedGuests = dineInTimes.length ? await countBookedDineInGuests(location.id, dateStr) : new Map();
    const dineInSlots = dineInTimes.map((time) => {
      const booked = bookedGuests.get(time) ?? 0;
      const remainingGuests = maxGuestsPerSlot != null ? Math.max(0, maxGuestsPerSlot - booked) : null;
      return { time, available: maxGuestsPerSlot == null || remainingGuests > 0, remaining_guests: remainingGuests };
    });

    dineIn = {
      max_guests_per_slot: maxGuestsPerSlot,
      slots: dineInSlots,
      earliest_available: dineInSlots.find((s) => s.available)?.time ?? null,
    };
  }

  return {
    pickup_available: pickupAvailable,
    delivery_available: deliveryAvailable,
    delivery,
    slots,
    earliest_available: slots.find((s) => s.available)?.time ?? null,
    dine_in_available: dineInAvailable,
    dine_in: dineIn,
  };
}

/**
 * Validates a chosen slot is still one of the currently-generated slots
 * for that date (i.e. not in the past, respects opening hours/interval).
 * `method: 'dine_in'` checks against the dine-in slot generator/config
 * instead of the shared pickup+delivery one.
 */
export function isValidSlot(location, slotDate, slotTime, method = 'pickup_delivery') {
  const normalizedTime = slotTime?.length >= 5 ? slotTime.slice(0, 5) : slotTime;
  const todayStr = resolveTargetDate('today');
  const tomorrowStr = resolveTargetDate('tomorrow');
  if (slotDate !== todayStr && slotDate !== tomorrowStr) return false;

  const slots = method === 'dine_in'
    ? generateDineInSlotTimes(location, slotDate)
    : generateSlotTimes(location, slotDate);
  return slots.includes(normalizedTime);
}
