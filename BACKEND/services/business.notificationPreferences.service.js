/**
 * services/business.notificationPreferences.service.js
 *
 * Notification Preferences (Phase 3, TASK 8) — storage + read/update for
 * the merchant's four notification toggles (sale_paid, gift_redeemed,
 * delivery_failed, weekly_summary) plus locale/timezone, and the shared
 * `shouldNotify`/`resolveRecipient` helpers the three real trigger points
 * (lg.webhook.service.js, lg.scan.service.js, lg.webhook.service.js's
 * markGiftInstanceDeliveryFailed) call before sending.
 *
 * ─── Open question resolved: who receives the email? ───────────────────
 * The spec's §9 destination is a single per-business screen (not
 * per-staff-member), and §5's BusinessUser data contract has no
 * per-member notification-preference field — both point to preferences
 * being business-scoped, which is why this table is keyed on partner_id,
 * not partner_member_id. But an email needs an actual recipient address,
 * and the spec doesn't say who that is.
 *
 * Resolved: send to the OWNER's email only (`partners.email`) — the
 * simplest interpretation, and the one that matches this table's own
 * business-level framing (one set of preferences, one recipient, same
 * "who owns this" boundary Task 3 already established for billing).
 * `partner_members` DOES store a per-member `email` column, so "Owner +
 * every active Manager" is buildable later without a schema change if a
 * future task decides otherwise — but that's a genuine, unresolved
 * ambiguity being flagged here, not silently assumed. This default was
 * explicitly suggested in the task brief; documented here so it isn't
 * mistaken for a settled spec answer.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { NOTIFICATION_PREFERENCE_FIELDS, SUPPORTED_NOTIFICATION_LOCALES } from '../constants/lgNotifications.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

/**
 * Returns the partner's preference row, creating a default one on first
 * read (per the brief — no explicit initialization step required). Every
 * column defaults per the migration (all four toggles `true`, locale
 * 'nl', timezone 'Europe/Amsterdam').
 */
export async function getOrCreatePreferences(partnerId) {
  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from('lg_notification_preferences')
    .select('*')
    .eq('partner_id', partnerId)
    .maybeSingle();
  if (fetchErr) throw fetchErr;
  if (existing) return existing;

  const { data: created, error: insertErr } = await supabaseAdmin
    .from('lg_notification_preferences')
    .insert({ partner_id: partnerId })
    .select('*')
    .single();
  // A concurrent first-read racing this insert hits the PRIMARY KEY
  // constraint — re-read rather than treat as a real error, same
  // read-after-conflict pattern as an upsert.
  if (insertErr) {
    if (insertErr.code === '23505') {
      const { data: retried, error: retryErr } = await supabaseAdmin
        .from('lg_notification_preferences')
        .select('*')
        .eq('partner_id', partnerId)
        .single();
      if (retryErr) throw retryErr;
      return retried;
    }
    throw insertErr;
  }
  return created;
}

/**
 * Partial update — only the fields present in `payload` are changed.
 * Owner-only, enforced by the controller (see business.notificationPreferences.controller.js's
 * doc comment for the role-gating reasoning).
 */
export async function updatePreferences(partnerId, payload) {
  const update = { updated_at: new Date().toISOString() };

  for (const field of NOTIFICATION_PREFERENCE_FIELDS) {
    if (field in payload) {
      if (typeof payload[field] !== 'boolean') {
        throw serviceError('invalid_field', `${field} must be a boolean`, 400);
      }
      update[field] = payload[field];
    }
  }

  // Client doc "LG - Review" point 4 — `partners.locale` (migration 160)
  // is now the ONE real account-level business language; this table's own
  // `locale` column is kept in sync (not dropped — other real email-
  // preference columns here remain, and some older rows/queries may still
  // read it) but is no longer independently authoritative. Writing both
  // from this one endpoint means Settings still has exactly one "Language"
  // control, it just now updates the real canonical column too.
  let localeUpdate = null;
  if ('locale' in payload) {
    if (!SUPPORTED_NOTIFICATION_LOCALES.includes(payload.locale)) {
      throw serviceError('invalid_locale', `locale must be one of: ${SUPPORTED_NOTIFICATION_LOCALES.join(', ')}`, 400);
    }
    update.locale = payload.locale;
    localeUpdate = payload.locale;
  }

  if ('timezone' in payload) {
    if (typeof payload.timezone !== 'string' || !payload.timezone.trim()) {
      throw serviceError('invalid_timezone', 'timezone must be a non-empty string', 400);
    }
    update.timezone = payload.timezone.trim();
  }

  // Ensure a row exists first (same "create on first touch" convention as
  // the read side) so an update on a business that's never read its
  // preferences yet doesn't silently no-op against a missing row.
  await getOrCreatePreferences(partnerId);

  const { data, error } = await supabaseAdmin
    .from('lg_notification_preferences')
    .update(update)
    .eq('partner_id', partnerId)
    .select('*')
    .single();
  if (error) throw error;

  if (localeUpdate) {
    const { error: partnerLocaleErr } = await supabaseAdmin
      .from('partners')
      .update({ locale: localeUpdate })
      .eq('id', partnerId);
    if (partnerLocaleErr) throw partnerLocaleErr;
  }

  return data;
}

/**
 * Checks whether a given event's toggle is enabled for a partner. Never
 * throws — a lookup failure (e.g. a genuinely missing row that
 * getOrCreatePreferences should have prevented, or a transient DB error)
 * is treated as "don't send" rather than surfaced, since a notification
 * is never allowed to block or crash the underlying business operation
 * calling this (see the three trigger points' own doc comments — same
 * "log loudly, don't throw" posture as audit.service.js, Task 4).
 */
export async function shouldNotify(partnerId, eventField) {
  if (!partnerId) return false;
  try {
    const prefs = await getOrCreatePreferences(partnerId);
    return prefs[eventField] === true;
  } catch (err) {
    console.error(`[notificationPreferences] shouldNotify(${eventField}) lookup failed for partner ${partnerId} (treated as "don't send"):`, err.message);
    return false;
  }
}

/**
 * Resolves the email/name/locale to notify for a partner — Owner's email
 * only (see this file's doc comment above for the reasoning). Returns
 * null if the partner or its owner profile can't be resolved (never
 * throws — same posture as shouldNotify).
 */
export async function resolveRecipient(partnerId) {
  if (!partnerId) return null;
  try {
    // Client doc "LG - Review" point 4 — `partners.locale` (migration 160)
    // is now the real account-level business language; read directly from
    // there rather than this table's own `locale` column (kept in sync by
    // updatePreferences, but no longer the independent source of truth).
    const { data: partner } = await supabaseAdmin.from('partners').select('email, name, locale').eq('id', partnerId).maybeSingle();
    if (!partner?.email) return null;
    return { to: partner.email, ownerName: partner.name ?? 'there', locale: partner.locale ?? 'en' };
  } catch (err) {
    console.error(`[notificationPreferences] resolveRecipient failed for partner ${partnerId} (treated as "no recipient"):`, err.message);
    return null;
  }
}
