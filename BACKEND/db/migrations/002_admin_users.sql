-- ============================================================
-- Migration: 002_admin_users
-- Project:   Locals Choice
-- ============================================================

CREATE TABLE admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- Row Level Security
-- Service role bypasses RLS entirely — policies govern client access only.
-- ============================================================

ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;

-- admin_users: no client policies — locked to service_role only
