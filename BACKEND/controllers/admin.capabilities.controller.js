/**
 * controllers/admin.capabilities.controller.js
 *
 * Admin management of the Business Capabilities System (Phase 2, TASK 2) —
 * all routes require requireAdmin. Mounted in routes/admin.js under
 * /api/admin/partners/:id/capabilities.
 */

import { getPartnerCapabilities, setPartnerCapability, partnerExists } from '../services/business.capabilities.service.js';
import { isValidCapability } from '../constants/businessCapabilities.js';

// ─── GET /api/admin/partners/:id/capabilities ──────────────────────────────

export async function getCapabilities(req, res) {
  try {
    const { id } = req.params;
    if (!(await partnerExists(id))) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    const capabilities = await getPartnerCapabilities(id);
    return res.status(200).json({ partner_id: id, capabilities });
  } catch (err) {
    console.error('[admin.capabilities] getCapabilities error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PATCH /api/admin/partners/:id/capabilities/:capability ───────────────

export async function updateCapability(req, res) {
  try {
    const { id, capability } = req.params;
    const { enabled } = req.body;

    if (!isValidCapability(capability)) {
      return res.status(400).json({ error: `Unknown capability: ${capability}` });
    }
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ error: '`enabled` must be a boolean' });
    }
    if (!(await partnerExists(id))) {
      return res.status(404).json({ error: 'Partner not found' });
    }

    const result = await setPartnerCapability(id, capability, enabled, req.admin?.sub ?? null);
    console.log(`[admin] Business capability changed | partner=${id} | ${capability}=${enabled} | by admin: ${req.admin?.email ?? 'unknown'}`);
    return res.status(200).json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[admin.capabilities] updateCapability error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
