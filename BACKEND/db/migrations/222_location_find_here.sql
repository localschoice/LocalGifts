-- 222: Store Page tile 4 "Hier kom je voor / What you'll find" (ONE MASTER 13 Nov 2026 §08): Admin manually selects and orders 1-3
-- existing canonical offerings (give3_options: offer or cuisine) per business. No free text, no automatic ranking; NULL/empty hides the
-- tile. Stored as an ordered array of option ids on the location (the order is the Admin's order). Idempotent.
ALTER TABLE locations ADD COLUMN IF NOT EXISTS find_here_option_ids uuid[];
DO $$ BEGIN
  ALTER TABLE locations ADD CONSTRAINT locations_find_here_max3 CHECK (find_here_option_ids IS NULL OR cardinality(find_here_option_ids) <= 3);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
COMMENT ON COLUMN locations.find_here_option_ids IS 'Store Page "Hier kom je voor": up to 3 give3_options ids (offer/cuisine), Admin-chosen, in display order.';
