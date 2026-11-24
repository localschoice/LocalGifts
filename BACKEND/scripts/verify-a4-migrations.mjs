/**
 * scripts/verify-a4-migrations.mjs
 *
 * Runs migrations 202 and 203 on a throwaway in-memory Postgres (PGlite) with a minimal copy of the tables they touch, then exercises
 * the constraints, freeze triggers, state machine, atomic review function, go-live promotion and the legacy backfill.
 * Nothing here can reach a real database. PGlite is not a project dependency:
 *   npm i --prefix /some/tmp @electric-sql/pglite
 *   PGLITE_DIR=/some/tmp/node_modules/@electric-sql/pglite node scripts/verify-a4-migrations.mjs
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR to an installed @electric-sql/pglite folder.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
const { btree_gist } = await import(pathToFileURL(path.join(dir, 'dist/contrib/btree_gist.js')).href);

let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`  ok  ${name}`); } else { fail += 1; console.log(`FAIL  ${name} ${extra}`); } };
const rejects = async (name, promise, match) => {
  try { await promise; ok(name, false, '(no error)'); } catch (e) { ok(name, !match || String(e.message).includes(match) || e.code === match, `(got ${e.code} ${e.message})`); }
};

const db = new PGlite({ extensions: { btree_gist } });
const migrations = new URL('../db/migrations/', import.meta.url);
const readMigration = (name) => readFileSync(new URL(name, migrations), 'utf8').replace(/NOTIFY pgrst.*$/m, '');

await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA extensions; CREATE SCHEMA storage;
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE admin_users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
  CREATE TABLE partners (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), active boolean NOT NULL DEFAULT true, onboarding_status text NOT NULL DEFAULT 'live');
  CREATE TABLE locations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, active boolean NOT NULL DEFAULT true, partner_id uuid REFERENCES partners(id),
    availability_state text NOT NULL DEFAULT 'live', images jsonb NOT NULL DEFAULT '[]', opening_hours jsonb,
    menu jsonb NOT NULL DEFAULT '{"images":[],"pdf_url":null,"external_link":null}'
  );
  CREATE TABLE location_special_dates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), location_id uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    date date NOT NULL, closed boolean NOT NULL DEFAULT true, open_time time, close_time time, note text,
    created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (location_id, date)
  );
  CREATE TABLE lg_menu_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), location_id uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    category text NOT NULL DEFAULT 'other', name_nl text NOT NULL, name_en text NOT NULL, description_nl text, description_en text,
    price numeric(10,2) NOT NULL, image_url text, active boolean NOT NULL DEFAULT true, sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  );
`);

const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const newLocation = async ({ partner = 'live', active = true, menuImages = [] } = {}) => {
  let partnerId = null;
  if (partner) partnerId = (await one(`INSERT INTO partners (onboarding_status) VALUES ($1) RETURNING id`, [partner])).id;
  const loc = await one(`INSERT INTO locations (active, partner_id, menu) VALUES ($1, $2, $3) RETURNING id`, [active, partnerId, JSON.stringify({ images: menuImages, pdf_url: null, external_link: null })]);
  return { id: loc.id, partnerId };
};

// Data that exists before the migrations.
const liveLoc = await newLocation({ menuImages: ['https://x/location-menus/a.jpg', 'https://x/location-menus/b.jpg'] });
const draftLoc = await newLocation({ partner: 'in_review', active: false });
const adminLoc = await newLocation({ partner: null });
await db.query(`INSERT INTO lg_menu_items (location_id, category, name_nl, name_en, description_nl, price, sort_order) VALUES
  ($1, 'coffee', 'Koffie', 'Coffee', 'Vers', 3.50, 1), ($1, 'lunch', 'Tosti', 'Toastie', NULL, 7.25, 2), ($1, 'lunch', 'Oud', 'Old', NULL, 1, 3)`, [liveLoc.id]);
await db.query(`UPDATE lg_menu_items SET active = false WHERE name_nl = 'Oud'`);
await db.query(`INSERT INTO lg_menu_items (location_id, name_nl, name_en, price) VALUES ($1, 'Soep', 'Soup', 6)`, [draftLoc.id]);
await db.query(`INSERT INTO lg_menu_items (location_id, category, name_nl, name_en, price) VALUES ($1, 'Bakery', 'Brood', 'Bread', 4)`, [adminLoc.id]);
await db.query(`INSERT INTO location_special_dates (location_id, date, closed) VALUES ($1, '2026-12-25', true)`, [liveLoc.id]);

console.log('Apply');
await db.exec(readMigration('202_store_hours_and_gallery.sql'));
await db.exec(readMigration('203_lg_menu_photos_and_revisions.sql'));
await db.exec(readMigration('202_store_hours_and_gallery.sql'));
await db.exec(readMigration('203_lg_menu_photos_and_revisions.sql'));
ok('both migrations apply twice', true);

console.log('Backfill');
const liveRevs = (await db.query(`SELECT * FROM lg_menu_revisions WHERE location_id = $1`, [liveLoc.id])).rows;
ok('re-run did not duplicate revisions', liveRevs.length === 1, JSON.stringify(liveRevs.length));
ok('LIVE location becomes PUBLISHED', liveRevs[0].status === 'PUBLISHED');
const pointer = await one(`SELECT last_published_menu_revision_id p FROM locations WHERE id = $1`, [liveLoc.id]);
ok('public pointer set', pointer.p === liveRevs[0].id);
const cats = liveRevs[0].content.categories;
ok('legacy categories capitalised and ordered', cats.map((c) => c.name).join() === 'Coffee,Lunch', JSON.stringify(cats.map((c) => c.name)));
ok('inactive item not copied', cats[1].items.length === 1 && cats[1].items[0].name === 'Tosti');
ok('price converted to cents', cats[0].items[0].price_cents === 350 && cats[1].items[0].price_cents === 725);
ok('both legacy languages kept', cats[0].items[0].name === 'Koffie' && cats[0].items[0].name_en === 'Coffee');
ok('non-LIVE legacy menu is a private DRAFT', (await one(`SELECT status FROM lg_menu_revisions WHERE location_id = $1`, [draftLoc.id])).status === 'DRAFT');
ok('non-LIVE has no public pointer', (await one(`SELECT last_published_menu_revision_id p FROM locations WHERE id = $1`, [draftLoc.id])).p === null);
ok('partner-less active location is published', (await one(`SELECT status FROM lg_menu_revisions WHERE location_id = $1`, [adminLoc.id])).status === 'PUBLISHED');
const photos = (await db.query(`SELECT * FROM location_menu_photos WHERE location_id = $1 ORDER BY sort_order`, [liveLoc.id])).rows;
ok('legacy menu photos copied once, in order', photos.length === 2 && photos[0].legacy_url.endsWith('a.jpg'), String(photos.length));
ok('private bucket created', (await one(`SELECT public FROM storage.buckets WHERE id = 'location-menu-photos'`)).public === false);

console.log('Access');
const grants = await db.query(`SELECT grantee FROM information_schema.role_table_grants WHERE table_name IN ('lg_menu_revisions','lg_menu_revision_events','location_menu_photos') AND grantee IN ('anon','authenticated','PUBLIC')`);
ok('no anon/authenticated grants', grants.rows.length === 0, JSON.stringify(grants.rows));
const rls = await db.query(`SELECT relname FROM pg_class WHERE relname IN ('lg_menu_revisions','lg_menu_revision_events','location_menu_photos') AND relrowsecurity`);
ok('RLS enabled on all three', rls.rows.length === 3);
const pol = await db.query(`SELECT policyname FROM pg_policies WHERE tablename IN ('lg_menu_revisions','lg_menu_revision_events','location_menu_photos')`);
ok('no policies', pol.rows.length === 0);
const anonExec = await one(`SELECT has_function_privilege('anon', 'lg_menu_review_decide(uuid,uuid,text,text,text)', 'EXECUTE') a`);
ok('anon cannot execute the review function', anonExec.a === false);

console.log('Exceptions');
await rejects('duplicate single date refused', db.query(`INSERT INTO location_special_dates (location_id, date) VALUES ($1, '2026-12-25')`, [liveLoc.id]), '23505');
await db.query(`INSERT INTO location_special_dates (location_id, date, end_date) VALUES ($1, '2026-12-20', '2026-12-31')`, [liveLoc.id]);
ok('range containing a single date allowed', true);
await rejects('overlapping range refused', db.query(`INSERT INTO location_special_dates (location_id, date, end_date) VALUES ($1, '2026-12-31', '2027-01-02')`, [liveLoc.id]), '23P01');
await db.query(`INSERT INTO location_special_dates (location_id, date, end_date) VALUES ($1, '2027-01-01', '2027-01-02')`, [liveLoc.id]);
ok('adjacent range allowed', true);
await db.query(`INSERT INTO location_special_dates (location_id, date, end_date) VALUES ($1, '2026-12-20', '2026-12-22')`, [draftLoc.id]);
ok('same range at another location allowed', true);
await rejects('end before start refused', db.query(`INSERT INTO location_special_dates (location_id, date, end_date) VALUES ($1, '2028-01-05', '2028-01-01')`, [liveLoc.id]), '23514');

console.log('State machine');
const adminId = (await one(`INSERT INTO admin_users DEFAULT VALUES RETURNING id`)).id;
const newRevision = async (locationId, number) => one(`INSERT INTO lg_menu_revisions (location_id, revision_number, content) VALUES ($1, $2, $3) RETURNING *`, [locationId, number, JSON.stringify({ categories: [{ id: 'c', name: `v${number}`, items: [] }] })]);
const submit = (id) => db.query(`UPDATE lg_menu_revisions SET status = 'IN_REVIEW', content_hash = 'h', submitted_at = now(), confirmed_complete = true WHERE id = $1`, [id]);
const decide = (id, decision, feedback = null, hash = 'h') => one(`SELECT lg_menu_review_decide($1, $2, $3, $4, $5) r`, [id, adminId, decision, feedback, hash]);
const rev = (id) => one(`SELECT * FROM lg_menu_revisions WHERE id = $1`, [id]);

const v2 = await newRevision(liveLoc.id, 2);
await db.query(`UPDATE lg_menu_revisions SET content = '{"categories":[]}' WHERE id = $1`, [v2.id]);
ok('a DRAFT is editable', (await rev(v2.id)).content.categories.length === 0);
await rejects('second DRAFT refused', newRevision(liveLoc.id, 3), '23505');
await rejects('DRAFT cannot jump to PUBLISHED', db.query(`UPDATE lg_menu_revisions SET status = 'PUBLISHED' WHERE id = $1`, [v2.id]), 'menu_revision_invalid_transition');
await rejects('DRAFT cannot jump to APPROVED', db.query(`UPDATE lg_menu_revisions SET status = 'APPROVED' WHERE id = $1`, [v2.id]), 'menu_revision_invalid_transition');
await rejects('decide on a DRAFT refused', decide(v2.id, 'APPROVED'), 'revision_not_in_review');
await submit(v2.id);
await rejects('frozen content cannot change', db.query(`UPDATE lg_menu_revisions SET content = '{"categories":[{"x":1}]}' WHERE id = $1`, [v2.id]), 'menu_revision_immutable');
await rejects('frozen hash cannot change', db.query(`UPDATE lg_menu_revisions SET content_hash = 'z' WHERE id = $1`, [v2.id]), 'menu_revision_immutable');
await rejects('frozen revision cannot be deleted', db.query(`DELETE FROM lg_menu_revisions WHERE id = $1`, [v2.id]), 'menu_revision_immutable');
const v3 = await newRevision(liveLoc.id, 3);
ok('new DRAFT allowed while one is in review', v3.status === 'DRAFT');
await rejects('second IN_REVIEW refused', submit(v3.id), '23505');
await rejects('changes without feedback refused', decide(v2.id, 'CHANGES_REQUIRED', '   '), 'feedback_required');
await rejects('wrong hash refused', decide(v2.id, 'APPROVED', null, 'other'), 'revision_hash_mismatch');
await rejects('missing hash refused', decide(v2.id, 'APPROVED', null, null), 'revision_hash_mismatch');
await rejects('forged decision refused', decide(v2.id, 'PUBLISHED'), 'invalid_decision');
const changed = (await decide(v2.id, 'CHANGES_REQUIRED', 'Check the lunch price')).r;
ok('changes required recorded', changed.status === 'CHANGES_REQUIRED');
const v2row = await rev(v2.id);
ok('decision, reviewer, time and feedback stored', v2row.decision === 'CHANGES_REQUIRED' && v2row.reviewed_by === adminId && v2row.reviewed_at && v2row.feedback === 'Check the lunch price');
ok('public pointer unchanged by changes required', (await one(`SELECT last_published_menu_revision_id p FROM locations WHERE id = $1`, [liveLoc.id])).p === liveRevs[0].id);
await rejects('double decision refused', decide(v2.id, 'APPROVED'), 'revision_not_in_review');
await rejects('feedback cannot be rewritten', db.query(`UPDATE lg_menu_revisions SET feedback = 'x' WHERE id = $1`, [v2.id]), 'menu_revision_immutable');
await rejects('CHANGES_REQUIRED cannot go back', db.query(`UPDATE lg_menu_revisions SET status = 'IN_REVIEW' WHERE id = $1`, [v2.id]), 'menu_revision_invalid_transition');

console.log('Approve on LIVE');
await submit(v3.id);
const approved = (await decide(v3.id, 'APPROVED')).r;
ok('LIVE approve publishes', approved.status === 'PUBLISHED' && approved.business_live === true);
const after = await one(`SELECT last_published_menu_revision_id p FROM locations WHERE id = $1`, [liveLoc.id]);
ok('pointer moved to the reviewed revision', after.p === v3.id);
ok('previous public revision marked replaced', (await rev(liveRevs[0].id)).superseded_at !== null);
const v3row = await rev(v3.id);
ok('approved_at and published_at stored', v3row.approved_at && v3row.published_at);
const events = (await db.query(`SELECT action, actor_type FROM lg_menu_revision_events WHERE revision_id = $1 ORDER BY created_at`, [v3.id])).rows;
ok('audit has approval and publication', events.map((e) => e.action).join() === 'approved,published', JSON.stringify(events));
await rejects('audit rows cannot change', db.query(`UPDATE lg_menu_revision_events SET note = 'x' WHERE revision_id = $1`, [v3.id]), 'menu_revision_event_immutable');
await rejects('audit rows cannot be deleted', db.query(`DELETE FROM lg_menu_revision_events WHERE revision_id = $1`, [v3.id]), 'menu_revision_event_immutable');

console.log('Approve on non-LIVE, then go live');
const pending = await newLocation({ partner: 'paid_awaiting_activation', active: false });
const p1 = await newRevision(pending.id, 1);
await submit(p1.id);
const approvedPrivate = (await decide(p1.id, 'APPROVED')).r;
ok('non-LIVE approve stays private', approvedPrivate.status === 'APPROVED' && approvedPrivate.business_live === false);
ok('no public pointer on non-LIVE', (await one(`SELECT last_published_menu_revision_id p FROM locations WHERE id = $1`, [pending.id])).p === null);
ok('approval did not activate the business', (await one(`SELECT onboarding_status s FROM partners WHERE id = $1`, [pending.partnerId])).s === 'paid_awaiting_activation');
await db.query(`UPDATE partners SET onboarding_status = 'live' WHERE id = $1`, [pending.partnerId]);
ok('partner live but location inactive: still private', (await rev(p1.id)).status === 'APPROVED');
await db.query(`UPDATE locations SET active = true WHERE id = $1`, [pending.id]);
ok('going LIVE publishes the waiting approval', (await rev(p1.id)).status === 'PUBLISHED');
ok('pointer set at go-live', (await one(`SELECT last_published_menu_revision_id p FROM locations WHERE id = $1`, [pending.id])).p === p1.id);
const goLiveEvent = await one(`SELECT actor_type FROM lg_menu_revision_events WHERE revision_id = $1 AND action = 'published'`, [p1.id]);
ok('system recorded as publisher', goLiveEvent?.actor_type === 'system');

console.log('LIVE rule');
const isLive = async (id) => (await one(`SELECT lg_location_is_live($1) l`, [id])).l;
ok('live partner + active location', await isLive(liveLoc.id));
await db.query(`UPDATE partners SET active = false WHERE id = $1`, [liveLoc.partnerId]);
ok('deactivated partner is not LIVE', !(await isLive(liveLoc.id)));
await db.query(`UPDATE partners SET active = true WHERE id = $1`, [liveLoc.partnerId]);
await db.query(`UPDATE locations SET availability_state = 'not_redeemable' WHERE id = $1`, [liveLoc.id]);
ok('not_redeemable is not LIVE', !(await isLive(liveLoc.id)));
await db.query(`UPDATE locations SET availability_state = 'stopped_for_sale' WHERE id = $1`, [liveLoc.id]);
ok('stopped_for_sale stays LIVE', await isLive(liveLoc.id));
ok('partner-less active location is LIVE', await isLive(adminLoc.id));
ok('missing location is not LIVE', !(await isLive('00000000-0000-0000-0000-000000000000')));

console.log('Location delete');
await db.query(`DELETE FROM locations WHERE id = $1`, [pending.id]);
ok('deleting a location still cascades past the freeze', (await one(`SELECT count(*)::int c FROM lg_menu_revisions WHERE location_id = $1`, [pending.id])).c === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
