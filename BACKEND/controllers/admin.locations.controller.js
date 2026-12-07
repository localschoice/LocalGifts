import { registerLegacyPhoto, unregisterLegacyPhoto } from '../services/lg.menuPhotos.service.js';
import * as adminLocationsService from '../services/admin.locations.service.js';
import { uploadLocationImage, deleteLocationImage, uploadLocationMenuFile, deleteLocationMenuFile } from '../lib/storage.js';
import {
  PLACE_TYPES, MEAL_TIMES, STORE_TYPES, FEATURES,
  EXPERIENCE_TYPES, SUITABLE_FOR, INDOOR_OUTDOOR, SERVICE_LOCATION,
} from '../constants/discoverFilters.js';
import { KVK_NUMBER_PATTERN } from '../constants/localgifts.js';
import { normalizeWebsite } from '../lib/websiteUrl.js';
import { sanitizeSocialLinks } from '../lib/storeLinks.js';

const BOUNDED_DISCOVER_TAG_FIELDS = [
  ['place_type', PLACE_TYPES],
  ['meal_times', MEAL_TIMES],
  ['store_type', STORE_TYPES],
  ['features', FEATURES],
  ['experience_type', EXPERIENCE_TYPES],
  ['suitable_for', SUITABLE_FOR],
  ['indoor_outdoor', INDOOR_OUTDOOR],
  ['service_location', SERVICE_LOCATION],
];

function validateDiscoverTagFields(body, errors) {
  for (const [field, allowed] of BOUNDED_DISCOVER_TAG_FIELDS) {
    if (body[field] !== undefined && Array.isArray(body[field]) &&
        body[field].some((v) => !allowed.includes(v))) {
      errors[field] = `${field} values must be one of ${allowed.join(', ')}`;
    }
  }
}

/**
 * Normalises `website` / `social_links` in place when the body sends them. Returns the field errors, or null when both are fine.
 * Empty values are allowed (a link is optional); an invalid one is refused, never stored.
 */
function normalizeLinkFields(body) {
  const errors = {};
  if ('website' in body) {
    const site = normalizeWebsite(body.website);
    if (site.error) errors.website = 'Enter a valid website, for example restaurant.nl';
    else body.website = site.value;
  }
  if ('social_links' in body) {
    const social = sanitizeSocialLinks(body.social_links);
    if (social.errors) {
      if (social.errors.social_links) errors.social_links = 'social_links must be an object';
      if (social.errors.instagram) errors.instagram = 'Enter a valid Instagram link, for example instagram.com/yourbusiness';
      if (social.errors.facebook) errors.facebook = 'Enter a valid Facebook link, for example facebook.com/yourbusiness';
    } else body.social_links = social.value;
  }
  return Object.keys(errors).length ? errors : null;
}

export const getLocations = async (req, res, next) => {
  try {
    const { status } = req.query;
    const locations = await adminLocationsService.getAllLocations({ status });
    res.status(200).json(locations);
  } catch (error) {
    next(error);
  }
};

export const createLocation = async (req, res, next) => {
  try {
    const {
      name,
      category,
      main_category_id,
      primary_label_id,
      secondary_label_ids = [],
      description_nl,
      description_en,
      address,
      postcode,
      city_id,
      website,
      coordinates,
      opening_hours,
      contact,
      images = [],
      active = true,
      partner_id,
      rating = 0,
      rating_count = 0,
      slug: providedSlug,
      why_selected_intro_nl,
      why_selected_intro_en,
      why_selected_reason_1_nl,
      why_selected_reason_1_en,
      why_selected_reason_2_nl,
      why_selected_reason_2_en,
      why_selected_reason_3_nl,
      why_selected_reason_3_en,
      order_link,
      order_active = true,
      book_link,
      book_active = true,
      pickup_available = false,
      delivery_available = false,
      dine_in_available = false,
      cuisine_tags = [],
      place_type = [],
      meal_times = [],
      store_type = [],
      product_tags = [],
      features = [],
      experience_type = [],
      suitable_for = [],
      indoor_outdoor = [],
      service_location = [],
    } = req.body;

    const errors = {};
    if (!name) errors.name = 'Name is required';
    if (!main_category_id) errors.main_category_id = 'Main category is required';
    if (!primary_label_id) errors.primary_label_id = 'Primary category label is required';
    if (!description_nl) errors.description_nl = 'Dutch description is required';
    if (!description_en) errors.description_en = 'English description is required';
    if (!city_id) errors.city_id = 'City is required';
    if (order_active && !order_link) errors.order_link = 'Order link is required while Order active is on';
    if (book_active && !book_link) errors.book_link = 'Book link is required while Book active is on';
    validateDiscoverTagFields({ place_type, meal_times, store_type, features, experience_type, suitable_for, indoor_outdoor, service_location }, errors);
    const linkFields = { website, ...(req.body.social_links !== undefined ? { social_links: req.body.social_links } : {}) };
    Object.assign(errors, normalizeLinkFields(linkFields) ?? {});

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    let slug = providedSlug;
    if (!slug) {
      slug = await adminLocationsService.generateUniqueSlug(name);
    } else {
      const exists = await adminLocationsService.checkSlugExists(slug);
      if (exists) {
        return res.status(400).json({ status: 'error', errors: { slug: 'Provided slug already exists' } });
      }
    }

    const locationData = {
      slug,
      name,
      category: category || null,
      main_category_id,
      primary_label_id: primary_label_id || null,
      description_nl,
      description_en,
      address: address || null,
      postcode: postcode ? postcode.trim() : null,
      city_id,
      website: linkFields.website,
      ...(linkFields.social_links !== undefined ? { social_links: linkFields.social_links } : {}),
      coordinates,
      opening_hours,
      contact,
      images,
      active,
      partner_id: partner_id || null,
      rating: Number(rating) || 0,
      rating_count: Number(rating_count) || 0,
      why_selected_intro_nl: why_selected_intro_nl || null,
      why_selected_intro_en: why_selected_intro_en || null,
      why_selected_reason_1_nl: why_selected_reason_1_nl || null,
      why_selected_reason_1_en: why_selected_reason_1_en || null,
      why_selected_reason_2_nl: why_selected_reason_2_nl || null,
      why_selected_reason_2_en: why_selected_reason_2_en || null,
      why_selected_reason_3_nl: why_selected_reason_3_nl || null,
      why_selected_reason_3_en: why_selected_reason_3_en || null,
      order_link: order_link || null,
      order_active,
      book_link: book_link || null,
      book_active,
      pickup_available,
      delivery_available,
      dine_in_available,
      cuisine_tags,
      place_type,
      meal_times,
      store_type,
      product_tags,
      features,
      experience_type,
      suitable_for,
      indoor_outdoor,
      service_location,
    };

    const newLocation = await adminLocationsService.createLocation(locationData);

    if (Array.isArray(secondary_label_ids) && secondary_label_ids.length > 0) {
      await adminLocationsService.setLocationSecondaryLabels(newLocation.id, secondary_label_ids);
    }

    res.status(201).json(newLocation);
  } catch (error) {
    next(error);
  }
};

export const updateLocation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updateData = { ...req.body };

    // Extract label fields — handled separately, not written to the locations row directly
    const secondary_label_ids = updateData.secondary_label_ids;
    delete updateData.secondary_label_ids;

    // Never let read-only joined fields leak into the update payload.
    delete updateData.partner;
    delete updateData.deal_count;
    delete updateData.primary_label;
    delete updateData.main_category;
    delete updateData.city;
    delete updateData.city_detail;
    // dietary_tags is system-derived only (recomputed from this location's
    // offers by services/locations.tags.service.js) — never accept it here.
    delete updateData.dietary_tags;
    // Normalise empty partner selection to null (FK accepts null, not "").
    if ('partner_id' in updateData) updateData.partner_id = updateData.partner_id || null;
    if ('primary_label_id' in updateData) updateData.primary_label_id = updateData.primary_label_id || null;
    // Admin may correct the KVK number during review; same 8-digit rule as the business form and the database CHECK (migration 201).
    if ('kvk_number' in updateData) {
      updateData.kvk_number = updateData.kvk_number ? String(updateData.kvk_number).replace(/\s/g, '') : null;
      if (updateData.kvk_number && !KVK_NUMBER_PATTERN.test(updateData.kvk_number)) {
        return res.status(400).json({ errors: { kvk_number: 'The KVK number must be exactly 8 digits.' } });
      }
    }

    // Voucher 1.0: the optional card slogan is set here and nowhere else, a business cannot edit it.
    for (const field of ['card_slogan_nl', 'card_slogan_en']) {
      if (field in updateData) {
        updateData[field] = String(updateData[field] ?? '').trim() || null;
        if (updateData[field] && updateData[field].length > 80) {
          return res.status(400).json({ errors: { [field]: 'A card slogan can be at most 80 characters.' } });
        }
      }
    }

    // Store Page Social & Website Links V1.1: the same server-side checks as the business form (https only, Instagram / Facebook domains)
    const linkErrors = normalizeLinkFields(updateData);
    if (linkErrors) return res.status(400).json({ status: 'error', message: Object.values(linkErrors).join(' '), errors: linkErrors });

    const existingLocation = await adminLocationsService.getLocationById(id);
    if (!existingLocation) {
      return res.status(404).json({ error: 'Location not found' });
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(200).json(existingLocation);
    }

    // Real, direct user-found bug ("can i go live without approving payout
    // details?") — a self-registering business only ever becomes publicly
    // visible through `locations.active = true`, which is SUPPOSED to be
    // set exclusively by the guarded `confirm_partner_go_live` RPC (all 9
    // Confirm Go Live guards, including payout verification — migration
    // 142). This generic edit endpoint had no idea any of that existed: it
    // would happily flip `active` to true on a location whose partner is
    // still `draft`/`in_review`/`approved_awaiting_payment`/
    // `paid_awaiting_activation`/`rejected`/`changes_required`, making the
    // business publicly visible/orderable with zero payout verification,
    // zero subscription payment, zero final business/Gift approval check —
    // a complete bypass of the entire onboarding gate. Deactivating
    // (`active: false`) is always still allowed (e.g. suspending a live
    // business) — only a false→true transition is blocked here, and only
    // for a location whose partner hasn't actually completed onboarding.
    // A location with no partner (or a partner already 'live', migration
    // 136's own default for non-self-registered businesses) is unaffected.
    if (updateData.active === true && existingLocation.active !== true) {
      const ownerStatus = existingLocation.partner?.onboarding_status;
      if (ownerStatus && ownerStatus !== 'live') {
        return res.status(409).json({
          error: 'onboarding_not_complete',
          message: `This business has not completed onboarding yet (status: ${ownerStatus}) — use Confirm Go Live on the Onboarding review page instead of activating the location directly.`,
        });
      }
    }

    // Direct user-found bug ("order_link is required" / "book_link is
    // required" 400 on a totally unrelated edit) — this used to re-validate
    // order/book consistency on EVERY save by falling back to the location's
    // EXISTING (pre-edit) order_active/order_link/book_active/book_link
    // whenever the request didn't touch them. That's correct in spirit
    // (don't let an edit silently leave the location in a broken state) but
    // wrong in practice for a location that was ALREADY in that broken
    // state before this edit (confirmed live: a real `TEST-02` location has
    // `order_active: true` with `order_link: null` — pre-existing bad data,
    // same root cause already fixed for self-registered businesses via
    // `business.auth.service.js`'s own `order_active: false` default,
    // migration 048/project history) — every future edit to that location,
    // however unrelated, was permanently blocked by a 400 it had no way to
    // self-resolve without separately clearing stale toggles first. Scoped
    // now to only validate when the request actually TOUCHES one of these
    // four fields — an edit that doesn't set/change order/book data can't
    // make an already-broken combination any worse, so there's nothing to
    // block. Same reasoning this project's own admin-review material-field-
    // lock fix already established: a lock meant to stop one actor (the
    // business) from silently breaking live data shouldn't also block an
    // unrelated admin correction that never touches the locked fields.
    const touchesOrderBookFields = ['order_active', 'order_link', 'book_active', 'book_link'].some((key) => key in updateData);

    const errors = {};
    if (touchesOrderBookFields) {
      const effectiveOrderActive = updateData.order_active !== undefined ? updateData.order_active : existingLocation.order_active;
      const effectiveOrderLink = updateData.order_link !== undefined ? updateData.order_link : existingLocation.order_link;
      const effectiveBookActive = updateData.book_active !== undefined ? updateData.book_active : existingLocation.book_active;
      const effectiveBookLink = updateData.book_link !== undefined ? updateData.book_link : existingLocation.book_link;

      if (effectiveOrderActive && !effectiveOrderLink) errors.order_link = 'Order link is required while Order active is on';
      if (effectiveBookActive && !effectiveBookLink) errors.book_link = 'Book link is required while Book active is on';
    }
    validateDiscoverTagFields(updateData, errors);
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ status: 'error', errors });
    }

    // Handle slug regeneration if name changes and slug is not explicitly provided
    if (updateData.name && updateData.name !== existingLocation.name && !updateData.slug) {
      updateData.slug = await adminLocationsService.generateUniqueSlug(updateData.name);
    } else if (updateData.slug && updateData.slug !== existingLocation.slug) {
       const exists = await adminLocationsService.checkSlugExists(updateData.slug);
       if (exists) {
         return res.status(400).json({ status: 'error', errors: { slug: 'Provided slug already exists' } });
       }
    }

    const updatedLocation = await adminLocationsService.updateLocation(id, updateData, { adminId: req.admin?.sub });

    if (Array.isArray(secondary_label_ids)) {
      await adminLocationsService.setLocationSecondaryLabels(id, secondary_label_ids);
    }

    res.status(200).json(updatedLocation);
  } catch (error) {
    next(error);
  }
};

export const toggleLocation = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await adminLocationsService.toggleLocationActive(id);

    if (!result) {
      return res.status(404).json({ error: 'Location not found' });
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const uploadImage = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const location = await adminLocationsService.getLocationById(id);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const url = await uploadLocationImage(id, req.file.buffer, req.file.mimetype);
    
    const result = await adminLocationsService.addLocationImage(id, url);

    res.status(200).json({ url, images: result.images });
  } catch (error) {
    next(error);
  }
};

export const deleteImage = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({ error: 'Missing url in request body' });
    }

    const location = await adminLocationsService.getLocationById(id);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    if (location.images && location.images.includes(url)) {
      try {
        await deleteLocationImage(url);
      } catch (storageError) {
        console.error('Failed to delete image from storage:', storageError);
      }
    }

    const result = await adminLocationsService.removeLocationImage(id, url);

    res.status(200).json({ images: result ? result.images : location.images });
  } catch (error) {
    next(error);
  }
};

export const uploadMenuImage = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const location = await adminLocationsService.getLocationById(id);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const url = await uploadLocationMenuFile(id, req.file.buffer, req.file.mimetype);
    const result = await adminLocationsService.addMenuImage(id, url);
    await registerLegacyPhoto(id, url); // A4: the Store Page reads location_menu_photos

    res.status(200).json({ url, menu: result.menu });
  } catch (error) {
    next(error);
  }
};

export const deleteMenuImage = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({ error: 'Missing url in request body' });
    }

    const location = await adminLocationsService.getLocationById(id);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const currentImages = location.menu?.images || [];
    if (currentImages.includes(url)) {
      try {
        await deleteLocationMenuFile(url);
      } catch (storageError) {
        console.error('Failed to delete menu image from storage:', storageError);
      }
    }

    const result = await adminLocationsService.removeMenuImage(id, url);
    await unregisterLegacyPhoto(id, url);

    res.status(200).json({ menu: result ? result.menu : location.menu });
  } catch (error) {
    next(error);
  }
};

export const uploadMenuPdf = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file provided' });
    }

    const location = await adminLocationsService.getLocationById(id);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    // Delete existing PDF from storage if one exists
    const existingPdf = location.menu?.pdf_url;
    if (existingPdf) {
      try {
        await deleteLocationMenuFile(existingPdf);
      } catch (storageError) {
        console.error('Failed to delete old menu PDF from storage:', storageError);
      }
    }

    const url = await uploadLocationMenuFile(id, req.file.buffer, req.file.mimetype);
    const result = await adminLocationsService.setMenuPdf(id, url);

    res.status(200).json({ url, menu: result.menu });
  } catch (error) {
    next(error);
  }
};

export const deleteMenuPdf = async (req, res, next) => {
  try {
    const { id } = req.params;

    const location = await adminLocationsService.getLocationById(id);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const result = await adminLocationsService.clearMenuPdf(id);

    if (result.existing_pdf_url) {
      try {
        await deleteLocationMenuFile(result.existing_pdf_url);
      } catch (storageError) {
        console.error('Failed to delete menu PDF from storage:', storageError);
      }
    }

    res.status(200).json({ menu: result.menu });
  } catch (error) {
    next(error);
  }
};

export const setMenuLink = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({ error: 'Missing url in request body' });
    }

    const location = await adminLocationsService.getLocationById(id);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const result = await adminLocationsService.setMenuExternalLink(id, url);

    res.status(200).json({ menu: result.menu });
  } catch (error) {
    next(error);
  }
};

export const deleteMenuLink = async (req, res, next) => {
  try {
    const { id } = req.params;

    const location = await adminLocationsService.getLocationById(id);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const result = await adminLocationsService.clearMenuExternalLink(id);

    res.status(200).json({ menu: result.menu });
  } catch (error) {
    next(error);
  }
};
