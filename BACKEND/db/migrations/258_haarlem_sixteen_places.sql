-- ============================================================
-- Migration: 258_haarlem_sixteen_places
-- Client brief 1 Dec 2026 (#2 "Location & distance selector"): Regio Haarlem has exactly 16 places - Aerdenhout, Bentveld,
-- Bloemendaal, Driehuis, Haarlem, Halfweg, Heemstede, IJmuiden, Overveen, Santpoort-Noord, Santpoort-Zuid, Spaarndam, Velserbroek,
-- Vogelenzang, Zandvoort, Zwanenburg. Migration 252 also added Bennebroek, Vijfhuizen, Velsen-Zuid and Velsen-Noord; they are switched
-- off here (is_active = false), never deleted: ids, coordinates and the region link stay, so Admin can switch one on again later and
-- nothing that points at them breaks.
-- Live check 1 Dec 2026 (read-only): no location, customer preference or delivery area points at these four places.
-- Safe to re-run; the 16 places and every other region are not touched.
-- ============================================================

UPDATE cities c SET is_active = false
FROM areas a
WHERE a.id = c.area_id
  AND a.slug = 'haarlem-coast'
  AND c.name IN ('Bennebroek', 'Vijfhuizen', 'Velsen-Zuid', 'Velsen-Noord')
  AND c.is_active IS DISTINCT FROM false;
