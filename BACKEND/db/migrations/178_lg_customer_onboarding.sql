-- ============================================================
-- Migration: 178_lg_customer_onboarding
-- Review #19 (Consumer onboarding: personalise LocalGifts).
--
-- Extends `lg_customer_preferences` (migration 175: preferred city +
-- `category_slugs` = what the customer likes to RECEIVE, already used for
-- "Recommended for you") with:
--   * the subcategories they narrowed that down to,
--   * what they like to GIVE ("same as receiving" by default),
--   * onboarding progress, so the 3-step flow is resumable and shows until
--     the customer completes or skips it.
--
-- `onboarding_status` is NULL for everyone who already existed (they are
-- never forced into onboarding). A row is only started with 'pending' right
-- after a NEW account verifies its email.
--
-- Safe to re-run: every statement is idempotent.
-- ============================================================

ALTER TABLE lg_customer_preferences
  ADD COLUMN IF NOT EXISTS receive_subcategory_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS give_same_as_receive    boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS give_category_slugs     text[]  NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS give_subcategory_ids    uuid[]  NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS onboarding_status       text,
  ADD COLUMN IF NOT EXISTS onboarding_step         int     NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

ALTER TABLE lg_customer_preferences DROP CONSTRAINT IF EXISTS lg_customer_preferences_onboarding_status_check;
ALTER TABLE lg_customer_preferences ADD CONSTRAINT lg_customer_preferences_onboarding_status_check
  CHECK (onboarding_status IS NULL OR onboarding_status IN ('pending', 'completed', 'skipped'));

ALTER TABLE lg_customer_preferences DROP CONSTRAINT IF EXISTS lg_customer_preferences_onboarding_step_check;
ALTER TABLE lg_customer_preferences ADD CONSTRAINT lg_customer_preferences_onboarding_step_check
  CHECK (onboarding_step BETWEEN 1 AND 3);
