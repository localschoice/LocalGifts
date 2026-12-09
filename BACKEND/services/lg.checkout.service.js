/**
 * services/lg.checkout.service.js
 *
 * Data-layer operations for the Localgifts checkout flow — TASK 18 replaced
 * the old single-call "create payment + create Mollie payment" shape with a
 * real CheckoutIntent (`lg_checkout_intents`, 128_lg_checkout_intents.sql):
 *
 *   1. createCheckoutIntent()  — POST /api/lg/checkout/intent, no Mollie call
 *   2. updateCheckoutIntent()  — PATCH .../intent/:id, personalise-mode changes,
 *                                 no Mollie call, same row every time
 *   3. createPendingGiftPayment() + Mollie payment.create() — only at the
 *      "pay" step (controllers/lg.checkout.controller.js:payCheckoutIntent),
 *      and only once per intent unless the prior payment attempt is dead
 *      (failed/canceled/expired) — see markIntentPendingPayment/reopenIntent
 *
 * `payments` is still the payment-ATTEMPT record (mirrors
 * services/checkout.service.js's pending-payment pattern, product: 'lg_gift'
 * on the shared table) — createPendingGiftPayment/updateGiftPaymentMollieId/
 * getGiftPaymentRow are unchanged in shape from before TASK 18, just now
 * linked to an intent via payments.checkout_intent_id.
 */

import { enabledValueCents } from '../lib/giftAmounts.js';
import { consumerAvailability } from '../lib/availability.js';
import { nanoid } from 'nanoid';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { canAttachVideo } from './wrapped.video.service.js';
import { VALUE_GIFT_DENOMINATIONS_CENTS, LG_GIFT_SERVICE_FEE_CENTS, LG_VIDEO_FEE_CENTS, LG_DELIVERY_MODE, LG_DEFAULT_TIMEZONE } from '../constants/localgifts.js';

const INTENT_FIELDS = 'id, payment_fee_cents, terms_snapshot, gift_template_id, lg_card_value_cents, selected_value_cents, buyer_email, buyer_name, buyer_profile_id, is_gift, recipient_name, recipient_email, personal_message, video_message_url, occasion, recipient_relationship, delivery_mode, scheduled_at, scheduled_timezone, card_style, sender_name, card_template_id, card_title, card_subtitle, card_content_version, wrapped_story_id, locale, amount_cents, service_fee_cents, video_fee_cents, currency, status, payment_id, calendar_moment_type, calendar_moment_id, calendar_moment_year, created_at, updated_at';

/**
 * Tracking option B (migration 217): runs an intent insert/update with `tracking` included only when the client sent one. If the column
 * is not there yet (migration 217 unapplied), the same write is retried without it, so the checkout never fails over tracking.
 */
async function withTrackingColumn(tracking, run) {
  if (!tracking) return run({});
  const result = await run({ tracking });
  const e = result.error;
  if (e && (e.code === 'PGRST204' || e.code === '42703') && /tracking/i.test(e.message ?? '')) {
    console.warn('[lg.checkout] lg_checkout_intents.tracking missing (migration 217 not applied); saved without tracking');
    return run({});
  }
  return result;
}

/**
 * 23 Nov 2026 brief: ONE fixed Gift Service fee of EUR 1.99 per order, on every purchase (this is `service_fee_cents` on the intent; the
 * column keeps its old name). There is no other consumer fee. The optional video is +EUR 0.99 ("Gift Service - Video").
 *
 * UXUI pack §9/§11 — the platform service fee (every checkout) and the
 * optional video fee (only when a video message is actually attached to a
 * gift-to-someone-else purchase — mirrors the existing `isGift ? ... : null`
 * gating `video_message_url` itself already uses throughout this file, since
 * "For myself" never supports a video to begin with). Reads from
 * constants/localgifts.js, not inlined, specifically so the amounts can
 * change in one place later.
 */
/** Brings an OPEN intent's stored amounts in line with the fee rules in force now (an intent created before a pricing change would otherwise show one total and charge another). */
export async function syncIntentAmounts(intent, { amountCents, serviceFeeCents, videoFeeCents, paymentFeeCents }) {
  const feeChanged = paymentFeeCents !== undefined && (intent.payment_fee_cents ?? 0) !== paymentFeeCents;
  if (intent.amount_cents === amountCents && (intent.service_fee_cents ?? 0) === serviceFeeCents && (intent.video_fee_cents ?? 0) === videoFeeCents && !feeChanged) return;
  const { error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .update({ amount_cents: amountCents, service_fee_cents: serviceFeeCents, video_fee_cents: videoFeeCents, ...(paymentFeeCents !== undefined ? { payment_fee_cents: paymentFeeCents } : {}) })
    .eq('id', intent.id)
    .eq('status', 'open');
  if (error) throw error;
}

export function resolveCheckoutFees({ videoMessageUrl } = {}) {
  return {
    // `service_fee_cents` (the column keeps its old name) is the Gift Service: EUR 1.99 on every purchase (23 Nov 2026 brief), for yourself
    // or for someone else, with or without Gift Reveal.
    serviceFeeCents: LG_GIFT_SERVICE_FEE_CENTS,
    // Gift Service - Video: only for a video this server accepted (create/update re-check it), on any purchase with a Gift Reveal.
    videoFeeCents: videoMessageUrl ? LG_VIDEO_FEE_CENTS : 0,
  };
}

/**
 * UXUI pack §5/§6 — resolves the real, trusted charge amount for a Gift
 * checkout intent. A flexible Value gift (`gift.is_flexible_value`) never
 * trusts `gift.price_cents` directly (that column only ever holds the
 * lowest tier, for catalog display) — the customer's own chosen tile,
 * `selectedValueCents`, must be present and must be one of the real
 * allowed tiers (same list the merchant wizard's own single-tile picker
 * already validates against, `VALUE_GIFT_DENOMINATIONS_CENTS`). A
 * non-flexible gift ignores `selectedValueCents` entirely — its price is
 * exactly `gift.price_cents`, same as before this pack.
 *
 * Throws a `{ status: 400, code }` shaped error on an invalid/missing
 * selection — callers (controller) turn that into a real 400, not a
 * silently-wrong charge amount.
 */
export function resolveGiftChargeAmountCents(gift, selectedValueCents, { afterPayment = false } = {}) {
  if (!gift.is_flexible_value) return gift.price_cents;

  // Client decision 11 Nov 2026: only the amounts this Gift's business enabled can be bought (not every denomination). After payment
  // (webhook issuance) the amount was already validated and charged: a business that removed it in between must not block a paid Gift,
  // so any real voucher amount is accepted there.
  const allowed = afterPayment ? VALUE_GIFT_DENOMINATIONS_CENTS : enabledValueCents(gift);
  const selected = selectedValueCents != null ? Number(selectedValueCents) : null;
  if (selected == null || !allowed.includes(selected)) {
    const err = new Error(`selected_value_cents is required for this Gift and must be one of: ${allowed.join(', ') || '(none enabled)'}`);
    err.status = 400;
    err.code = 'invalid_selected_value_cents';
    throw err;
  }
  // Direct project-owner redesign (migration 173) — the real charge is the
  // chosen tile's face value PLUS the merchant's own per-tier markup
  // ("write 5, €25 sells for €30"), computed here server-side from the
  // trusted `gifts.flexible_markup_cents` column — never from anything the
  // client sends.
  return selected + (gift.flexible_markup_cents ?? 0);
}

/**
 * Fetches a gift template for checkout validation — published, in-window,
 * in-stock only. Returns null otherwise (caller treats as "not purchasable").
 * Unchanged from pre-TASK-18 — used both at intent-create/update time (so the
 * intent's amount_cents always reflects the real current price) and again at
 * the pay step (§20.1: "re-check sellability server-side before payment
 * commit; a stale listing never guarantees purchase").
 *
 * @param {string} giftId
 * @returns {Promise<object|null>}
 */
export async function getPurchasableGift(giftId) {
  const { data, error } = await supabaseAdmin
    .from('gifts')
    .select('id, location_id, type, title_nl, title_en, price_cents, value_cents, is_flexible_value, enabled_value_cents, flexible_markup_cents, validity_days, end_date, quantity_limit, quantity_sold, status, availability_state, location:locations(active, availability_state, partner_id, partner:partners(onboarding_status, active))')
    .eq('id', giftId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  if (data.status !== 'published') return null;
  // Review 16 Oct #45 / 11 Nov: a flexible Gift without enabled amounts (the old Flexible Voucher) is not purchasable - consumerAvailability
  // below returns 'no_amounts' for it.
  // Review #10 - stopped_for_sale / not_redeemable (on the Gift or its business) / closed business: no new sales.
  if (consumerAvailability({ gift: data, location: data.location }).state !== 'live') return null;
  if (data.end_date && new Date(data.end_date) < new Date()) return null;
  if (data.quantity_limit != null && data.quantity_sold >= data.quantity_limit) return null;

  return data;
}

/**
 * Creates a new CheckoutIntent — the "open" pre-payment row a customer's
 * Personalise screens (checkout.personalise.now/later/self) read from and
 * write to. No Mollie call happens here; amount_cents is calculated
 * server-side from the gift's real price_cents (§8: never trust a
 * client-supplied amount), never from the request body.
 *
 * ⚠️ TASK 25 (migration 132): `buyerEmail` may now be `null` here — the real
 * mocks never show a buyer-email field before screen 008 (Payment), but
 * this task's own design creates the intent as soon as Personalise loads,
 * before a guest has typed one anywhere. Hard-required again, re-validated,
 * right at `payCheckoutIntent`'s real commit point (matching the existing
 * scheduled_at-lapsed re-validation pattern) — a guest can never reach an
 * actual Mollie payment without one; a signed-in customer's session email
 * fills it immediately, unaffected.
 *
 * @returns {Promise<object>} the new intent row (INTENT_FIELDS shape)
 */
export async function createCheckoutIntent({
  gift = null, // already-fetched via getPurchasableGift — caller re-checks purchasability
  // Review-doc item 6 ("LG Card") — the OTHER purchasable product this same
  // intent table now supports, mutually exclusive with `gift` (migration
  // 165's own CHECK constraint enforces this server-side too, not just
  // here). Already-fetched via getPurchasableDenomination (lg.card.service.js)
  // — same "re-check sellability server-side" posture as `gift`.
  cardDenomination = null,
  buyerEmail,
  buyerName,
  buyerProfileId = null,
  isGift = false,
  recipientName = null,
  recipientEmail = null,
  personalMessage = null,
  videoMessageUrl = null,
  occasion = null,
  recipientRelationship = null,
  deliveryMode = 'now',
  scheduledAt = null,
  locale = 'nl',
  // Review-doc item 7 ("Gift Calendar") — tags which calendar moment (if
  // any) "Find a Gift" was clicked from, so the calendar can later show a
  // real Started/Purchased/Sent status for that moment instead of a second,
  // separately-tracked flag (migration 164's own header comment). Only
  // meaningful when buyerProfileId is set — a guest's calendar isn't
  // tracked server-side at all (no account to attach it to).
  calendarMomentType = null,
  calendarMomentId = null,
  calendarMomentYear = null,
  // UXUI pack §5/§6 — only meaningful (and only ever read) when `gift` is a
  // flexible-value Gift; see resolveGiftChargeAmountCents() above.
  selectedValueCents = null,
  // #52 update - 'classic' | 'wrapped' (validated by the controller).
  cardStyle = 'classic',
  scheduledTimezone = null, // LocalGifts 1.0 section 8: the zone the buyer scheduled in (defaults to Amsterdam for a scheduled delivery)
  // LocalGifts 1.0 section 6 - the FROZEN Gift Card content ({ card_template_id, card_title, card_subtitle, card_content_version, sender_name }),
  // already validated/resolved by the controller; {} when the buyer sent none (the columns keep their defaults).
  cardFields = {},
  // Tracking option B (migration 217) - consent + campaign source, already cleaned by metaCapi.service.js:sanitizeTrackingInput. null/undefined = not written.
  tracking = undefined,
}) {
  // Real bug caught while implementing migration 173's per-tier markup —
  // `selected_value_cents` is constrained to the 4 real tile FACE values
  // (1000/2500/5000/10000); it must stay the tile the customer picked, not
  // the post-markup charge amount, or this insert would violate that CHECK
  // the moment any markup is non-zero.
  const giftChargeCents = gift ? resolveGiftChargeAmountCents(gift, selectedValueCents) : cardDenomination.price_cents;
  // UXUI pack §9/§11 — amount_cents is the TOTAL Mollie will charge (Gift +
  // platform fees), not just the Gift's own price anymore. The Gift-only
  // share (what the business is owed) is still derived separately at
  // payout time (lg.webhook.service.js:insertGiftInstance calls
  // resolveGiftChargeAmountCents directly — never amount_cents) — these two
  // fees never reach the business side.
  // #52 part B: the EUR 0.99 video fee only applies to a video this server validated (30 s / 100 MB / MP4-MOV-WebM).
  if (videoMessageUrl && !(await canAttachVideo(videoMessageUrl, null))) {
    throw Object.assign(new Error('The video has not been accepted. Upload it again or continue without a video.'), { status: 400, code: 'video_not_validated' });
  }
  const { serviceFeeCents, videoFeeCents } = resolveCheckoutFees({ videoMessageUrl });
  const amountCents = giftChargeCents + serviceFeeCents + videoFeeCents;
  const { data, error } = await withTrackingColumn(tracking, (trackingFields) => supabaseAdmin
    .from('lg_checkout_intents')
    .insert({
      ...trackingFields,
      gift_template_id: gift?.id ?? null,
      lg_card_value_cents: cardDenomination?.value_cents ?? null,
      selected_value_cents: gift?.is_flexible_value ? Number(selectedValueCents) : null,
      buyer_email: buyerEmail,
      buyer_name: buyerName ?? buyerEmail,
      buyer_profile_id: buyerProfileId,
      is_gift: isGift,
      recipient_name: recipientName,
      // 'share': the buyer shares the link themselves, so no recipient email is collected or stored.
      recipient_email: isGift && deliveryMode !== LG_DELIVERY_MODE.SHARE ? recipientEmail : null,
      personal_message: personalMessage,
      video_message_url: videoMessageUrl ?? null, // 23 Nov 2026: a Self Receive Gift Reveal may carry a video too
      occasion: occasion,
      recipient_relationship: isGift ? recipientRelationship : null,
      delivery_mode: isGift ? deliveryMode : 'now',
      scheduled_at: isGift && deliveryMode === 'scheduled' ? scheduledAt : null,
      scheduled_timezone: isGift && deliveryMode === 'scheduled' ? (scheduledTimezone ?? LG_DEFAULT_TIMEZONE) : null,
      card_style: cardStyle ?? 'classic',
      ...cardFields,
      locale,
      amount_cents: amountCents,
      service_fee_cents: serviceFeeCents,
      video_fee_cents: videoFeeCents,
      currency: 'EUR',
      status: 'open',
      calendar_moment_type: buyerProfileId ? calendarMomentType : null,
      calendar_moment_id: buyerProfileId ? calendarMomentId : null,
      calendar_moment_year: buyerProfileId ? calendarMomentYear : null,
    })
    .select(INTENT_FIELDS)
    .single());

  if (error) throw error;
  return data;
}

/**
 * Updates an existing CheckoutIntent's personalise-mode fields in place —
 * the fix for the confirmed TASK 17 bug: "changing between personalise
 * modes updates one CheckoutIntent; do not create duplicate payment intents
 * silently" (spec §7). Only allowed while the intent is still 'open' — once
 * a Mollie payment exists ('pending_payment') or the purchase is complete
 * ('paid'), the personalise data is frozen (a paid gift's rules_snapshot
 * must not retroactively change).
 *
 * amount_cents is recalculated from the gift's current price_cents on every
 * update, same as create — keeps the intent's price fresh for the (rare,
 * but possible) case where a merchant edits price while the buyer is still
 * on the Personalise screens.
 *
 * @returns {Promise<{ intent: object|null, error: 'not_found'|'not_editable'|null }>}
 */
export async function updateCheckoutIntent(intentId, gift, {
  // Review-doc item 6 ("LG Card") — see createCheckoutIntent's own comment.
  cardDenomination = null,
  isGift,
  recipientName = null,
  recipientEmail = null,
  personalMessage = null,
  videoMessageUrl,
  occasion = null,
  recipientRelationship = null,
  deliveryMode = 'now',
  scheduledAt = null,
  locale,
  buyerEmail, // undefined = "not provided in this PATCH, leave as-is"; see controller/migration 132's own comment for why this is now editable at all
  buyerName,
  // UXUI pack §5/§6 — undefined (key omitted from the PATCH body) means
  // "keep the already-saved selection" (falls back to `current.selected_value_cents`
  // below), same "omitted = unchanged" convention `buyerEmail` already
  // uses on this same function — a personalise-mode edit that has nothing
  // to do with the amount must not silently reset/require re-picking it.
  selectedValueCents = undefined,
  // #52 update - undefined = keep the saved card choice.
  cardStyle = undefined,
  scheduledTimezone = undefined, // undefined = keep the saved zone
  // LocalGifts 1.0 section 9: the Gift Calendar occasion this gift is for (undefined = leave as saved). Only an intent that belongs to an account carries it
  // (same rule as create), because the calendar only ever reads a signed-in buyer's own purchases.
  calendarMomentType = undefined,
  calendarMomentId = undefined,
  calendarMomentYear = undefined,
  // LocalGifts 1.0 section 6 - frozen card fields; only the keys present are written (omitted = keep what is saved).
  cardFields = {},
  tracking = undefined, // tracking option B (migration 217): undefined/null = keep what is saved
}) {
  const { data: current, error: fetchErr } = await supabaseAdmin
    .from('lg_checkout_intents')
    .select('id, status, locale, buyer_email, buyer_name, buyer_profile_id, video_message_url, selected_value_cents, scheduled_timezone')
    .eq('id', intentId)
    .maybeSingle();
  if (fetchErr) throw fetchErr;
  if (!current) return { intent: null, error: 'not_found' };
  if (current.status !== 'open') return { intent: null, error: 'not_editable' };

  // gift_template_id / lg_card_value_cents are NOT rewritten here — which
  // product an intent is for is fixed at creation (migration 165's own
  // CHECK constraint requires exactly one to be set, and nothing in this
  // checkout flow lets a buyer switch products mid-personalise, only
  // personalise fields). amount_cents is still refreshed from the current
  // gift/denomination price, same "stay fresh" reasoning as before — for a
  // flexible gift, "fresh" means re-validating the SAME selection (or a
  // newly-provided one) against the live allowed-tiers list, never
  // silently reverting to the display-only lowest tier.
  const effectiveSelectedValueCents = selectedValueCents !== undefined ? selectedValueCents : current.selected_value_cents;
  const giftChargeCents = gift ? resolveGiftChargeAmountCents(gift, effectiveSelectedValueCents) : cardDenomination.price_cents;
  // UXUI pack §9/§11 — same "recalculate on every update" reasoning
  // amount_cents already had, extended to the fees: toggling is_gift off,
  // or adding/removing a video, must re-price the total right away, not
  // just the Gift's own share of it.
  const effectiveVideoMessageUrl = videoMessageUrl !== undefined ? videoMessageUrl : current.video_message_url;
  // #52 part B: a newly attached video must be one the server validated (an already-saved one is not re-checked here).
  if (videoMessageUrl && videoMessageUrl !== current.video_message_url && !(await canAttachVideo(videoMessageUrl, intentId))) {
    throw Object.assign(new Error('The video has not been accepted. Upload it again or continue without a video.'), { status: 400, code: 'video_not_validated' });
  }
  const { serviceFeeCents, videoFeeCents } = resolveCheckoutFees({ videoMessageUrl: effectiveVideoMessageUrl });
  const amountCents = giftChargeCents + serviceFeeCents + videoFeeCents;
  const { data, error } = await withTrackingColumn(tracking, (trackingFields) => supabaseAdmin
    .from('lg_checkout_intents')
    .update({
      ...trackingFields,
      is_gift: isGift,
      recipient_name: recipientName,
      recipient_email: isGift && deliveryMode !== LG_DELIVERY_MODE.SHARE ? recipientEmail : null,
      personal_message: personalMessage,
      video_message_url: effectiveVideoMessageUrl,
      occasion: occasion,
      recipient_relationship: isGift ? recipientRelationship : null,
      delivery_mode: isGift ? deliveryMode : 'now',
      scheduled_at: isGift && deliveryMode === 'scheduled' ? scheduledAt : null,
      scheduled_timezone: isGift && deliveryMode === 'scheduled' ? (scheduledTimezone ?? current.scheduled_timezone ?? LG_DEFAULT_TIMEZONE) : null,
      ...(cardStyle !== undefined ? { card_style: cardStyle } : {}),
      ...(calendarMomentType && current.buyer_profile_id ? { calendar_moment_type: calendarMomentType, calendar_moment_id: calendarMomentId, calendar_moment_year: calendarMomentYear } : {}),
      ...cardFields,
      locale: locale ?? current.locale,
      amount_cents: amountCents,
      service_fee_cents: serviceFeeCents,
      video_fee_cents: videoFeeCents,
      // Same real-bug fix as createCheckoutIntent above — the raw tile
      // face value, not the post-markup charge.
      selected_value_cents: gift?.is_flexible_value ? Number(effectiveSelectedValueCents) : null,
      buyer_email: buyerEmail !== undefined ? buyerEmail : current.buyer_email,
      buyer_name: buyerName !== undefined ? buyerName : current.buyer_name,
    })
    .eq('id', intentId)
    .eq('status', 'open') // re-check in the WHERE clause too — closes the race where payment starts between the SELECT above and this UPDATE
    .select(INTENT_FIELDS)
    .maybeSingle());

  if (error) throw error;
  if (!data) return { intent: null, error: 'not_editable' };
  return { intent: data, error: null };
}

/**
 * Fetches a CheckoutIntent by id — used by the pay step, the status/resume
 * poll, and PATCH's own read-before-write.
 */
export async function getCheckoutIntent(intentId) {
  const { data, error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .select(INTENT_FIELDS)
    .eq('id', intentId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Voucher 1.0: stores the terms as the buyer saw them at the Pay step. Rewritten on every Pay, so a retry after a failed payment holds
 * the terms of that retry. Issuance copies it onto the Gift.
 */
export async function saveIntentTermsSnapshot(intentId, termsSnapshot) {
  const { error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .update({ terms_snapshot: termsSnapshot })
    .eq('id', intentId);
  if (error) throw error;
}

/**
 * Marks an intent 'pending_payment' and links the payments row that now
 * carries its live Mollie payment — done once, at the first successful pay
 * attempt. Scoped to `status = 'open'` in the WHERE clause so two concurrent
 * pay calls for the same intent can't both "win" and each create their own
 * Mollie payment; only one UPDATE affects a row, the other gets back null
 * and the controller treats that as "someone already started paying this
 * intent, go re-fetch its current state" rather than proceeding.
 */
export async function markIntentPendingPayment(intentId, paymentRowId) {
  const { data, error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .update({ status: 'pending_payment', payment_id: paymentRowId })
    .eq('id', intentId)
    .eq('status', 'open')
    .select('id')
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

/**
 * Reopens an intent after its payment attempt died (failed/canceled/
 * expired) — the CheckoutIntent itself survives per spec §8 ("retry may
 * reuse the valid CheckoutIntent"); only the dead payment attempt is
 * abandoned. payment_id is left pointing at the dead attempt for audit
 * history; the next successful pay call overwrites it via
 * markIntentPendingPayment.
 */
export async function reopenIntentAfterFailedPayment(intentId) {
  const { error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .update({ status: 'open' })
    .eq('id', intentId)
    .eq('status', 'pending_payment'); // no-op if the intent moved on (e.g. already paid by a since-superseded race) — never downgrade a paid intent
  if (error) throw error;
}

/**
 * Marks an intent 'paid' — called once, from the webhook, right after
 * insertGiftInstance() succeeds.
 */
export async function markIntentPaid(intentId) {
  const { error } = await supabaseAdmin
    .from('lg_checkout_intents')
    .update({ status: 'paid' })
    .eq('id', intentId);
  if (error) throw error;
}

/**
 * Inserts a pending payments row for an LG gift purchase, before the Mollie
 * call. mollie_payment_id gets a temporary unique placeholder, same as
 * checkout.service.js:createPendingPayment. Now linked to its CheckoutIntent
 * via checkout_intent_id (128_lg_checkout_intents.sql).
 *
 * @returns {Promise<string>} the new payments row's internal uuid
 */
export async function createPendingGiftPayment({
  checkoutIntentId,
  gift_id,
  buyer_email,
  buyer_name,
  price_cents,
  locale = 'nl',
  // Review-doc item 6 ("LG Card") — the card controller passes 'lg_card'
  // here; every existing gift-purchase call site is unaffected (default
  // unchanged).
  product = 'lg_gift',
  // Mollie Connect (migration 267): set only for a payment on the business's own account. Left out otherwise, so this insert keeps
  // working before 267 is applied (the column default is 'legacy').
  mollieAccount = null,
  mollieConnectionId = null,
  applicationFeeCents = null,
}) {
  const placeholder = `pending_${nanoid(16)}`;

  const { data, error } = await supabaseAdmin
    .from('payments')
    .insert({
      mollie_payment_id: placeholder,
      product,
      checkout_intent_id: checkoutIntentId,
      customer_email:    buyer_email,
      customer_name:     buyer_name ?? buyer_email,
      pass_type:         product, // payments.pass_type is NOT NULL with a real CHECK constraint (not free text, despite an earlier comment here claiming otherwise — found live while testing) — 'lg_gift'/'lg_card' are both explicitly allowed values, see migrations 118/166
      terms_accepted_at: new Date().toISOString(), // LG checkout has no separate terms step; brief has no terms flow for LG
      amount_cents:      price_cents,
      original_amount:   price_cents / 100,
      discount_amount:   0,
      final_amount:      price_cents / 100,
      referrer_type:     'none',
      locale,
      sequence_type:     'oneoff',
      status:             'pending',
      ...(mollieAccount ? { mollie_account: mollieAccount, mollie_connection_id: mollieConnectionId, application_fee_cents: applicationFeeCents } : {}),
      // Personalise data (mode/recipient/message/scheduled_at) lives on
      // lg_checkout_intents now, not duplicated here or in Mollie metadata —
      // the webhook reads it from the intent via payments.checkout_intent_id.
      // gift_id kept implicitly via the intent's gift_template_id.
    })
    .select('id')
    .single();

  if (error) throw error;
  return data.id;
}

/**
 * Updates the payments row with the real Mollie payment id.
 */
export async function updateGiftPaymentMollieId(paymentRowId, molliePaymentId) {
  const { error } = await supabaseAdmin
    .from('payments')
    .update({ mollie_payment_id: molliePaymentId })
    .eq('id', paymentRowId);

  if (error) throw error;
}

/**
 * Fetches a payments row by internal uuid, product-scoped to 'lg_gift', for
 * the checkout status poll and the webhook handler. Includes
 * checkout_intent_id so the webhook can resolve personalise data from the
 * intent (TASK 18 — replaces the old "read from Mollie metadata" workaround).
 */
export async function getGiftPaymentRow(paymentRowId) {
  const { data, error } = await supabaseAdmin
    .from('payments')
    // Pre-launch QA fix (point 30) — gift_instance_id/lg_processing_* added
    // (migration 156) so services/admin.lg.service.js:retryStuckLgPayment
    // can check real stuck/already-resolved state on the SAME row this
    // function already fetches, rather than a second query.
    .select('id, status, product, customer_email, customer_name, locale, checkout_intent_id, mollie_payment_id, gift_instance_id, lg_processing_failed_at, lg_processing_attempts, amount_cents')
    .eq('id', paymentRowId)
    .eq('product', 'lg_gift')
    .maybeSingle();

  if (error) throw error;
  return data;
}

/**
 * Once a payment is paid, resolves the just-created gift_instances row's
 * reveal identifiers — lets the confirmation page send the buyer straight to
 * their own reveal page (GET /api/lg/reveal/:secure_token) without needing
 * an email round-trip. Safe to expose keyed only by payment_id: the buyer is
 * the one holding it (returned to them directly by the pay step, never
 * logged or shared), same trust level as secure_token itself.
 *
 * `secure_token` is the SAME token this gift's recipient email uses too
 * (confirmed: `lg.webhook.controller.js` emails `instance.secure_token`
 * verbatim to `recipient_email` for an immediately-delivered "Give as Gift"
 * purchase) — letting the buyer view it here isn't a new information leak,
 * they already know exactly what they just bought and sent.
 * `services/lg.reveal.service.js:getRevealByToken` itself has no `is_gift`
 * restriction either (confirmed by reading it — gated purely on delivery
 * status). ⚠️ TASK 25 correction: `API_DOCS_LG.md` §5 previously stated
 * `secure_token` here "only applies to For Myself purchases" — that line
 * was stale/inaccurate against the real code and is corrected in this same
 * task's doc update, not left standing.
 *
 * ⚠️ TASK 25 addition: widened past just the two reveal identifiers to also
 * return `is_gift`/`recipient_name`/`recipient_email`/`delivery_mode`/
 * `scheduled_at`/`gift_template_id` — the confirmation page
 * (screens 009/010/011) needs these to pick which of the three variants to
 * render and what to show, and `gift_instances` (not the pre-payment
 * `lg_checkout_intents` draft) is the correct, already-fetched source of
 * truth for what was actually purchased — narrowly scoped, matches TASK 23's
 * own precedent for a justified additive field on an already-real endpoint.
 *
 * @param {string} paymentRowId
 * @returns {Promise<object|null>} gift_instances row shape (see select below), or null
 */
export async function getGiftInstanceRevealForPayment(paymentRowId) {
  // Pre-launch 50-point check #17 fix — the confirmation page (and the
  // buyer receipt email, see lg.webhook.controller.js) need the REAL
  // amount actually paid and a real order reference, not just the gift's
  // identity. `mollie_payment_id` is the same value already shown in
  // Mollie's own checkout/receipt UI and this project's admin refund
  // screens — a real, safe reference a buyer could cite, unlike
  // `gift_id_public` (a redemption credential, see the SEC-01 comment on
  // why that must never be surfaced as a "reference number").
  const { data: payment, error: paymentErr } = await supabaseAdmin
    .from('payments')
    .select('gift_instance_id, mollie_payment_id')
    .eq('id', paymentRowId)
    .eq('product', 'lg_gift')
    .maybeSingle();

  if (paymentErr) throw paymentErr;
  if (!payment?.gift_instance_id) return null;

  const { data: instance, error: instanceErr } = await supabaseAdmin
    .from('gift_instances')
    .select('secure_token, gift_id_public, gift_template_id, is_gift, recipient_name, recipient_email, delivery_mode, card_style, scheduled_at, value_cents, price_paid_cents, scheduled_timezone, status, schedule_cancelled_at, revealed_at, delivered_at, recipient_email_message_id, recipient_profile_id, location:locations(name)')
    .eq('id', payment.gift_instance_id)
    .maybeSingle();

  if (instanceErr) throw instanceErr;
  if (!instance) return null;
  return { ...instance, instance_id: payment.gift_instance_id, reference: payment.mollie_payment_id ?? paymentRowId };
}

/**
 * Fetches a gift template by id with no publish/window/stock filtering —
 * used by the webhook handler after payment has already succeeded, where
 * re-validating purchasability would be wrong (the sale already happened).
 */
export async function getGiftTemplateById(giftId) {
  // Pre-launch 50-point check #17 fix — `location:locations(name)` added
  // so the webhook handler can pass the real Business name into the
  // buyer's own purchase-confirmation email without a second query.
  const fields = 'id, location_id, type, title_nl, title_en, description_nl, description_en, offer_conditions_nl, offer_conditions_en, inclusions, image_url, images, price_cents, value_cents, reference_value_cents, reference_value_verified_at, validity_days, end_date, is_flexible_value, flexible_markup_cents, location:locations(name, address, images, card_slogan_nl, card_slogan_en, city:cities(name))';
  const read = (select) => supabaseAdmin.from('gifts').select(select).eq('id', giftId).maybeSingle();
  // "Toon waarde op de cadeaubon" (migration 242) goes into the terms snapshot; read without it while the column does not exist yet (= off).
  let { data, error } = await read(`${fields}, show_value_on_voucher`);
  if (error && /show_value_on_voucher/.test(error.message ?? '') && (error.code === '42703' || error.code === 'PGRST204' || /does not exist|schema cache/i.test(error.message ?? ''))) {
    ({ data, error } = await read(fields));
  }

  if (error) throw error;
  return data;
}
