-- 250: "Suggest a Local Favourite" redesign (client brief 06, 30 Nov 2026).
-- A tip picked from the Google search keeps its Google Place ID and address for the admin team (Admin -> Early access -> Recommendations
-- shows the address and a Google Maps link). Manual tips leave both empty. Additive only; the app stores tips without them until applied.
ALTER TABLE lg_local_tips ADD COLUMN IF NOT EXISTS google_place_id text;
ALTER TABLE lg_local_tips ADD COLUMN IF NOT EXISTS address text;
