/**
 * controllers/admin.give-business.controller.js
 *
 * Give Admin (track 02) — TASK 2. `GET /api/admin/give/business/:id` (full
 * readiness detail) and `PATCH /api/admin/give/business/:id/coordinates`
 * (commit a re-geocoded point). The candidate-search half of re-geocoding
 * (`searchAddress()`) is deliberately NOT duplicated here — the existing
 * PUBLIC `GET /api/geocode/search?q=` (routes/geocode.js, already used by
 * the self-registration form) already does exactly that; this task's own
 * brief sketched a second admin-scoped search route, but investigation
 * found one already exists and does the identical job, so the frontend
 * calls that directly instead of a duplicate proxy. Only the COMMIT step
 * is genuinely new (an admin-authenticated, audited write), which is what
 * this controller adds.
 */

import * as businessService from '../services/adminGive.business.service.js';
import { updateLocation } from '../services/admin.locations.service.js';
import { addressFieldsForPoint } from '../services/locationAddress.service.js';
import { logAuditEvent } from '../services/audit.service.js';
import { AUDIT_ACTION, ACTOR_TYPE, ENTITY_TYPE } from '../constants/auditEvents.js';

// Direct user request — GET /api/admin/give/businesses (list, plural).
export const listBusinesses = async (req, res, next) => {
  try {
    const { search, page, limit, onboarding_status: onboardingStatus } = req.query;
    const result = await businessService.listBusinesses({
      search: search || undefined,
      onboardingStatus: onboardingStatus || undefined,
      page: page ? Math.max(1, parseInt(page, 10) || 1) : 1,
      limit: limit ? Math.min(100, Math.max(1, parseInt(limit, 10) || 20)) : 20,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getBusinessDetail = async (req, res, next) => {
  try {
    const { id } = req.params;
    const detail = await businessService.getBusinessDetail(id);
    if (!detail) {
      return res.status(404).json({ error: 'Business not found' });
    }
    res.status(200).json(detail);
  } catch (error) {
    next(error);
  }
};

export const updateBusinessCoordinates = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { lat, lng, address_label: addressLabel } = req.body;

    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      return res.status(400).json({ error: 'lat and lng must both be finite numbers' });
    }

    const before = await businessService.getBusinessDetail(id);
    if (!before) {
      return res.status(404).json({ error: 'Business not found' });
    }

    // 14 Dec 2026: the address text, postcode and city follow the corrected point (they used to keep their old values).
    const addressFields = await addressFieldsForPoint(latNum, lngNum, addressLabel);
    const patch = { coordinates: { lat: latNum, lng: lngNum } };
    if (addressFields.address) patch.address = addressFields.address;
    if (addressFields.address) patch.postcode = addressFields.postcode;
    if (addressFields.city_id) patch.city_id = addressFields.city_id;
    const updated = await updateLocation(id, patch);

    // Business/location-scoped — the EXISTING audit_events table (real
    // partner_id, when this location has one), not TASK 1's platform-wide
    // give_admin_audit_events (reserved for non-partner-scoped taxonomy
    // actions only — see that migration's own header comment). A location
    // with no partner_id (admin-managed directly, a real and common case —
    // 82/119 locations today) has no audit_events row to attach to, since
    // that table's partner_id is NOT NULL; logged to console instead in
    // that case, same "don't silently drop it, but don't force a fake
    // partner_id either" posture as every other guarded audit call site.
    if (before.location && updated.partner_id) {
      await logAuditEvent({
        partnerId: updated.partner_id,
        entityType: ENTITY_TYPE.LOCATION,
        entityId: id,
        action: AUDIT_ACTION.LOCATION_COORDINATES_CORRECTED,
        actorId: req.admin.sub,
        actorType: ACTOR_TYPE.ADMIN,
        metadata: {
          before: { coordinates: before.location.coordinates, address: before.location.address ?? null, postcode: before.location.postcode ?? null },
          after: { coordinates: { lat: latNum, lng: lngNum }, address: updated.address ?? null, postcode: updated.postcode ?? null },
        },
      });
    } else {
      console.log(`[admin] Location coordinates corrected (no partner_id, not audited to audit_events) | location=${id} | by admin: ${req.admin?.email ?? 'unknown'}`);
    }

    const detail = await businessService.getBusinessDetail(id);
    res.status(200).json(detail);
  } catch (error) {
    next(error);
  }
};

/**
 * Free-text "Business notes" (spec §4 mock, migration 140). Not in spec
 * §9's own audit list ("business status, Gift status, price, validity,
 * sellability, category, preferences, occasions, coordinates and taxonomy
 * changes") — deliberately not audited, matching that list exactly rather
 * than over-applying audit logging beyond what the spec actually asks for.
 */
export const updateBusinessNotes = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;
    const existing = await businessService.getBusinessDetail(id);
    if (!existing) {
      return res.status(404).json({ error: 'Business not found' });
    }
    await updateLocation(id, { give_admin_notes: notes ?? null });
    const detail = await businessService.getBusinessDetail(id);
    res.status(200).json(detail);
  } catch (error) {
    next(error);
  }
};

/** PATCH /api/admin/give/business/:id/find-here { option_ids: [uuid, ...] } - Store Page "Hier kom je voor", max 3, in order. */
export const updateBusinessFindHere = async (req, res, next) => {
  try {
    const { id } = req.params;
    const existing = await businessService.getBusinessDetail(id);
    if (!existing) return res.status(404).json({ error: 'Business not found' });
    const result = await businessService.setFindHere(id, req.body?.option_ids);
    if (!result.ok) return res.status(400).json({ error: result.error });
    res.status(200).json(await businessService.getBusinessDetail(id));
  } catch (error) {
    next(error);
  }
};

/** PATCH /api/admin/give/business/:id/google-place { place_id | null } - link the Google listing that drives the Store Page rating. */
export const updateBusinessGooglePlace = async (req, res, next) => {
  try {
    const { id } = req.params;
    const existing = await businessService.getBusinessDetail(id);
    if (!existing) return res.status(404).json({ error: 'Business not found' });
    const result = await businessService.setGooglePlace(id, req.body?.place_id ?? null, { adminId: req.admin?.sub });
    if (!result.ok) return res.status(400).json({ error: result.error });
    res.status(200).json(await businessService.getBusinessDetail(id));
  } catch (error) {
    next(error);
  }
};
