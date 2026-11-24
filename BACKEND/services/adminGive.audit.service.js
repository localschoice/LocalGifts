/**
 * services/adminGive.audit.service.js
 *
 * Give Admin (track 02) — TASK 1. The single insert path into
 * `give_admin_audit_events` (migration 139) — the platform-wide (no
 * `partner_id`) counterpart to `services/audit.service.js`'s
 * `logAuditEvent()`. See that migration's own header comment for exactly
 * why this needed a separate table rather than reusing `audit_events`.
 *
 * Same failure-handling contract as `audit.service.js:logAuditEvent()`,
 * for the identical reasons that file's own header comment already lays
 * out in full (not re-derived here): log loudly on failure, never throw —
 * an audit-write outage must not become a taxonomy-mutation outage. See
 * `audit.service.js`'s header for the full reasoning; this function is
 * intentionally the same shape minus `partnerId`/`actorType` (this table
 * has neither column — every actor here is a real admin, no system-actor
 * case exists yet, per the migration's own comment on `actor_id NOT NULL`).
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { PLATFORM_AUDIT_ACTION_KEYS } from '../constants/platformAuditEvents.js';

/**
 * @param {object} opts
 * @param {string} opts.entityType - one of constants/platformAuditEvents.js:PLATFORM_ENTITY_TYPE
 * @param {string} opts.entityId - the specific taxonomy item id
 * @param {string} opts.action - one of constants/platformAuditEvents.js:PLATFORM_AUDIT_ACTION
 * @param {string} opts.actorId - admin_users.id (req.admin.sub) — always required, this table has no system-actor case
 * @param {string} [opts.reason] - human-entered reason, if the caller has one
 * @param {object} [opts.metadata] - before/after snapshot or other context
 * @returns {Promise<object|null>} the inserted row, or null if the insert failed (logged loudly, never thrown)
 */
export async function logGiveAdminAuditEvent({ entityType, entityId, action, actorId, reason, metadata }) {
  if (!PLATFORM_AUDIT_ACTION_KEYS.includes(action)) {
    console.error('[give-admin-audit] Unknown action — event NOT recorded:', action, { entityType, entityId });
    return null;
  }
  if (!actorId) {
    // Unlike audit_events.actor_id, this column is NOT NULL — a missing
    // actorId here is a genuine caller bug, worth being loud about before
    // the insert itself fails on the DB constraint.
    console.error('[give-admin-audit] Missing actorId — event NOT recorded (this table has no system-actor case):', { entityType, entityId, action });
    return null;
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('give_admin_audit_events')
      .insert({
        entity_type: entityType,
        entity_id: entityId,
        action,
        actor_id: actorId,
        reason: reason ?? null,
        metadata: metadata ?? {},
      })
      .select()
      .single();

    if (error) {
      console.error('[give-admin-audit] FAILED TO RECORD AUDIT EVENT (mutation was NOT blocked by this):', error.message, {
        entityType, entityId, action, actorId, reason, metadata,
      });
      return null;
    }
    return data;
  } catch (err) {
    console.error('[give-admin-audit] FAILED TO RECORD AUDIT EVENT — unexpected error (mutation was NOT blocked by this):', err.message, {
      entityType, entityId, action, actorId, reason, metadata,
    });
    return null;
  }
}
