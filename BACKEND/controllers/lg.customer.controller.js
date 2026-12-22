/**
 * controllers/lg.customer.controller.js
 *
 * TASK 20 — customer-authenticated LocalGifts endpoints: My Gifts, Given
 * (Part 2), and the received-gift claim action (Part 4, RCV-02). All routes
 * this controller serves require requireCustomerAuth — see routes/lg.customer.js.
 */

import { getDeliveryJourney } from '../services/lg.homeDelivery.service.js';
import { usageGuideForInstance } from '../services/usageContact.service.js';
import {
  listReceivedGifts, MY_GIFTS_FILTERS, listBoughtGifts, listGiftHistory, listGiven, getOwnedGiftInstance, getLatestRedemption, getReviewForInstance,
  getOwnedGivenInstance, resendOrCorrectGivenDelivery, rescheduleGivenGift, cancelScheduledGivenGift,
  listSuccessfulRedemptions, GIFT_ROLE, getGiftReaction, setGiftReaction, getRevealViewerFields,
} from '../services/lg.customer.service.js';
import { revealPathForViewer } from '../lib/revealPath.js';
import { updateCustomerProfile, getCustomerSettings, updateCustomerSettings, getLgPreferences, updateLgPreferences, getOnboardingState, startOnboarding, saveOnboardingProgress, completeOnboarding, skipOnboarding } from '../services/lg.customer.profile.service.js';
import { claimGiftInstance } from '../services/lg.reveal.service.js';
import { accessTokenFrom, receiptCodeForSender } from '../services/lg.giftReceiptCode.service.js';
import { claimLgCard, listReceivedCards, listBoughtCards, listCardHistory, getMyCardById } from '../services/lg.card.service.js';
import { generateLgGiftQRBuffer } from '../lib/qr.js';
import { buildVoucherPayload, exposableGiftIdPublic, getVoucherSource, isVoucherUsable, qrCredential, sendVoucherDownloadBlock, voucherDownloadBlock, VOUCHER_DOWNLOAD_ERROR } from '../services/lg.voucher.service.js';
import { GIFT_INSTANCE_STATUS } from '../constants/localgifts.js';
import { sendIdempotent, releaseIdempotent } from '../middleware/requireIdempotencyKey.js';

// A gift instance in one of these statuses is still usable — the Detail
// screen shows an active "Use this Gift" CTA and the Use screen shows a
// real QR (§11: "Expired/refunded/already-used Gifts never expose an
// active-use CTA").
const USABLE_STATUSES = [GIFT_INSTANCE_STATUS.ACTIVE, GIFT_INSTANCE_STATUS.DELIVERED, GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED];

function parsePagination(query) {
  const page = query.page ? Math.max(1, Number(query.page)) : 1;
  const limit = query.limit ? Math.min(50, Math.max(1, Number(query.limit))) : 20;
  return { page, limit };
}

// ─── GET /api/lg/me/gifts ──────────────────────────────────────────────────

// UXUI pack §13 ("My Gifts") — direct user request: the old `tab=active|used`
// shape is replaced with the pack's own 4 tabs; Given keeps its own
// separate endpoint (GET /api/lg/me/given, unchanged shape) since it
// already has distinct detail/edit actions a shared list wouldn't fit —
// this endpoint now covers the other three (Received/Bought/History).
const MY_GIFTS_TAB_HANDLER = {
  received: listReceivedGifts,
  bought: listBoughtGifts,
  history: listGiftHistory,
};

export async function getMyGifts(req, res) {
  try {
    const { customerId } = req.customer;
    const tab = MY_GIFTS_TAB_HANDLER[req.query.tab] ? req.query.tab : 'received'; // default per spec §20.1-style "Default state" posture — same as Discover defaults to Gifts
    const { page, limit } = parsePagination(req.query);

    const filter = MY_GIFTS_FILTERS.includes(req.query.filter) ? req.query.filter : 'active';
    const result = await MY_GIFTS_TAB_HANDLER[tab](customerId, { page, limit, filter });
    return res.status(200).json({ tab, filter, ...result });
  } catch (err) {
    console.error('[lg.customer] getMyGifts error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/me/gifts/:instanceId/voucher-download ─────────────────────

/**
 * 27 Nov 2026 (client item 2): asked before every card download. Reads the Gift as it is now and answers with the holder's voucher
 * (code + QR) only while it can still be used; an expired, cancelled, refunded or used Gift gets 410 with a code, a Gift on hold 409.
 */
export async function getMyGiftVoucherDownload(req, res) {
  try {
    const { customerId } = req.customer;
    const instance = await getOwnedGiftInstance(req.params.instanceId, customerId);
    if (!instance) return res.status(404).json({ error: 'Gift not found', code: 'not_found' });
    const voucherSource = await getVoucherSource(instance.id);
    const block = voucherDownloadBlock(voucherSource)
      ?? (USABLE_STATUSES.includes(voucherSource.status) ? null : { httpStatus: 409, code: VOUCHER_DOWNLOAD_ERROR.UNAVAILABLE, status: null });
    if (block) return sendVoucherDownloadBlock(res, block);
    const qrBuffer = await generateLgGiftQRBuffer(qrCredential(voucherSource));
    const qrDataUrl = `data:image/png;base64,${qrBuffer.toString('base64')}`;
    const voucher = buildVoucherPayload(voucherSource, { viewerIsHolder: true, viewerIsPurchaser: instance.is_gift === false, qrDataUrl });
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ voucher });
  } catch (err) {
    console.error('[lg.customer] getMyGiftVoucherDownload error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/me/gifts/:instanceId ───────────────────────────────────────

/**
 * TASK 27 (Part A) — a single owned gift instance, for My Gift Detail
 * (`019`-`025`, `050`-`052`) and Use Gift (`020`/`022`). One endpoint feeds
 * both screens — same consolidation pattern TASK 26's RevealScreen.jsx
 * established, one response, the frontend branches on `status`/`type`.
 *
 * `qr_code_base64` + `latest_redemption` are only ever included when
 * actually relevant, not blanket-included on every response:
 *   - QR: only while the gift is still usable (`USABLE_STATUSES`) — a
 *     redeemed/expired/refunded gift has "no active QR or code" (mock 052),
 *     and generating one would be actively misleading, not just unused.
 *   - `latest_redemption`: only when at least one redemption has actually
 *     happened (partially_redeemed or redeemed) — feeds Detail's Activity
 *     row and Use's post-redemption confirmation; null for a never-touched
 *     active/delivered gift, since there's nothing to report yet.
 *
 * `review` (TASK 30, Part E) — only looked up for a fully `redeemed`
 * instance (the only status a review invite can exist for — see
 * `getReviewForInstance`'s own doc comment). `{ review_token, submitted_at }`
 * or `null`; lets `MyGiftDetailScreen.jsx` offer an in-app "Leave a review"/
 * "You reviewed this Gift" affordance instead of relying solely on the
 * emailed invite link.
 */
export async function getMyGiftDetail(req, res) {
  try {
    const { customerId } = req.customer;
    const instance = await getOwnedGiftInstance(req.params.instanceId, customerId);
    if (!instance) {
      return res.status(404).json({ error: 'Gift not found' });
    }

    const voucherSource = await getVoucherSource(instance.id);
    const isUsable = USABLE_STATUSES.includes(instance.status) && isVoucherUsable(voucherSource);
    const hasRedemptionHistory = instance.status === GIFT_INSTANCE_STATUS.PARTIALLY_REDEEMED || instance.status === GIFT_INSTANCE_STATUS.REDEEMED;
    const isFullyRedeemed = instance.status === GIFT_INSTANCE_STATUS.REDEEMED;

    const [qrBuffer, latestRedemption, review, redemptions, reaction, revealFields] = await Promise.all([
      isUsable ? generateLgGiftQRBuffer(qrCredential(voucherSource)) : Promise.resolve(null),
      hasRedemptionHistory ? getLatestRedemption(instance.id) : Promise.resolve(null),
      isFullyRedeemed ? getReviewForInstance(instance.id) : Promise.resolve(null),
      listSuccessfulRedemptions(instance.id),
      getGiftReaction(instance.id),
      // Gift Reveal V10: a missing row/read error only hides the optional replay link, never the Gift page
      instance.is_gift ? getRevealViewerFields(instance.id).catch(() => null) : Promise.resolve(null),
    ]);

    const qrCodeBase64 = qrBuffer ? `data:image/png;base64,${qrBuffer.toString('base64')}` : null;
    // a Self Receive Gift's holder is its purchaser; a received gift's holder is the recipient, who never sees a Surprise's value
    const voucher = buildVoucherPayload(voucherSource, { viewerIsHolder: true, viewerIsPurchaser: instance.is_gift === false, qrDataUrl: qrCodeBase64 });

    return res.status(200).json({
      ...instance,
      gift_id_public: exposableGiftIdPublic(voucherSource ?? instance, isUsable),
      role: instance.is_gift ? GIFT_ROLE.RECEIVED : GIFT_ROLE.SELF,
      redemptions,
      voucher,
      gift_code: voucher.gift_code,
      qr_code_base64: qrCodeBase64,
      latest_redemption: latestRedemption,
      review,
      reaction,
      // Gift Reveal V10: '/gifts/reveal/<token>?replay=1', only for the recipient of a gift from someone else (lib/revealPath.js)
      reveal_path: revealPathForViewer(revealFields, customerId),
      // A3 + A4: the delivery order attempts of this Gift with their committed events (recipient / self: full details)
      delivery_orders: await getDeliveryJourney(instance.id, { includePrivate: true }).catch(() => []),
      // Gebruik & Contact V2.6: "Zo gebruik je jouw Gift" (null when unreadable)
      usage_guide: await usageGuideForInstance(instance.id),
    });
  } catch (err) {
    console.error('[lg.customer] getMyGiftDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/lg/me/gifts/:instanceId/reaction (Review #1) ─────────────────

export async function postGiftReaction(req, res) {
  try {
    const reaction = await setGiftReaction(req.params.instanceId, req.customer.customerId, req.body ?? {});
    return res.status(200).json({ reaction });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
    console.error('[lg.customer] postGiftReaction error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/me/given ───────────────────────────────────────────────────

export async function getGiven(req, res) {
  try {
    const { customerId } = req.customer;
    const { page, limit } = parsePagination(req.query);

    const result = await listGiven(customerId, { page, limit });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[lg.customer] getGiven error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/me/given/:instanceId ───────────────────────────────────────

/**
 * TASK 28 (Part A) — single Given-gift detail (mocks 014/015/046). Unlike
 * getMyGiftDetail above, this includes `recipient_email`/`personal_message`
 * and the delivery-correction fields (see getOwnedGivenInstance's own doc
 * comment for why that's correct here, not a privacy regression) — no QR
 * generated (a Given gift's QR is only ever shown to the RECIPIENT, via
 * My Gift Detail/Use, never to the sender here).
 */
export async function getGivenDetail(req, res) {
  try {
    const { customerId } = req.customer;
    const instance = await getOwnedGivenInstance(req.params.instanceId, customerId);
    if (!instance) {
      return res.status(404).json({ error: 'Gift not found' });
    }
    // Review #6 - the sender's journey includes opening + redemptions and the
    // Value balance (the same ledger the recipient and the business see). The
    // recipient's QR/code is never part of this response.
    const [redemptions, reaction, voucherSource] = await Promise.all([listSuccessfulRedemptions(instance.id), getGiftReaction(instance.id), getVoucherSource(instance.id)]);
    // #52 update, "Share yourself": only for that delivery method does the sender get the Gift's link back (to copy and
    // share again); for every other method the recipient's link/token never reaches the sender (Review #21).
    const { secure_token: secureToken, recipient_profile_id: recipientProfileId, ...rest } = instance; // the recipient's account id stays private
    const shareToken = instance.delivery_mode === 'share' ? secureToken : null;
    const voucher = buildVoucherPayload(voucherSource, { viewerIsHolder: false, viewerIsPurchaser: true }); // the buyer's own view
    // A3: the sender sees delivery order progress (status + time) but never the recipient's address or phone.
    const deliveryOrders = await getDeliveryJourney(instance.id, { includePrivate: false }).catch(() => []);
    // Gift security (7 Dec 2026): the shared Gift's Receipt code for the sender, while it waits to be used (never after opening / saving).
    const receiptCode = shareToken ? await receiptCodeForSender({ ...instance, recipient_profile_id: recipientProfileId ?? null }).catch((err) => { console.error('[lg.customer] receipt code read failed (non-fatal):', err.message); return null; }) : null;
    return res.status(200).json({ ...rest, voucher, share_token: shareToken, receipt_code: receiptCode, role: GIFT_ROLE.GIVEN, redemptions, reaction, delivery_orders: deliveryOrders });
  } catch (err) {
    console.error('[lg.customer] getGivenDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/lg/me/gifts/:instanceId/resend ───────────────────────────────

/**
 * TASK 28 (Part B/C) — Resend (no body / unchanged recipientEmail) and
 * Correct (a new, different recipientEmail) share this one route — same
 * "one endpoint, caller decides which by what it sends" shape the
 * merchant/admin correct-delivery endpoints already use.
 *
 * Idempotency-Key required (reuses IDEMPOTENT_COMMAND.CORRECT_DELIVERY —
 * the exact same underlying mutation as the merchant/admin callers, just a
 * different caller/route, matching how PAY_CHECKOUT_INTENT is already
 * shared across the public/customer checkout flow) — a real email send +
 * gift_delivery_attempts write that a network retry could otherwise
 * duplicate. See routes/lg.customer.js for the middleware wiring.
 */
export async function resendOrCorrectDelivery(req, res) {
  try {
    const { customerId } = req.customer;
    const recipientEmail = req.body?.recipient_email ?? null;

    const updated = await resendOrCorrectGivenDelivery(req.params.instanceId, customerId, recipientEmail);
    return sendIdempotent(req, res, 200, updated);
  } catch (err) {
    if (err.status) {
      return sendIdempotent(req, res, err.status, { error: err.code ?? 'error', message: err.message });
    }
    console.error('[lg.customer] resendOrCorrectDelivery error:', err);
    await releaseIdempotent(req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PATCH /api/lg/me/gifts/:instanceId/schedule ────────────────────────────

/**
 * TASK 28 (Part D) — Reschedule. No Idempotency-Key (see
 * rescheduleGivenGift's own doc comment for the full reasoning: a plain
 * field update, not a duplicable external side effect).
 */
export async function rescheduleGift(req, res) {
  try {
    const { customerId } = req.customer;
    const updated = await rescheduleGivenGift(req.params.instanceId, customerId, req.body?.scheduled_at);
    return res.status(200).json(updated);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
    }
    console.error('[lg.customer] rescheduleGift error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/lg/me/gifts/:instanceId/cancel-schedule ──────────────────────

/**
 * TASK 28 (Part E) — Cancel scheduled delivery. No Idempotency-Key, same
 * reasoning as Reschedule — setting `schedule_cancelled_at` is also
 * idempotent by construction (cancelScheduledGivenGift itself no-ops a
 * second cancel rather than erroring).
 */
export async function cancelScheduledDelivery(req, res) {
  try {
    const { customerId } = req.customer;
    const updated = await cancelScheduledGivenGift(req.params.instanceId, customerId);
    return res.status(200).json(updated);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
    }
    console.error('[lg.customer] cancelScheduledDelivery error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/lg/reveal/:secure_token/claim ────────────────────────────────

export async function claimReceivedGift(req, res) {
  try {
    const { customerId, email } = req.customer;
    const outcome = await claimGiftInstance(req.params.secure_token, customerId, email, { accessToken: accessTokenFrom(req) });

    if (outcome.outcome === 'not_found') {
      return res.status(404).json({ error: 'Gift not found' });
    }
    if (outcome.outcome === 'business_account') {
      return res.status(403).json({ error: 'business_account', message: 'A business account cannot save a Gift - redeem it in the staff screen instead' });
    }
    if (outcome.outcome === 'receipt_code_required') {
      return res.status(403).json({ error: 'receipt_code_required', message: 'Enter the receipt code from the sender first' });
    }
    if (outcome.outcome === 'sender_cannot_claim') {
      return res.status(403).json({ error: 'sender_cannot_claim', message: 'You sent this Gift - only the recipient can open and redeem it' });
    }
    if (outcome.outcome === 'claimed_by_another_account') {
      return res.status(409).json({ error: 'already_claimed', message: 'This gift has already been claimed by a different account' });
    }
    // 'claimed' and 'already_claimed_by_you' are both a success from the
    // caller's point of view — claiming is idempotent for the same account.
    return res.status(200).json({ status: 'success', claimed: true });
  } catch (err) {
    console.error('[lg.customer] claimReceivedGift error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── Review-doc item 6 ("LG Card") — My Cards + claim ───────────────────────
// Mirrors getMyGifts/claimReceivedGift exactly, see lg.card.service.js's own
// doc comments for why these are separate functions from the gift ones.

// UXUI pack §13 — same tab split as getMyGifts above, for LG Cards.
const MY_CARDS_TAB_HANDLER = {
  received: listReceivedCards,
  bought: listBoughtCards,
  history: listCardHistory,
};

export async function getMyCards(req, res) {
  try {
    const { customerId } = req.customer;
    const tab = MY_CARDS_TAB_HANDLER[req.query.tab] ? req.query.tab : 'received';
    const { page, limit } = parsePagination(req.query);

    const result = await MY_CARDS_TAB_HANDLER[tab](customerId, { page, limit });
    return res.status(200).json({ tab, ...result });
  } catch (err) {
    console.error('[lg.customer] getMyCards error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function getMyCardDetail(req, res) {
  try {
    const { customerId } = req.customer;
    const card = await getMyCardById(req.params.cardId, customerId);
    if (!card) return res.status(404).json({ error: 'Card not found' });
    return res.status(200).json(card);
  } catch (err) {
    console.error('[lg.customer] getMyCardDetail error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function claimReceivedCard(req, res) {
  try {
    const { customerId } = req.customer;
    const outcome = await claimLgCard(req.params.secure_token, customerId);

    if (outcome.outcome === 'not_found') {
      return res.status(404).json({ error: 'Card not found' });
    }
    if (outcome.outcome === 'claimed_by_another_account') {
      return res.status(409).json({ error: 'already_claimed', message: 'This card has already been claimed by a different account' });
    }
    return res.status(200).json({ status: 'success', claimed: true });
  } catch (err) {
    console.error('[lg.customer] claimReceivedCard error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── PATCH /api/lg/me/profile ────────────────────────────────────────────────

/**
 * TASK 31 (Part C/D) — updates the caller's own `name` and/or `locale`.
 * Reads (Profile home, Account Details' initial form values) reuse the
 * existing `GET /api/customer/me` (LC-shared, but a genuine "who is this
 * customer" identity read, not an LC-specific feature) — this endpoint is
 * write-only, deliberately not duplicating that read.
 */
export async function patchProfile(req, res) {
  try {
    const { customerId } = req.customer;
    const updated = await updateCustomerProfile(customerId, { name: req.body?.name, locale: req.body?.locale });
    return res.status(200).json(updated);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
    }
    console.error('[lg.customer] patchProfile error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET/PATCH /api/lg/me/settings ───────────────────────────────────────────

export async function getSettings(req, res) {
  try {
    const { customerId } = req.customer;
    const settings = await getCustomerSettings(customerId);
    return res.status(200).json(settings);
  } catch (err) {
    console.error('[lg.customer] getSettings error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function patchSettings(req, res) {
  try {
    const { customerId } = req.customer;
    const updated = await updateCustomerSettings(customerId, {
      notify_transactional: req.body?.notify_transactional,
      notify_marketing: req.body?.notify_marketing,
    });
    return res.status(200).json(updated);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
    }
    console.error('[lg.customer] patchSettings error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET/PATCH /api/lg/me/preferences ────────────────────────────────────────
// UXUI pack §15 ("Profile") — direct user request: Preferences (location +
// interests), built for real and actually consumed (not stored inert) —
// see lg.public.controller.js's own Discover-recommended/default-location
// wiring for where this gets read back.

export async function getPreferences(req, res) {
  try {
    const { customerId } = req.customer;
    const preferences = await getLgPreferences(customerId);
    return res.status(200).json(preferences);
  } catch (err) {
    console.error('[lg.customer] getPreferences error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function patchPreferences(req, res) {
  try {
    const { customerId } = req.customer;
    const updated = await updateLgPreferences(customerId, {
      preferred_city_id: req.body?.preferred_city_id,
      category_slugs: req.body?.category_slugs,
      receive_subcategory_ids: req.body?.receive_subcategory_ids,
      give_same_as_receive: req.body?.give_same_as_receive,
      give_category_slugs: req.body?.give_category_slugs,
      give_subcategory_ids: req.body?.give_subcategory_ids,
    });
    return res.status(200).json(updated);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
    }
    console.error('[lg.customer] patchPreferences error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── /api/lg/me/onboarding (Review #19) ──────────────────────────────────────

function onboardingHandler(fn, label) {
  return async (req, res) => {
    try {
      const result = await fn(req.customer.customerId, req.body ?? {});
      return res.status(200).json(result);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.code ?? 'error', message: err.message });
      console.error(`[lg.customer] onboarding ${label} error:`, err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  };
}

export const getOnboarding = onboardingHandler((id) => getOnboardingState(id), 'get');
export const startOnboardingHandler = onboardingHandler((id) => startOnboarding(id), 'start');
export const saveOnboardingHandler = onboardingHandler((id, body) => saveOnboardingProgress(id, body), 'save');
export const completeOnboardingHandler = onboardingHandler((id) => completeOnboarding(id), 'complete');
export const skipOnboardingHandler = onboardingHandler((id) => skipOnboarding(id), 'skip');
