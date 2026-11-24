/**
 * controllers/customer.preferences.controller.js
 *
 * Onboarding (steps 1, 2, 3, 5 — step 4 is the existing likes feature) +
 * Settings → Preferences. All routes require requireCustomerAuth.
 */

import * as PreferencesService from '../services/customer.preferences.service.js';
import {
  DIETARY_MODES, FULFILMENT_PREFERENCES, TABLE_RESERVATION_PREFERENCES,
  RANKING_PREFERENCES, MAX_RANKING_PREFERENCES, assertValidValues,
} from '../constants/discoverFilters.js';

const ARRAY_PREFERENCE_FIELDS = ['area_slugs', 'city_names', 'category_slugs', 'cuisine_names', 'notification_keys'];

function isValidDietaryPreferences(value) {
  return Array.isArray(value) && value.every(
    (item) => item && typeof item.tag === 'string' && item.tag.trim() !== '' && DIETARY_MODES.includes(item.mode),
  );
}

// Returns { updates, error } — error is a message string when the body
// contains a recognized field with an invalid value, so the caller can
// reject the whole request with a 400 rather than silently dropping it.
function pickPreferenceFields(body) {
  const updates = {};

  for (const field of ARRAY_PREFERENCE_FIELDS) {
    if (Array.isArray(body[field])) updates[field] = body[field];
  }

  if (body.dietary_preferences !== undefined) {
    if (!isValidDietaryPreferences(body.dietary_preferences)) {
      return { error: `dietary_preferences must be an array of { tag, mode } where mode is one of ${DIETARY_MODES.join(', ')}` };
    }
    updates.dietary_preferences = body.dietary_preferences;
  }

  if (body.distance_preference_km !== undefined) {
    const km = body.distance_preference_km === null ? null : Number(body.distance_preference_km);
    if (km !== null && (!Number.isFinite(km) || km <= 0)) {
      return { error: 'distance_preference_km must be a positive number or null' };
    }
    updates.distance_preference_km = km;
  }

  if (body.fulfilment_preference !== undefined) {
    if (body.fulfilment_preference !== null && !FULFILMENT_PREFERENCES.includes(body.fulfilment_preference)) {
      return { error: `fulfilment_preference must be one of ${FULFILMENT_PREFERENCES.join(', ')} or null` };
    }
    updates.fulfilment_preference = body.fulfilment_preference;
  }

  if (body.table_reservation_preference !== undefined) {
    if (body.table_reservation_preference !== null && !TABLE_RESERVATION_PREFERENCES.includes(body.table_reservation_preference)) {
      return { error: `table_reservation_preference must be one of ${TABLE_RESERVATION_PREFERENCES.join(', ')} or null` };
    }
    updates.table_reservation_preference = body.table_reservation_preference;
  }

  if (body.ranking_preferences !== undefined) {
    if (!Array.isArray(body.ranking_preferences)) {
      return { error: 'ranking_preferences must be an array' };
    }
    try {
      assertValidValues(body.ranking_preferences, RANKING_PREFERENCES, 'ranking_preferences');
    } catch (err) {
      return { error: err.message };
    }
    if (new Set(body.ranking_preferences).size !== body.ranking_preferences.length) {
      return { error: 'ranking_preferences must not contain duplicates' };
    }
    if (body.ranking_preferences.length > MAX_RANKING_PREFERENCES) {
      return { error: `ranking_preferences must contain at most ${MAX_RANKING_PREFERENCES} values` };
    }
    updates.ranking_preferences = body.ranking_preferences;
  }

  return { updates };
}

// ─── GET /api/customer/preferences ────────────────────────────────────────

export async function getPreferences(req, res) {
  try {
    const preferences = await PreferencesService.getPreferences(req.customer.customerId);
    return res.status(200).json(preferences);
  } catch (err) {
    console.error('[customer.preferences] getPreferences error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

// ─── PATCH /api/customer/preferences ──────────────────────────────────────
// Partial merge: only keys present in the body are updated. `onboarding_step`
// may be sent alongside preference fields so onboarding progress and data
// save in one round trip; it isn't part of the returned preferences object.

export async function updatePreferences(req, res) {
  try {
    const { customerId } = req.customer;
    const body = req.body || {};

    const { onboarding_step } = body;
    if (onboarding_step !== undefined) {
      if (!Number.isInteger(onboarding_step) || onboarding_step < 1 || onboarding_step > 5) {
        return res.status(400).json({ status: 'error', message: 'onboarding_step must be an integer between 1 and 5' });
      }
      await PreferencesService.setOnboardingStep(customerId, onboarding_step);
    }

    const { updates, error: validationError } = pickPreferenceFields(body);
    if (validationError) {
      return res.status(400).json({ status: 'error', message: validationError });
    }

    const preferences = Object.keys(updates).length
      ? await PreferencesService.updatePreferences(customerId, updates)
      : await PreferencesService.getPreferences(customerId);

    return res.status(200).json(preferences);
  } catch (err) {
    console.error('[customer.preferences] updatePreferences error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}

// ─── POST /api/customer/onboarding/complete ───────────────────────────────

export async function completeOnboarding(req, res) {
  try {
    const { customerId } = req.customer;
    const result = await PreferencesService.completeOnboarding(customerId);
    return res.status(200).json(result);
  } catch (err) {
    console.error('[customer.preferences] completeOnboarding error:', err);
    return res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
}
