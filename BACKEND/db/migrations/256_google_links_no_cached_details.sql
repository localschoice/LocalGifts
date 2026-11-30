-- ============================================================
-- Migration: 256_google_links_no_cached_details
-- Google listing links (migration 253): Google's terms allow storing the Place ID only. The app no longer writes Google's name or address
-- (the Admin views read them live); this clears any value written before that rule. The columns stay (always NULL). Safe to re-run.
-- ============================================================
UPDATE location_google_links SET google_name = NULL, google_address = NULL WHERE google_name IS NOT NULL OR google_address IS NOT NULL;
