-- Migration: 164_gift_calendar.sql
-- Review-doc item 7 ("Birthday Calendar" / "Gift Calendar") — a genuinely
-- new feature, confirmed nothing like it exists anywhere in this schema.
-- Direct user requirements: a simple customer-facing calendar of personal
-- dates + admin-manageable holidays, personal dates require a real account
-- (prompt sign-in if guest), real NL + computable world holidays seeded by
-- default, lunar/moving-calendar holidays deliberately NOT auto-seeded
-- (see scripts/seed-gift-calendar-holidays.js's own header for why).

-- ─── gift_calendar_holidays ─────────────────────────────────────────────────
-- System-managed occasions (Christmas, Mother's Day, Sinterklaas, etc.),
-- admin-manageable per direct user request. Stores a RULE, not a fixed date
-- per year, so a holiday's date is computed on read (lib/holidayRules.js)
-- and never needs re-seeding annually.
CREATE TABLE IF NOT EXISTS gift_calendar_holidays (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name_nl              text        NOT NULL,
  name_en              text        NOT NULL,
  -- ISO 3166-1 alpha-2, or 'GLOBAL' for a holiday not tied to one country
  -- (e.g. Valentine's Day, New Year's Day).
  country_code         text        NOT NULL DEFAULT 'NL',
  rule_type            text        NOT NULL CHECK (rule_type IN ('fixed_date', 'nth_weekday', 'easter_offset', 'explicit_dates')),
  -- fixed_date: a specific month/day every year (Christmas = 12/25).
  rule_month           smallint    CHECK (rule_month BETWEEN 1 AND 12),
  rule_day             smallint    CHECK (rule_day BETWEEN 1 AND 31),
  -- nth_weekday: e.g. Mother's Day = 2nd Sunday of May (rule_month=5,
  -- rule_nth=2, rule_weekday=0). weekday: 0=Sunday .. 6=Saturday.
  rule_nth             smallint    CHECK (rule_nth BETWEEN 1 AND 5),
  rule_weekday         smallint    CHECK (rule_weekday BETWEEN 0 AND 6),
  -- easter_offset: days relative to Western Easter Sunday for that year
  -- (Good Friday = -2, Easter Monday = +1, Easter Sunday itself = 0).
  rule_easter_offset   smallint,
  -- explicit_dates: for a holiday admin adds with real, specifically-known
  -- per-year dates (e.g. a lunar-calendar holiday) rather than a computable
  -- rule — { "2026": "2026-03-20", "2027": "2027-03-10" }. A year missing
  -- from this map simply has no occurrence shown that year, rather than a
  -- guessed/fabricated date.
  explicit_dates       jsonb,
  -- Optional link to give_taxonomy_items.system_key (the EXISTING Give
  -- occasion vocabulary, migration 137 — reused, not duplicated) so "Find a
  -- Gift" can pre-select a matching occasion. Null when no real match exists
  -- (most system holidays have no Give-occasion equivalent today).
  give_occasion_key    text,
  -- Whether a new customer sees this holiday enabled by default. The
  -- broader world-holiday set seeded for admin to curate from stays
  -- is_default = false until an admin opts it in; the mockup's own 6-item
  -- list (Christmas/Valentine's/Mother's/Father's Day/Sinterklaas/Easter)
  -- is seeded is_default = true.
  is_default           boolean     NOT NULL DEFAULT false,
  -- Admin "add or remove" per direct user request — a soft remove (active =
  -- false) rather than a hard delete, so a holiday can be restored and so
  -- any customer_holiday_preferences rows referencing it aren't orphaned.
  active                boolean     NOT NULL DEFAULT true,
  sort_order            int         NOT NULL DEFAULT 0,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gift_calendar_holidays_rule_shape CHECK (
    (rule_type = 'fixed_date'     AND rule_month IS NOT NULL AND rule_day IS NOT NULL) OR
    (rule_type = 'nth_weekday'    AND rule_month IS NOT NULL AND rule_nth IS NOT NULL AND rule_weekday IS NOT NULL) OR
    (rule_type = 'easter_offset'  AND rule_easter_offset IS NOT NULL) OR
    (rule_type = 'explicit_dates' AND explicit_dates IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_gift_calendar_holidays_active ON gift_calendar_holidays (active, is_default);

-- ─── customer_personal_dates ────────────────────────────────────────────────
-- A customer's own saved dates (birthdays, anniversaries, etc.) — requires a
-- real account per direct user request ("if a user want to create a date
-- they must be prompt to login"). Repeats yearly by default (brief's own
-- wording) — only month/day drive recurrence; `occasion_date` keeps the
-- full date the customer actually picked (e.g. a real birth year), shown
-- as-is but never required to be "this year."
CREATE TABLE IF NOT EXISTS customer_personal_dates (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id        uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name               text        NOT NULL, -- whose date / what it's for, e.g. "Mom", "Sarah & Tom's anniversary"
  occasion_date       date        NOT NULL,
  relationship        text, -- optional, e.g. "Mother", "Friend"
  occasion_label      text, -- optional custom occasion (defaults to "Birthday" in the UI when left blank)
  give_occasion_key   text, -- optional link to give_taxonomy_items.system_key for Give pre-fill
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_personal_dates_customer ON customer_personal_dates (customer_id);

DROP TRIGGER IF EXISTS trg_customer_personal_dates_updated_at ON customer_personal_dates;
CREATE TRIGGER trg_customer_personal_dates_updated_at
  BEFORE UPDATE ON customer_personal_dates
  FOR EACH ROW EXECUTE FUNCTION set_updated_at(); -- reuses the function 117_localgifts_core.sql already defined

-- ─── customer_holiday_preferences ───────────────────────────────────────────
-- Per-customer holiday on/off (brief §3: "User can enable/disable holidays
-- in Settings"). Absence of a row for a given holiday means "use that
-- holiday's own is_default value" — only an explicit override is stored.
CREATE TABLE IF NOT EXISTS customer_holiday_preferences (
  customer_id   uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  holiday_id     uuid        NOT NULL REFERENCES gift_calendar_holidays(id) ON DELETE CASCADE,
  enabled        boolean     NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, holiday_id)
);

-- ─── customer_gift_reminder_settings ────────────────────────────────────────
-- Settings → Gift reminders (brief §5). One row per customer, lazily
-- created on first write — same shape convention lg_customer_settings
-- (migration 134) already established for this app's other per-customer
-- settings row. Direct user decision: Push is NOT a real channel yet (no
-- push infrastructure exists anywhere in this codebase) — only Email and
-- In-app are real, so only those two are modeled here; a `channel_push`
-- column would be a fake toggle with no real effect.
CREATE TABLE IF NOT EXISTS customer_gift_reminder_settings (
  customer_id       uuid        PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  reminders_enabled  boolean     NOT NULL DEFAULT true,
  reminder_timing    text        NOT NULL DEFAULT '1_week' CHECK (reminder_timing IN ('1_month', '2_weeks', '1_week', '3_days', 'same_day')),
  channel_email      boolean     NOT NULL DEFAULT true,
  channel_in_app     boolean     NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_customer_gift_reminder_settings_updated_at ON customer_gift_reminder_settings;
CREATE TRIGGER trg_customer_gift_reminder_settings_updated_at
  BEFORE UPDATE ON customer_gift_reminder_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─── Gift-status tracking: tag the REAL purchase lifecycle, don't invent a
-- second one ──────────────────────────────────────────────────────────────
-- The brief's "Gift needed / Started / Planned / Purchased / Sent" status is
-- derived from the REAL lg_checkout_intents/gift_instances lifecycle that
-- already exists (128_lg_checkout_intents.sql, 117_localgifts_core.sql) —
-- these 3 nullable columns just tag WHICH calendar moment a given purchase
-- attempt was started from, copied from intent to instance at creation time
-- (same "carry personalise data forward" pattern this schema already uses
-- for recipient_name/personal_message/etc.). No new parallel "gift link"
-- table — one real source of truth for "did this purchase happen," not two.
ALTER TABLE lg_checkout_intents
  ADD COLUMN IF NOT EXISTS calendar_moment_type text CHECK (calendar_moment_type IN ('holiday', 'personal_date')),
  ADD COLUMN IF NOT EXISTS calendar_moment_id   uuid,
  ADD COLUMN IF NOT EXISTS calendar_moment_year int;

ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS calendar_moment_type text CHECK (calendar_moment_type IN ('holiday', 'personal_date')),
  ADD COLUMN IF NOT EXISTS calendar_moment_id   uuid,
  ADD COLUMN IF NOT EXISTS calendar_moment_year int;

CREATE INDEX IF NOT EXISTS idx_lg_checkout_intents_calendar_moment
  ON lg_checkout_intents (calendar_moment_type, calendar_moment_id, calendar_moment_year)
  WHERE calendar_moment_type IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_gift_instances_calendar_moment
  ON gift_instances (calendar_moment_type, calendar_moment_id, calendar_moment_year)
  WHERE calendar_moment_type IS NOT NULL;

-- ─── Row Level Security ──────────────────────────────────────────────────────
-- Same posture as every other LG table in this codebase: all real access
-- goes through supabaseAdmin (service role) in services/giftCalendar.
-- service.js — no anon/authenticated PostgREST policies needed.

ALTER TABLE gift_calendar_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_personal_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_holiday_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE customer_gift_reminder_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to gift_calendar_holidays"
  ON gift_calendar_holidays FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Service role full access to customer_personal_dates"
  ON customer_personal_dates FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Service role full access to customer_holiday_preferences"
  ON customer_holiday_preferences FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Service role full access to customer_gift_reminder_settings"
  ON customer_gift_reminder_settings FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
