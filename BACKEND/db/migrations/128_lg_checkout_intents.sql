-- ============================================================
-- Migration: 128_lg_checkout_intents
-- TASK 18 — fixes the duplicate-payment-intent bug confirmed in TASK 17
-- (docs/LG_USER_GAP_ANALYSIS.md, open question #2 / spec §7 / §8 / PAY-01).
--
-- Design decision (new table, not additive columns on `payments`):
-- `payments` is a payment-ATTEMPT record — one row per Mollie payment,
-- status pending/paid/failed, immutable once created. A CheckoutIntent is a
-- pre-payment, freely-editable concept (personalise-mode fields change
-- before any Mollie payment exists) with a different lifecycle entirely.
-- Cramming it onto `payments` would repeat the same overload TASK 17 already
-- flagged there (`pass_type` reused as a free-text label for non-pass
-- products). This project has direct precedent for keeping LG-specific
-- concerns in their own table rather than overloading a shared one —
-- `lg_subscriptions`/`lg_billing_invoices` (121_lg_subscriptions.sql) were
-- kept deliberately separate from `payments`/`orders` for the same reason.
--
-- Breaking-change check performed before writing this (TASK 17's confirmed
-- caller list re-verified): `payments` is read/written elsewhere by
-- services/checkout.service.js, services/webhook.service.js,
-- services/customer.service.js, services/customer.auth.service.js,
-- services/admin.passes.service.js, services/admin.customers.service.js,
-- services/admin.dashboard.service.js for the unrelated LC pass-purchase
-- flow — none of them are touched by this migration. The one column added
-- to `payments` here (checkout_intent_id) is nullable and additive; every
-- existing row gets NULL and every existing query ignores it.
-- ============================================================

-- ─── lg_checkout_intents ────────────────────────────────────────────────────
-- One row per in-progress (or completed) Localgifts purchase attempt, created
-- BEFORE any Mollie payment exists. Personalise-mode changes (Send now /
-- Send later / For myself) update this same row — see
-- services/lg.checkout.service.js:updateCheckoutIntent. A Mollie payment is
-- only ever created once, at the "pay" step, referencing this row; retries
-- of the pay step reuse the still-open Mollie payment rather than creating a
-- second one. (Mollie's API does have an update-payment endpoint —
-- payments.update(), confirmed via @mollie/api-client's own types — but it
-- can only change description/redirectUrl/cancelUrl/webhookUrl/metadata on a
-- still-open payment, never `amount`; since amount is fixed per intent and
-- Mollie metadata carries no personalise data in this design, there is
-- nothing on an existing open payment worth updating, so it's simply reused
-- as-is. The intent, not the Mollie payment, is what's actually mutable.)

CREATE TABLE IF NOT EXISTS lg_checkout_intents (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_template_id  uuid        NOT NULL REFERENCES gifts(id) ON DELETE RESTRICT,
  buyer_email       text        NOT NULL,
  buyer_name        text,
  buyer_profile_id  uuid        REFERENCES profiles(id) ON DELETE SET NULL, -- set if buyer is signed in at intent-creation time (optionalCustomerAuth)
  is_gift           boolean     NOT NULL DEFAULT false,
  recipient_name    text,
  recipient_email   text,
  personal_message  text,
  delivery_mode     text        NOT NULL DEFAULT 'now' CHECK (delivery_mode IN ('now', 'scheduled')),
  scheduled_at      timestamptz,
  locale            text        NOT NULL DEFAULT 'nl',
  amount_cents      int         NOT NULL, -- server-calculated from gifts.price_cents, snapshotted on create/update — never client-supplied
  currency          text        NOT NULL DEFAULT 'EUR',
  -- open            = editable, no payment attempt started yet
  -- pending_payment = a Mollie payment is currently open for this intent
  -- paid            = webhook confirmed payment; gift_instances row created
  status            text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending_payment', 'paid')),
  payment_id        uuid        REFERENCES payments(id) ON DELETE SET NULL, -- the current/most recent payment attempt for this intent
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lg_checkout_intents_gift_recipient_when_gift CHECK (is_gift = false OR recipient_email IS NOT NULL),
  CONSTRAINT lg_checkout_intents_scheduled_needs_time CHECK (delivery_mode != 'scheduled' OR scheduled_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_lg_checkout_intents_status ON lg_checkout_intents(status);
CREATE INDEX IF NOT EXISTS idx_lg_checkout_intents_buyer_profile ON lg_checkout_intents(buyer_profile_id);

DROP TRIGGER IF EXISTS trg_lg_checkout_intents_updated_at ON lg_checkout_intents;
CREATE TRIGGER trg_lg_checkout_intents_updated_at
  BEFORE UPDATE ON lg_checkout_intents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at(); -- reuses the function 117_localgifts_core.sql already defined

-- ─── payments extension (additive only) ─────────────────────────────────────
-- Links a payment ATTEMPT back to the intent it was created for. Nullable —
-- every non-LG payments row (LC passes, and any LG payment row created
-- before this migration) simply has NULL here.

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS checkout_intent_id uuid REFERENCES lg_checkout_intents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_payments_checkout_intent ON payments(checkout_intent_id);

-- ─── Row Level Security ──────────────────────────────────────────────────────
-- Service role (supabaseAdmin) bypasses RLS — same posture as gift_instances:
-- no anon/authenticated policies. Intent access is controlled by the
-- unguessable intent id being returned only to the creator, same trust level
-- as gift_instances.secure_token (117_localgifts_core.sql's own posture for
-- that table).

ALTER TABLE lg_checkout_intents ENABLE ROW LEVEL SECURITY;
