/**
 * Haarlem pilot "Voor jou" (10 Dec 2026), workstreams D + E: verified redeemer proof rule, Q04 suppression and cooldowns, the email
 * permission lifecycle (double opt-in, frequency, withdraw, unsubscribe, 24-month expiry, append-only record), Klanten counting with
 * the privacy thresholds, and the Klanten role gate. In-memory Supabase, email recorded, nothing reaches a network.
 * Run: node --test --experimental-test-module-mocks __tests__/voorJou.consent.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, emails, IDS, seedBusiness, seedInstance } from './helpers/voucherHarness.js';

const proof = await import('../services/lg.redeemerProof.service.js');
const consent = await import('../services/lg.contactConsent.service.js');
const customers = await import('../services/business.customers.service.js');
const { getCustomers } = await import('../controllers/business.customers.controller.js');
const { expireInactiveContactConsents } = await import('../jobs/lgContactConsentExpiry.js');

const C1 = { id: 'cust-1', email: 'anna@example.com' };
const C2 = { id: 'cust-2', email: 'bram@example.com' };
const BUYER = { id: 'buyer-1', email: 'buyer@example.com' };
const NOW = new Date();
const ago = (ms) => new Date(NOW.getTime() - ms).toISOString();
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

// Every write per table, to prove the consent record is only ever appended to.
const ops = [];
const realFrom = db.client.from;
db.client.from = (table) => {
  const q = realFrom(table);
  for (const op of ['insert', 'update', 'delete', 'upsert']) {
    const orig = q[op].bind(q);
    q[op] = (...args) => { ops.push({ table, op }); return orig(...args); };
  }
  return q;
};

function redeem(instance, { at = ago(10 * 1000), location = IDS.location, verified, amount = 1000 } = {}) {
  const row = {
    id: `red-${db.rows('gift_redemptions').length + 1}`, gift_instance_id: instance.id, location_id: location, result: 'success', redeemed_at: at,
    amount_cents: amount, balance_after_cents: 4000, ...(verified !== undefined ? { verified_redeemer_profile_id: verified } : {}),
  };
  db.seed('gift_redemptions', [row]);
  return row;
}

const received = (customer, extra = {}) => seedInstance({ is_gift: true, buyer_profile_id: BUYER.id, recipient_profile_id: customer.id, recipient_email: customer.email, ...extra });
const selfReceive = (customer, extra = {}) => seedInstance({ is_gift: false, buyer_profile_id: customer.id, recipient_profile_id: null, ...extra });

beforeEach(() => {
  db.reset();
  emails.length = 0;
  ops.length = 0;
  seedBusiness();
});

// ─── Proof rule ─────────────────────────────────────────────────────────────

test('proof: the claimed recipient on their own device is stamped as the redeemer', async () => {
  const g = received(C1);
  const r = redeem(g);
  const stamped = await proof.stampVerifiedRedeemer({ instance: g, customerId: C1.id });
  assert.deepEqual(stamped, [r.id]);
  assert.equal(db.rows('gift_redemptions')[0].verified_redeemer_profile_id, C1.id);
});

test('proof: Self Receive buyer counts, the sender of a Gift for someone else never does (T05/T06)', async () => {
  const self = selfReceive(C2);
  redeem(self);
  assert.equal((await proof.stampVerifiedRedeemer({ instance: self, customerId: C2.id })).length, 1);

  const sent = received(C1); // bought by BUYER for C1
  redeem(sent);
  assert.deepEqual(await proof.stampVerifiedRedeemer({ instance: sent, customerId: BUYER.id }), []);
  // a Gift sent by email but never claimed has no owner account at all
  const unclaimed = seedInstance({ is_gift: true, buyer_profile_id: BUYER.id, recipient_profile_id: null, recipient_email: C1.email });
  redeem(unclaimed);
  assert.deepEqual(await proof.stampVerifiedRedeemer({ instance: unclaimed, customerId: C1.id }), []);
});

test('proof: guests, old redemptions and already stamped rows are never stamped; no retroactive guess', async () => {
  const g = received(C1);
  redeem(g, { at: ago(3 * MIN) }); // outside the 2-minute window
  assert.deepEqual(await proof.stampVerifiedRedeemer({ instance: g, customerId: null }), []);
  assert.deepEqual(await proof.stampVerifiedRedeemer({ instance: g, customerId: C1.id }), []);
  assert.equal(db.rows('gift_redemptions')[0].verified_redeemer_profile_id, undefined);

  const h = received(C1);
  redeem(h, { verified: 'someone-else' });
  assert.deepEqual(await proof.stampVerifiedRedeemer({ instance: h, customerId: C1.id }), []);
  assert.equal(db.rows('gift_redemptions')[1].verified_redeemer_profile_id, 'someone-else');
});

test('proof: without migration 268 nothing is stamped and nothing fails', async () => {
  const g = received(C1);
  redeem(g);
  db.failNext.gift_redemptions = { select: { code: '42703', message: 'column gift_redemptions.verified_redeemer_profile_id does not exist' } };
  assert.deepEqual(await proof.stampVerifiedRedeemer({ instance: g, customerId: C1.id }), []);
});

// ─── Q04 offer and suppression ──────────────────────────────────────────────

test('Q04: offered after a fresh redemption with the business name and exact consent text; shown is logged', async () => {
  const g = received(C1);
  redeem(g);
  const offer = await consent.getQ04Offer({ customer: C1, instance: g, sessionId: 's1' });
  assert.equal(offer.eligible, true);
  assert.equal(offer.business_name, 'Bistro Noor');
  assert.equal(offer.prefill_email, C1.email);
  assert.equal(offer.consent_text.nl, 'Ja, ik ontvang graag nieuws, aanbiedingen en inspiratie van Bistro Noor. Mijn e-mailadres wordt hiervoor gedeeld met deze onderneming. Ik kan mij op ieder moment afmelden.');
  const shown = db.rows('lg_question_events');
  assert.equal(shown.length, 1);
  assert.equal(shown[0].event, 'shown');
  assert.equal(shown[0].question_id, 'Q04');
});

test('Q04: not without a recent valid redemption; independent of any Q01-Q03 budget', async () => {
  const g = received(C1);
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: g, sessionId: 's1' })).eligible, false);
  redeem(g, { at: ago(2 * 60 * MIN) });
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: g, sessionId: 's1' })).reason, 'no_recent_redemption');
  // A full Q01-Q03 budget (two proactive questions this week, one this session) does not block Q04.
  db.seed('lg_question_events', [
    { id: 'q1', customer_id: C1.id, question_id: 'Q01', event: 'skipped', session_id: 's2', created_at: ago(MIN) },
    { id: 'q2', customer_id: C1.id, question_id: 'Q02', event: 'answered', session_id: 's2', created_at: ago(DAY) },
  ]);
  const h = received(C1);
  redeem(h);
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: h, sessionId: 's2' })).eligible, true);
});

test('Q04: once per issued Gift and once per business per session', async () => {
  const g = received(C1);
  redeem(g);
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: g, sessionId: 's1' })).eligible, true);
  // a second partial redemption of the same Gift, even in a new session
  redeem(g);
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: g, sessionId: 's9' })).reason, 'asked_for_gift');
  // another Gift at the same business in the same session
  const h = received(C1);
  redeem(h);
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: h, sessionId: 's1' })).reason, 'asked_this_session');
  // ... but a new session is fine
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: h, sessionId: 's2' })).eligible, true);
});

test('Q04: a skip suppresses the business for 30 days; a refusal until the customer changes it', async () => {
  const g = received(C1);
  redeem(g);
  await consent.getQ04Offer({ customer: C1, instance: g, sessionId: 's1' });
  assert.deepEqual(await consent.recordQ04Answer({ customer: C1, instance: g, sessionId: 's1', action: 'skipped' }), { stored: true });
  const h = received(C1);
  redeem(h);
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: h, sessionId: 's2' })).reason, 'skip_cooldown');
  for (const e of db.rows('lg_question_events')) e.created_at = ago(31 * DAY);
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: h, sessionId: 's3' })).eligible, true);

  // "Liever niet" is not a skip: it stays after 30 days.
  await consent.recordQ04Answer({ customer: C1, instance: h, sessionId: 's3', action: 'refused' });
  const refusal = db.rows('lg_question_events').find((e) => e.event === 'refused');
  assert.deepEqual(refusal.answer, { choice: 'no_thanks' });
  refusal.created_at = ago(400 * DAY);
  const k = received(C1);
  redeem(k);
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: k, sessionId: 's4' })).reason, 'refused');
  // A refusal shares nothing.
  assert.equal(db.rows('lg_contact_consents').length, 0);
});

test('Q04: active, pending and withdrawn permissions suppress the question', async () => {
  for (const status of ['active', 'pending', 'withdrawn']) {
    db.reset();
    seedBusiness();
    db.seed('lg_contact_consents', [{ id: `c-${status}`, customer_id: C1.id, location_id: IDS.location, email: C1.email, status, frequency: 'monthly', requested_at: ago(DAY) }]);
    const g = received(C1);
    redeem(g);
    const expected = status === 'withdrawn' ? 'withdrawn' : 'subscribed';
    assert.equal((await consent.getQ04Offer({ customer: C1, instance: g, sessionId: 's1' })).reason, expected, status);
  }
});

test('Q04: a guest link holder may be asked, nothing is stored about them; the sender is not an owner', async () => {
  const g = seedInstance({ is_gift: true, buyer_profile_id: BUYER.id, recipient_profile_id: null });
  redeem(g);
  const offer = await consent.getQ04Offer({ customer: null, instance: g, sessionId: 'guest' });
  assert.equal(offer.eligible, true);
  assert.equal(offer.identified, false);
  assert.equal(offer.prefill_email, null);
  assert.deepEqual(await consent.recordQ04Answer({ customer: null, instance: g, sessionId: 'guest', action: 'refused' }), { stored: false });
  assert.equal(db.rows('lg_question_events').length, 0);
});

test('Q04: without migration 268 the card is simply not offered', async () => {
  const g = received(C1);
  redeem(g);
  db.failNext.lg_contact_consents = { select: { code: '42P01', message: 'relation "lg_contact_consents" does not exist' } };
  assert.deepEqual(await consent.getQ04Offer({ customer: C1, instance: g, sessionId: 's1' }), { eligible: false, reason: 'unavailable' });
});

// ─── Consent lifecycle ──────────────────────────────────────────────────────

const ask = (customer, instance, extra = {}) => consent.requestConsentAfterRedemption({
  customer, accountEmailVerified: true, instance, sessionId: 's1', email: 'nieuw@example.com', frequency: 'monthly', consentAccepted: true, locale: 'nl', ...extra,
});

test('consent: needs the ticked checkbox, a valid frequency and email (no default)', async () => {
  const g = received(C1);
  redeem(g);
  assert.equal((await ask(C1, g, { consentAccepted: false })).error, 'consent_required');
  assert.equal((await ask(C1, g, { frequency: 'daily' })).error, 'invalid_frequency');
  assert.equal((await ask(C1, g, { email: 'nope' })).error, 'invalid_email');
  assert.equal(db.rows('lg_contact_consents').length, 0);
});

test('consent: a new address is pending until verified, idempotent, never visible to the business before (T12/T13)', async () => {
  const g = received(C1);
  redeem(g);
  const first = await ask(C1, g, { email: ' Nieuw@Example.com ' });
  assert.equal(first.status, 'pending');
  assert.equal(emails.length, 1);
  assert.equal(emails[0].name, 'sendLgContactConsentVerifyEmail');
  assert.equal(emails[0].args.businessName, 'Bistro Noor');
  const again = await ask(C1, g);
  assert.equal(again.status, 'pending');
  assert.equal(db.rows('lg_contact_consents').length, 1, 'one record per business + email');
  assert.equal(emails.length, 1, 'double click sends no second email');
  const row = db.rows('lg_contact_consents')[0];
  assert.equal(row.email, 'nieuw@example.com');
  assert.equal(row.frequency, 'monthly');
  assert.equal(row.consent_text_version, consent.CONSENT_TEXT_VERSION);
  assert.match(row.consent_text, /^Ja, ik ontvang graag nieuws, aanbiedingen en inspiratie van Bistro Noor\./);
  assert.equal(row.customer_id, C1.id);
  assert.notEqual(row.verify_token_hash, emails[0].args.verifyToken, 'only a hash is stored');
  assert.deepEqual((await consent.listActiveContacts(IDS.location)).items, []);

  // verification link
  const ok = await consent.confirmConsent(emails[0].args.verifyToken);
  assert.equal(ok.status, 'active');
  assert.equal((await consent.confirmConsent(emails[0].args.verifyToken)).already, true, 'repeat confirm is harmless');
  const contacts = (await consent.listActiveContacts(IDS.location)).items;
  assert.deepEqual(contacts.map((c) => [c.email, c.frequency]), [['nieuw@example.com', 'monthly']]);
  assert.deepEqual(db.rows('lg_contact_consent_events').map((e) => e.event), ['requested', 'confirmed']);
  assert.equal(await consent.confirmConsent('f'.repeat(64)).then((r) => r.error), 'invalid');
});

test('consent: the owner\'s verified account email is active at once, without an email', async () => {
  const g = received(C1);
  redeem(g);
  const r = await ask(C1, g, { email: 'ANNA@example.com' });
  assert.equal(r.status, 'active');
  assert.equal(emails.length, 0);
  assert.deepEqual(db.rows('lg_contact_consent_events').map((e) => e.event), ['requested', 'confirmed']);
  // not verified with Supabase -> pending + verification email
  const h = received(C2);
  redeem(h, { location: IDS.foreignLocation });
  assert.equal((await ask(C2, h, { email: C2.email, accountEmailVerified: false })).status, 'pending');
  assert.equal(emails.length, 1);
});

test('consent: a guest address always needs verification and is stored without a customer', async () => {
  const g = seedInstance({ is_gift: true, buyer_profile_id: BUYER.id, recipient_profile_id: null });
  redeem(g);
  const r = await ask(null, g, { email: 'gast@example.com' });
  assert.equal(r.status, 'pending');
  assert.equal(db.rows('lg_contact_consents')[0].customer_id, null);
});

test('consent: an expired verification link does not activate', async () => {
  const g = received(C1);
  redeem(g);
  await ask(C1, g);
  db.rows('lg_contact_consents')[0].verify_expires_at = ago(MIN);
  assert.equal((await consent.confirmConsent(emails[0].args.verifyToken)).error, 'expired');
  assert.deepEqual((await consent.listActiveContacts(IDS.location)).items, []);
});

test('consent: profile frequency change, withdrawal and re-subscribe (T15/T16)', async () => {
  const g = received(C1);
  redeem(g);
  await ask(C1, g, { email: C1.email });
  // a second business
  const h = received(C1);
  redeem(h, { location: IDS.foreignLocation });
  await ask(C1, h, { email: C1.email, sessionId: 's2' });

  const list = (await consent.listMyConsents(C1.id)).items;
  assert.equal(list.length, 2);
  const mine = list.find((c) => c.location_id === IDS.location);
  assert.equal(mine.business_name, 'Bistro Noor');

  assert.equal((await consent.changeMyFrequency(C1.id, mine.id, 'quarterly')).frequency, 'quarterly');
  assert.equal((await consent.changeMyFrequency(C2.id, mine.id, 'weekly')).error, 'not_found', 'only your own');
  assert.equal((await consent.listActiveContacts(IDS.location)).items[0].frequency, 'quarterly');

  await consent.withdrawMine(C1.id, mine.id);
  assert.deepEqual((await consent.listActiveContacts(IDS.location)).items, [], 'removed from the business at once');
  assert.equal((await consent.listActiveContacts(IDS.foreignLocation)).items.length, 1, 'other business unaffected');
  const events = db.rows('lg_contact_consent_events').filter((e) => e.consent_id === mine.id).map((e) => e.event);
  assert.deepEqual(events, ['requested', 'confirmed', 'frequency_changed', 'withdrawn']);

  // withdrawn suppresses Q04 at that business until the customer changes it themselves
  const k = received(C1);
  redeem(k);
  assert.equal((await consent.getQ04Offer({ customer: C1, instance: k, sessionId: 's5' })).reason, 'withdrawn');
  assert.equal((await consent.resubscribeMine({ customer: C1, accountEmailVerified: true, consentId: mine.id, frequency: 'weekly', consentAccepted: false })).error, 'consent_required');
  const back = await consent.resubscribeMine({ customer: C1, accountEmailVerified: true, consentId: mine.id, frequency: 'weekly', consentAccepted: true, locale: 'en' });
  assert.equal(back.status, 'active');
  assert.match(db.rows('lg_contact_consents').at(-1).consent_text, /^Yes, I would like to receive news/);
});

test('consent: the secure no-login unsubscribe link only affects that business', async () => {
  const g = received(C1);
  redeem(g);
  await ask(C1, g, { email: 'x@example.com', accountEmailVerified: false });
  await consent.confirmConsent(emails[0].args.verifyToken);
  const token = emails[0].args.unsubscribeToken;
  assert.deepEqual(await consent.getUnsubscribeInfo(token), { business_name: 'Bistro Noor', status: 'active' });
  assert.equal((await consent.unsubscribeByToken(token)).status, 'withdrawn');
  assert.equal((await consent.unsubscribeByToken(token)).status, 'withdrawn', 'repeat is harmless');
  assert.deepEqual((await consent.listActiveContacts(IDS.location)).items, []);
  assert.equal(db.rows('lg_contact_consent_events').filter((e) => e.event === 'withdrawn').length, 1);
  assert.equal((await consent.getUnsubscribeInfo('nope')).error, 'invalid');
});

test('consent: 24 months without activity expires; pending with a dead link expires; the job is idempotent', async () => {
  db.seed('lg_contact_consents', [
    { id: 'old', customer_id: C1.id, location_id: IDS.location, email: 'old@example.com', frequency: 'weekly', status: 'active', consent_text_version: 'v', last_activity_at: ago(25 * 31 * DAY), requested_at: ago(800 * DAY) },
    { id: 'fresh', customer_id: C2.id, location_id: IDS.location, email: 'fresh@example.com', frequency: 'weekly', status: 'active', consent_text_version: 'v', last_activity_at: ago(23 * 30 * DAY), requested_at: ago(700 * DAY) },
    { id: 'stale', customer_id: null, location_id: IDS.location, email: 'stale@example.com', frequency: 'monthly', status: 'pending', consent_text_version: 'v', verify_expires_at: ago(DAY), last_activity_at: ago(8 * DAY), requested_at: ago(8 * DAY) },
  ]);
  assert.deepEqual(await expireInactiveContactConsents(NOW), { expired: 2 });
  assert.deepEqual(await expireInactiveContactConsents(NOW), { expired: 0 });
  const status = Object.fromEntries(db.rows('lg_contact_consents').map((r) => [r.id, r.status]));
  assert.deepEqual(status, { old: 'expired', fresh: 'active', stale: 'expired' });
  const events = db.rows('lg_contact_consent_events');
  assert.deepEqual(events.map((e) => [e.consent_id, e.event, e.actor]).sort(), [['old', 'expired', 'system'], ['stale', 'expired', 'system']]);
  assert.deepEqual((await consent.listActiveContacts(IDS.location)).items.map((c) => c.email), ['fresh@example.com']);
});

test('consent record: lg_contact_consent_events is only ever inserted into', async () => {
  const g = received(C1);
  redeem(g);
  await ask(C1, g, { accountEmailVerified: false });
  await consent.confirmConsent(emails[0].args.verifyToken);
  const id = db.rows('lg_contact_consents')[0].id;
  await consent.changeMyFrequency(C1.id, id, 'weekly');
  await consent.withdrawMine(C1.id, id);
  await expireInactiveContactConsents(NOW);
  const eventOps = ops.filter((o) => o.table === 'lg_contact_consent_events').map((o) => o.op);
  assert.ok(eventOps.length >= 4);
  assert.ok(eventOps.every((op) => op === 'insert'));
});

test('no marketing email: only the verification email is ever sent by this feature', async () => {
  const g = received(C1);
  redeem(g);
  await ask(C1, g, { accountEmailVerified: false });
  await consent.confirmConsent(emails[0].args.verifyToken);
  await expireInactiveContactConsents(NOW);
  assert.deepEqual(emails.map((e) => e.name), ['sendLgContactConsentVerifyEmail']);
});

// ─── Klanten counting ───────────────────────────────────────────────────────

const range = (startIso, endIso) => ({ start: new Date(startIso), end: new Date(endIso) });
const P = range('2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z');

test('Klanten: one Gift = new, two distinct Gifts = returning, partial uses count once (T01/T02/T04)', async () => {
  const a1 = received(C1);
  redeem(a1, { at: '2026-11-05T10:00:00Z', verified: C1.id });
  redeem(a1, { at: '2026-11-06T10:00:00Z', verified: C1.id }); // partial again, same Gift
  let c = await customers.countCustomers(IDS.location, P);
  assert.deepEqual(c, { available: true, recognised: 1, new: 1, returning: 0 });

  const a2 = received(C1);
  redeem(a2, { at: '2026-11-20T10:00:00Z', verified: C1.id });
  c = await customers.countCustomers(IDS.location, P);
  assert.deepEqual(c, { available: true, recognised: 1, new: 0, returning: 1 });

  // T04: first Gift before the period, second within it
  const b1 = received(C2);
  redeem(b1, { at: '2026-10-01T10:00:00Z', verified: C2.id });
  const b2 = received(C2);
  redeem(b2, { at: '2026-11-10T10:00:00Z', verified: C2.id });
  c = await customers.countCustomers(IDS.location, P);
  assert.deepEqual(c, { available: true, recognised: 2, new: 0, returning: 2 });
});

test('Klanten: a later Gift after the period does not change it; anonymous and refunded do not count (T03/T07/T08)', async () => {
  const a1 = received(C1);
  redeem(a1, { at: '2026-11-05T10:00:00Z', verified: C1.id });
  const a2 = received(C1);
  redeem(a2, { at: '2026-12-03T10:00:00Z', verified: C1.id });
  redeem(received(C2), { at: '2026-11-07T10:00:00Z' }); // anonymous
  const refunded = received(C2, { status: 'refunded' });
  redeem(refunded, { at: '2026-11-08T10:00:00Z', verified: C2.id });
  assert.deepEqual(await customers.countCustomers(IDS.location, P), { available: true, recognised: 1, new: 1, returning: 0 });
});

test('Klanten: per business only (T10); verified empty is 0, missing schema is not available (T09)', async () => {
  const a1 = received(C1);
  redeem(a1, { at: '2026-11-05T10:00:00Z', verified: C1.id, location: IDS.foreignLocation });
  assert.deepEqual(await customers.countCustomers(IDS.location, P), { available: true, recognised: 0, new: 0, returning: 0 });
  assert.equal((await customers.countCustomers(IDS.foreignLocation, P)).recognised, 1);
  db.failNext.gift_redemptions = { select: { code: '42703', message: 'column gift_redemptions.verified_redeemer_profile_id does not exist' } };
  assert.deepEqual(await customers.countCustomers(IDS.location, P), { available: false });
});

test('Klanten: Europe/Amsterdam day boundaries (summer and winter time)', () => {
  assert.equal(customers.amsterdamMidnight('2026-12-10').toISOString(), '2026-12-09T23:00:00.000Z');
  assert.equal(customers.amsterdamMidnight('2026-07-01').toISOString(), '2026-06-30T22:00:00.000Z');
  assert.equal(customers.amsterdamMidnight('2026-03-29').toISOString(), '2026-03-28T23:00:00.000Z'); // DST starts that night
  const r = customers.periodRange('30d', new Date('2026-12-10T23:30:00Z')); // already 11 Dec in Amsterdam
  assert.equal(r.end.toISOString(), '2026-12-11T23:00:00.000Z');
  assert.equal(r.start.toISOString(), '2026-11-11T23:00:00.000Z');
  assert.equal(customers.periodRange('bogus').period, '30d');
});

async function seedFeedback(list) {
  db.seed('lg_return_feedback', list.map(([customer, wouldReturn, wouldGive, at = '2026-11-10T10:00:00Z'], i) => {
    const inst = received({ id: customer, email: `${customer}@x.nl` });
    return { id: `fb-${i}-${customer}`, customer_id: customer, location_id: IDS.location, gift_instance_id: inst.id, would_return: wouldReturn, would_give: wouldGive, answer: wouldReturn || wouldGive ? 'positive' : 'maybe', created_at: at };
  }));
}

test('Klanten Q03: under 10 respondents is neutral with no numbers', async () => {
  await seedFeedback(Array.from({ length: 9 }, (_, i) => [`p${i}`, true, false]));
  assert.deepEqual(await customers.summariseFeedback(IDS.location, P), { status: 'insufficient' });
});

test('Klanten Q03: a count shows only when it and its complement are >= 5; latest answer per customer', async () => {
  // 10 respondents: would_return 6 (complement 4 -> hidden), would_give 5 (complement 5 -> shown)
  await seedFeedback(Array.from({ length: 10 }, (_, i) => [`p${i}`, i < 6, i < 5]));
  assert.deepEqual(await customers.summariseFeedback(IDS.location, P), { status: 'ok', respondents: 10, metrics: [{ key: 'would_give', count: 5 }] });
  // p9 changes their mind later: would_return 7, would_give 6 -> complements 3 and 4: neither safe -> neutral
  await seedFeedback([['p9', true, true, '2026-11-20T10:00:00Z']]);
  assert.deepEqual(await customers.summariseFeedback(IDS.location, P), { status: 'insufficient' });
});

test('Klanten Q03: without migration 268 it is neutral', async () => {
  db.failNext.lg_return_feedback = { select: { code: '42P01', message: 'relation "lg_return_feedback" does not exist' } };
  assert.deepEqual(await customers.summariseFeedback(IDS.location, P), { status: 'insufficient' });
});

// ─── Klanten role gate ──────────────────────────────────────────────────────

function call(partner, locationId = IDS.location) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200, headers: {},
      status(c) { this.statusCode = c; return this; },
      set(k, v) { this.headers[k] = v; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; },
    };
    getCustomers({ partner, params: { locationId }, query: { period: '30d' } }, res, reject);
  });
}

test('Klanten access: owners and managers only, never another business (T17)', async () => {
  db.seed('lg_contact_consents', [
    { id: 'a', location_id: IDS.location, email: 'act@example.com', frequency: 'weekly', status: 'active', confirmed_at: ago(DAY) },
    { id: 'p', location_id: IDS.location, email: 'pend@example.com', frequency: 'weekly', status: 'pending' },
    { id: 'w', location_id: IDS.location, email: 'gone@example.com', frequency: 'weekly', status: 'withdrawn' },
  ]);
  const owner = await call({ partnerId: IDS.partner, role: 'owner' });
  assert.equal(owner.status, 200);
  assert.deepEqual(owner.body.contacts.items.map((c) => c.email), ['act@example.com']);
  assert.equal(owner.body.counts.available, true);
  assert.equal(owner.body.feedback.status, 'insufficient');
  assert.equal((await call({ partnerId: IDS.partner, role: 'manager' })).status, 200);
  assert.equal((await call({ partnerId: IDS.partner, role: 'staff', permissions: ['finance', 'lg_redeem_staff'] })).status, 403);
  assert.equal((await call({ partnerId: 'partner-b', role: 'owner' })).status, 404, 'business B cannot read A');
});

// ─── Customer routes ────────────────────────────────────────────────────────

const ctl = await import('../controllers/lg.contactConsent.controller.js');
function run(handler, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, headers: {},
      status(c) { this.statusCode = c; return this; },
      set(k, v) { this.headers[k] = v; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; },
    };
    handler({ headers: {}, cookies: {}, body: {}, query: {}, ...req }, res);
  });
}

test('route: the owner\'s device confirms -> stamped + Q04 offered; a second call stamps nothing new', async () => {
  const g = received(C1, { id: '44444444-4444-4444-8444-444444444444' });
  redeem(g);
  const req = { params: { instanceId: g.id }, customer: { customerId: C1.id, email: C1.email }, body: { session_id: 's1' } };
  const first = await run(ctl.postMyRedemptionConfirmed, req);
  assert.equal(first.status, 200);
  assert.equal(first.body.verified, true);
  assert.equal(first.body.q04.eligible, true);
  const second = await run(ctl.postMyRedemptionConfirmed, req);
  assert.equal(second.body.verified, false);
  assert.equal(second.body.q04.eligible, false);
  // another customer cannot reach this Gift
  assert.equal((await run(ctl.postMyRedemptionConfirmed, { ...req, customer: { customerId: C2.id, email: C2.email } })).status, 404);
});

test('route: through the Gift link a guest is asked but never stamped; the sender is refused', async () => {
  const g = seedInstance({ is_gift: true, buyer_profile_id: BUYER.id, recipient_profile_id: null, recipient_email: C1.email });
  redeem(g);
  const guest = await run(ctl.postRevealRedemptionConfirmed, { params: { secure_token: g.secure_token + 'x'.repeat(10) } });
  assert.equal(guest.status, 404);
  const ok = await run(ctl.postRevealRedemptionConfirmed, { params: { secure_token: g.secure_token.padEnd(16, '0') } });
  assert.equal(ok.status, 404, 'unknown token');
  db.rows('gift_instances').find((r) => r.id === g.id).secure_token = 's'.repeat(64);
  const asGuest = await run(ctl.postRevealRedemptionConfirmed, { params: { secure_token: 's'.repeat(64) } });
  assert.equal(asGuest.status, 200);
  assert.equal(asGuest.body.verified, false);
  assert.equal(asGuest.body.q04.eligible, true);
  assert.equal(db.rows('gift_redemptions')[0].verified_redeemer_profile_id, undefined);

  db.client.auth.getUser = async () => ({ data: { user: { id: BUYER.id, email: BUYER.email } }, error: null });
  const sender = await run(ctl.postRevealRedemptionConfirmed, { params: { secure_token: 's'.repeat(64) }, headers: { authorization: 'Bearer stub' } });
  assert.equal(sender.status, 403);
  delete db.client.auth.getUser;
});
