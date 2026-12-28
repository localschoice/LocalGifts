/**
 * controllers/websitePhase.controller.js - W04 launch addendum. Public: GET /api/lg/website-phase.
 * Admin (requireAdmin): GET / PUT /api/admin/website-phase. See services/websitePhase.service.js.
 */
import { getWebsitePhase, setWebsitePhase, getComingSoonBusinessButton, setComingSoonBusinessButton } from '../services/websitePhase.service.js';

export async function getPublicWebsitePhase(req, res, next) {
  try {
    const [{ phase }, { show }] = await Promise.all([getWebsitePhase(), getComingSoonBusinessButton()]);
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ phase, coming_soon_business_button: show });
  } catch (err) { return next(err); }
}

export async function getAdminWebsitePhase(req, res, next) {
  try { return res.status(200).json(await getWebsitePhase()); }
  catch (err) { return next(err); }
}

export async function putAdminWebsitePhase(req, res, next) {
  try {
    const { phase, confirm, owner_approved: ownerApproved } = req.body ?? {};
    const { ok, status, error, ...result } = await setWebsitePhase({ phase, confirm, ownerApproved, admin: req.admin });
    if (!ok) return res.status(status).json({ error });
    return res.status(200).json(result);
  } catch (err) { return next(err); }
}

// Admin (requireAdmin): GET / PUT /api/admin/coming-soon-business-button, body { show: boolean }.
export async function getAdminComingSoonBusinessButton(req, res, next) {
  try { return res.status(200).json(await getComingSoonBusinessButton()); }
  catch (err) { return next(err); }
}

export async function putAdminComingSoonBusinessButton(req, res, next) {
  try {
    const { ok, status, error, ...result } = await setComingSoonBusinessButton({ show: req.body?.show, admin: req.admin });
    if (!ok) return res.status(status).json({ error });
    return res.status(200).json(result);
  } catch (err) { return next(err); }
}
