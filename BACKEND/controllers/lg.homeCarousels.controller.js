/**
 * #37 Homepage carousels (migration 238, services/lg.homeCarousels.service.js).
 *   Public: GET /api/lg/home/carousels                    { seasonal, evergreen } (each null = hidden); world=kids = Kids Gifts only
 *   Admin:  GET|POST /api/admin/home/carousels, GET|PATCH /api/admin/home/carousels/:id, PUT /api/admin/home/carousels/:id/gifts
 *           (gift search + image upload reuse the occasion-pages handlers, see routes/admin.js)
 */
import * as svc from '../services/lg.homeCarousels.service.js';
import { handle } from './lg.occasionPages.controller.js';
import { kidsGiftIdsFromQuery } from './lg.public.controller.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getPublic(req, res, next) {
  try {
    const kids = await kidsGiftIdsFromQuery(req.query);
    if (kids.error) return res.status(400).json({ error: kids.error });
    res.set('Cache-Control', kids.ids ? 'no-store' : 'public, max-age=60');
    return res.json(await svc.getHomeCarousels({ lat: req.query.lat, lng: req.query.lng, kidsGiftIds: kids.ids }));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminList(req, res, next) {
  try { return res.json(await svc.adminListHomeCarousels()); } catch (error) { return handle(res, next, error); }
}

export async function adminGet(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'not_found' });
    const row = await svc.adminGetHomeCarousel(req.params.id);
    if (!row) return res.status(404).json({ error: 'not_found' });
    return res.json(row);
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminCreate(req, res, next) {
  try { return res.status(201).json(await svc.adminCreateHomeCarousel(req.body ?? {})); } catch (error) { return handle(res, next, error); }
}

export async function adminUpdate(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'not_found' });
    return res.json(await svc.adminUpdateHomeCarousel(req.params.id, req.body ?? {}));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminSetGifts(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: 'not_found' });
    return res.json(await svc.adminSetHomeCarouselGifts(req.params.id, req.body?.gift_ids));
  } catch (error) {
    return handle(res, next, error);
  }
}
