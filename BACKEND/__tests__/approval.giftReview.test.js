/**
 * Client rule and W05 ("approved edits cannot bypass review"), Gift side: what customers see of an approved Gift stays as approved until Admin
 * accepts. Mollie and email are mocked. Run: node --test --experimental-test-module-mocks __tests__/approval.giftReview.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db, IDS, seedBusiness } from './helpers/voucherHarness.js';

const { updateGift, setGiftStatus } = await import('../services/business.lg.service.js');
const { approveChangeRequest, rejectChangeRequest, requestChangeUpdates, getActiveChangeRequestsForGifts } = await import('../services/giftChange.service.js');
const { MATERIAL_GIFT_FIELDS, REVIEW_GIFT_FIELDS, REVIEWED_GIFT_FIELDS } = await import('../services/business.onboarding.service.js');

const gift = (id = IDS.gift) => db.rows('gifts').find((g) => g.id === id);
const requests = () => db.rows('gift_change_requests');
const active = (id = IDS.gift) => requests().find((r) => r.gift_id === id && ['pending', 'changes_requested'].includes(r.status)) ?? null;
const owner = { partnerId: IDS.partner, actorId: 'owner', actorType: 'business_owner' };
const save = (body, id = IDS.gift) => updateGift(id, IDS.location, body);

beforeEach(() => { db.reset(); seedBusiness(); });

test('title, type, description, images and inclusions of a published Gift wait for Admin', async () => {
  const before = { ...gift() };
  const out = await save({ title_nl: 'Nieuw', title_en: 'New', description_nl: 'Tekst', description_en: 'Text', images: ['https://stub.invalid/new.jpg'], inclusions: ['Koffie'], type: 'offer' });
  assert.equal(out.title_nl, before.title_nl, 'the response is still the live Gift');
  assert.ok(out.pending_change_request);
  assert.deepEqual(Object.keys(active().proposed_fields).sort(), ['description_en', 'description_nl', 'image_url', 'images', 'inclusions', 'title_en', 'title_nl', 'type']);
  assert.equal(active().proposed_fields.image_url, 'https://stub.invalid/new.jpg', 'the legacy image follows images[0]');
  assert.equal(gift().title_nl, before.title_nl);
  assert.equal(gift().type, 'value');
  assert.equal(gift().image_url, before.image_url);
  assert.equal(active().previous_fields.title_nl, before.title_nl);

  await approveChangeRequest(active().id, 'admin-1', { translationsConfirmed: true });
  assert.equal(gift().title_nl, 'Nieuw');
  assert.equal(gift().type, 'offer');
  assert.deepEqual(gift().inclusions, ['Koffie']);
});

test('what a buyer pays for a flexible Gift is reviewed too', async () => {
  await save({ is_flexible_value: true, flexible_markup_cents: 300 });
  assert.equal(gift().flexible_markup_cents, undefined);
  assert.deepEqual(Object.keys(active().proposed_fields).sort(), ['flexible_markup_cents', 'is_flexible_value']);
});

test('the subcategory moves with the category instead of changing on its own', async () => {
  gift().category_label_id = 'label-old';
  await save({ category: 'experiences' });
  assert.equal(gift().category, 'eat_drink');
  assert.equal(gift().category_label_id, 'label-old');
  assert.equal(active().proposed_fields.category_label_id, null);
});

test('rejecting leaves the Gift as it was', async () => {
  await save({ title_nl: 'Nieuw' });
  await rejectChangeRequest(active().id, 'admin-1', 'Nee');
  assert.equal(gift().title_nl, 'Tegoed');
  assert.equal(requests()[0].status, 'rejected');
});

test('stock, sort order and Together stay instant, next to a staged field', async () => {
  await save({ quantity_limit: 5, sort_order: 2, together_eligible: 'yes', title_nl: 'Nieuw' });
  assert.equal(gift().quantity_limit, 5);
  assert.equal(gift().sort_order, 2);
  assert.equal(gift().together_eligible, 'yes');
  assert.equal(gift().title_nl, 'Tegoed');
  assert.deepEqual(Object.keys(active().proposed_fields), ['title_nl']);
});

test('the pause bypass is closed: edit while paused, resume, customers still get the approved Gift', async () => {
  await setGiftStatus(IDS.gift, IDS.location, 'paused', owner);
  await save({ title_nl: 'Stiekem', price_cents: 1 });
  assert.equal(gift().title_nl, 'Tegoed');
  assert.equal(gift().price_cents, 5000);
  assert.ok(active());

  const resumed = await setGiftStatus(IDS.gift, IDS.location, 'published', owner);
  assert.equal(resumed.gift.status, 'published');
  assert.equal(gift().title_nl, 'Tegoed');
  assert.equal(gift().price_cents, 5000);

  await approveChangeRequest(active().id, 'admin-1', { translationsConfirmed: true });
  assert.equal(gift().title_nl, 'Stiekem');
});

test('a draft is not public yet and edits write straight through, also on a live business', async () => {
  db.seed('gifts', [{ id: 'draft-1', location_id: IDS.location, type: 'value', title_nl: 'Concept', status: 'draft', price_cents: 5000, value_cents: 5000 }]);
  await save({ title_nl: 'Beter', description_nl: 'Tekst' }, 'draft-1');
  assert.equal(gift('draft-1').title_nl, 'Beter');
  assert.equal(requests().length, 0);
});

test('a business that is not live yet writes straight through', async () => {
  db.rows('partners')[0].onboarding_status = 'draft';
  await save({ title_nl: 'Nieuw' });
  assert.equal(gift().title_nl, 'Nieuw');
  assert.equal(requests().length, 0);
});

test('an Admin edit never waits for Admin', async () => {
  const out = await updateGift(IDS.gift, IDS.location, { title_nl: 'Door Admin', price_cents: 6000 }, { isAdmin: true });
  assert.equal(gift().title_nl, 'Door Admin');
  assert.equal(gift().price_cents, 6000);
  assert.equal(requests().length, 0);
  assert.equal(out.pending_change_request, null);
});

test('re-saving the wizard unchanged opens nothing', async () => {
  gift().inclusions = ['Koffie'];
  gift().images = ['https://stub.invalid/gift.jpg'];
  await save({ title_nl: 'Tegoed', title_en: 'Credit', images: ['https://stub.invalid/gift.jpg'], inclusions: ['Koffie'], description_nl: '', price_cents: 5000 });
  assert.equal(requests().length, 0);
});

test('a wizard filled from the request takes a field back; a stale one does not', async () => {
  await save({ title_nl: 'Nieuw', title_en: 'New' });
  const { id } = active();
  await save({ title_nl: 'Tegoed', title_en: 'New' });
  assert.equal(active().proposed_fields.title_nl, 'Nieuw', 'no id: this form did not know about the request');

  await save({ title_nl: 'Tegoed', title_en: 'New', pending_change_id: id });
  assert.deepEqual(Object.keys(active().proposed_fields), ['title_en']);

  await save({ title_nl: 'Tegoed', title_en: 'Credit', pending_change_id: id });
  assert.equal(active(), null);
  assert.equal(requests()[0].decision_note, 'Withdrawn by the business');
  assert.equal(db.rows('audit_events').some((a) => a.action === 'gift_change_withdrawn'), true);
});

test('two saves merging into one open request at the same moment: neither is lost', async () => {
  await save({ title_nl: 'Nieuw' });
  await Promise.all([save({ title_en: 'New' }), save({ description_nl: 'Tekst' })]);
  assert.equal(requests().length, 1);
  assert.deepEqual(Object.keys(active().proposed_fields).sort(), ['description_nl', 'title_en', 'title_nl']);
});

test('a request Admin sent back reopens on a real edit only', async () => {
  await save({ title_nl: 'Nieuw' });
  const { id } = active();
  await requestChangeUpdates(id, 'admin-1', 'Te lang');
  await save({ title_nl: 'Nieuw', pending_change_id: id });
  assert.equal(active().status, 'changes_requested');
  await save({ title_nl: 'Korter', pending_change_id: id });
  assert.equal(active().status, 'pending');
  assert.equal(active().decision_note, null);
});

test('approve is refused when the request changed after Admin opened it', async () => {
  await save({ title_nl: 'Gezien' });
  const { id } = active();
  const seen = '2026-01-01T00:00:00.000Z';
  await assert.rejects(approveChangeRequest(id, 'admin-1', { expectedUpdatedAt: seen }), (e) => e.code === 'request_changed' && e.status === 409);
  assert.equal(gift().title_nl, 'Tegoed');
});

test('a failed write leaves the request open instead of approved with nothing applied', async () => {
  await save({ title_nl: 'Nieuw' });
  const { id } = active();
  db.failNext.gifts = { update: { code: 'XX000', message: 'boom' } };
  await assert.rejects(approveChangeRequest(id, 'admin-1', { translationsConfirmed: true }), (e) => e.code === 'XX000');
  assert.equal(active().status, 'pending');
  await approveChangeRequest(id, 'admin-1', { translationsConfirmed: true });
  assert.equal(gift().title_nl, 'Nieuw');
});

test('each Gift keeps its own open request, so the merchant can see them all', async () => {
  await save({ title_nl: 'Een' }, IDS.gift);
  await save({ title_nl: 'Twee' }, IDS.offer);
  const map = await getActiveChangeRequestsForGifts([IDS.gift, IDS.offer, 'other']);
  assert.equal(map[IDS.gift].proposed_fields.title_nl, 'Een');
  assert.equal(map[IDS.offer].proposed_fields.title_nl, 'Twee');
  assert.equal(map.other, undefined);
  assert.deepEqual(await getActiveChangeRequestsForGifts([]), {});
});

test('a t.w.v. approved along with a title is still verified by that approval', async () => {
  await save({ reference_value_cents: 8900, title_nl: 'Diner' }, IDS.offer);
  assert.equal(gift(IDS.offer).reference_value_cents, 7900);
  await approveChangeRequest(active(IDS.offer).id, 'admin-1', { translationsConfirmed: true });
  assert.equal(gift(IDS.offer).reference_value_cents, 8900);
  assert.ok(gift(IDS.offer).reference_value_verified_at);
});

test('Gift review escalation: a pending description is no reason, a pending address still is', async () => {
  db.rows('partners')[0].verification_verified_at = new Date().toISOString();
  db.seed('gifts', [{ id: 'later', location_id: IDS.location, type: 'value', title_nl: 'a', title_en: 'a', description_nl: 'a', description_en: 'a', category: 'eat_drink', price_cents: 5000, value_cents: 5000, validity_days: 731, status: 'draft', image_url: 'https://stub.invalid/x.jpg', offer_conditions_nl: 'a', offer_conditions_en: 'a' }]);
  const pending = { id: 'pcr-1', location_id: IDS.location, partner_id: IDS.partner, status: 'pending', proposed_fields: { description_nl: 'x' }, previous_fields: {} };
  db.seed('location_profile_change_requests', [pending]);
  const first = await setGiftStatus('later', IDS.location, 'published', owner);
  assert.equal(first.reviewRequest.escalation_reason, null);

  pending.proposed_fields = { description_nl: 'x', address: 'Elders 1' };
  const second = await setGiftStatus('later', IDS.location, 'published', owner);
  assert.equal(second.reviewRequest.escalation_reason, 'material_change_pending');
});

test('the pre-live lists stay as they were, so go-live is not touched', () => {
  assert.deepEqual(MATERIAL_GIFT_FIELDS, ['category', 'price_cents', 'value_cents', 'reference_value_cents', 'offer_conditions_nl', 'offer_conditions_en', 'validity_days', 'end_date']);
  assert.equal(REVIEW_GIFT_FIELDS.includes('title_nl'), false);
  assert.ok(MATERIAL_GIFT_FIELDS.every((f) => REVIEWED_GIFT_FIELDS.includes(f)));
});
