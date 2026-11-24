/**
 * ONE MASTER 13 Nov 2026 §08: Admin "Hier kom je voor" - up to 3 active offer/cuisine options, no duplicates, stored in order;
 * empty clears (tile hidden). Run: node --test --experimental-test-module-mocks __tests__/adminGive.findHere.test.js
 */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ACTIVE = new Set(['o1', 'o2', 'c1', 'c2']);
const updates = [];
function builder(table) {
  const q = { table, ids: null, patch: null };
  const b = {
    select: () => b, eq: () => b, order: () => b, maybeSingle: async () => ({ data: { find_here_option_ids: ['c1'] }, error: null }),
    in: (col, vals) => { if (col === 'id') q.ids = vals; return b; },
    update: (patch) => { q.patch = patch; return b; },
    then: (resolve) => {
      if (q.patch) { updates.push(q.patch); return Promise.resolve({ error: null }).then(resolve); }
      if (table === 'give3_options') return Promise.resolve({ data: (q.ids ?? [...ACTIVE]).filter((id) => ACTIVE.has(id)).map((id) => ({ id })), error: null }).then(resolve);
      return Promise.resolve({ data: [], error: null }).then(resolve);
    },
  };
  return b;
}
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { from: (t) => builder(t), rpc: async () => ({ data: null, error: null }) } });
const { setFindHere, getFindHereSetting } = await import('../services/adminGive.business.service.js');

test('stores up to three ids in the given order', async () => {
  updates.length = 0;
  assert.deepEqual(await setFindHere('loc', ['c2', 'o1', 'c1']), { ok: true });
  assert.deepEqual(updates.at(-1), { find_here_option_ids: ['c2', 'o1', 'c1'] });
});
test('more than three, duplicates, unknown or inactive options are refused', async () => {
  assert.deepEqual(await setFindHere('loc', ['o1', 'o2', 'c1', 'c2']), { ok: false, error: 'max_3' });
  assert.deepEqual(await setFindHere('loc', ['o1', 'o1']), { ok: false, error: 'duplicate' });
  assert.deepEqual(await setFindHere('loc', ['o1', 'gone']), { ok: false, error: 'invalid_option' });
  assert.deepEqual(await setFindHere('loc', 'o1'), { ok: false, error: 'invalid_body' });
});
test('empty list clears the tile', async () => {
  updates.length = 0;
  assert.deepEqual(await setFindHere('loc', []), { ok: true });
  assert.deepEqual(updates.at(-1), { find_here_option_ids: null });
});
test('setting returns the saved order and the active options', async () => {
  const s = await getFindHereSetting('loc');
  assert.equal(s.available, true);
  assert.deepEqual(s.selected, ['c1']);
});
