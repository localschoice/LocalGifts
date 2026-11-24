/**
 * controllers/business.capabilities.controller.js
 *
 * Business OS read-only view of the caller's own Business Capabilities
 * (Phase 2, TASK 2) — lets the frontend know what to show/hide/grey out
 * (e.g. hide the Localgifts nav item entirely if gifts=false) without
 * needing an admin-only endpoint. Mounted under requirePartnerAuth only —
 * every authenticated business member (owner, manager, or staff) can see
 * their own business's capabilities; only admin can change them
 * (controllers/admin.capabilities.controller.js).
 */

import { getPartnerCapabilities } from '../services/business.capabilities.service.js';

// ─── GET /api/business/capabilities ────────────────────────────────────────

export async function getMyCapabilities(req, res) {
  try {
    const capabilities = await getPartnerCapabilities(req.partner.partnerId);
    return res.status(200).json({ capabilities });
  } catch (err) {
    console.error('[business.capabilities] getMyCapabilities error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
