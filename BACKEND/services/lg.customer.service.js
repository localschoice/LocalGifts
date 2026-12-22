/**
 * services/lg.customer.service.js
 *
 * TASK 20 — customer-authenticated LocalGifts data: My Gifts, Given (Part 2),
 * and AUTH-01's guest-purchase claim on verified sign-in (Part 3).
 *
 * Deliberately its own file, not folded into `customer.auth.service.js` or
 * `services/lg.public.service.js` — matches this project's established
 * LG-decoupling precedent (`services/lg.webhook.service.js` duplicates a
 * two-line `findCustomerIdByEmail` helper rather than importing from the
 * LC-heavy `webhook.service.js`, specifically so LG's own paths have no
 * import-time dependency on unrelated LC logic, and vice versa).
 */

import supabaseAdmin from '../config/supabaseAdmin.js';
import { createActivity } from './activity.service.js';
import { ACTIVITY_TYPE } from '../constants/activities.js';
import { withDeliveryStatus } from './lg.deliveryStatus.js';
import { GIFT_INSTANCE_STATUS, GIFT_INSTANCE_TERMINAL_STATUSES, CUSTOMER_RESEND_CORRECTABLE_STATUSES, LG_MAX_SCHEDULE_MONTHS, isBeyondScheduleHorizon } from '../constants/localgifts.js';
import { correctDelivery } from './lg.delivery.service.js';
import { ACTOR_TYPE } from '../constants/auditEvents.js';

// "Active" per spec §12: "active + partially_redeemed Value Gifts" — but the
// spec's 6-state model folds `scheduled`/`delivered`/`delivery_failed` into
// its own conceptual "active" (confirmed in docs/LG_USER_GAP_ANALYSIS.md
// §15 — the real gift_instances enum has 9 values, the spec's 6 are a
// simplification over them). `scheduled` is deliberately excluded here even
// though it's part of that fold: a gift a signed-in user owns can only be
// `scheduled` while it's a Given gift not yet sent (reveal is gated to
// REVEALABLE_STATUSES, which excludes `scheduled` — a recipient can't have
// claimed something they can't yet view), and a self-purchase always
// delivers immediately (delivery_mode is forced to 'now' when is_gift is
// false — controllers/lg.checkout.controller.js). So `scheduled` never
// legitimately appears in a real owner's My Gifts list; including it here
// would be dead code for a state that can't reach this query.
const MY_GIFTS_ACTIVE_STATUSES = ['active', 'delivered', 'delivery_failed', 'partially_redeemed'];

// No gift_id_public in list rows (points 1-4 mapping row 26): for older Gifts it is the redemption code, and no list screen shows it.
// The detail endpoint returns it only while the Gift is usable (exposableGiftIdPublic).
const OWNED_GIFT_CARD_FIELDS = `
  id, type, status, is_gift,
  value_cents, balance_cents, price_paid_cents,
  buyer_name, delivery_mode, scheduled_at, revealed_at,
  expires_at, delivered_at, refunded_at, refunded_amount_cents, refund_lock, created_at, updated_at,
  gift:gifts(title_nl, title_en, image_url, offer_conditions_nl, offer_conditions_en, availability_state, availability_changed_at),
  location:locations(id, slug, name, address, coordinates, images, city:cities(name), availability_state, availability_changed_at)
`;

/**
 * UXUI pack §13 — History spans all three other tabs' terminal records, so
 * a row here can be received-, bought-, OR given-origin. Superset of
 * OWNED_GIFT_CARD_FIELDS (for the received/bought shape) plus the
 * given-specific fields (`recipient_name`/`delivery_mode`/`scheduled_at`/
 * `schedule_cancelled_at`, from GIVEN_CARD_FIELDS below) a given-origin row
 * needs to render "Sent to X, cancelled" correctly — plus
 * `refunded_amount_cents`, needed here but not in OWNED_GIFT_CARD_FIELDS
 * since only History ever shows a refunded row.
 */
const HISTORY_CARD_FIELDS = `
  id, type, status, is_gift, buyer_profile_id, recipient_profile_id,
  value_cents, balance_cents, price_paid_cents,
  delivery_mode, scheduled_at, schedule_cancelled_at, recipient_name, revealed_at, recipient_email_message_id,
  expires_at, delivered_at, refunded_at, refunded_amount_cents, refund_lock, created_at, updated_at,
  gift:gifts(title_nl, title_en, image_url, offer_conditions_nl, offer_conditions_en, availability_state, availability_changed_at),
  location:locations(id, slug, name, address, coordinates, images, city:cities(name), availability_state, availability_changed_at)
`;

/**
 * Client answer 6 (30 Nov 2026): a refund that the payment provider has not confirmed yet reads "Refund pending" / "Terugbetaling in
 * behandeling"; "Refunded" only follows Mollie's confirmation (status 'refunded', set by lg.refund.service.js:completeRefund). A failed
 * attempt is still money not yet returned, so it reads pending too. The raw lock (which also covers a chargeback hold) stays internal.
 */
const REFUND_OPEN_LOCKS = ['pending', 'failed'];
export function withRefundState(row) {
  if (!row) return row;
  const { refund_lock, ...rest } = row;
  return { ...rest, refund_pending: rest.status !== 'refunded' && REFUND_OPEN_LOCKS.includes(refund_lock) };
}

/**
 * Review #6 - which side of a Gift this customer is on. Drives where a list
 * card links (Received/Self -> /my-gifts/:id, Given -> /given/:id) and which
 * parts of the journey the detail screen shows.
 */
export const GIFT_ROLE = { RECEIVED: 'received', SELF: 'self', GIVEN: 'given' };

/** @returns {'received'|'self'|'given'} */
export function resolveGiftRole({ buyer_profile_id, recipient_profile_id, is_gift }, customerId) {
  if (recipient_profile_id === customerId) return GIFT_ROLE.RECEIVED;
  if (is_gift && buyer_profile_id === customerId) return GIFT_ROLE.GIVEN;
  return GIFT_ROLE.SELF;
}

/**
 * Review #6 - every successful redemption of one instance, oldest first,
 * for the journey on BOTH the recipient's and the sender's detail screens
 * (same ledger the business app's sales detail reads, so all three views
 * agree). Rejected attempts are never part of the customer-facing journey.
 */
export async function listSuccessfulRedemptions(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_redemptions')
    .select('redeemed_at, amount_cents, balance_after_cents')
    .eq('gift_instance_id', instanceId)
    .eq('result', 'success')
    .order('redeemed_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/**
 * The ONE ownership rule for "does this customer own this gift_instance" —
 * self-purchase (`is_gift = false`, `buyer_profile_id` match) OR claimed-as-
 * recipient (`recipient_profile_id` match). Factored out (TASK 27) so
 * `listMyGifts` and the new `getOwnedGiftInstance` below build the exact
 * same PostgREST `.or()` filter string from one place — asked for explicitly
 * by TASK 27's brief ("confirm and reuse the same logic, don't write a
 * second version that could drift").
 */
function ownershipOrFilter(customerId) {
  return `and(is_gift.eq.false,buyer_profile_id.eq.${customerId}),recipient_profile_id.eq.${customerId}`;
}

/**
 * UXUI pack §13 ("My Gifts") — direct user request: the old 2-tab (Active/
 * Used) My Gifts conflated "received from someone else" and "bought for
 * myself" into one undifferentiated list (`ownershipOrFilter` above, used
 * unconditionally). The pack requires 4 real, separate tabs — Received /
 * Bought / Given / History — so Received and Bought now need their OWN
 * ownership filters instead of sharing one OR'd together.
 */
function receivedOwnershipFilter(customerId) {
  return `recipient_profile_id.eq.${customerId}`;
}
function boughtOwnershipFilter(customerId) {
  return `and(is_gift.eq.false,buyer_profile_id.eq.${customerId})`;
}
/** Any role at all (buyer OR recipient, regardless of is_gift) — History spans all three other tabs' terminal/dead records. */
function anyOwnershipFilter(customerId) {
  return `buyer_profile_id.eq.${customerId},recipient_profile_id.eq.${customerId}`;
}

/**
 * A row belongs in History once it's reached a real terminal state
 * (redeemed/expired/refunded/admin-cancelled) OR a scheduled Given gift's
 * send was cancelled by its sender — the latter stays `status = 'scheduled'`
 * forever (see cancelScheduledGivenGift's own doc comment: cancelling
 * deliberately does NOT set `status = 'cancelled'`, that value is reserved
 * for admin-only invalidation), so a plain `status IN (...)` terminal check
 * alone would never catch it. `schedule_cancelled_at IS NOT NULL` is only
 * ever true on a cancelled schedule (every other status leaves it null), so
 * checking it unconditionally is safe and needs no extra `status = 'scheduled'`
 * guard.
 */
function terminalOrCancelledFilter() {
  return `status.in.(${GIFT_INSTANCE_TERMINAL_STATUSES.join(',')}),schedule_cancelled_at.not.is.null`;
}

// Review #21: no gift_id_public here (or in getOwnedGivenInstance below) - it
// IS the recipient's secret redemption code and a sender must never receive it.
const GIVEN_CARD_FIELDS = `
  id, type, status, is_gift, delivery_mode, card_style, scheduled_at, scheduled_timezone, delivered_at, created_at,
  schedule_cancelled_at, recipient_name, price_paid_cents, revealed_at, recipient_email_message_id, refund_lock,
  gift:gifts(title_nl, title_en, image_url, availability_state),
  location:locations(id, slug, name, availability_state)
`;

/**
 * Looks up the most recent SUCCESSFUL redemption timestamp per gift_instance
 * — the real "when was this fully redeemed" moment, from the append-only
 * ledger (gift_redemptions), for the Used tab's §20.5 "most recently fully
 * redeemed first" ordering.
 *
 * ⚠️ TASK 26: exported (was module-private) — the reveal page
 * (lg.public.controller.js:getReveal) reuses this exact same lookup for
 * its own "already used" state (mock 052's "Used 25 Aug 2026"), rather
 * than duplicating the query.
 */
export async function getLatestRedemptionAt(instanceIds) {
  const map = new Map();
  if (!instanceIds.length) return map;

  const { data, error } = await supabaseAdmin
    .from('gift_redemptions')
    .select('gift_instance_id, redeemed_at')
    .in('gift_instance_id', instanceIds)
    .eq('result', 'success')
    .order('redeemed_at', { ascending: false });

  if (error) throw error;
  for (const row of data ?? []) {
    if (!map.has(row.gift_instance_id)) map.set(row.gift_instance_id, row.redeemed_at); // first hit per id, in DESC order, is the latest
  }
  return map;
}

/**
 * UXUI pack §13 ("My Gifts") — direct user request: split the old
 * conflated "My Gifts" (Active/Used, mixing received + self-bought) into
 * the pack's 4 real tabs. Received/Bought are both scoped to
 * MY_GIFTS_ACTIVE_STATUSES only (the old "Active" set) — a terminal one
 * (redeemed/expired/refunded/cancelled) now belongs in History instead, so
 * it's never listed twice across tabs. §20.5 ordering preserved unchanged
 * (nearest expiry first, null expiry last, then newest purchase first, id
 * ASC final).
 */
/**
 * My Gifts brief 10 Nov (point 4): Received and Purchased share one filter family - Actief / Active, Gebruikt / Used, Alles / All - and
 * there is no separate History tab. Active = still usable (partially used included: never shown as Used); Used = fully redeemed;
 * All = every record of that role, including expired, refunded and cancelled, so nothing historical is hidden.
 */
export const MY_GIFTS_FILTERS = ['active', 'used', 'all'];

function activeOwnedQuery(ownershipFilter, { page, limit, filter = 'active' }) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  let q = supabaseAdmin
    .from('gift_instances')
    .select(OWNED_GIFT_CARD_FIELDS, { count: 'exact' })
    .or(ownershipFilter);
  if (filter === 'used') q = q.eq('status', GIFT_INSTANCE_STATUS.REDEEMED);
  else if (filter !== 'all') q = q.in('status', MY_GIFTS_ACTIVE_STATUSES);
  if (filter === 'active') q = q.order('expires_at', { ascending: true, nullsFirst: false });
  else q = q.order('updated_at', { ascending: false });
  return q
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to);
}

/**
 * ONE MASTER 13 Nov 2026 §10: a My Gifts card shows the real "used on" date. It comes from the same append-only redemption ledger
 * (getLatestRedemptionAt) the reveal page uses; only rows that were (partly) redeemed are looked up, in one query per page.
 */
async function withLastRedeemedAt(rows) {
  const ids = rows.filter((r) => r.status === GIFT_INSTANCE_STATUS.REDEEMED || r.status === GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED).map((r) => r.id);
  if (!ids.length) return rows;
  const at = await getLatestRedemptionAt(ids);
  return rows.map((r) => (at.has(r.id) ? { ...r, last_redeemed_at: at.get(r.id) } : r));
}

/** Received = gifts from somebody else (`recipient_profile_id = customerId`). */
export async function listReceivedGifts(customerId, { page = 1, limit = 20, filter = 'active' } = {}) {
  const { data, error, count } = await activeOwnedQuery(receivedOwnershipFilter(customerId), { page, limit, filter });
  if (error) throw error;
  const items = await withLastRedeemedAt(data ?? []);
  return { items: items.map((row) => ({ ...withRefundState(row), role: GIFT_ROLE.RECEIVED })), page, limit, total: count ?? 0 };
}

/** Bought = gifts purchased for yourself (`is_gift = false`, `buyer_profile_id = customerId`). */
export async function listBoughtGifts(customerId, { page = 1, limit = 20, filter = 'active' } = {}) {
  const { data, error, count } = await activeOwnedQuery(boughtOwnershipFilter(customerId), { page, limit, filter });
  if (error) throw error;
  const items = await withLastRedeemedAt(data ?? []);
  return { items: items.map((row) => ({ ...withRefundState(row), role: GIFT_ROLE.SELF })), page, limit, total: count ?? 0 };
}

/**
 * History = used, expired, cancelled (or refunded — not named in the pack's
 * own wording, but there's no other tab a refunded Gift could sensibly live
 * in, and GIFT_INSTANCE_TERMINAL_STATUSES already treats it as terminal
 * alongside the other three) Gifts, across ALL THREE roles this customer
 * can have — received, bought for themselves, or sent to someone else
 * (`anyOwnershipFilter`, not the narrower Received/Bought-only filters
 * above). Ordered by `updated_at DESC` — unlike the old "Used" tab's
 * real-redemption-time sort (`getLatestRedemptionAt`), History spans
 * several different terminal reasons that don't all have a redemption
 * ledger entry (an expired or cancelled Gift never had one at all), so
 * `updated_at` is the one timestamp every terminal row actually has.
 */
export async function listGiftHistory(customerId, { page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, error, count } = await supabaseAdmin
    .from('gift_instances')
    .select(HISTORY_CARD_FIELDS, { count: 'exact' })
    .or(anyOwnershipFilter(customerId))
    .or(terminalOrCancelledFilter())
    .order('updated_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to);

  if (error) throw error;
  // Each History row must open the detail screen for the role this customer
  // actually has on it - a Given-origin row (they SENT it) has no
  // /my-gifts/:id page (that one is recipient/self only) and would 404.
  const items = (data ?? []).map(({ buyer_profile_id, recipient_profile_id, ...row }) => {
    const role = resolveGiftRole({ buyer_profile_id, recipient_profile_id, is_gift: row.is_gift }, customerId);
    // Review #21: a Gift this customer SENT never exposes the recipient's code.
    if (role === GIFT_ROLE.GIVEN) delete row.gift_id_public;
    return { ...withRefundState(withDeliveryStatus(row)), role };
  });
  return { items, page, limit, total: count ?? 0 };
}

/**
 * TASK 27 (Part A) — a single owned gift_instance, by internal id, for the
 * My Gift Detail + Use screens (`/my-gifts/[instanceId]`). Ownership-checked
 * with the exact same `ownershipOrFilter` `listMyGifts` uses above — a
 * mismatched id simply matches zero rows, so an instance that's real but not
 * owned by this customer returns null here, same as one that doesn't exist
 * at all (the controller turns that into 404, never 403 — "don't leak
 * existence," the same posture `lg.reveal.service.js:getRevealByToken`
 * already uses for its own token lookups).
 *
 * @param {string} instanceId
 * @param {string} customerId
 * @returns {Promise<object|null>}
 */
export async function getOwnedGiftInstance(instanceId, customerId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select(OWNED_GIFT_CARD_FIELDS)
    .eq('id', instanceId)
    .or(ownershipOrFilter(customerId))
    .maybeSingle();

  if (error) throw error;
  return withRefundState(data);
}

/**
 * Gift Reveal V10: the fields the "View Gift Reveal" rule needs (lib/revealPath.js). Read separately so the secret token never joins the
 * shared OWNED_GIFT_CARD_FIELDS (which also feeds lists). Only called after getOwnedGiftInstance has confirmed ownership.
 */
export async function getRevealViewerFields(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select('is_gift, buyer_profile_id, recipient_profile_id, secure_token')
    .eq('id', instanceId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * TASK 27 (Part B/C) — the single most recent SUCCESSFUL redemption ledger
 * entry for one instance, full row (not just the timestamp
 * `getLatestRedemptionAt` above returns) — feeds Detail's "Activity" row
 * (mock 023: "€20 used · €30 remaining") and Use's post-redemption
 * confirmation (mocks 023-025: "€20 used successfully" / "Used 25 Aug
 * 2026, 19:42"). A sibling of `getLatestRedemptionAt`, not a rebuild of it —
 * that one is bulk-by-many-ids for a list (My Gifts Used tab's sort), this
 * one is single-id and needs the full row, two genuinely different shapes
 * for the same underlying ledger table.
 *
 * @param {string} instanceId
 * @returns {Promise<{redeemed_at: string, amount_cents: number|null, balance_after_cents: number|null}|null>}
 */
export async function getLatestRedemption(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_redemptions')
    .select('redeemed_at, amount_cents, balance_after_cents')
    .eq('gift_instance_id', instanceId)
    .eq('result', 'success')
    .order('redeemed_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * TASK 30 (Part E) — a real, confirmed discoverability gap: today the
 * ONLY way a customer reaches the review form is the emailed invite link;
 * if they miss/delete it there's no in-app path at all, even while looking
 * straight at the "Used" gift in My Gifts. Small, additive lookup —
 * `gift_reviews.gift_instance_id` is UNIQUE (117_localgifts_core.sql), so
 * at most one row per instance. Returns `null` when no review invite
 * exists for this instance yet (e.g. review creation genuinely hasn't run
 * — `lg.scan.service.js`'s own `triggerReviewInvite` only fires on a FULL
 * redemption, confirmed by reading it, so a `partially_redeemed` instance
 * legitimately has none).
 *
 * @param {string} instanceId
 * @returns {Promise<{review_token: string, submitted_at: string|null}|null>}
 */
export async function getReviewForInstance(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_reviews')
    .select('review_token, submitted_at')
    .eq('gift_instance_id', instanceId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Given — gifts this signed-in customer SENT (`is_gift = true`,
 * `buyer_profile_id = customerId`). Sender-side status only — §9: "without
 * exposing recipient account/private usage data beyond the UX explicitly
 * shown." Deliberately does NOT return `recipient_email` (more sensitive/
 * identifying than the name already shown on the Given mocks —
 * 012_08_Given_Overview.png / 013_08A_Given_Scheduled.png show "To <name>"
 * only, never an email) or anything from `recipient_profile_id`/the
 * recipient's own account. `balance_cents` (the recipient's current usage
 * of a Value gift) is also excluded — the Given mocks show delivery/send
 * status and the original price, never the recipient's live remaining
 * balance, which would be exposing their private usage data.
 *
 * §20.5: newest-purchase-first (`created_at DESC`), `id ASC` final
 * tie-breaker — fully expressible as a direct DB-level ORDER BY + range,
 * no in-memory sort needed here (unlike My Gifts' Used tab).
 *
 * UXUI pack §13 — direct user request: this used to return EVERY status
 * (Sent/Scheduled/Cancelled/Used/Expired/Refunded), with the frontend's own
 * "Scheduled" sub-tab just filtering that full list client-side. Now scoped
 * to "currently given" only (§13: "Given = Gifts sent or PLANNED for
 * another recipient," present tense) — a terminal or cancelled-schedule row
 * now belongs in the new History tab instead (`listGiftHistory`), never
 * both. `GIVEN_ACTIVE_STATUSES` intentionally includes `scheduled` (unlike
 * MY_GIFTS_ACTIVE_STATUSES above) — a Given gift is the one category that
 * can legitimately sit in that status. `schedule_cancelled_at IS NULL`
 * excludes a cancelled scheduled-send specifically — that column is only
 * ever non-null on one, so this has no effect on any other status.
 */

export async function listGiven(customerId, { page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, error, count } = await supabaseAdmin
    .from('gift_instances')
    .select(GIVEN_CARD_FIELDS, { count: 'exact' })
    .eq('buyer_profile_id', customerId)
    .eq('is_gift', true)
    // My Gifts brief 10 Nov: no History tab any more, so Given "All" lists every Gift this customer sent, past ones (used, expired,
    // refunded, a cancelled schedule) included; each card shows its real status. "Scheduled" filters this list client-side.
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to);

  if (error) throw error;
  return { items: (data ?? []).map((row) => ({ ...withRefundState(withDeliveryStatus(row)), role: GIFT_ROLE.GIVEN })), page, limit, total: count ?? 0 };
}

function serviceError(code, message, status = 400) {
  const e = new Error(message || code);
  e.code = code;
  e.status = status;
  return e;
}

/**
 * TASK 28 (Part A) — single Given-gift detail, by internal id. A DIFFERENT
 * field set than GIVEN_CARD_FIELDS (the list) on purpose: the list
 * deliberately excludes `recipient_email` (§9 — sender must not see the
 * RECIPIENT's own account/private usage data), but Given Gift Detail
 * (mocks 014/015/046) legitimately shows and lets the sender edit the
 * recipient email THEY THEMSELVES typed in at checkout — that's the
 * sender's own contact data, not the recipient's private account data, so
 * the same exclusion reasoning doesn't apply here. `schedule_cancelled_at`/
 * `delivery_attempts`/`delivery_last_error` are additionally needed for
 * the Scheduled/Delivery-Failed inline states (Part D/E).
 *
 * Ownership: `buyer_profile_id === customerId AND is_gift = true` —
 * deliberately NOT `ownershipOrFilter()` (My Gifts' OR-based rule) per
 * this task's own brief: a Given gift is a completely different
 * relationship (I bought this FOR someone else) than My Gifts' "I own
 * this" (bought for myself, or claimed as recipient) — reusing that OR
 * would incorrectly let a RECIPIENT who claimed a gift see the sender-only
 * view of their own received gift.
 *
 * @returns {Promise<object|null>}
 */
export async function getOwnedGivenInstance(instanceId, customerId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select(`
      id, type, status, is_gift, delivery_mode, scheduled_at, scheduled_timezone, delivered_at,
      schedule_cancelled_at, delivery_attempts, delivery_last_error, created_at, updated_at,
      revealed_at, expires_at, value_cents, balance_cents, refunded_at, refunded_amount_cents, refund_lock,
      recipient_name, recipient_email, personal_message, price_paid_cents, card_style, secure_token, recipient_email_message_id, recipient_profile_id,
      gift:gifts(title_nl, title_en, image_url, offer_conditions_nl, offer_conditions_en, availability_state, availability_changed_at),
      location:locations(id, slug, name, address, coordinates, images, city:cities(name), availability_state, availability_changed_at)
    `)
    .eq('id', instanceId)
    .eq('buyer_profile_id', customerId)
    .eq('is_gift', true)
    .maybeSingle();

  if (error) throw error;
  return withRefundState(withDeliveryStatus(data));
}

/**
 * Shared ownership resolver for the three mutating Given actions below
 * (Resend/Correct, Reschedule, Cancel-schedule) — same
 * buyer_profile_id+is_gift rule getOwnedGivenInstance uses, factored out
 * once rather than repeated three times (this file's own established
 * `ownershipOrFilter()` precedent for "don't let a rule like this drift
 * across call sites").
 */
async function assertOwnedGivenInstance(instanceId, customerId, selectFields = 'id, status, schedule_cancelled_at') {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select(selectFields)
    .eq('id', instanceId)
    .eq('buyer_profile_id', customerId)
    .eq('is_gift', true)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw serviceError('not_found', 'Gift instance not found', 404);
  return data;
}

/**
 * TASK 28 (Part B/C) — Resend (rule 36) and Correct (rule 38), one
 * customer-scoped wrapper around the existing shared `correctDelivery()`
 * core (services/lg.delivery.service.js) — same who's-asking/what's-
 * eligible split the merchant (`business.lg.sales.service.js:
 * correctDeliveryForLocation`) and admin callers already use, a third
 * caller proving the pattern needed zero changes to correctDelivery
 * itself.
 *
 * Eligibility uses `CUSTOMER_RESEND_CORRECTABLE_STATUSES` — deliberately
 * NARROWER than the merchant/admin callers' `DELIVERY_CORRECTABLE_STATUSES`
 * (see that constant's own doc comment in constants/localgifts.js for the
 * full reasoning: a still-SCHEDULED instance must not be resendable by the
 * customer, since correctDelivery() would immediately send it now,
 * bypassing scheduled_at).
 *
 * @param {string} instanceId
 * @param {string} customerId
 * @param {string|null} [recipientEmail] - new address, if this is a correction (Part C); omitted/unchanged = plain resend (Part B)
 */
export async function resendOrCorrectGivenDelivery(instanceId, customerId, recipientEmail) {
  const instance = await assertOwnedGivenInstance(instanceId, customerId, 'id, status');

  if (!CUSTOMER_RESEND_CORRECTABLE_STATUSES.includes(instance.status)) {
    throw serviceError(
      'invalid_status',
      `Cannot resend/correct delivery for a gift with status "${instance.status}"`,
      409
    );
  }

  return correctDelivery(instanceId, {
    recipientEmail: recipientEmail ?? null,
    actorId: customerId,
    actorType: ACTOR_TYPE.CUSTOMER,
    partnerId: null, // no partner to attribute — the acting party here is the customer, not the business
  });
}

/**
 * TASK 28 (Part D) — Reschedule. `jobs/lgScheduledDelivery.js` (via
 * `getDueScheduledInstances()`) only ever picks up rows where
 * `status = 'scheduled' AND scheduled_at <= now()` — confirmed by reading
 * it directly. Updating `scheduled_at` to a real future time is therefore
 * the ENTIRE mechanism; no new column, no state-machine change. Also
 * clears `schedule_cancelled_at` back to NULL (Part E's own marker) so a
 * "cancel then reschedule" round trip genuinely revives the gift for the
 * cron, not just cosmetically in the UI.
 *
 * Future-time validation mirrors the exact rule already enforced at
 * checkout-intent pay-time (`controllers/lg.checkout.controller.js`'s
 * `scheduled_at_lapsed` check) — same comparison, not a second version.
 *
 * No Idempotency-Key — decided and stated, not defaulted: unlike pay/
 * redeem/refund/correct-delivery (each with a real external side effect —
 * a charge, a ledger entry, an email send — that a network retry could
 * duplicate), this is a plain field update with no external side effect.
 * Calling it twice with the same new time produces the exact same end
 * state; this is the same "freely re-postable, no risk" class of mutation
 * `createCheckoutIntent`/`updateCheckoutIntent` already are (TASK 18's own
 * doc comment: "they never touch Mollie"), not the `pay` class.
 *
 * @param {string} instanceId
 * @param {string} customerId
 * @param {string} scheduledAtIso
 */
export async function rescheduleGivenGift(instanceId, customerId, scheduledAtIso) {
  const instance = await assertOwnedGivenInstance(instanceId, customerId, 'id, status, scheduled_at, scheduled_timezone');

  if (instance.status !== GIFT_INSTANCE_STATUS.SCHEDULED) {
    throw serviceError(
      'invalid_status',
      `Cannot reschedule a gift with status "${instance.status}" — only a still-scheduled delivery can be rescheduled`,
      409
    );
  }
  if (!scheduledAtIso || isNaN(Date.parse(scheduledAtIso))) {
    throw serviceError('invalid_scheduled_at', 'scheduled_at must be a valid ISO 8601 timestamp');
  }
  if (new Date(scheduledAtIso) < new Date()) {
    throw serviceError('scheduled_at_lapsed', 'scheduled_at must be in the future');
  }
  if (isBeyondScheduleHorizon(scheduledAtIso)) {
    throw serviceError('scheduled_at_too_far', `scheduled_at can be at most ${LG_MAX_SCHEDULE_MONTHS} months ahead`);
  }

  const { data: updated, error } = await supabaseAdmin
    .from('gift_instances')
    .update({ scheduled_at: scheduledAtIso, schedule_cancelled_at: null, scheduled_timezone: instance.scheduled_timezone ?? 'Europe/Amsterdam' })
    .eq('id', instanceId)
    .select('id, status, scheduled_at, schedule_cancelled_at')
    .single();
  if (error) throw error;

  // Append-only history (migration 176) — the overwrite above would
  // otherwise lose the previous scheduled_at with no record of the change.
  // Fire-and-forget: a logging failure must never block the reschedule itself.
  supabaseAdmin
    .from('gift_schedule_history')
    .insert({
      gift_instance_id: instanceId,
      previous_scheduled_at: instance.scheduled_at,
      new_scheduled_at: scheduledAtIso,
      changed_by: customerId,
      event: 'rescheduled',
      actor_type: 'customer',
    })
    .then(({ error: historyError }) => {
      if (historyError) console.error('[lg.customer] gift_schedule_history insert failed:', historyError);
    });

  return updated;
}

/**
 * TASK 28 (Part E) — Cancel scheduled delivery. Confirmed against both the
 * spec and the real schema (TASK 17/21's own open question, resolved
 * here): cancelling must NOT set `status = 'cancelled'` (reserved for
 * admin-only invalidation) and must NOT touch `scheduled_at` (§9: "the
 * Gift stays in Given and can be sent later" — the original time is still
 * meaningful if the sender later reschedules without picking a new one).
 *
 * Mechanism, decided and stated: an additive nullable marker
 * (`gift_instances.schedule_cancelled_at`, migration 133) that
 * `getDueScheduledInstances()` now also excludes on
 * (`schedule_cancelled_at IS NULL`) — see services/lg.delivery.service.js.
 * `status` never changes; the frontend renders "Cancelled" purely from
 * `schedule_cancelled_at != null` while `status` is still 'scheduled'.
 * `rescheduleGivenGift` above clears this column, so cancel→reschedule is
 * a real round trip, not a dead end.
 *
 * @param {string} instanceId
 * @param {string} customerId
 */
export async function cancelScheduledGivenGift(instanceId, customerId) {
  const instance = await assertOwnedGivenInstance(instanceId, customerId, 'id, status, schedule_cancelled_at, scheduled_at');

  if (instance.status !== GIFT_INSTANCE_STATUS.SCHEDULED) {
    throw serviceError(
      'invalid_status',
      `Cannot cancel scheduled delivery for a gift with status "${instance.status}"`,
      409
    );
  }
  if (instance.schedule_cancelled_at) {
    // Idempotent no-op — a second cancel of an already-cancelled schedule
    // is a harmless replay, not an error (matches this codebase's own
    // "re-claiming is a no-op success" posture elsewhere — e.g.
    // lg.reveal.service.js:claimGiftInstance's already_claimed_by_you).
    return { id: instance.id, status: instance.status, schedule_cancelled_at: instance.schedule_cancelled_at };
  }

  const { data: updated, error } = await supabaseAdmin
    .from('gift_instances')
    .update({ schedule_cancelled_at: new Date().toISOString() })
    .eq('id', instanceId)
    .select('id, status, schedule_cancelled_at')
    .single();
  if (error) throw error;

  // LocalGifts 1.0 section 8/14: a cancelled delivery is audited like a reschedule (who, when, which time it had). A logging failure never
  // blocks the cancellation itself.
  const { error: historyError } = await supabaseAdmin.from('gift_schedule_history').insert({
    gift_instance_id: instanceId,
    previous_scheduled_at: instance.scheduled_at,
    new_scheduled_at: null,
    changed_by: customerId,
    event: 'cancelled',
    actor_type: 'customer',
  });
  if (historyError) console.error('[lg.customer] gift_schedule_history (cancel) insert failed:', historyError);
  return updated;
}

/**
 * AUTH-01 (Part 3) — attaches historical guest gift purchases to a newly
 * verified/signed-in customer account, by email match. Direct analog of
 * services/customer.auth.service.js:claimGuestPasses — same shape
 * deliberately: email-match, idempotency guard so an already-linked row is
 * never re-claimed/reprocessed, fire-and-forget from the caller's
 * perspective (never throws), one activity entry per claimed instance.
 *
 * Unlike claimGuestPasses (which updates `payments.customer_id` — passes
 * have no separate "instance" concept), this updates
 * `gift_instances.buyer_profile_id` directly — that's the column
 * Part 2's My Gifts/Given queries actually read. The underlying `payments`
 * row for an LG gift purchase has no `customer_id` column of its own to
 * update in parallel (LG's `payments` extension only added `product`/
 * `gift_instance_id`/`checkout_intent_id` — 117/128 migrations — never a
 * `customer_id` column), so there is nothing else to attribute.
 *
 * @returns {Promise<number>} count of instances newly claimed (0 if none)
 */
export async function claimGuestGiftPurchases(customerId, email) {
  try {
    // Defensive lowercase — callers already pass a lowercased email today
    // (customer.auth.controller.js/customer.auth.service.js normalize at
    // their own boundary), but this match is only correct if BOTH sides are
    // normalized the same way (see the checkout-time fix in
    // controllers/lg.checkout.controller.js for the bug this closes), so
    // this function doesn't trust the caller alone for that guarantee.
    const normalizedEmail = email.trim().toLowerCase();

    const { data: claimed, error } = await supabaseAdmin
      .from('gift_instances')
      .update({ buyer_profile_id: customerId })
      .eq('buyer_email', normalizedEmail)
      .is('buyer_profile_id', null)
      .select('id, gift_id_public, gift:gifts(title_nl)');

    if (error) throw error;
    if (!claimed?.length) return 0;

    console.log(`[lg.customer] Claimed ${claimed.length} guest gift purchase(s) for customer ${customerId}`);

    for (const instance of claimed) {
      createActivity({
        customerId,
        type: ACTIVITY_TYPE.LG_GIFT_CLAIMED,
        title: 'Gift purchase linked to your account',
        description: instance.gift?.title_nl ?? 'Localgift',
        metadata: { gift_id_public: instance.gift_id_public },
      });
    }

    return claimed.length;
  } catch (err) {
    console.error('[lg.customer] claimGuestGiftPurchases error (silent):', err.message);
    return 0;
  }
}

// ─── Review #1 - recipient reaction ──────────────────────────────────────────

export const GIFT_REACTION_EMOJIS = ['❤️', '😍', '🙏', '🎉', '😊'];

/**
 * The reaction on one instance, or all-null when there is none (or when
 * migration 180 has not been applied yet, so My Gifts never breaks over it).
 */
export async function getGiftReaction(instanceId) {
  const { data, error } = await supabaseAdmin
    .from('gift_instances')
    .select('reaction_emoji, reaction_message, reacted_at')
    .eq('id', instanceId)
    .maybeSingle();
  if (error || !data?.reacted_at) return null;
  return { emoji: data.reaction_emoji, message: data.reaction_message, reacted_at: data.reacted_at };
}

/**
 * Only the recipient of a Gift (is_gift) can react, and only once they have
 * opened it. Sending again replaces the earlier reaction.
 */
export async function setGiftReaction(instanceId, customerId, { emoji, message }) {
  if (!GIFT_REACTION_EMOJIS.includes(emoji)) throw serviceError('invalid_reaction', 'Choose one of the available reactions', 400);
  const note = typeof message === 'string' ? message.trim().slice(0, 280) : '';

  const { data: instance, error } = await supabaseAdmin
    .from('gift_instances')
    .select('id, is_gift, recipient_profile_id, revealed_at')
    .eq('id', instanceId)
    .maybeSingle();
  if (error) throw error;
  if (!instance || !instance.is_gift || instance.recipient_profile_id !== customerId) {
    throw serviceError('not_found', 'Gift not found', 404);
  }
  if (!instance.revealed_at) throw serviceError('not_opened', 'Open the Gift before reacting', 409);

  const { error: updateError } = await supabaseAdmin
    .from('gift_instances')
    .update({ reaction_emoji: emoji, reaction_message: note || null, reacted_at: new Date().toISOString() })
    .eq('id', instanceId);
  if (updateError) throw updateError;
  return getGiftReaction(instanceId);
}
