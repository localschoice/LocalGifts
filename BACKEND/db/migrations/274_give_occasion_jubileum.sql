-- 274: Give page "Iets te vieren?" (client brief "Geven | UI & Stories Update V2", Dec 2026).
--
-- The Give page now shows exactly three occasion cards and Bedankje is no longer one of the default three (it stays under the arrow,
-- "Alle momenten"). The target design shows Kerst, Verjaardag and Jubileum, so this adds the Jubileum occasion page. Its card opens
-- Give Step 2 with the existing 'anniversary' occasion selected (app mapping jubileum -> anniversary); the page itself works like every
-- other occasion page (Admin links Gifts in Admin > Occasion pages). No countdown: an anniversary has no common date.
-- The tile photo is a stand-in until the client supplies one (replace the file or upload a new image in Admin). Safe to re-run.

INSERT INTO give_occasion_pages (key, title_nl, title_en, tile_label_nl, tile_label_en, banner_title_nl, banner_title_en, banner_text_nl, banner_text_en, countdown_rule, tile_image_url, banner_image_url, active, display_order)
VALUES ('jubileum', 'Jubileumcadeaus', 'Anniversary gifts', 'Jubileum', 'Anniversary', 'Jubileum', 'Anniversary',
        'Vier samen een mijlpaal met iets lokaals.', 'Celebrate a milestone together with something local.',
        NULL, '/give-home/occ-jubileum.jpg', NULL, true, 25)
ON CONFLICT (key) DO NOTHING;

-- Check: SELECT key, tile_label_nl, active, display_order FROM give_occasion_pages ORDER BY display_order;
