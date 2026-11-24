-- ============================================================
-- Migration: 034_supabase_auth_migration
-- Replaces the custom customer auth system with Supabase Auth.
--
-- Safe to run only when all data is test data — this truncates
-- all customer-linked rows and drops the customers and
-- password_reset_tokens tables.
--
-- What changes:
--   DROPPED  → customers (replaced by auth.users + profiles)
--   DROPPED  → password_reset_tokens (Supabase Auth handles this)
--   CREATED  → profiles (name, email, locale linked to auth.users)
--   UPDATED  → passes.customer_id FK now points to profiles(id)
-- ============================================================

-- 1. Clear all test data in dependency-safe order
--    CASCADE on each TRUNCATE clears any tables that reference it.
TRUNCATE TABLE scan_logs CASCADE;
TRUNCATE TABLE rewards    CASCADE;
TRUNCATE TABLE payments   CASCADE;
TRUNCATE TABLE webhook_events CASCADE;
TRUNCATE TABLE passes     CASCADE;
TRUNCATE TABLE password_reset_tokens CASCADE;
TRUNCATE TABLE customers  CASCADE;

-- 2. Drop tables replaced by Supabase Auth
DROP TABLE IF EXISTS password_reset_tokens;

-- 3. Drop FK constraints on passes that reference customers
--    (referred_by_customer_id was already dropped in migration 013)
ALTER TABLE passes DROP CONSTRAINT IF EXISTS passes_customer_id_fkey;

-- 4. Drop the customers table
DROP TABLE IF EXISTS customers;

-- 5. Create the profiles table linked to Supabase auth.users
CREATE TABLE IF NOT EXISTS profiles (
  id         UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name       TEXT        NOT NULL,
  email      TEXT        NOT NULL,
  locale     TEXT        NOT NULL DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Service role can do everything (backend uses this)
CREATE POLICY "profiles: service role full access"
  ON profiles FOR ALL
  USING (auth.role() = 'service_role');

-- Authenticated users can read their own profile
CREATE POLICY "profiles: owner select"
  ON profiles FOR SELECT TO authenticated
  USING (auth.uid() = id);

-- 6. Re-add FK from passes.customer_id → profiles(id)
ALTER TABLE passes
  ADD CONSTRAINT passes_customer_id_fkey
  FOREIGN KEY (customer_id) REFERENCES profiles(id) ON DELETE SET NULL;
