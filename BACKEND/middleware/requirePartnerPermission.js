import { canAccessPage } from '../constants/teamPermissions.js';

/**
 * Page-level gate for Business OS routes, chained after requirePartnerAuth
 * (needs req.partner.role/permissions). One instance per page — e.g.
 * requirePartnerPermission('finance') on every Finance & Payouts route.
 *
 * @param {string} pageKey - see BACKEND/constants/teamPermissions.js
 */
export const requirePartnerPermission = (pageKey) => (req, res, next) => {
  if (!canAccessPage(req.partner, pageKey)) {
    return res.status(403).json({ status: 'error', error: 'forbidden', message: 'You do not have access to this section' });
  }
  return next();
};
