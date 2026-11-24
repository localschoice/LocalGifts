/**
 * controllers/lg.scan.controller.js
 *
 * Staff redemption: Scan → Check → Redeem → Done (brief §7).
 * No login — the venue's scan_token (locations.scan_token) resolves the
 * redeeming location, same unauthenticated pattern as scan.controller.js's
 * deal redemption flow. Staff does not need a large separate dashboard.
 */

import { checkGiftCodeRateLimited, checkScanIpRateLimit, recordRedeemLookupFailure, recordScanIpOutcome, redeemGiftInstance, listRecentRedemptions, resolveScanLocation, toPublicScanInstance } from '../services/lg.scan.service.js';
import { checkLgCardCodeRateLimited, redeemLgCard, resolveLgCardScanLocation } from '../services/lg.card.service.js';
import { parseDeviceFromUserAgent } from '../utils/parseDevice.js';
import { sendIdempotent, releaseIdempotent } from '../middleware/requireIdempotencyKey.js';
import { actorTypeFromPartnerRole, ACTOR_TYPE } from '../constants/auditEvents.js';

/**
 * Review-doc item 6 ("LG Card") — staff scans ONE code either way; whether
 * it's a normal gift or an LG Card is discovered server-side, not chosen
 * by staff. `gift_instances.gift_id_public` and `lg_cards.gift_id_public`
 * are separate UNIQUE constraints in separate tables (not a shared
 * namespace) — a card code simply won't be found in gift_instances, so
 * this is a plain fallback lookup, not an ambiguity to resolve.
 */
function toPublicCard(card, location) {
  return {
    is_lg_card: true,
    // Real bug, direct user report: the redeem UI's Value/Offer branching
    // (local-gifts/src/app/business/redeem/verified/page.js) keys off
    // `type` — an LG Card has no type field here at all, so it fell
    // through to the UI's own "not value" fallback: mislabeled "Offer",
    // no amount input rendered at all, and a confirm attempt sent no
    // amount_cents, guaranteed to be rejected as over_balance server-side.
    // A card behaves exactly like a Value gift from the redeem screen's
    // perspective (partial-amount redemption against a running balance),
    // so `type: 'value'` is literally correct, not a workaround — `is_lg_card`
    // above is what the frontend uses to show "LG Card" instead of "Value".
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
    // Real bug, direct user report: this used to collapse TWO distinct
    // concepts into one boolean — "this location is live" (a genuine
    // wrong-location-style problem) and "this location has opted out of
    // Accept LG Card" (not a location problem at all, a settings one) —
    // so a staff member at an opted-out-but-perfectly-live location saw
    // the generic "This Gift belongs to a different location" message,
    // which is actively wrong for a platform-wide card (it belongs
    // nowhere in particular). Split into two real fields so the frontend
    // can show the correct one.
    redeemable_here: location.active,
    accepts_lg_card: location.accepts_lg_card,
  };
}

// ─── GET /api/lg/scan/location/:scan_token/gift/:gift_id_public ──────────────

/**
 * "Check" step — read-only lookup, does not redeem anything. Unchanged by
 * Redeem PIN (Phase 2, TASK 6) — still fully public, see routes/lg.scan.js.
 *
 * Rate-limited per location (Phase 4, TASK 16 — closes docs/
 * KNOWN_ISSUES.md #6) via `checkGiftCodeRateLimited`, the same shared
 * wrapper the business-authenticated entry point uses — see that
 * function's own doc comment in lg.scan.service.js for the full posture.
 */
export async function checkGift(req, res) {
  try {
    const location = await resolveScanLocation(req.params.scan_token);
    if (!location) {
      return res.status(404).json({ error: 'Invalid scan link' });
    }

    // Voucher 1.0: this route has no login, so the caller's IP gets its own limit besides the location's.
    const ipLimit = await checkScanIpRateLimit(req.ip);
    if (ipLimit.locked) {
      return res.status(429).json({ error: 'rate_limited', message: 'Too many attempts. Please wait before trying again.', retry_after_seconds: ipLimit.retryAfterSeconds });
    }

    const result = await checkGiftCodeRateLimited(req.params.gift_id_public, location.id);

    if (result.outcome === 'rate_limited') {
      // Same generic wording/shape as the Redeem PIN's own lockout
      // response (controllers/lg.redeemPin.controller.js) — no near-miss
      // or reason leaked, just "try again later".
      return res.status(429).json({
        error: 'rate_limited',
        message: 'Too many attempts. Please wait before trying again.',
        retry_after_seconds: result.retryAfterSeconds,
      });
    }
    if (result.outcome === 'found') {
      await recordScanIpOutcome(req.ip, true);
      return res.status(200).json(toPublicScanInstance(result.instance, location));
    }

    // Not a normal gift code — review-doc item 6 ("LG Card"): try the
    // separate lg_cards table before concluding "not found". Needs the
    // broader location row (active/accepts_lg_card) that resolveScanLocation
    // above doesn't fetch — a second small query, only on this fallback path.
    const cardLocation = await resolveLgCardScanLocation(req.params.scan_token);
    const cardResult = await checkLgCardCodeRateLimited(req.params.gift_id_public, location.id);

    if (cardResult.outcome === 'rate_limited') {
      return res.status(429).json({
        error: 'rate_limited',
        message: 'Too many attempts. Please wait before trying again.',
        retry_after_seconds: cardResult.retryAfterSeconds,
      });
    }
    if (cardResult.outcome === 'found') {
      await recordScanIpOutcome(req.ip, true);
      return res.status(200).json(toPublicCard(cardResult.card, cardLocation ?? location));
    }

    await recordScanIpOutcome(req.ip, false);
    const body = { error: 'Gift not found' };
    if (result.retryAfterSeconds > 0) body.retry_after_seconds = result.retryAfterSeconds;
    return res.status(404).json(body);
  } catch (err) {
    console.error('[lg.scan] checkGift error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── POST /api/lg/scan/redeem ─────────────────────────────────────────────────

/**
 * Requires EITHER a Redeem PIN session or a full partner session (Phase 2,
 * TASK 6, middleware/requireRedeemAccess.js — checked in routes/lg.scan.js
 * BEFORE this handler runs). Exactly one of req.redeemPin / req.partner is
 * set. scan_token still resolves WHICH location is being redeemed at
 * (unchanged) — this handler's added job is confirming the authenticated
 * credential is actually authorized for THAT specific location, since
 * requireRedeemAccess itself can't know the location yet (scan_token
 * arrives in the body, not the URL).
 */
export async function redeemGift(req, res) {
  try {
    const { scan_token, gift_id_public, amount_cents } = req.body;
    if (!scan_token || !gift_id_public) {
      return sendIdempotent(req, res, 400, { error: 'scan_token and gift_id_public are required' });
    }

    const location = await resolveScanLocation(scan_token);
    if (!location) {
      return sendIdempotent(req, res, 404, { error: 'Invalid scan link' });
    }

    let auditActor;
    if (req.redeemPin) {
      // A PIN is scoped to exactly one location (rule 75) — reject outright
      // if this session's locationId doesn't match the location the
      // scan_token resolved to, rather than silently redeeming at the
      // wrong location.
      if (req.redeemPin.locationId !== location.id) {
        return sendIdempotent(req, res, 403, { error: 'pin_location_mismatch', message: 'This Redeem PIN session is not valid for this location.' });
      }
      auditActor = location.partner_id ? { partnerId: location.partner_id, actorId: null, actorType: ACTOR_TYPE.REDEEM_PIN_STAFF } : undefined;
    } else {
      // Full partner session — requireRedeemAccess already confirmed the
      // lg_redeem permission; still must confirm this partner actually
      // owns THIS location (permission alone isn't ownership).
      if (location.partner_id !== req.partner.partnerId) {
        return sendIdempotent(req, res, 403, { error: 'forbidden', message: 'This location does not belong to your business.' });
      }
      auditActor = { partnerId: req.partner.partnerId, actorId: req.partner.profileId, actorType: actorTypeFromPartnerRole(req.partner.role) };
    }

    const device = parseDeviceFromUserAgent(req.headers['user-agent']);

    const outcome = await redeemGiftInstance({
      gift_id_public,
      amount_cents,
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
      });
    }

    // Not a normal gift code — review-doc item 6 ("LG Card"): try lg_cards
    // before reporting "not found". Needs the broader location row
    // (active/accepts_lg_card) resolveScanLocation above doesn't fetch —
    // same scan_token, so ownership (PIN-location / partner-location) was
    // already validated above against `location`; no need to re-check it
    // against this second lookup of the same underlying row.
    const cardLocation = await resolveLgCardScanLocation(scan_token);
    if (!cardLocation) {
      return sendIdempotent(req, res, 404, { error: 'Invalid scan link' });
    }

    const cardOutcome = await redeemLgCard({
      gift_id_public,
      amount_cents,
      location: cardLocation,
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
  } catch (err) {
    console.error('[lg.scan] redeemGift error:', err);
    // Idempotency Keys (Phase 2, TASK 5) — release on genuinely unexpected
    // failure, see middleware/requireIdempotencyKey.js.
    await releaseIdempotent(req);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

// ─── GET /api/lg/scan/location/:scan_token/recent ─────────────────────────────

export async function getRecentRedemptions(req, res) {
  try {
    const location = await resolveScanLocation(req.params.scan_token);
    if (!location) {
      return res.status(404).json({ error: 'Invalid scan link' });
    }

    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));

    const result = await listRecentRedemptions(location.id, { page, limit });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[lg.scan] getRecentRedemptions error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
