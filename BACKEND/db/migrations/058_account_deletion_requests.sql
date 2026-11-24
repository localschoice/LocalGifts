-- Migration: 058_account_deletion_requests.sql
-- Customer-initiated account deletion goes through admin approval rather than
-- an immediate hard delete — payments/invoices must survive for accounting
-- records, so the customer row is soft-deleted (anonymized) only once an
-- admin approves the request, never on the customer's own DELETE call.

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS status     TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'deletion_requested', 'deleted')),
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- FK constraints omitted intentionally, same as claims/likes/activities —
-- referential integrity is enforced at the application layer.
CREATE TABLE IF NOT EXISTS account_deletion_requests (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id    uuid        NOT NULL,
  status         text        NOT NULL DEFAULT 'pending'
                             CHECK (status IN ('pending', 'approved', 'rejected')),
  reason         text,
  decision_note  text,
  resolved_by    uuid,
  requested_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE account_deletion_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to account_deletion_requests"
  ON account_deletion_requests FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_deletion_requests_customer_id ON account_deletion_requests (customer_id);
CREATE INDEX IF NOT EXISTS idx_deletion_requests_status      ON account_deletion_requests (status, requested_at DESC);

-- Only one open request per customer at a time — lets the request endpoint
-- rely on a unique_violation (23505) to return 409 on a duplicate request.
CREATE UNIQUE INDEX IF NOT EXISTS uq_deletion_requests_pending_per_customer
  ON account_deletion_requests (customer_id)
  WHERE (status = 'pending');
