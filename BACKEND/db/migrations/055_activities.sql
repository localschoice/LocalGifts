-- Migration: 055_activities.sql
-- Customer-facing activity/notification feed. One row per user-facing event
-- (pass purchased, benefit claimed, referral credit earned, account changes...).
--
-- FK constraints are omitted intentionally, same as claims (043_claims.sql) and
-- likes (054_likes.sql) — referential integrity is enforced at the application layer.

CREATE TABLE IF NOT EXISTS activities (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   uuid        NOT NULL,
  category      text        NOT NULL,
  type          text        NOT NULL,
  icon          text        NOT NULL,
  color         text        NOT NULL,
  title         text        NOT NULL,
  description   text,
  status_label  text,
  status_tone   text,
  metadata      jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to activities"
  ON activities FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_activities_customer_id ON activities (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activities_category    ON activities (customer_id, category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activities_metadata     ON activities USING gin (metadata);
