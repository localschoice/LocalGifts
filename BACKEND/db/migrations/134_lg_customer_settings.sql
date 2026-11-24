-- ============================================================
-- Migration: 134_lg_customer_settings
-- TASK 31 (Part D) — Settings screen's two notification toggles
-- (mock 034_23_Settings.png: "Transactional updates" / "Gift inspiration &
-- local picks").
--
-- Deliberately a NEW, small, LG-specific table — NOT
-- `controllers/customer.preferences.controller.js` (confirmed by reading it
-- directly: that's the LC platform's own onboarding/discovery-preferences
-- system — dietary modes, cuisine, area, category — a completely different
-- shape, and piggybacking on it would leak LC-specific concepts into LG,
-- exactly what this project's own established precedent (TASK 21's
-- deliberate non-reuse of LC's getActiveLocations for Places) says to
-- avoid). Also NOT new columns on `profiles` — that table is shared
-- identity data across LC/LG; a 2-boolean, LG-only settings concern doesn't
-- belong growing it, same reasoning `lg_notification_preferences` (126,
-- the BUSINESS-side equivalent) already established for keeping this kind
-- of thing in its own small table rather than on `partners`.
--
-- `notify_marketing` defaults to `false` — matches mock 034's own shown
-- state (the toggle is OFF by default in the mock) and is the safer,
-- opt-in-not-assumed default for a marketing channel. `notify_transactional`
-- defaults to `true` (also matches the mock) — a customer should not
-- silently miss real gift-delivery/use/receipt updates by default.
--
-- `locale` is NOT duplicated here — `profiles.locale` already exists and
-- is the real column every other reader (register, email templates) uses;
-- Settings' own Language row reads/writes that column directly via the new
-- PATCH /api/lg/me/profile endpoint (services/lg.customer.service.js),
-- not a second copy here.
--
-- One row per customer, created lazily on first write (no INSERT trigger,
-- no backfill for existing customers) — GET returns the column defaults
-- above when no row exists yet, so an account that's never touched
-- Settings still sees the correct effective values without needing a row.
-- ============================================================

CREATE TABLE IF NOT EXISTS lg_customer_settings (
  customer_id           uuid        PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  notify_transactional  boolean     NOT NULL DEFAULT true,
  notify_marketing      boolean     NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION set_lg_customer_settings_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_lg_customer_settings_updated_at ON lg_customer_settings;
CREATE TRIGGER trg_lg_customer_settings_updated_at
  BEFORE UPDATE ON lg_customer_settings
  FOR EACH ROW EXECUTE FUNCTION set_lg_customer_settings_updated_at();

ALTER TABLE lg_customer_settings ENABLE ROW LEVEL SECURITY;
-- No anon/authenticated policies — read/written only via the service_role
-- connection (requireCustomerAuth-gated controllers), same posture every
-- other LG customer-owned table in this schema already uses.
