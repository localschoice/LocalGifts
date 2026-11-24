/**
 * controllers/admin.lgCard.controller.js
 *
 * Review-doc item 6 ("LG Card") — admin denomination management + card
 * ledger view. All routes require requireAdmin. Mounted in routes/admin.js
 * under /api/admin/lg-cards/*.
 */

import * as adminLgCardService from '../services/admin.lgCard.service.js';

function paginationParams(req) {
  return {
    page: Math.max(1, parseInt(req.query.page, 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20)),
  };
}

export async function listDenominations(req, res) {
  try {
    const denominations = await adminLgCardService.listDenominations();
    return res.status(200).json({ denominations });
  } catch (err) {
    console.error('[admin.lgCard] listDenominations error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function updateDenomination(req, res) {
  try {
    const valueCents = parseInt(req.params.valueCents, 10);
    const { price_cents, active } = req.body;
    const updated = await adminLgCardService.updateDenomination(
      valueCents,
      { priceCents: price_cents, active },
      req.admin?.sub ?? null,
    );
    return res.status(200).json(updated);
  } catch (err) {
    if (err.code) return res.status(err.status ?? 400).json({ error: err.code, message: err.message });
    console.error('[admin.lgCard] updateDenomination error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function listCards(req, res) {
  try {
    const { status, search } = req.query;
    const is_gift = req.query.is_gift !== undefined ? req.query.is_gift === 'true' : undefined;
    const result = await adminLgCardService.listCards({ status, is_gift, search, ...paginationParams(req) });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.lgCard] listCards error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getCardDetail(req, res) {
  try {
    const card = await adminLgCardService.getCardDetail(req.params.id);
    if (!card) return res.status(404).json({ error: 'Card not found' });
    return res.status(200).json(card);
  } catch (err) {
    console.error('[admin.lgCard] getCardDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
