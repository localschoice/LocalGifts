/**
 * controllers/admin.menuReviews.controller.js
 *
 * A4 Admin Menu Review. Mounted behind requireAdmin. Admin identity always comes from the verified token, never from the request body.
 */
import * as service from '../services/admin.menuReviews.service.js';

function handle(error, res, next) {
  if (error.status) return res.status(error.status).json({ error: error.code, message: error.message });
  return next(error);
}

export async function listMenuReviews(req, res, next) {
  try {
    const { status, page, limit } = req.query;
    res.status(200).json(await service.listMenuReviews({
      status: status || undefined,
      page: page ? Number(page) : 1,
      limit: limit ? Math.min(Number(limit), 100) : 20,
    }));
  } catch (error) {
    next(error);
  }
}

export async function getMenuReview(req, res, next) {
  try {
    const review = await service.getMenuReview(req.params.id);
    if (!review) return res.status(404).json({ error: 'not_found', message: 'Menu revision not found' });
    res.status(200).json(review);
  } catch (error) {
    next(error);
  }
}

export async function approveMenuReview(req, res, next) {
  try {
    res.status(200).json(await service.decideMenuReview(req.params.id, req.admin.sub, {
      decision: 'APPROVED',
      expectedHash: req.body?.expected_content_hash,
    }));
  } catch (error) {
    handle(error, res, next);
  }
}

export async function requestMenuChanges(req, res, next) {
  try {
    const feedback = req.body?.feedback;
    if (typeof feedback !== 'string' || !feedback.trim()) {
      return res.status(400).json({ error: 'feedback_required', message: 'Feedback is required when requesting changes.' });
    }
    res.status(200).json(await service.decideMenuReview(req.params.id, req.admin.sub, {
      decision: 'CHANGES_REQUIRED',
      feedback: feedback.trim(),
      expectedHash: req.body?.expected_content_hash,
    }));
  } catch (error) {
    handle(error, res, next);
  }
}
