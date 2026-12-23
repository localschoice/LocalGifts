/**
 * Give Home V15 occasion pages (migration 229, services/lg.occasionPages.service.js).
 *   Public: GET /api/lg/occasion-pages              active occasions in Admin order (hero tiles + "Alle momenten")
 *           GET /api/lg/occasion-pages/:key         one page + its eligible linked Gifts (404 = unknown / inactive)
 *           Both accept world=kids (+ kids_use): only Kids-approved linked Gifts; the list hides pages without one.
 *   Admin:  GET|POST /api/admin/give/occasion-pages, GET|PATCH /api/admin/give/occasion-pages/:id,
 *           PUT /api/admin/give/occasion-pages/:id/gifts, GET /api/admin/give/occasion-pages/gift-search?q=,
 *           POST /api/admin/give/occasion-pages/upload-image (existing category-image storage)
 */
import * as svc from '../services/lg.occasionPages.service.js';
import { uploadCategoryImage } from '../lib/storage.js';
import { kidsGiftIdsFromQuery } from './lg.public.controller.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function handle(res, next, error) {
  if (error?.status && error.status < 600 && error.code) {
    return res.status(error.status).json({ error: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) });
  }
  return next(error);
}

export async function listPublic(req, res, next) {
  try {
    const kids = await kidsGiftIdsFromQuery(req.query);
    if (kids.error) return res.status(400).json({ error: kids.error });
    res.set('Cache-Control', kids.ids ? 'no-store' : 'public, max-age=60');
    return res.json({ occasions: await svc.listActiveOccasionPages(new Date(), { kidsGiftIds: kids.ids }) });
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function getPublic(req, res, next) {
  try {
    const kids = await kidsGiftIdsFromQuery(req.query);
    if (kids.error) return res.status(400).json({ error: kids.error });
    const page = await svc.getOccasionPage(String(req.params.key ?? '').toLowerCase(), { lat: req.query.lat, lng: req.query.lng, kidsGiftIds: kids.ids });
    if (!page) return res.status(404).json({ error: 'occasion_not_found' });
    res.set('Cache-Control', kids.ids ? 'no-store' : 'public, max-age=60');
    return res.json(page);
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminList(req, res, next) {
  try { return res.json(await svc.adminListOccasionPages()); } catch (error) { return handle(res, next, error); }
}

export async function adminGet(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'not_found' });
    const page = await svc.adminGetOccasionPage(req.params.id);
    if (!page) return res.status(404).json({ error: 'not_found' });
    return res.json(page);
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminCreate(req, res, next) {
  try { return res.status(201).json(await svc.adminCreateOccasionPage(req.body ?? {})); } catch (error) { return handle(res, next, error); }
}

export async function adminUpdate(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'not_found' });
    return res.json(await svc.adminUpdateOccasionPage(req.params.id, req.body ?? {}));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminSetGifts(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'not_found' });
    return res.json(await svc.adminSetOccasionGifts(req.params.id, req.body?.gift_ids));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminSearchGifts(req, res, next) {
  try { return res.json({ gifts: await svc.adminSearchGifts(req.query.q) }); } catch (error) { return handle(res, next, error); }
}

export async function adminUploadImage(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'no_file', message: 'No image file provided' });
    return res.status(200).json({ url: await uploadCategoryImage(req.file.buffer, req.file.mimetype) });
  } catch (error) {
    return handle(res, next, error);
  }
}
