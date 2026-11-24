-- Migration 200: lock down public (anon/authenticated) database access
--
-- Security fix, 2026-11-05. The publishable key is public by design, but it
-- could read admin_users (including password_hash), contact/inquiry
-- submissions, orders, claims, passes and activities, and held UPDATE on
-- those tables. Live checks also showed the "active only" rules in earlier
-- migrations were not in force (all 131 locations readable, 42 active).
--
-- Nothing legitimate needs this access: all data goes through the Express API,
-- which uses the service role (bypasses RLS). Only Locals Choice's own
-- customer reads/realtime remain, via the owner-only policies at the bottom.
--
-- ORDER MATTERS: deploy the backend that uses supabaseAdmin everywhere BEFORE
-- running this, or Admin and public catalogue endpoints will fail.
--
-- The previous policies and grants are kept in security_backup_20261105_*.

BEGIN;

CREATE TABLE IF NOT EXISTS security_backup_20261105_policies AS
  SELECT * FROM pg_policies WHERE schemaname = 'public';

CREATE TABLE IF NOT EXISTS security_backup_20261105_table_grants AS
  SELECT grantee, table_name, privilege_type
  FROM information_schema.role_table_grants
  WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'PUBLIC');

CREATE TABLE IF NOT EXISTS security_backup_20261105_rls_state AS
  SELECT c.relname, c.relrowsecurity
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p');

-- Every existing policy goes: service_role bypasses RLS, so the service-role
-- policies were redundant and the rest are what this migration removes.
DO $$
DECLARE p record;
BEGIN
  FOR p IN SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;
END $$;

-- Tables and views: no direct access for public roles, RLS on for every table.
-- Objects owned by extensions (e.g. PostGIS) are left alone.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.oid::regclass AS name, c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND pg_get_userbyid(c.relowner) = current_user
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, anon, authenticated', r.name);
    EXECUTE format('GRANT ALL ON %s TO service_role', r.name);
    IF r.relkind IN ('r', 'p') THEN
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', r.name);
    END IF;
  END LOOP;
END $$;

-- Sequences.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.oid::regclass AS name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'S'
      AND pg_get_userbyid(c.relowner) = current_user
  LOOP
    EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM PUBLIC, anon, authenticated', r.name);
    EXECUTE format('GRANT ALL ON SEQUENCE %s TO service_role', r.name);
  END LOOP;
END $$;

-- Functions: confirm_partner_go_live, admin_set_gift_* etc. were callable
-- through the public API. Triggers keep working (EXECUTE is only checked when
-- a trigger is created, not when it fires).
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS name
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p')
      AND pg_get_userbyid(p.proowner) = current_user
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e'
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON ROUTINE %s FROM PUBLIC, anon, authenticated', r.name);
    EXECUTE format('GRANT EXECUTE ON ROUTINE %s TO service_role', r.name);
  END LOOP;
END $$;

-- New objects start closed too, so a future migration can't reopen this.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- Locals Choice reads a signed-in customer's own orders/activities/claims
-- directly (and over Realtime). Own rows only.
GRANT SELECT ON public.orders, public.activities, public.claims TO authenticated;

CREATE POLICY "orders: owner select" ON public.orders
  FOR SELECT TO authenticated USING (customer_id = auth.uid());
CREATE POLICY "activities: owner select" ON public.activities
  FOR SELECT TO authenticated USING (customer_id = auth.uid());
CREATE POLICY "claims: owner select" ON public.claims
  FOR SELECT TO authenticated USING (customer_id = auth.uid());

COMMIT;

NOTIFY pgrst, 'reload schema';
