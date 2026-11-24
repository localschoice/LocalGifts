-- Migration: 140_locations_give_admin_notes
-- Give Admin (track 02) — TASK 2: Business Detail's "Business notes"
-- section (spec §4, PDF page 2 mock). Investigated first (per this task's
-- own instruction): no admin-notes-style column exists anywhere on
-- `locations` today — checked 092_locations_profile_extensions.sql,
-- 102_locations_overview_fields.sql, and every other migration
-- (grepped for "notes"/"admin_notes" across the whole db/migrations
-- directory) — genuinely nothing to reuse.
--
-- `give_admin_notes`, not a bare `notes` — this is a Give-Admin-specific
-- internal field (per the spec's own Business Detail section), not a
-- general-purpose admin-notes feature for the rest of the LC admin app.
-- Naming it generically would misrepresent its scope and risk a future
-- unrelated feature reusing/colliding with it. Free text, nullable,
-- admin-only — never shown to the business owner or the customer.
ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS give_admin_notes text;
