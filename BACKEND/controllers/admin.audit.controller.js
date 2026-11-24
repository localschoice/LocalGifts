/**
 * controllers/admin.audit.controller.js
 *
 * Admin read-only access to the audit trail (Phase 2, TASK 4) — support/
 * compliance visibility into who-did-what-when for a business. No write
 * endpoint exists — audit_events is insert-only by every code path that
 * writes to it (services/audit.service.js), never edited or deleted
 * through any API.
 */

import { listAuditEvents } from '../services/audit.service.js';
import { partnerExists } from '../services/business.capabilities.service.js';
import { AUDIT_ACTION_KEYS } from '../constants/auditEvents.js';
import { listGlobalAuditLog, getAuditLogOptions } from '../services/admin.auditLog.service.js';

// ─── GET /api/admin/partners/:id/audit-events ──────────────────────────────

export async function getPartnerAuditEvents(req, res) {
  try {
    const { id } = req.params;
    if (!(await partnerExists(id))) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    const { entity_type, action, from, to } = req.query;
    if (action && !AUDIT_ACTION_KEYS.includes(action)) {
      return res.status(400).json({ error: `Unknown action: ${action}` });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));

    const result = await listAuditEvents(id, { entityType: entity_type, action, from, to, page, limit });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.audit] getPartnerAuditEvents error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/audit-log, GET /api/admin/audit-log/options ─────────────
// LocalGifts 1.0 LG Admin: the whole audit trail in one place (every business, plus platform-wide Give Admin actions). Read-only.

export async function getAuditLog(req, res) {
  try {
    const { source, partner_id, q, entity_type, action, actor_type, from, to } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const result = await listGlobalAuditLog({ source, partnerId: partner_id, q, entityType: entity_type, action, actorType: actor_type, from, to, page, limit });
    return res.status(200).json(result);
  } catch (err) {
    if (err.status && err.code) return res.status(err.status).json({ error: err.code, message: err.message });
    console.error('[admin.audit] getAuditLog error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export function getAuditLogFilterOptions(req, res) {
  return res.status(200).json(getAuditLogOptions());
}
