import jwt from 'jsonwebtoken';

/**
 * Redeem PIN session verification (Phase 2, TASK 6) — a THIRD, distinct
 * self-issued JWT type, alongside the existing customer and admin tokens
 * (see API_DOCS.md's Authentication section for those two). Mirrors
 * services/admin.service.js:signAdminToken / middleware/requireAdmin.js's
 * pattern exactly — NOT Supabase Auth (see
 * middleware/requirePartnerAuth.js for that, deliberately not reused
 * here): a staff member at a physical counter enters a PIN, not an
 * email/password, and the resulting session has no profileId/partnerId/
 * permissions at all — only a locationId and a fixed role claim.
 *
 * Claims are deliberately minimal: `{ locationId, role: 'redeem_pin' }`.
 * No `profileId`/`partnerId`/`permissions` fields exist on this token at
 * all, so no other middleware that happens to read `req.partner.*` could
 * ever be tricked into trusting a Redeem PIN session as a full partner
 * session — there is nothing on `req` for it to find, since this sets
 * `req.redeemPin`, a completely separate property `req.partner`-reading
 * code never looks at.
 *
 * Why full rejection on other routes is already guaranteed, not just
 * designed for (see CURRENT_TASK_PROMPT.md's option (a)/(b) choice):
 *   - Gift-management/team/billing/audit routes are gated by
 *     requirePartnerAuth, which verifies via Supabase's own
 *     `supabaseAdmin.auth.getUser()` — a completely different signing
 *     authority than this self-issued, JWT_SECRET-signed token. A Redeem
 *     PIN token can NEVER pass that check; it isn't a Supabase-issued
 *     token at all, regardless of what claims it carries. This is the
 *     strongest possible guarantee (fails before any claim is even read),
 *     so requirePartnerAuth needed no code change for this.
 *   - Admin routes are gated by requireAdmin, which — like this
 *     middleware — verifies with the SAME `process.env.JWT_SECRET`, so a
 *     Redeem PIN token's signature DOES verify there. But requireAdmin
 *     already checks `decoded.role !== "admin"` and rejects with 403 —
 *     'redeem_pin' fails that check today, unmodified. This is the one
 *     case where the rejection is a pre-existing role check doing its job
 *     correctly, not new code — verified directly with a real test in
 *     scripts/smoke-test-redeem-pin.js rather than just reasoned about,
 *     since (per the task brief) this is exactly the kind of thing that's
 *     easy to get silently wrong.
 * Both directions are proven by an actual request in the smoke test, not
 * just this reasoning.
 */
export const requireRedeemPinAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    return res.status(401).json({ status: 'error', error: 'unauthenticated', message: 'Missing Redeem PIN session token' });
  }

  const result = verifyRedeemPinToken(token);
  if (!result) {
    return res.status(401).json({ status: 'error', error: 'unauthenticated', message: 'Invalid or expired Redeem PIN session' });
  }

  req.redeemPin = result;
  return next();
};

/**
 * Shared verify logic, exported so middleware/requireRedeemAccess.js (the
 * alternative-auth composite for the two redeem entry points) can try a
 * Redeem PIN token first without duplicating the jwt.verify/claims-check
 * logic.
 *
 * @returns {{ locationId: string }|null}
 */
export function verifyRedeemPinToken(token) {
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.role !== 'redeem_pin' || !decoded.locationId) return null;
    return { locationId: decoded.locationId };
  } catch {
    return null;
  }
}
