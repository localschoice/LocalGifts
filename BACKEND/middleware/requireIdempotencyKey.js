import { beginIdempotentRequest, finalizeIdempotentRequest, releaseIdempotentRequest } from '../services/idempotency.service.js';

/**
 * Idempotency-key gate (Phase 2, TASK 5) — chained onto every mutating LG
 * endpoint the source spec marks Idempotent=Yes and that has a real code
 * path in this codebase today (see constants/idempotency.js for the full
 * command list and what's deliberately excluded).
 *
 * Unlike middleware/requireBusinessCapability.js or
 * requireActiveSubscription.js, this one can fully short-circuit the
 * request (a replay never reaches the real handler at all) — but it
 * CANNOT transparently capture what the real handler responds with, the
 * way a naive `res.json` override might promise to. Express handlers in
 * this codebase build their response body across several branches (early
 * returns for 404/409/etc., a success path at the end) — wrapping
 * `res.json` would work but hides the "this response is now permanently
 * cached" behavior behind a global monkey-patch, which doesn't fit this
 * codebase's plain, explicit style (read controllers/business.lg.controller.js
 * or controllers/admin.lg.controller.js — no middleware here does anything
 * invisible to the handler). Instead, the real handler must explicitly
 * call `sendIdempotent(req, res, status, body)` at every one of its own
 * return points instead of `res.status(status).json(body)` — this is a
 * required convention for any route gated by this middleware, not
 * optional. See the four controllers this task modifies for the pattern.
 *
 * @param {string} command - one of constants/idempotency.js:IDEMPOTENT_COMMAND
 */
export const requireIdempotencyKey = (command) => async (req, res, next) => {
  const idempotencyKey = req.headers['idempotency-key'];

  if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    return res.status(400).json({
      status: 'error',
      error: 'idempotency_key_required',
      message: 'An Idempotency-Key header is required for this request.',
    });
  }

  try {
    const outcome = await beginIdempotentRequest({
      command,
      idempotencyKey: idempotencyKey.trim(),
      partnerId: req.partner?.partnerId ?? null, // null for admin-initiated commands and the public unauthenticated redeem route
    });

    if (outcome.outcome === 'replay') {
      // Exactly the same response the original request produced — the
      // mutation itself is never re-run. This is the §14.6 API-01 bar:
      // "retry returns original result," not just "retry is blocked."
      return res.status(outcome.response.status).json(outcome.response.body);
    }

    if (outcome.outcome === 'conflict') {
      // A concurrent request with the same key is still being processed
      // (the §14.6 UX-01 "double tap" case) — never proceed to the real
      // handler here; that's what stops both taps from executing.
      return res.status(409).json({
        status: 'error',
        error: 'request_in_progress',
        message: 'A request with this Idempotency-Key is already being processed. Please wait rather than retrying immediately.',
      });
    }

    req.idempotency = { requestId: outcome.requestId };
    return next();
  } catch (error) {
    console.error('[requireIdempotencyKey] Unexpected error:', error.message);
    return res.status(500).json({ status: 'error', error: 'internal_error', message: 'Internal server error' });
  }
};

/**
 * The real handler's ONE way of sending a response on a route gated by
 * requireIdempotencyKey — persists the response as this key's permanent
 * replay target (whether it's a success or a well-defined business/
 * validation error; see services/idempotency.service.js's doc comment for
 * why errors are cached too), then actually sends it.
 *
 * A route not gated by requireIdempotencyKey (req.idempotency is unset)
 * can still call this safely — it just sends the response with no
 * persistence, so this is safe to use even in a controller shared between
 * a gated and an ungated route.
 */
export async function sendIdempotent(req, res, status, body) {
  if (req.idempotency) {
    try {
      await finalizeIdempotentRequest(req.idempotency.requestId, status, body);
    } catch (err) {
      // The mutation already happened and the client is about to get its
      // real result — a failure to persist the replay record must not
      // turn into a 500 for a request that actually succeeded. Logged
      // loudly (same posture as services/audit.service.js) since a future
      // retry with this key will now incorrectly re-run the mutation
      // instead of replaying.
      console.error('[requireIdempotencyKey] Failed to persist idempotent response — a retry with this key will NOT replay correctly:', err.message, { requestId: req.idempotency.requestId, status });
    }
  }
  return res.status(status).json(body);
}

/**
 * Call ONLY from a route's genuinely-unexpected-error catch block (a bug,
 * a transient infrastructure failure) — releases the claimed key so a
 * retry isn't permanently stuck replaying a transient 500 or blocked
 * forever on a row stuck at 'processing'. Never throws.
 */
export async function releaseIdempotent(req) {
  if (req.idempotency) {
    await releaseIdempotentRequest(req.idempotency.requestId);
  }
}
