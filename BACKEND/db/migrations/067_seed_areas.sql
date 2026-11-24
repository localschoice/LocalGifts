-- One-off data seed: initial Areas (and a starting City for Haarlem & Coast).
-- Safe to re-run — slugs/names are unique, so ON CONFLICT DO NOTHING skips
-- anything already inserted.

INSERT INTO areas (name, slug) VALUES
  ('Haarlem & Coast',        'haarlem-coast'),
  ('Rotterdam Area',         'rotterdam-area'),
  ('The Hague & Coast',      'the-hague-coast'),
  ('Leiden & Dunes',         'leiden-dunes'),
  ('Groningen Area',         'groningen-area'),
  ('Maastricht Hills',       'maastricht-hills'),
  ('Brabant Area',           'brabant-area'),
  ('Eindhoven Area',         'eindhoven-area'),
  ('Twente Area',            'twente-area'),
  ('Amsterdam Area',         'amsterdam-area'),
  ('Utrecht Area',           'utrecht-area'),
  ('Alkmaar & North Coast',  'alkmaar-north-coast')
ON CONFLICT (slug) DO NOTHING;

-- Starting cities for Haarlem & Coast
INSERT INTO cities (name, slug, area_id)
SELECT v.name, v.slug, a.id
FROM (VALUES
  ('Haarlem',   'haarlem'),
  ('Zandvoort', 'zandvoort')
) AS v(name, slug)
JOIN areas a ON a.slug = 'haarlem-coast'
ON CONFLICT (name, area_id) DO NOTHING;
