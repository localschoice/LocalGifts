-- Migration: 044_claims_public_read_policy.sql
-- Allows Supabase Realtime (anon key) to read claims for live vendor page updates.
-- Write access remains restricted to service role only.

CREATE POLICY "Public read on claims"
  ON claims FOR SELECT
  USING (true);
