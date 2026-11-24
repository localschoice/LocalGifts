/**
 * controllers/business.redeemPin.controller.js
 *
 * Business OS — Redeem PIN generation/rotation and metadata (Phase 2,
 * TASK 6). Owner-only per the spec's §9 "Team & security" destination
 * ("Owner-only team management; Redeem PIN..."). Mounted under
 * requirePartnerAuth in routes/business.js — a full partner session is
 * required to MANAGE the PIN (you can't use a PIN to generate a new PIN);
 * verifying/using a PIN is a completely separate, unauthenticated-by-
 * design endpoint (controllers/lg.redeemPin.controller.js).
 */

import * as lgService from '../services/business.lg.service.js';
import { rotatePin, getPinMetadata } from '../services/redeemPin.service.js';
import { actorTypeFromPartnerRole } from '../constants/auditEvents.js';

async function requireOwnedLocation(req, res) {
  const location = await lgService.assertOwnedLocation(req.params.locationId, req.partner.partnerId);
  if (!location) {
    res.status(404).json({ error: 'Location not found' });
    return null;
  }
  return location;
}

function requireOwnerRole(req, res) {
  if (req.partner.role !== 'owner') {
    res.status(403).json({ status: 'error', error: 'owner_only', message: 'Only the business owner can manage the Redeem PIN.' });
    return false;
  }
  return true;
}

// ─── POST /api/business/locations/:locationId/redeem-pin ──────────────────

export async function generateOrRotate(req, res, next) {
  try {
    if (!requireOwnerRole(req, res)) return;
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    const actor = {
      partnerId: req.partner.partnerId,
      actorId: req.partner.profileId,
      actorType: actorTypeFromPartnerRole(req.partner.role),
    };

    const { pin, rotated_at } = await rotatePin(req.params.locationId, req.partner.profileId, actor);

    // Plaintext PIN returned exactly once — never retrievable again after
    // this response. Log it nowhere (no console.log of `pin` anywhere in
    // this codebase, matching the spec's "never written to logs" posture
    // for secret codes).
    return res.status(200).json({ location_id: req.params.locationId, pin, rotated_at });
  } catch (error) {
    next(error);
  }
}

// ─── GET /api/business/locations/:locationId/redeem-pin ───────────────────

export async function getMetadata(req, res, next) {
  try {
    if (!requireOwnerRole(req, res)) return;
    const location = await requireOwnedLocation(req, res);
    if (!location) return;

    const metadata = await getPinMetadata(req.params.locationId);
    return res.status(200).json({
      location_id: req.params.locationId,
      has_pin: !!metadata,
      rotated_at: metadata?.rotated_at ?? null,
    });
  } catch (error) {
    next(error);
  }
}
