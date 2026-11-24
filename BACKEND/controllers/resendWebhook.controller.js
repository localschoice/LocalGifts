/**
 * controllers/resendWebhook.controller.js
 *
 * Pre-launch QA fix (point 22) — POST /api/webhook/resend, called by
 * Resend's own servers on email lifecycle events (sent/delivered/bounced/
 * complained/delivery_delayed/opened/clicked). Real signature verification
 * (lib/resendWebhookVerify.js) — never trust an unauthenticated POST body
 * that flips a real gift's delivery status, same security posture
 * controllers/webhook.controller.js's Mollie handler already applies (that
 * one re-fetches from Mollie's own API instead, since Mollie's webhook
 * carries no signature at all — Resend's does, so verification is the
 * right mechanism here).
 *
 * Requires `RESEND_WEBHOOK_SECRET` (the `whsec_...` signing secret from the
 * Resend dashboard's own webhook configuration for this endpoint's real
 * public URL) to be set — see .env's own comment. Without it, every event
 * is rejected 401 rather than silently trusting unsigned input.
 */
import { verifyResendWebhookSignature } from '../lib/resendWebhookVerify.js';
import { handleResendEmailEvent } from '../services/resendWebhook.service.js';

export async function resendWebhook(req, res) {
  try {
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    if (!secret) {
      console.error('[resendWebhook] RESEND_WEBHOOK_SECRET is not configured — rejecting webhook');
      return res.status(500).json({ error: 'webhook_not_configured' });
    }

    const id = req.headers['svix-id'];
    const timestamp = req.headers['svix-timestamp'];
    const signatureHeader = req.headers['svix-signature'];
    const rawBody = req.rawBody;

    const valid = verifyResendWebhookSignature({ id, timestamp, signatureHeader, rawBody, secret });
    if (!valid) {
      console.error('[resendWebhook] Invalid signature — rejecting');
      return res.status(401).json({ error: 'invalid_signature' });
    }

    const event = req.body;
    const result = await handleResendEmailEvent(event);
    if (result.handled) {
      console.log(`[resendWebhook] ${event.type} handled — ${result.recorded === 'delivered' ? 'delivery recorded' : 'gift instance flipped to delivery_failed'} (message ${event.data?.email_id})`);
    } else {
      console.log(`[resendWebhook] ${event?.type ?? 'unknown event'} not handled: ${result.reason}`);
    }

    // Always 200 once the signature is genuine — an unhandled/irrelevant
    // event type or an unmatched message id is a real, expected outcome,
    // not an error Resend should retry.
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[resendWebhook] error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
