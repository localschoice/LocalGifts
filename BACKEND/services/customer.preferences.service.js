/**
 * services/customer.preferences.service.js
 *
 * Data layer for onboarding + Settings → Preferences.
 * One customer_preferences row per customer; PATCH is a partial merge.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';

const PREFERENCE_COLUMNS = `area_slugs, city_names, category_slugs, cuisine_names, notification_keys,
  dietary_preferences, distance_preference_km, fulfilment_preference, table_reservation_preference,
  ranking_preferences`;

const EMPTY_PREFERENCES = {
  area_slugs: [],
  city_names: [],
  category_slugs: [],
  cuisine_names: [],
  notification_keys: [],
  dietary_preferences: [],
  distance_preference_km: null,
  fulfilment_preference: null,
  table_reservation_preference: null,
  ranking_preferences: [],
};

export async function getPreferences(customerId) {
  const { data, error } = await supabaseAdmin
    .from('customer_preferences')
    .select(PREFERENCE_COLUMNS)
    .eq('customer_id', customerId)
    .maybeSingle();

  if (error) throw error;
  return data ?? EMPTY_PREFERENCES;
}

/**
 * Partial update — only keys present in `updates` are touched, everything
 * else on the row is left as-is. Upserts so the first save creates the row.
 */
export async function updatePreferences(customerId, updates) {
  const { data, error } = await supabaseAdmin
    .from('customer_preferences')
    .upsert(
      { customer_id: customerId, ...updates, updated_at: new Date().toISOString() },
      { onConflict: 'customer_id' },
    )
    .select(PREFERENCE_COLUMNS)
    .single();

  if (error) throw error;
  return data;
}

export async function setOnboardingStep(customerId, step) {
  const { error } = await supabaseAdmin
    .from('profiles')
    .update({ onboarding_step: step })
    .eq('id', customerId);

  if (error) throw error;
}

export async function completeOnboarding(customerId) {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .update({ onboarding_completed: true })
    .eq('id', customerId)
    .select('onboarding_completed')
    .single();

  if (error) throw error;
  return data;
}
