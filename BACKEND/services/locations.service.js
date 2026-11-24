import { expandExceptionsByDate } from '../lib/openingHours.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  haversineKm, isLocationOpenOnDate, isLocationOpenNow,
  matchDeliveryArea, listDeliveryAreaAssignmentsForLocations,
} from './fulfilment.service.js';

const LOCATION_SELECT = `
  *,
  deals(*),
  partner:partners(active),
  main_category:main_categories(id, name, slug),
  city:cities(id, name, area:areas(id, name, slug)),
  primary_label:category_labels!primary_label_id(id, name),
  location_secondary_labels(label:category_labels(id, name)),
  location_special_dates(id, date, end_date, closed, open_time, close_time, periods, note)
`;

const attachLabels = (loc) => {
  // Only ever surface today/future overrides — past closures aren't useful
  // to a customer deciding whether to visit.
  const today = new Date().toISOString().slice(0, 10);
  const special_dates = expandExceptionsByDate(loc.location_special_dates, today);
  return {
    ...loc,
    primary_label: loc.primary_label ?? null,
    secondary_labels: (loc.location_secondary_labels ?? [])
      .map(r => r.label)
      .filter(Boolean),
    location_secondary_labels: undefined,
    special_dates,
    location_special_dates: undefined,
    // Whether this location is open RIGHT NOW — recurring opening_hours, overridden by
    // a `special_dates` entry for today if one exists (closure or adjusted hours set via
    // Business OS Profile). Single computed source of truth for the "Open"/"Closed" badge
    // shown on the public Locations list, location detail page, and featured location —
    // clients should read this instead of re-deriving it from opening_hours alone, which
    // (unlike this) has no way to know about a same-day special-date closure.
    is_open_now: isLocationOpenNow({ ...loc, special_dates }),
  };
};

export const getActiveLocations = async ({
  category,
  cuisine,
  place_type,
  meal_time,
  dietary,
  store_type,
  product_tags,
  features,
  experience_type,
  suitable_for,
  indoor_outdoor,
  service_location,
  lat,
  lng,
  radius_km,
  visit_date,
  visit_time,
} = {}) => {
  let query = supabaseAdmin
    .from('locations')
    .select(LOCATION_SELECT)
    .eq('active', true)
    .eq('deals.active', true)
    .order('name', { ascending: true });

  if (category) {
    if (category === 'shops') {
      query = query.in('category', ['shops', 'groceries']);
    } else if (category === 'services_care') {
      query = query.in('category', ['services_care', 'services']);
    } else {
      query = query.eq('category', category);
    }
  }
  // Each .overlaps() call is a separate WHERE clause the array `&&` operator
  // OR-matches within — Postgrest ANDs the calls together, giving
  // AND-across-dimensions / OR-within-dimension for free.
  if (cuisine?.length) query = query.overlaps('cuisine_tags', cuisine);
  if (place_type?.length) query = query.overlaps('place_type', place_type);
  if (meal_time?.length) query = query.overlaps('meal_times', meal_time);
  if (dietary?.length) query = query.overlaps('dietary_tags', dietary);
  if (store_type?.length) query = query.overlaps('store_type', store_type);
  if (product_tags?.length) query = query.overlaps('product_tags', product_tags);
  if (features?.length) query = query.overlaps('features', features);
  if (experience_type?.length) query = query.overlaps('experience_type', experience_type);
  if (suitable_for?.length) query = query.overlaps('suitable_for', suitable_for);
  if (indoor_outdoor?.length) query = query.overlaps('indoor_outdoor', indoor_outdoor);
  if (service_location?.length) query = query.overlaps('service_location', service_location);

  const { data, error } = await query;
  if (error) throw error;

  let results = (data ?? []).map(attachLabels);

  // Distance: no PostGIS extension installed (coordinates is plain
  // jsonb {lat,lng}) — at MVP scale, filter in-memory rather than adding a
  // geography column now. Revisit if the location count grows large.
  const hasDistanceFilter = lat != null && lng != null && radius_km != null;
  if (hasDistanceFilter) {
    results = results.filter((loc) => {
      if (!loc.coordinates?.lat || !loc.coordinates?.lng) return false;
      const km = haversineKm(loc.coordinates.lat, loc.coordinates.lng, lat, lng);
      loc._distanceKm = Math.round(km * 10) / 10;
      return km <= radius_km;
    });
  }

  // Date/time: soft filter only — meal_times + opening_hours/special_dates,
  // no live slot/capacity backing (see the filtering plan for why).
  if (visit_date) {
    results = results.filter((loc) => isLocationOpenOnDate(loc, visit_date, visit_time));
  }

  // Bulk zone-aware delivery eligibility: same matchDeliveryArea() check
  // GET /api/locations/:slug/fulfilment-options?method=delivery runs for one
  // location, just run here across the whole (already filtered/paged-down)
  // result set in a single query instead of one fulfilment-options call per
  // card. Only computed when a point was given — otherwise there's nothing
  // to match against and the field is left null (never a guessed boolean).
  // A location with delivery_available=false, or with no delivery zone
  // configured/matching, resolves to false — never null/omitted — so the
  // frontend can filter on it unambiguously.
  const hasPoint = lat != null && lng != null && !isNaN(Number(lat)) && !isNaN(Number(lng));
  if (hasPoint) {
    const deliveryLocationIds = results.filter((loc) => loc.delivery_available).map((loc) => loc.id);
    const assignmentsByLocation = await listDeliveryAreaAssignmentsForLocations(deliveryLocationIds);
    for (const loc of results) {
      loc._deliveryEligible = loc.delivery_available
        ? !!matchDeliveryArea(assignmentsByLocation.get(loc.id) ?? [], { lat, lng })
        : false;
    }
  }

  return results;
};

export const getLocationBySlug = async (slug) => {
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select(LOCATION_SELECT)
    .eq('slug', slug)
    .eq('active', true)
    .eq('deals.active', true)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return null;
    }
    throw error;
  }

  return attachLabels(data);
};
