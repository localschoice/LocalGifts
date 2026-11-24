-- Migration: 115_customer_preferences_ranking.sql
-- Preferences Onboarding redesign — adds the "Ranking Preferences" step
-- (client brief: Interests → Personal Preferences → Ranking Preferences →
-- Ready). Customer picks up to 3 of 5 fixed labels that should influence how
-- Home/Discover content is ranked for them.
--
-- NAMING NOTE: "ranking_preferences" here feeds services/matching.service.js
-- (content ranking of deals/locations shown to a customer) — unrelated to
-- Module D's customer-loyalty "Rank" per Member x Location (New/Visited/
-- Returned/Regular/Top Local, see 113_member_location_relationships.sql /
-- engagement.service.js). Same word, two different concepts — do not confuse.
--
-- Vocabulary kept in one place (constants/discoverFilters.js
-- RANKING_PREFERENCES) and mirrored here via CHECK so the DB can't end up
-- with a value the app doesn't know about; app layer additionally enforces
-- the max-3 selection (see customer.preferences.controller.js).

ALTER TABLE public.customer_preferences
  ADD COLUMN IF NOT EXISTS ranking_preferences text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.customer_preferences
  DROP CONSTRAINT IF EXISTS customer_preferences_ranking_preferences_valid;

ALTER TABLE public.customer_preferences
  ADD CONSTRAINT customer_preferences_ranking_preferences_valid
  CHECK (
    ranking_preferences <@ ARRAY[
      'highly_rated', 'loved_by_locals', 'best_value', 'new_and_interesting', 'independent_and_local'
    ]::text[]
    AND cardinality(ranking_preferences) <= 3
  );
