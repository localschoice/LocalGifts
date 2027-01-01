/**
 * Client brief 31 Dec 2026: the shared contact details (Coming Soon page + Selected emails, with the "Bel ons" call link and the
 * visible phone number as direct tel links) and the Admin-editable Selected ideas-page texts.
 * Run: node --test --experimental-test-module-mocks __tests__/siteContent.test.js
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

const content = await import('../services/siteContent.service.js');
const mail = await import('../services/lg.selected.mail.service.js');
const svc = await import('../services/lg.selected.service.js');
const { normalizeSiteContact, siteContactOrDefault, telHref, websiteHref, websiteLabel, DEFAULT_SITE_CONTACT } = await import('../lib/siteContact.js');
const { normalizePageTexts, pageTextsOrDefault, DEFAULT_PAGE_TEXTS, PAGE_TEXT_FIELDS, textsForInvitation } = await import('../lib/selected/pageTexts.js');
const { invitationEmail, invitationPreviewHtml } = await import('../lib/selected/invitationEmail.js');
const { bySlug, renderPage, SELECTED_RECORDS } = await import('../lib/selected/render.js');
const { defaultMailValues } = await import('../lib/selected/mailFields.js');
const { getPublicWebsitePhase } = await import('../controllers/websitePhase.controller.js');

beforeEach(() => { reset(); content.clearSiteContentCache(); });
const admin = { email: 'staff@example.com', sub: fake.MANAGER_ID };
const SLUG = '01-toujours';
const CUSTOM = { email: 'partners@localgifts.nl', phone: '020 123 4567', address: 'Herengracht 449A, 1017 BS Amsterdam', website: 'https://www.localgifts.nl/' };

test('contact: defaults are the brief values', () => {
  assert.deepEqual({ ...DEFAULT_SITE_CONTACT }, { email: 'info@localgifts.nl', phone: '085 333 2115', address: 'Herengracht 449a, 1017 BR Amsterdam', website: 'www.localgifts.nl' });
});

test('contact: phone numbers become direct tel links', () => {
  assert.equal(telHref('085 333 2115'), 'tel:+31853332115');
  assert.equal(telHref('0031 85 333 2115'), 'tel:+31853332115');
  assert.equal(telHref('+31 (0)85-333 2115'), 'tel:+310853332115');
  assert.equal(telHref('+44 20 7946 0958'), 'tel:+442079460958');
  assert.equal(websiteHref('www.localgifts.nl'), 'https://www.localgifts.nl');
  assert.equal(websiteHref('http://x.nl'), 'http://x.nl');
  assert.equal(websiteLabel('https://www.localgifts.nl/'), 'www.localgifts.nl');
});

test('contact: validation requires every field and refuses bad values', () => {
  assert.deepEqual(normalizeSiteContact({ ...CUSTOM, address: '  Herengracht   449A,  1017 BS Amsterdam ' }).address, 'Herengracht 449A, 1017 BS Amsterdam');
  for (const [field, value, code] of [['email', '', 'required'], ['email', 'not-an-email', 'invalid'], ['phone', '12', 'invalid'], ['phone', 'call me', 'invalid'], ['website', 'not a site', 'invalid'], ['address', 'x'.repeat(161), 'too_long']]) {
    assert.throws(() => normalizeSiteContact({ ...CUSTOM, [field]: value }), (e) => e.field === field && e.code === code, `${field}=${value}`);
  }
  assert.deepEqual(siteContactOrDefault({ email: 'broken' }), { ...DEFAULT_SITE_CONTACT });
  assert.deepEqual(siteContactOrDefault(null), { ...DEFAULT_SITE_CONTACT });
});

test('email: "Bel ons" (icon + label) and the visible number are each one direct tel link, no tracking redirect', () => {
  const e = invitationEmail(bySlug.get(SLUG), { link: 'https://x.test/selected/abc' });
  const tel = [...e.html.matchAll(/<a [^>]*href="(tel:[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)];
  assert.equal(tel.length, 2);
  assert.ok(tel.every(([, href]) => href === 'tel:+31853332115'));
  assert.match(tel[0][2], /^<img [^>]*>Bel ons$/, 'icon and label inside one link');
  assert.match(tel[0][0], /style="[^"]*16px\/44px/, 'Bel ons as in the client block: 44 px tall tap target');
  assert.match(tel[1][2], /085 333 2115$/, 'the visible number is linked itself (stays tappable when images are hidden)');
  assert.match(e.html, /href="mailto:info@localgifts\.nl"[^>]*>[\s\S]*?info@localgifts\.nl<\/a>/);
  assert.match(e.html, /href="https:\/\/www\.localgifts\.nl"[^>]*>www\.localgifts\.nl<\/a>/);
  assert.match(e.html, />Herengracht 449a, 1017 BR Amsterdam</);
  assert.match(e.html, /Laat je terugbellen/);
  assert.match(e.html, /href="https:\/\/x\.test\/selected\/abc#bellen"/, 'callback cell keeps its own link');
  assert.ok(e.html.indexOf('Laat je terugbellen') < e.html.indexOf('Herengracht'), 'contact rows below the call options');
  assert.match(e.text, /info@localgifts\.nl · 085 333 2115\nHerengracht 449a, 1017 BR Amsterdam · www\.localgifts\.nl/);
  assert.equal(e.replyTo, 'info@localgifts.nl');
});

test('email: uses the Admin contact details', () => {
  const e = invitationEmail(bySlug.get(SLUG), { link: 'https://x.test/selected/abc', contact: CUSTOM });
  assert.equal([...e.html.matchAll(/href="tel:\+31201234567"/g)].length, 2);
  assert.ok(!e.html.includes('+31853332115'));
  assert.match(e.html, /href="mailto:partners@localgifts\.nl"/);
  assert.match(e.html, />Herengracht 449A, 1017 BS Amsterdam</);
  assert.match(e.html, /href="https:\/\/www\.localgifts\.nl\/"[^>]*>www\.localgifts\.nl<\/a>/);
  assert.equal(e.replyTo, 'partners@localgifts.nl');
  assert.match(e.text, /Bel ons op 020 123 4567 of mail partners@localgifts\.nl\./);
  // A broken stored value never reaches an email.
  const broken = invitationEmail(bySlug.get(SLUG), { link: 'https://x.test/s/abc', contact: { email: '"><script>' } });
  assert.match(broken.html, /href="mailto:info@localgifts\.nl"/);
});

test('email preview: contact rows shown, every link disabled', () => {
  const p = invitationPreviewHtml(bySlug.get(SLUG), { contact: CUSTOM });
  assert.match(p.html, /020 123 4567/);
  assert.doesNotMatch(p.html, /href="(?:mailto:|tel:|https?:)/);
});

test('page texts: defaults are the client wording in both forms', () => {
  assert.equal(DEFAULT_PAGE_TEXTS.plural.faq1_title, 'Wat vragen we van jullie?');
  assert.equal(DEFAULT_PAGE_TEXTS.single.faq1_title, 'Wat vragen we van jou?');
  assert.equal(DEFAULT_PAGE_TEXTS.plural.btn_both, 'Beide ideeën bespreken');
  assert.match(DEFAULT_PAGE_TEXTS.single.faq2_body, /Pas na jouw akkoord/);
  for (const form of ['plural', 'single']) for (const f of PAGE_TEXT_FIELDS) assert.ok(DEFAULT_PAGE_TEXTS[form][f.key], `${form}.${f.key}`);
  const single = SELECTED_RECORDS.find((z) => z.invitation.single);
  assert.equal(textsForInvitation(DEFAULT_PAGE_TEXTS, single.invitation), DEFAULT_PAGE_TEXTS.single);
  assert.equal(textsForInvitation(DEFAULT_PAGE_TEXTS, bySlug.get(SLUG).invitation), DEFAULT_PAGE_TEXTS.plural);
});

test('page texts: validation and per-field fallback', () => {
  const input = structuredClone(DEFAULT_PAGE_TEXTS);
  input.plural.faq1_body = '  Eerste   alinea.\r\n\r\n\r\n\r\nTweede {vraag}  ';
  assert.equal(normalizePageTexts(input).plural.faq1_body, 'Eerste alinea.\n\nTweede {vraag}');
  assert.throws(() => normalizePageTexts({ ...input, single: { ...input.single, btn_call: '  ' } }), (e) => e.form === 'single' && e.field === 'btn_call' && e.code === 'required');
  assert.throws(() => normalizePageTexts({ ...input, plural: { ...input.plural, btn_one: 'x'.repeat(61) } }), (e) => e.code === 'too_long');
  const merged = pageTextsOrDefault({ plural: { btn_both: 'Allebei bespreken', faq2_title: '' } });
  assert.equal(merged.plural.btn_both, 'Allebei bespreken');
  assert.equal(merged.plural.faq2_title, DEFAULT_PAGE_TEXTS.plural.faq2_title);
  assert.deepEqual(merged.single, { ...DEFAULT_PAGE_TEXTS.single });
});

test('render: texts reach the page as V.texts; the record revision is untouched', () => {
  const z = bySlug.get(SLUG);
  const html = renderPage(z, { direct: true, draftId: 'd', texts: { ...DEFAULT_PAGE_TEXTS.plural, btn_both: 'Allebei <bespreken>' } });
  assert.match(html, /"btn_both":"Allebei \\u003cbespreken>"/);
  assert.doesNotMatch(renderPage(z, { direct: true, draftId: 'd' }), /"texts"/);
});

test('service: save, audit, cache and Admin read', async () => {
  assert.deepEqual(await content.getSiteContact(), { ...DEFAULT_SITE_CONTACT });
  const before = await content.getSiteContactAdmin();
  assert.equal(before.saved, false);

  const bad = await content.setSiteContact({ value: { ...CUSTOM, email: 'nope' }, admin });
  assert.deepEqual(bad, { ok: false, status: 400, error: 'invalid_value', field: 'email', form: undefined, code: 'invalid' });
  assert.equal(db.settings.length, 0);

  const ok = await content.setSiteContact({ value: CUSTOM, admin });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.website, 'https://www.localgifts.nl/');
  assert.equal(db.settings[0].key, 'site_contact');
  assert.equal(db.settings[0].updated_by, 'staff@example.com');
  assert.equal(db.audits.length, 1);
  assert.equal(db.audits[0].action, 'site_contact_changed');
  assert.equal((await content.getSiteContact()).phone, '020 123 4567', 'save clears the cache');

  // Saving the same values again writes nothing.
  await content.setSiteContact({ value: CUSTOM, admin });
  assert.equal(db.audits.length, 1);

  const texts = structuredClone(DEFAULT_PAGE_TEXTS);
  texts.plural.btn_both = 'Allebei bespreken';
  const t = await content.setSelectedPageTexts({ value: texts, admin });
  assert.equal(t.ok, true);
  assert.equal((await content.getSelectedPageTexts()).plural.btn_both, 'Allebei bespreken');
  const missing = await content.setSelectedPageTexts({ value: { plural: texts.plural }, admin });
  assert.equal(missing.status, 400);
  assert.equal(missing.form, 'single');
});

test('service: an unreadable setting falls back to the defaults', async () => {
  db.settings.push({ key: 'site_contact', value: 'garbage', updated_at: new Date().toISOString() });
  assert.deepEqual(await content.getSiteContact(), { ...DEFAULT_SITE_CONTACT });
});

test('public website-phase response carries the contact details', async () => {
  await content.setSiteContact({ value: CUSTOM, admin });
  let body;
  const res = { set() { return this; }, status() { return this; }, json(b) { body = b; return this; } };
  await getPublicWebsitePhase({}, res, (e) => { throw e; });
  assert.equal(body.contact.email, 'partners@localgifts.nl');
  assert.equal(body.contact.address, 'Herengracht 449A, 1017 BS Amsterdam');
});

test('Mailbeheer: sent email and preview use the saved contact details', async () => {
  await content.setSiteContact({ value: CUSTOM, admin });
  const values = { ...defaultMailValues(SLUG), to: 'eigenaar@example.com' };
  const preview = await mail.previewMail({ slug: SLUG, values, access: { all: true } });
  assert.match(preview.preview.html, /020 123 4567/);
  const saved = await mail.saveMail({ slug: SLUG, version: 0, values, admin });
  const sent = await mail.sendMail({ slug: SLUG, version: saved.mail.version, isTest: true, admin, access: { all: true } });
  assert.equal(sent.ok, true);
  assert.equal(db.invites.length, 1);
  assert.match(db.invites[0].html, /href="tel:\+31201234567"[^>]*>[\s\S]*?020 123 4567<\/a>/);
});

test('personal page and staff preview carry the jij/jullie page texts', async () => {
  const texts = structuredClone(DEFAULT_PAGE_TEXTS);
  texts.plural.faq2_title = 'Waarom wij?';
  texts.single.faq2_title = 'Waarom wij, voor jou?';
  await content.setSelectedPageTexts({ value: texts, admin });
  const single = SELECTED_RECORDS.find((z) => z.invitation.single);
  const plural = await svc.previewHtml(SLUG);
  const one = await svc.previewHtml(single.slug);
  assert.match(plural, /"faq2_title":"Waarom wij\?"/);
  assert.match(one, /"faq2_title":"Waarom wij, voor jou\?"/);

  const issued = await svc.issueInvitation({ slug: SLUG, admin });
  const token = issued.url.split('/selected/')[1];
  const page = await svc.pageForToken(token);
  assert.equal(page.status, 200);
  assert.match(page.html, /"faq2_title":"Waarom wij\?"/);
});
