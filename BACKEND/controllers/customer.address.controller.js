/**
 * controllers/customer.address.controller.js
 *
 * Active address (cross-device "in use" address) + saved addresses
 * (My LC → Address settings). See 05_LC_Address_Requirements_NL_EN.pdf
 * (v1.0, 5 Aug 2026) and the two-concepts note in
 * services/customer.address.service.js. All routes require requireCustomerAuth.
 */

import * as AddressService from '../services/customer.address.service.js';
import { ADDRESS_SOURCES, SAVED_ADDRESS_LABEL_TYPES } from '../constants/address.js';

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

// Validates the fields shared by Address/SavedAddress. Returns an error
// message, or null when the body is well-formed.
function validateAddressFields(body, { requireConfirmed }) {
  if (!ADDRESS_SOURCES.includes(body.source)) {
    return `source must be one of ${ADDRESS_SOURCES.join(', ')}`;
  }
  if (!isFiniteNumber(body.latitude) || !isFiniteNumber(body.longitude)) {
    return 'latitude and longitude must be numbers';
  }
  if (!body.formattedAddress || typeof body.formattedAddress !== 'string') {
    return 'formattedAddress is required';
  }
  if (body.countryCode !== undefined && body.countryCode !== null && !/^[A-Za-z]{2}$/.test(body.countryCode)) {
    return 'countryCode must be an ISO 3166-1 alpha-2 code';
  }

  if (requireConfirmed) {
    if (body.confirmed !== true) {
      return 'confirmed must be true';
    }
    if (!body.confirmedAt) {
      return 'confirmedAt is required';
    }
  }

  return null;
}

// ─── Active address ────────────────────────────────────────────────────────

export async function getActiveAddress(req, res) {
  try {
    const activeAddress = await AddressService.getActiveAddress(req.customer.customerId);
    return res.status(200).json({ activeAddress });
  } catch (err) {
    console.error('[customer.address] getActiveAddress error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

export async function putActiveAddress(req, res) {
  try {
    const body = req.body || {};
    const validationError = validateAddressFields(body, { requireConfirmed: true });
    if (validationError) {
      return res.status(400).json({ status: 'error', message: validationError });
    }

    const activeAddress = await AddressService.setActiveAddress(req.customer.customerId, body);
    return res.status(200).json({ activeAddress });
  } catch (err) {
    console.error('[customer.address] putActiveAddress error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

// ─── DELETE /api/customer/active-address ──────────────────────────────────
// Called on sign-out per the privacy rule — clears session-only
// active-address data. Saved addresses are untouched.

export async function deleteActiveAddress(req, res) {
  try {
    await AddressService.clearActiveAddress(req.customer.customerId);
    return res.status(204).send();
  } catch (err) {
    console.error('[customer.address] deleteActiveAddress error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

// ─── Saved addresses ────────────────────────────────────────────────────────

export async function listSavedAddresses(req, res) {
  try {
    const addresses = await AddressService.listSavedAddresses(req.customer.customerId);
    return res.status(200).json({ addresses });
  } catch (err) {
    console.error('[customer.address] listSavedAddresses error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

// This is the only way an address becomes permanent — never implicit from
// active-address use.
export async function createSavedAddress(req, res) {
  try {
    const body = req.body || {};

    if (!SAVED_ADDRESS_LABEL_TYPES.includes(body.labelType)) {
      return res.status(400).json({ status: 'error', message: `labelType must be one of ${SAVED_ADDRESS_LABEL_TYPES.join(', ')}` });
    }
    if (body.labelType === 'custom' && !body.customLabel?.trim()) {
      return res.status(400).json({ status: 'error', message: 'customLabel is required when labelType is "custom"' });
    }

    const validationError = validateAddressFields(body, { requireConfirmed: false });
    if (validationError) {
      return res.status(400).json({ status: 'error', message: validationError });
    }

    const address = await AddressService.createSavedAddress(req.customer.customerId, body);
    return res.status(201).json({ address });
  } catch (err) {
    console.error('[customer.address] createSavedAddress error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

export async function updateSavedAddress(req, res) {
  try {
    const { customerId } = req.customer;
    const { id } = req.params;
    const body = req.body || {};

    const existing = await AddressService.getSavedAddress(customerId, id);
    if (!existing) {
      return res.status(404).json({ status: 'error', message: 'Address not found' });
    }

    const labelType = body.labelType !== undefined ? body.labelType : existing.labelType;
    if (!SAVED_ADDRESS_LABEL_TYPES.includes(labelType)) {
      return res.status(400).json({ status: 'error', message: `labelType must be one of ${SAVED_ADDRESS_LABEL_TYPES.join(', ')}` });
    }
    const customLabel = body.customLabel !== undefined ? body.customLabel : existing.customLabel;
    if (labelType === 'custom' && !customLabel?.trim()) {
      return res.status(400).json({ status: 'error', message: 'customLabel is required when labelType is "custom"' });
    }

    // Address fields are optional on PATCH — only validate the ones sent.
    const ADDRESS_FIELD_KEYS = ['source', 'latitude', 'longitude', 'formattedAddress', 'countryCode', 'confirmed', 'confirmedAt'];
    const sentAddressFields = ADDRESS_FIELD_KEYS.some((key) => body[key] !== undefined);
    if (sentAddressFields) {
      const merged = { ...existing, ...body };
      const validationError = validateAddressFields(merged, { requireConfirmed: false });
      if (validationError) {
        return res.status(400).json({ status: 'error', message: validationError });
      }
    }

    const address = await AddressService.updateSavedAddress(customerId, id, body);
    return res.status(200).json({ address });
  } catch (err) {
    console.error('[customer.address] updateSavedAddress error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

export async function deleteSavedAddress(req, res) {
  try {
    const { customerId } = req.customer;
    const { id } = req.params;

    const existing = await AddressService.getSavedAddress(customerId, id);
    if (!existing) {
      return res.status(404).json({ status: 'error', message: 'Address not found' });
    }

    await AddressService.deleteSavedAddress(customerId, id);
    return res.status(204).send();
  } catch (err) {
    console.error('[customer.address] deleteSavedAddress error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}
