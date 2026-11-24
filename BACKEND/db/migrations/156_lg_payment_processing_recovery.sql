-- Migration: 156_lg_payment_processing_recovery
--
-- Pre-launch QA fix (point 30, "Post-payment failure recovery"), building
-- the real fix docs/KNOWN_ISSUES.md #33 flagged and deferred: a genuinely
-- Mollie-confirmed-paid LG Gift purchase whose post-payment processing
-- throws (services/lg.webhook.service.js:insertGiftInstance can throw —
-- proven live) previously left the `payments` row stuck at 'pending'
-- forever, invisible to Admin's Attention feed, with no recovery path —
-- Mollie never retries once the webhook already returned 200.
--
-- These columns record a real breadcrumb the moment that happens, so
-- Admin's Attention feed can find it and a real manual retry action has
-- something to check before re-attempting.

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS lg_processing_error     text,
  ADD COLUMN IF NOT EXISTS lg_processing_failed_at timestamptz,
  ADD COLUMN IF NOT EXISTS lg_processing_attempts  int NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_payments_lg_processing_failed
  ON payments(lg_processing_failed_at)
  WHERE lg_processing_failed_at IS NOT NULL;
