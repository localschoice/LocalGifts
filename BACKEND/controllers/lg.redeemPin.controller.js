/**
 * controllers/lg.redeemPin.controller.js
 *
 * Public-ish Redeem PIN verification (Phase 2, TASK 6) — a physical
 * terminal, not necessarily a logged-in browser, exchanges a location id
 * + PIN for a short-lived Redeem PIN session token. Mounted in
 * routes/lg.js under /api/lg — no auth required to CALL this endpoint
 * (that would be circular — you need this endpoint precisely because you
 * don't have any other session yet), but the PIN itself is the credential
 * being checked, rate-limited per services/rateLimit.service.js.
 */

import { verifyPin } from '../services/redeemPin.service.js';

// ─── POST /api/lg/redeem-pin/verify ────────────────────────────────────────

export async function verify(req, res) {
  try {
    const { locationId, pin } = req.body;
    if (!locationId || !pin || typeof pin !== 'string') {
      return res.status(400).json({ error: 'locationId and pin are required' });
    }

    const result = await verifyPin(locationId, pin.trim());

    if (result.outcome === 'rate_limited') {
      return res.status(429).json({
        error: 'rate_limited',
        message: 'Too many attempts. Please wait before trying again.',
        retry_after_seconds: result.retryAfterSeconds,
      });
    }

    if (result.outcome === 'invalid') {
      // Same generic message whether the PIN was close, wildly wrong, or
      // this location has no PIN configured at all — no near-miss or
      // configuration signal leaked (spec rule 73).
      const body = { error: 'invalid_pin', message: 'Invalid PIN.' };
      if (result.retryAfterSeconds > 0) body.retry_after_seconds = result.retryAfterSeconds;
      return res.status(401).json(body);
    }

    return res.status(200).json({ token: result.token });
  } catch (err) {
    console.error('[lg.redeemPin] verify error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
