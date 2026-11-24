-- Splits "Why selected?" content into NL/EN variants, matching the
-- description_nl/description_en convention already used on locations/deals.
-- Existing single-language values are backfilled into the _nl columns since
-- that is the site's default locale (see locale = 'nl' defaults in the API).

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS why_selected_intro_nl    text,
  ADD COLUMN IF NOT EXISTS why_selected_intro_en    text,
  ADD COLUMN IF NOT EXISTS why_selected_reason_1_nl text,
  ADD COLUMN IF NOT EXISTS why_selected_reason_1_en text,
  ADD COLUMN IF NOT EXISTS why_selected_reason_2_nl text,
  ADD COLUMN IF NOT EXISTS why_selected_reason_2_en text,
  ADD COLUMN IF NOT EXISTS why_selected_reason_3_nl text,
  ADD COLUMN IF NOT EXISTS why_selected_reason_3_en text;

UPDATE locations
SET
  why_selected_intro_nl    = COALESCE(why_selected_intro_nl, why_selected_intro),
  why_selected_reason_1_nl = COALESCE(why_selected_reason_1_nl, why_selected_reason_1),
  why_selected_reason_2_nl = COALESCE(why_selected_reason_2_nl, why_selected_reason_2),
  why_selected_reason_3_nl = COALESCE(why_selected_reason_3_nl, why_selected_reason_3)
WHERE why_selected_intro IS NOT NULL
   OR why_selected_reason_1 IS NOT NULL
   OR why_selected_reason_2 IS NOT NULL
   OR why_selected_reason_3 IS NOT NULL;
