/**
 * controllers/business.promote.controller.js
 *
 * Business Promote & Sales Pack — GET /api/business/locations/:locationId/promote.
 * Gated by requirePartnerAuth + ownership only (no requireGiftsCapability/
 * requireActiveSubscription) — the business's own permanent link/QR is not
 * a Gift-management feature and must keep working even if a subscription
 * has lapsed or no Gift has ever been published, same reasoning
 * business.lg.sales.controller.js already applies to viewing past sales.
 */
import * as lgService from '../services/business.lg.service.js';
import * as promoteService from '../services/business.promote.service.js';

export const getPromote = async (req, res, next) => {
  try {
    const { locationId } = req.params;
    const location = await lgService.assertOwnedLocation(locationId, req.partner.partnerId);
    if (!location) return res.status(404).json({ error: 'Location not found' });

    const promote = await promoteService.getPromote(location);
    res.status(200).json(promote);
  } catch (error) {
    next(error);
  }
};
