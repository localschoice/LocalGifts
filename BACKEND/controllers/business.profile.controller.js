import { normalizeWebsite } from '../lib/websiteUrl.js';
import { sanitizeSocialLinks } from '../lib/storeLinks.js';
import * as preferencesService from '../services/business.preferences.service.js';
import * as usageContactService from '../services/usageContact.service.js';
import * as profileService from '../services/business.profile.service.js';
import * as galleryService from '../services/business.gallery.service.js';
import { getCurrentChangeRequestForBusiness, dismissChangeRequest } from '../services/locationProfileChange.service.js';
import { uploadLocationImage, deleteLocationImage } from '../lib/storage.js';
import {
  PLACE_TYPES, MEAL_TIMES, STORE_TYPES, FEATURES,
  EXPERIENCE_TYPES, SUITABLE_FOR, INDOOR_OUTDOOR, SERVICE_LOCATION,
} from '../constants/discoverFilters.js';
import { KVK_NUMBER_PATTERN } from '../constants/localgifts.js';
import {
  getWeeklyPeriods, normalizeWeeklyHours, deriveLegacyOpeningHours, normalizeException, findExceptionConflict, isValidTimeZone, DEFAULT_TIMEZONE,
} from '../lib/openingHours.js';
import { validateImageFile } from '../lib/imageValidation.js';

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

async function requireOwnedLocation(req, res) {
  const { locationId } = req.params;
  const location = await profileService.assertOwnedLocation(locationId, req.partner.partnerId);
  if (!location) {
    res.status(404).json({ error: 'Location not found' });
    return null;
  }
  return location;
}

function normalizeCoordinates(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const lat = Number(value.lat);
  const lng = Number(value.lng);
  if (isNaN(lat) || isNaN(lng)) return undefined; // invalid — dropped by caller's validation
  return { lat, lng };
}

function validateProfileFields(body) {
  const errors = {};

  if (body.name !== undefined && !String(body.name).trim()) {
    errors.name = 'Name cannot be empty';
  }

  // #42: "restaurant.nl" is accepted (and stored as https://restaurant.nl); a non-address is refused
  if (body.website !== undefined && body.website !== null && body.website !== '' && normalizeWebsite(body.website).error) {
    errors.website = 'Enter a valid website, for example restaurant.nl';
  }

  if (body.coordinates !== undefined && body.coordinates !== null) {
    const lat = Number(body.coordinates.lat);
    const lng = Number(body.coordinates.lng);
    if (isNaN(lat) || isNaN(lng)) errors.coordinates = 'Coordinates must include numeric lat/lng';
  }

  if (body.kvk_number !== undefined && body.kvk_number !== null && body.kvk_number !== '' && !KVK_NUMBER_PATTERN.test(String(body.kvk_number))) {
    errors.kvk_number = 'The KVK number must be exactly 8 digits.';
  }

  // Store Page Social & Website Links V1.1: https only, Instagram / Facebook on their own domain, anything else refused
  if (body.social_links !== undefined) {
    const social = sanitizeSocialLinks(body.social_links);
    if (social.errors?.social_links) errors.social_links = 'social_links must be an object';
    if (social.errors?.instagram) errors.instagram = 'Enter a valid Instagram link, for example instagram.com/yourbusiness';
    if (social.errors?.facebook) errors.facebook = 'Enter a valid Facebook link, for example facebook.com/yourbusiness';
  }

  if (body.cuisine_tags !== undefined && !Array.isArray(body.cuisine_tags)) {
    errors.cuisine_tags = 'cuisine_tags must be an array';
  }

  if (body.product_tags !== undefined && !Array.isArray(body.product_tags)) {
    errors.product_tags = 'product_tags must be an array';
  }

  for (const [field, allowed] of BOUNDED_DISCOVER_TAG_FIELDS) {
    if (body[field] === undefined) continue;
    if (!Array.isArray(body[field])) {
      errors[field] = `${field} must be an array`;
    } else if (body[field].some((v) => !allowed.includes(v))) {
      errors[field] = `${field} values must be one of ${allowed.join(', ')}`;
    }
  }

  return errors;
}

/** Which of the Admin-owned category fields does this body try to change on this location? */
async function categoryChangeAttempted(locationId, body) {
  const sent = ['category', 'main_category_id'].filter((f) => body[f] !== undefined);
  if (sent.length === 0) return [];
  const current = await profileService.getProfile(locationId);
  return sent.filter((f) => (body[f] || null) !== (current?.[f] ?? null));
}

export const getProfile = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const profile = await profileService.getProfileForBusiness(req.params.locationId);
    if (!profile) return res.status(404).json({ error: 'Location not found' });
    res.status(200).json(profile);
  } catch (error) {
    next(error);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId } = req.params;

    // Client message (LG_20 section 2): the business must not select its own category. Rejected, not silently dropped. Re-sending the
    // value already stored is not a selection (the LC location editor posts its whole form), so only a real change is refused.
    const attemptedCategory = await categoryChangeAttempted(locationId, req.body);
    if (attemptedCategory.length > 0) {
      return res.status(400).json({ status: 'error', error: 'category_admin_only', message: 'The category is chosen by LocalGifts during review.', fields: attemptedCategory });
    }

    const errors = validateProfileFields(req.body);
    if (Object.keys(errors).length > 0) {
      // Client doc "LG - Review" point 8 — real bug found while
      // investigating a reported "Could not save. Please try again." error
      // (the client's own report suspected it was phone-related; it was
      // NOT — no phone validation exists anywhere in this stack). The real
      // cause: this response never carried a top-level `message`, only a
      // per-field `errors` map — the frontend's save handler falls back to
      // a generic message whenever `message` is missing, so EVERY
      // validation failure here (an invalid website URL, bad coordinates,
      // an invalid discover-tag value) surfaced as the same unhelpful
      // generic text, with no way to tell which field was actually wrong.
      // Fixed by always including a real, specific `message` alongside the
      // structured `errors` map — the frontend now shows this directly
      // instead of its own generic fallback.
      return res.status(400).json({ status: 'error', message: Object.values(errors).join(' '), errors });
    }

    const fields = { ...req.body };
    delete fields.category;
    delete fields.main_category_id;
    if (fields.kvk_number === '') fields.kvk_number = null;
    if (fields.coordinates !== undefined) fields.coordinates = normalizeCoordinates(fields.coordinates);
    if (fields.website !== undefined) fields.website = fields.website === null ? null : normalizeWebsite(fields.website).value;
    if (fields.social_links !== undefined) fields.social_links = sanitizeSocialLinks(fields.social_links).value;

    const updated = await profileService.updateProfile(locationId, fields);
    res.status(200).json(updated);
  } catch (error) {
    // Onboarding State Machine Rework (Tracks 03+04, TASK 1) — material-
    // field lock, same structured shape business.lg.controller.js:updateGift
    // returns for its own equivalent guard.
    if (error.code === 'field_locked') {
      return res.status(409).json({ status: 'error', error: 'field_locked', message: error.message, fields: error.fields });
    }
    next(error);
  }
};

// Direct client request (2026-09-16) — the banner/profile page's own data
// source for "your changes are pending review" / "changes requested" /
// "rejected". Never errors on "nothing pending" — returns `null`, same
// no-active-request-is-a-normal-state posture as
// account-deletion/location-deletion's own list endpoints.
export const getChangeRequest = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const request = await getCurrentChangeRequestForBusiness(req.params.locationId);
    res.status(200).json(request);
  } catch (error) {
    next(error);
  }
};

export const dismissChangeRequestForBusiness = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, requestId } = req.params;
    const dismissed = await dismissChangeRequest(requestId, locationId);
    if (!dismissed) return res.status(404).json({ error: 'No dismissible change request found with that id' });
    res.status(200).json({ ok: true });
  } catch (error) {
    next(error);
  }
};

export const uploadProfileImage = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId } = req.params;

    const check = validateImageFile(req.file);
    if (!check.ok) return res.status(400).json({ error: check.message, code: check.code });

    const url = await uploadLocationImage(locationId, req.file.buffer, check.mimeType);
    const result = await profileService.addImage(locationId, url);

    res.status(200).json({ url, images: result?.images ?? [] });
  } catch (error) {
    next(error);
  }
};

export const setCoverImage = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId } = req.params;
    const { url } = req.body;

    if (!url) return res.status(400).json({ error: 'Missing url in request body' });

    const result = await profileService.setCoverImage(locationId, url);
    if (!result) return res.status(404).json({ error: 'Image not found on this location' });

    res.status(200).json({ images: result.images });
  } catch (error) {
    next(error);
  }
};

export const deleteProfileImage = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId } = req.params;
    const { url } = req.body;

    if (!url) return res.status(400).json({ error: 'Missing url in request body' });

    // A4: this used to delete whatever URL it was given from storage, so one business could remove another's file. Only a photo of this
    // location, stored under this location's own folder, is ever touched.
    const photos = await galleryService.getGallery(locationId);
    if (!photos.some((photo) => photo.url === url)) return res.status(404).json({ error: 'Image not found on this location' });

    const result = await profileService.removeImage(locationId, url);

    // After the removal, and only once the file is off the live page: a live business's photo stays there until Admin accepts.
    try {
      if (url.includes(`/location-images/${locationId}/`) && !(await galleryService.isOnLivePage(locationId, url))) await deleteLocationImage(url);
    } catch (storageError) {
      console.error('Failed to delete profile image from storage:', storageError);
    }

    res.status(200).json({ images: result?.images ?? [] });
  } catch (error) {
    next(error);
  }
};

// ---------- weekly hours ----------

export const getHours = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const location = await profileService.getHoursForBusiness(req.params.locationId);
    if (!location) return res.status(404).json({ error: 'Location not found' });
    res.status(200).json({ weekly_hours: getWeeklyPeriods(location), timezone: location.timezone || DEFAULT_TIMEZONE, pending_review: location.pending_review });
  } catch (error) {
    next(error);
  }
};

export const updateHours = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { weekly, errors } = normalizeWeeklyHours(req.body?.weekly_hours);
    if (errors) return res.status(400).json({ status: 'error', message: 'Invalid opening hours', errors });

    const { timezone } = req.body;
    if (timezone !== undefined && !isValidTimeZone(timezone)) {
      return res.status(400).json({ status: 'error', message: 'Invalid timezone', errors: { timezone: 'invalid_timezone' } });
    }

    const saved = await profileService.saveHours(req.params.locationId, { weekly, legacy: deriveLegacyOpeningHours(weekly), timezone });
    res.status(200).json({ weekly_hours: saved.weekly_hours, timezone: saved.timezone, pending_review: saved.pending_review });
  } catch (error) {
    next(error);
  }
};

// ---------- special dates ----------

export const listSpecialDates = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const dates = await profileService.listSpecialDates(req.params.locationId);
    res.status(200).json(dates);
  } catch (error) {
    next(error);
  }
};

const EXCEPTION_CONFLICT_MESSAGE = 'This exception overlaps an existing exception. Change the dates.';

function exceptionConflictResponse(res, conflict) {
  return res.status(409).json({
    status: 'error',
    error: 'exception_overlap',
    message: EXCEPTION_CONFLICT_MESSAGE,
    conflict: conflict ? { id: conflict.id, date: conflict.date, end_date: conflict.end_date ?? null, note: conflict.note ?? null } : null,
  });
}

// The database constraints from migration 202 catch what the check above them can miss: two saves arriving at the same moment.
const isExceptionConstraintError = (e) => e?.code === '23505' || e?.code === '23P01';

export const createSpecialDate = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId } = req.params;

    const { row, errors } = normalizeException(req.body);
    if (errors) return res.status(400).json({ status: 'error', message: 'Invalid exception', errors });

    const existing = await profileService.listSpecialDates(locationId);
    const conflict = findExceptionConflict(existing, row);
    if (conflict) return exceptionConflictResponse(res, conflict);

    try {
      const created = await profileService.createSpecialDate(locationId, row);
      res.status(201).json(created);
    } catch (dbError) {
      if (isExceptionConstraintError(dbError)) return exceptionConflictResponse(res, null);
      throw dbError;
    }
  } catch (error) {
    next(error);
  }
};

export const updateSpecialDate = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, dateId } = req.params;

    const existing = await profileService.getSpecialDateById(dateId, locationId);
    if (!existing) return res.status(404).json({ error: 'Special date not found' });

    const { row, errors } = normalizeException({ ...existing, ...req.body });
    if (errors) return res.status(400).json({ status: 'error', message: 'Invalid exception', errors });

    const conflict = findExceptionConflict(await profileService.listSpecialDates(locationId), row, { ignoreId: dateId });
    if (conflict) return exceptionConflictResponse(res, conflict);

    let updated;
    try {
      updated = await profileService.updateSpecialDate(dateId, locationId, row);
    } catch (dbError) {
      if (isExceptionConstraintError(dbError)) return exceptionConflictResponse(res, null);
      throw dbError;
    }
    res.status(200).json(updated);
  } catch (error) {
    next(error);
  }
};

export const deleteSpecialDate = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, dateId } = req.params;

    const existing = await profileService.getSpecialDateById(dateId, locationId);
    if (!existing) return res.status(404).json({ error: 'Special date not found' });

    await profileService.deleteSpecialDate(dateId, locationId);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};

// ─── Zaakvoorkeuren (client answer 10, migration 235) ────────────────────────
export const getBusinessPreferences = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    res.status(200).json(await preferencesService.getBusinessPreferences(req.params.locationId));
  } catch (error) {
    next(error);
  }
};

export const saveBusinessPreferences = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    res.status(200).json(await preferencesService.saveBusinessPreferences(req.params.locationId, req.body?.preferences, req.partner?.profileId ?? null));
  } catch (error) {
    if (error?.status && error.status < 600) return res.status(error.status).json({ error: error.code, message: error.message });
    next(error);
  }
};

// Gebruik & Contact V2.6 (migration 271): business usage defaults, Home card, new-Gift prefill. Owners and managers edit; staff read.
const canEditUsage = (req) => ['owner', 'manager'].includes(req.partner?.role);
const usageError = (res, next, error) => {
  if (error?.status && error.status < 600) return res.status(error.status).json({ error: error.code, message: error.message, ...(error.details ?? {}) });
  return next(error);
};

export const getUsageDefaults = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    res.status(200).json(await usageContactService.getUsageDefaults(req.params.locationId, { canEdit: canEditUsage(req) }));
  } catch (error) { usageError(res, next, error); }
};

export const saveUsageDefaults = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    res.status(200).json(await usageContactService.saveUsageDefaults(req.params.locationId, req.body ?? {}, { actorId: req.partner?.profileId ?? null, canEdit: canEditUsage(req) }));
  } catch (error) { usageError(res, next, error); }
};

export const deferUsageDefaults = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    res.status(200).json(await usageContactService.deferUsageDefaults(req.params.locationId, { canEdit: canEditUsage(req) }));
  } catch (error) { usageError(res, next, error); }
};

export const dismissUsageShortcut = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    res.status(200).json(await usageContactService.dismissUsageShortcut(req.params.locationId, { canEdit: canEditUsage(req) }));
  } catch (error) { usageError(res, next, error); }
};

export const getGiftUsagePrefill = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    res.status(200).json(await usageContactService.prefillForNewGift(req.params.locationId));
  } catch (error) { usageError(res, next, error); }
};
