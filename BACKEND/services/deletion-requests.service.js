/**
 * services/deletion-requests.service.js
 *
 * Merges the two independent deletion-request flows — customer account
 * deletion (account-deletion.service.js) and Business OS location removal
 * (location-deletion.service.js) — into one feed for the admin panel's
 * single Deletion Requests page. Each row carries a `kind` field
 * ('account' | 'location') the admin UI uses to render the right detail
 * view and to tell approve/reject which underlying service to call.
 *
 * Both source tables are low-volume admin-review data, not user-facing
 * traffic, so this merges everything in memory rather than pushing a
 * union across two differently-shaped tables down into SQL.
 */

import { listAccountDeletionRequests } from './account-deletion.service.js';
import { listLocationDeletionRequests } from './location-deletion.service.js';

export async function getCombinedDeletionRequestsList({ status, page = 1, limit = 20 } = {}) {
  const [accountRows, locationRows] = await Promise.all([
    listAccountDeletionRequests({ status }),
    listLocationDeletionRequests({ status }),
  ]);

  const merged = [...accountRows, ...locationRows].sort(
    (a, b) => new Date(b.requested_at) - new Date(a.requested_at)
  );

  const offset = (page - 1) * limit;

  return {
    data: merged.slice(offset, offset + limit),
    total: merged.length,
    page,
    limit,
  };
}
