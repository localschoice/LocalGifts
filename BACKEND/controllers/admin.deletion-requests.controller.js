/**
 * controllers/admin.deletion-requests.controller.js
 *
 * Serves both deletion-request kinds through one set of routes — the list
 * merges customer account requests and Business OS location requests
 * (deletion-requests.service.js); approve/reject dispatch to the matching
 * service based on `kind` (sent by the admin UI, since it already knows
 * which kind a given row is from the list response).
 */

import { getCombinedDeletionRequestsList } from '../services/deletion-requests.service.js';
import {
  approveDeletionRequest as approveAccountDeletionRequest,
  rejectDeletionRequest as rejectAccountDeletionRequest,
} from '../services/account-deletion.service.js';
import {
  approveLocationDeletionRequest,
  rejectLocationDeletionRequest,
} from '../services/location-deletion.service.js';

function resolveKind(req) {
  return req.query.kind === 'location' || req.body?.kind === 'location' ? 'location' : 'account';
}

export async function listDeletionRequests(req, res) {
  try {
    const { status, page } = req.query;
    const result = await getCombinedDeletionRequestsList({
      status,
      page: Math.max(1, parseInt(page) || 1),
    });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[admin.deletion-requests] listDeletionRequests error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function approveDeletionRequest(req, res) {
  try {
    const { id } = req.params;
    const kind = resolveKind(req);

    const result = kind === 'location'
      ? await approveLocationDeletionRequest(id, req.admin.sub)
      : await approveAccountDeletionRequest(id, req.admin.sub);

    if (result.error === 'not_found')        return res.status(404).json({ error: 'not_found', message: 'Deletion request not found' });
    if (result.error === 'already_resolved') return res.status(409).json({ error: 'already_resolved', message: 'This request has already been resolved' });
    if (result.error === 'active_orders_exist') {
      return res.status(409).json({
        error: 'active_orders_exist',
        message: `This location still has ${result.activeOrdersCount} active order(s) — ask the vendor to resolve them before approving removal.`,
      });
    }

    return res.status(200).json({ message: 'Deletion request approved' });
  } catch (err) {
    console.error('[admin.deletion-requests] approveDeletionRequest error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function rejectDeletionRequest(req, res) {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const kind = resolveKind(req);

    const result = kind === 'location'
      ? await rejectLocationDeletionRequest(id, req.admin.sub, reason)
      : await rejectAccountDeletionRequest(id, req.admin.sub, reason);

    if (result.error === 'not_found')        return res.status(404).json({ error: 'not_found', message: 'Deletion request not found' });
    if (result.error === 'already_resolved') return res.status(409).json({ error: 'already_resolved', message: 'This request has already been resolved' });

    return res.status(200).json({ message: 'Deletion request rejected' });
  } catch (err) {
    console.error('[admin.deletion-requests] rejectDeletionRequest error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
