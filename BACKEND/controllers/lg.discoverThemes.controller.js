/**
 * Discover theme circles (migration 251, services/lg.discoverThemes.service.js).
 *   Public: GET /api/lg/discover/themes?area_id=&city_id=&city=&lat=&lng=     { area, themes } for the selected region
 *   Admin:  GET|POST /api/admin/discover-themes, GET|PATCH|DELETE /api/admin/discover-themes/:id,
 *           GET /api/admin/discover-themes/:id/gift-search?q=, POST /api/admin/discover-themes/:id/posts,
 *           PUT /api/admin/discover-themes/:id/posts/order, PATCH|DELETE /api/admin/discover-themes/:id/posts/:postId,
 *           POST /api/admin/discover-themes/upload-image (thumbnail, existing category-image storage)
 */
import * as svc from '../services/lg.discoverThemes.service.js';
import { handle } from './lg.occasionPages.controller.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = (res) => res.status(404).json({ error: 'not_found' });
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : undefined);

export async function getPublic(req, res, next) {
  try {
    const q = req.query ?? {};
    res.set('Cache-Control', 'public, max-age=60');
    return res.json(await svc.getDiscoverThemes({ areaId: str(q.area_id), cityId: str(q.city_id), city: str(q.city), lat: q.lat, lng: q.lng }));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminList(req, res, next) {
  try { return res.json(await svc.adminListThemes()); } catch (error) { return handle(res, next, error); }
}

export async function adminGet(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return notFound(res);
    const row = await svc.adminGetTheme(req.params.id);
    return row ? res.json(row) : notFound(res);
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminCreate(req, res, next) {
  try { return res.status(201).json(await svc.adminCreateTheme(req.body ?? {})); } catch (error) { return handle(res, next, error); }
}

export async function adminUpdate(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return notFound(res);
    return res.json(await svc.adminUpdateTheme(req.params.id, req.body ?? {}));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminDelete(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return notFound(res);
    return res.json(await svc.adminDeleteTheme(req.params.id));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminSearchGifts(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return notFound(res);
    return res.json({ gifts: await svc.adminSearchThemeGifts(req.params.id, req.query.q) });
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminAddPosts(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return notFound(res);
    return res.status(201).json(await svc.adminAddPosts(req.params.id, req.body ?? {}));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminOrderPosts(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return notFound(res);
    return res.json(await svc.adminOrderPosts(req.params.id, req.body?.post_ids));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminUpdatePost(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id) || !UUID_RE.test(req.params.postId)) return notFound(res);
    return res.json(await svc.adminUpdatePost(req.params.id, req.params.postId, req.body ?? {}));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminDeletePost(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id) || !UUID_RE.test(req.params.postId)) return notFound(res);
    return res.json(await svc.adminDeletePost(req.params.id, req.params.postId));
  } catch (error) {
    return handle(res, next, error);
  }
}
