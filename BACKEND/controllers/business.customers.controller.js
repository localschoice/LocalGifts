/**
 * controllers/business.customers.controller.js
 *
 * Haarlem pilot "Voor jou": GET /api/business/locations/:locationId/customers?period=7d|30d|90d|365d&sort=recent|count|value (Meer -> Klanten).
 * Owners and managers of the business that owns the location only (client answer 10 Dec); another business's location is a 404,
 * staff get 403. Aggregates, the top five recognised customers (name or reference, no raw ids), active verified contacts; no individual
 * feedback answers, no export.
 */
import { assertOwnedLocation } from '../services/business.lg.service.js';
import { canSeeCustomers, getCustomersOverview } from '../services/business.customers.service.js';

export async function getCustomers(req, res, next) {
  try {
    if (!canSeeCustomers(req.partner)) {
      return res.status(403).json({ status: 'error', error: 'forbidden', message: 'You do not have access to this section' });
    }
    const location = await assertOwnedLocation(req.params.locationId, req.partner.partnerId);
    if (!location) return res.status(404).json({ status: 'error', error: 'location_not_found' });
    res.set('Cache-Control', 'no-store');
    return res.json(await getCustomersOverview(req.params.locationId, { period: req.query?.period, sort: req.query?.sort }));
  } catch (error) {
    return next(error);
  }
}
