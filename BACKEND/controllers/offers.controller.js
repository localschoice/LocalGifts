import * as offersService from '../services/offers.service.js';
import * as locationsService from '../services/locations.service.js';

function resolveLocale(locale, nl, en) {
  const value = locale === 'en' ? (en || nl) : (nl || en);
  return value ?? null;
}

function mapOption(o, locale) {
  return {
    id: o.id,
    name: resolveLocale(locale, o.name_nl, o.name_en),
    name_nl: o.name_nl ?? null,
    name_en: o.name_en ?? null,
    description: resolveLocale(locale, o.description_nl, o.description_en),
    description_nl: o.description_nl ?? null,
    description_en: o.description_en ?? null,
    price_delta: o.price_delta,
    is_default: o.is_default,
  };
}

function mapOptionGroup(g, locale) {
  return {
    id: g.id,
    name: resolveLocale(locale, g.name_nl, g.name_en),
    name_nl: g.name_nl ?? null,
    name_en: g.name_en ?? null,
    selection_type: g.selection_type,
    is_required: g.is_required,
    min_select: g.min_select,
    max_select: g.max_select,
    options: (g.options ?? []).map((o) => mapOption(o, locale)),
  };
}

function mapOffer(o, locale) {
  return {
    id: o.id,
    location_id: o.location_id,
    main_category: o.main_category ?? null,
    category: o.category ? { id: o.category.id, name: resolveLocale(locale, o.category.name_nl, o.category.name_en) } : null,
    name: resolveLocale(locale, o.name_nl, o.name_en),
    name_nl: o.name_nl ?? null,
    name_en: o.name_en ?? null,
    description: resolveLocale(locale, o.description_nl, o.description_en),
    description_nl: o.description_nl ?? null,
    description_en: o.description_en ?? null,
    price: o.price,
    duration_minutes: o.duration_minutes ?? null,
    allergen_tags: o.allergen_tags ?? [],
    images: o.images ?? [],
    orderable: o.orderable,
    pickup_available: o.pickup_available,
    delivery_available: o.delivery_available,
    dine_in_available: o.dine_in_available,
    live_availability_enabled: o.live_availability_enabled,
    is_available: o.is_available,
    featured: o.featured,
    option_groups: (o.option_groups ?? []).map((g) => mapOptionGroup(g, locale)),
  };
}

export const getLocationOffers = async (req, res, next) => {
  try {
    const { slug } = req.params;
    const { status = 'all', category_id, main_category_id, locale = 'nl' } = req.query;

    if (!offersService.OFFER_STATUS_VALUES.includes(status)) {
      return res.status(400).json({
        error: `status must be one of: ${offersService.OFFER_STATUS_VALUES.join(', ')}`,
      });
    }

    const location = await locationsService.getLocationBySlug(slug);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const offers = await offersService.getOffersForLocation(location.id, {
      status,
      categoryId: category_id,
      mainCategoryId: main_category_id,
    });

    res.status(200).json(offers.map((o) => mapOffer(o, locale)));
  } catch (error) {
    next(error);
  }
};
