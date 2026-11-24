/**
 * lib/resendWebhookVerify.js
 *
 * Pre-launch QA fix (point 22) — Resend's webhooks are signed using the
 * Svix scheme (documented at resend.com/docs/dashboard/webhooks/event-types
 * and svix.com/docs/receiving/verifying-payloads/how). Deliberately
 * dependency-free (no `svix` package) — same established preference this
 * project already used for Europe/Amsterdam timezone conversion
 * (local-gifts/src/lib/formatCustomer.js's own doc comment): the scheme is
 * a small, well-documented HMAC-SHA256 check, not worth a new runtime
 * dependency (and an `npm install` here proved network-flaky mid-session —
 * a real, practical reason too, not just a style preference).
 *
 * Verification steps (Svix spec):
 *   1. secret is `whsec_<base64>` — strip the prefix, base64-decode the rest.
 *   2. signed content is `${svix-id}.${svix-timestamp}.${rawBody}`.
 *   3. HMAC-SHA256(secret, signedContent), base64-encoded.
 *   4. `svix-signature` header carries one or more space-separated
 *      `v1,<base64sig>` values (for secret rotation) — valid if ANY match,
 *      constant-time compared.
 */
import crypto from 'crypto';

/**
 * @param {{ id: string, timestamp: string, signatureHeader: string, rawBody: Buffer|string, secret: string }} args
 * @returns {boolean}
 */
export function verifyResendWebhookSignature({ id, timestamp, signatureHeader, rawBody, secret }) {
  if (!id || !timestamp || !signatureHeader || !secret || rawBody == null) return false;

  const secretBytes = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const signedContent = `${id}.${timestamp}.${rawBody}`;
  const expected = crypto.createHmac('sha256', secretBytes).update(signedContent).digest('base64');

  const candidates = signatureHeader.split(' ').map((part) => part.split(',')[1]).filter(Boolean);
  const expectedBuf = Buffer.from(expected, 'base64');

  return candidates.some((candidate) => {
    let candidateBuf;
    try {
      candidateBuf = Buffer.from(candidate, 'base64');
    } catch {
      return false;
    }
    return candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf);
  });
}
