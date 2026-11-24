/**
 * services/admin.deliveryAreas.service.js
 *
 * Data layer for Admin's central Delivery Area management
 * (099_central_delivery_areas.sql). A delivery_areas row is a reusable
 * definition — radius band from an Area/City center, or a postcode list —
 * assignable to many locations via delivery_area_locations, which is where
 * fee/minimum order/ETA/enabled/priority actually live. Editing a
 * delivery_areas row therefore automatically applies everywhere it's
 * assigned, without touching any assignment row.
 *
 * RLS on both tables is service-role-only (same as location_delivery_zones
 * in 085), so this uses supabaseAdmin rather than the publishable-key
 * client admin.areas.service.js uses.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { haversineKm } from './fulfilment.service.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

const normalizePostcode = (pc) => (pc ? String(pc).replace(/\s+/g, '').toUpperCase() : null);

const AREA_SELECT = '*, center_area:areas(id, name, coordinates), center_city:cities(id, name, coordinates)';

// Accepts either a raw joined delivery_areas row (center_area/center_city
// still attached, e.g. straight from a query) OR an already-serializeArea()'d
// one (center_area/center_city stripped, replaced by a flat `center`) —
// callers like listEligibleLocations/assignLocations go through
// getDeliveryArea(), which returns the serialized shape, so this must
// handle both or eligibility checks silently see no center and match
// nothing (bug: every radius-type area showed zero eligible locations).
function resolveCenter(area) {
  if (area.center?.lat != null && area.center?.lng != null) return area.center;
  const source = area.center_source === 'city' ? area.center_city : area.center_area;
  return source?.coordinates?.lat != null && source?.coordinates?.lng != null
    ? { lat: Number(source.coordinates.lat), lng: Number(source.coordinates.lng) }
    : null;
}

function serializeArea(area) {
  const { center_area, center_city, ...rest } = area;
  return {
    ...rest,
    center_name: (area.center_source === 'city' ? center_city?.name : center_area?.name) ?? null,
    center: resolveCenter(area),
  };
}

// ---------- area definitions ----------

export async function listDeliveryAreas() {
  const [{ data: areas, error }, { data: counts, error: countError }] = await Promise.all([
    supabaseAdmin.from('delivery_areas').select(AREA_SELECT).order('name'),
    supabaseAdmin.from('delivery_area_locations').select('delivery_area_id'),
  ]);
  if (error) throw error;
  if (countError) throw countError;

  const countByArea = new Map();
  for (const row of counts ?? []) {
    countByArea.set(row.delivery_area_id, (countByArea.get(row.delivery_area_id) ?? 0) + 1);
  }

  return (areas ?? []).map((a) => ({ ...serializeArea(a), assigned_location_count: countByArea.get(a.id) ?? 0 }));
}

export async function getDeliveryArea(id) {
  const { data, error } = await supabaseAdmin.from('delivery_areas').select(AREA_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw serviceError('delivery_area_not_found', 'Delivery area not found', 404);
  return serializeArea(data);
}

function validateAreaFields(fields, { partial = false } = {}) {
  const patch = {};

  if (!partial || fields.name !== undefined) {
    if (!fields.name || !String(fields.name).trim()) throw serviceError('invalid_request', 'name is required');
    patch.name = fields.name.trim();
  }

  const centerSource = fields.center_source;
  if (!partial || centerSource !== undefined) {
    if (!['area', 'city'].includes(centerSource)) throw serviceError('invalid_request', 'center_source must be area or city');
    if (centerSource === 'area') {
      if (!fields.center_area_id) throw serviceError('invalid_request', 'center_area_id is required when center_source is area');
      patch.center_source = 'area';
      patch.center_area_id = fields.center_area_id;
      patch.center_city_id = null;
    } else {
      if (!fields.center_city_id) throw serviceError('invalid_request', 'center_city_id is required when center_source is city');
      patch.center_source = 'city';
      patch.center_city_id = fields.center_city_id;
      patch.center_area_id = null;
    }
  }

  const matchType = fields.match_type;
  if (!partial || matchType !== undefined) {
    if (!['radius', 'postcode'].includes(matchType)) throw serviceError('invalid_request', 'match_type must be radius or postcode');
    patch.match_type = matchType;
    if (matchType === 'radius') {
      const min = fields.radius_min_km;
      const max = fields.radius_max_km;
      if (min == null || isNaN(Number(min)) || Number(min) < 0) {
        throw serviceError('invalid_request', 'radius_min_km must be a non-negative number');
      }
      if (max != null && (isNaN(Number(max)) || Number(max) <= Number(min))) {
        throw serviceError('invalid_request', 'radius_max_km must be greater than radius_min_km');
      }
      patch.radius_min_km = min;
      patch.radius_max_km = max ?? null;
      patch.postcodes = null;
    } else {
      const postcodes = Array.isArray(fields.postcodes)
        ? fields.postcodes.map(normalizePostcode).filter(Boolean)
        : [];
      if (postcodes.length === 0) throw serviceError('invalid_request', 'postcodes must be a non-empty list');
      patch.postcodes = [...new Set(postcodes)];
      patch.radius_min_km = null;
      patch.radius_max_km = null;
    }
  }

  if (fields.is_active !== undefined) patch.is_active = !!fields.is_active;

  // Defaults seeded onto a delivery_area_locations row the moment a
  // location is assigned to this zone (see assignLocations() below) — not
  // read at checkout, so editing them never touches existing assignments.
  if (fields.default_delivery_fee !== undefined) {
    if (isNaN(Number(fields.default_delivery_fee)) || Number(fields.default_delivery_fee) < 0) {
      throw serviceError('invalid_request', 'default_delivery_fee must be a non-negative number');
    }
    patch.default_delivery_fee = Number(fields.default_delivery_fee);
  }
  if (fields.default_minimum_order_amount !== undefined) {
    if (isNaN(Number(fields.default_minimum_order_amount)) || Number(fields.default_minimum_order_amount) < 0) {
      throw serviceError('invalid_request', 'default_minimum_order_amount must be a non-negative number');
    }
    patch.default_minimum_order_amount = Number(fields.default_minimum_order_amount);
  }
  if (fields.default_eta_min_minutes !== undefined) {
    patch.default_eta_min_minutes = fields.default_eta_min_minutes === null || fields.default_eta_min_minutes === ''
      ? null
      : Number(fields.default_eta_min_minutes);
  }
  if (fields.default_eta_max_minutes !== undefined) {
    patch.default_eta_max_minutes = fields.default_eta_max_minutes === null || fields.default_eta_max_minutes === ''
      ? null
      : Number(fields.default_eta_max_minutes);
  }
  if (
    patch.default_eta_min_minutes != null &&
    patch.default_eta_max_minutes != null &&
    patch.default_eta_max_minutes < patch.default_eta_min_minutes
  ) {
    throw serviceError('invalid_request', 'default_eta_max_minutes must be greater than or equal to default_eta_min_minutes');
  }

  return patch;
}

export async function createDeliveryArea(fields) {
  const patch = validateAreaFields(fields);
  const { data, error } = await supabaseAdmin.from('delivery_areas').insert(patch).select(AREA_SELECT).single();
  if (error) throw error;
  return serializeArea(data);
}

export async function updateDeliveryArea(id, fields) {
  await getDeliveryArea(id); // 404s early
  const patch = validateAreaFields(fields, { partial: true });
  if (Object.keys(patch).length === 0) return getDeliveryArea(id);

  const { data, error } = await supabaseAdmin.from('delivery_areas').update(patch).eq('id', id).select(AREA_SELECT).single();
  if (error) throw error;
  return serializeArea(data);
}

export async function toggleDeliveryArea(id) {
  const existing = await getDeliveryArea(id);
  const { data, error } = await supabaseAdmin
    .from('delivery_areas')
    .update({ is_active: !existing.is_active })
    .eq('id', id)
    .select('id, is_active')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteDeliveryArea(id, { force = false } = {}) {
  await getDeliveryArea(id); // 404s early

  if (!force) {
    const { count, error: countError } = await supabaseAdmin
      .from('delivery_area_locations')
      .select('id', { count: 'exact', head: true })
      .eq('delivery_area_id', id);
    if (countError) throw countError;
    if (count > 0) {
      throw serviceError(
        'delivery_area_has_assignments',
        `This area is assigned to ${count} location${count === 1 ? '' : 's'} — pass force to delete anyway`,
        409,
      );
    }
  }

  const { error } = await supabaseAdmin.from('delivery_areas').delete().eq('id', id);
  if (error) throw error;
}

// ---------- geometry matching (shared with checkout) ----------

/**
 * @param {{ lat: number|null, lng: number|null, postcode: string|null }} location
 *   Minimal shape both a `locations` row (coordinates.lat/lng, postcode) and
 *   a customer-picked point (lat/lng, postcode) satisfy — see
 *   locationToPoint()/customerToPoint() below.
 */
export function pointMatchesArea(area, point) {
  if (!area.is_active) return false;

  if (area.match_type === 'radius') {
    const center = resolveCenter(area);
    if (!center || point.lat == null || point.lng == null) return false;
    const distanceKm = haversineKm(center.lat, center.lng, point.lat, point.lng);
    const min = Number(area.radius_min_km ?? 0);
    const max = area.radius_max_km != null ? Number(area.radius_max_km) : null;
    return distanceKm >= min && (max == null || distanceKm < max);
  }

  if (area.match_type === 'postcode') {
    const pc = normalizePostcode(point.postcode);
    if (!pc) return false;
    return (area.postcodes ?? []).includes(pc);
  }

  return false;
}

function locationToPoint(location) {
  return {
    lat: location.coordinates?.lat != null ? Number(location.coordinates.lat) : null,
    lng: location.coordinates?.lng != null ? Number(location.coordinates.lng) : null,
    postcode: location.postcode ?? null,
  };
}

// ---------- assignment (delivery_area_locations) ----------

export async function listEligibleLocations(areaId) {
  const area = await getDeliveryArea(areaId);

  const [{ data: locations, error }, { data: assigned, error: assignedError }] = await Promise.all([
    supabaseAdmin.from('locations').select('id, name, address, postcode, coordinates, active').order('name'),
    supabaseAdmin.from('delivery_area_locations').select('location_id').eq('delivery_area_id', areaId),
  ]);
  if (error) throw error;
  if (assignedError) throw assignedError;

  const assignedIds = new Set((assigned ?? []).map((r) => r.location_id));

  return (locations ?? [])
    .filter((loc) => pointMatchesArea(area, locationToPoint(loc)))
    .map((loc) => ({ ...loc, already_assigned: assignedIds.has(loc.id) }));
}

const ASSIGNMENT_SELECT = '*, location:locations(id, name, address, postcode, coordinates, active)';

export async function listAssignedLocations(areaId) {
  await getDeliveryArea(areaId); // 404s early
  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .select(ASSIGNMENT_SELECT)
    .eq('delivery_area_id', areaId)
    .order('priority', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

async function nextPriorityForLocation(locationId) {
  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .select('priority')
    .eq('location_id', locationId)
    .order('priority', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? Number(data.priority) + 1 : 0;
}

export async function assignLocations(areaId, locationIds, defaults = {}) {
  if (!Array.isArray(locationIds) || locationIds.length === 0) {
    throw serviceError('invalid_request', 'locationIds must be a non-empty array');
  }

  const area = await getDeliveryArea(areaId);

  const { data: locations, error } = await supabaseAdmin
    .from('locations')
    .select('id, postcode, coordinates')
    .in('id', locationIds);
  if (error) throw error;

  const found = new Map((locations ?? []).map((l) => [l.id, l]));
  const ineligible = locationIds.filter((id) => !found.has(id) || !pointMatchesArea(area, locationToPoint(found.get(id))));
  if (ineligible.length > 0) {
    throw serviceError('location_not_eligible', `${ineligible.length} location(s) do not fall inside this area`, 409);
  }

  const { data: existing, error: existingError } = await supabaseAdmin
    .from('delivery_area_locations')
    .select('location_id')
    .eq('delivery_area_id', areaId)
    .in('location_id', locationIds);
  if (existingError) throw existingError;
  const already = new Set((existing ?? []).map((r) => r.location_id));
  const toInsert = locationIds.filter((id) => !already.has(id));

  if (toInsert.length === 0) return listAssignedLocations(areaId);

  // Explicit per-call defaults win; otherwise fall back to the zone's own
  // default_* fields (set once in the Add/Edit zone form), then 0/null.
  const fee =
    defaults.delivery_fee != null && !isNaN(Number(defaults.delivery_fee))
      ? Number(defaults.delivery_fee)
      : Number(area.default_delivery_fee ?? 0);
  const minOrder =
    defaults.minimum_order_amount != null && !isNaN(Number(defaults.minimum_order_amount))
      ? Number(defaults.minimum_order_amount)
      : Number(area.default_minimum_order_amount ?? 0);
  const etaMin =
    defaults.estimated_delivery_minutes != null && !isNaN(Number(defaults.estimated_delivery_minutes))
      ? Number(defaults.estimated_delivery_minutes)
      : area.default_eta_min_minutes ?? null;
  const etaMax =
    defaults.estimated_delivery_max_minutes != null && !isNaN(Number(defaults.estimated_delivery_max_minutes))
      ? Number(defaults.estimated_delivery_max_minutes)
      : area.default_eta_max_minutes ?? null;

  const rows = [];
  for (const locationId of toInsert) {
    rows.push({
      delivery_area_id: areaId,
      location_id: locationId,
      delivery_fee: fee,
      minimum_order_amount: minOrder,
      estimated_delivery_minutes: etaMin,
      estimated_delivery_max_minutes: etaMax,
      priority: await nextPriorityForLocation(locationId),
    });
  }

  const { error: insertError } = await supabaseAdmin.from('delivery_area_locations').insert(rows);
  if (insertError) throw insertError;

  return listAssignedLocations(areaId);
}

async function getAssignmentOrThrow(areaId, locationId) {
  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .select('*')
    .eq('delivery_area_id', areaId)
    .eq('location_id', locationId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw serviceError('assignment_not_found', 'This location is not assigned to this delivery area', 404);
  return data;
}

export async function updateAssignment(areaId, locationId, fields) {
  const existing = await getAssignmentOrThrow(areaId, locationId);

  const patch = {};
  if (fields.delivery_fee !== undefined) {
    if (isNaN(Number(fields.delivery_fee)) || Number(fields.delivery_fee) < 0) {
      throw serviceError('invalid_request', 'delivery_fee must be a non-negative number');
    }
    patch.delivery_fee = Number(fields.delivery_fee);
  }
  if (fields.minimum_order_amount !== undefined) {
    if (isNaN(Number(fields.minimum_order_amount)) || Number(fields.minimum_order_amount) < 0) {
      throw serviceError('invalid_request', 'minimum_order_amount must be a non-negative number');
    }
    patch.minimum_order_amount = Number(fields.minimum_order_amount);
  }
  if (fields.estimated_delivery_minutes !== undefined) {
    patch.estimated_delivery_minutes =
      fields.estimated_delivery_minutes === null || fields.estimated_delivery_minutes === ''
        ? null
        : Number(fields.estimated_delivery_minutes);
  }
  if (fields.estimated_delivery_max_minutes !== undefined) {
    patch.estimated_delivery_max_minutes =
      fields.estimated_delivery_max_minutes === null || fields.estimated_delivery_max_minutes === ''
        ? null
        : Number(fields.estimated_delivery_max_minutes);
  }
  if (fields.is_enabled !== undefined) patch.is_enabled = !!fields.is_enabled;
  if (fields.priority !== undefined) patch.priority = Number(fields.priority);

  if (Object.keys(patch).length === 0) return existing;

  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .update(patch)
    .eq('id', existing.id)
    .select(ASSIGNMENT_SELECT)
    .single();
  if (error) throw error;
  return data;
}

export async function removeAssignment(areaId, locationId) {
  await getAssignmentOrThrow(areaId, locationId);
  const { error } = await supabaseAdmin
    .from('delivery_area_locations')
    .delete()
    .eq('delivery_area_id', areaId)
    .eq('location_id', locationId);
  if (error) throw error;
}

export async function bulkRemoveAssignments(areaId, locationIds) {
  if (!Array.isArray(locationIds) || locationIds.length === 0) {
    throw serviceError('invalid_request', 'locationIds must be a non-empty array');
  }
  const { error } = await supabaseAdmin
    .from('delivery_area_locations')
    .delete()
    .eq('delivery_area_id', areaId)
    .in('location_id', locationIds);
  if (error) throw error;
}

// ---------- location-centric view (priority ordering across areas) ----------

export async function listLocationDeliveryAreas(locationId) {
  const { data, error } = await supabaseAdmin
    .from('delivery_area_locations')
    .select(`*, delivery_area:delivery_areas(${AREA_SELECT})`)
    .eq('location_id', locationId)
    .order('priority', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => ({ ...row, delivery_area: row.delivery_area ? serializeArea(row.delivery_area) : null }));
}

export async function reorderLocationPriority(locationId, orderedAreaIds) {
  if (!Array.isArray(orderedAreaIds) || orderedAreaIds.length === 0) {
    throw serviceError('invalid_request', 'orderedAreaIds must be a non-empty array');
  }

  await Promise.all(
    orderedAreaIds.map((areaId, index) =>
      supabaseAdmin
        .from('delivery_area_locations')
        .update({ priority: index })
        .eq('location_id', locationId)
        .eq('delivery_area_id', areaId),
    ),
  );

  return listLocationDeliveryAreas(locationId);
}
