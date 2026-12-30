/**
 * LocalGifts Selected · Haarlem 30 · Mailbeheer (client package 30 Dec 2026, migration 280): field checks, drafts with version
 * checks, previews, sending (claim once, link only after the provider accepted), unclear answers and the manager's check, page
 * resolution for links sent with edited texts, and staff access. In-memory stand-in for migrations 277-280.
 * Run: node --test --experimental-test-module-mocks __tests__/selected.mail.test.js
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
const { defaultMailValues, normalizeMailValues, materializeMail, MailFieldError } = await import('../lib/selected/mailFields.js');
const { invitationEmail, invitationPreviewHtml } = await import('../lib/selected/invitationEmail.js');
const { bySlug, SELECTED_RECORDS } = await import('../lib/selected/render.js');

beforeEach(reset);
const admin = { email: 'staff@example.com', sub: fake.MANAGER_ID };
const SLUG = '01-toujours';
const OLALA = '09-olala-chocola';
const values = (slug = SLUG, patch = {}) => ({ ...defaultMailValues(slug), to: 'eigenaar@example.com', ...patch });
const tokenOf = (html) => html.match(/selected\/([A-Za-z0-9_-]{43})#ideeen/)[1];

async function saved(slug = SLUG, patch = {}) {
  const r = await mail.saveMail({ slug, version: 0, values: values(slug, patch), admin });
  assert.equal(r.ok, true);
  return r.mail;
}

// ── fields ────────────────────────────────────────────────────────────────────
test('every business has defaults for all 24 fields; only Olala has the print proof switch', () => {
  for (const z of SELECTED_RECORDS) {
    const v = defaultMailValues(z.slug);
    assert.equal(Object.keys(v).filter((k) => k !== 'printProof').length, 24, z.slug);
    assert.equal(Object.hasOwn(v, 'printProof'), z.slug === OLALA, z.slug);
    assert.doesNotThrow(() => materializeMail(z.slug, { ...v, to: 'a@example.com' }), z.slug);
  }
});

test('field checks: length, one line, no markup, required texts, recipient only when sending', () => {
  assert.throws(() => normalizeMailValues(SLUG, values(SLUG, { subject: 'x'.repeat(141) })), MailFieldError);
  assert.throws(() => normalizeMailValues(SLUG, values(SLUG, { 'invitation.intro': 'twee\nregels' })), MailFieldError);
  assert.throws(() => normalizeMailValues(SLUG, values(SLUG, { 'proposals.0.gift.name': '<b>x</b>' })), MailFieldError);
  assert.throws(() => normalizeMailValues(SLUG, values(SLUG, { 'invitation.cta': '  ' })), MailFieldError);
  assert.throws(() => normalizeMailValues(SLUG, { ...values(), extra: 'x' }), MailFieldError);
  assert.doesNotThrow(() => normalizeMailValues(SLUG, values(SLUG, { to: '' })));
  assert.throws(() => normalizeMailValues(SLUG, values(SLUG, { to: '' }), { sending: true }), /E-mailadres/);
  assert.throws(() => normalizeMailValues(SLUG, values(SLUG, { to: 'a@b..nl' }), { sending: true }), MailFieldError);
  assert.equal(normalizeMailValues(SLUG, values(SLUG, { 'invitation.greeting': 'Beste Anna,,' }))['invitation.greeting'], 'Beste Anna');
});

test('the materialized record carries both edited gifts into the page and the email', () => {
  const z = materializeMail(SLUG, values(SLUG, { 'proposals.0.gift.name': 'Koffie voor twee', 'proposals.1.story.title': 'Nieuwe titel', subject: 'Hallo' }));
  assert.equal(z.proposals[0].gift.name, 'Koffie voor twee');
  assert.equal(z.campaign.title, 'Nieuwe titel');
  assert.equal(z.invitation.subject, 'Hallo');
  assert.equal(bySlug.get(SLUG).proposals[0].gift.name !== 'Koffie voor twee', true, 'static record untouched');
  const email = invitationEmail(z, { link: 'https://x.test/selected/abc' });
  assert.equal(email.subject, 'Hallo');
  assert.match(email.html, /Koffie voor twee/);
  assert.ok(email.attachments.every((a) => a.cid.endsWith('@selected.localgifts.nl') && Buffer.isBuffer(a.content)));
  const preview = invitationPreviewHtml(z);
  assert.doesNotMatch(preview.html, /cid:|mailto:|tel:|x\.test/);
  assert.match(preview.html, /data:image\/(png|jpeg);base64,/);
});

test('Olala print proof can be switched off for the email', () => {
  assert.ok(materializeMail(OLALA, values(OLALA)).invitation.printProof);
  assert.equal(materializeMail(OLALA, values(OLALA, { printProof: 'no' })).invitation.printProof, undefined);
  assert.throws(() => normalizeMailValues(OLALA, values(OLALA, { printProof: 'maybe' })), MailFieldError);
});

// ── drafts ────────────────────────────────────────────────────────────────────
test('load without a draft returns the defaults at version 0', async () => {
  const r = await mail.loadMail(SLUG, { access: { all: true } });
  assert.equal(r.mail.version, 0);
  assert.equal(r.mail.status, 'new');
  assert.equal(r.mail.values.to, '');
  assert.equal(r.mail.fields.length, 24);
  assert.deepEqual([...new Set(r.mail.fields.map((f) => f.group))], ['mail', 'gift1', 'gift2', 'page']);
});

test('saving checks the version: a stale save is refused, a draft keeps one row', async () => {
  const m = await saved();
  assert.equal(m.version, 1);
  const stale = await mail.saveMail({ slug: SLUG, version: 0, values: values(), admin });
  assert.equal(stale.error, 'mail_changed');
  const again = await mail.saveMail({ slug: SLUG, version: 1, values: values(SLUG, { subject: 'Twee' }), admin });
  assert.equal(again.mail.version, 2);
  assert.equal(again.mail.values.subject, 'Twee');
  assert.equal(db.mailRows.length, 1);
  const bad = await mail.saveMail({ slug: SLUG, version: 2, values: values(SLUG, { subject: '' }), admin });
  assert.equal(bad.status, 422);
  assert.match(bad.message, /Onderwerp/);
});

test('email preview uses the values on screen; the page preview link carries the saved version', async () => {
  const p = await mail.previewMail({ slug: SLUG, values: values(SLUG, { subject: 'Ongesaved' }) });
  assert.equal(p.preview.subject, 'Ongesaved');
  const m = await saved(SLUG, { 'proposals.0.gift.name': 'Brunch op zondag' });
  const link = await mail.pagePreviewLink({ slug: SLUG, version: m.version });
  assert.match(link.url, /\/selected\/preview\//);
  const html = await svc.previewForSignedLink(link.url.split('/selected/preview/')[1]);
  assert.match(html, /Brunch op zondag/);
  assert.equal((await mail.pagePreviewLink({ slug: SLUG, version: 9 })).error, 'unknown_version');
});

// ── sending ───────────────────────────────────────────────────────────────────
test('send: one email, then the personal link opens the edited page; a second send of the same version is refused', async () => {
  const m = await saved(SLUG, { 'proposals.0.gift.name': 'Brunch op zondag' });
  const r = await mail.sendMail({ slug: SLUG, version: m.version, admin });
  assert.equal(r.outcome, 'sent');
  assert.equal(db.invites.length, 1);
  const email = db.invites[0];
  assert.equal(email.to, 'eigenaar@example.com');
  assert.match(email.messageId, /^<selected-[0-9a-f]{24}@selected\.localgifts\.nl>$/);
  assert.ok(email.idempotencyKey);
  assert.equal(db.inv.length, 1);
  const page = await svc.pageForToken(tokenOf(email.html));
  assert.equal(page.status, 200);
  assert.match(page.html, /Brunch op zondag/);
  assert.equal(r.mail.status, 'sent');
  assert.equal(r.mail.history[0].recipient, 'eigenaar@example.com');
  assert.equal((await mail.sendMail({ slug: SLUG, version: m.version, admin })).error, 'mail_busy');
  const list = (await svc.listInvitations()).find((z) => z.slug === SLUG);
  assert.equal(list.link.state, 'active', 'a link for a sent snapshot is not outdated');
});

test('a reply through the sent link is stored against the sent text and marked current', async () => {
  const m = await saved();
  await mail.sendMail({ slug: SLUG, version: m.version, admin });
  const token = tokenOf(db.invites[0].html);
  const body = { kind: 'callback', name: '', email: '', phone: '0612345678', callback: true, time: '', comment: '', later: false, ideas: [] };
  const r = await svc.submitForToken(token, { requestId: 'req-aaaaaaaaaaaaaaaa', body });
  assert.equal(r.status, 201);
  const [reply] = await svc.listReplies({});
  assert.equal(reply.current_revision, true);
});

test('saving after a send starts a new version; sending it retires the old link (replace required)', async () => {
  const m = await saved();
  await mail.sendMail({ slug: SLUG, version: m.version, admin });
  const first = tokenOf(db.invites[0].html);
  const next = await mail.saveMail({ slug: SLUG, version: 1, values: values(SLUG, { subject: 'Nieuw' }), admin });
  assert.equal(next.mail.version, 2);
  assert.equal(db.mailRows.length, 2);
  assert.equal((await mail.sendMail({ slug: SLUG, version: 2, admin })).error, 'replace_confirmation_required');
  assert.equal((await mail.sendMail({ slug: SLUG, version: 2, replace: true, admin })).outcome, 'sent');
  assert.equal((await svc.pageForToken(first)).status, 410);
  assert.equal((await svc.pageForToken(tokenOf(db.invites[1].html))).status, 200);
});

test('sending needs a recipient', async () => {
  const m = await saved(SLUG, { to: '' });
  const r = await mail.sendMail({ slug: SLUG, version: m.version, admin });
  assert.equal(r.status, 422);
  assert.equal(db.invites.length, 0);
});

test('a refused email changes nothing for the business and can be sent again', async () => {
  const m = await saved();
  db.inviteOutcome = 'rejected';
  const r = await mail.sendMail({ slug: SLUG, version: m.version, admin });
  assert.equal(r.error, 'mail_rejected');
  assert.equal(r.mail.status, 'failed');
  assert.equal(db.inv.length, 0, 'no link issued');
  db.inviteOutcome = 'accepted';
  assert.equal((await mail.sendMail({ slug: SLUG, version: m.version, admin })).outcome, 'sent');
  assert.equal(db.inv.length, 1);
});

test('no clear answer: unknown, editing blocked, a manager records sent (link activated) or not sent', async () => {
  const m = await saved();
  db.inviteOutcome = 'unknown';
  const r = await mail.sendMail({ slug: SLUG, version: m.version, admin });
  assert.equal(r.outcome, 'unknown');
  assert.equal(r.mail.editable, false);
  assert.equal(db.inv.length, 0);
  assert.equal((await mail.saveMail({ slug: SLUG, version: 1, values: values(), admin })).error, 'mail_busy');
  assert.equal((await mail.reconcileMail({ slug: SLUG, version: 1, outcome: 'sent', admin, access: { all: false, slugs: new Set([SLUG]) } })).error, 'manager_required');
  const ok = await mail.reconcileMail({ slug: SLUG, version: 1, outcome: 'sent', admin, access: { all: true } });
  assert.equal(ok.mail.status, 'sent');
  assert.equal(db.inv.length, 1);
  assert.equal((await svc.pageForToken(tokenOf(db.invites[0].html))).status, 200);
});

test('no clear answer, checked as not sent: can be sent again', async () => {
  const m = await saved();
  db.inviteOutcome = 'unknown';
  await mail.sendMail({ slug: SLUG, version: m.version, admin });
  const r = await mail.reconcileMail({ slug: SLUG, version: 1, outcome: 'not_sent', admin, access: { all: true } });
  assert.equal(r.mail.status, 'failed');
  db.inviteOutcome = 'accepted';
  assert.equal((await mail.sendMail({ slug: SLUG, version: 1, admin })).outcome, 'sent');
});

test('accepted but the link could not be activated: unknown, and the manager check activates the same link', async () => {
  const m = await saved();
  db.failIssue = true;
  const r = await mail.sendMail({ slug: SLUG, version: m.version, admin });
  assert.equal(r.outcome, 'unknown');
  assert.equal(db.mailRows[0].accepted_at != null, true);
  assert.equal((await mail.reconcileMail({ slug: SLUG, version: 1, outcome: 'not_sent', admin, access: { all: true } })).error, 'already_accepted');
  db.failIssue = false;
  await mail.reconcileMail({ slug: SLUG, version: 1, outcome: 'sent', admin, access: { all: true } });
  assert.equal((await svc.pageForToken(tokenOf(db.invites[0].html))).status, 200);
});

test('a test send marks the link as a test link', async () => {
  const m = await saved();
  await mail.sendMail({ slug: SLUG, version: m.version, isTest: true, admin });
  assert.equal(db.inv[0].is_test, true);
  assert.equal(db.mailRows[0].is_test, true);
});

test('a tampered snapshot never opens', async () => {
  const m = await saved();
  await mail.sendMail({ slug: SLUG, version: m.version, admin });
  db.mailRows[0].snapshot = db.mailRows[0].snapshot.replace('Toujours', 'Elders');
  assert.equal((await svc.pageForToken(tokenOf(db.invites[0].html))).status, 410);
});

// ── access ────────────────────────────────────────────────────────────────────
test('staff with assigned access only reach their own businesses', async () => {
  const access = { all: false, slugs: new Set([SLUG]) };
  assert.equal((await mail.loadMail(SLUG, { access })).ok, true);
  for (const r of [
    await mail.loadMail(OLALA, { access }),
    await mail.saveMail({ slug: OLALA, version: 0, values: values(OLALA), admin, access }),
    await mail.previewMail({ slug: OLALA, values: values(OLALA), access }),
    await mail.pagePreviewLink({ slug: OLALA, version: 0, access }),
    await mail.sendMail({ slug: OLALA, version: 1, admin, access }),
  ]) assert.equal(r.error, 'not_assigned');
  assert.equal((await mail.loadMail('99-nope', { access })).error, 'unknown_business');
});

test('the Selected list shows the Mailbeheer state per business', async () => {
  const m = await saved();
  await mail.sendMail({ slug: SLUG, version: m.version, admin });
  const o = await mail.mailOverview({ access: { all: true } });
  assert.equal(o[SLUG].status, 'sent');
  assert.equal(o[SLUG].last_recipient, 'eigenaar@example.com');
  assert.equal(o[OLALA], undefined);
});
