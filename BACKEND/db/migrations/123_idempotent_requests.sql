-- Migration: 123_idempotent_requests.sql
-- Idempotency Keys (Phase 2, TASK 5) — per the source spec PDF:
--   §14.1 command table: publish_gift, pause_gift, resume_gift, end_gift,
--     complete_payment, correct_delivery, refund_sale, redeem_value,
--     redeem_offer are all marked Idempotent = Yes.
--   §14.6 API-01: "Replay every mutating command with the same idempotency
--     key" → "Exactly one logical mutation exists; retry returns original
--     result."
--   §7.4 rules 43/50 (refund specifically): "Require a unique idempotency
--     key." / "A retry with the same idempotency key returns the original
--     result and never refunds twice."
--
-- Distinct from `webhook_events` (services/webhook.service.js) — that table
-- is Mollie retrying its OWN webhook delivery (server-to-server), keyed on
-- mollie_payment_id + event_type. This table is a CLIENT (the LG Business
-- frontend, or any API caller) retrying its OWN request after a dropped
-- connection/timeout, not knowing if the first attempt succeeded. Same
-- "INSERT ... ON CONFLICT" style as that table, deliberately not the same
-- table or column shape.
--
-- Schema differs from the task brief's initial sketch in one deliberate
-- way: response_status/response_body are NULLABLE, and a `status` column
-- exists (`processing` | `completed`). This is what makes the race-safety
-- requirement (§14.6 UX-01: "Double tap publish/refund/redeem" → "Only one
-- mutation commits") actually work — the first request's handler INSERTs a
-- `processing` placeholder row (no response yet) BEFORE running the
-- mutation; a concurrent second request with the same key hits the
-- UNIQUE(command, idempotency_key) constraint immediately (fails fast,
-- before it could ever run the mutation), sees `status = 'processing'`,
-- and is told to wait rather than replay a response that doesn't exist
-- yet. Only once the real mutation finishes does the row get updated to
-- `status = 'completed'` with the actual response — see
-- services/idempotency.service.js.
--
-- TTL considered, not built: expires_at is stored (default 24h, the same
-- convention Stripe's own Idempotency-Key semantics use) so a future
-- cleanup job has something to filter on, but no cleanup job exists yet —
-- an expired row today still counts as a valid completed response to
-- replay against (rows simply accumulate until something prunes them).
-- Same "flagged, not built" posture as TASK 3's un-swept lapsed-
-- subscription status. Worth revisiting if table growth becomes a real
-- operational concern; not urgent at this codebase's current volume.
CREATE TABLE IF NOT EXISTS idempotent_requests (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  command         text        NOT NULL,   -- 'publish_gift', 'pause_gift', 'redeem_gift', 'refund_sale' — see constants/idempotency.js
  idempotency_key text        NOT NULL,   -- client-generated, typically a UUID
  partner_id      uuid        REFERENCES partners(id) ON DELETE CASCADE, -- null for admin-initiated commands (no "requesting business") and the public unauthenticated redeem path
  status          text        NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed')),
  response_status int,        -- null while status='processing'
  response_body   jsonb,      -- null while status='processing'
  expires_at      timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (command, idempotency_key)
);

ALTER TABLE idempotent_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to idempotent_requests"
  ON idempotent_requests FOR ALL
  USING (auth.role() = 'service_role');

-- UNIQUE(command, idempotency_key) above already creates the lookup index
-- this needs for its hot path; this one is for a future cleanup job only.
CREATE INDEX IF NOT EXISTS idx_idempotent_requests_expires_at ON idempotent_requests (expires_at);
