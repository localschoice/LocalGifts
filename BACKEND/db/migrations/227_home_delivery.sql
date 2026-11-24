-- 227: Restaurant Home Delivery for Offer / Verrassing Gifts (Home Delivery ONE MASTER, 16 Nov 2026). Idempotent.
-- A small attached workflow: no new Gift type, no new payment, no new redemption. The paid Gift (gift_instances) stays the source of truth.

-- 1. Business-level delivery settings (one row per location). Switching OFF stops NEW sales only.
CREATE TABLE IF NOT EXISTS lg_delivery_settings (
  location_id      uuid PRIMARY KEY REFERENCES locations(id) ON DELETE CASCADE,
  enabled          boolean NOT NULL DEFAULT false,
  pc4_areas        text[]  NOT NULL DEFAULT '{}',          -- four-digit postcode areas, e.g. {1017,1018}
  delivery_days    text[]  NOT NULL DEFAULT '{}',          -- monday..sunday
  delivery_windows jsonb   NOT NULL DEFAULT '[]'::jsonb,   -- [{ "start": "17:00", "end": "19:00" }]
  min_notice_hours integer NOT NULL DEFAULT 24 CHECK (min_notice_hours BETWEEN 0 AND 336),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

-- 2. Per-Gift switch + allergen information (reviewed Gift fields, like the rest of the Offer content).
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS delivery_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS allergens_nl text;
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS allergens_en text;
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS delivery_ack_at timestamptz; -- the restaurant acknowledged the fixed meal + included delivery promise

-- 3. The giver-verified four-digit postcode, carried from checkout to the issued Gift.
ALTER TABLE lg_checkout_intents ADD COLUMN IF NOT EXISTS delivery_pc4 text;

-- 4. The sold delivery promise, frozen at purchase (later setting / menu changes never alter it).
CREATE TABLE IF NOT EXISTS lg_delivery_entitlements (
  gift_instance_id uuid PRIMARY KEY REFERENCES gift_instances(id) ON DELETE CASCADE,
  location_id      uuid NOT NULL REFERENCES locations(id),
  recipient_pc4    text NOT NULL CHECK (recipient_pc4 ~ '^[1-9][0-9]{3}$'),
  snapshot         jsonb NOT NULL,  -- { title, description, inclusions, allergens, delivery_days, delivery_windows, min_notice_hours, ... }
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- 5. Recipient delivery requests. Only the REQUEST can be cancelled / expire; the paid Gift is never touched.
CREATE TABLE IF NOT EXISTS lg_delivery_requests (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_instance_id uuid NOT NULL REFERENCES gift_instances(id) ON DELETE CASCADE,
  location_id      uuid NOT NULL REFERENCES locations(id),
  status           text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'confirmed', 'cancelled', 'expired', 'completed')),
  full_postcode    text NOT NULL,
  house_number     text NOT NULL,
  house_suffix     text,
  street           text,
  city             text,
  preferred_date   date NOT NULL,
  window_start     text NOT NULL,
  window_end       text NOT NULL,
  phone            text NOT NULL,
  agreed_date      date,
  agreed_window_start text,
  agreed_window_end   text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  expires_at       timestamptz NOT NULL,
  responded_at     timestamptz,
  responded_by     uuid,
  completed_at     timestamptz
);

-- One active request per Gift (a second tap / second tab cannot create a duplicate business task).
CREATE UNIQUE INDEX IF NOT EXISTS lg_delivery_requests_one_active
  ON lg_delivery_requests (gift_instance_id) WHERE status IN ('requested', 'confirmed');
CREATE INDEX IF NOT EXISTS lg_delivery_requests_location_idx ON lg_delivery_requests (location_id, status, created_at DESC);

-- Server-side only (service role). Address and phone are personal data: no anon / authenticated access.
ALTER TABLE lg_delivery_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_delivery_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE lg_delivery_requests ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE lg_delivery_requests IS 'Home Delivery requests: requested -> confirmed -> completed (existing redemption), or requested -> cancelled / expired (15 minutes, expires_at). The paid Gift is never changed by a request.';
