/**
 * Every Gifts-area endpoint sits behind THREE independent 403 gates
 * (`requireGiftsCapability`, `requireActiveSubscription`,
 * `requirePartnerPermission('lg_gifts')`) — each with its own real error
 * `code`, confirmed directly against the middleware source, not guessed:
 *   - `capability_disabled`  — BACKEND/middleware/requireBusinessCapability.js
 *   - `subscription_inactive` — BACKEND/middleware/requireActiveSubscription.js
 *   - `forbidden`             — BACKEND/middleware/requirePartnerPermission.js
 * A merchant without an active subscription needs a different message
 * than one without the `gifts` capability or without the `lg_gifts`
 * permission — this is the one place that mapping lives.
 */
export function describeGiftsGateError(error) {
  const status = error?.response?.status;
  const code = error?.response?.data?.error;

  if (status === 403 && code === 'capability_disabled') {
    return "Your business doesn't have access to Localgifts. Contact support to enable it.";
  }
  if (status === 403 && code === 'subscription_inactive') {
    return 'Your Localgifts subscription is not active. Select a plan to continue.';
  }
  if (status === 403 && code === 'forbidden') {
    // Generic on purpose — `requirePartnerPermission('<pageKey>')` returns
    // this exact code/message for EVERY page it gates (profile, team,
    // finance, lg_gifts, lg_redeem, ...), not just Gifts. The old
    // hardcoded "...manage gifts for this business" wording was wrong and
    // confusing when GateErrorNotice was reused on non-Gifts pages (e.g.
    // more/profile) — found via a direct user report.
    return "You don't have permission to access this section for this business.";
  }
  if (status === 404) {
    return 'Not found.';
  }
  return error?.response?.data?.message || error?.response?.data?.error || 'Something went wrong. Please try again.';
}

/**
 * Sales area (TASK 13) — errors real to `salesApi.correctDelivery`/
 * `salesApi.refund`, confirmed against the actual backend codes:
 *   - `owner_or_manager_only` (403) — business.lg.sales.controller.js's
 *     inline role check (rule 38). The UI should already hide the action
 *     for Staff (see useSession's role), but the backend's 403 is the real
 *     backstop either way.
 *   - `refund_not_permitted` (403) — business.lg.refund.controller.js
 *     (Task 7) — Manager without refund_permission, or Staff.
 *   - `invalid_status` (409) — correction attempted on a non-
 *     DELIVERY_CORRECTABLE_STATUSES instance.
 *   - `invalid_transition` (409) — refund attempted on a non-
 *     REFUND_ELIGIBLE_STATUSES instance (should be rare in the UI, since
 *     the refund action is only shown when `refund_eligible` is true, but
 *     the backend re-validates fresh regardless).
 *   - `delivery_failed` (502) — the correction/resend itself reached
 *     Resend and the send failed; the instance's own state still updated
 *     (see BACKEND/services/lg.delivery.service.js:correctDelivery) so
 *     this isn't a "nothing happened" error — surfaced as-is.
 *   - `not_found` / `location_not_found` (404) — cross-business/ownership
 *     mismatch, or a genuinely missing instance.
 */
export function describeSalesActionError(error, t = (_key, fallback) => fallback) {
  const status = error?.response?.status;
  const code = error?.response?.data?.error;

  // W02: only these fixed sentences reach the screen. A backend `message` is English and written for logs.
  if (status === 403 && code === 'owner_or_manager_only') return t('sales.error.ownerOrManager', 'Only an Owner or Manager can correct gift delivery.');
  if (status === 403 && code === 'refund_not_permitted') return t('sales.error.refundNotPermitted', "You don't have permission to issue refunds for this business.");
  if (status === 409 && code === 'invalid_status') return t('sales.error.invalidStatus', 'This Gift can no longer be sent again.');
  if (status === 409 && code === 'refund_locked') return t('sales.error.refundLocked', 'This Gift has a refund in progress, so it cannot be sent again.');
  if (status === 409 && code === 'invalid_transition') return t('sales.error.invalidTransition', 'This Gift can no longer be refunded. Refresh the page to see its current status.');
  if (code === 'invalid_amount') return t('sales.error.invalidAmount', 'This amount cannot be refunded.');
  if (code === 'reason_required') return t('sales.refund.reasonRequired', 'Please enter a reason for this refund.');
  if (code === 'payment_provider_error') return t('sales.error.paymentProvider', 'The refund could not be processed. The Gift stays blocked until this is resolved.');
  if (status === 502 && code === 'delivery_failed') return t('sales.error.deliveryFailed', 'The email could not be sent. Please try again.');
  if (code === 'no_recipient') return t('sales.error.noRecipient', 'This Gift has no recipient to send it to.');
  if (status === 404) return t('sales.saleNotFound', 'Sale not found.');
  return t('sales.error.generic', 'Something went wrong. Please try again.');
}

/** A Sale Detail that could not load. Same gates as describeGiftsGateError, in the interface language. */
export function describeSaleLoadError(error, t) {
  const status = error?.response?.status;
  const code = error?.response?.data?.error;
  if (status === 404) return t('sales.saleNotFound', 'Sale not found.');
  if (status === 403 && code === 'capability_disabled') return t('sales.error.capability', "Your business doesn't have access to Localgifts. Contact support to enable it.");
  if (status === 403 && code === 'subscription_inactive') return t('sales.error.subscription', 'Your Localgifts subscription is not active. Select a plan to continue.');
  if (status === 403) return t('sales.error.forbidden', "You don't have permission to view this sale.");
  return t('sales.error.generic', 'Something went wrong. Please try again.');
}
