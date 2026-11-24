-- Migration: 121_lg_subscriptions.sql
-- Subscriptions & Billing (Phase 2, TASK 3) — per docs/LG_ARCHITECTURE_PLAN.md
-- §5: "Day One" founding rate (€99/year) vs "Regular" rate (€198/year),
-- Mollie-backed, billed at the same partner-level tenant boundary Task 2's
-- business_capabilities table already established (see
-- 120_business_capabilities.sql for that reasoning — it applies here too:
-- a business subscribes once at the partner level, not per location).
--
-- lg_subscriptions: one row per partner representing their CURRENT
-- subscription state (UNIQUE on partner_id — re-subscribing after a
-- cancellation/expiry updates this same row rather than creating a second
-- one; full payment history lives in lg_billing_invoices below, not here).
--
-- price_cents is snapshotted at signup (not looked up from
-- constants/lgSubscriptions.js at billing time) so a future price change
-- never retroactively alters what an existing subscriber is charged —
-- same reasoning passes.price_cents already uses for LC passes.
CREATE TABLE IF NOT EXISTS lg_subscriptions (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id            uuid        NOT NULL UNIQUE REFERENCES partners(id) ON DELETE CASCADE,
  plan_type             text        NOT NULL CHECK (plan_type IN ('day_one', 'regular')),
  status                text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'cancelled', 'expired')),
  price_cents           integer     NOT NULL,
  mollie_customer_id    text,
  mollie_subscription_id text,
  billing_start_date    timestamptz,
  current_period_end    timestamptz,
  -- "cancel = don't renew, not immediate cutoff" (task's explicit choice):
  -- cancelling calls Mollie's cancel API right away (stops future billing)
  -- but access continues until current_period_end. No background job
  -- exists yet to flip status → 'expired' once that date passes — the
  -- access check (services/business.subscription.service.js /
  -- middleware/requireActiveSubscription.js) evaluates cancel_at_period_end
  -- + current_period_end together at read time instead. See
  -- BACKEND/API_DOCS_LG.md's Subscriptions section for a note recommending
  -- a periodic sweep job as a nice-to-have follow-up.
  cancel_at_period_end  boolean     NOT NULL DEFAULT false,
  cancelled_at          timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE lg_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to lg_subscriptions"
  ON lg_subscriptions FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_lg_subscriptions_mollie_subscription ON lg_subscriptions (mollie_subscription_id) WHERE mollie_subscription_id IS NOT NULL;

-- ─── Billing history ────────────────────────────────────────────────────────
-- One row per charge attempt (first payment + every recurring charge),
-- success or failure — mirrors the `payments` table's "one row per
-- invoicing event" model, but kept as its own table rather than reusing the
-- shared `payments` table the way LG gifts reuse it (product='lg_gift').
-- Deliberate divergence: gift purchases needed to reuse `payments` because
-- gift_instances links back to a specific payment for the admin instance-
-- detail view; a subscription's invoice history has no equivalent need to
-- join against the shared table, and keeping it separate means the
-- subscription webhook path (services/lg.webhook.service.js) never has to
-- touch LC-shaped payments-row logic at all — a stronger, simpler version
-- of the same separation TASK 1B fixed for gift webhooks.
CREATE TABLE IF NOT EXISTS lg_billing_invoices (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id  uuid        NOT NULL REFERENCES lg_subscriptions(id) ON DELETE CASCADE,
  partner_id       uuid        NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  amount_cents     integer     NOT NULL,
  currency         text        NOT NULL DEFAULT 'EUR',
  status           text        NOT NULL CHECK (status IN ('pending', 'paid', 'failed')),
  mollie_payment_id text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  paid_at          timestamptz
);

ALTER TABLE lg_billing_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to lg_billing_invoices"
  ON lg_billing_invoices FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_lg_billing_invoices_partner ON lg_billing_invoices (partner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lg_billing_invoices_subscription ON lg_billing_invoices (subscription_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lg_billing_invoices_mollie_payment ON lg_billing_invoices (mollie_payment_id) WHERE mollie_payment_id IS NOT NULL;
