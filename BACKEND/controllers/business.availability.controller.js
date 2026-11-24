import * as availabilityService from '../services/business.availability.service.js';

async function requireOwnedLocation(req, res) {
  const { locationId } = req.params;
  const location = await availabilityService.assertOwnedLocation(locationId, req.partner.partnerId);
  if (!location) {
    res.status(404).json({ error: 'Location not found' });
    return null;
  }
  return location;
}

function handleError(err, res, next) {
  if (err.code && err.status) {
    return res.status(err.status).json({ error: err.code, message: err.message });
  }
  next(err);
}

// ---------- settings ----------

export const getFulfilment = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const overview = await availabilityService.getFulfilmentOverview(req.params.locationId);
    res.status(200).json(overview);
  } catch (error) {
    handleError(error, res, next);
  }
};

export const updateFulfilment = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    await availabilityService.updateFulfilmentSettings(req.params.locationId, req.body);
    const overview = await availabilityService.getFulfilmentOverview(req.params.locationId);
    res.status(200).json(overview);
  } catch (error) {
    handleError(error, res, next);
  }
};

// Busy mode — a temporary prep-time bump, distinct from the general
// settings PATCH above because "on" means "set busy_mode_until N minutes
// from now", not an arbitrary client-supplied value.
export const updateBusyMode = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { enabled } = req.body ?? {};
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ error: 'enabled must be a boolean' });
    }
    await availabilityService.setBusyMode(req.params.locationId, enabled);
    const overview = await availabilityService.getFulfilmentOverview(req.params.locationId);
    res.status(200).json(overview);
  } catch (error) {
    handleError(error, res, next);
  }
};

// ---------- zones ----------

export const listZones = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const zones = await availabilityService.listZones(req.params.locationId);
    res.status(200).json(zones);
  } catch (error) {
    handleError(error, res, next);
  }
};

// Zone definitions (name/radius-or-postcode/fee/ETA/which locations) are
// Admin-only now — see admin.deliveryAreas.controller.js. A partner may
// still tune minimum order per assigned zone.
export const updateZoneMinimumOrder = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, zoneId } = req.params;
    const { minimum_order_amount } = req.body;

    const zone = await availabilityService.updateAssignedMinimumOrder(locationId, zoneId, minimum_order_amount);
    res.status(200).json(zone);
  } catch (error) {
    handleError(error, res, next);
  }
};

// Free delivery — the other per-zone field a partner can still tune.
export const updateZoneFreeDelivery = async (req, res, next) => {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { locationId, zoneId } = req.params;
    const { enabled, threshold } = req.body ?? {};

    const zone = await availabilityService.updateFreeDelivery(locationId, zoneId, { enabled, threshold });
    res.status(200).json(zone);
  } catch (error) {
    handleError(error, res, next);
  }
};
