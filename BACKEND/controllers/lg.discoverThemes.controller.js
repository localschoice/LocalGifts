/**
 * Discover theme circles (migration 251, services/lg.discoverThemes.service.js).
 *   Public: GET /api/lg/discover/themes?area_id=&city_id=&city=&lat=&lng=     { area, themes } for the selected region
 *   Admin:  GET|POST /api/admin/discover-themes, GET|PATCH|DELETE /api/admin/discover-themes/:id,
 *           GET /api/admin/discover-themes/:id/gift-search?q=, POST /api/admin/discover-themes/:id/posts,
 *           PUT /api/admin/discover-themes/:id/posts/order, PATCH|DELETE /api/admin/discover-themes/:id/posts/:postId,
 *           POST /api/admin/discover-themes/upload-image (thumbnail, existing category-image storage)
 *   1 Dec 2026 (migration 259): GET /api/lg/collections/:slug (collection page: header + Gift cards, Ontdek location / distance / sort
 *           only), POST /api/admin/discover-themes/:id/reset (Reset now), PUT /api/admin/discover-themes/:id/gifts (collection Gifts).
 */
import * as svc from '../services/lg.discoverThemes.service.js';
import { listPublishedGifts } from '../services/lg.public.service.js';
import { handle } from './lg.occasionPages.controller.js';
import { parseDiscoverQuery, kidsGiftIdsFromQuery } from './lg.public.controller.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = (res) => res.status(404).json({ error: 'not_found' });
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : undefined);

export async function getPublic(req, res, next) {
  try {
    const q = req.query ?? {};
    const kids = await kidsGiftIdsFromQuery(q);
    if (kids.error) return res.status(400).json({ error: kids.error });
    res.set('Cache-Control', kids.ids ? 'no-store' : 'public, max-age=60');
    return res.json(await svc.getDiscoverThemes({ areaId: str(q.area_id), cityId: str(q.city_id), city: str(q.city), lat: q.lat, lng: q.lng, kidsGiftIds: kids.ids }));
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

// Only location, distance, sorting and paging apply on a collection page (brief #10: no filters).
const COLLECTION_QUERY_KEYS = ['lat', 'lng', 'radius_km', 'sort', 'area_ids', 'city_ids', 'page', 'limit'];
const COLLECTION_SORTS = ['recommended', 'nearest', 'highest_rated', 'name_asc', 'newest', 'price_asc', 'price_desc'];

export async function getCollectionPublic(req, res, next) {
  try {
    const kids = await kidsGiftIdsFromQuery(req.query ?? {});
    if (kids.error) return res.status(400).json({ error: kids.error });
    const collection = await svc.getCollection(req.params.slug, { kidsGiftIds: kids.ids });
    if (!collection) return res.status(404).json({ error: 'collection_not_found' });
    // Kids: a collection without a Kids-approved Gift does not exist in the Kids world.
    if (kids.ids && !collection.gift_ids.length) return res.status(404).json({ error: 'collection_not_found' });
    const query = Object.fromEntries(Object.entries(req.query ?? {}).filter(([k]) => COLLECTION_QUERY_KEYS.includes(k)));
    const parsed = parseDiscoverQuery(query, COLLECTION_SORTS);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const list = await listPublishedGifts({
      ...parsed, limit: Math.min(Math.max(1, parseInt(req.query?.limit, 10) || 100), 100), onlyGiftIds: collection.gift_ids,
      ...(kids.ids ? { kidsGiftIds: kids.ids } : {}),
    });
    const { gift_ids: _ids, ...header } = collection;
    res.set('Cache-Control', kids.ids ? 'no-store' : 'public, max-age=60');
    return res.json({ collection: header, ...list });
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminReset(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return notFound(res);
    return res.json(await svc.adminResetTheme(req.params.id));
  } catch (error) {
    return handle(res, next, error);
  }
}

export async function adminSetGifts(req, res, next) {
  try {
    if (!UUID_RE.test(req.params.id)) return notFound(res);
    return res.json(await svc.adminSetCollectionGifts(req.params.id, req.body?.gift_ids));
  } catch (error) {
    return handle(res, next, error);
  }
}
