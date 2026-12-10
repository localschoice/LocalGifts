/**
 * Haarlem pilot "Voor jou" (migration 268): Q01-Q03 caps and cooldowns, Q03 answer rules (once per issued Gift, exclusive Maybe /
 * Prefer new, latest answer per business), the bounded matching tie-break, and "migration not applied" tolerance.
 * Run: node --test --experimental-test-module-mocks __tests__/voorJou.questions.test.js
 */
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from './helpers/voucherHarness.js';

const Q = await import('../services/lg.questions.service.js');
const V = await import('../services/lg.voorJou.service.js');

const ME = 'cust-me';
const NOW = new Date('2026-12-10T12:00:00Z');
const daysAgo = (d) => new Date(NOW.getTime() - d * 86400000).toISOString();
const ev = (o) => ({ id: `e-${Math.random()}`, proactive: true, location_id: null, gift_instance_id: null, created_at: daysAgo(0), ...o });
const code = async (fn) => { try { await fn(); return 'ok'; } catch (e) { return e.code; } };

beforeEach(() => {
  db.reset();
  db.seed('profiles', [{ id: ME }]);
  db.seed('locations', [{ id: 'loc-a', name: 'Soulfood Originals' }, { id: 'loc-b', name: 'Bistro Noor' }]);
  db.seed('gift_instances', [{ id: 'gi-1', location_id: 'loc-a', status: 'redeemed' }, { id: 'gi-2', location_id: 'loc-b', status: 'partially_redeemed' }, { id: 'gi-3', location_id: 'loc-a', status: 'refunded' }]);
});

const redeem = (o) => db.seed('gift_redemptions', [{ id: `r-${Math.random()}`, result: 'success', verified_redeemer_profile_id: ME, redeemed_at: daysAgo(1), ...o }]);

// ─── Caps ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test('one proactive question per session: a second question is not shown in the same session, the same one may be seen again', () => {
  const events = [ev({ question_id: 'Q01', event: 'shown', session_id: 'sess-aaaaaaaa' })];
  assert.deepEqual(Q.pickProactiveQuestion({ events, sessionId: 'sess-aaaaaaaa', now: NOW }), { question_id: 'Q01', repeat: true });
  // Q01 no longer relevant (an occasion is known now): the session's budget is used, Q02 is NOT offered instead
  assert.equal(Q.pickProactiveQuestion({ events, sessionId: 'sess-aaaaaaaa', now: NOW, context: { occasion: true } }), null);
  // answered: closed for the rest of the session
  const answered = [...events, ev({ question_id: 'Q01', event: 'answered', session_id: 'sess-aaaaaaaa' })];
  assert.equal(Q.pickProactiveQuestion({ events: answered, sessionId: 'sess-aaaaaaaa', now: NOW }), null);
  // a new session may ask (window 1 of 2)
  assert.equal(Q.pickProactiveQuestion({ events: answered, sessionId: 'sess-bbbbbbbb', now: NOW })?.question_id, 'Q01');
});

test('two proactive questions per rolling 7 days across Q01-Q03; customer-initiated help never counts', () => {
  const events = [
    ev({ question_id: 'Q01', event: 'shown', session_id: 's1-xxxxxxxx', created_at: daysAgo(6) }),
    ev({ question_id: 'Q02', event: 'shown', session_id: 's2-xxxxxxxx', created_at: daysAgo(2) }),
    ev({ question_id: 'Q01', event: 'shown', proactive: false, placement: 'home', session_id: 's3-xxxxxxxx', created_at: daysAgo(1) }),
  ];
  assert.equal(Q.exposureBudget(events, { sessionId: 's4-xxxxxxxx', now: NOW }).windowCount, 2);
  assert.equal(Q.pickProactiveQuestion({ events, sessionId: 's4-xxxxxxxx', now: NOW }), null);
  // the oldest show leaves the 7-day window: one more is allowed
  const later = new Date(NOW.getTime() + 86400000 + 1000);
  assert.equal(Q.pickProactiveQuestion({ events, sessionId: 's4-xxxxxxxx', now: later })?.question_id, 'Q01');
});

test('skip cooldown: Q01 / Q02 7 days per type across placements; another eligible question may be chosen inside the caps', () => {
  const events = [ev({ question_id: 'Q01', event: 'skipped', placement: 'discover', session_id: 'old-xxxxxxxx', created_at: daysAgo(3) })];
  assert.equal(Q.inSkipCooldown(events, 'Q01', { now: NOW }), true);
  assert.equal(Q.pickProactiveQuestion({ events, sessionId: 'new-xxxxxxxx', now: NOW })?.question_id, 'Q02', 'changed intent: Q02 when the recipient is unknown');
  assert.equal(Q.pickProactiveQuestion({ events, sessionId: 'new-xxxxxxxx', now: NOW, context: { recipient: true } }), null);
  const eightDays = new Date(NOW.getTime() + 5 * 86400000);
  assert.equal(Q.inSkipCooldown(events, 'Q01', { now: eightDays }), false);
  // a customer-initiated skip does not start a cooldown
  assert.equal(Q.inSkipCooldown([ev({ question_id: 'Q01', event: 'skipped', proactive: false })], 'Q01', { now: NOW }), false);
});

test('known answers are not asked again: occasion or preference known -> no Q01, recipient known -> no Q02', () => {
  assert.equal(Q.pickProactiveQuestion({ sessionId: 'new-xxxxxxxx', now: NOW, context: { preference: true } })?.question_id, 'Q02');
  assert.equal(Q.pickProactiveQuestion({ sessionId: 'new-xxxxxxxx', now: NOW, context: { occasion: true, recipient: true } }), null);
});

test('Q03 first when a verified redemption waits; 14-day skip cooldown per business, other business still eligible', () => {
  const cands = [{ gift_instance_id: 'gi-1', location_id: 'loc-a' }, { gift_instance_id: 'gi-2', location_id: 'loc-b' }];
  assert.equal(Q.pickProactiveQuestion({ sessionId: 's-xxxxxxxx', now: NOW, q03Candidates: cands }).gift_instance_id, 'gi-1');
  const skipped = [ev({ question_id: 'Q03', event: 'skipped', location_id: 'loc-a', gift_instance_id: 'gi-1', session_id: 'old-xxxxxxxx', created_at: daysAgo(13) })];
  assert.equal(Q.pickProactiveQuestion({ events: skipped, sessionId: 's-xxxxxxxx', now: NOW, q03Candidates: cands }).location_id, 'loc-b');
  assert.equal(Q.inSkipCooldown(skipped, 'Q03', { locationId: 'loc-a', now: new Date(NOW.getTime() + 2 * 86400000) }), false, 'after 14 days');
  // Q03 shares the Q01-Q03 budget
  const two = [ev({ question_id: 'Q01', event: 'shown', session_id: 'a-xxxxxxxx' }), ev({ question_id: 'Q02', event: 'shown', session_id: 'b-xxxxxxxx' })];
  assert.equal(Q.pickProactiveQuestion({ events: two, sessionId: 's-xxxxxxxx', now: NOW, q03Candidates: cands }), null);
});

// ─── Q03 answer rules ────────────────────────────────────────────────────────────────────────────────────────────────────────────

test('Q03 options: return + give combine; Maybe and Prefer new are exclusive', () => {
  assert.deepEqual(Q.normalizeQ03Answer(['return', 'give']), { answer: 'positive', would_return: true, would_give: true });
  assert.deepEqual(Q.normalizeQ03Answer(['give']), { answer: 'positive', would_return: false, would_give: true });
  assert.deepEqual(Q.normalizeQ03Answer(['maybe']), { answer: 'maybe', would_return: false, would_give: false });
  assert.deepEqual(Q.normalizeQ03Answer(['prefer_new']), { answer: 'prefer_new', would_return: false, would_give: false });
  for (const bad of [[], ['maybe', 'return'], ['maybe', 'prefer_new'], ['nope'], null]) assert.throws(() => Q.normalizeQ03Answer(bad), (e) => e.code === 'invalid_answer');
});

test('Q03 candidates: only this customer\'s verified successful redemptions, one per issued Gift, refunded and answered excluded', async () => {
  redeem({ gift_instance_id: 'gi-1', location_id: 'loc-a', redeemed_at: daysAgo(2) });
  redeem({ gift_instance_id: 'gi-1', location_id: 'loc-a', redeemed_at: daysAgo(1) }); // partial redemption twice: still one Gift
  redeem({ gift_instance_id: 'gi-2', location_id: 'loc-b', verified_redeemer_profile_id: null }); // anonymous
  redeem({ gift_instance_id: 'gi-2', location_id: 'loc-b', result: 'rejected' });
  redeem({ gift_instance_id: 'gi-3', location_id: 'loc-a' }); // refunded afterwards
  const list = await Q.listQ03Candidates(ME);
  assert.deepEqual(list.map((c) => c.gift_instance_id), ['gi-1']);
  assert.equal(list[0].location_name, 'Soulfood Originals');
  await Q.submitReturnFeedback(ME, { giftInstanceId: 'gi-1', options: ['return'], sessionId: 'sess-aaaaaaaa' });
  assert.deepEqual(await Q.listQ03Candidates(ME), [], 'not asked again for the same Gift');
});

test('Q03 answer: needs the customer\'s own verified redemption, stored once per Gift (409 on repeat), even when a review exists', async () => {
  db.seed('gift_reviews', [{ id: 'rev-1', gift_instance_id: 'gi-1', location_id: 'loc-a' }]);
  assert.equal(await code(() => Q.submitReturnFeedback(ME, { giftInstanceId: 'gi-1', options: ['return'] })), 'not_eligible');
  redeem({ gift_instance_id: 'gi-1', location_id: 'loc-a' });
  assert.equal((await Q.listQ03Candidates(ME)).length, 1, 'a review does not suppress Q03');
  assert.equal(await code(() => Q.submitReturnFeedback('someone-else', { giftInstanceId: 'gi-1', options: ['return'] })), 'not_eligible');
  const shape = await Q.submitReturnFeedback(ME, { giftInstanceId: 'gi-1', options: ['return', 'give'], sessionId: 'sess-aaaaaaaa' });
  assert.deepEqual(shape, { answer: 'positive', would_return: true, would_give: true });
  assert.equal(await code(() => Q.submitReturnFeedback(ME, { giftInstanceId: 'gi-1', options: ['maybe'] })), 'already_answered');
  assert.equal(db.rows('lg_return_feedback').length, 1);
  const answered = db.rows('lg_question_events').find((e) => e.question_id === 'Q03' && e.event === 'answered');
  assert.equal(answered.location_id, 'loc-a');
  assert.equal(answered.gift_instance_id, 'gi-1');
});

test('latest answer per business is the signal: a later Maybe / Prefer new removes an earlier positive one', async () => {
  db.seed('lg_return_feedback', [
    { customer_id: ME, location_id: 'loc-a', gift_instance_id: 'gi-1', answer: 'positive', would_return: true, would_give: false, created_at: daysAgo(10) },
    { customer_id: ME, location_id: 'loc-a', gift_instance_id: 'gi-3', answer: 'maybe', would_return: false, would_give: false, created_at: daysAgo(1) },
    { customer_id: ME, location_id: 'loc-b', gift_instance_id: 'gi-2', answer: 'positive', would_return: false, would_give: true, created_at: daysAgo(1) },
  ]);
  const signals = await Q.latestReturnSignals(ME);
  assert.equal(signals.has('loc-a'), false);
  assert.deepEqual(signals.get('loc-b'), { would_return: false, would_give: true });
});

// ─── Matching signal ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

test('boost is a bounded tie-break among the given Gifts only: would-return -> own use, would-give -> gifting, both when unknown', () => {
  const gifts = ['g0', 'g1', 'g2', 'g3', 'g4', 'g5'].map((id, i) => ({ id, location: { id: i === 4 ? 'loc-r' : i === 5 ? 'loc-g' : `other-${i}` } }));
  const signals = new Map([['loc-r', { would_return: true, would_give: false }], ['loc-g', { would_return: false, would_give: true }]]);
  const ids = (list) => list.map((g) => g.id).join(',');
  assert.equal(ids(Q.applyReturnBoost(gifts, signals, 'own')), 'g0,g1,g4,g2,g3,g5', 'would-return moves up at most 2 places');
  assert.equal(ids(Q.applyReturnBoost(gifts, signals, 'gift')), 'g0,g1,g2,g5,g3,g4', 'would-give only in a gifting context');
  assert.equal(ids(Q.applyReturnBoost(gifts, signals, 'any')), 'g0,g1,g4,g2,g5,g3');
  assert.equal(Q.applyReturnBoost(gifts, signals, 'any').length, gifts.length, 'nothing added or removed');
  assert.equal(ids(Q.applyReturnBoost(gifts, new Map(), 'any')), ids(gifts));
});

// ─── Migration 268 not applied ───────────────────────────────────────────────────────────────────────────────────────────────────

test('migration 268 missing: no proactive question, no signal, no candidates, events silently not recorded; nothing throws', async () => {
  const missing = { code: '42P01', message: 'relation "lg_question_events" does not exist' };
  db.failNext = { lg_question_events: { select: missing } };
  assert.deepEqual(await V.pickVoorJouQuestion(ME, { sessionId: 'sess-aaaaaaaa', now: NOW }), { question: null, available: false });
  db.failNext = { lg_return_feedback: { select: { code: '42P01', message: 'relation "lg_return_feedback" does not exist' } } };
  assert.equal((await Q.latestReturnSignals(ME)).size, 0);
  db.failNext = { gift_redemptions: { select: { code: '42703', message: 'column gift_redemptions.verified_redeemer_profile_id does not exist' } } };
  assert.deepEqual(await Q.listQ03Candidates(ME), []);
  db.failNext = { lg_question_events: { insert: missing } };
  assert.deepEqual(await Q.recordQuestionEvent(ME, { question_id: 'Q01', event: 'skipped', session_id: 'sess-aaaaaaaa' }), { recorded: false });
});

test('Voor jou question end to end: shown is recorded, the same session keeps that one, a skip closes it and starts the cooldown', async () => {
  const S = 'sess-aaaaaaaa';
  assert.equal((await V.pickVoorJouQuestion(ME, { sessionId: S, now: NOW })).question.question_id, 'Q01');
  assert.equal((await V.pickVoorJouQuestion(ME, { sessionId: null, now: NOW })).question, null, 'no session key = nothing proactive');
  await Q.recordQuestionEvent(ME, { question_id: 'Q01', event: 'shown', session_id: S, placement: 'voor_jou' });
  assert.equal((await V.pickVoorJouQuestion(ME, { sessionId: S, now: NOW })).question.question_id, 'Q01');
  await Q.recordQuestionEvent(ME, { question_id: 'Q01', event: 'skipped', session_id: S });
  assert.equal((await V.pickVoorJouQuestion(ME, { sessionId: S, now: NOW })).question, null);
  // next session: Q01 in its cooldown, Q02 offered (2nd of the week), then the window is full
  assert.equal((await V.pickVoorJouQuestion(ME, { sessionId: 'sess-bbbbbbbb' })).question.question_id, 'Q02');
  await Q.recordQuestionEvent(ME, { question_id: 'Q02', event: 'shown', session_id: 'sess-bbbbbbbb' });
  assert.equal((await V.pickVoorJouQuestion(ME, { sessionId: 'sess-cccccccc' })).question, null);
  // validation
  assert.equal(await code(() => Q.recordQuestionEvent(ME, { question_id: 'Q04', event: 'shown' })), 'invalid_question');
  assert.equal(await code(() => Q.recordQuestionEvent(ME, { question_id: 'Q01', event: 'answered', answer: 'pizza' })), 'invalid_answer');
  assert.equal(await code(() => Q.recordQuestionEvent(ME, { question_id: 'Q03', event: 'shown', gift_instance_id: 'gi-1' })), 'not_eligible');
});

test('Q03 waits for a later visit: not offered within an hour of the redemption', () => {
  const cand = (minsAgo) => [{ gift_instance_id: 'g-1', location_id: 'l-1', location_name: 'Zaak', redeemed_at: new Date(NOW.getTime() - minsAgo * 60000).toISOString() }];
  const fresh = Q.pickProactiveQuestion({ events: [], sessionId: 'sess-bbbbbbbb', now: NOW, q03Candidates: cand(10) });
  assert.notEqual(fresh?.question_id, 'Q03');
  const later = Q.pickProactiveQuestion({ events: [], sessionId: 'sess-bbbbbbbb', now: NOW, q03Candidates: cand(90) });
  assert.equal(later?.question_id, 'Q03');
});
