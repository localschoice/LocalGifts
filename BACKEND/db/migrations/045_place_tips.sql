-- Migration: 045_place_tips.sql
-- "Tip a place" submissions from the homepage (Section 4: Not every place gets selected).
-- Public visitors submit tips for places they think should be selected; admin reviews.

CREATE TABLE IF NOT EXISTS place_tips (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),

  place_name            text        NOT NULL,
  city_area             text        NOT NULL,
  reason                text        NOT NULL,
  website_or_instagram  text,
  tipper_name           text,
  tipper_email          text,

  status                text        NOT NULL DEFAULT 'new'
                                    CHECK (status IN ('new', 'reviewed', 'maybe', 'selected', 'rejected')),

  created_at             timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE place_tips ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to place_tips"
  ON place_tips FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_place_tips_created_at ON place_tips (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_place_tips_status      ON place_tips (status);
