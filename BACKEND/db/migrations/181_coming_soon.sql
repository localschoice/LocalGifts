-- Review #30 - LocalGifts Coming Soon: Early Access sign-ups and "Recommend a Local Favorite" tips.
-- Neither creates an account, a business or anything LIVE; both are only stored for the admin team.
-- Safe to re-run.

CREATE TABLE IF NOT EXISTS lg_early_access_signups (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email              text NOT NULL,
  email_normalized   text NOT NULL,
  first_name         text,
  locale             text NOT NULL DEFAULT 'nl' CHECK (locale IN ('nl', 'en')),
  consent_at         timestamptz NOT NULL DEFAULT now(),
  source             text NOT NULL DEFAULT 'coming_soon',
  unsubscribe_token  text NOT NULL DEFAULT (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  unsubscribed_at    timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lg_early_access_email_uq ON lg_early_access_signups (email_normalized);
CREATE UNIQUE INDEX IF NOT EXISTS lg_early_access_token_uq ON lg_early_access_signups (unsubscribe_token);
CREATE INDEX IF NOT EXISTS lg_early_access_created_idx ON lg_early_access_signups (created_at DESC);

CREATE TABLE IF NOT EXISTS lg_local_tips (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name      text NOT NULL,
  city               text NOT NULL,
  -- lower-cased, whitespace-collapsed business name + city: the duplicate-prevention key
  dedupe_key         text NOT NULL,
  category           text,
  reason             text,
  website_or_social  text,
  tipper_email       text,
  locale             text NOT NULL DEFAULT 'nl' CHECK (locale IN ('nl', 'en')),
  submissions_count  integer NOT NULL DEFAULT 1,
  status             text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'archived')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS lg_local_tips_dedupe_uq ON lg_local_tips (dedupe_key);
CREATE INDEX IF NOT EXISTS lg_local_tips_created_idx ON lg_local_tips (created_at DESC);

ALTER TABLE lg_early_access_signups ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_local_tips ENABLE ROW LEVEL SECURITY;
