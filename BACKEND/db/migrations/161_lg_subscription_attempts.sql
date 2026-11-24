-- Migration: 161_lg_subscription_attempts
--
-- Client doc "LG - Review" point 5 ("Build one universal Payment Status
-- system for all LocalGifts payments") — real, confirmed gap found while
-- building the unified PaymentStatus component: a business's FIRST
-- subscription payment attempt left NO persisted record at all if it
-- failed/expired/was cancelled on Mollie's hosted page.
-- `lg.subscription.service.js:startPlanSelection` creates a real Mollie
-- payment but never persists a local row for it before redirecting (unlike
-- gift purchases, which create a `payments` row up front); the
-- `lg_subscriptions` row itself is only ever created by the webhook on
-- 'paid' (`handleFirstPayment`, `lg.subscription.webhook.controller.js`),
-- which explicitly does nothing at all for 'failed'/'canceled'/'expired'
-- ("no lg_subscriptions row exists yet"). A business whose first payment
-- attempt failed had the plan-selection screen poll `GET
-- /api/business/subscription` forever, see `subscription: null` forever,
-- and silently fall back to the plan-selection form with zero explanation
-- of what happened — never a FAILED/EXPIRED/CANCELLED signal, violating
-- "the payment provider/backend confirmation must be the source of truth."
--
-- This table gives a first subscription attempt the same real, tracked
-- lifecycle a gift purchase's `payments` row already has — created before
-- redirect (status 'open'), updated by the webhook on every outcome.
CREATE TABLE IF NOT EXISTS lg_subscription_attempts (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id       uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  mollie_payment_id text       NOT NULL UNIQUE,
  plan_type        text        NOT NULL,
  price_cents      int         NOT NULL,
  status           text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending', 'paid', 'failed', 'canceled', 'expired')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lg_subscription_attempts_partner ON lg_subscription_attempts(partner_id, created_at DESC);

ALTER TABLE lg_subscription_attempts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to lg_subscription_attempts"
  ON lg_subscription_attempts FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

DROP TRIGGER IF EXISTS trg_lg_subscription_attempts_updated_at ON lg_subscription_attempts;
CREATE TRIGGER trg_lg_subscription_attempts_updated_at
  BEFORE UPDATE ON lg_subscription_attempts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
