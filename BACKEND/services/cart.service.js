/**
 * services/cart.service.js
 *
 * Cart CRUD + benefit selection for LC Order. One active cart per
 * (customer, location) — see 083_cart_schema.sql.
 *
 * Benefit selection reuses the existing `deals` row purely to compute a
 * price adjustment (benefit_type/benefit_value/spend_threshold/checkpoints).
 * Selecting a benefit here does NOT create a `claims` row — redemption
 * still happens through the existing QR-scan claim flow at fulfilment.
 * This is a preview discount only.
 *
 * Delivery method, checkout/payment, and order tracking are out of scope —
 * a cart's status moves to 'converted'/'abandoned' by later work, not here.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  isValidSlot,
  listDeliveryAreaAssignments,
  matchDeliveryArea,
  countBookedSlots,
  countBookedDineInGuests,
  isAcceptingOrders,
  effectivePrepMinutes,
} from './fulfilment.service.js';

const OFFER_SELECT = `
  id, location_id, name_nl, name_en, images, price, active, orderable, is_available,
  offer_option_groups(
    id, name_nl, name_en, selection_type, is_required, min_select, max_select,
    offer_options(id, name_nl, name_en, price_delta, is_default, active)
  )
`;

const CART_ITEM_SELECT = `
  id, offer_id, quantity, selected_options, note, unit_price_snapshot, created_at,
  offer:offers(
    id, name_nl, name_en, images, active, is_available,
    pickup_available, delivery_available, dine_in_available,
    offer_option_groups(id, name_nl, name_en, offer_options(id, name_nl, name_en))
  )
`;

// Joined into every location fetch below that feeds isAcceptingOrders/isValidSlot
// (fulfilment.service.js) — those read `location.special_dates` to honor a partner's
// Business OS closure/adjusted-hours override for a specific date, same join
// services/locations.service.js's attachLabels attaches for the public location reads.
const SPECIAL_DATES_JOIN = 'location_special_dates(date, end_date, closed, open_time, close_time, periods)';

// Normalizes the joined `location_special_dates` relation onto the flat
// `special_dates` shape fulfilment.service.js expects — mirrors attachLabels in
// services/locations.service.js.
function attachSpecialDates(location) {
  return {
    ...location,
    special_dates: location.location_special_dates ?? [],
    location_special_dates: undefined,
  };
}

const METHOD_VALUES = ['pickup', 'delivery', 'dine_in'];
// Which per-offer channel flag gates each fulfilment method — see
// prepareCheckout's item-eligibility guard below.
const CHANNEL_FIELD_BY_METHOD = {
  pickup: 'pickup_available',
  delivery: 'delivery_available',
  dine_in: 'dine_in_available',
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

function resolveLocale(locale, nl, en) {
  const value = locale === 'en' ? (en || nl) : (nl || en);
  return value ?? null;
}

// ---------- offer / option validation ----------

async function getOfferForCart(offerId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('offers')
    .select(OFFER_SELECT)
    .eq('id', offerId)
    .eq('location_id', locationId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Validates `selectedOptions` (`[{ option_group_id, option_ids }]`) against
 * the offer's option groups (required groups satisfied, min/max_select
 * respected, no unknown group/option ids) and prices the result.
 */
function validateAndPriceOptions(offer, selectedOptions) {
  const groups = offer.offer_option_groups ?? [];
  const groupsById = new Map(groups.map((g) => [g.id, g]));
  const selection = Array.isArray(selectedOptions) ? selectedOptions : [];

  for (const s of selection) {
    if (!groupsById.has(s.option_group_id)) {
      throw serviceError('invalid_options', 'Unknown option group in selection');
    }
  }

  const selectionByGroup = new Map(selection.map((s) => [s.option_group_id, s.option_ids ?? []]));
  let optionsTotal = 0;

  for (const group of groups) {
    const optionIds = selectionByGroup.get(group.id) ?? [];

    if (group.is_required && optionIds.length === 0) {
      throw serviceError('invalid_options', `"${group.name_en}" is required`);
    }
    if (optionIds.length > 0 && optionIds.length < group.min_select) {
      throw serviceError('invalid_options', `"${group.name_en}" requires at least ${group.min_select} selection(s)`);
    }
    if (group.max_select != null && optionIds.length > group.max_select) {
      throw serviceError('invalid_options', `"${group.name_en}" allows at most ${group.max_select} selection(s)`);
    }
    if (group.selection_type === 'single' && optionIds.length > 1) {
      throw serviceError('invalid_options', `"${group.name_en}" allows only one selection`);
    }

    const activeOptions = new Map((group.offer_options ?? []).filter((o) => o.active).map((o) => [o.id, o]));
    for (const id of optionIds) {
      const option = activeOptions.get(id);
      if (!option) throw serviceError('invalid_options', `Invalid option selected for "${group.name_en}"`);
      optionsTotal += Number(option.price_delta ?? 0);
    }
  }

  const unitPrice = Number(offer.price) + optionsTotal;
  return { unitPrice, normalizedSelectedOptions: selection };
}

// ---------- benefit computation ----------

/**
 * First-pass heuristic: applies the highest checkpoint tier the subtotal
 * clears, falling back to the deal's own spend_threshold/benefit_type/value.
 * Date range (start_date/end_date) is respected; valid_days/valid_time are
 * not (those describe in-venue redemption windows, not cart preview).
 */
function computeDealSavings(deal, subtotal) {
  const now = new Date();
  if (deal.start_date && now < new Date(deal.start_date)) return { eligible: false, savings: 0 };
  if (deal.end_date && now > new Date(deal.end_date)) return { eligible: false, savings: 0 };

  const tiers = Array.isArray(deal.checkpoints) && deal.checkpoints.length
    ? deal.checkpoints.slice().sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))
    : [{ amount: deal.spend_threshold ?? 0, benefit_type: deal.benefit_type, benefit_value: deal.benefit_value }];

  const tier = tiers.find((t) => subtotal >= (t.amount ?? 0));
  if (!tier || tier.benefit_value == null) return { eligible: false, savings: 0 };

  const raw = tier.benefit_type === 'percent'
    ? subtotal * (Number(tier.benefit_value) / 100)
    : Number(tier.benefit_value);

  return { eligible: true, savings: Math.min(Math.round(raw * 100) / 100, subtotal) };
}

// ---------- cart lookup ----------

export async function getOrCreateActiveCart(customerId, locationId) {
  const { data: existing, error: selectError } = await supabaseAdmin
    .from('carts')
    .select('*')
    .eq('customer_id', customerId)
    .eq('location_id', locationId)
    .eq('status', 'active')
    .maybeSingle();
  if (selectError) throw selectError;
  if (existing) return existing;

  const { data: created, error: insertError } = await supabaseAdmin
    .from('carts')
    .insert({ customer_id: customerId, location_id: locationId })
    .select('*')
    .single();

  if (insertError) {
    // Concurrent lazy-create raced us — the partial unique index caught it.
    if (insertError.code === '23505') {
      const { data: retry, error: retryError } = await supabaseAdmin
        .from('carts')
        .select('*')
        .eq('customer_id', customerId)
        .eq('location_id', locationId)
        .eq('status', 'active')
        .maybeSingle();
      if (retryError) throw retryError;
      if (retry) return retry;
    }
    throw insertError;
  }
  return created;
}

async function getActiveCartOrThrow(customerId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('carts')
    .select('*')
    .eq('customer_id', customerId)
    .eq('location_id', locationId)
    .eq('status', 'active')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw serviceError('cart_not_found', 'No active cart for this location', 404);
  return data;
}

// ---------- response shaping ----------

function mapCartItem(item, locale) {
  const offer = item.offer ?? {};
  const groupsById = new Map((offer.offer_option_groups ?? []).map((g) => [g.id, g]));

  const selectedOptions = (item.selected_options ?? []).map((s) => {
    const group = groupsById.get(s.option_group_id);
    const optionsById = new Map((group?.offer_options ?? []).map((o) => [o.id, o]));
    return {
      group_name: group ? resolveLocale(locale, group.name_nl, group.name_en) : null,
      option_names: (s.option_ids ?? [])
        .map((id) => optionsById.get(id))
        .filter(Boolean)
        .map((o) => resolveLocale(locale, o.name_nl, o.name_en)),
    };
  });

  const unitPrice = Number(item.unit_price_snapshot);
  return {
    id: item.id,
    offer_id: item.offer_id,
    name: resolveLocale(locale, offer.name_nl, offer.name_en),
    image: (offer.images ?? [])[0] ?? null,
    quantity: item.quantity,
    selected_options: selectedOptions,
    note: item.note ?? null,
    unit_price: unitPrice,
    line_total: Math.round(unitPrice * item.quantity * 100) / 100,
    offer_available: offer.active !== false && offer.is_available !== false,
    // Per-item channel eligibility (Menu & Services "Order channels") — lets
    // the frontend warn/block when the customer's chosen fulfilment method
    // doesn't cover every item already in the cart (e.g. a dine-in-only
    // starter alongside a delivery-only main).
    pickup_available: !!offer.pickup_available,
    delivery_available: !!offer.delivery_available,
    dine_in_available: !!offer.dine_in_available,
  };
}

export async function getCartDetails(cart, locale = 'nl') {
  const [{ data: items, error: itemsError }, { data: rawLocation, error: locationError }, { data: deals, error: dealsError }] =
    await Promise.all([
      supabaseAdmin.from('cart_items').select(CART_ITEM_SELECT).eq('cart_id', cart.id).order('created_at', { ascending: true }),
      supabaseAdmin
        .from('locations')
        .select(`id, packaging_fee, accepting_orders, pickup_available, delivery_available, dine_in_available, opening_hours, weekly_hours, timezone, busy_mode_until, fulfilment_prep_minutes, dine_in_prep_minutes, ${SPECIAL_DATES_JOIN}`)
        .eq('id', cart.location_id)
        .single(),
      supabaseAdmin.from('deals').select('*').eq('location_id', cart.location_id).eq('active', true),
    ]);

  if (itemsError) throw itemsError;
  if (locationError) throw locationError;
  if (dealsError) throw dealsError;

  const location = attachSpecialDates(rawLocation);

  const mappedItems = (items ?? []).map((i) => mapCartItem(i, locale));
  const subtotal = Math.round(mappedItems.reduce((sum, i) => sum + i.line_total, 0) * 100) / 100;

  const eligibleBenefits = (deals ?? []).map((deal) => {
    const { eligible, savings } = computeDealSavings(deal, subtotal);
    return {
      deal_id: deal.id,
      title: resolveLocale(locale, deal.title_nl, deal.title_en) ?? deal.title,
      kind: deal.benefit_type,
      savings,
      eligible,
    };
  });

  let benefitDiscount = 0;
  if (cart.selected_deal_id) {
    const selected = eligibleBenefits.find((b) => b.deal_id === cart.selected_deal_id);
    if (selected?.eligible) benefitDiscount = selected.savings;
  }

  const packagingFee = Number(location.packaging_fee ?? 0);
  const totalBeforeFulfilment = Math.round((subtotal + packagingFee - benefitDiscount) * 100) / 100;
  const deliveryFee = Number(cart.delivery_fee_snapshot ?? 0);
  const total = Math.round((totalBeforeFulfilment + deliveryFee) * 100) / 100;

  // Free-delivery messaging (e.g. "Add €5.00 more for free delivery") for
  // the zone this cart's delivery already matched — deliveryFee itself is
  // already 0.00 when qualified (snapshotted at setFulfilment, see there),
  // this is purely informational for the frontend to render around it.
  // Also carries the matched zone's ETA range (fulfilment.estimated_*)
  // through to GET .../cart so it survives a refresh, same as free_delivery.
  let freeDelivery = null;
  let estimatedDeliveryMinutes = null;
  let estimatedDeliveryMaxMinutes = null;
  if (cart.fulfilment_method === 'delivery' && cart.delivery_area_id) {
    const { data: assignment, error: assignmentError } = await supabaseAdmin
      .from('delivery_area_locations')
      .select('free_delivery_enabled, free_delivery_threshold, estimated_delivery_minutes, estimated_delivery_max_minutes')
      .eq('location_id', cart.location_id)
      .eq('delivery_area_id', cart.delivery_area_id)
      .maybeSingle();
    if (assignmentError) throw assignmentError;

    if (assignment?.free_delivery_enabled && assignment.free_delivery_threshold != null) {
      const threshold = Number(assignment.free_delivery_threshold);
      const qualifies = subtotal >= threshold;
      freeDelivery = {
        enabled: true,
        threshold,
        qualifies,
        amount_remaining: qualifies ? 0 : Math.round((threshold - subtotal) * 100) / 100,
      };
    }

    estimatedDeliveryMinutes = assignment?.estimated_delivery_minutes ?? null;
    estimatedDeliveryMaxMinutes = assignment?.estimated_delivery_max_minutes ?? null;
  }

  return {
    id: cart.id,
    location_id: cart.location_id,
    // The Business OS partner controls this — accepting_orders (master
    // toggle, see the Overview page), whether opening hours + at least one
    // channel actually allow it right now (is_open), and busy mode (adds
    // busy_mode_extra_minutes on top of the base prep time). The frontend
    // should block checkout and show a message whenever is_open is false —
    // POST /:slug/cart/checkout enforces the same check server-side either way.
    fulfilment_status: {
      accepting_orders: !!location.accepting_orders,
      is_open: isAcceptingOrders(location),
      busy_mode_active: !!location.busy_mode_until && new Date(location.busy_mode_until) > new Date(),
      prep_minutes: effectivePrepMinutes(location),
    },
    items: mappedItems,
    eligible_benefits: eligibleBenefits,
    selected_deal_id: cart.selected_deal_id ?? null,
    fulfilment: {
      method: cart.fulfilment_method ?? null,
      address: cart.delivery_address ?? null,
      postcode: cart.delivery_postcode ?? null,
      lat: cart.delivery_lat ?? null,
      lng: cart.delivery_lng ?? null,
      area_id: cart.delivery_area_id ?? null,
      // The matched zone's min–max ETA range (delivery_area_locations,
      // Admin-owned) — null unless method is delivery and a zone matched.
      // Integer minutes, no unit suffix — see GET .../fulfilment-options'
      // identically-shaped fields for the same convention.
      estimated_delivery_minutes: estimatedDeliveryMinutes,
      estimated_delivery_max_minutes: estimatedDeliveryMaxMinutes,
      slot_date: cart.slot_date ?? null,
      slot_time: cart.slot_time ?? null,
      // Dine-in only — number of guests the slot's capacity was checked
      // against (see setFulfilment). Null for pickup/delivery.
      party_size: cart.party_size ?? null,
      // Dine-in only — the location's current prep time, snapshotted here
      // (same convention as estimated_delivery_minutes above) so it survives
      // into the order at checkout. The Track Order page uses this + the
      // moment the order enters "preparing" to show a "please arrive by"
      // banner. Null for pickup/delivery.
      prep_minutes: cart.fulfilment_method === 'dine_in' ? Number(location.dine_in_prep_minutes ?? 20) : null,
    },
    contact: {
      name: cart.contact_name ?? null,
      phone: cart.contact_phone ?? null,
      email: cart.contact_email ?? null,
    },
    // null unless method is delivery and the matched zone has free delivery
    // enabled — see the comment above where it's computed.
    free_delivery: freeDelivery,
    totals: {
      subtotal,
      packaging_fee: packagingFee,
      benefit_discount: -benefitDiscount,
      total_before_fulfilment: totalBeforeFulfilment,
      delivery_fee: deliveryFee,
      total,
    },
  };
}

// ---------- mutations ----------

export async function getCart(customerId, locationId, locale = 'nl') {
  const cart = await getOrCreateActiveCart(customerId, locationId);
  return getCartDetails(cart, locale);
}

export async function addItem(customerId, locationId, { offer_id, quantity = 1, selected_options, note }, locale = 'nl') {
  if (!offer_id) throw serviceError('invalid_request', 'offer_id is required');
  if (!Number.isInteger(quantity) || quantity < 1) throw serviceError('invalid_request', 'quantity must be a positive integer');

  const cart = await getOrCreateActiveCart(customerId, locationId);

  const offer = await getOfferForCart(offer_id, locationId);
  if (!offer) throw serviceError('offer_not_found', 'Offer not found for this location', 404);
  if (!offer.active || !offer.orderable) throw serviceError('offer_not_orderable', 'This item is not available to order', 409);
  if (!offer.is_available) throw serviceError('offer_unavailable', 'This item is currently unavailable', 409);

  const { unitPrice, normalizedSelectedOptions } = validateAndPriceOptions(offer, selected_options);

  const { error } = await supabaseAdmin.from('cart_items').insert({
    cart_id: cart.id,
    offer_id,
    quantity,
    selected_options: normalizedSelectedOptions,
    note: note?.trim() || null,
    unit_price_snapshot: unitPrice,
  });
  if (error) throw error;

  return getCartDetails(cart, locale);
}

export async function updateItem(customerId, locationId, itemId, { quantity, selected_options, note }, locale = 'nl') {
  const cart = await getActiveCartOrThrow(customerId, locationId);

  const { data: item, error: itemError } = await supabaseAdmin
    .from('cart_items')
    .select('id, offer_id')
    .eq('id', itemId)
    .eq('cart_id', cart.id)
    .maybeSingle();
  if (itemError) throw itemError;
  if (!item) throw serviceError('item_not_found', 'Cart item not found', 404);

  const fields = {};

  if (quantity !== undefined) {
    if (!Number.isInteger(quantity) || quantity < 1) throw serviceError('invalid_request', 'quantity must be a positive integer');
    fields.quantity = quantity;
  }

  if (selected_options !== undefined) {
    const offer = await getOfferForCart(item.offer_id, locationId);
    if (!offer) throw serviceError('offer_not_found', 'Offer not found for this location', 404);
    const { unitPrice, normalizedSelectedOptions } = validateAndPriceOptions(offer, selected_options);
    fields.selected_options = normalizedSelectedOptions;
    fields.unit_price_snapshot = unitPrice;
  }

  if (note !== undefined) {
    fields.note = note?.trim() || null;
  }

  if (Object.keys(fields).length > 0) {
    const { error } = await supabaseAdmin.from('cart_items').update(fields).eq('id', itemId);
    if (error) throw error;
  }

  return getCartDetails(cart, locale);
}

export async function removeItem(customerId, locationId, itemId, locale = 'nl') {
  const cart = await getActiveCartOrThrow(customerId, locationId);

  const { data, error } = await supabaseAdmin
    .from('cart_items')
    .delete()
    .eq('id', itemId)
    .eq('cart_id', cart.id)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw serviceError('item_not_found', 'Cart item not found', 404);

  return getCartDetails(cart, locale);
}

export async function clearCart(customerId, locationId, locale = 'nl') {
  const cart = await getActiveCartOrThrow(customerId, locationId);

  const { error } = await supabaseAdmin.from('cart_items').delete().eq('cart_id', cart.id);
  if (error) throw error;

  return getCartDetails(cart, locale);
}

/**
 * GET /api/cart — every active cart this customer has with at least one
 * item, across all locations. Kept cheap: unlike getCartDetails() this does
 * NOT compute the full eligible_benefits list for each location (that would
 * mean fetching every active deal per location just to render a list row).
 * It still applies the cart's currently selected deal (if any and still
 * eligible) so `total_before_fulfilment` matches what GET .../cart returns.
 */
export async function listActiveCartsSummary(customerId) {
  const { data: carts, error: cartsError } = await supabaseAdmin
    .from('carts')
    .select('id, location_id, selected_deal_id')
    .eq('customer_id', customerId)
    .eq('status', 'active');
  if (cartsError) throw cartsError;
  if (!carts?.length) return { carts: [], total_item_count: 0 };

  const cartIds = carts.map((c) => c.id);
  const { data: items, error: itemsError } = await supabaseAdmin
    .from('cart_items')
    .select('cart_id, quantity, unit_price_snapshot')
    .in('cart_id', cartIds);
  if (itemsError) throw itemsError;

  const itemsByCart = new Map();
  for (const item of items ?? []) {
    if (!itemsByCart.has(item.cart_id)) itemsByCart.set(item.cart_id, []);
    itemsByCart.get(item.cart_id).push(item);
  }

  const nonEmptyCarts = carts.filter((c) => itemsByCart.has(c.id));
  if (!nonEmptyCarts.length) return { carts: [], total_item_count: 0 };

  const locationIds = [...new Set(nonEmptyCarts.map((c) => c.location_id))];
  const { data: locations, error: locationsError } = await supabaseAdmin
    .from('locations')
    .select('id, slug, name, images, packaging_fee')
    .in('id', locationIds);
  if (locationsError) throw locationsError;
  const locationsById = new Map((locations ?? []).map((l) => [l.id, l]));

  const dealIds = [...new Set(nonEmptyCarts.map((c) => c.selected_deal_id).filter(Boolean))];
  let dealsById = new Map();
  if (dealIds.length) {
    const { data: deals, error: dealsError } = await supabaseAdmin.from('deals').select('*').in('id', dealIds);
    if (dealsError) throw dealsError;
    dealsById = new Map((deals ?? []).map((d) => [d.id, d]));
  }

  let totalItemCount = 0;
  const summaries = nonEmptyCarts.map((cart) => {
    const cartItems = itemsByCart.get(cart.id) ?? [];
    const itemCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
    const subtotal = Math.round(cartItems.reduce((sum, i) => sum + Number(i.unit_price_snapshot) * i.quantity, 0) * 100) / 100;

    const location = locationsById.get(cart.location_id);
    const packagingFee = Number(location?.packaging_fee ?? 0);

    let benefitDiscount = 0;
    const deal = cart.selected_deal_id ? dealsById.get(cart.selected_deal_id) : null;
    if (deal) {
      const { eligible, savings } = computeDealSavings(deal, subtotal);
      if (eligible) benefitDiscount = savings;
    }

    totalItemCount += itemCount;

    return {
      location_id: cart.location_id,
      location_slug: location?.slug ?? null,
      location_name: location?.name ?? null,
      location_image: (location?.images ?? [])[0] ?? null,
      item_count: itemCount,
      total_before_fulfilment: Math.round((subtotal + packagingFee - benefitDiscount) * 100) / 100,
    };
  });

  return { carts: summaries, total_item_count: totalItemCount };
}

export async function setBenefit(customerId, locationId, dealId, locale = 'nl') {
  const cart = await getOrCreateActiveCart(customerId, locationId);

  if (dealId != null) {
    const { data: deal, error: dealError } = await supabaseAdmin
      .from('deals')
      .select('id')
      .eq('id', dealId)
      .eq('location_id', locationId)
      .eq('active', true)
      .maybeSingle();
    if (dealError) throw dealError;
    if (!deal) throw serviceError('deal_not_found', 'Benefit not found for this location', 404);
  }

  const { error } = await supabaseAdmin.from('carts').update({ selected_deal_id: dealId }).eq('id', cart.id);
  if (error) throw error;

  return getCartDetails({ ...cart, selected_deal_id: dealId }, locale);
}

/**
 * PATCH .../cart/fulfilment — choose pickup, delivery, or dine-in, validate
 * a delivery address/slot or dine-in party size/slot, snapshot the fee.
 * Validates (in order): method available at this location; for delivery —
 * the picked point (lat/lng) falls inside one of the location's active
 * delivery zones, minimum order met against the cart's current subtotal;
 * for dine-in — party_size is a positive integer; slot is one of the
 * currently-generated valid slots for the chosen method (not in the past);
 * slot still has room — pickup/delivery share locations.fulfilment_capacity_per_slot
 * (combined order count), dine-in checks its own guest-count pool against
 * locations.dine_in_max_guests_per_slot instead.
 *
 * lat/lng is the customer's delivery point (geocoded client-side) and
 * `postcode` the customer's postcode — together matched against this
 * location's assigned central delivery areas (Admin-managed, see
 * admin.deliveryAreas.service.js): lat/lng for radius-type areas,
 * postcode for postcode-type areas.
 */
export async function setFulfilment(customerId, locationId, { method, address, lat, lng, postcode, slot_date, slot_time, party_size }, locale = 'nl') {
  if (!METHOD_VALUES.includes(method)) throw serviceError('invalid_request', 'method must be pickup, delivery or dine_in');
  if (!slot_date || !slot_time) throw serviceError('invalid_request', 'slot_date and slot_time are required');

  const cart = await getOrCreateActiveCart(customerId, locationId);

  const { data: rawLocation, error: locationError } = await supabaseAdmin
    .from('locations')
    .select(`*, ${SPECIAL_DATES_JOIN}`)
    .eq('id', locationId)
    .single();
  if (locationError) throw locationError;
  const location = attachSpecialDates(rawLocation);

  if (method === 'pickup' && !location.pickup_available) {
    throw serviceError('method_not_available', 'Pickup is not available at this location', 400);
  }
  if (method === 'delivery' && !location.delivery_available) {
    throw serviceError('method_not_available', 'Delivery is not available at this location', 400);
  }
  if (method === 'dine_in' && !location.dine_in_available) {
    throw serviceError('method_not_available', 'Dine-in is not available at this location', 400);
  }
  if (method === 'dine_in' && (!Number.isInteger(party_size) || party_size < 1)) {
    throw serviceError('invalid_request', 'party_size must be a positive integer for dine-in', 400);
  }

  let deliveryFee = 0;
  let deliveryAddress = null;
  let deliveryPostcode = null;
  let deliveryLat = null;
  let deliveryLng = null;
  let deliveryAreaId = null;
  let partySize = method === 'dine_in' ? party_size : null;

  if (method === 'delivery') {
    if (!address || lat == null || lng == null || isNaN(Number(lat)) || isNaN(Number(lng))) {
      throw serviceError('invalid_request', 'address, lat and lng are required for delivery');
    }

    const normalizedPostcode = postcode ? postcode.replace(/\s+/g, '').toUpperCase() : null;
    const assignments = await listDeliveryAreaAssignments(locationId);
    const assignment = matchDeliveryArea(assignments, { lat, lng, postcode: normalizedPostcode });
    if (!assignment) {
      throw serviceError('outside_delivery_area', 'This address is outside the delivery area', 400);
    }

    const { data: items, error: itemsError } = await supabaseAdmin
      .from('cart_items')
      .select('quantity, unit_price_snapshot')
      .eq('cart_id', cart.id);
    if (itemsError) throw itemsError;

    const subtotal = (items ?? []).reduce((sum, i) => sum + Number(i.unit_price_snapshot) * i.quantity, 0);
    const minimumOrder = Number(assignment.minimum_order_amount ?? 0);
    if (subtotal < minimumOrder) {
      throw serviceError('minimum_order_not_met', `Minimum order for delivery is €${minimumOrder.toFixed(2)}`, 400);
    }

    // Free delivery — a partner-set threshold on this zone assignment
    // (Business OS Availability & Fulfilment page). €0.00, not just
    // "waived" — the frontend should show the delivery line as free rather
    // than omitting it, same as any other €0 line.
    const freeDeliveryThreshold = assignment.free_delivery_enabled && assignment.free_delivery_threshold != null
      ? Number(assignment.free_delivery_threshold)
      : null;
    const qualifiesForFreeDelivery = freeDeliveryThreshold != null && subtotal >= freeDeliveryThreshold;

    deliveryFee = qualifiesForFreeDelivery ? 0 : Number(assignment.delivery_fee);
    deliveryAddress = address.trim();
    deliveryPostcode = normalizedPostcode;
    deliveryLat = Number(lat);
    deliveryLng = Number(lng);
    deliveryAreaId = assignment.delivery_area.id;
  }

  if (!isValidSlot(location, slot_date, slot_time, method === 'dine_in' ? 'dine_in' : 'pickup_delivery')) {
    throw serviceError('invalid_slot', 'That time slot is no longer available', 400);
  }

  const normalizedSlotTime = slot_time.length >= 5 ? slot_time.slice(0, 5) : slot_time;

  if (method === 'dine_in') {
    // Guest-count capacity, independent of the pickup/delivery order-count
    // pool below — a full dining room doesn't affect pickup/delivery slots
    // and vice versa. Null max = unlimited (no check).
    if (location.dine_in_max_guests_per_slot != null) {
      const bookedGuests = await countBookedDineInGuests(locationId, slot_date, cart.id);
      const alreadyBooked = bookedGuests.get(normalizedSlotTime) ?? 0;
      if (alreadyBooked + partySize > location.dine_in_max_guests_per_slot) {
        throw serviceError('slot_full', 'That time slot does not have enough seats left — please choose another', 409);
      }
    }
  } else {
    // Capacity is combined across pickup + delivery for this slot (matches
    // the single "Orders per 15 min" field in Business OS) — excludes this
    // cart's own existing hold so re-confirming the same slot doesn't count
    // against itself.
    const bookedCounts = await countBookedSlots(locationId, slot_date, cart.id);
    const capacity = location.fulfilment_capacity_per_slot || 0;
    if ((bookedCounts.get(normalizedSlotTime) ?? 0) >= capacity) {
      throw serviceError('slot_full', 'That time slot is fully booked — please choose another', 409);
    }
  }

  const fulfilmentFields = {
    fulfilment_method: method,
    delivery_address: deliveryAddress,
    delivery_postcode: deliveryPostcode,
    delivery_lat: deliveryLat,
    delivery_lng: deliveryLng,
    delivery_area_id: deliveryAreaId,
    slot_date,
    slot_time,
    delivery_fee_snapshot: deliveryFee,
    party_size: partySize,
  };

  const { error } = await supabaseAdmin.from('carts').update(fulfilmentFields).eq('id', cart.id);
  if (error) throw error;

  return getCartDetails({ ...cart, ...fulfilmentFields }, locale);
}

/**
 * PATCH .../cart/contact — name/phone/email for the order. All-or-nothing
 * replace, same convention as setFulfilment: no partial updates. No
 * dependency on fulfilment already being set.
 */
export async function setContact(customerId, locationId, { name, phone, email }, locale = 'nl') {
  const trimmedName = name?.trim();
  const trimmedPhone = phone?.trim();
  const trimmedEmail = email?.trim();

  if (!trimmedName || !trimmedPhone || !trimmedEmail) {
    throw serviceError('invalid_request', 'name, phone and email are required');
  }
  if (!EMAIL_RE.test(trimmedEmail)) {
    throw serviceError('invalid_request', 'email is invalid');
  }

  const cart = await getOrCreateActiveCart(customerId, locationId);

  const contactFields = {
    contact_name: trimmedName,
    contact_phone: trimmedPhone,
    contact_email: trimmedEmail,
  };

  const { error } = await supabaseAdmin.from('carts').update(contactFields).eq('id', cart.id);
  if (error) throw error;

  return getCartDetails({ ...cart, ...contactFields }, locale);
}

/**
 * POST .../cart/checkout — re-validates the cart is orderable (has items,
 * fulfilment and contact already set) and that the fulfilment choice made
 * earlier still holds at the moment of payment: the slot still exists and
 * has room, and — for delivery — the saved point still falls inside an
 * eligible delivery area. Reuses the exact same checks/error codes as setFulfilment.
 *
 * Never mutates the cart or creates the order — that's the caller's job
 * (order.service.js + the Mollie call). The cart only ever converts once
 * the webhook confirms payment.
 */
export async function prepareCheckout(customerId, locationId, locale = 'nl') {
  let cart;
  try {
    cart = await getActiveCartOrThrow(customerId, locationId);
  } catch (err) {
    if (err.code === 'cart_not_found') throw serviceError('cart_empty', 'Cart has no items', 400);
    throw err;
  }

  const { data: items, error: itemsError } = await supabaseAdmin
    .from('cart_items')
    .select('id, offer:offers(id, name_nl, name_en, pickup_available, delivery_available, dine_in_available)')
    .eq('cart_id', cart.id);
  if (itemsError) throw itemsError;
  if (!items?.length) throw serviceError('cart_empty', 'Cart has no items', 400);

  if (!cart.fulfilment_method) throw serviceError('fulfilment_required', 'Fulfilment must be set before checkout', 400);
  if (!cart.contact_email) throw serviceError('contact_required', 'Contact details must be set before checkout', 400);

  // Defense in depth — the frontend already blocks Continue/Pay when a cart
  // mixes items across channels (e.g. a dine-in-only starter with a
  // delivery-only main), but an item's own channel flags can change between
  // page load and this request (a partner edits the offer mid-checkout), or
  // this endpoint could be hit directly. Never let mismatched items through
  // to payment regardless.
  const channelField = CHANNEL_FIELD_BY_METHOD[cart.fulfilment_method];
  if (channelField) {
    const ineligible = items.filter((i) => !i.offer?.[channelField]);
    if (ineligible.length) {
      const err = serviceError(
        'items_not_available_for_method',
        'Some items in your cart are not available for the chosen fulfilment method',
        409,
      );
      err.items = ineligible.map((i) => ({
        offer_id: i.offer?.id ?? null,
        name: resolveLocale(locale, i.offer?.name_nl, i.offer?.name_en),
      }));
      throw err;
    }
  }

  const { data: rawLocation, error: locationError } = await supabaseAdmin
    .from('locations')
    .select(`*, ${SPECIAL_DATES_JOIN}`)
    .eq('id', locationId)
    .single();
  if (locationError) throw locationError;
  const location = attachSpecialDates(rawLocation);

  // The Business OS "Orders open" master toggle (or opening hours/a special-date
  // closure for right now, or both channels off) — block before any order row or
  // Mollie payment is created, never just a soft warning. Same check backs
  // fulfilment_status.is_open on GET .../cart, so the frontend can disable
  // the checkout button ahead of time instead of only finding out here.
  if (!isAcceptingOrders(location)) {
    throw serviceError('orders_closed', 'This location is not accepting orders right now', 409);
  }

  if (cart.fulfilment_method === 'delivery') {
    const assignments = await listDeliveryAreaAssignments(locationId);
    const assignment = matchDeliveryArea(assignments, {
      lat: cart.delivery_lat,
      lng: cart.delivery_lng,
      postcode: cart.delivery_postcode,
    });
    if (!assignment) throw serviceError('outside_delivery_area', 'This address is no longer inside the delivery area', 400);
  }

  // Re-derives cart.slot_date's actual generated slots — now special-date aware (see
  // fulfilment.service.js#getOpeningWindowForDate) — so this also rejects a slot that
  // was valid when picked but whose date has since been marked closed (or given
  // adjusted hours) via a Business OS special date, not just a slot that's now in the past.
  if (!isValidSlot(location, cart.slot_date, cart.slot_time, cart.fulfilment_method === 'dine_in' ? 'dine_in' : 'pickup_delivery')) {
    throw serviceError('invalid_slot', 'That time slot is no longer available', 400);
  }

  const normalizedSlotTime = cart.slot_time.length >= 5 ? cart.slot_time.slice(0, 5) : cart.slot_time;

  if (cart.fulfilment_method === 'dine_in') {
    if (location.dine_in_max_guests_per_slot != null) {
      const bookedGuests = await countBookedDineInGuests(locationId, cart.slot_date, cart.id);
      const alreadyBooked = bookedGuests.get(normalizedSlotTime) ?? 0;
      if (alreadyBooked + (cart.party_size ?? 0) > location.dine_in_max_guests_per_slot) {
        throw serviceError('slot_full', 'That time slot does not have enough seats left — please choose another', 409);
      }
    }
  } else {
    const bookedCounts = await countBookedSlots(locationId, cart.slot_date, cart.id);
    const capacity = location.fulfilment_capacity_per_slot || 0;
    if ((bookedCounts.get(normalizedSlotTime) ?? 0) >= capacity) {
      throw serviceError('slot_full', 'That time slot is fully booked — please choose another', 409);
    }
  }

  const details = await getCartDetails(cart, locale);
  return { cart, location, details };
}
