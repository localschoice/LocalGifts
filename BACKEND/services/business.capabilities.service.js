/**
 * services/business.capabilities.service.js
 *
 * Data layer for the Business Capabilities System (Phase 2, TASK 2) —
 * per-partner product access, admin-controlled. See
 * db/migrations/120_business_capabilities.sql for the full design
 * rationale (partner-level scope, "no row = disabled").
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { CAPABILITY_KEYS, CAPABILITY_DEFAULT_ENABLED, isValidCapability } from '../constants/businessCapabilities.js';
import { logAuditEvent } from './audit.service.js';
import { AUDIT_ACTION, ENTITY_TYPE, ACTOR_TYPE } from '../constants/auditEvents.js';

/**
 * Returns the full capability map for a partner — every known capability
 * key present, defaulting to false for any with no row. Never returns a
 * partial object, so callers (admin UI, Business OS "what do I have"
 * screen) don't need to know about the sparse-table storage detail.
 *
 * @param {string} partnerId
 * @returns {Promise<Record<string, boolean>>}
 */
export async function getPartnerCapabilities(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('business_capabilities')
    .select('capability, enabled')
    .eq('partner_id', partnerId);

  if (error) throw error;

  const map = Object.fromEntries(CAPABILITY_KEYS.map((key) => [key, CAPABILITY_DEFAULT_ENABLED]));
  for (const row of data ?? []) {
    map[row.capability] = row.enabled;
  }
  return map;
}

/**
 * Cheap single-capability check, for the requireBusinessCapability
 * middleware — avoids fetching all six keys just to test one.
 *
 * @returns {Promise<boolean>}
 */
export async function hasCapability(partnerId, capability) {
  const { data, error } = await supabaseAdmin
    .from('business_capabilities')
    .select('enabled')
    .eq('partner_id', partnerId)
    .eq('capability', capability)
    .maybeSingle();

  if (error) throw error;
  return data?.enabled ?? CAPABILITY_DEFAULT_ENABLED;
}

/**
 * Admin-only: enable/disable one capability for a partner. Upserts — a
 * partner with no prior row for this capability gets one created.
 *
 * @param {string} partnerId
 * @param {string} capability - one of CAPABILITY_KEYS
 * @param {boolean} enabled
 * @param {string|null} adminId - admin_users.id of the caller (req.admin.sub), for the audit trail
 * @returns {Promise<{ capability: string, enabled: boolean, enabled_at: string|null }>}
 */
export async function setPartnerCapability(partnerId, capability, enabled, adminId) {
  if (!isValidCapability(capability)) {
    const err = new Error(`Unknown capability: ${capability}`);
    err.code = 'invalid_capability';
    err.status = 400;
    throw err;
  }

  // Audit Logging (Phase 2, TASK 4) — read the prior value first for a real
  // before/after snapshot. "No row = disabled" (see module doc comment),
  // so a missing row means `before: false`, same resolution
  // getPartnerCapabilities/hasCapability already use.
  const { data: priorRow } = await supabaseAdmin
    .from('business_capabilities')
    .select('enabled')
    .eq('partner_id', partnerId)
    .eq('capability', capability)
    .maybeSingle();
  const before = priorRow?.enabled ?? CAPABILITY_DEFAULT_ENABLED;

  const now = new Date().toISOString();

  const { data, error } = await supabaseAdmin
    .from('business_capabilities')
    .upsert(
      {
        partner_id: partnerId,
        capability,
        enabled,
        enabled_at: enabled ? now : null, // cleared on disable — enabled_at always reflects the current on-period's start, not history
        enabled_by: adminId ?? null,
        updated_at: now,
      },
      { onConflict: 'partner_id,capability' }
    )
    .select('id, capability, enabled, enabled_at')
    .single();

  if (error) throw error;

  // This is a genuinely separate, additive record from the row's own
  // enabled_by/enabled_at columns above (Task 2's "last change" view) —
  // audit_events preserves every change ever made, not just the latest.
  // See db/migrations/122_audit_events.sql and this task's own notes for
  // why both are kept.
  await logAuditEvent({
    partnerId,
    entityType: ENTITY_TYPE.CAPABILITY,
    entityId: data.id,
    action: AUDIT_ACTION.CAPABILITY_CHANGED,
    actorId: adminId ?? null,
    actorType: ACTOR_TYPE.ADMIN,
    metadata: { capability, before, after: enabled },
  });

  const { id, ...rest } = data;
  return rest;
}

/**
 * Confirms a partner exists before an admin sets/reads its capabilities —
 * same ownership-check convention every admin.*.service.js in this codebase
 * follows before writing.
 */
export async function partnerExists(partnerId) {
  const { data, error } = await supabaseAdmin
    .from('partners')
    .select('id')
    .eq('id', partnerId)
    .maybeSingle();

  if (error) throw error;
  return !!data;
}
