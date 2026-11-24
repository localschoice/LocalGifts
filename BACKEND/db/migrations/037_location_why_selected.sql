-- Adds "Why selected?" content fields to locations.
-- Each location can have a short intro text and up to three selection reasons.

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS why_selected_intro    text,
  ADD COLUMN IF NOT EXISTS why_selected_reason_1 text,
  ADD COLUMN IF NOT EXISTS why_selected_reason_2 text,
  ADD COLUMN IF NOT EXISTS why_selected_reason_3 text;
