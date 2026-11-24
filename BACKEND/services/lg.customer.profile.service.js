/**
 * services/lg.customer.profile.service.js
 *
 * TASK 31 — Profile / Account Details / Settings. A separate file from
 * `lg.customer.service.js` on purpose — that file's own header comment
 * scopes it to gift-INSTANCE ownership concerns (My Gifts/Given); this one
 * is a genuinely different concern (the customer's own profile fields and
 * LG-specific settings), same "one file per real concern" precedent this
 * project already follows elsewhere (`lg.delivery.service.js` vs
 * `lg.review.service.js` vs `lg.scan.service.js`, all siblings rather than
 * one growing file).
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_CATEGORIES } from '../constants/localgifts.js';

const SUPPORTED_LOCALES = ['nl', 'en']; // matches lib/email.js's own SUPPORTED_LOCALES — the only two values accepted anywhere else in this codebase

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

/**
 * Part C (Account Details "Save changes") — updates the customer's own
 * `profiles.name`, and/or the Settings screen's Language row
 * (`profiles.locale` — the real, existing column; no second copy of it
 * lives in `lg_customer_settings`, see that migration's own doc comment).
 * Deliberately the ONE endpoint for both — they're both just `profiles`
 * field writes, no reason to duplicate the update logic per screen.
 *
 * @param {string} customerId
 * @param {{ name?: string, locale?: string }} fields
 */
export async function updateCustomerProfile(customerId, { name, locale } = {}) {
  const updates = {};
  if (name !== undefined) {
    const trimmed = name.trim();
    if (!trimmed) throw serviceError('invalid_name', 'Name cannot be empty');
    updates.name = trimmed;
  }
  if (locale !== undefined) {
    if (!SUPPORTED_LOCALES.includes(locale)) throw serviceError('invalid_locale', `locale must be one of ${SUPPORTED_LOCALES.join(', ')}`);
    updates.locale = locale;
  }
  if (Object.keys(updates).length === 0) {
    throw serviceError('no_fields', 'At least one of name/locale is required');
  }

  const { data, error } = await supabaseAdmin
    .from('profiles')
    .update(updates)
    .eq('id', customerId)
    .select('id, name, email, locale')
    .maybeSingle();

  if (error) throw error;
  if (!data) throw serviceError('not_found', 'Customer not found', 404);
  return data;
}

/**
 * Part D (Settings) — the two notification toggles. Returns the column
 * defaults (see migration 134's own doc comment) when no row exists yet —
 * an account that's never opened Settings still gets the correct effective
 * values without needing a pre-created row for every signup.
 *
 * @returns {Promise<{ notify_transactional: boolean, notify_marketing: boolean }>}
 */
export async function getCustomerSettings(customerId) {
  const { data, error } = await supabaseAdmin
    .from('lg_customer_settings')
    .select('notify_transactional, notify_marketing')
    .eq('customer_id', customerId)
    .maybeSingle();

  if (error) throw error;
  return data ?? { notify_transactional: true, notify_marketing: false };
}

/**
 * Upsert — "changes are saved automatically" per mock 034's own copy, no
 * batch/Save-button semantics here (unlike Account Details). `onConflict`
 * on the PK so a customer's first-ever toggle creates the row lazily.
 *
 * @param {string} customerId
 * @param {{ notify_transactional?: boolean, notify_marketing?: boolean }} fields
 */
export async function updateCustomerSettings(customerId, { notify_transactional, notify_marketing } = {}) {
  const updates = { customer_id: customerId };
  if (notify_transactional !== undefined) {
    if (typeof notify_transactional !== 'boolean') throw serviceError('invalid_field', 'notify_transactional must be a boolean');
    updates.notify_transactional = notify_transactional;
  }
  if (notify_marketing !== undefined) {
    if (typeof notify_marketing !== 'boolean') throw serviceError('invalid_field', 'notify_marketing must be a boolean');
    updates.notify_marketing = notify_marketing;
  }
  if (Object.keys(updates).length === 1) { // only customer_id present
    throw serviceError('no_fields', 'At least one of notify_transactional/notify_marketing is required');
  }

  const { data, error } = await supabaseAdmin
    .from('lg_customer_settings')
    .upsert(updates, { onConflict: 'customer_id' })
    .select('notify_transactional, notify_marketing')
    .single();

  if (error) throw error;
  return data;
}

/**
 * UXUI pack §15 ("Profile") — "Voorkeuren / Preferences — Location,
 * interests & recommendations." Direct user request to build this for
 * real and have it actually drive behavior, not just sit stored. Returns
 * the preferred city as a real `{id, name}` pair (not just the bare id) —
 * the Preferences screen needs the name to display without a second
 * lookup, and `getPersonalizedReferencePoint`/the Discover default-location
 * wiring below reuse this same shape.
 *
 * @returns {Promise<{ preferred_city: {id: string, name: string}|null, category_slugs: string[] }>}
 */
export async function getLgPreferences(customerId) {
  // `*` (not a column list) so this keeps working in an environment where the
  // onboarding columns (migration 178) have not been applied yet.
  const { data, error } = await supabaseAdmin
    .from('lg_customer_preferences')
    .select('*, preferred_city:cities(id, name, coordinates)')
    .eq('customer_id', customerId)
    .maybeSingle();

  if (error) throw error;
  return shapePreferences(data);
}

/** Row -> API shape, with safe defaults for a missing row / not-yet-migrated columns. */
function shapePreferences(data) {
  return {
    preferred_city: data?.preferred_city ?? null,
    // What the customer likes to RECEIVE (also what "Recommended for you" uses).
    category_slugs: data?.category_slugs ?? [],
    receive_subcategory_ids: data?.receive_subcategory_ids ?? [],
    // What they like to GIVE; "same as receiving" is the default.
    give_same_as_receive: data?.give_same_as_receive ?? true,
    give_category_slugs: data?.give_category_slugs ?? [],
    give_subcategory_ids: data?.give_subcategory_ids ?? [],
  };
}

/**
 * Upsert, same "saves automatically" posture as updateCustomerSettings
 * above. `preferred_city_id: null` is a real, valid write (explicitly
 * clearing the preference), distinct from the field being omitted
 * entirely (left as-is) — same `undefined` vs `null` convention this
 * codebase's own checkout-intent PATCH endpoints already use.
 *
 * @param {string} customerId
 * @param {{ preferred_city_id?: string|null, category_slugs?: string[] }} fields
 */
export async function updateLgPreferences(customerId, { preferred_city_id, category_slugs, receive_subcategory_ids, give_same_as_receive, give_category_slugs, give_subcategory_ids } = {}) {
  const updates = { customer_id: customerId };
  Object.assign(updates, validateInterestFields({ receive_subcategory_ids, give_same_as_receive, give_category_slugs, give_subcategory_ids }));

  if (preferred_city_id !== undefined) {
    updates.preferred_city_id = preferred_city_id;
  }
  if (category_slugs !== undefined) {
    if (!Array.isArray(category_slugs) || !category_slugs.every((c) => GIFT_CATEGORIES.includes(c))) {
      throw serviceError('invalid_field', `category_slugs must be an array of: ${GIFT_CATEGORIES.join(', ')}`);
    }
    updates.category_slugs = category_slugs;
  }
  if (Object.keys(updates).length === 1) { // only customer_id present
    throw serviceError('no_fields', 'At least one preference field is required');
  }

  const { error: upsertError } = await supabaseAdmin
    .from('lg_customer_preferences')
    .upsert(updates, { onConflict: 'customer_id' });

  if (upsertError) {
    // A real, user-facing 400 for an unknown/retired city id — never a
    // generic 500 for a validation-shaped failure (foreign key violation).
    if (upsertError.code === '23503') throw serviceError('invalid_city', 'preferred_city_id does not match a real city');
    throw upsertError;
  }

  return getLgPreferences(customerId);
}


// ─── Review #19 — consumer onboarding ────────────────────────────────────────
// The 3-step "personalise LocalGifts" flow. Its status lives in the DATABASE
// (`lg_customer_preferences.onboarding_status` / `onboarding_step`), never only
// in the browser, so it is the same on every device and after any refresh.
//   null       - never started (everyone who already had an account): not gated
//   'pending'  - started right after a NEW account verified its email
//   'completed' | 'skipped' - finished; never shown again

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Validates the interest fields shared by Preferences and Onboarding; returns only the fields that were sent. */
function validateInterestFields({ receive_subcategory_ids, give_same_as_receive, give_category_slugs, give_subcategory_ids }) {
  const out = {};
  const checkIds = (name, value) => {
    if (!Array.isArray(value) || !value.every((id) => typeof id === 'string' && UUID_RE.test(id))) {
      throw serviceError('invalid_field', `${name} must be an array of subcategory ids`);
    }
    return [...new Set(value)];
  };
  if (receive_subcategory_ids !== undefined) out.receive_subcategory_ids = checkIds('receive_subcategory_ids', receive_subcategory_ids);
  if (give_subcategory_ids !== undefined) out.give_subcategory_ids = checkIds('give_subcategory_ids', give_subcategory_ids);
  if (give_same_as_receive !== undefined) {
    if (typeof give_same_as_receive !== 'boolean') throw serviceError('invalid_field', 'give_same_as_receive must be a boolean');
    out.give_same_as_receive = give_same_as_receive;
  }
  if (give_category_slugs !== undefined) {
    if (!Array.isArray(give_category_slugs) || !give_category_slugs.every((c) => GIFT_CATEGORIES.includes(c))) {
      throw serviceError('invalid_field', `give_category_slugs must be an array of: ${GIFT_CATEGORIES.join(', ')}`);
    }
    out.give_category_slugs = [...new Set(give_category_slugs)];
  }
  return out;
}

function shapeOnboarding(data) {
  return {
    status: data?.onboarding_status ?? null,
    step: data?.onboarding_step ?? 1,
    completed_at: data?.onboarding_completed_at ?? null,
    preferences: shapePreferences(data),
  };
}

async function readOnboardingRow(customerId) {
  const { data, error } = await supabaseAdmin
    .from('lg_customer_preferences')
    .select('*, preferred_city:cities(id, name, coordinates)')
    .eq('customer_id', customerId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getOnboardingState(customerId) {
  return shapeOnboarding(await readOnboardingRow(customerId));
}

/**
 * Called once, right after a NEW account verifies its email. Idempotent: it
 * only ever moves "never started" -> 'pending'. A customer who already
 * completed or skipped (or an existing customer with a preferences row but no
 * onboarding status) is left exactly as they are, so clicking an old
 * verification link can never re-open onboarding.
 */
export async function startOnboarding(customerId) {
  const row = await readOnboardingRow(customerId);
  if (row?.onboarding_status) return shapeOnboarding(row);
  if (row) {
    // An existing preferences row without a status = an existing customer who set preferences themselves.
    return shapeOnboarding(row);
  }
  const { error } = await supabaseAdmin.from('lg_customer_preferences').insert({ customer_id: customerId, onboarding_status: 'pending', onboarding_step: 1 });
  if (error && error.code !== '23505') throw error;
  return getOnboardingState(customerId);
}

/** Saves the current step and any selections made so far (called as the customer moves through the steps). */
export async function saveOnboardingProgress(customerId, { step, category_slugs, ...interest } = {}) {
  const row = await readOnboardingRow(customerId);
  if (row?.onboarding_status !== 'pending') throw serviceError('not_pending', 'Onboarding is not in progress');

  const updates = { customer_id: customerId, ...validateInterestFields(interest) };
  if (step !== undefined) {
    if (!Number.isInteger(step) || step < 1 || step > 3) throw serviceError('invalid_field', 'step must be 1, 2 or 3');
    updates.onboarding_step = step;
  }
  if (category_slugs !== undefined) {
    if (!Array.isArray(category_slugs) || !category_slugs.every((c) => GIFT_CATEGORIES.includes(c))) {
      throw serviceError('invalid_field', `category_slugs must be an array of: ${GIFT_CATEGORIES.join(', ')}`);
    }
    updates.category_slugs = [...new Set(category_slugs)];
  }
  const { error } = await supabaseAdmin.from('lg_customer_preferences').upsert(updates, { onConflict: 'customer_id' });
  if (error) throw error;
  return getOnboardingState(customerId);
}

/**
 * Finishing: "same as receiving" (the default) mirrors what they like to
 * receive into what they like to give, so Give can use it straight away.
 */
export async function completeOnboarding(customerId) {
  const row = await readOnboardingRow(customerId);
  if (!row?.onboarding_status) throw serviceError('not_started', 'Onboarding was never started');
  if (row.onboarding_status !== 'pending') return shapeOnboarding(row); // already finished - idempotent

  const updates = { customer_id: customerId, onboarding_status: 'completed', onboarding_step: 3, onboarding_completed_at: new Date().toISOString() };
  if (row.give_same_as_receive !== false) {
    updates.give_category_slugs = row.category_slugs ?? [];
    updates.give_subcategory_ids = row.receive_subcategory_ids ?? [];
  }
  const { error } = await supabaseAdmin.from('lg_customer_preferences').upsert(updates, { onConflict: 'customer_id' });
  if (error) throw error;
  return getOnboardingState(customerId);
}

/** Skipping keeps whatever was already picked, and never shows onboarding again. */
export async function skipOnboarding(customerId) {
  const row = await readOnboardingRow(customerId);
  if (!row?.onboarding_status) throw serviceError('not_started', 'Onboarding was never started');
  if (row.onboarding_status !== 'pending') return shapeOnboarding(row);
  const { error } = await supabaseAdmin
    .from('lg_customer_preferences')
    .upsert({ customer_id: customerId, onboarding_status: 'skipped', onboarding_completed_at: new Date().toISOString() }, { onConflict: 'customer_id' });
  if (error) throw error;
  return getOnboardingState(customerId);
}
