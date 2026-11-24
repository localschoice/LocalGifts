/**
 * routes/webhook.js
 *
 * Mollie webhook route — called by Mollie's servers after every payment event.
 * No authentication — Mollie does not send auth headers.
 * Security: we re-fetch the payment from Mollie API inside the handler
 *           to verify the event is genuine (never trust the POST body alone).
 *
 * Routes:
 *   POST /api/webhook/mollie  → mollieWebhook controller
 */

import { Router } from 'express';
import { mollieWebhook } from '../controllers/webhook.controller.js';
import { resendWebhook } from '../controllers/resendWebhook.controller.js';

const router = Router();

// POST /api/webhook/mollie
// Mollie sends: Content-Type: application/x-www-form-urlencoded { id: 'tr_...' }
router.post('/mollie', mollieWebhook);

// Pre-launch QA fix (point 22) — POST /api/webhook/resend, called by
// Resend on email lifecycle events (bounced/complained/delivery_delayed
// are the ones this handler acts on). Real Svix-scheme signature
// verification in the controller itself, using the raw body app.js's own
// express.json({ verify }) callback stashes on req.rawBody.
router.post('/resend', resendWebhook);

export default router;
