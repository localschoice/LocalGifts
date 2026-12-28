/**
 * LocalGifts for Kids, phase 0 (migration 270): global switch, region threshold / override, Admin review rules and the
 * server-side catalogue gate (Gift detail and store page in world=kids).
 * Run: node --test --experimental-test-module-mocks __tests__/kids.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'stub';

// ── in-memory database ──────────────────────────────────────────────────────
const db = {};
let seq = 0;
const table = (t) => (db[t] ??= []);
const pick = (row, cols) => row;

class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.lim = null; this.ord = null; }
  select() { this.returning = true; return this; }
  eq(c, v) { this.f.push((r) => r[c] === v); return this; }
  neq(c, v) { this.f.push((r) => r[c] !== v); return this; }
  in(c, vs) { this.f.push((r) => vs.includes(r[c])); return this; }
  gt(c, v) { this.f.push((r) => r[c] > v); return this; }
  gte(c, v) { this.f.push((r) => r[c] >= v); return this; }
  lt(c, v) { this.f.push((r) => r[c] < v); return this; }
  order(c, o = {}) { this.ord = { c, asc: o.ascending !== false }; return this; }
  limit(n) { this.lim = n; return this; }
  range() { return this; }
  insert(row) { this.op = 'insert'; this.row = row; return this; }
  update(row) { this.op = 'update'; this.row = row; return this; }
  upsert(row, opts = {}) { this.op = 'upsert'; this.row = row; this.opts = opts; return this; }
  delete() { this.op = 'delete'; return this; }
  single() { this.one = true; return this; }
  maybeSingle() { this.one = true; return this; }
  rows() {
    let rows = table(this.t).filter((r) => this.f.every((fn) => fn(r)));
    if (this.ord) rows = [...rows].sort((a, b) => (a[this.ord.c] > b[this.ord.c] ? 1 : -1) * (this.ord.asc ? 1 : -1));
    if (this.lim != null) rows = rows.slice(0, this.lim);
    return rows;
  }
  run() {
    const out = (rows) => ({ data: this.one ? rows[0] ?? null : rows, error: null });
    if (this.op === 'insert') {
      const rows = (Array.isArray(this.row) ? this.row : [this.row]).map((r) => ({ id: `id-${++seq}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...r }));
      table(this.t).push(...rows);
      return out(rows);
    }
    if (this.op === 'upsert') {
      const keys = (this.opts.onConflict ?? 'id').split(',');
      const existing = table(this.t).find((r) => keys.every((k) => r[k] === this.row[k]));
      if (existing) {
        if (!this.opts.ignoreDuplicates) Object.assign(existing, this.row);
        return out(this.opts.ignoreDuplicates ? [] : [existing]);
      }
      const row = { id: `id-${++seq}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), attempts: 0, resent_count: 0, ...this.row };
      table(this.t).push(row);
      return out([row]);
    }
    if (this.op === 'update') {
      const rows = this.rows();
      for (const r of rows) Object.assign(r, this.row);
      return out(rows);
    }
    if (this.op === 'delete') {
      const rows = this.rows();
      db[this.t] = table(this.t).filter((r) => !rows.includes(r));
      return out(rows);
    }
    return out(this.rows().map((r) => pick(r)));
  }
  then(res, rej) { return Promise.resolve(this.run()).then(res, rej); }
}
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: (t) => new Q(t), rpc: async () => ({ data: null, error: null }) } });


const kids = await import('../services/kids.service.js');
const { parseKidsWorld, kidsStoreProjection, parseDiscoverQuery } = await import('../controllers/lg.public.controller.js');

const AREA = 'a0000000-0000-4000-8000-000000000001';
const AREA2 = 'a0000000-0000-4000-8000-000000000002';
const ADMIN = { sub: 'admin-1', email: 'admin@test' };

function gift(i, { area = AREA, loc = `loc-${i % 5}`, status = 'published', endDate = null, active = true } = {}) {
  return { id: `g-${i}`, title_nl: `Gift ${i}`, status, end_date: endDate, location: { id: loc, name: loc, active, city: { area_id: area }, partner: { active: true } } };
}
function review(i, extra = {}) {
  return { gift_id: `g-${i}`, review_status: 'approved', child_use_suitable: true, display_safe: true, ...extra };
}
function seed({ enabled = true, isPublic = true, preview = [], gifts = 15, mode = 'auto', reviews = null } = {}) {
  for (const k of Object.keys(db)) delete db[k];
  table('areas').push({ id: AREA, name: 'Regio Haarlem', is_active: true, kids_mode: mode }, { id: AREA2, name: 'Regio Utrecht', is_active: true, kids_mode: 'auto' });
  for (let i = 0; i < gifts; i++) table('gifts').push(gift(i));
  for (const r of reviews ?? Array.from({ length: gifts }, (_, i) => review(i))) table('gift_kids_reviews').push(r);
  if (enabled !== null) table('site_settings').push({ key: 'kids', value: { enabled, public: isPublic, preview_emails: preview, min_gifts: 15, min_businesses: 5 } });
}
beforeEach(() => seed());

test('default: Kids is off without a setting; nothing is eligible', async () => {
  seed({ enabled: null });
  assert.deepEqual(await kids.getKidsSettings().then(({ enabled, min_gifts, min_businesses }) => ({ enabled, min_gifts, min_businesses })), { enabled: false, min_gifts: 15, min_businesses: 5 });
  assert.equal((await kids.getKidsEligibleGiftIds()).size, 0);
  assert.deepEqual(await kids.getKidsStatus(), { enabled: false, region_live: false, live_area_ids: [] });
});

test('global switch off hides everything even with approved Gifts and region on', async () => {
  seed({ enabled: false, mode: 'on' });
  assert.equal((await kids.getKidsEligibleGiftIds()).size, 0);
});

test('region auto: live at 15 approved Gifts from 5 businesses, not at 14', async () => {
  assert.equal((await kids.getKidsEligibleGiftIds()).size, 15);
  assert.deepEqual((await kids.getKidsStatus({ areaId: AREA })).region_live, true);
  assert.deepEqual((await kids.getKidsStatus({ areaId: AREA2 })).region_live, false);
  seed({ gifts: 14 });
  assert.equal((await kids.getKidsEligibleGiftIds()).size, 0);
  const { regions } = await kids.getKidsRegions();
  const h = regions.find((r) => r.id === AREA);
  assert.equal(h.approved_gifts, 14); assert.equal(h.businesses, 5); assert.equal(h.threshold_met, false); assert.equal(h.live, false);
});

test('region auto: 15 Gifts from only 4 businesses is not enough', async () => {
  seed({ gifts: 0, reviews: [] });
  for (let i = 0; i < 15; i++) { table('gifts').push(gift(i, { loc: `loc-${i % 4}` })); table('gift_kids_reviews').push(review(i)); }
  assert.equal((await kids.getKidsEligibleGiftIds()).size, 0);
});

test('Admin override: on opens a small region, off closes a full one', async () => {
  seed({ gifts: 2, mode: 'on' });
  assert.equal((await kids.getKidsEligibleGiftIds()).size, 2);
  seed({ mode: 'off' });
  assert.equal((await kids.getKidsEligibleGiftIds()).size, 0);
});

test('only approved Gifts with the right use; unpublished, expired and inactive businesses never count', async () => {
  seed({ gifts: 0, reviews: [], mode: 'on' });
  table('gifts').push(gift(1), gift(2), gift(3), gift(4), gift(5, { status: 'draft' }), gift(6, { endDate: '2020-01-01T00:00:00Z' }), gift(7, { active: false }));
  table('gift_kids_reviews').push(
    review(1),
    review(2, { child_use_suitable: false, display_safe: true }), // flowers for grandma: Give only
    review(3, { review_status: 'uncertain' }),
    review(4, { review_status: 'rejected', child_use_suitable: false, display_safe: false }),
    review(5), review(6), review(7),
  );
  assert.deepEqual([...(await kids.getKidsEligibleGiftIds({ use: kids.KIDS_USE.CHILD }))].sort(), ['g-1']);
  assert.deepEqual([...(await kids.getKidsEligibleGiftIds({ use: kids.KIDS_USE.DISPLAY }))].sort(), ['g-1', 'g-2']);
});

test('switching Kids on globally needs an explicit confirmation; thresholds are validated and audited', async () => {
  seed({ enabled: false });
  assert.equal((await kids.saveKidsSettings({ enabled: true }, ADMIN)).error, 'confirmation_required');
  const ok = await kids.saveKidsSettings({ enabled: true, confirm: true, min_gifts: 20 }, ADMIN);
  assert.equal(ok.data.enabled, true); assert.equal(ok.data.min_gifts, 20);
  assert.equal((await kids.saveKidsSettings({ min_gifts: -1 }, ADMIN)).error, 'invalid_threshold');
  assert.ok(table('give_admin_audit_events').some((e) => e.action === 'kids_settings_changed'));
});

test('preview (28 Dec): Kids on but not public is closed for guests and other adults, open for the preview list and child mode', async () => {
  const { runWithKidsViewer } = await import('../lib/kidsViewer.js');
  seed({ isPublic: false, preview: ['Tester@Example.nl'] });
  assert.deepEqual(await kids.getKidsStatus({ areaId: AREA }), { enabled: false, region_live: false, live_area_ids: [] });
  assert.equal((await kids.getKidsEligibleGiftIds()).size, 0);
  const other = await runWithKidsViewer({ email: 'someone@example.nl' }, () => kids.getKidsStatus({ areaId: AREA }));
  assert.equal(other.enabled, false);
  const tester = await runWithKidsViewer({ email: 'tester@example.nl' }, () => kids.getKidsStatus({ areaId: AREA }));
  assert.equal(tester.enabled, true); assert.equal(tester.preview, true); assert.equal(tester.region_live, true);
  assert.equal((await runWithKidsViewer({ email: 'TESTER@example.nl' }, () => kids.getKidsEligibleGiftIds())).size, 15);
  assert.equal((await runWithKidsViewer({ child: true }, () => kids.getKidsEligibleGiftIds())).size, 15);
  seed({ isPublic: true });
  assert.equal((await kids.getKidsStatus({ areaId: AREA })).preview, false);
});

test('preview settings: making Kids public needs confirmation; preview emails validated, lower-cased, de-duplicated', async () => {
  seed({ isPublic: false });
  assert.equal((await kids.saveKidsSettings({ public: true }, ADMIN)).error, 'confirmation_required');
  assert.equal((await kids.saveKidsSettings({ preview_emails: ['not-an-email'] }, ADMIN)).error, 'invalid_preview_emails');
  const ok = await kids.saveKidsSettings({ preview_emails: ['A@x.nl', 'a@x.nl ', 'b@y.nl'] }, ADMIN);
  assert.deepEqual(ok.data.preview_emails, ['a@x.nl', 'b@y.nl']); assert.equal(ok.data.public, false);
  assert.equal((await kids.saveKidsSettings({ public: true, confirm: true }, ADMIN)).data.public, true);
});

test('region mode: only auto / on / off, audited', async () => {
  assert.equal((await kids.setRegionKidsMode(AREA, 'maybe', ADMIN)).error, 'invalid_mode');
  assert.equal((await kids.setRegionKidsMode(AREA, 'off', ADMIN)).data.kids_mode, 'off');
  assert.equal(table('areas').find((a) => a.id === AREA).kids_mode, 'off');
  assert.ok(table('give_admin_audit_events').some((e) => e.action === 'kids_region_mode_changed'));
});

test('review rules: approval needs a use, rejection clears both uses, ages and lists validated', () => {
  assert.equal(kids.validateKidsReview({ review_status: 'approved' }).error, 'approval_needs_a_use');
  assert.equal(kids.validateKidsReview({ review_status: 'maybe' }).error, 'invalid_status');
  assert.equal(kids.validateKidsReview({ review_status: 'uncertain', min_age: 10, max_age: 4 }).error, 'invalid_age');
  assert.equal(kids.validateKidsReview({ review_status: 'uncertain', min_age: 18 }).error, 'invalid_age');
  const rej = kids.validateKidsReview({ review_status: 'rejected', child_use_suitable: true, display_safe: true });
  assert.equal(rej.row.child_use_suitable, false); assert.equal(rej.row.display_safe, false);
  const ok = kids.validateKidsReview({ review_status: 'approved', child_use_suitable: true, age_bands: ['4-6', 'x', '4-6'], supervision: 'required', indoor_outdoor: ['indoor', 'space'], min_age: '6' });
  assert.deepEqual(ok.row.age_bands, ['4-6']); assert.deepEqual(ok.row.indoor_outdoor, ['indoor']); assert.equal(ok.row.min_age, 6); assert.equal(ok.row.supervision, 'required');
});

test('saving a review upserts one row per Gift and is audited; unknown Gift 404', async () => {
  seed({ gifts: 1, reviews: [] });
  assert.equal((await kids.saveKidsReview('nope', { review_status: 'uncertain' }, ADMIN)).status, 404);
  await kids.saveKidsReview('g-0', { review_status: 'uncertain' }, ADMIN);
  await kids.saveKidsReview('g-0', { review_status: 'approved', child_use_suitable: true }, ADMIN);
  assert.equal(table('gift_kids_reviews').length, 1);
  assert.equal(table('gift_kids_reviews')[0].review_status, 'approved');
  assert.equal(table('give_admin_audit_events').filter((e) => e.action === 'kids_review_saved').length, 2);
});

test('suggested queue: Gifts tagged with the shared child tags and not yet reviewed', async () => {
  seed({ gifts: 3, reviews: [review(0)] });
  table('give3_options').push({ id: 'opt-kids', kind: 'who', key: 'with_children' });
  table('gift_give_options').push({ gift_id: 'g-0', option_id: 'opt-kids' }, { gift_id: 'g-1', option_id: 'opt-kids' });
  table('give_taxonomy_items').push({ id: 'attr-fam', system_key: 'attr_for_family' });
  table('gift_attributes').push({ gift_id: 'g-2', attribute_id: 'attr-fam' });
  const { data } = await kids.listKidsReviewQueue({ status: 'suggested' });
  assert.deepEqual(data.items.map((i) => i.gift.id).sort(), ['g-1', 'g-2']);
  assert.equal(data.counts.approved, 1);
});

test('world parameter: regular by default, kids with child / display use, anything else refused', () => {
  assert.equal(parseKidsWorld({}), null);
  assert.deepEqual(parseKidsWorld({ world: 'kids' }), { use: 'child' });
  assert.deepEqual(parseKidsWorld({ world: 'kids', kids_use: 'display' }), { use: 'display' });
  assert.ok(parseKidsWorld({ world: 'teens' }).error);
  assert.ok(parseKidsWorld({ world: 'kids', kids_use: 'all' }).error);
  assert.deepEqual(parseDiscoverQuery({ world: 'kids' }).kids, { use: 'child' });
  assert.equal(parseDiscoverQuery({}).kids, null);
});

test('Kids store projection drops menu, reviews, links and contact', () => {
  const out = kidsStoreProjection({ id: 'l1', name: 'Zaak', website: 'https://x', social_links: { ig: 'x' }, contact: { phone: '1' }, menu: [1], google: { rating: 4 }, address: 'Straat 1' }, [{ id: 'g-1' }]);
  assert.deepEqual(Object.keys(out).sort(), ['address', 'gifts', 'id', 'name', 'world']);
});

test('Gift deep link in the Kids world: 404 when not approved for Kids (before any Gift data is read)', async () => {
  const { getGiftDetail } = await import('../controllers/lg.public.controller.js');
  seed({ gifts: 15, reviews: Array.from({ length: 15 }, (_, i) => review(i, i === 3 ? { review_status: 'rejected', child_use_suitable: false, display_safe: false } : {})) });
  table('gifts').push(gift(99));
  for (const id of ['g-3', 'g-99']) {
    let status; let body;
    await getGiftDetail({ params: { id }, query: { world: 'kids' } }, { status: (s) => { status = s; return { json: (b) => { body = b; } }; } });
    assert.equal(status, 404, id); assert.equal(body.error, 'Gift not found');
  }
  let status;
  await getGiftDetail({ params: { id: 'g-1' }, query: { world: 'teens' } }, { status: (s) => { status = s; return { json: () => {} }; } });
  assert.equal(status, 400);
});
