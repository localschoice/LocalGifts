// Migration 247 (client confirmed answers, 30 Nov 2026) on a real Postgres (PGlite): the video fee and payment cost split on refund
// attempts with their checks, the review invitation due moment (backfilled from created_at), the Dutch "Gepland" CMS rows, and a second run.
//   PGLITE_DIR=<folder of @electric-sql/pglite> node scripts/verify-refund-fees-review-invites-migration.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = process.env.PGLITE_DIR;
if (!dir) { console.error('Set PGLITE_DIR.'); process.exit(2); }
const { PGlite } = await import(pathToFileURL(path.join(dir, 'dist/index.js')).href);
let pass = 0; let fail = 0; const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log('FAIL', m); } };
const mig = readFileSync(new URL('../db/migrations/247_refund_fees_review_invites.sql', import.meta.url), 'utf8');
const db = new PGlite();
const q = async (sql, params) => (await db.query(sql, params)).rows;

// The shapes from migrations 117, 135, 205 and 246.
await db.exec(`
  CREATE TABLE gift_instances (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text);
  CREATE TABLE gift_refund_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gift_instance_id uuid NOT NULL REFERENCES gift_instances(id),
    amount_cents int NOT NULL CHECK (amount_cents > 0), status text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now(),
    service_fee_cents int NOT NULL DEFAULT 0 CHECK (service_fee_cents >= 0), retained_service_fee_cents int
  );
  CREATE TABLE gift_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), gift_instance_id uuid UNIQUE REFERENCES gift_instances(id), location_id uuid,
    review_token text, invite_sent_at timestamptz, submitted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE lg_cms_content (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL, locale text NOT NULL, value text NOT NULL,
    content_type text NOT NULL DEFAULT 'text', updated_at timestamptz NOT NULL DEFAULT now(), updated_by text, UNIQUE(key, locale));
  INSERT INTO gift_instances (id, status) VALUES ('00000000-0000-4000-8000-000000000001', 'redeemed');
  INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents, status) VALUES ('00000000-0000-4000-8000-000000000001', 5000, 'completed');
  INSERT INTO gift_reviews (gift_instance_id, review_token, created_at) VALUES ('00000000-0000-4000-8000-000000000001', 'tok', '2026-11-20T10:00:00Z');
  INSERT INTO lg_cms_content (key, locale, value) VALUES
    ('journey.scheduled', 'nl', 'Ingepland'), ('journey.scheduled', 'en', 'Scheduled'), ('checkout.thankyou.status_scheduled', 'nl', 'Ingepland'),
    ('given.tabs.scheduled', 'nl', 'Ingepland'), ('given.scheduled', 'nl', 'ingepland'), ('checkout.thankyou.scheduled_title', 'nl', 'Cadeau ingepland'),
    ('journey.refunded', 'nl', 'Iets eigens');
`);

await db.exec(mig);
await db.exec(mig); // safe to re-run

const cols = await q(`SELECT table_name, column_name, is_nullable FROM information_schema.columns
  WHERE (table_name = 'gift_refund_attempts' AND column_name IN ('video_fee_cents', 'retained_video_fee_cents', 'payment_fee_cents'))
     OR (table_name = 'gift_reviews' AND column_name = 'invite_due_at')`);
const col = (t, c) => cols.find((r) => r.table_name === t && r.column_name === c);
ok(col('gift_refund_attempts', 'video_fee_cents')?.is_nullable === 'NO', 'video_fee_cents NOT NULL');
ok(col('gift_refund_attempts', 'payment_fee_cents')?.is_nullable === 'NO', 'payment_fee_cents NOT NULL');
ok(col('gift_refund_attempts', 'retained_video_fee_cents')?.is_nullable === 'YES', 'retained_video_fee_cents nullable');
ok(!!col('gift_reviews', 'invite_due_at'), 'invite_due_at added');

const [old] = await q('SELECT video_fee_cents, retained_video_fee_cents, payment_fee_cents FROM gift_refund_attempts');
ok(old.video_fee_cents === 0 && old.payment_fee_cents === 0 && old.retained_video_fee_cents === null, 'an existing attempt reads as no fees returned');
await q(`INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents, status, service_fee_cents, video_fee_cents, payment_fee_cents, retained_video_fee_cents)
  VALUES ('00000000-0000-4000-8000-000000000001', 5327, 'pending', 199, 99, 29, 0)`);
ok((await q('SELECT count(*)::int AS n FROM gift_refund_attempts WHERE video_fee_cents = 99 AND payment_fee_cents = 29'))[0].n === 1, 'a refund with all fees is stored');
for (const [c, v] of [['video_fee_cents', -1], ['payment_fee_cents', -1], ['retained_video_fee_cents', -5]]) {
  let refused = false;
  try { await q(`INSERT INTO gift_refund_attempts (gift_instance_id, amount_cents, ${c}) VALUES ('00000000-0000-4000-8000-000000000001', 100, ${v})`); } catch { refused = true; }
  ok(refused, `a negative ${c} is refused`);
}

const [review] = await q('SELECT invite_due_at, created_at FROM gift_reviews');
ok(review.invite_due_at?.getTime() === review.created_at.getTime(), 'an existing review row is due from its creation');
ok((await q(`SELECT indexname FROM pg_indexes WHERE indexname = 'idx_gift_reviews_invite_due'`)).length === 1, 'due index exists');

// The re-arm the backend runs for the 3rd, 5th, ... redemption.
await q(`UPDATE gift_reviews SET invite_sent_at = now() WHERE review_token = 'tok'`);
const rearmed = await q(`UPDATE gift_reviews SET invite_due_at = now(), invite_sent_at = NULL WHERE gift_instance_id = '00000000-0000-4000-8000-000000000001' AND submitted_at IS NULL RETURNING id`);
ok(rearmed.length === 1, 'an unsubmitted review can be re-armed');

const cms = Object.fromEntries((await q('SELECT key, locale, value FROM lg_cms_content')).map((r) => [`${r.locale}:${r.key}`, r.value]));
ok(cms['nl:journey.scheduled'] === 'Gepland', 'journey.scheduled -> Gepland');
ok(cms['nl:checkout.thankyou.status_scheduled'] === 'Gepland', 'status_scheduled -> Gepland');
ok(cms['nl:given.tabs.scheduled'] === 'Gepland', 'given.tabs.scheduled -> Gepland');
ok(cms['nl:given.scheduled'] === 'gepland', 'given.scheduled -> gepland');
ok(cms['en:journey.scheduled'] === 'Scheduled', 'EN untouched');
ok(cms['nl:checkout.thankyou.scheduled_title'] === 'Cadeau ingepland', 'titles untouched');
ok(cms['nl:journey.refunded'] === 'Iets eigens', 'other rows untouched');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
