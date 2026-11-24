-- Migration: 070_activities_read_target.sql
-- Adds read/unread tracking and a deep-link target to activities so the
-- frontend can show unread-count badges and route a notification click to
-- the entity it's about (pass, benefit/claim, credit, account).

ALTER TABLE activities
  ADD COLUMN IF NOT EXISTS is_read     boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS target_type text,
  ADD COLUMN IF NOT EXISTS target_id   uuid;

-- Partial index — unread-count queries only ever filter is_read = false.
CREATE INDEX IF NOT EXISTS idx_activities_customer_unread
  ON activities (customer_id)
  WHERE is_read = false;
