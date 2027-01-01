/**
 * Selected · Haarlem 30 · businesses managed in Admin (client, 1 Jan 2027, migration 283): add (copy of another business with the
 * name swapped), edit, replace (new business takes the number, old one hidden, its link stopped), remove and restore, checks on
 * the input, managers only, the live list used by the personal page, Mailbeheer and the generated envelope.
 * In-memory stand-in for migrations 277-283.
 * Run: node --test --experimental-test-module-mocks __tests__/selected.businesses.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'stub';
process.env.SELECTED_ORIGIN = 'https://business.example.test';
process.env.JWT_SECRET ??= 'test-secret';

const fake = await import('./helpers/selectedFakeDb.js');
const { db, reset } = fake;
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: fake.from, rpc: fake.rpc } });
mock.module('../services/rateLimit.service.js', { namedExports: { checkRateLimit: async () => ({ locked: false }), recordFailure: async () => {}, recordSuccess: async () => {} } });
mock.module('../lib/email.js', { namedExports: { sendLgSelectedReplyEmail: fake.sendMail, sendSelectedInvitationEmail: fake.sendInvitation } });

const biz = await import('../services/lg.selected.businesses.service.js');
const svc = await import('../services/lg.selected.service.js');
const mail = await import('../services/lg.selected.mail.service.js');
const { defaultMailValues } = await import('../lib/selected/mailFields.js');
const { bySlug, SELECTED_RECORDS, renderPage } = await import('../lib/selected/render.js');
const content = await import('../services/siteContent.service.js');

beforeEach(() => { reset(); biz.resetSelectedRegistry(); content.clearSiteContentCache(); });
const admin = { email: 'staff@example.com', sub: fake.MANAGER_ID };
const ALL = { all: true };
const NEW = { name: 'Café Brinkmann', area: 'Centrum', category: 'Restaurants', single: false, candidate_id: 31 };
const add = (over = {}) => biz.changeBusiness({ op: 'add', fields: { ...NEW, ...over }, basedOn: '01-toujours', months: 9, admin, access: ALL });

test('list: the 30 businesses, options, nothing changed yet', async () => {
  const r = await biz.listBusinesses({ access: ALL });
  assert.equal(r.ok, true);
  assert.equal(r.businesses.length, 30);
  assert.ok(r.businesses.every((b) => b.original && !b.changed && b.version === 0));
  assert.deepEqual(r.options.categories, ['Restaurants', 'Winkels', 'Ervaringen', 'Diensten']);
  assert.equal(r.options.campaigns.length, 4);
  assert.equal((await biz.listBusinesses({ access: { all: false, slugs: new Set() } })).error, 'manager_required');
});

test('add: a copy of the chosen business with the new name, its own number, offer level and slug', async () => {
  const r = await add();
  assert.equal(r.ok, true, JSON.stringify(r));
  const z = bySlug.get('31-cafe-brinkmann');
  assert.ok(z, 'in the live list');
  assert.equal(SELECTED_RECORDS.length, 31);
  assert.equal(z.business.name, 'Café Brinkmann');
  assert.equal(z.invitation.name, 'Café Brinkmann');
  assert.equal(z.invitation.key, '31-cafe-brinkmann');
  assert.equal(z.invitation.hero, 'brief.webp', 'blank envelope, never the Toujours artwork');
  assert.equal(z.invitation.cta, 'Ontdek ons idee voor Café Brinkmann');
  assert.equal(z.invitation.greeting, 'Team Café Brinkmann');
  assert.deepEqual(z.copiedFrom, { slug: '01-toujours', name: 'Toujours' });
  assert.ok(!JSON.stringify({ ...z, copiedFrom: null }).includes('Toujours'), 'no trace of the other business name in the texts');
  assert.equal(z.proposals.length, 2);
  assert.equal(db.offers.find((o) => o.slug === '31-cafe-brinkmann').months, 9);
  assert.ok(renderPage(z).includes('Café Brinkmann'), 'the personal page renders');
  assert.equal(r.businesses.find((b) => b.slug === '31-cafe-brinkmann').changed, true);
});

test('a new business gets Mailbeheer defaults, a link, a generated envelope and a working page', async () => {
  await add();
  const slug = '31-cafe-brinkmann';
  assert.equal(defaultMailValues(slug).subject.includes('Café Brinkmann') || defaultMailValues(slug)['invitation.cta'].includes('Café Brinkmann'), true);
  assert.equal((await mail.loadMail(slug, { access: ALL })).mail.copied_from, 'Toujours', 'Mailbeheer asks to check the copied texts');
  assert.equal((await mail.loadMail('01-toujours', { access: ALL })).mail.copied_from, null);
  const saved = await mail.saveMail({ slug, version: 0, values: { ...defaultMailValues(slug), to: 'eigenaar@example.com' }, admin, access: ALL });
  assert.equal(saved.ok, true, JSON.stringify(saved));
  const sent = await mail.sendMail({ slug, version: saved.mail.version, admin, access: ALL });
  assert.equal(sent.outcome, 'sent');
  const email = db.invites.at(-1);
  const photo = email.attachments.find((a) => a.cid.startsWith('envelope-'));
  assert.equal(photo.filename, 'envelope.jpg', 'generated envelope');
  const token = email.html.match(/selected\/([A-Za-z0-9_-]{43})#ideeen/)[1];
  const page = await svc.pageForToken(token);
  assert.equal(page.status, 200);
  assert.ok(page.html.includes('Café Brinkmann'));
});

test('input checks: number taken, name missing or undrawable, category, jij/jullie, offer level, based on', async () => {
  const bad = async (over, field, extra = {}) => {
    const r = await biz.changeBusiness({ op: 'add', fields: { ...NEW, ...over }, basedOn: '01-toujours', months: 9, admin, access: ALL, ...extra });
    assert.equal(r.error, 'invalid_fields', JSON.stringify(r));
    assert.equal(r.field, field);
    return r;
  };
  assert.match((await bad({ candidate_id: 9 }, 'candidate_id')).message, /Olala Chocola/);
  await bad({ name: '' }, 'name');
  await bad({ name: 'Sushi 日本' }, 'name');
  await bad({ name: 'Olala Chocola' }, 'name');
  await bad({ category: 'Bars' }, 'category');
  await bad({ single: 'ja' }, 'single');
  await bad({}, 'months', { months: 5 });
  await bad({}, 'based_on', { basedOn: '99-niets' });
  assert.equal(db.businesses.length, 0);
  assert.equal((await biz.changeBusiness({ op: 'add', fields: NEW, basedOn: '01-toujours', months: 9, admin, access: { all: false, slugs: new Set(['01-toujours']) } })).error, 'manager_required');
});

test('edit: name, area, category, jij and number; texts follow the new name; stale version refused', async () => {
  const r = await biz.changeBusiness({ op: 'edit', slug: '09-olala-chocola', version: 0, fields: { name: 'Olala Chocolade', area: 'Noord', category: 'Winkels', single: true, candidate_id: 40 }, admin, access: ALL });
  assert.equal(r.ok, true, JSON.stringify(r));
  const z = bySlug.get('09-olala-chocola');
  assert.equal(z.business.name, 'Olala Chocolade');
  assert.equal(z.business.area, 'Noord');
  assert.equal(z.candidateId, 40);
  assert.equal(z.invitation.single, true);
  assert.equal(z.invitation.printProof, bySlug.get('09-olala-chocola').invitation.printProof, 'its own print proof stays');
  assert.ok(!JSON.stringify(z.invitation).includes('Olala Chocola"') && JSON.stringify(z).includes('Olala Chocolade'));
  assert.equal((await biz.changeBusiness({ op: 'edit', slug: '09-olala-chocola', version: 0, fields: { ...NEW, candidate_id: 41 }, admin, access: ALL })).error, 'business_changed');
  assert.equal((await biz.changeBusiness({ op: 'edit', slug: '09-olala-chocola', version: 1, fields: { name: 'Olala Chocolade', area: 'Noord', category: 'Winkels', single: true, candidate_id: 40 }, admin, access: ALL })).ok, true);
});

test('renaming stops a link sent with the old name', async () => {
  const slug = '09-olala-chocola';
  const saved = await mail.saveMail({ slug, version: 0, values: { ...defaultMailValues(slug), to: 'eigenaar@example.com' }, admin, access: ALL });
  await mail.sendMail({ slug, version: saved.mail.version, admin, access: ALL });
  const token = db.invites.at(-1).html.match(/selected\/([A-Za-z0-9_-]{43})#ideeen/)[1];
  assert.equal((await svc.pageForToken(token)).status, 200);
  await biz.changeBusiness({ op: 'edit', slug, version: 0, fields: { name: 'Olala Chocolade', area: 'Centrum', category: 'Winkels', single: false, candidate_id: 9 }, admin, access: ALL });
  assert.equal((await svc.pageForToken(token)).status, 410);
});

test('replace: the new business takes the number, the old one is hidden and its link stopped', async () => {
  const link = await svc.issueInvitation({ slug: '09-olala-chocola', days: 60, admin, access: ALL });
  const r = await biz.changeBusiness({ op: 'replace', slug: '09-olala-chocola', version: 0, fields: { ...NEW, candidate_id: 77 }, months: 6, admin, access: ALL });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(!bySlug.has('09-olala-chocola'));
  const z = bySlug.get('09-cafe-brinkmann');
  assert.equal(z.candidateId, 9, 'takes over number 9');
  assert.equal(z.invitation.printProof, undefined, 'the old print proof is not copied');
  assert.ok(db.inv.find((l) => l.id === link.id).revoked_at, 'old link stopped');
  assert.equal((await svc.pageForToken(link.url.split('/').pop())).status, 410);
  assert.equal(r.removed[0].slug, '09-olala-chocola');
  assert.equal(r.removed[0].replaced_by_name, 'Café Brinkmann');
  assert.equal(SELECTED_RECORDS.length, 30);
  assert.ok(!(await svc.listInvitations({ access: ALL })).some((b) => b.slug === '09-olala-chocola'), 'gone from the Selected list');
});

test('remove and restore; restore refused while the number is taken', async () => {
  let r = await biz.changeBusiness({ op: 'remove', slug: '30-dc-wash', version: 0, admin, access: ALL });
  assert.equal(r.ok, true);
  assert.ok(!bySlug.has('30-dc-wash'));
  await add({ candidate_id: 30, name: 'Nieuwe Wasstraat' });
  r = await biz.changeBusiness({ op: 'restore', slug: '30-dc-wash', version: 1, admin, access: ALL });
  assert.equal(r.error, 'number_taken');
  const other = bySlug.get('30-nieuwe-wasstraat');
  await biz.changeBusiness({ op: 'edit', slug: other.slug, version: 1, fields: { name: 'Nieuwe Wasstraat', area: 'Centrum', category: 'Diensten', single: false, candidate_id: 32 }, admin, access: ALL });
  r = await biz.changeBusiness({ op: 'restore', slug: '30-dc-wash', version: 1, admin, access: ALL });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(bySlug.has('30-dc-wash'));
});

test('before migration 283 the 30 stay and changes are refused', async () => {
  db.failRpc = true;
  const from = fake.from;
  const broken = (t) => (t === 'lg_selected_businesses' ? { select: () => Promise.resolve({ data: null, error: new Error('relation does not exist') }) } : from(t));
  const mod = await import('../config/supabaseAdmin.js');
  const orig = mod.default.from;
  mod.default.from = broken;
  try {
    biz.resetSelectedRegistry();
    const r = await biz.listBusinesses({ access: ALL });
    assert.equal(r.ready, false);
    assert.equal(r.businesses.length, 30);
    assert.equal((await add()).error, 'not_ready');
  } finally { mod.default.from = orig; db.failRpc = false; }
});
