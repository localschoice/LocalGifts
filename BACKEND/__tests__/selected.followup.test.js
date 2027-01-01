/**
 * Selected · Haarlem 30 · follow-up emails with the same personal link (client, 1 Jan 2027, migration 281): the token kept
 * encrypted, the follow-up carrying exactly the link already sent, its own subject and text, one send at a time, refused and
 * unclear answers, link changes in between, staff access. In-memory stand-in for migrations 277-281.
 * Run: node --test --experimental-test-module-mocks __tests__/selected.followup.test.js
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

const svc = await import('../services/lg.selected.service.js');
const mail = await import('../services/lg.selected.mail.service.js');
const fu = await import('../services/lg.selected.followup.service.js');
const vault = await import('../lib/selected/tokenVault.js');
const { defaultMailValues } = await import('../lib/selected/mailFields.js');
const { digest, SELECTED_RECORDS } = await import('../lib/selected/render.js');
const content = await import('../services/siteContent.service.js');

beforeEach(() => { reset(); content.clearSiteContentCache(); });
const admin = { email: 'staff@example.com', sub: fake.MANAGER_ID };
const staff = { email: 'helper@example.com', sub: fake.STAFF_ID };
const ALL = { all: true };
const SLUG = '01-toujours';
const tokenOf = (html) => html.match(/selected\/([A-Za-z0-9_-]{43})#ideeen/)[1];

async function invite(slug = SLUG, patch = {}) {
  const saved = await mail.saveMail({ slug, version: 0, values: { ...defaultMailValues(slug), to: 'eigenaar@example.com', ...patch }, admin, access: ALL });
  const sent = await mail.sendMail({ slug, version: saved.mail.version, admin, access: ALL });
  assert.equal(sent.outcome, 'sent');
  return { version: saved.mail.version, token: tokenOf(db.invites.at(-1).html) };
}
const send = (over = {}) => fu.sendFollowUp({ slug: SLUG, mailVersion: 1, subject: 'Nog even', body: 'Hallo\n\nDe ideeën staan klaar.', to: 'eigenaar@example.com', admin, access: ALL, ...over });

test('vault: token round-trips, bound to the business, tamper-proof', () => {
  const sealed = vault.sealToken('abc-token', SLUG);
  assert.match(sealed, /^v1\./);
  assert.ok(!sealed.includes('abc-token'));
  assert.equal(vault.openToken(sealed, SLUG), 'abc-token');
  assert.equal(vault.openToken(sealed, '02-other'), null, 'another business cannot read it');
  const parts = sealed.split('.');
  parts[2] = parts[2].replace(/^./, (c) => (c === 'A' ? 'B' : 'A'));
  assert.equal(vault.openToken(parts.join('.'), SLUG), null);
  assert.equal(vault.openToken(null, SLUG), null);
});

test('sending an invitation keeps the link token encrypted', async () => {
  const { token } = await invite();
  const row = db.mailRows.find((m) => m.slug === SLUG);
  assert.ok(row.token_enc && !row.token_enc.includes(token));
  assert.equal(vault.openToken(row.token_enc, SLUG), token);
});

test('state: no link, then available with defaults and the link it repeats', async () => {
  let s = await fu.followUpState({ slug: SLUG, access: ALL });
  assert.equal(s.available, false);
  assert.equal(s.reason, 'no_link');
  await invite();
  s = await fu.followUpState({ slug: SLUG, access: ALL });
  assert.equal(s.available, true);
  assert.equal(s.link.mail_version, 1);
  assert.equal(s.link.recipient, 'eigenaar@example.com');
  assert.equal(s.defaults.to, 'eigenaar@example.com');
  assert.match(s.defaults.subject, /Toujours/);
  assert.match(s.defaults.body, /jullie/);
  const single = SELECTED_RECORDS.find((z) => z.invitation.single);
  assert.match(fu.followUpDefaults(single).body, /voor je klaar/);
});

test('a link not sent by email (copied link) cannot get a follow-up', async () => {
  await svc.issueInvitation({ slug: SLUG, admin });
  const s = await fu.followUpState({ slug: SLUG, access: ALL });
  assert.equal(s.available, false);
  assert.equal(s.reason, 'not_emailed');
});

test('follow-up: same link, own subject and text, the invitation as sent', async () => {
  const { token } = await invite();
  const linksBefore = db.inv.length;
  const r = await send();
  assert.equal(r.ok, true);
  assert.equal(r.outcome, 'sent');
  const m = db.invites.at(-1);
  assert.equal(m.subject, 'Nog even');
  assert.equal(m.to, 'eigenaar@example.com');
  assert.equal(tokenOf(m.html), token, 'exactly the link already sent');
  assert.match(m.html, /Hallo<br><br>De ideeën staan klaar\./);
  assert.match(m.html, /Ontdek ons idee voor Toujours/);
  assert.match(m.text, /De ideeën staan klaar\./);
  assert.match(m.idempotencyKey, /^selected-followup\/[0-9a-f]{24}$/);
  assert.equal(db.inv.length, linksBefore, 'no new link');
  assert.equal(db.inv.filter((l) => !l.revoked_at).length, 1);
  assert.equal((await svc.pageForToken(token)).status, 200, 'the link keeps working');
  assert.equal(r.state.history.length, 1);
  assert.equal(r.state.history[0].status, 'sent');
  const row = db.followups[0];
  assert.equal(row.token_hash, digest(token));
  assert.equal(row.mail_version, 1);
});

test('fields: subject, text and recipient checked', async () => {
  await invite();
  for (const [over, field] of [[{ subject: '  ' }, 'subject'], [{ body: '' }, 'body'], [{ to: 'geen-mail' }, 'to'], [{ subject: 'x'.repeat(121) }, 'subject'], [{ body: 'x'.repeat(801) }, 'body']]) {
    const r = await send(over);
    assert.equal(r.status, 422, JSON.stringify(over));
    assert.equal(r.field, field);
  }
  assert.equal(db.followups.length, 0);
  assert.equal(db.invites.length, 1);
});

test('a refused email is recorded as failed and can be sent again', async () => {
  await invite();
  db.inviteOutcome = 'rejected';
  const r = await send();
  assert.equal(r.status, 502);
  assert.equal(r.error, 'mail_rejected');
  assert.equal(r.state.history[0].status, 'failed');
  db.inviteOutcome = 'accepted';
  const again = await send();
  assert.equal(again.outcome, 'sent');
  assert.equal(db.followups.length, 2);
});

test('an unclear answer blocks further follow-ups until a manager checks it', async () => {
  await invite();
  db.inviteOutcome = 'unknown';
  const r = await send();
  assert.equal(r.outcome, 'unknown');
  const id = r.state.history[0].id;
  assert.equal(r.state.history[0].status, 'unknown');
  db.inviteOutcome = 'accepted';
  // A row still 'sending' (the request never came back) blocks a second send.
  db.followups[0].status = 'sending';
  assert.equal((await send()).error, 'followup_busy');
  assert.equal((await fu.reconcileFollowUp({ slug: SLUG, id, outcome: 'sent', admin: staff, access: { all: false, slugs: new Set([SLUG]) } })).error, 'manager_required');
  assert.equal((await fu.reconcileFollowUp({ slug: SLUG, id, outcome: 'sent', admin, access: ALL })).error, 'followup_changed', 'not yet stale');
  db.followups[0].created_at = new Date(Date.now() - mail.STALE_SENDING_MS - 1000).toISOString();
  const settled = await fu.reconcileFollowUp({ slug: SLUG, id, outcome: 'not_sent', admin, access: ALL });
  assert.equal(settled.history[0].status, 'failed');
  assert.match(settled.history[0].error, /gecontroleerd door staff@example\.com/);
  assert.equal((await send()).outcome, 'sent');
});

test('a link replaced in between refuses the old follow-up', async () => {
  await invite();
  const saved = await mail.saveMail({ slug: SLUG, version: 1, values: { ...defaultMailValues(SLUG), to: 'nieuw@example.com' }, admin, access: ALL });
  await mail.sendMail({ slug: SLUG, version: saved.mail.version, replace: true, admin, access: ALL });
  assert.equal((await send({ mailVersion: 1 })).error, 'link_changed');
  const r = await send({ mailVersion: 2, to: 'nieuw@example.com' });
  assert.equal(r.outcome, 'sent');
  assert.equal(tokenOf(db.invites.at(-1).html), tokenOf(db.invites.at(-2).html));
});

test('revoked or expired links cannot get a follow-up', async () => {
  await invite();
  db.inv[0].revoked_at = new Date().toISOString();
  assert.equal((await send()).error, 'no_link');
  db.inv[0].revoked_at = null;
  db.inv[0].expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await send()).error, 'no_link');
});

test('an unreadable stored token refuses instead of guessing', async () => {
  await invite();
  db.mailRows[0].token_enc = vault.sealToken('other-token', SLUG);
  const s = await fu.followUpState({ slug: SLUG, access: ALL });
  assert.equal(s.reason, 'link_unreadable');
  assert.equal((await send()).error, 'link_unreadable');
});

test('test links stay test links; previews disable every link', async () => {
  const saved = await mail.saveMail({ slug: SLUG, version: 0, values: { ...defaultMailValues(SLUG), to: 'eigenaar@example.com' }, admin, access: ALL });
  await mail.sendMail({ slug: SLUG, version: saved.mail.version, isTest: true, admin, access: ALL });
  await send();
  assert.equal(db.followups[0].is_test, true);
  const p = await fu.previewFollowUp({ slug: SLUG, subject: 'Nog even', body: 'Tekst', access: ALL });
  assert.equal(p.preview.subject, 'Nog even');
  assert.match(p.preview.html, /Tekst/);
  assert.doesNotMatch(p.preview.html, /href="(?:mailto:|tel:|https?:)/);
  assert.doesNotMatch(p.preview.html, /selected\/[A-Za-z0-9_-]{43}/);
});

test('staff only for their assigned businesses; overview counts sent follow-ups', async () => {
  await invite();
  await send();
  const other = { all: false, slugs: new Set(['02-x']) };
  assert.equal((await fu.followUpState({ slug: SLUG, access: other })).error, 'not_assigned');
  assert.equal((await send({ admin: staff, access: other })).error, 'not_assigned');
  const o = await fu.followUpOverview({ access: ALL });
  assert.equal(o[SLUG].sent, 1);
  assert.deepEqual(await fu.followUpOverview({ access: other }), {});
});

test('a reply on the link is shown to staff', async () => {
  const { token } = await invite();
  let s = await fu.followUpState({ slug: SLUG, access: ALL });
  assert.equal(s.replied_at, null);
  db.resp.push({ id: 'r1', invitation_id: db.inv.find((l) => l.token_hash === digest(token)).id, created_at: new Date().toISOString(), payload: {} });
  s = await fu.followUpState({ slug: SLUG, access: ALL });
  assert.ok(s.replied_at);
});
