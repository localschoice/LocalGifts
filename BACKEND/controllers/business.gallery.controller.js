/**
 * controllers/business.gallery.controller.js
 *
 * A4 merchant gallery. Ownership is checked on every action (same assertOwnedLocation as the profile routes), and every upload goes through
 * the real file check in lib/imageValidation.js. Storage files are only touched inside this location's own folder.
 */
import * as gallery from '../services/business.gallery.service.js';
import { assertOwnedLocation } from '../services/business.profile.service.js';
import { uploadLocationImage, deleteLocationImage } from '../lib/storage.js';
import { validateImageFile } from '../lib/imageValidation.js';

async function owned(req, res) {
  const location = await assertOwnedLocation(req.params.locationId, req.partner.partnerId);
  if (!location) res.status(404).json({ error: 'Location not found' });
  return location;
}

function handle(error, res, next) {
  if (error.status) return res.status(error.status).json({ error: error.code, message: error.message });
  return next(error);
}

async function removeStoredFile(locationId, url) {
  if (!url.includes(`/location-images/${locationId}/`)) return;
  try {
    // Removed from the merchant's copy only: customers still see this file until Admin accepts (locationProfileChange.service.js deletes it then).
    if (await gallery.isOnLivePage(locationId, url)) return;
    await deleteLocationImage(url);
  } catch (storageError) {
    console.error('[business.gallery] storage delete failed:', storageError);
  }
}

export async function getGallery(req, res, next) {
  try {
    if (!(await owned(req, res))) return;
    res.status(200).json(await gallery.getGalleryForBusiness(req.params.locationId));
  } catch (error) {
    handle(error, res, next);
  }
}

export async function uploadPhoto(req, res, next) {
  try {
    if (!(await owned(req, res))) return;
    const check = validateImageFile(req.file);
    if (!check.ok) return res.status(400).json({ error: check.code, message: check.message });

    const { locationId } = req.params;
    const url = await uploadLocationImage(locationId, req.file.buffer, check.mimeType);
    const photos = await gallery.addPhoto(locationId, url, { category: req.body?.category, alt: req.body?.alt });
    res.status(201).json({ url, photos });
  } catch (error) {
    handle(error, res, next);
  }
}

export async function updatePhoto(req, res, next) {
  try {
    if (!(await owned(req, res))) return;
    const { url, category, alt } = req.body ?? {};
    if (!url) return res.status(400).json({ error: 'url_required', message: 'Missing url in request body' });
    res.status(200).json({ photos: await gallery.updatePhoto(req.params.locationId, url, { category, alt }) });
  } catch (error) {
    handle(error, res, next);
  }
}

export async function reorderPhotos(req, res, next) {
  try {
    if (!(await owned(req, res))) return;
    res.status(200).json({ photos: await gallery.reorderPhotos(req.params.locationId, req.body?.urls) });
  } catch (error) {
    handle(error, res, next);
  }
}

export async function replacePhoto(req, res, next) {
  try {
    if (!(await owned(req, res))) return;
    const { locationId } = req.params;
    const oldUrl = req.body?.url;
    if (!oldUrl) return res.status(400).json({ error: 'url_required', message: 'Missing url in request body' });
    const current = await gallery.getGallery(locationId);
    if (!current.some((p) => p.url === oldUrl)) return res.status(404).json({ error: 'not_found', message: 'Image not found on this location' });

    const check = validateImageFile(req.file);
    if (!check.ok) return res.status(400).json({ error: check.code, message: check.message });

    const newUrl = await uploadLocationImage(locationId, req.file.buffer, check.mimeType);
    const photos = await gallery.replacePhoto(locationId, oldUrl, newUrl);
    await removeStoredFile(locationId, oldUrl);
    res.status(200).json({ url: newUrl, photos });
  } catch (error) {
    handle(error, res, next);
  }
}

export async function deletePhoto(req, res, next) {
  try {
    if (!(await owned(req, res))) return;
    const { locationId } = req.params;
    const url = req.body?.url;
    if (!url) return res.status(400).json({ error: 'url_required', message: 'Missing url in request body' });
    const photos = await gallery.removePhoto(locationId, url);
    await removeStoredFile(locationId, url);
    res.status(200).json({ photos });
  } catch (error) {
    handle(error, res, next);
  }
}
