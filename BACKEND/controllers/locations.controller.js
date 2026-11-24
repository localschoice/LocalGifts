import * as locationsService from '../services/locations.service.js';
import { isDealEligible } from '../services/eligibility.service.js';
import { getCustomerMatchContext, rankLocationDeals, explainFilterMatches } from '../services/matching.service.js';
import {
  PLACE_TYPES, MEAL_TIMES, STORE_TYPES, FEATURES,
  EXPERIENCE_TYPES, SUITABLE_FOR, INDOOR_OUTDOOR, SERVICE_LOCATION,
} from '../constants/discoverFilters.js';

const parseMulti = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean) : undefined);
const parseNumber = (v) => (v === undefined || v === '' ? undefined : Number(v));

export const getActiveLocations = async (req, res, next) => {
  try {
    const { locale = 'nl', category, visit_date, visit_time } = req.query;
    const cuisine = parseMulti(req.query.cuisine);
    const place_type = parseMulti(req.query.place_type);
    const meal_time = parseMulti(req.query.meal_time);
    const dietary = parseMulti(req.query.dietary);
    const store_type = parseMulti(req.query.store_type);
    const product_tags = parseMulti(req.query.product_tags);
    const features = parseMulti(req.query.features);
    const experience_type = parseMulti(req.query.experience_type);
    const suitable_for = parseMulti(req.query.suitable_for);
    const indoor_outdoor = parseMulti(req.query.indoor_outdoor);
    const service_location = parseMulti(req.query.service_location);

    const errors = {};
    if (place_type?.some((v) => !PLACE_TYPES.includes(v))) {
      errors.place_type = `place_type values must be one of ${PLACE_TYPES.join(', ')}`;
    }
    if (meal_time?.some((v) => !MEAL_TIMES.includes(v))) {
      errors.meal_time = `meal_time values must be one of ${MEAL_TIMES.join(', ')}`;
    }
    if (store_type?.some((v) => !STORE_TYPES.includes(v))) {
      errors.store_type = `store_type values must be one of ${STORE_TYPES.join(', ')}`;
    }
    if (features?.some((v) => !FEATURES.includes(v))) {
      errors.features = `features values must be one of ${FEATURES.join(', ')}`;
    }
    if (experience_type?.some((v) => !EXPERIENCE_TYPES.includes(v))) {
      errors.experience_type = `experience_type values must be one of ${EXPERIENCE_TYPES.join(', ')}`;
    }
    if (suitable_for?.some((v) => !SUITABLE_FOR.includes(v))) {
      errors.suitable_for = `suitable_for values must be one of ${SUITABLE_FOR.join(', ')}`;
    }
    if (indoor_outdoor?.some((v) => !INDOOR_OUTDOOR.includes(v))) {
      errors.indoor_outdoor = `indoor_outdoor values must be one of ${INDOOR_OUTDOOR.join(', ')}`;
    }
    if (service_location?.some((v) => !SERVICE_LOCATION.includes(v))) {
      errors.service_location = `service_location values must be one of ${SERVICE_LOCATION.join(', ')}`;
    }
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    const ctx = await getCustomerMatchContext(req.customer?.customerId);

    // An explicit query param always overrides the customer's saved
    // default; an omitted one falls back to their preference when logged in.
    const lat = parseNumber(req.query.lat);
    const lng = parseNumber(req.query.lng);
    const radius_km = parseNumber(req.query.radius_km) ?? ctx.preferences?.distance_preference_km ?? undefined;

    const activeFilters = {
      dietary, cuisine, place_type, meal_time, radius_km,
      store_type, product_tags, features, experience_type, suitable_for, indoor_outdoor, service_location,
    };

    const locations = await locationsService.getActiveLocations({
      category, cuisine, place_type, meal_time, dietary,
      store_type, product_tags, features, experience_type, suitable_for, indoor_outdoor, service_location,
      lat, lng, radius_km, visit_date, visit_time,
    });

    const mapped = locations.map(loc => mapLocation(loc, locale, ctx, activeFilters));
    if (ctx.isLoggedIn) {
      mapped.sort((a, b) => (b._relevance ?? 0) - (a._relevance ?? 0));
    }
    res.status(200).json(mapped.map(({ _relevance, ...loc }) => loc));
  } catch (error) {
    next(error);
  }
};

export const mapLocation = (loc, locale = 'nl', ctx = {}, activeFilters = {}) => {
  const useEn = locale === 'en' && loc.description_en && loc.description_en.trim() !== '';
  const description = useEn ? loc.description_en : loc.description_nl;

  const resolveLocale = (nlValue, enValue) => {
    const value = locale === 'en'
      ? (enValue || nlValue)
      : (nlValue || enValue);
    return value ?? null;
  };

  const eligibleDeals = (loc.deals || []).filter(isDealEligible);
  const ranked = rankLocationDeals(loc, eligibleDeals, ctx);
  const relevance = ranked.reduce((sum, { match }) => sum + (match.score ?? 0), 0);

  const deals = ranked.map(({ deal: d }) => {
    const titleLocale = locale === 'en'
      ? (d.title_en || d.title_nl || d.title)
      : (d.title_nl || d.title_en || d.title);
    const descLocale = locale === 'en'
      ? (d.description_en || d.description_nl || d.description)
      : (d.description_nl || d.description_en || d.description);

    return {
      id: d.id,
      position: d.position,
      deal_type: d.deal_type,
      title: titleLocale,
      description: descLocale,
      title_nl: d.title_nl ?? d.title ?? null,
      title_en: d.title_en ?? null,
      description_nl: d.description_nl ?? d.description ?? null,
      description_en: d.description_en ?? null,
      spend_threshold: d.spend_threshold,
      trigger_moment: d.trigger_moment,
      valid_when: d.valid_when,
      valid_days: d.valid_days ?? null,
      valid_time_start: d.valid_time_start ?? null,
      valid_time_end: d.valid_time_end ?? null,
      usage_limit_type: d.usage_limit_type ?? 'once',
      terms: d.terms ?? null,
      benefit: d.benefit,
      benefit_type: d.benefit_type ?? 'fixed',
      benefit_value: d.benefit_value ?? null,
      checkpoints: d.checkpoints ?? null,
      image_url: d.image_url ?? null,
      start_date: d.start_date ?? null,
      end_date: d.end_date ?? null,
      visibility: d.visibility ?? 'public',
      action_type: d.action_type ?? 'scan',
      dine_in_available: d.dine_in_available ?? false,
      pickup_available: d.pickup_available ?? false,
      delivery_available: d.delivery_available ?? false,
      funding_source: d.funding_source ?? 'location_funded',
      management_status: d.management_status ?? 'active',
      order_application_status: d.order_application_status ?? 'available',
      usage_limit_count: d.usage_limit_count ?? null,
    };
  });

  return {
    id: loc.id,
    slug: loc.slug,
    name: loc.name,
    category: loc.primary_label?.name ?? loc.category ?? null,
    category_group: loc.main_category?.slug ?? null,
    main_category: loc.main_category ?? null,
    primary_label: loc.primary_label ?? null,
    secondary_labels: loc.secondary_labels ?? [],
    city: loc.city?.name ?? null,
    city_detail: loc.city ?? null,
    description,
    description_nl: loc.description_nl ?? null,
    description_en: loc.description_en ?? null,
    images: loc.images,
    address: loc.address,
    opening_hours: loc.opening_hours,
    special_dates: loc.special_dates ?? [],
    contact: loc.contact,
    website: loc.website,
    social_links: loc.social_links ?? {},
    coordinates: loc.coordinates,
    menu: loc.menu ?? { images: [], pdf_url: null, external_link: null },
    rating: loc.rating ?? 0,
    rating_count: loc.rating_count ?? 0,
    why_selected_intro: resolveLocale(loc.why_selected_intro_nl, loc.why_selected_intro_en) ?? loc.why_selected_intro ?? null,
    why_selected_reason_1: resolveLocale(loc.why_selected_reason_1_nl, loc.why_selected_reason_1_en) ?? loc.why_selected_reason_1 ?? null,
    why_selected_reason_2: resolveLocale(loc.why_selected_reason_2_nl, loc.why_selected_reason_2_en) ?? loc.why_selected_reason_2 ?? null,
    why_selected_reason_3: resolveLocale(loc.why_selected_reason_3_nl, loc.why_selected_reason_3_en) ?? loc.why_selected_reason_3 ?? null,
    why_selected_intro_nl: loc.why_selected_intro_nl ?? loc.why_selected_intro ?? null,
    why_selected_intro_en: loc.why_selected_intro_en ?? null,
    why_selected_reason_1_nl: loc.why_selected_reason_1_nl ?? loc.why_selected_reason_1 ?? null,
    why_selected_reason_1_en: loc.why_selected_reason_1_en ?? null,
    why_selected_reason_2_nl: loc.why_selected_reason_2_nl ?? loc.why_selected_reason_2 ?? null,
    why_selected_reason_2_en: loc.why_selected_reason_2_en ?? null,
    why_selected_reason_3_nl: loc.why_selected_reason_3_nl ?? loc.why_selected_reason_3 ?? null,
    why_selected_reason_3_en: loc.why_selected_reason_3_en ?? null,
    order_link: loc.order_link ?? null,
    order_active: loc.order_active ?? true,
    book_link: loc.book_link ?? null,
    book_active: loc.book_active ?? true,
    dine_in_available: loc.dine_in_available ?? false,
    pickup_available: loc.pickup_available ?? false,
    delivery_available: loc.delivery_available ?? false,
    vendor_active: loc.partner?.active ?? true,
    scan_token: loc.scan_token ?? null,
    cuisine_tags: loc.cuisine_tags ?? [],
    place_type: loc.place_type ?? [],
    meal_times: loc.meal_times ?? [],
    dietary_tags: loc.dietary_tags ?? [],
    store_type: loc.store_type ?? [],
    product_tags: loc.product_tags ?? [],
    features: loc.features ?? [],
    experience_type: loc.experience_type ?? [],
    suitable_for: loc.suitable_for ?? [],
    indoor_outdoor: loc.indoor_outdoor ?? [],
    service_location: loc.service_location ?? [],
    distance_km: loc._distanceKm ?? null,
    delivery_eligible: loc._deliveryEligible ?? null,
    why_matched: explainFilterMatches(loc, activeFilters),
    deals,
    _relevance: relevance,
  };
};

export const getLocationBySlug = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const { locale = 'nl' } = req.query;

    const loc = await locationsService.getLocationBySlug(slug);

    if (!loc) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const ctx = await getCustomerMatchContext(req.customer?.customerId);
    const { _relevance, ...formattedLocation } = mapLocation(loc, locale, ctx);

    res.status(200).json(formattedLocation);
  } catch (error) {
    next(error);
  }
};
