/**
 * Gebruik & Contact V2.6 (migration 271): contact rules per Gift, business usage defaults, new-Gift prefill, publish checks, customer guide.
 * Run: node --test --experimental-test-module-mocks __tests__/usageContact.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const svc = await import('../services/usageContact.service.js');
const OPTS = ['on_site', 'pickup', 'delivery', 'at_home'].map((key, i) => ({ id: `opt-${key}`, kind: 'service', key, label_nl: key, label_en: key, active: true, display_order: i }));
const prefs = (keys) => db.seed('location_give_options', keys.map((k) => ({ location_id: IDS.location, option_id: `opt-${k}` })));
const loc = () => db.tables.locations?.find((l) => l.id === IDS.location) ?? null;
const codeOf = async (fn) => { try { await fn(); return null; } catch (e) { return e.code; } };

beforeEach(() => { db.reset(); seedBusiness(); db.seed('give3_options', OPTS); loc().usage_defaults_status = 'unset'; /* column default */ });

test('contact rules are kept only for selected In de zaak / Afhalen; delivery and at home carry none', () => {
  assert.deepEqual(svc.normalizeContact(['on_site', 'delivery'], { on_site: 'required', pickup: 'none', delivery: 'required' }), { on_site: 'required' });
  assert.equal(svc.normalizeContact(['delivery', 'at_home'], { on_site: 'none' }), null);
  assert.throws(() => svc.normalizeContact(['on_site', 'pickup'], { on_site: 'none' }), (e) => e.code === 'usage_contact_required');
  assert.throws(() => svc.normalizeContact(['on_site'], { on_site: 'maybe' }), (e) => e.code === 'usage_contact_invalid');
});

test('Gift save: changing methods keeps the rules that still apply; instructions are limited to 500 characters', () => {
  const f = { usage_options: ['pickup'] };
  svc.applyUsageContact(f, { usage_options: ['on_site', 'pickup'], usage_contact: { on_site: 'required', pickup: 'recommended' } });
  assert.deepEqual(f.usage_contact, { pickup: 'recommended' });
  assert.throws(() => svc.applyUsageContact({ usage_instructions_nl: 'x'.repeat(501) }), (e) => e.code === 'usage_instructions_too_long');
  const draft = { usage_options: ['on_site', 'pickup'], usage_contact: { on_site: 'none' } };
  svc.applyUsageContact(draft); // a half-answered draft can be saved
  assert.deepEqual(draft.usage_contact, { on_site: 'none' });
});

test('publish: provisional draft, unanswered rule and a missing public contact block; a legacy Gift does not', async () => {
  assert.match(await svc.usagePublishIssue({ usage_provisional: true, usage_options: ['on_site'] }, IDS.location), /Review/);
  assert.match(await svc.usagePublishIssue({ usage_options: ['on_site', 'pickup'], usage_contact: { on_site: 'none' } }, IDS.location), /Is vooraf contact nodig/);
  assert.match(await svc.usagePublishIssue({ usage_options: ['delivery'] }, IDS.location), /phone number or email/);
  assert.equal(await svc.usagePublishIssue({ usage_options: ['on_site'], usage_contact: { on_site: 'none' } }, IDS.location), null);
  assert.equal(await svc.usagePublishIssue({ usage_options: null }, IDS.location), null);
  loc().contact = { phone: '+31 20 123 4567' };
  assert.equal(await svc.usagePublishIssue({ usage_options: ['delivery'] }, IDS.location), null);
});

test('defaults: only owners/managers save, Uitvoering restriction kept, stale writes refused, links HTTPS only', async () => {
  prefs(['on_site', 'pickup']);
  const body = { methods: ['on_site'], contact: { on_site: 'recommended' } };
  assert.equal(await codeOf(() => svc.saveUsageDefaults(IDS.location, body, { canEdit: false })), 'forbidden');
  assert.equal(await codeOf(() => svc.saveUsageDefaults(IDS.location, { methods: ['delivery'] }, { canEdit: true })), 'usage_not_in_preferences');
  assert.equal(await codeOf(() => svc.saveUsageDefaults(IDS.location, { methods: [] }, { canEdit: true })), 'usage_methods_required');
  assert.equal(await codeOf(() => svc.saveUsageDefaults(IDS.location, { ...body, book_link: 'http://x.nl' }, { canEdit: true })), 'link_not_https');
  const saved = await svc.saveUsageDefaults(IDS.location, { ...body, expected_updated_at: null }, { canEdit: true, actorId: 'p1' });
  assert.equal(saved.status, 'confirmed');
  assert.deepEqual(saved.defaults.methods, ['on_site']);
  assert.equal(await codeOf(() => svc.saveUsageDefaults(IDS.location, { ...body, expected_updated_at: null }, { canEdit: true })), 'stale_write');
});

test('external link declaration is cleared when the link changes', async () => {
  prefs(['on_site']);
  const base = { methods: ['on_site'], contact: { on_site: 'none' } };
  let r = await svc.saveUsageDefaults(IDS.location, { ...base, book_link: 'https://book.example', links_declared: true }, { canEdit: true });
  assert.equal(r.links.declared, true);
  r = await svc.saveUsageDefaults(IDS.location, { ...base, book_link: 'https://other.example' }, { canEdit: true });
  assert.equal(r.links.declared, false);
  assert.equal(r.links.book, 'https://other.example');
});

test('Home card after Go Live until confirmed or Later; Later offers the one-time new-Gift shortcut', async () => {
  let r = await svc.getUsageDefaults(IDS.location, { canEdit: true });
  assert.equal(r.home_card, true);
  assert.equal((await svc.getUsageDefaults(IDS.location, { canEdit: false })).home_card, false);
  r = await svc.deferUsageDefaults(IDS.location, { canEdit: true });
  assert.equal(r.status, 'deferred'); assert.equal(r.home_card, false); assert.equal(r.shortcut, true);
  r = await svc.dismissUsageShortcut(IDS.location, { canEdit: true });
  assert.equal(r.shortcut, false);
});

test('new-Gift prefill: confirmed defaults, else the first Gift (provisional), else empty', async () => {
  assert.equal((await svc.prefillForNewGift(IDS.location)).source, 'none');
  db.tables.partners.find((p) => p.id === IDS.partner).onboarding_gift_id = IDS.gift;
  Object.assign(db.tables.gifts.find((g) => g.id === IDS.gift), { usage_options: ['pickup'], usage_contact: { pickup: 'required' } });
  let p = await svc.prefillForNewGift(IDS.location);
  assert.equal(p.source, 'first_gift'); assert.equal(p.provisional, true); assert.deepEqual(p.contact, { pickup: 'required' });
  prefs(['on_site']);
  await svc.saveUsageDefaults(IDS.location, { methods: ['on_site'], contact: { on_site: 'none' } }, { canEdit: true });
  p = await svc.prefillForNewGift(IDS.location);
  assert.equal(p.source, 'defaults'); assert.equal(p.provisional, false);
});

test('customer guide: rules, public contact, HTTPS links; pickup alone omits the table link', () => {
  const location = { contact: { phone: '020', email: 'info@zaak.nl' }, usage_contact_channel: 'email', book_link: 'https://book.example', order_link: 'http://order.example' };
  const g = svc.buildUsageGuide({ usage_options: ['on_site'], usage_contact: { on_site: 'required' } }, location);
  assert.deepEqual(g.contact_rules, { on_site: 'required' });
  assert.equal(g.business_contact.preferred, 'email');
  assert.equal(g.links.book, 'https://book.example'); assert.equal(g.links.order, null);
  assert.equal(svc.buildUsageGuide({ usage_options: ['pickup'] }, location).links.book, null);
  assert.deepEqual(svc.buildUsageGuide({ usage_options: null }, location).methods, []);
});
