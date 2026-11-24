/**
 * controllers/business.storeMenu.controller.js
 *
 * A4 merchant Menu & Prices: Photo Menu management and the Structured Menu draft/submit flow. Every action re-checks that the location
 * belongs to the calling partner and looks rows up by location as well as by id, so another business's photo or revision id gets a 404.
 */
import { assertOwnedLocation } from '../services/business.menu.service.js';
import * as photos from '../services/lg.menuPhotos.service.js';
import * as menu from '../services/lg.menu.service.js';
import { validateImageFile, MAX_IMAGE_BYTES } from '../lib/imageValidation.js';

const MAX_MENU_PHOTO_BYTES = MAX_IMAGE_BYTES * 2;

async function owned(req, res) {
  const location = await assertOwnedLocation(req.params.locationId, req.partner.partnerId);
  if (!location) res.status(404).json({ error: 'Location not found' });
  return location;
}

function handle(error, res, next) {
  if (error.status) return res.status(error.status).json({ error: error.code, message: error.message, ...(error.errors ? { errors: error.errors } : {}) });
  return next(error);
}

const route = (fn) => async (req, res, next) => {
  try {
    if (!(await owned(req, res))) return;
    await fn(req, res);
  } catch (error) {
    handle(error, res, next);
  }
};

// ─── Photo Menu ───────────────────────────────────────────────

export const listMenuPhotos = route(async (req, res) => {
  res.status(200).json({ photos: await photos.listPhotos(req.params.locationId) });
});

export const uploadMenuPhoto = route(async (req, res) => {
  const check = validateImageFile(req.file, { maxBytes: MAX_MENU_PHOTO_BYTES });
  if (!check.ok) return res.status(400).json({ error: check.code, message: check.message });
  const list = await photos.addPhoto(req.params.locationId, req.file, check, {
    category: req.body?.category, alt: req.body?.alt, createdBy: req.partner.profileId,
  });
  res.status(201).json({ photos: list });
});

export const updateMenuPhoto = route(async (req, res) => {
  const { category, alt } = req.body ?? {};
  res.status(200).json({ photos: await photos.updatePhoto(req.params.locationId, req.params.photoId, { category, alt }) });
});

export const reorderMenuPhotos = route(async (req, res) => {
  res.status(200).json({ photos: await photos.reorderPhotos(req.params.locationId, req.body?.ids) });
});

export const replaceMenuPhoto = route(async (req, res) => {
  const check = validateImageFile(req.file, { maxBytes: MAX_MENU_PHOTO_BYTES });
  if (!check.ok) return res.status(400).json({ error: check.code, message: check.message });
  res.status(200).json({ photos: await photos.replacePhoto(req.params.locationId, req.params.photoId, req.file, check) });
});

export const deleteMenuPhoto = route(async (req, res) => {
  res.status(200).json({ photos: await photos.deletePhoto(req.params.locationId, req.params.photoId) });
});

// ─── Structured Menu ──────────────────────────────────────────

export const getStructuredMenu = route(async (req, res) => {
  res.status(200).json(await menu.getMerchantState(req.params.locationId));
});

export const createDraft = route(async (req, res) => {
  res.status(200).json(await menu.ensureDraft(req.params.locationId, req.partner.profileId));
});

export const saveDraft = route(async (req, res) => {
  const { content, expected_updated_at: expected } = req.body ?? {};
  res.status(200).json(await menu.saveDraft(req.params.locationId, req.params.revisionId, content, expected));
});

export const submitDraft = route(async (req, res) => {
  const updated = await menu.submitDraft(req.params.locationId, req.params.revisionId, {
    confirmed: req.body?.confirmed,
    actor: { profileId: req.partner.profileId, partnerId: req.partner.partnerId, role: req.partner.role },
  });
  res.status(200).json(updated);
});

// Developer Addendum 16 Nov 2026 (point 2): which approved formats the public Store Page shows (both / photos / list).
export const setMenuVisibility = route(async (req, res) => {
  res.status(200).json(await menu.setMenuVisibility(req.params.locationId, req.body?.visibility));
});
