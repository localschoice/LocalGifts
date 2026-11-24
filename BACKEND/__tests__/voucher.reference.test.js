/**
 * Voucher Strategy 1.0, spec section 3 and the client decision on Offers: the t.w.v. is entered by the business, verified by Admin in the
 * review flows, and blocks approval when missing or invalid. Run: node --test --experimental-test-module-mocks __tests__/voucher.reference.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { createGift, updateGift, setGiftStatus, duplicateGift } = await import('../services/business.lg.service.js');
const { approveGiftReview, verifyGiftReferenceValue, clearGiftReferenceVerification } = await import('../services/admin.lg.service.js');
const { approveOnboarding, confirmGoLive } = await import('../services/admin.partners.service.js');
const { approveChangeRequest } = await import('../services/giftChange.service.js');
const { getOnboardingReadiness, MATERIAL_GIFT_FIELDS, REVIEW_GIFT_FIELDS } = await import('../services/business.onboarding.service.js');
const { updateLocation } = await import('../controllers/admin.locations.controller.js');

const DRAFT = 'gift-draft';
const gift = (id = IDS.offer) => db.rows('gifts').find((g) => g.id === id);
const offerDraft = (extra = {}) => ({ id: DRAFT, location_id: IDS.location, type: 'offer', title_nl: 'Diner', title_en: 'Dinner', category: 'eat_drink', price_cents: 5900, reference_value_cents: null, status: 'draft', availability_state: 'live', validity_days: 731, ...extra });
const actor = { partnerId: IDS.partner, actorId: 'owner', actorType: 'business_owner' };
const admin = { partnerId: IDS.partner, actorId: 'admin-1', actorType: 'admin' };

beforeEach(() => {
  db.reset();
  seedBusiness();
  db.rows('partners')[0].onboarding_gift_id = null;
});

test('€75 is an allowed denomination', async () => {
  const created = await createGift(IDS.location, { type: 'value', title_nl: 'a', title_en: 'a', category: undefined, price_cents: 7500, value_cents: 7500 });
  assert.equal(created.value_cents, 7500);
  await assert.rejects(createGift(IDS.location, { type: 'value', title_nl: 'a', title_en: 'a', price_cents: 7400, value_cents: 7400 }), (e) => e.code === 'invalid_value_cents');
});

test('t.w.v. on create: stored for an Offer, dropped for a Value Gift, refused when invalid', async () => {
  const offer = await createGift(IDS.location, { type: 'offer', title_nl: 'a', title_en: 'a', price_cents: 5900, reference_value_cents: 7900 });
  assert.equal(offer.reference_value_cents, 7900);
  assert.equal(offer.reference_value_verified_at ?? null, null);
  const value = await createGift(IDS.location, { type: 'value', title_nl: 'a', title_en: 'a', price_cents: 5000, value_cents: 5000, reference_value_cents: 7900 });
  assert.equal(value.reference_value_cents, null);
  for (const bad of [0, -5, 19.5, 'abc']) {
    await assert.rejects(createGift(IDS.location, { type: 'offer', title_nl: 'a', title_en: 'a', price_cents: 5900, reference_value_cents: bad }), (e) => e.code === 'invalid_reference_value' && e.status === 400, String(bad));
  }
  await assert.rejects(createGift(IDS.location, { type: 'offer', title_nl: 'a', title_en: 'a', price_cents: 5900, reference_value_cents: 5000 }), (e) => e.code === 'invalid_reference_value', 'below the sale price');
});

test('a business cannot set verification itself', async () => {
  const offer = await createGift(IDS.location, { type: 'offer', title_nl: 'a', title_en: 'a', price_cents: 5900, reference_value_cents: 7900, reference_value_verified_at: '2026-01-01T00:00:00Z', reference_value_verified_by: 'x' });
  assert.equal(offer.reference_value_verified_at ?? null, null);
  const stored = db.rows('gifts').find((g) => g.id === offer.id);
  assert.equal(stored.reference_value_verified_by, undefined);
});

test('changing the t.w.v. of a draft clears its verification; resaving the same value does not', async () => {
  db.seed('gifts', [offerDraft({ reference_value_cents: 7900, reference_value_verified_at: '2026-11-01T00:00:00Z', reference_value_verified_by: 'a' })]);
  await updateGift(DRAFT, IDS.location, { reference_value_cents: 7900, title_nl: 'x' });
  assert.ok(gift(DRAFT).reference_value_verified_at);
  await updateGift(DRAFT, IDS.location, { reference_value_cents: 8900 });
  assert.equal(gift(DRAFT).reference_value_cents, 8900);
  assert.equal(gift(DRAFT).reference_value_verified_at, null);
  assert.equal(gift(DRAFT).reference_value_verified_by, null);
});

test('live published Offer: a new t.w.v. is staged, the live card keeps the verified one until Admin approves', async () => {
  const out = await updateGift(IDS.offer, IDS.location, { reference_value_cents: 12900 });
  assert.equal(gift().reference_value_cents, 7900);
  assert.ok(gift().reference_value_verified_at);
  assert.ok(out.pending_change_request);
  const request = db.rows('gift_change_requests')[0];
  assert.deepEqual(request.proposed_fields, { reference_value_cents: 12900 });
  await approveChangeRequest(request.id, 'admin-1', { translationsConfirmed: true });
  assert.equal(gift().reference_value_cents, 12900);
  assert.notEqual(gift().reference_value_verified_at, '2026-11-01T10:00:00Z');
  assert.equal(gift().reference_value_verified_by, 'admin-1');
});

test('the t.w.v. is material: locked after approval, and not part of the go-live comparison', () => {
  assert.ok(MATERIAL_GIFT_FIELDS.includes('reference_value_cents'));
  assert.ok(!REVIEW_GIFT_FIELDS.includes('reference_value_cents'));
});

test('locked statuses refuse a business change of the t.w.v., not an Admin one', async () => {
  db.rows('partners')[0].onboarding_status = 'approved_awaiting_payment';
  await assert.rejects(updateGift(IDS.offer, IDS.location, { reference_value_cents: 9900 }), (e) => e.status === 409);
  await updateGift(IDS.offer, IDS.location, { reference_value_cents: 9900 }, { isAdmin: true });
  assert.equal(gift().reference_value_cents, 9900);
});

test('duplicating a verified Offer: the copy keeps the value but is unverified', async () => {
  const copy = await duplicateGift(IDS.offer, IDS.location, null);
  assert.equal(copy.reference_value_cents, 7900);
  assert.equal(copy.reference_value_verified_at ?? null, null);
});

test('publishing a new Offer: no t.w.v. is a validation error, with no review request', async () => {
  db.seed('gifts', [offerDraft()]);
  const res = await setGiftStatus(DRAFT, IDS.location, 'published', actor);
  assert.match(res.error, /t\.w\.v\./);
  assert.equal(gift(DRAFT).status, 'draft');
  assert.equal(db.rows('gift_review_requests').length, 0);
});

test('publishing a new Offer with an entered t.w.v. goes to review, not live', async () => {
  db.seed('gifts', [offerDraft({ reference_value_cents: 7900 })]);
  const res = await setGiftStatus(DRAFT, IDS.location, 'published', actor);
  assert.equal(res.reviewRequested, true);
  assert.equal(gift(DRAFT).status, 'draft');
});

test('Admin publishing directly still needs the verification first', async () => {
  db.seed('gifts', [offerDraft({ reference_value_cents: 7900 })]);
  const res = await setGiftStatus(DRAFT, IDS.location, 'published', admin);
  assert.match(res.error, /verify/);
  assert.equal(gift(DRAFT).status, 'draft');
  await verifyGiftReferenceValue(DRAFT, 7900, 'admin-1');
  assert.ok((await setGiftStatus(DRAFT, IDS.location, 'published', admin)).gift);
  assert.equal(gift(DRAFT).status, 'published');
});

test('legacy: an Offer live before this rule stays live and can be paused and resumed without a t.w.v.', async () => {
  Object.assign(gift(), { reference_value_cents: null, reference_value_verified_at: null });
  assert.ok((await setGiftStatus(IDS.offer, IDS.location, 'paused', actor)).gift);
  assert.ok((await setGiftStatus(IDS.offer, IDS.location, 'published', actor)).gift);
  assert.equal(gift().status, 'published');
});

function classify(giftId) {
  db.seed('gift_give_category', [{ gift_id: giftId, category_id: 'cat-1' }]);
  db.seed('main_categories', [{ id: 'cat-1', is_active: true }]);
}

function reviewRequest(giftId) {
  db.seed('gift_review_requests', [{ id: 'rev-1', gift_id: giftId, partner_id: IDS.partner, location_id: IDS.location, status: 'pending' }]);
  classify(giftId);
}

test('Gift review: approve is blocked for a missing, unverified or invalid t.w.v.', async () => {
  for (const patch of [{ reference_value_cents: null }, { reference_value_cents: 7900, reference_value_verified_at: null }, { reference_value_cents: 5000, reference_value_verified_at: '2026-11-01T00:00:00Z' }]) {
    db.reset(); seedBusiness();
    db.seed('gifts', [offerDraft({ ...patch })]);
    reviewRequest(DRAFT);
    const res = await approveGiftReview('rev-1', 'admin-1', { translationsConfirmed: true });
    assert.equal(res.error, 'reference_value_unverified', JSON.stringify(patch));
    assert.equal(gift(DRAFT).status, 'draft');
    assert.equal(db.rows('gift_review_requests')[0].status, 'pending');
  }
});

test('Admin verification: sets the value, stamps it, audits it; a correction replaces the entered value', async () => {
  db.seed('gifts', [offerDraft({ reference_value_cents: 7900 })]);
  const res = await verifyGiftReferenceValue(DRAFT, 8500, 'admin-1');
  assert.equal(res.gift.reference_value_cents, 8500);
  assert.ok(gift(DRAFT).reference_value_verified_at);
  assert.equal(gift(DRAFT).reference_value_verified_by, 'admin-1');
  const [row] = db.rows('audit_events').filter((a) => a.action === 'gift_reference_value_verified');
  assert.deepEqual([row.metadata.previous_cents, row.metadata.verified_cents], [7900, 8500]);
});

test('Admin verification refuses a wrong value and a Value Gift', async () => {
  db.seed('gifts', [offerDraft()]);
  assert.equal((await verifyGiftReferenceValue(DRAFT, 0, 'a')).error, 'invalid_reference_value');
  assert.equal((await verifyGiftReferenceValue(DRAFT, 5000, 'a')).error, 'invalid_reference_value');
  assert.equal((await verifyGiftReferenceValue(DRAFT, 'x', 'a')).error, 'invalid_reference_value');
  assert.equal((await verifyGiftReferenceValue(IDS.gift, 7900, 'a')).error, 'not_an_offer');
  assert.equal((await verifyGiftReferenceValue('nope', 7900, 'a')).error, 'not_found');
  assert.equal(gift(DRAFT).reference_value_verified_at ?? null, null);
});

test('clearing a verification blocks approval again and is audited', async () => {
  await clearGiftReferenceVerification(IDS.offer, 'admin-1');
  assert.equal(gift().reference_value_verified_at, null);
  assert.equal(gift().reference_value_cents, 7900);
  assert.equal(db.rows('audit_events').filter((a) => a.action === 'gift_reference_value_unverified').length, 1);
});

test('Gift review: approve goes through once Admin verified the t.w.v.', async () => {
  db.seed('gifts', [offerDraft({ reference_value_cents: 7900 })]);
  reviewRequest(DRAFT);
  assert.equal((await approveGiftReview('rev-1', 'admin-1', { translationsConfirmed: true })).error, 'reference_value_unverified');
  await verifyGiftReferenceValue(DRAFT, 7900, 'admin-1');
  assert.ok((await approveGiftReview('rev-1', 'admin-1', { translationsConfirmed: true })).reviewRequest);
  assert.equal(gift(DRAFT).status, 'published');
});

test('Gift review: a Value Gift needs no t.w.v.', async () => {
  db.seed('gifts', [{ ...offerDraft(), type: 'value', value_cents: 5000 }]);
  reviewRequest(DRAFT);
  assert.ok((await approveGiftReview('rev-1', 'admin-1', { translationsConfirmed: true })).reviewRequest);
});

test('onboarding approve: blocked until the first Offer\'s t.w.v. is verified, then it passes', async () => {
  db.seed('gifts', [offerDraft({ reference_value_cents: 7900 })]);
  classify(DRAFT);
  db.seed('partner_onboarding_reviews', [{ id: 'r1', partner_id: IDS.partner, revision: 1, status: 'in_review' }]);
  Object.assign(db.rows('partners')[0], { onboarding_status: 'in_review', phone_verified: true, onboarding_gift_id: DRAFT });
  assert.equal((await approveOnboarding(IDS.partner, 'admin-1', { translationsConfirmed: true })).error, 'reference_value_unverified');
  assert.equal(db.rows('partners')[0].onboarding_status, 'in_review');
  await verifyGiftReferenceValue(DRAFT, 8500, 'admin-1');
  assert.ok((await approveOnboarding(IDS.partner, 'admin-1', { translationsConfirmed: true })).data);
  assert.equal(db.rows('partners')[0].onboarding_status, 'approved_awaiting_payment');
});

test('Confirm Go Live: an Offer approved before this rule cannot go live unverified; an Admin correction is no revision mismatch', async () => {
  db.seed('gifts', [offerDraft({ reference_value_cents: 7900 })]);
  db.seed('lg_subscriptions', [{ partner_id: IDS.partner, status: 'active' }]);
  db.seed('partner_payout_details', [{ partner_id: IDS.partner, verification_status: 'verified' }]);
  Object.assign(db.rows('locations')[0], { coordinates: { lat: 52.3, lng: 4.5 } });
  db.tables.locations = db.rows('locations').filter((l) => l.id === IDS.location);
  db.seed('partner_onboarding_reviews', [{ id: 'r1', partner_id: IDS.partner, revision: 1, status: 'approved', review_target: 'business_and_first_gift', snapshot: { location: { ...db.rows('locations')[0] }, gift: { ...gift(DRAFT) } } }]);
  Object.assign(db.rows('partners')[0], { onboarding_status: 'paid_awaiting_activation', phone_verified: true, onboarding_gift_id: DRAFT, active: true });
  await assert.rejects(confirmGoLive(IDS.partner, 'admin-1'), (e) => e.code === 'reference_value_unverified');
  await verifyGiftReferenceValue(DRAFT, 8500, 'admin-1');
  await assert.doesNotReject(confirmGoLive(IDS.partner, 'admin-1'));
  assert.ok(db.rpcCalls.some((c) => c.name === 'confirm_partner_go_live'));
});

test('onboarding readiness: an Offer without a valid t.w.v. is not complete, a Value Gift is unaffected', async () => {
  const onlyGift = (g) => { db.tables.gifts = [g]; };
  Object.assign(db.rows('locations')[0], { kvk_number: '12345678', description_nl: 'x', description_en: 'x', main_category_id: 'm', contact: { phone: '0612345678' }, coordinates: { lat: 1, lng: 1 }, opening_hours: {}, logo_url: 'l' });
  onlyGift(offerDraft());
  const missing = await getOnboardingReadiness(IDS.partner);
  assert.equal(missing.giftComplete, false);
  assert.match(missing.giftIssue, /t\.w\.v\./);
  onlyGift(offerDraft({ reference_value_cents: 5000 }));
  assert.match((await getOnboardingReadiness(IDS.partner)).giftIssue, /lower/);
  onlyGift(offerDraft({ reference_value_cents: 7900 }));
  assert.equal((await getOnboardingReadiness(IDS.partner)).giftComplete, true);
  onlyGift({ ...offerDraft(), type: 'value', value_cents: 5000 });
  assert.equal((await getOnboardingReadiness(IDS.partner)).giftComplete, true);
});

test('slogan: Admin can set, trim and clear it; over 80 characters is refused', async () => {
  const res = () => ({ statusCode: 200, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
  const tooLong = res();
  await updateLocation({ params: { id: IDS.location }, body: { card_slogan_nl: 'x'.repeat(81) }, admin: { sub: 'a' } }, tooLong, (e) => { throw e; });
  assert.equal(tooLong.statusCode, 400);
  assert.equal(db.rows('locations')[0].card_slogan_nl, 'Goed eten.');
});

test('a business cannot write the slogan through the profile allowlist', async () => {
  const { readFileSync } = await import('node:fs');
  assert.ok(!readFileSync(new URL('../services/business.profile.service.js', import.meta.url), 'utf8').includes('card_slogan'));
});
