/**
 * controllers/admin.giftChanges.controller.js
 *
 * Pre-launch QA fix (point 7) — admin moderation of a LIVE Gift's
 * material-field changes (category/price/value/terms/validity). Mirrors
 * admin.locationProfileChanges.controller.js exactly — see
 * services/giftChange.service.js's own header comment for the full flow
 * this is the admin half of.
 */
import * as service from '../services/giftChange.service.js';

export async function listChangeRequests(req, res, next) {
  try {
    const { status, page, limit } = req.query;
    const result = await service.listChangeRequests({
      status: status || undefined,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getChangeRequestDetail(req, res, next) {
  try {
    const request = await service.getChangeRequestDetail(req.params.id);
    if (!request) return res.status(404).json({ error: 'Change request not found' });
    res.status(200).json(request);
  } catch (error) {
    next(error);
  }
}

function handleServiceError(err, res, next) {
  if (err.code === 'not_found') return res.status(404).json({ error: err.message });
  // `message` is what the Admin app's apiFetch shows; without it the page says "API error 409".
  if (err.code === 'already_resolved' || err.code === 'request_changed') return res.status(409).json({ error: err.message, message: err.message, code: err.code });
  if (err.code === 'translations_incomplete' || err.code === 'translations_not_confirmed') return res.status(409).json({ error: err.code, message: err.message, code: err.code, missing: err.missing ?? [] });
  next(err);
}

export async function approveChangeRequest(req, res, next) {
  try {
    const updated = await service.approveChangeRequest(req.params.id, req.admin.sub, { expectedUpdatedAt: req.body?.expected_updated_at, translationsConfirmed: req.body?.translations_confirmed === true });
    res.status(200).json(updated);
  } catch (error) {
    handleServiceError(error, res, next);
  }
}

export async function rejectChangeRequest(req, res, next) {
  try {
    const { note } = req.body;
    const updated = await service.rejectChangeRequest(req.params.id, req.admin.sub, typeof note === 'string' ? note : null);
    res.status(200).json(updated);
  } catch (error) {
    handleServiceError(error, res, next);
  }
}

export async function requestChangeUpdates(req, res, next) {
  try {
    const { note } = req.body;
    if (!note || typeof note !== 'string' || !note.trim()) {
      return res.status(400).json({ error: 'A note explaining what needs to change is required' });
    }
    const updated = await service.requestChangeUpdates(req.params.id, req.admin.sub, note.trim());
    res.status(200).json(updated);
  } catch (error) {
    handleServiceError(error, res, next);
  }
}
