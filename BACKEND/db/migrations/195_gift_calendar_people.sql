-- ============================================================
-- Migration: 195_gift_calendar_people
-- LocalGifts 1.0 brief, section 9 (Personal Gift Calendar): "Add and manage people", "Set annual recurrence or a one-time date",
-- "Configure reminders", and "Users should not need to recreate a person for every annual recurring occasion".
--
--   calendar_people                    a person the customer gives to (name + how they know them), created ONCE and reused by every occasion
--   customer_personal_dates (existing) now belongs to a person (person_id) and gains:
--       kind             birthday | anniversary | other   (drives which Give Moment opens from it; `occasion_label` names an "other" one)
--       recurrence       yearly | once                     (it used to be yearly only)
--       reminder_timing  optional per-occasion reminder lead time; NULL = the customer's own default (customer_gift_reminder_settings)
--
-- Existing personal dates are KEPT: each distinct (customer, name) becomes one person and its dates are linked to it. A date with no label or a
-- "birthday" label becomes kind 'birthday'; everything else 'other' (its label is unchanged). Safe to re-run.
-- ============================================================

CREATE TABLE IF NOT EXISTS calendar_people (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name         text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  relationship text,       -- a Give relationship key (partner, friend, family, colleague, ...) or NULL
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_calendar_people_customer_name ON calendar_people (customer_id, lower(btrim(name)));
CREATE INDEX IF NOT EXISTS idx_calendar_people_customer ON calendar_people (customer_id);

DROP TRIGGER IF EXISTS trg_calendar_people_updated_at ON calendar_people;
CREATE TRIGGER trg_calendar_people_updated_at BEFORE UPDATE ON calendar_people FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER TABLE calendar_people ENABLE ROW LEVEL SECURITY;

ALTER TABLE customer_personal_dates
  ADD COLUMN IF NOT EXISTS person_id        uuid REFERENCES calendar_people(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS kind             text NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS recurrence       text NOT NULL DEFAULT 'yearly',
  ADD COLUMN IF NOT EXISTS reminder_timing  text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_personal_dates_kind_check') THEN
    ALTER TABLE customer_personal_dates ADD CONSTRAINT customer_personal_dates_kind_check CHECK (kind IN ('birthday', 'anniversary', 'other'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_personal_dates_recurrence_check') THEN
    ALTER TABLE customer_personal_dates ADD CONSTRAINT customer_personal_dates_recurrence_check CHECK (recurrence IN ('yearly', 'once'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_personal_dates_reminder_timing_check') THEN
    ALTER TABLE customer_personal_dates ADD CONSTRAINT customer_personal_dates_reminder_timing_check
      CHECK (reminder_timing IS NULL OR reminder_timing IN ('1_month', '2_weeks', '1_week', '3_days', 'same_day'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_customer_personal_dates_person ON customer_personal_dates (person_id);

-- Backfill: one person per distinct (customer, name), then link the existing dates to it.
INSERT INTO calendar_people (customer_id, name, relationship)
SELECT d.customer_id, min(btrim(d.name)), NULL
FROM customer_personal_dates d
WHERE d.person_id IS NULL AND btrim(d.name) <> ''
GROUP BY d.customer_id, lower(btrim(d.name))
ON CONFLICT DO NOTHING;

UPDATE customer_personal_dates d
SET person_id = p.id
FROM calendar_people p
WHERE d.person_id IS NULL AND p.customer_id = d.customer_id AND lower(btrim(p.name)) = lower(btrim(d.name));

UPDATE customer_personal_dates
SET kind = CASE WHEN occasion_label IS NULL OR btrim(occasion_label) = '' OR lower(btrim(occasion_label)) IN ('birthday', 'verjaardag') THEN 'birthday' ELSE 'other' END
WHERE kind = 'other' AND (occasion_label IS NULL OR btrim(occasion_label) = '' OR lower(btrim(occasion_label)) IN ('birthday', 'verjaardag'));
