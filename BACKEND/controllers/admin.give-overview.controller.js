/**
 * controllers/admin.give-overview.controller.js
 *
 * Give Admin (track 02) — TASK 4. `GET /api/admin/give/overview` — a
 * read-only aggregation view, no mutation. See
 * services/adminGive.overview.service.js's own header for the one-snapshot
 * design this whole task hinges on.
 */

import { getOverview } from '../services/adminGive.overview.service.js';

export const getGiveOverview = async (req, res, next) => {
  try {
    const overview = await getOverview();
    res.status(200).json(overview);
  } catch (error) {
    next(error);
  }
};
