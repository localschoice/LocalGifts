/**
 * LocalGifts Selected · Haarlem 30 (client, 28 Dec 2026): personal link page, reply storage outcomes, Admin link controls and the
 * Partnerteam notification worker, plus the personal offers (migration 278), against an in-memory stand-in for the tables and
 * functions of migrations 277 and 278.
 * Run: node --test --experimental-test-module-mocks __tests__/selected.service.test.js
 */
import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'stub';
process.env.SELECTED_ORIGIN = 'https://business.example.test';
process.env.JWT_SECRET ??= 'test-secret';

// ── in-memory migrations 277 + 278 ───────────────────────────────────────────
const fake = await import('./helpers/selectedFakeDb.js');
const { db, reset } = fake;
const { inv, resp, outbox, offers, mails } = db;
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: fake.from, rpc: fake.rpc } });
mock.module('../services/rateLimit.service.js', { namedExports: { checkRateLimit: async () => ({ locked: false }), recordFailure: async () => {}, recordSuccess: async () => {} } });
mock.module('../lib/email.js', { namedExports: { sendLgSelectedReplyEmail: fake.sendMail, sendSelectedInvitationEmail: fake.sendInvitation } });

const svc = await import('../services/lg.selected.service.js');
const ctrl = await import('../controllers/lg.selected.controller.js');
const { bySlug } = await import('../lib/selected/render.js');

beforeEach(reset);
const admin = { email: 'staff@example.com' };
const tokenOf = (url) => url.split('/selected/')[1];
const KEY = 'req-aaaaaaaaaaaaaaaa';
const callback = { kind: 'callback', name: '', email: '', phone: '0612345678', callback: true, time: '', comment: '', later: false, ideas: [] };
const replyFor = (slug) => ({
  kind: 'response', name: '', email: 'qa@example.com', phone: '', callback: false, time: '', comment: '', later: false,
  ideas: [{ key: bySlug.get(slug).proposals[0].key, discuss: false, gift: { name: 'Test', text: 'Omschrijving', note: '', priceCents: 1250, slots: [{ days: ['Di'], from: '12:00', to: '14:00' }, { days: ['Wo'], from: '16:00', to: '18:00' }] } }],
});

test('issue returns a business link once; only its digest is stored', async () => {
  const r = await svc.issueInvitation({ slug: '01-toujours', admin });
  assert.equal(r.ok, true);
  assert.match(r.url, /^https:\/\/business\.example\.test\/selected\/[A-Za-z0-9_-]{43}$/);
  assert.equal(inv.length, 1);
  assert.notEqual(inv[0].token_hash, tokenOf(r.url));
  assert.match(inv[0].token_hash, /^[0-9a-f]{64}$/);
  assert.equal(inv[0].issued_by, 'staff@example.com');
});

test('issuing again needs replace and then retires the old link', async () => {
  const a = await svc.issueInvitation({ slug: '01-toujours', admin });
  const refused = await svc.issueInvitation({ slug: '01-toujours', admin });
  assert.deepEqual(refused, { ok: false, status: 409, error: 'replace_confirmation_required' });
  const b = await svc.issueInvitation({ slug: '01-toujours', admin, replace: true });
  assert.equal(b.replaced, true);
  assert.equal((await svc.pageForToken(tokenOf(a.url))).status, 410);
  assert.equal((await svc.pageForToken(tokenOf(b.url))).status, 200);
});

test('issue refuses unknown businesses and bad expiry', async () => {
  assert.equal((await svc.issueInvitation({ slug: 'nope', admin })).status, 404);
  assert.equal((await svc.issueInvitation({ slug: '01-toujours', days: 0, admin })).error, 'invalid_days');
  assert.equal((await svc.issueInvitation({ slug: '01-toujours', days: 999, admin })).error, 'invalid_days');
});

test('page renders the right business with the direct submit script; bad links get the neutral page', async () => {
  const r = await svc.issueInvitation({ slug: '09-olala-chocola', admin });
  const page = await svc.pageForToken(tokenOf(r.url));
  assert.equal(page.status, 200);
  assert.ok(page.html.includes('Olala Chocola'));
  assert.ok(page.html.includes('/selected/static/direct.js'));
  assert.ok(!page.html.includes('Toujours'));
  const bad = await svc.pageForToken('x'.repeat(43));
  assert.equal(bad.status, 410);
  assert.ok(bad.html.includes('niet meer beschikbaar') && !bad.html.includes('Olala'));
  assert.equal((await svc.pageForToken('short')).status, 410);
});

test('expired and revoked links are unavailable', async () => {
  const r = await svc.issueInvitation({ slug: '01-toujours', admin });
  inv[0].expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await svc.pageForToken(tokenOf(r.url))).status, 410);
  const r2 = await svc.issueInvitation({ slug: '02-hofje-zonder-zorgen', admin });
  assert.equal((await svc.revokeInvitation({ id: inv[1].id, admin })).ok, true);
  assert.equal((await svc.pageForToken(tokenOf(r2.url))).status, 410);
  assert.equal((await svc.revokeInvitation({ id: inv[1].id, admin })).status, 404);
});

test('a changed record text retires the link (revision mismatch)', async () => {
  const r = await svc.issueInvitation({ slug: '01-toujours', admin });
  inv[0].revision = 'old-revision';
  assert.equal((await svc.pageForToken(tokenOf(r.url))).status, 410);
  assert.equal((await svc.submitForToken(tokenOf(r.url), { requestId: KEY, body: callback })).status, 410);
});

test('submit: 201 saved, 200 replay, 409 conflict; one reply and one notification', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin })).url);
  const body = replyFor('01-toujours');
  const a = await svc.submitForToken(t, { requestId: KEY, body });
  assert.deepEqual(a, { status: 201, body: { saved: true } });
  const b = await svc.submitForToken(t, { requestId: KEY, body: structuredClone(body) });
  assert.deepEqual(b, { status: 200, body: { saved: true } });
  const c = await svc.submitForToken(t, { requestId: KEY, body: { ...body, email: 'other@example.com' } });
  assert.equal(c.status, 409);
  assert.equal(resp.length, 1);
  assert.equal(outbox.length, 1);
  assert.deepEqual(resp[0].payload.ideas[0].gift.slots, [{ days: ['Di'], from: '12:00', to: '14:00' }, { days: ['Wo'], from: '16:00', to: '18:00' }]);
  assert.equal(resp[0].payload.ideas[0].gift.priceCents, 1250);
});

test('submit: 422 invalid input, 400 bad key, 410 gone, 503 when storage fails', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin })).url);
  assert.equal((await svc.submitForToken(t, { requestId: KEY, body: { ...callback, phone: '12' } })).status, 422);
  assert.equal((await svc.submitForToken(t, { requestId: 'short', body: callback })).status, 400);
  assert.equal((await svc.submitForToken('y'.repeat(43), { requestId: KEY, body: callback })).status, 410);
  db.failRpc = true;
  assert.equal((await svc.submitForToken(t, { requestId: KEY, body: callback })).status, 503);
  assert.equal(resp.length, 0);
});

test('a callback stores no gifts, email or listing interest', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '09-olala-chocola', admin })).url);
  assert.equal((await svc.submitForToken(t, { requestId: KEY, body: callback })).status, 201);
  assert.deepEqual(resp[0].payload.ideas, []);
  assert.equal(resp[0].payload.email, '');
  assert.equal(resp[0].payload.later, false);
});

test('controller refuses a POST from another origin or without JSON', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin })).url);
  const res = () => { const r = {}; r.set = () => r; r.type = () => r; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; r.send = (b) => { r.body = b; return r; }; return r; };
  const req = (origin, json = true) => ({ params: { token: t }, body: callback, ip: '1.1.1.1', get: (h) => ({ origin, 'idempotency-key': KEY }[h.toLowerCase()]), is: () => json });
  let r = res(); await ctrl.postSelectedReply(req('https://evil.example'), r, (e) => { throw e; });
  assert.equal(r.code, 403);
  r = res(); await ctrl.postSelectedReply(req('https://business.example.test', false), r, (e) => { throw e; });
  assert.equal(r.code, 403);
  r = res(); await ctrl.postSelectedReply(req('https://business.example.test'), r, (e) => { throw e; });
  assert.equal(r.code, 201);
});

test('admin list shows all 30 with link state and reply counts', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin, isTest: true })).url);
  await svc.submitForToken(t, { requestId: KEY, body: callback });
  const list = await svc.listInvitations();
  assert.equal(list.length, 30);
  const tj = list.find((x) => x.slug === '01-toujours');
  assert.equal(tj.link.state, 'active');
  assert.equal(tj.link.is_test, true);
  assert.deepEqual(tj.replies, { total: 1, new: 1 });
  assert.equal(list.find((x) => x.slug === '09-olala-chocola').link, null);
});

test('preview renders without the submit script and issues no link', async () => {
  const html = await svc.previewHtml('01-toujours');
  assert.ok(html.includes('Toujours') && !html.includes('direct.js'));
  assert.ok(html.includes('"preview":true') && !html.includes('"offer"'));
  assert.equal(inv.length, 0);
  assert.equal(await svc.previewHtml('nope'), null);
});

test('signed preview link: works for its business, refuses tampering and expiry', async (t) => {
  const url = svc.previewLinkFor('09-olala-chocola');
  assert.match(url, /^https:\/\/business\.example\.test\/selected\/preview\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  const sig = url.split('/selected/preview/')[1];
  const html = await svc.previewForSignedLink(sig);
  assert.ok(html.includes('Olala Chocola') && !html.includes('direct.js'));
  const [body, mac] = sig.split('.');
  const other = Buffer.from(JSON.stringify({ s: '01-toujours', e: Date.now() + 60000 })).toString('base64url');
  assert.equal(await svc.previewForSignedLink(`${other}.${mac}`), null, 'another business with the same signature');
  assert.equal(await svc.previewForSignedLink(`${body}.${mac.slice(0, -2)}xx`), null, 'tampered signature');
  assert.equal(await svc.previewForSignedLink('garbage'), null);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 16 * 60_000 });
  assert.equal(await svc.previewForSignedLink(sig), null, 'expired after 15 minutes');
  t.mock.timers.reset();
  assert.equal(svc.previewLinkFor('nope'), null);
  assert.equal(inv.length, 0);
});

test('replies list and status update; deleting test data removes test links and their replies', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin, isTest: true })).url);
  const real = tokenOf((await svc.issueInvitation({ slug: '09-olala-chocola', admin })).url);
  await svc.submitForToken(t, { requestId: KEY, body: callback });
  await svc.submitForToken(real, { requestId: KEY, body: callback });
  const replies = await svc.listReplies();
  assert.equal(replies.length, 2);
  assert.equal((await svc.updateReply({ id: replies[0].id, status: 'contacted', staffNote: 'Gebeld', admin })).ok, true);
  assert.equal((await svc.updateReply({ id: replies[0].id, status: 'approved', admin })).error, 'invalid_status');
  const d = await svc.deleteTestData();
  assert.equal(d.deleted_links, 1);
  assert.equal(resp.length, 1);
  assert.equal(outbox.length, 1);
});

test('worker mails the Partnerteam once, without contact details, and retries after a failure', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin, isTest: true })).url);
  await svc.submitForToken(t, { requestId: KEY, body: replyFor('01-toujours') });
  db.mailFails = 1;
  const first = await svc.deliverSelectedNotifications();
  assert.deepEqual(first, { claimed: 1, sent: 0, failed: 1 });
  assert.ok(outbox[0].last_error && !outbox[0].sent_at);
  outbox[0].available_at = new Date(Date.now() - 1000).toISOString();
  const second = await svc.deliverSelectedNotifications();
  assert.deepEqual(second, { claimed: 1, sent: 1, failed: 0 });
  assert.equal(mails.length, 1);
  const m = mails[0];
  assert.equal(m.to, 'delivered@resend.dev', 'a test link mails the test mailbox, never info@');
  assert.equal(m.businessName, 'Toujours');
  assert.equal(m.isTest, true);
  assert.equal(m.idempotencyKey, `selected-reply-${resp[0].id}`);
  assert.ok(!JSON.stringify(m).includes('qa@example.com'));
  assert.ok(!JSON.stringify(m).includes(t));
  assert.deepEqual(await svc.deliverSelectedNotifications(), { claimed: 0, sent: 0, failed: 0 });
});

// ── Personal offers (migration 278) ─────────────────────────────────────────
const offerOf = (slug) => offers.find((o) => o.slug === slug);
const pageOffer = (html) => JSON.parse(html.match(/<script type="application\/json" id="invitation-data">(.*?)<\/script>/s)[1]).offer;

test('offers: list shows all 30 hidden with the client defaults and level names', async () => {
  const list = await svc.listInvitations();
  const counts = {};
  for (const z of list) { assert.equal(z.offer.visible, false); assert.equal(z.offer.talked_at, null); counts[z.offer.level] = (counts[z.offer.level] || 0) + 1; }
  assert.deepEqual(counts, { 'Founding Partner': 10, 'Premium Selected': 10, 'Plus Selected': 5, Selected: 5 });
  const tj = list.find((z) => z.slug === '01-toujours').offer;
  assert.deepEqual([tj.months, tj.level, tj.first_year_cents, tj.annual_cents], [9, 'Premium Selected', 2475, 9900]);
});

test('offers: hidden until conversation + release; the owner then sees only the terms on the same link', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin })).url);
  assert.equal(pageOffer((await svc.pageForToken(t)).html), undefined);
  assert.deepEqual(await svc.changeOffer({ slug: '01-toujours', op: 'publish', version: 1, admin }), { ok: false, status: 409, error: 'conversation_required' });
  const talk = await svc.changeOffer({ slug: '01-toujours', op: 'talk', version: 1, admin });
  assert.equal(talk.ok, true);
  assert.equal(talk.offer.talked_by, 'staff@example.com');
  assert.equal(talk.offer.visible, false);
  assert.equal(pageOffer((await svc.pageForToken(t)).html), undefined, 'a conversation alone does not show the offer');
  const pub = await svc.changeOffer({ slug: '01-toujours', op: 'publish', version: 2, admin });
  assert.equal(pub.offer.visible, true);
  const html = (await svc.pageForToken(t)).html;
  assert.deepEqual(pageOffer(html), { months: 9, firstYearCents: 2475, annualCents: 9900, version: 3, requested: false });
  assert.ok(!html.includes('Premium Selected') && !html.includes('Founding'), 'no internal level names on the owner page');
  const olala = tokenOf((await svc.issueInvitation({ slug: '09-olala-chocola', admin })).url);
  assert.equal(pageOffer((await svc.pageForToken(olala)).html), undefined, 'another business still has no offer');
});

test('offers: stale versions, bad input and publishing without an active current link are refused', async () => {
  assert.equal((await svc.changeOffer({ slug: '01-toujours', op: 'edit', version: 1, months: 7, admin })).error, 'invalid_offer_action');
  assert.equal((await svc.changeOffer({ slug: '01-toujours', op: 'talk', version: 1, months: 9, admin })).error, 'invalid_offer_action');
  assert.equal((await svc.changeOffer({ slug: 'nope', op: 'talk', version: 1, admin })).status, 404);
  assert.equal((await svc.changeOffer({ slug: '01-toujours', op: 'talk', version: 1, admin: {} })).status, 403);
  assert.equal((await svc.changeOffer({ slug: '01-toujours', op: 'edit', version: 1, months: 6, admin })).ok, true);
  assert.deepEqual(await svc.changeOffer({ slug: '01-toujours', op: 'edit', version: 1, months: 12, admin }), { ok: false, status: 409, error: 'offer_changed' });
  await svc.changeOffer({ slug: '01-toujours', op: 'talk', version: 2, admin });
  assert.equal((await svc.changeOffer({ slug: '01-toujours', op: 'talk', version: 3, admin })).error, 'already_talked');
  assert.equal((await svc.changeOffer({ slug: '01-toujours', op: 'publish', version: 3, admin })).error, 'active_link_required', 'no link yet');
  await svc.issueInvitation({ slug: '01-toujours', admin });
  inv[0].revision = 'old-text';
  assert.equal((await svc.changeOffer({ slug: '01-toujours', op: 'publish', version: 3, admin })).error, 'active_link_required', 'link for older text');
});

test('offers: "Ik heb interesse" stores the shown price once with one notification; stale versions get 409', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin })).url);
  await svc.changeOffer({ slug: '01-toujours', op: 'talk', version: 1, admin });
  await svc.changeOffer({ slug: '01-toujours', op: 'publish', version: 2, admin });
  assert.equal((await svc.submitForToken(t, { requestId: KEY, body: { kind: 'interest', version: 2 } })).status, 409, 'old version');
  assert.equal((await svc.submitForToken(t, { requestId: KEY, body: { kind: 'interest', version: 3, email: 'x@example.com' } })).status, 422, 'extra fields refused');
  assert.equal((await svc.submitForToken(t, { requestId: KEY, body: { kind: 'interest', version: '3' } })).status, 422);
  assert.deepEqual(await svc.submitForToken(t, { requestId: KEY, body: { kind: 'interest', version: 3 } }), { status: 201, body: { saved: true } });
  assert.deepEqual(await svc.submitForToken(t, { requestId: KEY, body: { kind: 'interest', version: 3 } }), { status: 200, body: { saved: true } });
  assert.equal((await svc.submitForToken(t, { requestId: 'req-bbbbbbbbbbbbbbbb', body: { kind: 'interest', version: 3 } })).status, 200, 'second tap with a new key');
  assert.equal(resp.length, 1);
  assert.equal(outbox.length, 1);
  assert.deepEqual(resp[0].payload, { kind: 'interest', offer: { months: 9, firstYearCents: 2475, annualCents: 9900, version: 3 } });
  assert.equal(pageOffer((await svc.pageForToken(t)).html).requested, true);
  // Staff change the level: the offer hides, the earlier interest keeps its original price.
  await svc.changeOffer({ slug: '01-toujours', op: 'edit', version: 3, months: 12, admin });
  assert.equal(pageOffer((await svc.pageForToken(t)).html), undefined);
  assert.equal((await svc.submitForToken(t, { requestId: 'req-cccccccccccccccc', body: { kind: 'interest', version: 3 } })).status, 409);
  assert.equal(resp[0].payload.offer.firstYearCents, 2475);
  const replies = await svc.listReplies();
  assert.equal(replies[0].payload.kind, 'interest');
});

test('offers: replacing, revoking or deleting the link hides the offer; a new link needs a new release', async () => {
  await svc.issueInvitation({ slug: '01-toujours', admin });
  await svc.changeOffer({ slug: '01-toujours', op: 'talk', version: 1, admin });
  await svc.changeOffer({ slug: '01-toujours', op: 'publish', version: 2, admin });
  const b = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin, replace: true })).url);
  assert.equal(offerOf('01-toujours').published_for, null);
  assert.equal(pageOffer((await svc.pageForToken(b)).html), undefined);
  const row = (await svc.listInvitations()).find((z) => z.slug === '01-toujours').offer;
  assert.equal(row.visible, false);
  assert.ok(row.talked_at, 'conversation kept');
  await svc.changeOffer({ slug: '01-toujours', op: 'publish', version: row.version, admin });
  assert.ok(pageOffer((await svc.pageForToken(b)).html));
  await svc.revokeInvitation({ id: inv[1].id, admin });
  assert.equal(offerOf('01-toujours').published_for, null);
  const h = await svc.offerHistory('01-toujours');
  assert.deepEqual(h.history.map((x) => x.operation), ['revoke', 'publish', 'revoke', 'publish', 'talk']);
  assert.equal(h.history[0].actor, 'system');
});

test('offers: staff preview shows the saved offer with the interest button off and nothing stored', async () => {
  const sig = svc.previewLinkFor('01-toujours', { offer: true }).split('/selected/preview/')[1].split('#')[0];
  const html = await svc.previewForSignedLink(sig);
  assert.ok(!html.includes('direct.js'));
  assert.deepEqual(pageOffer(html), { months: 9, firstYearCents: 2475, annualCents: 9900, version: 1, requested: false });
  assert.ok(html.includes('"preview":true'));
  assert.equal(inv.length, 0);
  assert.equal(resp.length, 0);
});

test('offers: interest notification names the offer, not the contact', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin, isTest: true })).url);
  await svc.changeOffer({ slug: '01-toujours', op: 'talk', version: 1, admin });
  await svc.changeOffer({ slug: '01-toujours', op: 'publish', version: 2, admin });
  await svc.submitForToken(t, { requestId: KEY, body: { kind: 'interest', version: 3 } });
  assert.deepEqual(await svc.deliverSelectedNotifications(), { claimed: 1, sent: 1, failed: 0 });
  assert.equal(mails[0].kind, 'interest');
  assert.equal(mails[0].offerMonths, 9);
  assert.ok(!JSON.stringify(mails[0]).includes(t));
});

test('offers: publicTerms refuses anything but correct terms', () => {
  assert.equal(svc.publicTerms(null), null);
  assert.deepEqual(svc.publicTerms({ months: 6, firstYearCents: 4950, annualCents: 9900, version: 2, requested: false, slug: 'x', talked_by: 'y' }),
    { months: 6, firstYearCents: 4950, annualCents: 9900, version: 2, requested: false });
  assert.throws(() => svc.publicTerms({ months: 6, firstYearCents: 100, annualCents: 9900, version: 2, requested: false }));
  assert.throws(() => svc.publicTerms({ months: 7, firstYearCents: 4125, annualCents: 9900, version: 2, requested: false }));
});


test('a real (non-test) link mails the Partnerteam inbox', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin })).url);
  await svc.submitForToken(t, { requestId: KEY, body: replyFor('01-toujours') });
  await svc.deliverSelectedNotifications();
  assert.equal(mails[0].to, 'info@localgifts.nl');
  assert.equal(mails[0].isTest, false);
});

// ── Staff access, recorded replies, retention (migration 279) ─────────────────
const { MANAGER_ID, STAFF_ID } = fake;
const call = async (handler, { params = {}, body, query = {}, as = MANAGER_ID } = {}) => {
  let status = 200; let json;
  const res = { status(c) { status = c; return this; }, json(b) { json = b; return this; }, set() { return this; }, type() { return this; }, send(b) { json = b; return this; } };
  await handler({ params, body, query, admin: { sub: as, email: as === MANAGER_ID ? 'staff@example.com' : 'helper@example.com' }, get: () => null, is: () => true }, res, (e) => { throw e; });
  return { status, json };
};

test('staff with assigned access see and manage only their businesses', async () => {
  db.assign.push({ slug: '09-olala-chocola', admin_id: STAFF_ID });
  const mgr = await call(ctrl.adminList);
  assert.equal(mgr.json.invitations.length, 30);
  assert.equal(mgr.json.me.manager, true);
  const staff = await call(ctrl.adminList, { as: STAFF_ID });
  assert.deepEqual(staff.json.invitations.map((z) => z.slug), ['09-olala-chocola']);
  assert.equal(staff.json.me.manager, false);
  assert.equal((await call(ctrl.adminIssue, { as: STAFF_ID, params: { slug: '01-toujours' }, body: {} })).status, 403);
  assert.equal((await call(ctrl.adminIssue, { as: STAFF_ID, params: { slug: '09-olala-chocola' }, body: { is_test: true } })).status, 200);
  assert.equal((await call(ctrl.adminChangeOffer, { as: STAFF_ID, params: { slug: '01-toujours' }, body: { op: 'talk', version: 1 } })).status, 403);
  assert.equal((await call(ctrl.adminPreview, { as: STAFF_ID, params: { slug: '01-toujours' } })).status, 403);
  assert.equal((await call(ctrl.adminOfferHistory, { as: STAFF_ID, params: { slug: '01-toujours' } })).status, 403);
  assert.equal((await call(ctrl.adminDeleteTestData, { as: STAFF_ID })).status, 403);
  assert.equal((await call(ctrl.adminTeam, { as: STAFF_ID })).status, 403);

  // Replies and links of other businesses stay out of reach.
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin })).url);
  await svc.submitForToken(t, { requestId: KEY, body: replyFor('01-toujours') });
  assert.equal((await call(ctrl.adminReplies, { as: STAFF_ID })).json.replies.length, 0);
  assert.equal((await call(ctrl.adminReplies)).json.replies.length, 1);
  assert.equal((await call(ctrl.adminUpdateReply, { as: STAFF_ID, params: { id: resp[0].id }, body: { status: 'closed' } })).status, 403);
  const toujoursLink = inv.find((l) => l.slug === '01-toujours' && !l.revoked_at);
  assert.equal((await call(ctrl.adminRevoke, { as: STAFF_ID, params: { id: toujoursLink.id } })).status, 403);
  assert.equal(toujoursLink.revoked_at, null);
});

test('an unknown account sees nothing', async () => {
  const r = await call(ctrl.adminList, { as: '00000000-0000-4000-8000-0000000000ff' });
  assert.equal(r.json.invitations.length, 0);
});

test('managers assign businesses; nobody can restrict their own account', async () => {
  const team = await call(ctrl.adminTeam);
  assert.equal(team.json.team.length, 2);
  const set = await call(ctrl.adminSetTeamMember, { params: { adminId: STAFF_ID }, body: { access: 'assigned', slugs: ['03-jopenkerk', '03-jopenkerk', '10-mamaloves'] } });
  assert.equal(set.status, 200);
  assert.deepEqual(set.json.member.slugs, ['03-jopenkerk', '10-mamaloves']);
  assert.deepEqual((await call(ctrl.adminList, { as: STAFF_ID })).json.invitations.map((z) => z.slug), ['03-jopenkerk', '10-mamaloves']);
  assert.equal((await call(ctrl.adminSetTeamMember, { params: { adminId: STAFF_ID }, body: { access: 'assigned', slugs: ['nope'] } })).status, 400);
  assert.equal((await call(ctrl.adminSetTeamMember, { params: { adminId: MANAGER_ID }, body: { access: 'assigned', slugs: [] } })).json.error, 'cannot_restrict_self');
  assert.equal((await call(ctrl.adminSetTeamMember, { params: { adminId: 'x' }, body: { access: 'all', slugs: [] } })).status, 400);
  await call(ctrl.adminSetTeamMember, { params: { adminId: STAFF_ID }, body: { access: 'all', slugs: [] } });
  assert.equal((await call(ctrl.adminList, { as: STAFF_ID })).json.invitations.length, 30);
});

test('staff record a phone reply; it is validated and listed', async () => {
  const ok = await call(ctrl.adminRecordContact, { params: { slug: '01-toujours' }, body: { channel: 'phone', outcome: 'interested', contact_name: '  Test  Persoon ', contact_phone: '+31 6 0000 0000', note: 'Belde terug.\nWil Valentijn.', is_test: true } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.contact.contact_name, 'Test Persoon');
  assert.equal(ok.json.contact.recorded_by, 'staff@example.com');
  assert.equal(ok.json.contact.note, 'Belde terug.\nWil Valentijn.');
  for (const body of [{ channel: 'fax', outcome: 'interested' }, { channel: 'phone', outcome: 'maybe' },
    { channel: 'phone', outcome: 'other', contact_phone: 'abc' }, { channel: 'email', outcome: 'other', contact_email: 'nope' },
    { channel: 'phone', outcome: 'other', occurred_at: new Date(Date.now() + 86400_000).toISOString() },
    { channel: 'phone', outcome: 'other', note: 'x'.repeat(2001) }]) {
    assert.equal((await call(ctrl.adminRecordContact, { params: { slug: '01-toujours' }, body })).status, 400, JSON.stringify(body));
  }
  assert.equal((await call(ctrl.adminRecordContact, { as: STAFF_ID, params: { slug: '01-toujours' }, body: { channel: 'phone', outcome: 'other' } })).status, 403);
  const list = await call(ctrl.adminReplies);
  assert.equal(list.json.contacts.length, 1);
  const row = (await call(ctrl.adminList)).json.invitations.find((z) => z.slug === '01-toujours');
  assert.equal(row.contacts, 1);
  assert.ok(Date.parse(row.erase_after) - Date.parse(row.last_interaction_at) === 90 * 86400_000);
  assert.equal((await svc.deleteTestData()).deleted_contacts, 1);
});

test('retention erases contact details 90 days after the last interaction, and on request', async () => {
  const t = tokenOf((await svc.issueInvitation({ slug: '01-toujours', admin })).url);
  await svc.submitForToken(t, { requestId: KEY, body: { ...callback, name: 'Jan' } });
  await call(ctrl.adminRecordContact, { params: { slug: '02-hofje-zonder-zorgen' }, body: { channel: 'phone', outcome: 'callback', contact_phone: '0612345678' } });
  const old = new Date(Date.now() - 91 * 86400_000).toISOString();
  resp[0].created_at = old;
  assert.deepEqual(await svc.eraseInactiveContacts(), { businesses: 1, replies: 1, contacts: 0 });
  assert.equal(resp[0].payload.phone, '');
  assert.equal(resp[0].payload.name, '');
  assert.equal(resp[0].payload.kind, 'callback', 'the reply itself stays');
  assert.equal(db.contacts[0].contact_phone, '0612345678', 'recent contact kept');
  const row = (await call(ctrl.adminList)).json.invitations.find((z) => z.slug === '01-toujours');
  assert.equal(row.erase_after, null);
  const now = await call(ctrl.adminEraseContacts, { params: { slug: '02-hofje-zonder-zorgen' } });
  assert.deepEqual(now.json.erased, { replies: 0, contacts: 1 });
  assert.equal(db.contacts[0].contact_phone, null);
  assert.equal((await call(ctrl.adminEraseContacts, { as: STAFF_ID, params: { slug: '02-hofje-zonder-zorgen' } })).status, 403);
});
