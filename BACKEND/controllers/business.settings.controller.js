/**
 * controllers/business.settings.controller.js
 *
 * Business OS Settings page — account fields (email display + editable
 * timezone), the deactivate/reactivate danger-zone actions, and the
 * "Request removal" flow. Every handler re-confirms location ownership via
 * business.profile.service.js#assertOwnedLocation before touching anything,
 * matching every other business.*.controller.js.
 */

import { assertOwnedLocation } from '../services/business.profile.service.js';
import * as settingsService from '../services/business.settings.service.js';
import { requestLocationDeletion } from '../services/location-deletion.service.js';

function handleError(err, res) {
  if (err.code && err.status) {
    return res.status(err.status).json({ error: err.code, message: err.message, ...(err.activeOrdersCount != null ? { activeOrdersCount: err.activeOrdersCount } : {}) });
  }
  console.error('[business.settings] Unexpected error:', err);
  return res.status(500).json({ error: 'Internal server error' });
}

async function requireOwnedLocation(req, res) {
  const { partnerId } = req.partner;
  const { locationId } = req.params;
  const owned = await assertOwnedLocation(locationId, partnerId);
  if (!owned) {
    res.status(404).json({ error: 'location_not_found', message: 'Location not found' });
    return null;
  }
  return owned;
}

export async function getSettings(req, res) {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const settings = await settingsService.getSettings(req.params.locationId, req.partner.email);
    return res.status(200).json(settings);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function updateSettings(req, res) {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { timezone } = req.body || {};
    const settings = await settingsService.updateSettings(req.params.locationId, req.partner.email, { timezone });
    return res.status(200).json(settings);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function deactivate(req, res) {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const settings = await settingsService.deactivateLocation(req.params.locationId, req.partner.email);
    return res.status(200).json(settings);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function reactivate(req, res) {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const settings = await settingsService.reactivateLocation(req.params.locationId, req.partner.email);
    return res.status(200).json(settings);
  } catch (err) {
    return handleError(err, res);
  }
}

export async function requestDeletion(req, res) {
  try {
    if (!(await requireOwnedLocation(req, res))) return;
    const { partnerId, email } = req.partner;
    const { password, reason } = req.body || {};

    if (!password) {
      return res.status(400).json({ error: 'password_required', message: 'Password is required.' });
    }

    await requestLocationDeletion(req.params.locationId, partnerId, { email, password, reason });
    return res.status(201).json({ message: 'Removal request submitted' });
  } catch (err) {
    return handleError(err, res);
  }
}
