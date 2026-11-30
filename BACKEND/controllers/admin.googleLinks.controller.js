/**
 * controllers/admin.googleLinks.controller.js
 *
 * Google listing links (client answer 4, 30 Nov 2026; services/googlePlaceLinks.service.js, migration 253).
 *   GET  /api/admin/google-links?status=pending|auto|approved|rejected|unlinked|all   the queue (default: pending)
 *   GET  /api/admin/locations/:id/google-links                                         one location's links
 *   POST /api/admin/google-links/:linkId/decision { decision: approve|reject|unlink, note? }
 * Picking a listing by hand stays PATCH /api/admin/give/business/:id/google-place.
 */
import * as links from '../services/googlePlaceLinks.service.js';

const sendError = (res, next, err) => (err?.status && err?.code ? res.status(err.status).json({ error: err.code, message: err.message }) : next(err));

export async function listGoogleLinks(req, res, next) {
  try {
    res.json(await links.listLinks({ status: req.query.status || 'pending' }));
  } catch (err) { sendError(res, next, err); }
}

export async function getLocationGoogleLinks(req, res, next) {
  try {
    res.json(await links.getLocationLinks(req.params.id));
  } catch (err) { sendError(res, next, err); }
}

export async function decideGoogleLink(req, res, next) {
  try {
    res.json(await links.decideLink(req.params.linkId, { decision: req.body?.decision, note: req.body?.note }, { adminId: req.admin?.sub }));
  } catch (err) { sendError(res, next, err); }
}
