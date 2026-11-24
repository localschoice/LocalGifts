/**
 * controllers/likes.controller.js
 *
 * Customer "likes" (save/favorite) feature — all routes require
 * requireCustomerAuth (populates req.customer).
 */

import * as LikesService from '../services/likes.service.js';

// TASK 20 (LocalGifts Favorites): widened to include 'gift' — Place
// favoriting already worked with zero change ('location' already covers it,
// since LG's Place *is* the same `locations` row `gifts.location_id` FKs).
const ENTITY_TYPES = ['location', 'deal', 'gift'];

// ─── POST /api/likes ──────────────────────────────────────────────────────────

export async function createLike(req, res) {
  try {
    const { customerId } = req.customer;
    const { entity_type, entity_id, person_name, occasion_key } = req.body;

    if (!ENTITY_TYPES.includes(entity_type) || !entity_id) {
      return res.status(400).json({ error: 'invalid_request', message: 'entity_type (location|deal|gift) and entity_id are required' });
    }

    const like = await LikesService.likeEntity(customerId, entity_type, entity_id, { person_name, occasion_key });
    return res.status(201).json({ like });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
    console.error('[likes] createLike error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PATCH /api/likes/:entity_type/:entity_id (Review #10 - edit the person / occasion link)

export async function patchLike(req, res) {
  try {
    const { customerId } = req.customer;
    const { entity_type, entity_id } = req.params;
    if (!ENTITY_TYPES.includes(entity_type)) {
      return res.status(400).json({ error: 'invalid_request', message: 'entity_type must be location, deal, or gift' });
    }
    const like = await LikesService.updateLikeLink(customerId, entity_type, entity_id, {
      person_name: req.body?.person_name,
      occasion_key: req.body?.occasion_key,
    });
    if (!like) return res.status(404).json({ error: 'not_found' });
    return res.status(200).json({ like });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
    console.error('[likes] patchLike error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── DELETE /api/likes/:entity_type/:entity_id ────────────────────────────────

export async function deleteLike(req, res) {
  try {
    const { customerId } = req.customer;
    const { entity_type, entity_id } = req.params;

    if (!ENTITY_TYPES.includes(entity_type)) {
      return res.status(400).json({ error: 'invalid_request', message: 'entity_type must be location, deal, or gift' });
    }

    await LikesService.unlikeEntity(customerId, entity_type, entity_id);
    return res.status(200).json({ status: 'ok' });
  } catch (err) {
    console.error('[likes] deleteLike error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/likes ────────────────────────────────────────────────────────────

export async function listLikes(req, res) {
  try {
    const { customerId } = req.customer;
    const { type } = req.query;

    if (type && !ENTITY_TYPES.includes(type)) {
      return res.status(400).json({ error: 'invalid_request', message: 'type must be location, deal, or gift' });
    }

    const items = await LikesService.getLikedItems(customerId, type);
    return res.json({ items, total_count: items.length });
  } catch (err) {
    console.error('[likes] listLikes error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/likes/ids ────────────────────────────────────────────────────────

export async function listLikedIds(req, res) {
  try {
    const { customerId } = req.customer;
    const { location_ids, deal_ids, gift_ids } = await LikesService.getLikedIds(customerId);
    return res.json({ location_ids, deal_ids, gift_ids });
  } catch (err) {
    console.error('[likes] listLikedIds error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
