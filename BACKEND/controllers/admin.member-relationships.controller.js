/**
 * controllers/admin.member-relationships.controller.js
 *
 * Admin Member x Location Rank + Engagement management (Module D) — all
 * routes require requireAdmin middleware.
 *
 * Endpoints:
 *   GET   /api/admin/member-relationships        → listMemberRelationships
 *   GET   /api/admin/member-relationships/:id     → getMemberRelationshipDetail
 *   PATCH /api/admin/member-relationships/:id/rank → updateMemberRelationshipRank
 */

import {
  getAdminMemberRelationships,
  getAdminMemberRelationshipById,
  updateAdminMemberRelationshipRank,
} from '../services/admin.member-relationships.service.js';

// ─── GET /api/admin/member-relationships ──────────────────────────────────

/**
 * Query params (all optional):
 *   location_id: uuid
 *   rank:        new | visited | returned | regular | top_local
 *   engagement:  low | mid | high
 *   search:      partial match on member name/email/id
 *   page:        int (default 1)
 *   limit:       int (default 20, max 100)
 */
export async function listMemberRelationships(req, res) {
  try {
    const { location_id, rank, engagement, search, page = 1, limit = 20 } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

    const result = await getAdminMemberRelationships({
      location_id: location_id || undefined,
      rank: rank || undefined,
      engagement: engagement || undefined,
      search: search || undefined,
      page: pageNum,
      limit: limitNum,
    });

    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.member-relationships.controller] listMemberRelationships error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/admin/member-relationships/:id ──────────────────────────────

export async function getMemberRelationshipDetail(req, res) {
  try {
    const { id } = req.params;

    const relationship = await getAdminMemberRelationshipById(id);
    if (!relationship) {
      return res.status(404).json({ error: 'Member relationship not found' });
    }

    return res.status(200).json(relationship);
  } catch (err) {
    console.error('[admin.member-relationships.controller] getMemberRelationshipDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PATCH /api/admin/member-relationships/:id/rank ───────────────────────

export async function updateMemberRelationshipRank(req, res) {
  try {
    const { id } = req.params;
    const { rank, reason } = req.body;

    if (!reason?.trim()) {
      return res.status(400).json({ error: 'reason is required' });
    }

    const updated = await updateAdminMemberRelationshipRank(id, {
      rank,
      reason,
      adminId: req.admin?.sub ?? null,
      adminEmail: req.admin?.email ?? null,
    });

    if (!updated) {
      return res.status(404).json({ error: 'Member relationship not found' });
    }

    return res.status(200).json(updated);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('[admin.member-relationships.controller] updateMemberRelationshipRank error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
