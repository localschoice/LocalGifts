// Kids preview access (28 Dec 2026): middleware/kidsViewerContext.js records the viewer for Kids requests only.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

let lookups = 0;
mock.module('../config/supabaseAdmin.js', {
  defaultExport: { auth: { getUser: async (token) => { lookups += 1; return token === 'good' ? { data: { user: { email: 'Tester@Example.nl' } }, error: null } : { data: { user: null }, error: { message: 'bad' } }; } } },
});
const { kidsViewerContext } = await import('../middleware/kidsViewerContext.js');
const { currentKidsViewer } = await import('../lib/kidsViewer.js');

const run = (req) => new Promise((resolve) => { kidsViewerContext({ headers: {}, query: {}, ...req }, {}, () => resolve(currentKidsViewer())); });

test('regular requests pass without an auth lookup', async () => {
  lookups = 0;
  const v = await run({ originalUrl: '/api/lg/gifts?sort=new', headers: { authorization: 'Bearer good' } });
  assert.equal(lookups, 0); assert.equal(v.email, null);
});

test('world=kids and /kids paths record the signed-in email (lower case); a bad token stays anonymous', async () => {
  assert.equal((await run({ originalUrl: '/api/lg/gifts?world=kids', query: { world: 'kids' }, headers: { authorization: 'Bearer good' } })).email, 'tester@example.nl');
  assert.equal((await run({ originalUrl: '/api/lg/kids/status', headers: { authorization: 'Bearer good' } })).email, 'tester@example.nl');
  assert.equal((await run({ originalUrl: '/api/lg/me/family/children', headers: { authorization: 'Bearer good' } })).email, 'tester@example.nl');
  assert.equal((await run({ originalUrl: '/api/lg/kids/status', headers: { authorization: 'Bearer bad' } })).email, null);
});

test('child-mode requests count as child without an adult lookup', async () => {
  lookups = 0;
  const v = await run({ originalUrl: '/api/lg/kids/child/me', headers: { 'x-lg-child-session': 'tok' } });
  assert.equal(v.child, true); assert.equal(lookups, 0);
});
