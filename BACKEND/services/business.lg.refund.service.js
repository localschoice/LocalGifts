/**
 * services/business.lg.refund.service.js
 *
 * Merchant-facing refund (Phase 3, TASK 7) — resolves ownership (this
 * gift instance belongs to a location owned by the requesting partner)
 * then delegates the actual Mollie-call/DB-write/audit-log sequence to
 * services/lg.refund.service.js:executeRefund, shared with the admin path
 * (services/admin.lg.service.js). No duplicated refund logic here.
 */

import { getInstanceForRefund, executeRefund } from './lg.refund.service.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

/**
 * @param {string} instanceId
 * @param {string} locationId - from the route param, the location the
 *   caller is acting under; the instance must belong to it
 * @param {string} partnerId - req.partner.partnerId
 * @param {object} actor - { actorId, actorType } — see constants/auditEvents.js
 * @param {string} reason - mandatory for the merchant path (spec's Refund entity includes reason; a self-service refund needs a stated justification even though the admin path treats it as optional)
 */
export async function refundInstanceForPartner(instanceId, locationId, partnerId, actor, reason, amountCents = null) {
  const instance = await getInstanceForRefund(instanceId);
  if (!instance || instance.location_id !== locationId || instance.location?.partner_id !== partnerId) {
    // Same response whether the instance doesn't exist, belongs to a
    // different location, or that location belongs to a different
    // partner — never confirm to a caller that an instance id exists
    // outside their own business.
    throw serviceError('not_found', 'Gift instance not found', 404);
  }

  return executeRefund(instanceId, { actorId: actor.actorId, actorType: actor.actorType, partnerId, reason, amountCents });
}
