-- 275: Shared Tag Mapping V2 (client workbook, 4 Dec 2026), the clearly safe part only. Idempotent; data only, no schema change.
--
-- The workbook's Cuisine tab lists Marokkaans / Moroccan and Fusion as owner-approved cuisines. Both are missing from give3_options.
-- They are added as cuisine rows (same parent as the other cuisines: refine_value 'good_food'), SWITCHED OFF, after the existing rows.
-- Nothing changes for customers or businesses until Admin switches them on (Admin > Gift options > Cuisines), which waits for the
-- client to confirm the final cuisine list (the workbook and the 11 Nov approved list differ).
-- Nothing is renamed, merged, switched off or deleted. Existing rows (also a manually added 'moroccan' / 'fusion') are left untouched.

INSERT INTO give3_options (kind, key, parent_id, label_nl, label_en, display_order, active)
SELECT 'cuisine', v.key, p.id, v.label_nl, v.label_en,
       (SELECT COALESCE(max(display_order), 0) FROM give3_options WHERE kind = 'cuisine') + v.pos,
       false
  FROM (VALUES ('moroccan', 'Marokkaans', 'Moroccan', 1),
               ('fusion',   'Fusion',     'Fusion',   2)) AS v(key, label_nl, label_en, pos)
  JOIN give3_options p ON p.kind = 'refine_value' AND p.key = 'good_food'
 WHERE NOT EXISTS (SELECT 1 FROM give3_options o WHERE o.kind = 'cuisine' AND o.key = v.key)
ON CONFLICT (kind, key) DO NOTHING;

-- Check: SELECT key, label_nl, label_en, active, display_order FROM give3_options WHERE kind = 'cuisine' ORDER BY display_order;
