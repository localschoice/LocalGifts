-- ============================================================
-- Migration: 096_business_settings_and_location_deletion
--
-- 1. Business OS Settings page (/business/settings):
--    - locations.timezone     — display-only config field, no scheduling
--                                logic reads it yet (defaults to the only
--                                timezone LC currently operates in).
--    - locations.deactivated_at — audit timestamp for "Deactivate Location"
--                                (business.settings.service.js), which
--                                otherwise just flips the existing
--                                `active` flag back to false.
--
-- 2. Business-initiated location removal, mirroring the customer account
--    deletion flow (058_account_deletion_requests.sql) but for a partner's
--    location instead of a customer's profile — same admin-review pattern,
--    same "no FK constraints, app-layer referential integrity" convention.
--    Unlike account deletion, approval here hard-deletes the location row
--    outright (existing FK cascades remove its offers/deals/cart/orders/
--    etc. — see 088_orders_schema.sql and friends), so the request/approve
--    flow additionally guards against locations with unresolved orders
--    (business.settings.controller.js / location-deletion.service.js).
-- ============================================================

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS timezone       text NOT NULL DEFAULT 'Europe/Amsterdam',
  ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;

CREATE TABLE IF NOT EXISTS location_deletion_requests (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id    uuid        NOT NULL,
  partner_id     uuid        NOT NULL,
  status         text        NOT NULL DEFAULT 'pending'
                             CHECK (status IN ('pending', 'approved', 'rejected')),
  reason         text,
  decision_note  text,
  resolved_by    uuid,
  requested_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE location_deletion_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to location_deletion_requests"
  ON location_deletion_requests FOR ALL
  USING (auth.role() = 'service_role');

CREATE INDEX IF NOT EXISTS idx_location_deletion_requests_location_id ON location_deletion_requests (location_id);
CREATE INDEX IF NOT EXISTS idx_location_deletion_requests_partner_id  ON location_deletion_requests (partner_id);
CREATE INDEX IF NOT EXISTS idx_location_deletion_requests_status      ON location_deletion_requests (status, requested_at DESC);

-- Only one open request per location at a time — the request endpoint
-- relies on a unique_violation (23505) to return 409 on a duplicate.
CREATE UNIQUE INDEX IF NOT EXISTS uq_location_deletion_requests_pending_per_location
  ON location_deletion_requests (location_id)
  WHERE (status = 'pending');
