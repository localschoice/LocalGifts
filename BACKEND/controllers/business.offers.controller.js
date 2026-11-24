import * as offersService from '../services/business.offers.service.js';
import { uploadLocationImage, deleteLocationImage } from '../lib/storage.js';

const SELECTION_TYPES = ['single', 'multiple'];

const OFFER_EDITABLE_FIELDS = [
  'category_id', 'main_category_id', 'name_nl', 'name_en', 'description_nl', 'description_en',
  'price', 'duration_minutes', 'allergen_tags', 'orderable', 'pickup_available',
  'delivery_available', 'dine_in_available', 'live_availability_enabled', 'featured', 'active',
];

const CATEGORY_EDITABLE_FIELDS = ['name_nl', 'name_en', 'sort_order', 'active'];

function foreignKeyErrorMessage(dbError) {
  const detail = dbError.details || dbError.message || '';
  if (detail.includes('main_category_id')) return 'main_category_id does not exist';
  if (detail.includes('category_id')) return 'category_id does not belong to this location';
  return 'Invalid reference in offer data';
}

async function requireOwnedLocation(req, res) {
  const { locationId } = req.params;
  const location = await offersService.assertOwnedLocation(locationId, req.partner.partnerId);
  if (!location) {
    res.status(404).json({ error: 'Location not found' });
    return null;
  }
  return location;
}

const normalizeOfferField = (key, value) => {
  if (value === undefined) return undefined;
  switch (key) {
    case 'price':
      return value === '' || value === null ? null : Number(value);
    case 'duration_minutes':
      return value === '' || value === null ? null : Number(value);
    case 'allergen_tags':
      return Array.isArray(value) ? value.map((t) => String(t)) : [];
    case 'category_id':
    case 'main_category_id':
      return value === '' ? null : value;
    case 'description_nl':
    case 'description_en':
      return value === '' ? null : value;
    case 'orderable':
    case 'pickup_available':
    case 'delivery_available':
    case 'dine_in_available':
    case 'live_availability_enabled':
    case 'featured':
    case 'active':
      return Boolean(value);
    default:
      return value;
  }
};

const pickOfferEditable = (body) => {
  const out = {};
  for (const key of OFFER_EDITABLE_FIELDS) {
    if (body[key] !== undefined) {
      const v = normalizeOfferField(key, body[key]);
      if (v !== undefined) out[key] = v;
    }
  }
  return out;
};

function validateOfferFields(body, { partial = false } = {}) {
  const errors = {};

  if (!partial) {
    if (!body.main_category_id || !String(body.main_category_id).trim()) {
      errors.main_category_id = 'Category is required';
    }
    if (!body.name_nl || !String(body.name_nl).trim()) errors.name_nl = 'Dutch name is required';
    if (!body.name_en || !String(body.name_en).trim()) errors.name_en = 'English name is required';
    if (body.price === undefined || body.price === null || body.price === '') {
      errors.price = 'Price is required';
    }
  }

  if (body.price !== undefined && body.price !== null && body.price !== '' &&
      (isNaN(Number(body.price)) || Number(body.price) < 0)) {
    errors.price = 'Price must be a non-negative number';
  }

  if (body.duration_minutes !== undefined && body.duration_minutes !== null && body.duration_minutes !== '' &&
      (isNaN(Number(body.duration_minutes)) || Number(body.duration_minutes) < 0)) {
    errors.duration_minutes = 'Duration must be a non-negative number of minutes';
  }

  if (body.allergen_tags !== undefined && body.allergen_tags !== null && !Array.isArray(body.allergen_tags)) {
    errors.allergen_tags = 'allergen_tags must be an array';
  }

  if (body.option_groups !== undefined && body.option_groups !== null) {
    if (!Array.isArray(body.option_groups)) {
      errors.option_groups = 'option_groups must be an array';
    } else {
      const bad = body.option_groups.some((g) =>
        g == null ||
        !g.name_nl || !g.name_en ||
        !SELECTION_TYPES.includes(g.selection_type) ||
        (g.options !== undefined && (!Array.isArray(g.options) ||
          g.options.some((o) => o == null || !o.name_nl || !o.name_en ||
            (o.price_delta !== undefined && o.price_delta !== '' && isNaN(Number(o.price_delta))))))
      );
      if (bad) {
        errors.option_groups = 'each group needs name_nl, name_en, a valid selection_type, and each option needs name_nl/name_en and a numeric price_delta';
      }
    }
  }

  return errors;
}

function normalizeOptionGroups(groups) {
  if (!Array.isArray(groups)) return undefined;
  return groups.map((g, i) => ({
    name_nl: g.name_nl,
    name_en: g.name_en,
    selection_type: g.selection_type,
    is_required: !!g.is_required,
    min_select: g.min_select === '' || g.min_select == null ? 0 : Number(g.min_select),
    max_select: g.max_select === '' || g.max_select == null ? null : Number(g.max_select),
    sort_order: g.sort_order ?? i,
    options: (g.options ?? []).map((o, j) => ({
      name_nl: o.name_nl,
      name_en: o.name_en,
      description_nl: o.description_nl || null,
      description_en: o.description_en || null,
      price_delta: o.price_delta === '' || o.price_delta == null ? 0 : Number(o.price_delta),
      is_default: !!o.is_default,
      sort_order: o.sort_order ?? j,
      active: o.active ?? true,
    })),
  }));
}

// ---------- categories ----------

export const listOfferCategories = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const categories = await offersService.listOfferCategories(req.params.locationId);
    res.status(200).json(categories);
  } catch (error) {
    next(error);
  }
};

export const createOfferCategory = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;

    const { name_nl, name_en, sort_order } = req.body;
    const errors = {};
    if (!name_nl || !String(name_nl).trim()) errors.name_nl = 'Dutch name is required';
    if (!name_en || !String(name_en).trim()) errors.name_en = 'English name is required';
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    const category = await offersService.createOfferCategory(req.params.locationId, {
      name_nl, name_en, sort_order: sort_order ?? 0,
    });
    res.status(201).json(category);
  } catch (error) {
    next(error);
  }
};

export const updateOfferCategory = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, categoryId } = req.params;

    const existing = await offersService.getOfferCategoryById(categoryId, locationId);
    if (!existing) return res.status(404).json({ error: 'Category not found' });

    const fields = {};
    for (const key of CATEGORY_EDITABLE_FIELDS) {
      if (req.body[key] !== undefined) fields[key] = req.body[key];
    }

    if (fields.name_nl !== undefined && !String(fields.name_nl).trim()) {
      return res.status(400).json({ status: 'error', errors: { name_nl: 'Dutch name is required' } });
    }
    if (fields.name_en !== undefined && !String(fields.name_en).trim()) {
      return res.status(400).json({ status: 'error', errors: { name_en: 'English name is required' } });
    }

    const category = await offersService.updateOfferCategory(categoryId, locationId, fields);
    res.status(200).json(category);
  } catch (error) {
    next(error);
  }
};

export const deleteOfferCategory = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, categoryId } = req.params;

    const existing = await offersService.getOfferCategoryById(categoryId, locationId);
    if (!existing) return res.status(404).json({ error: 'Category not found' });

    await offersService.deleteOfferCategory(categoryId, locationId);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};

// ---------- offers ----------

export const listOffers = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const offers = await offersService.listOffers(req.params.locationId);
    res.status(200).json(offers);
  } catch (error) {
    next(error);
  }
};

export const getOffer = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const offer = await offersService.getOfferById(req.params.offerId, req.params.locationId);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });
    res.status(200).json(offer);
  } catch (error) {
    next(error);
  }
};

export const createOffer = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;

    const errors = validateOfferFields(req.body, { partial: false });
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    const offerData = {
      ...pickOfferEditable(req.body),
      active: req.body.active ?? true,
      orderable: Boolean(req.body.orderable),
      pickup_available: Boolean(req.body.pickup_available),
      delivery_available: Boolean(req.body.delivery_available),
      dine_in_available: Boolean(req.body.dine_in_available),
      live_availability_enabled: Boolean(req.body.live_availability_enabled),
      is_available: req.body.is_available ?? true,
    };

    try {
      const offer = await offersService.createOffer(
        req.params.locationId,
        offerData,
        normalizeOptionGroups(req.body.option_groups),
      );
      res.status(201).json(offer);
    } catch (dbError) {
      if (dbError.code === '23503') {
        return res.status(400).json({ error: foreignKeyErrorMessage(dbError) });
      }
      throw dbError;
    }
  } catch (error) {
    next(error);
  }
};

export const updateOffer = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, offerId } = req.params;

    const existing = await offersService.getOfferById(offerId, locationId);
    if (!existing) return res.status(404).json({ error: 'Offer not found' });

    const errors = validateOfferFields(req.body, { partial: true });
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    const fields = pickOfferEditable(req.body);

    try {
      const offer = await offersService.updateOffer(
        offerId,
        locationId,
        fields,
        req.body.option_groups !== undefined ? normalizeOptionGroups(req.body.option_groups) : undefined,
      );
      res.status(200).json(offer);
    } catch (dbError) {
      if (dbError.code === '23503') {
        return res.status(400).json({ error: foreignKeyErrorMessage(dbError) });
      }
      throw dbError;
    }
  } catch (error) {
    next(error);
  }
};

export const toggleOfferActive = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, offerId } = req.params;

    const existing = await offersService.getOfferById(offerId, locationId);
    if (!existing) return res.status(404).json({ error: 'Offer not found' });

    const offer = await offersService.setOfferActive(offerId, locationId, !existing.active);
    res.status(200).json(offer);
  } catch (error) {
    next(error);
  }
};

export const toggleOfferAvailability = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, offerId } = req.params;

    const existing = await offersService.getOfferById(offerId, locationId);
    if (!existing) return res.status(404).json({ error: 'Offer not found' });

    const offer = await offersService.setOfferAvailability(offerId, locationId, !existing.is_available);
    res.status(200).json(offer);
  } catch (error) {
    next(error);
  }
};

export const deleteOffer = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, offerId } = req.params;

    const existing = await offersService.getOfferById(offerId, locationId);
    if (!existing) return res.status(404).json({ error: 'Offer not found' });

    await offersService.deleteOffer(offerId, locationId);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};

export const uploadOfferImage = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, offerId } = req.params;

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const offer = await offersService.getOfferById(offerId, locationId);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });

    const url = await uploadLocationImage(locationId, req.file.buffer, req.file.mimetype);

    const previousUrl = Array.isArray(offer.images) ? offer.images[0] : null;
    if (previousUrl) {
      try {
        await deleteLocationImage(previousUrl);
      } catch (storageError) {
        console.error('Failed to delete previous offer image from storage:', storageError);
      }
    }

    const updated = await offersService.updateOffer(offerId, locationId, { images: [url] });
    res.status(200).json({ url, offer: updated });
  } catch (error) {
    next(error);
  }
};

export const deleteOfferImage = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, offerId } = req.params;

    const offer = await offersService.getOfferById(offerId, locationId);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });

    const url = Array.isArray(offer.images) ? offer.images[0] : null;
    if (url) {
      try {
        await deleteLocationImage(url);
      } catch (storageError) {
        console.error('Failed to delete offer image from storage:', storageError);
      }
    }

    const updated = await offersService.updateOffer(offerId, locationId, { images: [] });
    res.status(200).json({ offer: updated });
  } catch (error) {
    next(error);
  }
};
