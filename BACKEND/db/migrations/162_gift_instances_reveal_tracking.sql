-- Migration: 162_gift_instances_reveal_tracking.sql
-- Review-doc item 5 ("Modern Email Templates") — closes two real gaps:
-- E12 "Gift Revealed" (no way to know a recipient's FIRST real reveal,
-- vs. every repeat page view) and E13 "Unopened Reminder" (no way to find
-- gifts delivered-but-never-opened, and no way to avoid re-sending the
-- reminder every single sweep once sent).
--
-- `revealed_at` is set once, atomically, on the first time GET
-- /api/lg/reveal/:secure_token actually resolves a real, revealable gift
-- (services/lg.reveal.service.js:getRevealByToken) — a conditional
-- `UPDATE ... WHERE revealed_at IS NULL` so a repeat visit never re-fires
-- the "Gift Revealed" email. `reminder_sent_at` is set by the new
-- jobs/lgUnopenedReminder.js sweep once the one-time reminder email goes
-- out, so the same instance is never reminded twice.
ALTER TABLE gift_instances
  ADD COLUMN IF NOT EXISTS revealed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz;

-- Supports jobs/lgUnopenedReminder.js's own sweep query (delivered,
-- never revealed, never reminded, delivered more than N days ago).
CREATE INDEX IF NOT EXISTS idx_gift_instances_unopened_reminder
  ON gift_instances (delivered_at)
  WHERE revealed_at IS NULL AND reminder_sent_at IS NULL;
