/**
 * controllers/admin.give-gift.controller.js
 *
 * Give Admin (track 02) — TASK 3. `GET /api/admin/give/gifts/:id` and the
 * base-field/status/category/preferences/occasions write endpoints.
 */

import * as giftService from '../services/adminGive.gift.service.js';

// Direct user request — GET /api/admin/give/gifts (list, plural).
export const listGifts = async (req, res, next) => {
  try {
    const { search, page, limit } = req.query;
    const result = await giftService.listGifts({
      search: search || undefined,
      page: page ? Math.max(1, parseInt(page, 10) || 1) : 1,
      limit: limit ? Math.min(100, Math.max(1, parseInt(limit, 10) || 20)) : 20,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getGiftDetail = async (req, res, next) => {
  try {
    const detail = await giftService.getGiftDetail(req.params.id);
    if (!detail) return res.status(404).json({ error: 'Gift not found' });
    res.status(200).json(detail);
  } catch (error) {
    next(error);
  }
};

export const updateBaseFields = async (req, res, next) => {
  try {
    // `gifts.price_cents` has a real DB-level `CHECK (price_cents > 0)`
    // (117_localgifts_core.sql) — a zero/negative price can never actually
    // be written, by design (same "INVALID_PRICE is a real reason code but
    // structurally unreachable via any write path" situation
    // eligibilityReasons()'s own comment already documents). Caught here
    // as a clean 400 rather than letting the raw `23514` constraint
    // violation surface as an unhandled 500 — found live while writing
    // this task's own verification script.
    if (req.body.price_cents !== undefined && req.body.price_cents !== null && Number(req.body.price_cents) <= 0) {
      return res.status(400).json({ error: 'price_cents must be greater than 0' });
    }
    const updated = await giftService.updateBaseFields(req.params.id, req.body, req.admin.sub);
    if (!updated) return res.status(404).json({ error: 'Gift not found' });
    res.status(200).json(await giftService.getGiftDetail(req.params.id));
  } catch (error) {
    if (error.code === '23514') {
      return res.status(400).json({ error: 'One or more values are invalid (a database constraint was violated)' });
    }
    next(error);
  }
};

const VALID_STATUSES = ['draft', 'published', 'paused'];

export const setStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
    }
    const result = await giftService.setStatus(req.params.id, status, req.admin.sub);
    if (result.error === 'not_found') return res.status(404).json({ error: 'Gift not found' });
    if (result.error) return res.status(400).json({ error: result.error });
    res.status(200).json(await giftService.getGiftDetail(req.params.id));
  } catch (error) {
    next(error);
  }
};

export const setOccasions = async (req, res, next) => {
  try {
    const { occasion_ids } = req.body;
    if (!Array.isArray(occasion_ids)) return res.status(400).json({ error: 'occasion_ids must be an array' });
    const result = await giftService.setOccasions(req.params.id, occasion_ids, req.admin.sub);
    if (!result) return res.status(404).json({ error: 'Gift not found' });
    if (result.error) return res.status(400).json({ error: result.error });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

// Review #20 — Gift attributes (full-set replace, stable ids, no maximum).
// #52 Give 2.0 - goal wishes, same shape as setWishes below (ids instead of keys).
// Review-doc item 15 ("Give Flow — Gift Wishes") — same shape as
// setPreferences/setOccasions above.
