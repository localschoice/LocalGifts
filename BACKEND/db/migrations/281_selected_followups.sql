-- 281_selected_followups.sql
-- Selected · Haarlem 30 · follow-up emails with the same personal link (client, 1 Jan 2027).
--
-- The personal link's token itself is never stored in plain text (277 keeps only its SHA-256). To send the same link again, the
-- invitation email now also keeps the token encrypted (`lg_selected_mail.token_enc`, AES-256-GCM, key held by the backend only).
-- Links sent before this migration have no stored token: for those a follow-up needs a new invitation email.
--
-- lg_selected_followups: one row per follow-up email, tied to the invitation email (slug, mail_version) whose link it repeats.
-- 'sending' (on its way), 'sent' (provider accepted), 'failed' (not accepted) or 'unknown' (no clear answer: a manager checks the
-- provider log). At most one follow-up per business can be 'sending' at a time, so a double click never sends twice.
-- Service role only (RLS on, no policies). Needs 277 + 280. Rerunnable.

BEGIN;

ALTER TABLE lg_selected_mail ADD COLUMN IF NOT EXISTS token_enc text;
DO $$ BEGIN
  ALTER TABLE lg_selected_mail ADD CONSTRAINT lg_selected_mail_token_enc_len CHECK (token_enc IS NULL OR length(token_enc) BETWEEN 40 AND 300);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS lg_selected_followups (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug          text NOT NULL CHECK (length(slug) BETWEEN 1 AND 160),
  mail_version  integer NOT NULL,
  token_hash    text NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  recipient     text NOT NULL CHECK (length(recipient) BETWEEN 3 AND 254),
  subject       text NOT NULL CHECK (length(subject) BETWEEN 1 AND 160),
  body          text NOT NULL CHECK (length(body) BETWEEN 1 AND 1200),
  reference     text NOT NULL UNIQUE CHECK (length(reference) BETWEEN 1 AND 200),
  is_test       boolean NOT NULL DEFAULT false,
  status        text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed', 'unknown')),
  provider_id   text,
  error         text CHECK (error IS NULL OR length(error) <= 300),
  sent_by       text NOT NULL CHECK (length(sent_by) BETWEEN 1 AND 160),
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at   timestamptz,
  FOREIGN KEY (slug, mail_version) REFERENCES lg_selected_mail (slug, version)
);
CREATE UNIQUE INDEX IF NOT EXISTS lg_selected_followups_one_sending ON lg_selected_followups (slug) WHERE status = 'sending';
CREATE INDEX IF NOT EXISTS lg_selected_followups_slug ON lg_selected_followups (slug, created_at DESC);

ALTER TABLE lg_selected_followups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lg_selected_followups FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON lg_selected_followups TO service_role;

COMMIT;
