/**
 * services/lg.card.service.js
 *
 * Review-doc item 6 ("LG Card — €10 / €25 / €50 / €100") — a platform-wide
 * stored-value gift card, issued by LocalGifts itself (not a merchant),
 * spendable across any participating LIVE business, direct user decisions:
 *   - LocalGifts (platform/admin), not a business, issues the card
 *   - sale price is admin-editable per denomination, independent of the
 *     face value (a promo may sell €50 of value for less)
 *   - "Accept LG Card" is a per-LOCATION opt-in (matches how redemption and
 *     payout are already resolved — by location, via scan_token — not
 *     per-business)
 *   - the customer sees their own full redemption history, not just admin
 *
 * Mirrors lg.scan.service.js's redeemGiftInstance shape closely (optimistic
 * concurrency, same reject-reason logging discipline) — deliberately a
 * SEPARATE function, not a generalized gift_instances path, since an LG
 * Card has no owning location to be "wrong" about; see
 * constants/localgifts.js's LG_CARD_REDEMPTION_REJECT_REASON doc comment.
 */

import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { GIFT_INSTANCE_STATUS, GIFT_INSTANCE_TERMINAL_STATUSES, LG_CARD_REDEMPTION_REJECT_REASON } from '../constants/localgifts.js';
import { checkRateLimit, recordFailure, recordSuccess } from './rateLimit.service.js';
import { fetchAllRows, fetchAllRowsIn } from '../lib/supabasePaging.js';

/**
 * The sellable denomination list — the buy-a-card screen's real price
 * list (face value vs. actual sale price can differ, direct user
 * decision). Guest-readable.
 */
export async function listActiveDenominations() {
  const { data, error } = await supabaseAdmin
    .from('lg_card_denominations')
    .select('value_cents, price_cents')
    .eq('active', true)
    .order('value_cents', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/**
 * One denomination, for checkout-intent creation/update — mirrors
 * lg.checkout.service.js:getPurchasableGift's "re-check sellability
 * server-side" posture (never trust a client-supplied price).
 */
export async function getPurchasableDenomination(valueCents) {
  const { data, error } = await supabaseAdmin
    .from('lg_card_denominations')
    .select('value_cents, price_cents, active')
    .eq('value_cents', valueCents)
    .maybeSingle();
  if (error) throw error;
  if (!data || !data.active) return null;
  return data;
}

/**
 * Inserts the real lg_cards row once payment is confirmed — called from
 * the webhook handler, mirrors lg.webhook.service.js:insertGiftInstance's
 * shape (gift_id_public/secure_token generation, delivery_mode branching)
 * but with no location_id at all.
 */
export async function insertLgCardInstance({ intent, denomination, paymentRowId }) {
  const now = new Date();
  const isScheduled = intent.is_gift && intent.delivery_mode === 'scheduled' && intent.scheduled_at;
  const deliveredNow = !isScheduled;

  const { data, error } = await supabaseAdmin
    .from('lg_cards')
    .insert({
      gift_id_public: nanoid(12),
      secure_token: nanoid(64),
      checkout_intent_id: intent.id,
      payment_id: paymentRowId,
      buyer_email: intent.buyer_email,
      buyer_name: intent.buyer_name,
      buyer_profile_id: intent.buyer_profile_id,
      is_gift: intent.is_gift,
      recipient_name: intent.is_gift ? intent.recipient_name : null,
      recipient_email: intent.is_gift ? intent.recipient_email : null,
      personal_message: intent.personal_message,
      video_message_url: intent.is_gift ? (intent.video_message_url ?? null) : null,
      delivery_mode: intent.is_gift ? intent.delivery_mode : 'now',
      scheduled_at: isScheduled ? intent.scheduled_at : null,
      delivered_at: deliveredNow ? now.toISOString() : null,
      value_cents: denomination.value_cents,
      balance_cents: denomination.value_cents,
      price_paid_cents: intent.amount_cents,
      status: deliveredNow ? GIFT_INSTANCE_STATUS.DELIVERED : GIFT_INSTANCE_STATUS.SCHEDULED,
    })
    .select('id, gift_id_public, secure_token, delivery_mode, scheduled_at, delivered_at, recipient_email, recipient_name, buyer_email, is_gift, value_cents, video_message_url')
    .single();

  if (error) throw error;
  return data;
}

const CARD_FIELDS_FOR_SCAN = `
  id,
  gift_id_public,
  status,
  expires_at,
  value_cents,
  balance_cents,
  buyer_profile_id,
  buyer_email,
  buyer_name,
  recipient_email,
  recipient_name
`;

function computeLiveEligibility(card) {
  if (GIFT_INSTANCE_TERMINAL_STATUSES.includes(card.status)) {
    return card.status === GIFT_INSTANCE_STATUS.EXPIRED ? 'expired' : 'terminal';
  }
  if (card.status === GIFT_INSTANCE_STATUS.SCHEDULED) return 'not_yet_delivered';
  if (card.expires_at && new Date(card.expires_at) < new Date()) return 'expired';
  return 'redeemable';
}

export async function getLgCardForScan(gift_id_public) {
  const { data, error } = await supabaseAdmin
    .from('lg_cards')
    .select(CARD_FIELDS_FOR_SCAN)
    .eq('gift_id_public', gift_id_public)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { ...data, live_eligibility: computeLiveEligibility(data) };
}

/**
 * Rate-limited lookup, same posture/scope-key shape as
 * lg.scan.service.js:checkGiftCodeRateLimited (spec rule 73 — no near-miss
 * signal leaked to a locked-out caller).
 */
export async function checkLgCardCodeRateLimited(gift_id_public, locationId) {
  const scope = `lg_card_code:${locationId}`;

  const rateLimit = await checkRateLimit(scope);
  if (rateLimit.locked) {
    return { outcome: 'rate_limited', retryAfterSeconds: rateLimit.retryAfterSeconds };
  }

  const card = await getLgCardForScan(gift_id_public);
  if (!card) {
    const { retryAfterSeconds } = await recordFailure(scope);
    return { outcome: 'not_found', retryAfterSeconds };
  }

  await recordSuccess(scope);
  return { outcome: 'found', card };
}

/**
 * Resolves a scan_token to the fields LG Card redemption actually needs
 * (active/accepts_lg_card) — a dedicated query rather than widening
 * validate.service.js:getLocationByScanToken, which other real callers
 * (passes, normal gift redemption) don't need those two columns from.
 */
export async function resolveLgCardScanLocation(scan_token) {
  if (!scan_token) return null;
  const { data, error } = await supabaseAdmin
    .from('locations')
    .select('id, name, partner_id, active, accepts_lg_card')
    .eq('scan_token', scan_token)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

/**
 * Attempts to redeem an LG Card at `location` (the full row from
 * resolveLgCardScanLocation, not just its id — the eligibility checks
 * below need `active`/`accepts_lg_card`). Mirrors
 * lg.scan.service.js:redeemGiftInstance's optimistic-concurrency retry
 * loop exactly (same real race condition it fixes applies here —
 * independent redemptions of the same card at two different businesses,
 * at the same instant, must not both succeed past the real balance).
 */
export async function redeemLgCard({ gift_id_public, amount_cents, location, device }) {
  let card = await getLgCardForScan(gift_id_public);
  if (!card) return { result: 'not_found' };

  const MAX_ATTEMPTS = 5;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const eligibility = computeLiveEligibility(card);

    const reject = async (reason) => {
      await logRedemptionAttempt({
        lg_card_id: card.id,
        location_id: location.id,
        amount_cents: amount_cents ?? null,
        balance_before_cents: card.balance_cents,
        balance_after_cents: card.balance_cents,
        result: 'rejected',
        reject_reason: reason,
        device,
      });
      return { result: 'rejected', reason, card };
    };

    if (eligibility === 'expired') return reject(LG_CARD_REDEMPTION_REJECT_REASON.EXPIRED);
    if (eligibility === 'not_yet_delivered') return reject(LG_CARD_REDEMPTION_REJECT_REASON.NOT_YET_DELIVERED);
    if (eligibility === 'terminal') {
      return reject(
        card.status === GIFT_INSTANCE_STATUS.REDEEMED
          ? LG_CARD_REDEMPTION_REJECT_REASON.ALREADY_REDEEMED
          : LG_CARD_REDEMPTION_REJECT_REASON.INVALID_STATUS
      );
    }
    if (!location.active) return reject(LG_CARD_REDEMPTION_REJECT_REASON.LOCATION_NOT_LIVE);
    if (!location.accepts_lg_card) return reject(LG_CARD_REDEMPTION_REJECT_REASON.NOT_ACCEPTED);

    const amount = Number(amount_cents);
    if (!amount || amount <= 0 || amount > (card.balance_cents ?? 0)) {
      return reject(LG_CARD_REDEMPTION_REJECT_REASON.OVER_BALANCE);
    }

    const balanceAfter = card.balance_cents - amount;
    const newStatus = balanceAfter > 0 ? GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED : GIFT_INSTANCE_STATUS.REDEEMED;

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('lg_cards')
      .update({ status: newStatus, balance_cents: balanceAfter })
      .eq('id', card.id)
      .eq('status', card.status)
      .eq('balance_cents', card.balance_cents)
      .select('id')
      .maybeSingle();
    if (updateErr) throw updateErr;

    if (!updated) {
      // Lost the race to a concurrent redemption at another business —
      // re-read and re-validate everything against the now-current row.
      card = await getLgCardForScan(gift_id_public);
      if (!card) return { result: 'not_found' };
      continue;
    }

    await logRedemptionAttempt({
      lg_card_id: card.id,
      location_id: location.id,
      amount_cents: amount,
      balance_before_cents: card.balance_cents,
      balance_after_cents: balanceAfter,
      result: 'success',
      reject_reason: null,
      device,
    });

    return { result: 'success', card: { ...card, status: newStatus, balance_cents: balanceAfter } };
  }

  console.error(`[lg.card.service] redeemLgCard: gave up after ${MAX_ATTEMPTS} contended attempts for ${gift_id_public}`);
  return { result: 'rejected', reason: LG_CARD_REDEMPTION_REJECT_REASON.INVALID_STATUS, card };
}

async function logRedemptionAttempt(row) {
  const { error } = await supabaseAdmin.from('lg_card_redemptions').insert(row);
  if (error) console.error('[lg.card.service] logRedemptionAttempt error:', error.message);
}

/**
 * Full ledger for one card — original value, current balance, total
 * redeemed, outstanding, and the full per-redemption history with business
 * attribution. One shared shape for both the admin ledger view and the
 * customer's own transaction history (direct user decision: the customer
 * sees this too, not just admin) — callers choose which fields to render,
 * no business/customer-specific filtering needed since a redemption's
 * location name is not sensitive information to the card's own owner.
 */
export async function getLgCardLedger(cardId) {
  const [{ data: card, error: cardErr }, { data: redemptions, error: redErr }] = await Promise.all([
    supabaseAdmin.from('lg_cards').select('*').eq('id', cardId).maybeSingle(),
    supabaseAdmin
      .from('lg_card_redemptions')
      .select('id, amount_cents, balance_before_cents, balance_after_cents, result, reject_reason, device, redeemed_at, location:locations(id, name)')
      .eq('lg_card_id', cardId)
      .order('redeemed_at', { ascending: false }),
  ]);
  if (cardErr) throw cardErr;
  if (redErr) throw redErr;
  if (!card) return null;

  const totalRedeemedCents = (redemptions ?? [])
    .filter((r) => r.result === 'success')
    .reduce((sum, r) => sum + (r.amount_cents ?? 0), 0);

  return {
    ...card,
    total_redeemed_cents: totalRedeemedCents,
    outstanding_cents: card.balance_cents,
    redemptions: redemptions ?? [],
  };
}

/**
 * Card-equivalent of lg.checkout.service.js:getGiftPaymentRow — product-
 * scoped to 'lg_card', selecting `lg_card_id` instead of `gift_instance_id`
 * (a separate function, not a parameterized shared one, since the two
 * products' payment rows carry different downstream FK columns).
 */
export async function getCardPaymentRow(paymentRowId) {
  const { data, error } = await supabaseAdmin
    .from('payments')
    .select('id, status, product, customer_email, customer_name, locale, checkout_intent_id, mollie_payment_id, lg_card_id, amount_cents')
    .eq('id', paymentRowId)
    .eq('product', 'lg_card')
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Card-equivalent of lg.checkout.service.js:getGiftInstanceRevealForPayment
 * — resolves the just-purchased card's reveal identifiers for the
 * confirmation page, once payment is confirmed.
 */
export async function getLgCardRevealForPayment(paymentRowId) {
  const { data: payment, error: paymentErr } = await supabaseAdmin
    .from('payments')
    .select('lg_card_id, mollie_payment_id')
    .eq('id', paymentRowId)
    .eq('product', 'lg_card')
    .maybeSingle();
  if (paymentErr) throw paymentErr;
  if (!payment?.lg_card_id) return null;

  const { data: card, error: cardErr } = await supabaseAdmin
    .from('lg_cards')
    .select('secure_token, gift_id_public, is_gift, recipient_name, recipient_email, delivery_mode, scheduled_at, value_cents, price_paid_cents')
    .eq('id', payment.lg_card_id)
    .maybeSingle();
  if (cardErr) throw cardErr;
  if (!card) return null;
  return { ...card, reference: payment.mollie_payment_id ?? paymentRowId };
}

/**
 * Review-doc item 6 ("LG Card") payout integration — the card-redemption
 * equivalent of lg.payout.service.js:getQualifyingGiftInstancesForPartner.
 * Returns individual un-batched REDEMPTION ROWS (not cards) at this
 * partner's locations — see migration 167's doc comment for why cards
 * batch per redemption event, not per instance.
 */
export async function getQualifyingCardRedemptionsForPartner(partnerId) {
  const { data: locations, error: locErr } = await supabaseAdmin.from('locations').select('id').eq('partner_id', partnerId);
  if (locErr) throw locErr;
  const locationIds = (locations ?? []).map((l) => l.id);
  if (!locationIds.length) return [];

  const redemptions = await fetchAllRows(() => supabaseAdmin
    .from('lg_card_redemptions')
    .select('id, location_id, amount_cents, redeemed_at, lg_card_id')
    .eq('result', 'success')
    .in('location_id', locationIds));
  redemptions.sort((a, b) => new Date(a.redeemed_at) - new Date(b.redeemed_at));

  const batchedRows = await fetchAllRowsIn('lg_card_redemption_id', redemptions.map((r) => r.id), () => supabaseAdmin
    .from('lg_payout_batch_card_redemptions')
    .select('id, lg_card_redemption_id'));

  const batchedIds = new Set(batchedRows.map((b) => b.lg_card_redemption_id));
  return redemptions.filter((r) => !batchedIds.has(r.id));
}

/**
 * Review-doc item 6 ("LG Card") — mirrors
 * lg.public.controller.js:getRevealTeaser's posture exactly: the ONLY
 * fields safe to hand over before the recipient has actually tapped
 * Unwrap — never value_cents/balance_cents/QR/redemption history. Backs
 * the same closed→open unwrap animation (item 10) a normal Gift already
 * has, now built for cards too (direct user follow-up — this didn't exist
 * at first, a disclosed v1 gap, not silently skipped).
 */
export async function getLgCardTeaser(secureToken) {
  const { data, error } = await supabaseAdmin
    .from('lg_cards')
    .select('status, is_gift, buyer_name, recipient_name, personal_message, video_message_url')
    .eq('secure_token', secureToken)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  if (!REVEALABLE_STATUSES.includes(data.status)) {
    return { status: data.status };
  }

  return {
    status: data.status,
    is_gift: data.is_gift,
    sender_name: data.buyer_name,
    recipient_name: data.recipient_name,
    personal_message: data.personal_message,
    video_message_url: data.video_message_url ?? null,
  };
}

export async function getLgCardByToken(secureToken) {
  const { data, error } = await supabaseAdmin
    .from('lg_cards')
    .select('id')
    .eq('secure_token', secureToken)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// Mirrors lg.reveal.service.js's own REVEALABLE_STATUSES — a card must have
// been through delivery at least once before it can be claimed/viewed.
const REVEALABLE_STATUSES = [
  GIFT_INSTANCE_STATUS.DELIVERED,
  GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED,
  GIFT_INSTANCE_STATUS.REDEEMED,
  GIFT_INSTANCE_STATUS.EXPIRED,
  GIFT_INSTANCE_STATUS.DELIVERY_FAILED,
];

/**
 * Review-doc item 6 ("LG Card") — mirrors
 * lg.reveal.service.js:claimGiftInstance exactly (same idempotent-outcome
 * shape, same race guard), so a gifted card's recipient gets the identical
 * "sign in and it's automatically saved to your account" behavior a normal
 * Gift's recipient already gets. See migration 168's own doc comment for
 * why this column didn't exist on lg_cards until now.
 *
 * @returns {Promise<{ outcome: 'not_found'|'already_claimed_by_you'|'claimed_by_another_account'|'claimed', id?: string }>}
 */
export async function claimLgCard(token, customerId) {
  const { data, error } = await supabaseAdmin
    .from('lg_cards')
    .select('id, status, recipient_profile_id')
    .eq('secure_token', token)
    .maybeSingle();

  if (error) throw error;
  if (!data || !REVEALABLE_STATUSES.includes(data.status)) return { outcome: 'not_found' };

  if (data.recipient_profile_id === customerId) {
    return { outcome: 'already_claimed_by_you', id: data.id };
  }
  if (data.recipient_profile_id) {
    return { outcome: 'claimed_by_another_account' };
  }

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('lg_cards')
    .update({ recipient_profile_id: customerId })
    .eq('id', data.id)
    .is('recipient_profile_id', null)
    .select('id')
    .maybeSingle();

  if (updateErr) throw updateErr;
  if (!updated) return { outcome: 'claimed_by_another_account' };

  return { outcome: 'claimed', id: updated.id };
}

const MY_CARDS_ACTIVE_STATUSES = [
  GIFT_INSTANCE_STATUS.ACTIVE,
  GIFT_INSTANCE_STATUS.SCHEDULED,
  GIFT_INSTANCE_STATUS.DELIVERED,
  GIFT_INSTANCE_STATUS.DELIVERY_FAILED,
  GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED,
];

const MY_CARD_FIELDS = 'id, gift_id_public, status, is_gift, value_cents, balance_cents, recipient_name, buyer_name, created_at, updated_at, expires_at';

/**
 * UXUI pack §13 ("My Gifts") — direct user request: same split as
 * lg.customer.service.js's listReceivedGifts/listBoughtGifts/listGiftHistory,
 * for LG Cards (kept as separate functions, not merged into those — lg_cards
 * is a structurally different table; the frontend merges both lists for
 * display, same as it already did pre-split). `lg_cards` has no
 * `schedule_cancelled_at` column (migration 165 — cards don't support
 * cancel-a-scheduled-send), so unlike the Gift version, History here is a
 * plain terminal-status check.
 */
function receivedCardOwnershipFilter(customerId) {
  return `recipient_profile_id.eq.${customerId}`;
}
function boughtCardOwnershipFilter(customerId) {
  return `and(is_gift.eq.false,buyer_profile_id.eq.${customerId})`;
}
function anyCardOwnershipFilter(customerId) {
  return `buyer_profile_id.eq.${customerId},recipient_profile_id.eq.${customerId}`;
}

function activeOwnedCardQuery(ownershipFilter, { page, limit }) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  return supabaseAdmin
    .from('lg_cards')
    .select(MY_CARD_FIELDS, { count: 'exact' })
    .or(ownershipFilter)
    .in('status', MY_CARDS_ACTIVE_STATUSES)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to);
}

export async function listReceivedCards(customerId, { page = 1, limit = 20 } = {}) {
  const { data, error, count } = await activeOwnedCardQuery(receivedCardOwnershipFilter(customerId), { page, limit });
  if (error) throw error;
  return { items: data ?? [], page, limit, total: count ?? 0 };
}

export async function listBoughtCards(customerId, { page = 1, limit = 20 } = {}) {
  const { data, error, count } = await activeOwnedCardQuery(boughtCardOwnershipFilter(customerId), { page, limit });
  if (error) throw error;
  return { items: data ?? [], page, limit, total: count ?? 0 };
}

export async function listCardHistory(customerId, { page = 1, limit = 20 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, error, count } = await supabaseAdmin
    .from('lg_cards')
    .select(MY_CARD_FIELDS, { count: 'exact' })
    .or(anyCardOwnershipFilter(customerId))
    .in('status', GIFT_INSTANCE_TERMINAL_STATUSES)
    .order('updated_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to);

  if (error) throw error;
  return { items: data ?? [], page, limit, total: count ?? 0 };
}

/**
 * Single owned card, by internal id — for the My Cards detail screen.
 * Ownership-checked first (same OR-filter listMyCards uses), then returns
 * the SAME full ledger shape (redemptions, total_redeemed, outstanding) as
 * admin/public reveal — "the customer sees their own full transaction
 * history" (direct user decision), not a bare row.
 */
export async function getMyCardById(id, customerId) {
  const { data: owned, error: ownedErr } = await supabaseAdmin
    .from('lg_cards')
    .select('id')
    .eq('id', id)
    .or(`and(is_gift.eq.false,buyer_profile_id.eq.${customerId}),recipient_profile_id.eq.${customerId}`)
    .maybeSingle();
  if (ownedErr) throw ownedErr;
  if (!owned) return null;

  return getLgCardLedger(id);
}
