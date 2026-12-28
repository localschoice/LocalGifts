-- 276: Cuisine list (client answer 4) and the one Business preference label that matches the Shared Tag Mapping sheet word for word in
-- meaning (client answer 7), Implementation Clarifications 24 Dec 2026. Idempotent; data only, no schema change.
--
-- Switch on Marokkaans, Fusion, Amerikaans and Koreaans after the 16 active cuisines (20 in total) and use the name "Mediterraan".
-- "Japans & sushi" already has the right name. Greek, Vietnamese and Spanish stay off. Keys (identifiers) are unchanged.

UPDATE give3_options AS o
   SET active = true, display_order = v.pos
  FROM (VALUES ('moroccan', 17), ('fusion', 18), ('american', 19), ('korean', 20)) AS v(key, pos)
 WHERE o.kind = 'cuisine' AND o.key = v.key;

UPDATE give3_options SET label_nl = 'Mediterraan' WHERE kind = 'cuisine' AND key = 'mediterranean';

-- Answer 7: equivalent sheet labels, identifiers kept, no splits, no more specific facts. Only Privéruimte qualifies: the sheet's
-- "Private room" is the same fact as "Private Space". Wheelchair / parking / groups / terrace are splits (deferred); accessible toilet,
-- low-sensory visit window and family-friendly space are more specific facts (not inferred).
UPDATE give3_options SET label_en = 'Private room' WHERE kind = 'facility' AND key = 'private_room';

-- Check (20 rows): SELECT key, label_nl, label_en, display_order FROM give3_options WHERE kind = 'cuisine' AND active ORDER BY display_order;
