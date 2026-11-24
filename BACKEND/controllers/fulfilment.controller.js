/**
 * controllers/fulfilment.controller.js
 *
 * GET /api/locations/:slug/fulfilment-options — public. Pickup/delivery
 * availability, delivery eligibility for a lat/lng (and/or postcode) point
 * matched against the location's assigned central delivery areas (Admin-
 * managed, see admin.deliveryAreas.service.js), and generated time slots
 * for today/tomorrow.
 */

import * as locationsService from '../services/locations.service.js';
import * as fulfilmentService from '../services/fulfilment.service.js';

const METHOD_VALUES = ['pickup', 'delivery', 'dine_in'];
const DATE_VALUES = ['today', 'tomorrow'];

function isValidCoord(value) {
  return value != null && value !== '' && !isNaN(Number(value));
}

export async function getFulfilmentOptions(req, res) {
  try {
    const { slug } = req.params;
    const { method, lat, lng, postcode, date = 'today' } = req.query;

    if (method && !METHOD_VALUES.includes(method)) {
      return res.status(400).json({ error: 'invalid_request', message: 'method must be pickup, delivery or dine_in' });
    }
    if (!DATE_VALUES.includes(date)) {
      return res.status(400).json({ error: 'invalid_request', message: 'date must be today or tomorrow' });
    }
    if (method === 'delivery' && (!isValidCoord(lat) || !isValidCoord(lng))) {
      return res.status(400).json({ error: 'invalid_request', message: 'lat and lng are required when method is delivery' });
    }

    const location = await locationsService.getLocationBySlug(slug);
    if (!location) {
      return res.status(404).json({ error: 'Location not found' });
    }

    const options = await fulfilmentService.getFulfilmentOptions(location, { lat, lng, postcode, date });
    return res.status(200).json(options);
  } catch (err) {
    console.error('[fulfilment] getFulfilmentOptions error', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
