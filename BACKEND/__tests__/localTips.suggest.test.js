/**
 * "Suggest a Local Favourite" (client brief 06, 30 Nov 2026): manual tips need name + city; a Google pick also stores its Place ID and
 * address (migration 250); before migration 250 the tip is still stored, without them; a bad Place ID is ignored; repeats are counted.
 * Run: node --test --experimental-test-module-mocks __tests__/localTips.suggest.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

let rows = [];
let missingColumns = false;
const inserts = [];

class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; }
  select() { return this; }
  eq(c, v) { this.f.push((r) => r[c] === v); return this; }
  maybeSingle() { this.one = true; return this; }
  insert(row) { this.op = 'insert'; this.row = row; return this; }
  update(patch) { this.op = 'update'; this.patch = patch; return this; }
  run() {
    if (this.op === 'insert') {
      inserts.push(this.row);
      if (missingColumns && ('google_place_id' in this.row || 'address' in this.row)) return { data: null, error: { code: 'PGRST204', message: "Could not find the 'address' column" } };
      rows.push({ id: `t${rows.length + 1}`, submissions_count: 1, ...this.row });
      return { data: null, error: null };
    }
    const hit = rows.filter((r) => this.f.every((fn) => fn(r)));
    if (this.op === 'update') { hit.forEach((r) => Object.assign(r, this.patch)); return { data: null, error: null }; }
    return { data: this.one ? hit[0] ?? null : hit, error: null };
  }
  then(a, b) { return Promise.resolve(this.run()).then(a, b); }
}
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: (t) => new Q(t) } });
mock.module('../lib/email.js', { namedExports: { sendEarlyAccessConfirmationEmail: async () => {} } });

const { addLocalTip } = await import('../services/lg.comingSoon.service.js');

beforeEach(() => { rows = []; inserts.length = 0; missingColumns = false; });

test('manual tip: name + city required, category and reason optional', async () => {
  assert.deepEqual((await addLocalTip({ businessName: ' ', city: '' })).errors, { business_name: 'business_name_required', city: 'city_required' });
  const r = await addLocalTip({ businessName: 'Bakkerij De Hoek', city: 'Haarlem', locale: 'en' });
  assert.deepEqual(r, { ok: true, duplicate: false });
  assert.equal(rows[0].category, null);
  assert.equal(rows[0].reason, null);
  assert.equal(rows[0].locale, 'en');
  assert.ok(!('google_place_id' in inserts[0]), 'a manual tip sends no Google columns');
});

test('Google pick: Place ID + address stored', async () => {
  await addLocalTip({ businessName: 'Bakkerij De Hoek', city: 'Haarlem', category: 'Bakkerij', reason: 'Beste croissants', googlePlaceId: 'ChIJbakery0001', address: 'Botermarkt 3, 2011 XL Haarlem' });
  assert.equal(rows[0].google_place_id, 'ChIJbakery0001');
  assert.equal(rows[0].address, 'Botermarkt 3, 2011 XL Haarlem');
  assert.equal(rows[0].category, 'Bakkerij');
});

test('Google pick before migration 250: stored without the Google columns', async () => {
  missingColumns = true;
  const r = await addLocalTip({ businessName: 'Bakkerij De Hoek', city: 'Haarlem', googlePlaceId: 'ChIJbakery0001', address: 'Botermarkt 3' });
  assert.deepEqual(r, { ok: true, duplicate: false });
  assert.equal(rows.length, 1);
  assert.ok(!('google_place_id' in rows[0]));
});

test('an invalid Place ID is ignored; a repeat is counted, not stored twice', async () => {
  await addLocalTip({ businessName: 'Cafe X', city: 'Haarlem', googlePlaceId: 'bad id!', address: 'x' });
  assert.ok(!('google_place_id' in inserts[0]));
  const again = await addLocalTip({ businessName: ' cafe  x ', city: 'HAARLEM' });
  assert.deepEqual(again, { ok: true, duplicate: true });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].submissions_count, 2);
});
