-- ============================================================
-- Migration: 153_gift_instances_email_message_id
--
-- Pre-launch QA fix (point 22, "Email failure + safe resend") — real gap
-- found and disclosed: `delivery_failed` was previously only ever set when
-- the synchronous `resend.emails.send()` call itself threw (an address
-- Resend rejects outright). A genuine BOUNCE — a mailbox that doesn't
-- exist, is full, etc. — is reported by Resend asynchronously, well after
-- the send call already returned success, via Resend's own webhook
-- (`email.bounced`/`email.delivery_delayed`/`email.complained` events,
-- keyed by the Resend message id, not by anything of ours). Nothing
-- consumed that webhook, so a real bounce sat silently as "delivered"
-- forever, invisible to Admin.
--
-- This column is the correlation key: the most recent Resend message id
-- for the recipient reveal/received email sent for this gift instance,
-- captured at send time (services/lg.webhook.service.js/
-- lg.delivery.service.js) so the new Resend webhook handler
-- (controllers/resendWebhook.controller.js) can look up which
-- gift_instances row a bounce event belongs to. Overwritten on every
-- resend attempt — only the LATEST send's message id is ever relevant
-- (an old bounce/delay event for a superseded send would be stale noise,
-- not a real signal about the current attempt).
-- ============================================================

ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS recipient_email_message_id text;

CREATE INDEX IF NOT EXISTS idx_gift_instances_recipient_email_message_id
  ON gift_instances(recipient_email_message_id)
  WHERE recipient_email_message_id IS NOT NULL;
