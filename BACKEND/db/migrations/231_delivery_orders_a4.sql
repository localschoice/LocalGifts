-- 231: A4 Order Management on top of Home Delivery (migration 227). Idempotent. Same table, more states, an order reference and a
-- durable event log (A3 reads it). Delivery states never redeem or refund the Gift.
--   requested (awaiting acceptance) -> confirmed (accepted) -> preparing -> on_the_way -> delivered
--   requested -> declined | expired ; confirmed/preparing -> cancelled ; preparing/on_the_way -> delivery_issue
--   completed = legacy value from 227 (kept readable, no longer written)

ALTER TABLE lg_delivery_requests DROP CONSTRAINT IF EXISTS lg_delivery_requests_status_check;
ALTER TABLE lg_delivery_requests ADD CONSTRAINT lg_delivery_requests_status_check CHECK (status IN (
  'requested', 'confirmed', 'preparing', 'on_the_way', 'delivered', 'declined', 'expired', 'cancelled', 'delivery_issue', 'completed'));

ALTER TABLE lg_delivery_requests ADD COLUMN IF NOT EXISTS reference text;
ALTER TABLE lg_delivery_requests ADD COLUMN IF NOT EXISTS issue_note text;
ALTER TABLE lg_delivery_requests ADD COLUMN IF NOT EXISTS status_changed_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS lg_delivery_requests_reference_key ON lg_delivery_requests (reference) WHERE reference IS NOT NULL;

-- One active order attempt per Gift, now including the fulfilment states.
DROP INDEX IF EXISTS lg_delivery_requests_one_active;
CREATE UNIQUE INDEX IF NOT EXISTS lg_delivery_requests_one_active
  ON lg_delivery_requests (gift_instance_id) WHERE status IN ('requested', 'confirmed', 'preparing', 'on_the_way');

-- Durable, append-only order events (A3 shows only these committed events). One row per real transition.
CREATE TABLE IF NOT EXISTS lg_delivery_request_events (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id       uuid NOT NULL REFERENCES lg_delivery_requests(id) ON DELETE CASCADE,
  gift_instance_id uuid NOT NULL REFERENCES gift_instances(id) ON DELETE CASCADE,
  location_id      uuid NOT NULL REFERENCES locations(id),
  actor_type       text NOT NULL CHECK (actor_type IN ('recipient', 'business', 'admin', 'system')),
  actor_id         uuid,
  previous_status  text,
  new_status       text NOT NULL,
  note             text,
  created_at       timestamptz NOT NULL DEFAULT now()
);
-- A transition into a state is recorded once per order attempt (deduplicates retries and concurrent writers).
CREATE UNIQUE INDEX IF NOT EXISTS lg_delivery_request_events_once ON lg_delivery_request_events (request_id, new_status);
CREATE INDEX IF NOT EXISTS lg_delivery_request_events_instance_idx ON lg_delivery_request_events (gift_instance_id, created_at);

ALTER TABLE lg_delivery_request_events ENABLE ROW LEVEL SECURITY;

-- Backfill: give existing requests a reference and their known events (placed + current state), once.
UPDATE lg_delivery_requests SET reference = 'LG-' || lpad((floor(random() * 90000) + 10000)::int::text, 5, '0') WHERE reference IS NULL;
INSERT INTO lg_delivery_request_events (request_id, gift_instance_id, location_id, actor_type, previous_status, new_status, created_at)
  SELECT id, gift_instance_id, location_id, 'recipient', NULL, 'requested', created_at FROM lg_delivery_requests
  ON CONFLICT (request_id, new_status) DO NOTHING;
INSERT INTO lg_delivery_request_events (request_id, gift_instance_id, location_id, actor_type, previous_status, new_status, created_at)
  SELECT id, gift_instance_id, location_id, CASE WHEN status = 'expired' THEN 'system' ELSE 'business' END, 'requested', status, COALESCE(responded_at, expires_at)
  FROM lg_delivery_requests WHERE status IN ('confirmed', 'cancelled', 'expired')
  ON CONFLICT (request_id, new_status) DO NOTHING;
