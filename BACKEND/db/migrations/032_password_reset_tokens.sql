-- 032_password_reset_tokens.sql
-- Stores single-use, time-limited tokens for the forgot-password flow.
-- The backend accesses this table exclusively via the service role key, so
-- no authenticated or anon policies are needed.

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid        NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  token       text        NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used        boolean     NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_token       ON password_reset_tokens (token);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_customer_id ON password_reset_tokens (customer_id);

ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to password_reset_tokens"
  ON password_reset_tokens FOR ALL
  USING (auth.role() = 'service_role');
