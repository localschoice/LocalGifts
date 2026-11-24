-- 053_featured_benefit.sql
-- "Benefits" are location deals surfaced on the homepage (deals are already
-- labelled "Benefit" in the admin UI). No new table is needed — this just
-- lets an admin pin one existing active deal as the homepage's featured
-- benefit, mirroring featured_location_id from 026_site_settings.sql.

INSERT INTO site_settings (key, value)
VALUES ('featured_benefit_id', 'null')
ON CONFLICT (key) DO NOTHING;
