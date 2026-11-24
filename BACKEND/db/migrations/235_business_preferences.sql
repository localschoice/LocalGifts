-- 235: Zaakvoorkeuren (client answer 10, 19 Nov 2026; approved list in the 20 Nov handoff, section 03).
-- The 19 business preferences reuse the EXISTING Give option identifiers (give3_options kinds environment / accessibility / facility /
-- service, migration 218); only "In de zaak" is new (service.on_site). The business-wide choice is stored per location. It never switches
-- on fulfilment options for individual Gifts: existing pickup / delivery / on-site settings stay authoritative.
BEGIN;

INSERT INTO give3_options (kind, key, label_nl, label_en, display_order)
VALUES ('service', 'on_site', 'In de zaak', 'At the Business', 0)
ON CONFLICT (kind, key) DO NOTHING;

-- Approved English labels, used consistently in Business, Admin and consumer views. Dutch labels stay as they are.
UPDATE give3_options AS o SET label_en = v.en, updated_at = now()
FROM (VALUES
  ('accessibility', 'wheelchair', 'Wheelchair Accessible'), ('environment', 'water', 'Waterfront'), ('environment', 'beach', 'Beachfront'),
  ('environment', 'city_centre', 'Central Location'), ('facility', 'terrace', 'Outdoor Seating'),
  ('environment', 'nature', 'Natural Setting'), ('environment', 'indoors', 'Indoor'), ('environment', 'outdoors', 'Outdoor'),
  ('accessibility', 'accessible_toilet', 'Accessible Toilet'), ('accessibility', 'low_sensory', 'Low-Stimulation Environment'),
  ('accessibility', 'visually_impaired', 'Suitable for Visually Impaired Visitors'),
  ('facility', 'parking', 'Parking Available'), ('facility', 'child_friendly', 'Child-Friendly'), ('facility', 'private_room', 'Private Space'),
  ('facility', 'groups', 'Suitable for Groups'),
  ('service', 'on_site', 'At the Business'), ('service', 'pickup', 'Pickup'), ('service', 'delivery', 'Delivery'),
  ('service', 'at_home', 'At the Customer''s Location')
) AS v(kind, key, en)
WHERE o.kind = v.kind AND o.key = v.key AND o.label_en IS DISTINCT FROM v.en;

CREATE TABLE IF NOT EXISTS location_give_options (
  location_id uuid        NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  option_id   uuid        NOT NULL REFERENCES give3_options(id) ON DELETE RESTRICT,
  created_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid,
  PRIMARY KEY (location_id, option_id)
);
CREATE INDEX IF NOT EXISTS idx_location_give_options_option ON location_give_options(option_id);
ALTER TABLE location_give_options ENABLE ROW LEVEL SECURITY; -- server-only access, like gift_give_options

COMMIT;
