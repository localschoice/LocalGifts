/**
 * controllers/admin.actions.controller.js
 *
 * GET /api/admin/actions -> the unified Action Center work queue.
 */
import { getActionQueue } from '../services/admin.actions.service.js';

export async function getActions(req, res) {
  try {
    return res.status(200).json(await getActionQueue());
  } catch (err) {
    console.error('[admin.actions.controller] getActions error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
