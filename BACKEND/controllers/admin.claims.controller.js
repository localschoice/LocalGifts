/**
 * controllers/admin.claims.controller.js
 */

import { getAdminClaims } from '../services/admin.claims.service.js';

export async function listClaims(req, res) {
  try {
    const { status, vendor_id, location_id, date_from, date_to, page } = req.query;

    const result = await getAdminClaims({
      status,
      vendor_id,
      location_id,
      date_from,
      date_to,
      page,
    });

    return res.json(result);
  } catch (err) {
    console.error('[admin.claims] listClaims error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
