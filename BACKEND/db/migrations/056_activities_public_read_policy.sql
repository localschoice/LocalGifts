-- Migration: 056_activities_public_read_policy.sql
-- Allows Supabase Realtime (anon key) to read activities for live customer
-- notification updates. Mirrors 044_claims_public_read_policy.sql — the
-- frontend has no Supabase Auth session (customers authenticate via this
-- app's own Bearer token), so postgres_changes needs an anon/authenticated
-- SELECT policy or RLS silently drops every change event before it reaches
-- the client. Visibility is scoped client-side via the subscription's
-- customer_id=eq.<id> filter; write access remains service-role only.

CREATE POLICY "Public read on activities"
  ON activities FOR SELECT
  USING (true);
