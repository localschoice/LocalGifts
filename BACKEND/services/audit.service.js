/**
 * services/audit.service.js
 *
 * Audit Logging (Phase 2, TASK 4) — the single insert path into
 * `audit_events`, used by every protected mutation across the codebase.
 * See db/migrations/122_audit_events.sql for the schema and immutability
 * design, constants/auditEvents.js for the action/actor/entity vocabulary.
 *
 * Deliberately NOT services/activity.service.js's createActivity() pattern
 * — that function is fire-and-forget by design for a customer-facing
 * notification feed, where a missed "your gift was delivered" toast is a
 * minor UX gap. An audit trail existing specifically so a failure can be
 * *investigated later* must not have the same blind spot: if the write
 * itself silently failed, there is nothing left to investigate.
 *
 * Failure-handling decision (asked for explicitly by the task, stated
 * here rather than left implicit): a failed audit insert is logged loudly
 * (console.error, with the full event payload so it isn't just a stack
 * trace with no context) but does NOT throw — the caller's real mutation
 * (the gift got published, the team member's role changed, the capability
 * toggled) is not rolled back or blocked by an audit-write failure.
 * Reasoning:
 *   1. The spec's AUD-01 acceptance test asserts the AuditEvent exists
 *      after the action — it does not say the action must be prevented if
 *      the audit write fails. Nothing in §5/§11/§14.6 asks for
 *      transactional coupling between the two.
 *   2. Coupling a compliance/audit-logging concern's uptime to core
 *      business functionality's uptime is a well-known anti-pattern —
 *      it means an outage in the audit pipeline (a Postgres blip, a
 *      transient network error) becomes an outage in gift publishing,
 *      team management, and billing, which is a worse failure mode than
 *      "this one action didn't get logged, and we found out from a loud
 *      error log."
 *   3. Unlike a financial ledger (where losing a transaction record is
 *      itself the harm), the *action being audited* already has its own
 *      durable record elsewhere (the gift row, the team member row, the
 *      subscription row) — audit_events is a secondary, compliance-layer
 *      record of *who and when*, not the only copy of *what happened*.
 * The trade-off this accepts: a rare audit gap is possible if the insert
 * fails, and closing that gap relies on someone noticing the console.error
 * (or a future log-monitoring alert on it) rather than a hard failure the
 * caller can't miss. Revisit if this table needs to satisfy a stricter
 * compliance regime later — the fix would be making this function's
 * caller-facing contract throw instead, which is a one-line change here.
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { AUDIT_ACTION_KEYS, ACTOR_TYPE_KEYS } from '../constants/auditEvents.js';

/**
 * @param {object} opts
 * @param {string} opts.partnerId - the business this event belongs to
 * @param {string} opts.entityType - one of constants/auditEvents.js:ENTITY_TYPE
 * @param {string} opts.entityId - the specific gift/team-member/subscription/etc. id
 * @param {string} opts.action - one of constants/auditEvents.js:AUDIT_ACTION
 * @param {string|null} opts.actorId - profiles.id (business user) or admin_users.id; null only for 'system' actor_type
 * @param {string} opts.actorType - one of constants/auditEvents.js:ACTOR_TYPE
 * @param {string} [opts.reason] - human-entered reason, if the caller has one
 * @param {object} [opts.metadata] - before/after snapshot or other context
 * @returns {Promise<object|null>} the inserted row, or null if the insert failed (logged loudly, never thrown)
 */
export async function logAuditEvent({ partnerId, entityType, entityId, action, actorId, actorType, reason, metadata }) {
  if (!AUDIT_ACTION_KEYS.includes(action)) {
    console.error('[audit] Unknown action — event NOT recorded:', action, { partnerId, entityType, entityId });
    return null;
  }
  if (!ACTOR_TYPE_KEYS.includes(actorType)) {
    console.error('[audit] Unknown actor_type — event NOT recorded:', actorType, { partnerId, entityType, entityId, action });
    return null;
  }
  if (!actorId && actorType !== 'system') {
    // Not a hard rule at the DB level (actor_id has no NOT NULL) — but a
    // non-system actor with no id is almost certainly a bug at the call
    // site, worth surfacing loudly rather than silently accepting.
    console.error('[audit] Missing actorId for non-system actor_type — recording anyway, but this looks like a caller bug:', { partnerId, entityType, entityId, action, actorType });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('audit_events')
      .insert({
        partner_id: partnerId,
        entity_type: entityType,
        entity_id: entityId,
        action,
        actor_id: actorId ?? null,
        actor_type: actorType,
        reason: reason ?? null,
        metadata: metadata ?? {},
      })
      .select()
      .single();

    if (error) {
      console.error('[audit] FAILED TO RECORD AUDIT EVENT (mutation was NOT blocked by this):', error.message, {
        partnerId, entityType, entityId, action, actorId, actorType, reason, metadata,
      });
      return null;
    }
    return data;
  } catch (err) {
    console.error('[audit] FAILED TO RECORD AUDIT EVENT — unexpected error (mutation was NOT blocked by this):', err.message, {
      partnerId, entityType, entityId, action, actorId, actorType, reason, metadata,
    });
    return null;
  }
}

/**
 * Paginated, filterable read for the admin endpoint — newest first.
 */
export async function listAuditEvents(partnerId, { entityType, action, from, to, page = 1, limit = 20 } = {}) {
  const offset = (page - 1) * limit;

  let query = supabaseAdmin
    .from('audit_events')
    .select('*', { count: 'exact' })
    .eq('partner_id', partnerId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (entityType) query = query.eq('entity_type', entityType);
  if (action) query = query.eq('action', action);
  if (from) query = query.gte('created_at', from);
  if (to) query = query.lte('created_at', to);

  const { data, error, count } = await query;
  if (error) throw error;

  return { events: data ?? [], page, limit, total: count ?? 0 };
}
