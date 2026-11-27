/**
 * constants/idempotency.js
 *
 * Idempotency Keys (Phase 2, TASK 5) — command vocabulary for
 * `idempotent_requests`. Matches the source spec PDF §14.1's command
 * table names where a real, distinct code path exists in this codebase
 * today; see db/migrations/123_idempotent_requests.sql for the full
 * mechanism this scopes.
 *
 * Spec commands NOT represented here, and why:
 *   - `resume_gift` — no separate endpoint/code path exists. Resuming a
 *     paused gift reuses the exact same POST .../publish route and
 *     `setGiftStatus` function as `publish_gift` (see
 *     business.lg.controller.js:publishGift, which is bound to both the
 *     draft→published AND paused→published transitions) — so it's the
 *     same idempotent command, not a second one, and gets the same
 *     PUBLISH_GIFT key.
 *   - `end_gift` — no "ended" gift-status transition exists yet in
 *     `business.lg.service.js`'s `ALLOWED_STATUS_TRANSITIONS` (confirmed
 *     during TASK 4's audit-logging work, same finding applies here). Not
 *     applicable until that feature is built.
 *   - `correct_delivery` — WAS excluded here with the note "no delivery-
 *     correction feature exists yet (Phase 3 item)". That's no longer true:
 *     Phase 4 TASK 12 built a real correct-delivery endpoint
 *     (POST .../lg/sales/:instanceId/correct-delivery). Revisited per that
 *     task's own brief and now INCLUDED below as CORRECT_DELIVERY — a
 *     correction is a real mutation (changes gift_instances.recipient_email,
 *     sends a real email, writes a gift_delivery_attempts row) that a
 *     network retry could otherwise double-send/double-log, the same class
 *     of risk PUBLISH_GIFT/PAUSE_GIFT/REDEEM_GIFT/REFUND_SALE all guard
 *     against — no principled reason to treat this one differently now
 *     that it exists.
 *   - `complete_payment` — already has idempotency via a DIFFERENT,
 *     correct mechanism for its actual concern (Mollie retrying its own
 *     webhook delivery, server-to-server) — `webhook_events` +
 *     `acquireIdempotencyLock()` in services/webhook.service.js. Left
 *     untouched on purpose; not represented here since it's not a
 *     client-initiated command in the sense this table covers.
 *   - `redeem_value` / `redeem_offer` — collapsed into a single
 *     `REDEEM_GIFT` command. Both spec names route through the exact same
 *     endpoint and function (`lg.scan.service.js:redeemGiftInstance`,
 *     confirmed in TASK 4 to serve both the public and business-
 *     authenticated entry points) — the value/offer distinction is a
 *     property of the gift instance being redeemed, discovered
 *     server-side, not a different client-facing command or code path.
 */
export const IDEMPOTENT_COMMAND = {
  PUBLISH_GIFT:      'publish_gift',
  PAUSE_GIFT:        'pause_gift',
  REDEEM_GIFT:       'redeem_gift',
  REFUND_SALE:       'refund_sale',
  CORRECT_DELIVERY:  'correct_delivery', // Phase 4, TASK 12 — see note above
  RESEND_GIFT:       'resend_gift', // Refund & Resend spec (26 Nov 2026): POST .../lg/sales/:instanceId/resend
  PAY_CHECKOUT_INTENT: 'pay_checkout_intent', // TASK 18 — POST .../lg/checkout/intent/:id/pay. Creating a Mollie payment is the one real financial mutation in the checkout-intent flow (create/update intent are freely re-postable no-risk row writes, not gated); a dropped connection/timeout/double-tap on "Pay" must not create a second Mollie payment for the same intent. partnerId is always null here — this is a public, unauthenticated customer route, same as CORRECT_DELIVERY is null for its admin caller.
  PAY_CARD_CHECKOUT_INTENT: 'pay_card_checkout_intent', // Review-doc item 6 ("LG Card") — POST .../lg/cards/checkout/intent/:id/pay. Same real-money-mutation reasoning as PAY_CHECKOUT_INTENT, kept as its own command (not reused) since it's a genuinely different endpoint/intent shape, not a replay target for the gift one.
  // Review-doc item 6 ("LG Card") redemption deliberately has NO separate
  // command here — it reuses REDEEM_GIFT, same precedent this file's own
  // header comment already documents for value/offer ("both... route
  // through the exact same endpoint and function... discovered
  // server-side, not a different client-facing command"). POST
  // /api/lg/scan/redeem is one endpoint either way; lg.scan.controller.js
  // falls back to lg.card.service.js:redeemLgCard only once a normal
  // gift_instances lookup comes back not_found.
};

export const IDEMPOTENT_COMMAND_KEYS = Object.values(IDEMPOTENT_COMMAND);

/** How long a completed row is honored as a valid replay target before a future cleanup job (not yet built) could prune it — see the migration's doc comment. */
export const IDEMPOTENCY_TTL_HOURS = 24;
