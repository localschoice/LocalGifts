-- Migration: 046_initiative_tips.sql
-- "Tip an initiative" submissions from the homepage (Section 11: Local initiatives).
-- Public visitors submit local causes/projects/clubs worth attention; admin reviews.

CREATE TABLE IF NOT EXISTS initiative_tips (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),

  initiative_name       text        NOT NULL,
  city_area             text        NOT NULL,
  initiative_type       text        NOT NULL,
  reason                text        NOT NULL,
  website_or_instagram  text,
  tipper_name           text,
  tipper_email          text,

  status                text        NOT NULL DEFAULT 'new'
                                    CHECK (status IN ('new', 'reviewed', 'maybe', 'selected', 'rejected')),

  created_at             timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE initiative_tips ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to initiative_tips"
  ON initiative_tips FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_initiative_tips_created_at ON initiative_tips (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_initiative_tips_status      ON initiative_tips (status);
