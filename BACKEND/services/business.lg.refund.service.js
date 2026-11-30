/**
 * services/business.lg.refund.service.js
 *
 * Merchant-facing refund (Phase 3, TASK 7) — resolves ownership (this
 * gift instance belongs to a location owned by the requesting partner)
 * then delegates the actual Mollie-call/DB-write/audit-log sequence to
 * services/lg.refund.service.js:executeRefund, shared with the admin path
 * (services/admin.lg.service.js). No duplicated refund logic here.
 *
 * Refund & Resend spec (26 Nov 2026): before anything moves, the server runs the same evaluation Sale Detail showed
 * (services/lg.saleActions.service.js: status matrix, 14-day period, role) and computes the amount from the stored order: the Gift value and
 * the extra payment costs, plus the Gift service fee and the video fee unless that service was delivered (client answer 8, 30 Nov 2026).
 * The business does not choose an amount. When the page showed a
 * different amount than the server now computes (the Reveal got delivered meanwhile, for example), nothing happens and the page refreshes.
 */

import { getInstanceForRefund, executeRefund } from './lg.refund.service.js';
import { readSaleRecords, actionsFor, refusalStatus } from './business.lg.sales.service.js';

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

/**
 * @param {string} instanceId
 * @param {string} locationId - from the route param, the location the caller is acting under; the instance must belong to it
 * @param {string} partnerId - req.partner.partnerId
 * @param {object} actor - { actorId, actorType } — see constants/auditEvents.js
 * @param {string|null} reason - optional (the spec's confirmation has no reason field); kept on the attempt when given
 * @param {object} [opts]
 * @param {{role: string, refundPermission?: boolean}} [opts.viewer] - req.partner's role, for the shared evaluation
 * @param {number|null} [opts.expectedRefundCents] - the amount the confirmation showed
 * @param {Date} [opts.now]
 */
export async function refundInstanceForPartner(instanceId, locationId, partnerId, actor, reason, { viewer = {}, expectedRefundCents = null, now = new Date() } = {}) {
  const instance = await getInstanceForRefund(instanceId);
  if (!instance || instance.location_id !== locationId || instance.location?.partner_id !== partnerId) {
    // Same response whether the instance doesn't exist, belongs to a
    // different location, or that location belongs to a different
    // partner — never confirm to a caller that an instance id exists
    // outside their own business.
    throw serviceError('not_found', 'Gift instance not found', 404);
  }

  const records = await readSaleRecords(instanceId, locationId);
  if (!records) throw serviceError('not_found', 'Gift instance not found', 404);
  const actions = actionsFor(records, viewer, now);
  if (!actions.can_refund) {
    const e = serviceError(actions.refund_unavailable, 'This Gift cannot be refunded.', refusalStatus(actions.refund_unavailable));
    e.reason = actions.refund_unavailable;
    throw e;
  }

  const quote = actions.refund_quote;
  if (expectedRefundCents !== null && expectedRefundCents !== undefined && Number(expectedRefundCents) !== quote.refund_cents) {
    const e = serviceError('amount_changed', 'The refund amount changed. Check it and confirm again.', 409);
    e.quote = quote;
    throw e;
  }

  const updated = await executeRefund(instanceId, {
    actorId: actor.actorId,
    actorType: actor.actorType,
    partnerId,
    reason: reason || null,
    amountCents: quote.gift_value_cents,
    serviceFeeRefundCents: quote.service_fee_refund_cents,
    retainedServiceFeeCents: quote.retained_gift_service_fee_cents,
    videoFeeRefundCents: quote.video_fee_refund_cents,
    retainedVideoFeeCents: quote.retained_video_fee_cents,
    paymentFeeRefundCents: quote.payment_fee_refund_cents,
  });
  return {
    ...updated,
    refund_cents: quote.refund_cents,
    retained_gift_service_fee_cents: quote.retained_gift_service_fee_cents,
    retained_video_fee_cents: quote.retained_video_fee_cents,
  };
}
