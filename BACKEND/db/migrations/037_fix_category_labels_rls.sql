-- The backend uses the anon key (SUPABASE_PUBLISHABLE_KEY), not the service role
-- key, so auth.role() is always 'anon' for server-side calls. Access control is
-- handled by Express requireAdmin middleware, not Supabase RLS.
-- Replace the overly-restrictive authenticated-only write policies with open
-- policies that match the pattern used by all other tables in this project.

-- category_labels
DROP POLICY IF EXISTS "Authenticated users have full access to category_labels" ON category_labels;

CREATE POLICY "Full access to category_labels"
  ON category_labels FOR ALL USING (true) WITH CHECK (true);

-- location_secondary_labels
DROP POLICY IF EXISTS "Authenticated users have full access to location_secondary_labels" ON location_secondary_labels;

CREATE POLICY "Full access to location_secondary_labels"
  ON location_secondary_labels FOR ALL USING (true) WITH CHECK (true);
