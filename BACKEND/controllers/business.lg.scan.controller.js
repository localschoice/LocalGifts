/**
 * controllers/business.lg.scan.controller.js
 *
 * Business OS Scan & Redeem — authenticated second path onto the same
 * Check → Redeem → Done flow as the public routes/lg.scan.js page (which
 * keeps working as-is, scan_token-gated, for merchants who prefer it).
 * Mounted under routes/business.js, all three routes gated by
 * requireRedeemAccess (Phase 2 TASK 6 / Phase 4 TASK 14 — accepts EITHER a
 * full partner session with 'lg_redeem' OR a Redeem PIN session). Reuses
 * services/lg.scan.service.js as-is — the only difference from the public
 * flow is how the redeeming location is resolved: a Redeem PIN's fixed
 * locationId claim, or the authenticated partner's own owned location (via
 * business.lg.service.js's assertOwnedLocation) — see resolveScanLocation
 * below, shared by all three handlers.
 */

import * as lgService from '../services/business.lg.service.js';
import { checkGiftCodeRateLimited, recordRedeemLookupFailure, redeemGiftInstance, listRecentRedemptions, toPublicScanInstance } from '../services/lg.scan.service.js';
import { checkLgCardCodeRateLimited, redeemLgCard } from '../services/lg.card.service.js';
import { parseDeviceFromUserAgent } from '../utils/parseDevice.js';
import { actorTypeFromPartnerRole, ACTOR_TYPE } from '../constants/auditEvents.js';
import { sendIdempotent, releaseIdempotent } from '../middleware/requireIdempotencyKey.js';

// sendIdempotent is safe to call even on a route NOT gated by
// requireIdempotencyKey (checkGift, getRecentRedemptions) — see that
// function's doc comment.
async function requireOwnedLocation(req, res) {
  const { locationId } = req.params;
  const location = await lgService.assertOwnedLocation(locationId, req.partner.partnerId);
  if (!location) {
    await sendIdempotent(req, res, 404, { error: 'Location not found' });
    return null;
  }
  return location;
}

/**
 * Shared location resolution for ALL THREE scan endpoints now that
 * check-gift/recent also accept a Redeem PIN session (Phase 4, TASK 14 —
 * see routes/business.js's doc comment for the gap this closes). Mirrors
 * redeemGift's own existing req.redeemPin/req.partner branch exactly, so
 * all three handlers resolve "which location, and is this session allowed
 * to touch it" the same way instead of each re-deriving it.
 *
 * @returns {Promise<object|null>} the location row, or null (response
 *   already sent) if not found / PIN-location-mismatch
 */
async function resolveScanLocation(req, res) {
  if (req.redeemPin) {
    // No partner context at all for a PIN session — resolve the location
    // without an ownership filter, then confirm the PIN's own locationId
    // claim matches the URL param (rule 75: a PIN is scoped to exactly
    // one location).
    if (req.redeemPin.locationId !== req.params.locationId) {
      await sendIdempotent(req, res, 403, { error: 'pin_location_mismatch', message: 'This Redeem PIN session is not valid for this location.' });
      return null;
    }
    const location = await lgService.getLocationById(req.params.locationId);
    if (!location) {
      await sendIdempotent(req, res, 404, { error: 'Location not found' });
      return null;
    }
    return location;
  }
  return requireOwnedLocation(req, res);
}

/**
 * Review-doc item 6 ("LG Card") — same fallback as the public
 * lg.scan.controller.js: a code not found in gift_instances is tried
 * against lg_cards before reporting "not found".
 */
function toPublicCard(card, location) {
  return {
    is_lg_card: true,
    // Real bug, direct user report — see lg.scan.controller.js's own
    // identical toPublicCard for the full explanation: the redeem UI's
    // Value/Offer branching needs this `type` field to render the amount
    // input at all.
    type: 'value',
    gift_id_public: card.gift_id_public,
    status: card.status,
    live_eligibility: card.live_eligibility,
    value_cents: card.value_cents,
    balance_cents: card.balance_cents,
    expires_at: card.expires_at,
    recipient_name: card.recipient_name,
    buyer_name: card.buyer_name,
    location_name: location.name ?? null,
    // Real bug, direct user report — see lg.scan.controller.js's own
    // identical toPublicCard for the full explanation: a location that's
    // live but opted out of Accept LG Card was wrongly reported as
    // "wrong location", not "this business doesn't accept it".
    redeemable_here: location.active,
    accepts_lg_card: location.accepts_lg_card,
  };
}

// ─── GET /api/business/locations/:locationId/lg/scan/check-gift/:giftIdPublic ─

/**
 * "Check" step — read-only lookup, does not redeem anything.
 *
 * Rate-limited per location (Phase 4, TASK 16 — closes docs/
 * KNOWN_ISSUES.md #6) via `checkGiftCodeRateLimited`, the same shared
 * wrapper the public entry point uses — see that function's own doc
 * comment in lg.scan.service.js for the full posture.
 */
export const checkGift = async (req, res, next) => {
  try {
    const location = await resolveScanLocation(req, res);
    if (!location) return;

    const result = await checkGiftCodeRateLimited(req.params.giftIdPublic, location.id);

    if (result.outcome === 'rate_limited') {
      // Same generic wording/shape as the Redeem PIN's own lockout
      // response and the public entry point's identical handling above.
      return res.status(429).json({
        error: 'rate_limited',
        message: 'Too many attempts. Please wait before trying again.',
        retry_after_seconds: result.retryAfterSeconds,
      });
    }
    if (result.outcome === 'found') {
      return res.status(200).json(toPublicScanInstance(result.instance, location));
    }

    // Review-doc item 6 ("LG Card") — not a normal gift code, try lg_cards.
    const cardResult = await checkLgCardCodeRateLimited(req.params.giftIdPublic, location.id);
    if (cardResult.outcome === 'rate_limited') {
      return res.status(429).json({
        error: 'rate_limited',
        message: 'Too many attempts. Please wait before trying again.',
        retry_after_seconds: cardResult.retryAfterSeconds,
      });
    }
    if (cardResult.outcome === 'found') {
      return res.status(200).json(toPublicCard(cardResult.card, location));
    }

    const body = { error: 'Gift not found' };
    if (result.retryAfterSeconds > 0) body.retry_after_seconds = result.retryAfterSeconds;
    return res.status(404).json(body);
  } catch (error) {
    next(error);
  }
};

// ─── POST /api/business/locations/:locationId/lg/scan/redeem ──────────────────

/**
 * Requires EITHER a Redeem PIN session or a full partner session
 * (middleware/requireRedeemAccess.js, checked in routes/business.js before
 * this handler runs). Exactly one of req.redeemPin / req.partner is set.
 */
export const redeemGift = async (req, res, next) => {
  try {
    const location = await resolveScanLocation(req, res);
    if (!location) return;
    const auditActor = req.redeemPin
      ? (location.partner_id ? { partnerId: location.partner_id, actorId: null, actorType: ACTOR_TYPE.REDEEM_PIN_STAFF } : undefined)
      : { partnerId: req.partner.partnerId, actorId: req.partner.profileId, actorType: actorTypeFromPartnerRole(req.partner.role) };

    const { gift_id_public, amount_cents, expected_balance_cents } = req.body;
    if (!gift_id_public) {
      return sendIdempotent(req, res, 400, { error: 'gift_id_public is required' });
    }

    const device = parseDeviceFromUserAgent(req.headers['user-agent']);

    const outcome = await redeemGiftInstance({
      gift_id_public,
      amount_cents,
      expected_balance_cents,
      locationId: location.id,
      device,
      actor: auditActor,
    });

    if (outcome.result === 'rate_limited') {
      await releaseIdempotent(req); // a retry after the cooldown must really run, not replay this 429
      return res.status(429).json({ error: 'rate_limited', message: 'Too many attempts. Please wait before trying again.', retry_after_seconds: outcome.retryAfterSeconds });
    }

    if (outcome.result === 'rejected') {
      return sendIdempotent(req, res, 409, { error: 'Redemption rejected', reason: outcome.reason });
    }

    if (outcome.result === 'success') {
      return sendIdempotent(req, res, 200, {
        result: 'success',
        status: outcome.instance.status,
        balance_cents: outcome.instance.balance_cents,
        // #11: the confirmation screen shows what was deducted (Value only; an Offer has no amount). Part of the replayed body too.
        redeemed_cents: outcome.instance.type === 'value' ? Number(amount_cents) : null,
      });
    }

    // Review-doc item 6 ("LG Card") — not a normal gift code, try lg_cards.
    const cardOutcome = await redeemLgCard({
      gift_id_public,
      amount_cents,
      location,
      device,
    });

    if (cardOutcome.result === 'not_found') {
      await recordRedeemLookupFailure(location.id);
      return sendIdempotent(req, res, 404, { error: 'Gift not found' });
    }
    if (cardOutcome.result === 'rejected') {
      return sendIdempotent(req, res, 409, { error: 'Redemption rejected', reason: cardOutcome.reason });
    }
    return sendIdempotent(req, res, 200, {
      result: 'success',
      is_lg_card: true,
      status: cardOutcome.card.status,
      balance_cents: cardOutcome.card.balance_cents,
    });
  } catch (error) {
    // Idempotency Keys (Phase 2, TASK 5) — release on genuinely unexpected
    // failure, see middleware/requireIdempotencyKey.js.
    await releaseIdempotent(req);
    next(error);
  }
};

// ─── GET /api/business/locations/:locationId/lg/scan/recent ───────────────────

export const getRecentRedemptions = async (req, res, next) => {
  try {
    const location = await resolveScanLocation(req, res);
    if (!location) return;

    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));

    const result = await listRecentRedemptions(location.id, { page, limit });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
