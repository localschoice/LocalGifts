-- Migration: 126_lg_notification_preferences.sql
-- Notification Preferences (Phase 3, TASK 8) — per source spec PDF §9's
-- "Notifications & language" destination (one screen per business: "New
-- sale, Gift redeemed, delivery issue, weekly summary; locale and
-- timezone") and §11's event table (sale.paid/gift.redeemed/
-- delivery.failed/weekly.summary all preference-gated; review.request is
-- receiver-facing and explicitly out of scope — see CURRENT_TASK_PROMPT.md).
--
-- Business-scoped (PRIMARY KEY partner_id), not per-staff-member — the
-- spec's data contract (§5) has no per-BusinessUser notification-preference
-- field, and §9's destination is a single per-business screen. See
-- services/business.notificationPreferences.service.js's doc comment for
-- the recipient-resolution reasoning this scoping implies.
--
-- locale: investigated before adding — no business/partner-level locale
-- column exists anywhere in this codebase today (`partners` has none;
-- `profiles.locale` is per-CUSTOMER, not reusable for a business's own
-- notification language). 'nl'/'en' matches lib/email.js's
-- SUPPORTED_LOCALES, the only two values accepted anywhere else in this
-- codebase — not inventing a new locale vocabulary.
--
-- timezone: `locations.timezone` already exists (096_business_settings_and_
-- location_deletion.sql, default 'Europe/Amsterdam', display-only, no
-- scheduling logic reads it yet) — but it's PER-LOCATION, and this table is
-- PER-PARTNER (a partner can own multiple locations, in principle with
-- different timezones — confirmed in TASK 2 that multi-location partners
-- are real in this project). Reusing it here would either pick one
-- location arbitrarily or require duplicating it per-location, neither of
-- which fits a single business-level notification preference. A new,
-- separate `timezone` column here is the correct scope, not a duplicate —
-- same default value for consistency, since this app currently only
-- operates in one timezone anyway.
CREATE TABLE IF NOT EXISTS lg_notification_preferences (
  partner_id       UUID PRIMARY KEY REFERENCES partners(id),
  sale_paid        BOOLEAN NOT NULL DEFAULT true,
  gift_redeemed    BOOLEAN NOT NULL DEFAULT true,
  delivery_failed  BOOLEAN NOT NULL DEFAULT true,
  weekly_summary   BOOLEAN NOT NULL DEFAULT true,
  locale           TEXT NOT NULL DEFAULT 'nl' CHECK (locale IN ('nl', 'en')),
  timezone         TEXT NOT NULL DEFAULT 'Europe/Amsterdam',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
