/**
 * controllers/lg.checkout.controller.js
 *
 * The public Localgifts purchase flow — TASK 18 replaced the old single-call
 * "create payment + create Mollie payment" POST /api/lg/checkout with a real
 * CheckoutIntent lifecycle (see docs/LG_USER_GAP_ANALYSIS.md open question #2
 * and this task's own CURRENT_TASK_PROMPT.md for the confirmed bug this
 * fixes: every call used to create a NEW payments row + a NEW Mollie payment,
 * so switching personalise modes before paying created duplicate live Mollie
 * payments — spec §7's "do not create duplicate payment intents silently"):
 *
 *   POST   /api/lg/checkout/intent           → createCheckoutIntent
 *   PATCH  /api/lg/checkout/intent/:id       → updateCheckoutIntent (personalise-mode changes, same row)
 *   GET    /api/lg/checkout/intent/:id       → getCheckoutIntent (resume/poll)
 *   POST   /api/lg/checkout/intent/:id/pay   → payCheckoutIntent (the ONE place a Mollie payment gets created)
 *   GET    /api/lg/checkout/:payment_id/status → lgCheckoutStatus (unchanged — confirmation-page poll)
 *
 * No cart, one gift per checkout (brief §4). No auth required — guest
 * checkout is always supported (spec §8); buyer_email is captured
 * regardless. optionalCustomerAuth on create only sets buyer_profile_id
 * opportunistically when the buyer happens to already be signed in.
 */

import { saveDefaultOccasion } from '../services/lg.revealOccasion.service.js';
import { computePaymentSurchargeCents, PAYMENT_METHOD_FEES, LG_COVERED_PAYMENT_FEE_CENTS } from '../constants/paymentFees.js';
import mollieClient from '../lib/mollie.js';
import { MOLLIE_ACCOUNT, LG_GIFT_PAYMENT_METHODS, connectSwitchActive, platformClient, webhookUrlFor } from '../lib/mollieAccounts.js';
import { getPaymentAccess } from '../services/mollieConnect.service.js';
import { mollieForPaymentRow } from '../services/molliePaymentAccount.service.js';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { sendIdempotent, releaseIdempotent } from '../middleware/requireIdempotencyKey.js';
import { assertPurchasePc4, saveIntentPc4, getIntentPc4 } from '../services/lg.homeDelivery.service.js';
import { sanitizeCardBody, saveIntentCard, getIntentCard } from '../services/lg.cardCopy.service.js';
import { normalizeCardTypeBody, saveIntentCardType, cardTypeFields, invitationMissing, selfInvitationActive, invitationTokenForInstance } from '../services/lg.giftInvitation.service.js';
import { normalizePersonalisationBody, saveIntentPersonalisationMode, getIntentPersonalisationMode, routeMismatch, getShareTokenForInstance, normalizeRevealRecipientBody, saveIntentRevealRecipient, getIntentRevealRecipient, revealRecipientFields, revealRecipientMissing, getRevealShareDelivery } from '../services/lg.purchaseFlow.service.js';
import {
  getPurchasableGift,
  createCheckoutIntent as createCheckoutIntentRow,
  updateCheckoutIntent as updateCheckoutIntentRow,
  getCheckoutIntent as getCheckoutIntentRow,
  markIntentPendingPayment,
  reopenIntentAfterFailedPayment,
  createPendingGiftPayment,
  updateGiftPaymentMollieId,
  getGiftPaymentRow,
  getGiftInstanceRevealForPayment,
  resolveGiftChargeAmountCents,
  resolveCheckoutFees, syncIntentAmounts,
  getGiftTemplateById,
  saveIntentTermsSnapshot } from '../services/lg.checkout.service.js';
import { sanitizeTrackingInput } from '../services/metaCapi.service.js';
import { buildTermsSnapshot } from '../services/lg.voucher.service.js';
import { LG_DELIVERY_MODE, LG_DELIVERY_MODES, LG_CARD_STYLE, LG_CARD_STYLES, isWrappedEnabled, LG_MAX_SCHEDULE_MONTHS, isBeyondScheduleHorizon, LG_CARD_MESSAGE_MAX, isValidTimeZone } from '../constants/localgifts.js';
import { deriveDeliveryStatus } from '../services/lg.deliveryStatus.js';
import { receiptCodeForSender } from '../services/lg.giftReceiptCode.service.js';
import { resolveCardSnapshot, normalizeCardText, cardMessageLines, CARD_MESSAGE_MAX_LINES, CARD_TITLE_MAX, CARD_SUBTITLE_MAX, CARD_SENDER_MAX } from '../services/lg.cardTemplates.service.js';
import { WRAPPED_MESSAGE_MAX } from '../constants/wrapped.js';
import { checkStoryBeforePayment } from '../services/wrapped.story.service.js';
import { GIVE_RELATIONSHIP_KEYS } from '../constants/give.js';

// Gift Matching Center: the optional "How do you know the recipient?" answer; anything unknown is treated as skipped.
const cleanRelationship = (v) => (typeof v === 'string' && GIVE_RELATIONSHIP_KEYS.includes(v) ? v : null);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A1: the message as stored and shown: newlines normalized, control characters out. null stays null, so an absent message stays absent. */
const cleanPersonalMessage = (value) => (typeof value === 'string' ? normalizeCardText(value, { multiline: true }) || null : value);

/**
 * LocalGifts 1.0 section 6 - the Gift Card content to FREEZE on the intent: { card_template_id, card_title, card_subtitle,
 * card_content_version, sender_name }. A purchase for yourself has no card (everything NULL). Only the keys the buyer actually sent are
 * returned (so a PATCH that does not touch the card keeps it); a Wrapped card keeps its own story/sender. Returns { error } for an unknown
 * or inactive template.
 */
async function buildCardFields(body, locale) {
  if (!body.is_gift) {
    // 23/24 Nov 2026: a Self Receive Gift Reveal is shown to others, so it keeps the signature the buyer typed on the card.
    const selfReveal = body.personalisation_mode === 'guided' || body.personalisation_mode === 'editor';
    const fields = { card_template_id: null, card_title: null, card_subtitle: null, card_content_version: null };
    // omitted = keep what is saved (e.g. the payment page's own save of the buyer's email); a purchase without Gift Reveal has no signature
    if (body.sender_name !== undefined) fields.sender_name = selfReveal ? (normalizeCardText(body.sender_name) || null) : null;
    return { fields };
  }
  if (body.card_style === LG_CARD_STYLE.WRAPPED) return { fields: {} };
  const fields = {};
  if (body.card_template_id === null) {
    Object.assign(fields, { card_template_id: null, card_title: null, card_subtitle: null, card_content_version: null });
  } else if (body.card_template_id !== undefined) {
    const snapshot = await resolveCardSnapshot({ templateId: body.card_template_id, title: body.card_title, subtitle: body.card_subtitle, locale });
    if (!snapshot) return { error: 'This card is no longer available. Please choose another one.' };
    Object.assign(fields, snapshot);
  }
  if (body.sender_name !== undefined) fields.sender_name = normalizeCardText(body.sender_name) || null;
  return { fields };
}
const isShare = (deliveryMode) => deliveryMode === LG_DELIVERY_MODE.SHARE; // the buyer shares the link; no recipient email

/**
 * Shared validation for both create and update — same shape the old single
 * POST /api/lg/checkout body had (unchanged field names on purpose, matches
 * this codebase's existing convention rather than renaming to the spec
 * document's own field names).
 */
function validatePersonaliseBody(body) {
  const { is_gift, recipient_email, delivery_mode, scheduled_at, card_style } = body;

  // A Gift Card message holds 500 characters; a Wrapped story keeps its own (shorter) limit.
  const messageMax = card_style === LG_CARD_STYLE.WRAPPED ? WRAPPED_MESSAGE_MAX : LG_CARD_MESSAGE_MAX;
  if (typeof body.personal_message === 'string' && body.personal_message.length > messageMax) {
    return `The personal message can be at most ${messageMax} characters`;
  }
  if (body.scheduled_timezone !== undefined && body.scheduled_timezone !== null && !isValidTimeZone(body.scheduled_timezone)) return 'scheduled_timezone must be a valid IANA time zone, e.g. Europe/Amsterdam';
  if (body.calendar_moment_type !== undefined && body.calendar_moment_type !== null) {
    const okType = body.calendar_moment_type === 'holiday' || body.calendar_moment_type === 'personal_date';
    const year = Number(body.calendar_moment_year);
    if (!okType || !UUID_RE.test(String(body.calendar_moment_id ?? '')) || !Number.isInteger(year) || year < 2000 || year > 2100) return 'calendar_moment_type / calendar_moment_id / calendar_moment_year are not a valid calendar occasion';
  }
  if (body.card_template_id !== undefined && body.card_template_id !== null && !UUID_RE.test(String(body.card_template_id))) return 'card_template_id must be a valid id';
  if (typeof body.card_title === 'string' && body.card_title.trim().length > CARD_TITLE_MAX) return `The card title can be at most ${CARD_TITLE_MAX} characters`;
  if (body.card_template_id && typeof body.personal_message === 'string' && cardMessageLines(normalizeCardText(body.personal_message, { multiline: true })) > CARD_MESSAGE_MAX_LINES) return 'This message does not fit on the card. Please remove some line breaks or shorten it.';
  if (typeof body.card_subtitle === 'string' && body.card_subtitle.trim().length > CARD_SUBTITLE_MAX) return `The card subtitle can be at most ${CARD_SUBTITLE_MAX} characters`;
  if (typeof body.sender_name === 'string' && body.sender_name.trim().length > CARD_SENDER_MAX) return `The sender name can be at most ${CARD_SENDER_MAX} characters`;

  // #52 update: the card the buyer chose. Wrapped is refused until Gift Wrapped ships.
  if (card_style !== undefined && card_style !== null) {
    if (!LG_CARD_STYLES.includes(card_style)) return `card_style must be one of: ${LG_CARD_STYLES.join(', ')}`;
    if (card_style === LG_CARD_STYLE.WRAPPED && !isWrappedEnabled()) return 'The Wrapped Giftcard is not available yet';
  }

  if (is_gift) {
    if (!isShare(delivery_mode) && recipient_email && !EMAIL_RE.test(recipient_email)) {
      return 'A valid recipient_email is required when provided';
    }
    if (!LG_DELIVERY_MODES.includes(delivery_mode)) {
      return "delivery_mode must be 'now', 'scheduled' or 'share' when is_gift is true";
    }
    if (delivery_mode === 'scheduled' && scheduled_at) {
      if (isNaN(Date.parse(scheduled_at))) {
        return 'scheduled_at must be a valid ISO 8601 timestamp';
      }
      if (new Date(scheduled_at) < new Date()) {
        return 'scheduled_at must be in the future';
      }
      if (isBeyondScheduleHorizon(scheduled_at)) {
        return `scheduled_at can be at most ${LG_MAX_SCHEDULE_MONTHS} months ahead`;
      }
    }
  }

  return null;
}

function serializeIntent(intent) {
  return {
    intent_id: intent.id,
    status: intent.status,
    gift_id: intent.gift_template_id,
    buyer_email: intent.buyer_email, // TASK 25 — Payment screen pre-fills/edits this; may be null (migration 132)
    is_gift: intent.is_gift,
    recipient_name: intent.recipient_name,
    recipient_email: intent.recipient_email,
    personal_message: intent.personal_message,
    video_message_url: intent.video_message_url,
    // Real bug found live (client-reported: occasion kept resetting after
    // Continue, even though every PATCH request body correctly carried the
    // selected value) — this response shape simply never included
    // `occasion` at all, for create, update, OR resume/poll (all three
    // routes through this same function). The DB write itself was always
    // correct (confirmed directly against the table); PersonaliseScreen's
    // own `fieldsFromIntent` reads `intent.occasion ?? ''` every time it
    // re-seeds local form state from a fresh server response (e.g. on the
    // resume GET that runs when Payment's own `occasion_required` guard
    // sends the buyer back here) — with the field missing from every one of
    // those responses, that reseed always silently wiped the just-saved
    // value back to empty, right before the buyer could ever notice.
    occasion: intent.occasion,
    recipient_relationship: intent.recipient_relationship ?? null,
    delivery_mode: intent.delivery_mode,
    scheduled_at: intent.scheduled_at,
    scheduled_timezone: intent.scheduled_timezone ?? null,
    card_style: intent.card_style ?? 'classic',
    sender_name: intent.sender_name ?? null,
    // LocalGifts 1.0 section 6 - the Gift Card the buyer chose (frozen content; null for a purchase for yourself).
    card_template_id: intent.card_template_id ?? null,
    card_title: intent.card_title ?? null,
    card_subtitle: intent.card_subtitle ?? null,
    card_content_version: intent.card_content_version ?? null,
    wrapped_story_id: intent.wrapped_story_id ?? null,
    locale: intent.locale,
    // amount_cents is the TOTAL Mollie will charge (Gift + platform fees) —
    // UXUI pack §9/§11. gift_amount_cents is derived (never stored
    // separately) so Checkout can show "Gift price" as its own line without
    // a second source of truth that could drift from amount_cents.
    amount_cents: intent.amount_cents,
    gift_amount_cents: intent.amount_cents - (intent.service_fee_cents ?? 0) - (intent.video_fee_cents ?? 0) - (intent.payment_fee_cents ?? 0),
    service_fee_cents: intent.service_fee_cents,
    video_fee_cents: intent.video_fee_cents,
    // PC-01: the buyer's "Extra betaalkosten" from the last pay attempt (0 until a method with a fee above EUR 0.50 was paid with).
    payment_fee_cents: intent.payment_fee_cents ?? 0,
    // UXUI pack §5/§6 — the flexible Value gift's confirmed tile, so the
    // frontend can re-show the right selection on a resume/poll (e.g.
    // reloading the Payment screen) instead of losing it.
    selected_value_cents: intent.selected_value_cents,
    currency: intent.currency,
  };
}

/**
 * POST /api/lg/checkout/intent
 *
 * Creates a new, editable CheckoutIntent. No Mollie call — this is the
 * Personalise-screen entry point (checkout.personalise.now/later/self all
 * land here first).
 *
 * ⚠️ TASK 25 (migration 132): `buyer_email` is now OPTIONAL here — see
 * services/lg.checkout.service.js:createCheckoutIntent's own updated doc
 * comment for why (the real mocks never show a buyer-email field before
 * Payment, screen 008, but this intent is created as soon as Personalise
 * loads). Still format-validated IF provided; hard-required again at
 * `payCheckoutIntent`, the real commit point.
 */
export async function createCheckoutIntent(req, res) {
  const { gift_id, buyer_email, buyer_name, locale = 'nl' } = req.body;

  if (!gift_id) return res.status(400).json({ error: 'gift_id is required' });
  if (buyer_email && !EMAIL_RE.test(buyer_email)) {
    return res.status(400).json({ error: 'buyer_email must be a valid email address' });
  }

  const validationError = validatePersonaliseBody(req.body) ?? normalizePersonalisationBody(req.body) ?? normalizeRevealRecipientBody(req.body) ?? normalizeCardTypeBody(req.body);
  if (validationError) return res.status(400).json({ error: validationError });
  // Gift Flow V4.4 (migration 228): personal card on/off, resolved front/back texts, emoji, name on the card.
  const cardBody = sanitizeCardBody(req.body);
  if (cardBody.error) return res.status(400).json({ error: cardBody.error });

  const gift = await getPurchasableGift(gift_id);
  if (!gift) return res.status(404).json({ error: 'This gift is no longer available' });

  // Home Delivery (migration 227): a delivery Gift can only be bought for a PC4 inside the restaurant's delivery area.
  let deliveryPc4 = null;
  try {
    deliveryPc4 = await assertPurchasePc4(gift, req.body.delivery_pc4);
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.code, message: err.message });
    throw err;
  }

  const safeLocale = ['nl', 'en'].includes(locale) ? locale : 'nl';
  const card = await buildCardFields(req.body, safeLocale);
  if (card.error) return res.status(400).json({ error: card.error, code: 'card_template_unavailable' });

  try {
    const intent = await createCheckoutIntentRow({
      gift,
      // UXUI pack §5/§6 — only meaningful for a flexible Value gift;
      // createCheckoutIntentRow/resolveGiftChargeAmountCents validate it
      // for real (400s a missing/invalid selection), this is just the
      // pass-through from the request body.
      selectedValueCents: req.body.selected_value_cents,
      // Lowercased at the API boundary — TASK 20 found that Supabase Auth
      // normalizes account emails to lowercase, but buyer_email here was
      // being stored exactly as typed; a guest checking out with any
      // uppercase in their email (mobile auto-capitalize, a pasted business
      // card address) would silently fail AUTH-01's case-sensitive match
      // later. Same normalization controllers/customer.auth.controller.js
      // already applies to every auth email (`email.trim().toLowerCase()`).
      buyerEmail: buyer_email ? buyer_email.trim().toLowerCase() : null,
      buyerName: buyer_name,
      buyerProfileId: req.customer?.customerId ?? null, // optionalCustomerAuth — opportunistic, never required (§8: guest checkout)
      isGift: !!req.body.is_gift,
      recipientName: req.body.recipient_name,
      recipientEmail: isShare(req.body.delivery_mode) ? null : req.body.recipient_email?.trim().toLowerCase(),
      cardStyle: req.body.card_style ?? 'classic',
      scheduledTimezone: req.body.scheduled_timezone ?? null,
      cardFields: card.fields,
      personalMessage: cleanPersonalMessage(req.body.personal_message),
      videoMessageUrl: req.body.video_message_url ?? null,
      // Direct user bug fix (2026-09-15, found via a live E2E test sweep):
      // the service function (services/lg.checkout.service.js:
      // createCheckoutIntent) already accepts and inserts `occasion` — this
      // controller just never read it from the request body, so an
      // occasion sent at CREATE time was silently dropped every time
      // (only the later PATCH via updateCheckoutIntent actually saved it).
      occasion: req.body.occasion,
      recipientRelationship: cleanRelationship(req.body.recipient_relationship), // Gift Matching Center (optional; unknown values are dropped)
      deliveryMode: req.body.delivery_mode ?? 'now',
      scheduledAt: req.body.scheduled_at,
      locale: safeLocale,
      // Review-doc item 7 ("Gift Calendar") — see
      // lg.checkout.service.js:createCheckoutIntent's own doc comment.
      calendarMomentType: req.body.calendar_moment_type,
      calendarMomentId: req.body.calendar_moment_id,
      calendarMomentYear: req.body.calendar_moment_year,
      tracking: sanitizeTrackingInput(req.body.tracking, req), // tracking option B: optional consent + UTM/QR source (migration 217)
    });
    if (deliveryPc4) await saveIntentPc4(intent.id, deliveryPc4);
    await saveIntentCard(intent.id, cardBody.fields);
    await saveIntentPersonalisationMode(intent.id, req.body.personalisation_mode); // 23 Nov 2026 purchase popup choice (migration 236)
    await saveIntentCardType(intent.id, req.body, intent.is_gift); // V9 (3 Dec 2026): Personal card | Invitation + the Invitation draft (migration 265)
    // 30 Nov 2026: Self Receive + Gift Reveal recipient (migration 254); V3: none with a Self Receive Invitation (shared after payment)
    await saveIntentRevealRecipient(intent.id, req.body, intent.is_gift, { invitation: await selfInvitationActive(intent.id, { isGift: intent.is_gift, mode: await getIntentPersonalisationMode(intent.id), cardEnabled: (await getIntentCard(intent.id).catch(() => null))?.card_enabled }) });
    return res.status(201).json({ ...serializeIntent(intent), delivery_pc4: deliveryPc4, ...(await getIntentCard(intent.id)), personalisation_mode: await getIntentPersonalisationMode(intent.id), ...(await revealRecipientFields(intent.id)), ...(await cardTypeFields(intent.id)) });
  } catch (err) {
    // UXUI pack §5/§6 — resolveGiftChargeAmountCents() throws a real,
    // client-facing 400 (missing/invalid selected_value_cents for a
    // flexible Value gift), not a generic server error.
    if (err.status === 400) return res.status(400).json({ error: err.message, code: err.code });
    console.error('[lg.checkout] createCheckoutIntent error:', err);
    return res.status(500).json({ error: 'Could not start checkout' });
  }
}

/**
 * PATCH /api/lg/checkout/intent/:intent_id
 *
 * Updates the SAME intent row — this is the fix for the confirmed bug:
 * switching "send later" → "for myself" before paying no longer creates a
 * second intent/payment/Mollie payment, it edits this one. Only allowed
 * while the intent is still 'open' (no Mollie payment created yet).
 */
export async function updateCheckoutIntent(req, res) {
  const { intent_id } = req.params;
  const { gift_id, locale, buyer_email, buyer_name } = req.body;

  if (!gift_id) return res.status(400).json({ error: 'gift_id is required' });
  if (buyer_email !== undefined && buyer_email !== null && !EMAIL_RE.test(buyer_email)) {
    return res.status(400).json({ error: 'buyer_email must be a valid email address' });
  }

  const validationError = validatePersonaliseBody(req.body) ?? normalizePersonalisationBody(req.body) ?? normalizeRevealRecipientBody(req.body) ?? normalizeCardTypeBody(req.body);
  if (validationError) return res.status(400).json({ error: validationError });

  const gift = await getPurchasableGift(gift_id);
  if (!gift) return res.status(404).json({ error: 'This gift is no longer available' });

  // Gift Flow V4.4 (migration 228): only the card keys present in the body are changed.
  const cardBodyUpdate = sanitizeCardBody(req.body);
  if (cardBodyUpdate.error) return res.status(400).json({ error: cardBodyUpdate.error });

  // Home Delivery: a changed PC4 is checked again (and saved) while the intent is still editable.
  let deliveryPc4Update;
  if (req.body.delivery_pc4 !== undefined) {
    try {
      deliveryPc4Update = await assertPurchasePc4(gift, req.body.delivery_pc4);
    } catch (err) {
      if (err.status === 400) return res.status(400).json({ error: err.code, message: err.message });
      throw err;
    }
  }

  const card = await buildCardFields(req.body, ['nl', 'en'].includes(locale) ? locale : 'nl');
  if (card.error) return res.status(400).json({ error: card.error, code: 'card_template_unavailable' });

  try {
    const { intent, error } = await updateCheckoutIntentRow(intent_id, gift, {
      isGift: !!req.body.is_gift,
      recipientName: req.body.recipient_name,
      recipientEmail: isShare(req.body.delivery_mode) ? null : req.body.recipient_email?.trim().toLowerCase(), // TASK 20 — see createCheckoutIntent's comment on the same normalization
      cardStyle: req.body.card_style, // undefined = keep the saved choice
      calendarMomentType: req.body.calendar_moment_type,
      calendarMomentId: req.body.calendar_moment_id,
      calendarMomentYear: req.body.calendar_moment_year,
      scheduledTimezone: req.body.scheduled_timezone ?? undefined,
      cardFields: card.fields,
      personalMessage: cleanPersonalMessage(req.body.personal_message),
      videoMessageUrl: req.body.video_message_url !== undefined ? req.body.video_message_url : undefined,
      occasion: req.body.occasion,
      recipientRelationship: cleanRelationship(req.body.recipient_relationship), // Gift Matching Center (optional; unknown values are dropped)
      deliveryMode: req.body.delivery_mode ?? 'now',
      scheduledAt: req.body.scheduled_at,
      locale,
      // ⚠️ TASK 25 (migration 132): buyer_email is now PATCH-able — the one
      // field this endpoint's own docs previously said was "fixed at
      // creation", because previously it always HAD to be known at
      // creation. undefined (key omitted) leaves it unchanged; explicitly
      // passing it (even "") updates it — see updateCheckoutIntentRow's own
      // comment for the exact semantics.
      buyerEmail: buyer_email !== undefined ? (buyer_email ? buyer_email.trim().toLowerCase() : null) : undefined,
      buyerName: buyer_name !== undefined ? (buyer_name ? buyer_name.trim() : null) : undefined,
      // UXUI pack §5/§6 — omitted entirely (key not in body) = "keep the
      // current selection," same semantics as buyerEmail above.
      selectedValueCents: req.body.selected_value_cents,
      tracking: sanitizeTrackingInput(req.body.tracking, req), // tracking option B (migration 217); omitted = keep what is saved
    });

    if (error === 'not_found') return res.status(404).json({ error: 'Checkout intent not found' });
    if (error === 'not_editable') {
      return res.status(409).json({ error: 'This checkout can no longer be edited — a payment has already been started for it' });
    }
    if (deliveryPc4Update) await saveIntentPc4(intent.id, deliveryPc4Update);
    await saveIntentCard(intent.id, cardBodyUpdate.fields);
    await saveIntentPersonalisationMode(intent.id, req.body.personalisation_mode); // undefined = keep the saved choice
    await saveIntentCardType(intent.id, req.body, intent.is_gift); // V9: undefined = keep the saved card type / draft (V3: stamped with the mode)
    // undefined = keep; cleared for a gift / without Gift Reveal; V3: cleared for a Self Receive Invitation (the buyer shares it after payment)
    const selfInvite = await selfInvitationActive(intent.id, { isGift: intent.is_gift, mode: await getIntentPersonalisationMode(intent.id), cardEnabled: (await getIntentCard(intent.id).catch(() => null))?.card_enabled });
    await saveIntentRevealRecipient(intent.id, req.body, intent.is_gift, { invitation: selfInvite });
    return res.status(200).json({ ...serializeIntent(intent), ...(await getIntentCard(intent.id)), personalisation_mode: await getIntentPersonalisationMode(intent.id), ...(await revealRecipientFields(intent.id)), ...(await cardTypeFields(intent.id)) });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message, code: err.code });
    console.error('[lg.checkout] updateCheckoutIntent error:', err);
    return res.status(500).json({ error: 'Could not update checkout', details: err.message });
  }
}

/**
 * GET /api/lg/checkout/intent/:intent_id
 *
 * Resume/poll — lets the frontend re-fetch an intent's current state (e.g.
 * after a page reload on the Payment screen, or to display the still-valid
 * amount/personalise choices before committing to pay).
 */
export async function getCheckoutIntent(req, res) {
  const intent = await getCheckoutIntentRow(req.params.intent_id);
  if (!intent) return res.status(404).json({ error: 'Checkout intent not found' });
  const deliveryPc4 = intent.gift_template_id ? await getIntentPc4(intent.id).catch(() => null) : null;
  const card = intent.gift_template_id ? await getIntentCard(intent.id).catch(() => null) : null;
  const personalisationMode = await getIntentPersonalisationMode(intent.id).catch(() => null);
  return res.status(200).json({ ...serializeIntent(intent), delivery_pc4: deliveryPc4, ...(card ?? {}), personalisation_mode: personalisationMode, ...(await revealRecipientFields(intent.id)), ...(await cardTypeFields(intent.id)) });
}

/**
 * POST /api/lg/checkout/intent/:intent_id/pay
 *
 * The ONLY place a Mollie payment is ever created for a given intent.
 * Gated by requireIdempotencyKey(PAY_CHECKOUT_INTENT) — the real handler
 * must call sendIdempotent() at every return point (see
 * middleware/requireIdempotencyKey.js's doc comment for why).
 *
 * Reuse-on-retry has two independent layers, per this task's brief:
 *   1. Idempotency-Key replay (exact same request retried) — the middleware
 *      itself returns the cached original response, this handler never runs
 *      twice for the same key.
 *   2. Intent-state reuse (a NEW key, but the intent is already
 *      'pending_payment' with a still-open Mollie payment) — this handler
 *      re-fetches that live Mollie payment and returns its still-valid
 *      checkoutUrl instead of creating a second one. Mollie's API DOES have
 *      an update-payment endpoint (`payments.update()`, confirmed via
 *      @mollie/api-client's own type definitions) — but it can only change
 *      `description`/`redirectUrl`/`cancelUrl`/`webhookUrl`/`metadata` on a
 *      still-open payment, never `amount`. Since amount is fixed per intent
 *      (server-calculated from the gift, unchanged by personalise-mode
 *      edits) and Mollie metadata carries no personalise data anymore
 *      (it lives on the intent row instead — see below), there is nothing
 *      on an existing open payment worth updating; reusing it as-is is
 *      simpler and correct.
 *
 * Re-validates purchasability AND (for a scheduled send) that scheduled_at
 * is still in the future, right here at commit — §7: "if it has become
 * invalid, block payment completion and request a new time." This is the
 * "commit" step the old single-call design only ever had by accident.
 */
/**
 * GET /api/lg/checkout/payment-methods - the payment methods Mollie has enabled on our account for a one-off EUR payment (26 Oct review,
 * item 1: the Payment step lists them). Cached for a few minutes; if Mollie cannot be reached the list is empty and the app falls back
 * to letting the buyer choose on Mollie's own page.
 */
let methodsCache = { at: 0, account: null, list: [] };
async function listEnabledMethods() {
  // Mollie Connect: after the switch-over the list comes from the LocalGifts platform account (each business's own account offers the
  // same two methods, see services/mollieConnect.service.js:syncConnection).
  const account = connectSwitchActive() ? MOLLIE_ACCOUNT.LG : MOLLIE_ACCOUNT.LEGACY;
  if (methodsCache.account === account && Date.now() - methodsCache.at < 5 * 60 * 1000) return methodsCache.list;
  const methods = await platformClient(account).methods.list({ sequenceType: 'oneoff', includeWallets: 'applepay' });
  // PC-01: each method carries its fee so the Payment step can show the buyer's "Extra betaalkosten" before they pay.
  // Client decision 8 Dec 2026: Gift purchases offer only iDEAL and Apple Pay.
  const list = [...methods]
    .filter((m) => LG_GIFT_PAYMENT_METHODS.includes(m.id))
    .map((m) => ({ id: m.id, description: m.description, image: m.image?.size2x ?? m.image?.size1x ?? null, fee: PAYMENT_METHOD_FEES[m.id] ?? null }));
  methodsCache = { at: Date.now(), account, list };
  return list;
}

async function partnerIdForLocation(locationId) {
  const { data, error } = await supabaseAdmin.from('locations').select('partner_id').eq('id', locationId).maybeSingle();
  if (error) throw error;
  return data?.partner_id ?? null;
}

export async function getCheckoutPaymentMethods(req, res) {
  try {
    return res.json({ methods: await listEnabledMethods(), lg_covered_fee_cents: LG_COVERED_PAYMENT_FEE_CENTS });
  } catch (err) {
    console.error('[lg.checkout] Mollie methods list failed:', err.message);
    return res.json({ methods: [] });
  }
}

export async function payCheckoutIntent(req, res) {
  const { intent_id } = req.params;

  try {
    const intent = await getCheckoutIntentRow(intent_id);
    if (!intent) return sendIdempotent(req, res, 404, { error: 'Checkout intent not found' });

    if (intent.status === 'paid') {
      // Already complete — not an error, just report it (mirrors PAY-01's
      // "at most one Sale/IssuedGift" guarantee: a second pay call for an
      // already-paid intent must never try to charge again).
      //
      // Client doc "LG - Review" point 5 — "opening an already completed
      // payment must show ALREADY_PAID and route the user to the purchased
      // item instead of allowing duplicate payment." `already_paid: true`
      // lets the frontend (PaymentScreen.jsx) tell this apart from a
      // fresh, first-time success so it can render the distinct
      // ALREADY_PAID state instead of the SUCCESS celebration.
      return sendIdempotent(req, res, 200, { status: 'paid', payment_id: intent.payment_id, intent_id: intent.id, already_paid: true });
    }

    const gift = await getPurchasableGift(intent.gift_template_id);
    if (!gift) {
      return sendIdempotent(req, res, 404, { error: 'This gift is no longer available' });
    }

    // Mollie Connect (8 Dec 2026): after the switch-over a Gift is paid on the business's own Mollie account. A business whose account is
    // not ready yet cannot be paid; the buyer is told and nothing is charged.
    let connectAccess = null;
    if (connectSwitchActive()) {
      const partnerId = await partnerIdForLocation(gift.location_id);
      connectAccess = partnerId ? await getPaymentAccess(partnerId).catch((err) => {
        console.error('[lg.checkout] Mollie Connect access failed:', err.code ?? err.message);
        return null;
      }) : null;
      if (!connectAccess) {
        return sendIdempotent(req, res, 409, {
          error: 'business_payments_unavailable',
          message: 'This business cannot receive payments right now. Please try again later.',
        });
      }
    }

    if (intent.is_gift && intent.delivery_mode === 'scheduled') {
      if (!intent.scheduled_at || new Date(intent.scheduled_at) < new Date()) {
        return sendIdempotent(req, res, 400, {
          error: 'scheduled_at_lapsed',
          message: 'The scheduled delivery time has passed — please choose a new time before paying.',
        });
      }
    }

    // Home Delivery: revalidated right before charging (settings may have changed since the intent was made; a bypassed UI never pays).
    try {
      await assertPurchasePc4(gift, await getIntentPc4(intent.id));
    } catch (err) {
      if (err.status === 400) return sendIdempotent(req, res, 400, { error: err.code, message: err.message });
      throw err;
    }

    if (intent.is_gift && !isShare(intent.delivery_mode) && (!intent.recipient_email || !EMAIL_RE.test(intent.recipient_email))) {
      return sendIdempotent(req, res, 400, {
        error: 'recipient_email_required',
        message: 'A valid recipient email is required before payment can be completed.',
      });
    }

    // Review #5 (recipient verification) - the buyer must have typed the recipient email twice and
    // confirmed it; the Personalise step sends that confirmation with the pay call. A direct API call
    // that skips it cannot start a payment for a gift.
    if (intent.is_gift && !isShare(intent.delivery_mode)) {
      const confirmed = String(req.body?.recipient_email_confirm ?? '').trim().toLowerCase();
      if (!confirmed || confirmed !== String(intent.recipient_email).trim().toLowerCase()) {
        return sendIdempotent(req, res, 400, {
          error: 'recipient_email_not_confirmed',
          message: 'Please confirm the recipient email (type it twice) before paying.',
        });
      }
    }

    // Occasion is now a required Personalise field (client brief — "What's
    // the occasion? *"), same re-validate-right-before-payment pattern as
    // recipient_email above: the frontend already blocks Continue without
    // one, but that alone doesn't stop a direct API call from skipping it.
    // Gift Reveal V10: choosing an occasion is optional; a gift without one is sent for the universal occasion (no extra click).
    // 23 Nov 2026 purchase flow: the route chosen in the popup is checked before charging (a purchase without Gift Reveal carries no card,
    // message or video). A Self Receive Gift Reveal gets the universal occasion too when none was picked.
    const personalisationMode = await getIntentPersonalisationMode(intent.id).catch(() => null);
    const intentCard = await getIntentCard(intent.id).catch(() => null);
    const mismatch = routeMismatch(personalisationMode, intent, intentCard);
    if (mismatch) return sendIdempotent(req, res, 400, { error: mismatch.code, message: mismatch.message });
    // 30 Nov 2026 (checkout brief 02): Self Receive with a Gift Reveal sends the Reveal to someone, so their name + email are required.
    const revealMissing = revealRecipientMissing({
      isGift: !!intent.is_gift, mode: personalisationMode, cardEnabled: intentCard?.card_enabled,
      recipient: await getIntentRevealRecipient(intent.id).catch(() => null),
      // V3 (4 Dec 2026): a Self Receive Invitation is shared by the buyer after payment, so no Reveal recipient is needed
      invitation: await selfInvitationActive(intent.id, { isGift: !!intent.is_gift, mode: personalisationMode, cardEnabled: intentCard?.card_enabled }),
    });
    if (revealMissing) return sendIdempotent(req, res, 400, { error: revealMissing.code, message: revealMissing.message });
    // V9 (3 Dec 2026): a Gift with an Invitation needs a complete invitation and an account that manages it (My invitations).
    const invMissing = await invitationMissing({ intent, mode: personalisationMode, cardEnabled: intentCard?.card_enabled });
    if (invMissing) return sendIdempotent(req, res, 400, { error: invMissing.code, message: invMissing.message, ...(invMissing.reason ? { reason: invMissing.reason } : {}) });
    if ((intent.is_gift || (personalisationMode && personalisationMode !== 'none')) && !intent.occasion) {
      intent.occasion = await saveDefaultOccasion(intent.id);
    }

    // Gift Wrapped 2.0 (#52 part B): a Wrapped order is paid with the story the buyer previewed. Re-checked against the current Gift
    // facts and prices right now; if anything changed, a new version was stored and the buyer must confirm it before paying.
    if (intent.card_style === 'wrapped') {
      const storyCheck = await checkStoryBeforePayment(intent);
      if (storyCheck.error) {
        return sendIdempotent(req, res, storyCheck.error.status, { error: storyCheck.error.code, message: storyCheck.error.message });
      }
      if (storyCheck.changed) {
        return sendIdempotent(req, res, 409, { error: 'wrapped_story_changed', message: 'Something about this gift changed. Please check your story and confirm it again before paying.' });
      }
    }

    // ⚠️ TASK 25 (migration 132): buyer_email may be null on an intent
    // created before the real mocks' own "Your email (receipt)" field
    // (Payment, screen 008) was ever shown/filled — see createCheckoutIntent's
    // doc comment. Hard-required here, at the real commit point, same
    // "re-validate right before Mollie" pattern as scheduled_at_lapsed above.
    if (!intent.buyer_email || !EMAIL_RE.test(intent.buyer_email)) {
      return sendIdempotent(req, res, 400, {
        error: 'buyer_email_required',
        message: 'A valid email address is required before payment can be completed.',
      });
    }

    if (intent.status === 'pending_payment') {
      // A Mollie payment already exists for this intent — reuse it rather
      // than creating a second one (Mollie has no way to edit/re-issue a
      // payment; the existing checkout URL is still valid until the payment
      // itself resolves or expires on Mollie's side).
      const existingPaymentRow = await getGiftPaymentRow(intent.payment_id);
      if (existingPaymentRow?.status === 'pending' && !existingPaymentRow.mollie_payment_id?.startsWith('pending_')) {
        try {
          const existingCtx = await mollieForPaymentRow(existingPaymentRow.id);
          const molliePayment = await existingCtx.client.payments.get(existingPaymentRow.mollie_payment_id, existingCtx.params);
          if (molliePayment.status === 'open' || molliePayment.status === 'pending') {
            const checkoutUrl = molliePayment._links.checkout?.href;
            if (checkoutUrl) {
              return sendIdempotent(req, res, 200, { checkoutUrl, payment_id: intent.payment_id, intent_id: intent.id });
            }
          }
        } catch (mollieErr) {
          console.error('[lg.checkout] payCheckoutIntent: failed to re-fetch existing Mollie payment, will start a new attempt:', mollieErr.message);
        }
      }
      // The prior attempt is dead (failed/canceled/expired/not found) —
      // reopen the intent so a fresh payment attempt can be created below.
      // The CheckoutIntent itself survives per §8; only the dead attempt is abandoned.
      await reopenIntentAfterFailedPayment(intent_id);
    }

    // ── Create a fresh payment attempt for this intent ─────────────────────
    // Real, serious bug found live (direct user report — charged €10 after
    // choosing €70 at the real Mollie checkout): this used to read
    // `gift.price_cents` DIRECTLY — the gift template's bare lowest-tier
    // display price — completely bypassing `resolveGiftChargeAmountCents`'s
    // own flexible-value markup math. The CheckoutIntent's own `amount_cents`
    // was already correct (verified live, €70) the whole time; this, the
    // actual Mollie-payment-creation step, simply never read it. Re-derived
    // here (not just trusting `intent.amount_cents` blindly) for the same
    // "re-validate right before Mollie" reason this file already
    // re-validates scheduled_at/occasion/buyer_email at this exact commit
    // point — `gift.price_cents`/`flexible_markup_cents` could have
    // genuinely changed since the intent was created.
    const giftChargeCents = resolveGiftChargeAmountCents(gift, intent.selected_value_cents);
    // UXUI pack §9/§11 — the real total Mollie charges includes the
    // platform's own service fee (every order) and video fee (if a video
    // was attached), re-derived here from the intent's own already-
    // persisted is_gift/video_message_url, same "re-validate right before
    // Mollie" reasoning as giftChargeCents above. These two fees are never
    // part of what the business is owed (lg.webhook.service.js:
    // insertGiftInstance's own price_paid_cents stays gift-only).
    const { serviceFeeCents, videoFeeCents } = resolveCheckoutFees({ videoMessageUrl: intent.video_message_url });
    // Optional: the method the buyer picked on our Payment step. Only a method Mollie really has enabled is passed on; anything else
    // (or no choice) leaves the choice to Mollie's hosted page, exactly as before.
    let chosenMethod;
    if (typeof req.body?.method === 'string') {
      try { chosenMethod = (await listEnabledMethods()).find((m) => m.id === req.body.method)?.id; } catch { chosenMethod = undefined; }
    }
    if (connectAccess && chosenMethod && !connectAccess.methods.includes(chosenMethod)) chosenMethod = undefined;
    // PC-01 (06 Nov master pack): LocalGifts covers the first EUR 0.50 of the provider fee; only the excess for the chosen method is added
    // (shown to the buyer on the Payment step before this call). constants/paymentFees.js.
    const orderCents = giftChargeCents + serviceFeeCents + videoFeeCents;
    const paymentFeeCents = computePaymentSurchargeCents(chosenMethod, orderCents);
    const chargeAmountCents = orderCents + paymentFeeCents;
    await syncIntentAmounts(intent, { amountCents: chargeAmountCents, serviceFeeCents, videoFeeCents, paymentFeeCents });
    // Voucher 1.0: freeze the terms at the moment the buyer commits, not when the webhook arrives. Issuance rebuilds them if this fails,
    // so a failure here must not block the payment.
    try {
      const fullGift = await getGiftTemplateById(gift.id);
      await saveIntentTermsSnapshot(intent.id, buildTermsSnapshot(fullGift, fullGift.location, {
        valueCents: gift.is_flexible_value && intent.selected_value_cents != null ? intent.selected_value_cents : gift.value_cents,
        priceCents: giftChargeCents,
      }));
    } catch (snapshotErr) {
      console.error('[lg.checkout] terms snapshot failed (non-fatal, rebuilt at issuance):', snapshotErr.message);
    }
    const amountValue = (chargeAmountCents / 100).toFixed(2);
    const title = intent.locale === 'en' ? gift.title_en : gift.title_nl;

    // UXUI pack §5/§6 follow-up (direct user report) — on Mollie's own
    // checkout page, the buyer only ever saw the Gift's generic (and for a
    // Flexible Value gift, auto-generated/confusing) title — no indication
    // of the actual credit being bought, even though the amount charged
    // includes the business's own markup on top of it. Shown here, not
    // just downstream, since this is the one description Mollie's own UI
    // displays verbatim.
    const mollieDescription = gift.is_flexible_value && intent.selected_value_cents != null
      ? `Localgifts — €${(intent.selected_value_cents / 100).toFixed(0)} Gift (Choice)`
      : `Localgifts — ${title}`;

    // Mollie Connect: the Gift service fee and the video fee go to LocalGifts as the application fee; the Gift value (and the payment
    // surcharge, which covers the business's own Mollie fee) stays with the business.
    const applicationFeeCents = connectAccess ? serviceFeeCents + videoFeeCents : null;
    const paymentRowId = await createPendingGiftPayment({
      checkoutIntentId: intent.id,
      gift_id: gift.id,
      buyer_email: intent.buyer_email,
      buyer_name: intent.buyer_name,
      price_cents: chargeAmountCents,
      locale: intent.locale,
      ...(connectAccess ? { mollieAccount: MOLLIE_ACCOUNT.CONNECT, mollieConnectionId: connectAccess.connectionId, applicationFeeCents } : {}),
    });

    const claimed = await markIntentPendingPayment(intent.id, paymentRowId);
    if (!claimed) {
      // Lost a race against a concurrent pay call for the same intent — our
      // freshly-created payments row is now orphaned (never linked to a
      // Mollie payment, harmless). Report the winner's state instead of
      // creating a second Mollie payment.
      const winning = await getCheckoutIntentRow(intent.id);
      return sendIdempotent(req, res, 409, {
        error: 'payment_already_in_progress',
        message: 'A payment for this checkout was already started by another request.',
        intent_id: winning.id,
        payment_id: winning.payment_id,
      });
    }

    let molliePayment;
    try {
      // Only iDEAL and Apple Pay (client decision 8 Dec 2026): a picked method, else the allowed ones the account really has enabled.
      let offeredMethods = [];
      if (!chosenMethod) {
        try { offeredMethods = (await listEnabledMethods()).map((m) => m.id); } catch { offeredMethods = []; }
        if (connectAccess) offeredMethods = offeredMethods.filter((m) => connectAccess.methods.includes(m));
      }
      const paymentClient = connectAccess ? connectAccess.client : mollieClient;
      molliePayment = await paymentClient.payments.create({
        amount: { currency: 'EUR', value: amountValue },
        description: mollieDescription,
        ...(chosenMethod ? { method: chosenMethod } : (offeredMethods.length ? { method: offeredMethods } : {})),
        ...(connectAccess ? {
          profileId: connectAccess.profileId,
          ...(connectAccess.testmode ? { testmode: true } : {}),
          ...(applicationFeeCents > 0 ? { applicationFee: { amount: { currency: 'EUR', value: (applicationFeeCents / 100).toFixed(2) }, description: 'LocalGifts Gift service' } } : {}),
        } : {}),
        // ⚠️ TASK 25 correction: was `/lg/thank-you`, a path that never
        // existed in the frontend's own route map (`customerRoutes.js`
        // mapped screens 009/010/011 to a giftId-keyed
        // `/checkout/[giftId]/success/...` shape — but Mollie's redirect
        // only ever carries `payment_id`, never a giftId, so that mapping
        // was unreachable from here). `/checkout/thank-you` is the real,
        // payment_id-only-keyed page this task builds; customerRoutes.js's
        // 009/010/011 entries are corrected to match in the same task.
        // Direct user bug fix (2026-09-15, live production report): this
        // used FRONTEND_URL (Locals Choice, the OTHER app) — same wrong-app
        // Mollie-redirect bug already found and fixed in
        // lg.subscription.service.js's own redirectUrl. A gift buyer
        // completing payment here landed on the LC app instead of
        // LocalGifts. LG_FRONTEND_URL is LocalGifts' own frontend.
        redirectUrl: `${process.env.LG_FRONTEND_URL}/checkout/thank-you?payment_id=${paymentRowId}`,
        webhookUrl:  webhookUrlFor(connectAccess ? MOLLIE_ACCOUNT.CONNECT : MOLLIE_ACCOUNT.LEGACY),
        metadata: {
          paymentRowId,
          intentId: intent.id,
          product: 'lg_gift',
          // Personalise data (mode/recipient/message/scheduled_at) is no
          // longer duplicated here — the webhook reads it from
          // lg_checkout_intents via payments.checkout_intent_id. Only
          // identifiers needed to route the webhook stay in Mollie metadata.
        },
      });
    } catch (mollieErr) {
      console.error('[lg.checkout] Mollie payment creation failed:', mollieErr);
      await reopenIntentAfterFailedPayment(intent.id);
      return sendIdempotent(req, res, 500, { error: 'Payment initiation failed' });
    }

    await updateGiftPaymentMollieId(paymentRowId, molliePayment.id);

    const checkoutUrl = molliePayment._links.checkout?.href;
    if (!checkoutUrl) {
      // TASK 34, SEC-01 fix (2026-09-06): was logging the full Mollie
      // payment object — no raw card data (Mollie's hosted-checkout
      // architecture never sends that to a merchant backend at all), but
      // it does carry the intent's own metadata (buyer email, gift id).
      // Logs only the payment's own id/status now, matching spec §4/§16's
      // "no ... full payment data" rule.
      console.error('[lg.checkout] Mollie returned no checkout URL:', { id: molliePayment.id, status: molliePayment.status });
      return sendIdempotent(req, res, 500, { error: 'Payment initiation failed' });
    }

    return sendIdempotent(req, res, 200, { checkoutUrl, payment_id: paymentRowId, intent_id: intent.id });
  } catch (err) {
    console.error('[lg.checkout] payCheckoutIntent unexpected error:', err);
    await releaseIdempotent(req);
    return res.status(500).json({ error: 'Payment initiation failed' });
  }
}

/**
 * GET /api/lg/checkout/:payment_id/status
 *
 * Confirmation-page poll while waiting on the Mollie redirect/webhook race —
 * same "purchase recovery" concern documented for passes. Once paid, also
 * resolves the buyer's own reveal link (secure_token/gift_id_public) so the
 * confirmation page can send them straight to it. Unchanged by TASK 18 —
 * still keyed by payment_id, still returned by the pay step.
 *
 * ⚠️ TASK 25 addition: the response now also carries `gift_id`, `is_gift`,
 * `recipient_name`, `recipient_email`, `delivery_mode`, and `scheduled_at`
 * — this is now also the frontend's `/checkout/thank-you` confirmation-page
 * endpoint (see this task's own routing-mismatch fix, `payCheckoutIntent`'s
 * `redirectUrl`), which needs these for TWO real cases: picking between the
 * three confirmation variants once `status: "paid"` (Sent/Scheduled/Myself,
 * screens 009/010/011) — not just "For Myself" as this endpoint's docs
 * previously, incorrectly, claimed (see getGiftInstanceRevealForPayment's
 * own updated comment) — AND rendering the Payment Failed screen (045)'s
 * own gift/recipient summary when status is failed/canceled/expired, where
 * no `gift_instances` row exists yet (PAY-02: a failed payment creates
 * zero). For a non-paid status these fields are sourced from the
 * CheckoutIntent instead (same shape, always exists once `pay` was ever
 * attempted) rather than gift_instances.
 */
export async function lgCheckoutStatus(req, res) {
  const { payment_id } = req.params;

  const payment = await getGiftPaymentRow(payment_id);
  if (!payment) {
    return res.status(404).json({ error: 'Payment not found' });
  }

  if (payment.status !== 'paid') {
    const intent = payment.checkout_intent_id ? await getCheckoutIntentRow(payment.checkout_intent_id) : null;
    return res.status(200).json({
      status: payment.status,
      gift_id: intent?.gift_template_id ?? null,
      is_gift: intent?.is_gift ?? false,
      recipient_name: intent?.recipient_name ?? null,
      recipient_email: intent?.recipient_email ?? null,
      delivery_mode: intent?.delivery_mode ?? null,
      card_style: intent?.card_style ?? 'classic',
      scheduled_at: intent?.scheduled_at ?? null,
      // UXUI pack §5/§6 — real bug found live (direct user report): this
      // never returned the intent's own committed `amount_cents` at all,
      // so a flexible Value gift's pending/failed/expired/cancelled
      // confirmation screens had nothing but the gift template's bare
      // base price to fall back to — same class of bug as the Personalise/
      // Payment screens' own gift-summary card, just one layer further
      // along the flow (a payment attempt that didn't succeed).
      amount_cents: intent?.amount_cents ?? null,
      // UXUI pack §9/§11 — the Gift's own share of amount_cents, same
      // derivation as serializeIntent's gift_amount_cents, so a retry
      // screen's gift-summary card can show the Gift's own price rather
      // than the fee-inclusive total (which belongs in the breakdown, not
      // the summary card — matches the Checkout screen's own split).
      gift_amount_cents: intent ? intent.amount_cents - (intent.service_fee_cents ?? 0) - (intent.video_fee_cents ?? 0) - (intent.payment_fee_cents ?? 0) : null,
      // UXUI pack §5/§6 follow-up (direct user report) — same gap as
      // amount_cents above, one layer earlier: a Flexible Value gift's
      // pending/failed/expired/cancelled confirmation card had no way to
      // show the actual credit being bought, only the amount being charged.
      value_cents: intent?.selected_value_cents ?? null,
      // UXUI pack §9/§11 — the fee breakdown, so a retry on a failed/
      // cancelled/expired attempt can show the same itemized total Checkout
      // itself showed (amount_cents already includes both).
      service_fee_cents: intent?.service_fee_cents ?? null,
      video_fee_cents: intent?.video_fee_cents ?? null,
    });
  }

  const reveal = await getGiftInstanceRevealForPayment(payment_id);
  // Review #21 (Prevent sender redemption): this endpoint is keyed only by
  // payment_id, i.e. the BUYER's own confirmation page. For a Gift bought for
  // someone else the reveal link/code belong to the RECIPIENT and must never
  // reach the sender; only a purchase "for myself" (buyer = recipient) gets them.
  const buyerIsRecipient = reveal ? reveal.is_gift === false : false;
  // #52 update, "Share yourself": the buyer chose to hand the Gift over personally, so for that delivery method (and only
  // that one) the Gift's link IS returned to the buyer, to copy and share. A sender still cannot claim their own Gift
  // (lg.reveal.service.js: sender_cannot_claim).
  const buyerSharesLink = reveal ? reveal.is_gift === true && reveal.delivery_mode === LG_DELIVERY_MODE.SHARE : false;
  return res.status(200).json({
    status: payment.status,
    card_style: reveal?.card_style ?? 'classic',
    secure_token: buyerIsRecipient || buyerSharesLink ? (reveal?.secure_token ?? null) : null,
    gift_id_public: buyerIsRecipient ? (reveal?.gift_id_public ?? null) : null,
    // 23 Nov 2026: Self Receive + Gift Reveal - the separate Reveal-only link the buyer may share (never for a gift to someone else).
    reveal_share_token: buyerIsRecipient ? await getShareTokenForInstance(reveal?.instance_id).catch(() => null) : null,
    // 30 Nov 2026: to whom the Gift Reveal is emailed (name only), so the thank-you page can say so
    reveal_share_recipient_name: buyerIsRecipient ? ((await getRevealShareDelivery(reveal?.instance_id).catch(() => null))?.recipient_name ?? null) : null,
    // Self Receive checkout V3 (4 Dec 2026): the buyer's own invitation link, shared through the existing invitation sharing (never for a
    // gift to someone else: that invitation belongs to the recipient's Reveal)
    ...(await (async () => {
      const inv = buyerIsRecipient ? await invitationTokenForInstance(reveal?.instance_id).catch(() => null) : null;
      return { invitation_token: inv?.token ?? null, invitation_title: inv?.title ?? null };
    })()),
    gift_id: reveal?.gift_template_id ?? null,
    is_gift: reveal?.is_gift ?? false,
    recipient_name: reveal?.recipient_name ?? null,
    recipient_email: reveal?.recipient_email ?? null,
    delivery_mode: reveal?.delivery_mode ?? null,
    // LocalGifts 1.0 section 8: Ready to Share / Scheduled / Sending / Accepted by Email Provider / Delivery Failed / Cancelled / Gift Opened.
    delivery_status: reveal ? deriveDeliveryStatus(reveal) : null,
    scheduled_at: reveal?.scheduled_at ?? null,
    scheduled_timezone: reveal?.scheduled_timezone ?? null,
    // Pre-launch 50-point check #17 fix — the real amount PAID and a real
    // order reference, for the confirmation page's own proof-of-purchase.
    // Deliberately NOT `gift.price_cents` (the gift template's CURRENT
    // price, which can legitimately change after this purchase) — this is
    // the actual amount this specific instance was bought for.
    price_paid_cents: reveal?.price_paid_cents ?? null,
    // UXUI pack §5/§6 follow-up (direct user report) — the real credit the
    // instance was created with, distinct from price_paid_cents (which
    // includes the business's own markup for a Flexible Value gift).
    value_cents: reveal?.value_cents ?? null,
    location_name: reveal?.location?.name ?? null,
    reference: reveal?.reference ?? null,
    // Gift security (7 Dec 2026): the shared Gift's Receipt code, shown next to (never inside) the share message
    receipt_code: buyerSharesLink
      ? await receiptCodeForSender({ id: reveal.instance_id, is_gift: true, delivery_mode: reveal.delivery_mode, status: reveal.status, recipient_profile_id: reveal.recipient_profile_id ?? null })
        .catch((err) => { console.error('[lg.checkout] receipt code read failed (non-fatal):', err.message); return null; })
      : null,
  });
}
