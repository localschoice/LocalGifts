-- Migration: 124_redeem_pins.sql
-- Redeem PIN System (Phase 2, TASK 6, closes out Phase 2) — per the source
-- spec PDF:
--   §4 Roles: a third role, "Redeem-only staff" — can ONLY redeem, every
--     other capability (Manage Gifts, View Sales, Business profile, Direct
--     refund, Team & security, Payments & payouts, Plan & billing, Close
--     business account) is No.
--   §9 "Team & security" destination: "Owner-only team management; Redeem
--     PIN; two-step verification; password."
--   §14.4 rule 75: "Redeem PIN sessions are scoped to one business, one
--     role and one session expiry. They cannot call Gift/Sales/More
--     management endpoints."
--   rule 55: "QR possession does not bypass the signed-in role or Redeem
--     PIN session."
--
-- Two tables, one migration (same "one feature, bundled tables" precedent
-- as 121_lg_subscriptions.sql's lg_subscriptions + lg_billing_invoices).

-- ─── The PIN itself ─────────────────────────────────────────────────────────
-- Scoped to a LOCATION, not the whole partner — mirrors how the existing
-- scan flow (routes/lg.scan.js) is already location-scoped via
-- locations.scan_token, not partner-wide. A business with multiple
-- locations gets a separate PIN per location, matching rule 75's "scoped
-- to one business" language read alongside the rest of this codebase's
-- existing per-location redemption model.
--
-- ONE active PIN per location (UNIQUE(location_id), upserted on rotation)
-- — the spec's own wording is singular ("Redeem PIN", not "Redeem PINs"),
-- and a security credential that can't be immediately and completely
-- revoked by rotating it is a weaker credential. No history of prior PINs
-- is kept in this table (full audit trail of WHEN it was rotated and BY
-- WHOM still exists via audit_events — see below — just not the old
-- hashes themselves, which would serve no purpose once superseded).
--
-- pin_hash: bcrypt, matching admin_users.password_hash's existing
-- convention (002_admin_users.sql) — this codebase has no separate
-- "secret code" hashing utility to reuse (checked lg.checkout.service.js
-- and lg.scan.service.js — gift_id_public is public by design, never
-- hashed), so bcrypt-for-short-human-entered-secrets is the closest real
-- precedent already in this codebase, not a new pattern invented for this
-- table alone.
CREATE TABLE IF NOT EXISTS redeem_pins (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid        NOT NULL UNIQUE REFERENCES locations(id) ON DELETE CASCADE,
  pin_hash    text        NOT NULL,
  created_by  uuid        NOT NULL, -- profiles.id of the Owner who (most recently) generated/rotated it
  rotated_at  timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE redeem_pins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to redeem_pins"
  ON redeem_pins FOR ALL
  USING (auth.role() = 'service_role');

-- ─── Rate limiting on verification attempts ────────────────────────────────
-- Generic and reusable, not PIN-specific — `scope` is an opaque bucketing
-- key (this feature uses `redeem_pin:<location_id>`). Built here because
-- PIN verification needed it and nothing existed yet in this codebase for
-- ANY manual-code rate limiting (checked — the equivalent gift-code
-- verification path, if/when it exists, currently has none either; noted
-- as a separate future gap, not fixed here, since it's out of this task's
-- stated scope). A future gift-code rate-limiting task can reuse this same
-- table with a `gift_code:<location_id>` scope instead of building its own.
--
-- Counter + lockout-deadline design (not an ever-growing attempts log) —
-- O(1) per check, no unbounded row growth, standard pattern for this kind
-- of rate limiting.
CREATE TABLE IF NOT EXISTS verification_rate_limits (
  scope           text        PRIMARY KEY,
  failed_count    integer     NOT NULL DEFAULT 0,
  locked_until    timestamptz,
  last_attempt_at timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE verification_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to verification_rate_limits"
  ON verification_rate_limits FOR ALL
  USING (auth.role() = 'service_role');

-- ─── Widen audit_events.actor_type for the new redeem_pin_staff value ─────
-- 122_audit_events.sql's inline CHECK only allowed business_owner/
-- business_manager/business_staff/admin/system. A PIN-authenticated
-- redemption (constants/auditEvents.js:ACTOR_TYPE.REDEEM_PIN_STAFF) is a
-- genuinely different, identifiable actor category from both a fully
-- anonymous/system action and a fully-signed-in business user — it
-- deserves its own value for an accurate audit trail, not a fallback to
-- 'system' (which would conflate it with genuinely automated events) or
-- 'business_staff' (which would wrongly imply a full staff login occurred).
-- Postgres auto-names an inline column CHECK as `<table>_<column>_check`.
ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_actor_type_check;
ALTER TABLE audit_events ADD CONSTRAINT audit_events_actor_type_check
  CHECK (actor_type IN ('business_owner', 'business_manager', 'business_staff', 'admin', 'system', 'redeem_pin_staff'));
