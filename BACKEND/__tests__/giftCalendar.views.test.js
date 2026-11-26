/**
 * Gift Calendar v1 (client brief 26 Nov 2026), read path: per-Gift status on each moment (scheduled / sent / opened / arranged), the checkout
 * "Doorgaan" resumes, cancelled / refunded Gifts left out, and standalone Gifts (scheduled date, Europe/Amsterdam day, not under an occasion).
 * Run: node --test --experimental-test-module-mocks __tests__/giftCalendar.views.test.js
 */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

const db = {};
const reset = () => { for (const k of Object.keys(db)) delete db[k]; };

// A tiny query builder over `db`: just the calls the calendar read path makes. `.or()` (the moment-link filter) is applied as "has a link".
class Q {
  constructor(table) { this.table = table; this.f = []; }
  select() { return this; }
  eq(c, v) { this.f.push((r) => r[c] === v); return this; }
  gte(c, v) { this.f.push((r) => r[c] != null && r[c] >= v); return this; }
  lt(c, v) { this.f.push((r) => r[c] != null && r[c] < v); return this; }
  or(expr) {
    const keys = [...expr.matchAll(/calendar_moment_type\.eq\.([^,]+),calendar_moment_id\.eq\.([^,]+),calendar_moment_year\.eq\.(\d+)\)/g)].map((m) => `${m[1]}:${m[2]}:${m[3]}`);
    this.f.push((r) => keys.includes(`${r.calendar_moment_type}:${r.calendar_moment_id}:${r.calendar_moment_year}`));
    return this;
  }
  order() { return this; }
  then(res, rej) { return Promise.resolve({ data: (db[this.table] ?? []).filter((r) => this.f.every((fn) => fn(r))), error: null }).then(res, rej); }
}
mock.module('../config/supabaseAdmin.js', { defaultExport: { from: (t) => new Q(t) } });

const { listCalendarMoments, listStandaloneGifts, calendarGiftOf } = await import('../services/giftCalendar.service.js');
const { getCalendar } = await import('../controllers/giftCalendar.controller.js');

const ME = 'cust-1';
const D = (iso) => new Date(`${iso}T00:00:00.000Z`);
const inst = (id, o = {}) => ({ id, buyer_profile_id: ME, is_gift: true, status: 'delivered', delivery_mode: 'now', scheduled_at: null, delivered_at: '2026-11-01T10:00:00Z', schedule_cancelled_at: null, revealed_at: null, recipient_email_message_id: 'msg', recipient_name: 'Sam', created_at: `2026-11-0${id.length % 9 + 1}T00:00:00Z`, calendar_moment_type: null, calendar_moment_id: null, calendar_moment_year: null, gift: { title_nl: 'Tegoed', title_en: 'Credit' }, ...o });
const link = (type, id, year = 2026) => ({ calendar_moment_type: type, calendar_moment_id: id, calendar_moment_year: year });

function seed() {
  reset();
  db.gift_calendar_holidays = [
    { id: 'sint', active: true, is_default: true, name_nl: 'Sinterklaas', name_en: 'Sinterklaas', rule_type: 'fixed_date', rule_month: 12, rule_day: 5, give_occasion_key: 'sinterklaas' },
    { id: 'hidden', active: true, is_default: false, name_nl: 'Verborgen', name_en: 'Hidden', rule_type: 'fixed_date', rule_month: 12, rule_day: 9 },
  ];
  db.customer_holiday_preferences = [];
  db.customer_personal_dates = [{ id: 'jaap', customer_id: ME, person_id: 'p1', person: { id: 'p1', name: 'Jaap', relationship: 'friend' }, name: 'Jaap', occasion_date: '1990-12-05', kind: 'birthday', recurrence: 'yearly' }];
  db.gift_instances = [
    inst('g-open', { ...link('personal_date', 'jaap'), revealed_at: '2026-12-05T09:00:00Z' }),
    inst('g-sched', { ...link('personal_date', 'jaap'), status: 'scheduled', delivery_mode: 'scheduled', scheduled_at: '2026-12-05T08:00:00Z', delivered_at: null, recipient_email_message_id: null }),
    inst('g-refund', { ...link('personal_date', 'jaap'), status: 'refunded' }),
    inst('g-sint', { ...link('holiday', 'sint'), recipient_name: 'Moeder' }),
    // standalone candidates
    inst('s-late', { status: 'scheduled', delivery_mode: 'scheduled', scheduled_at: '2026-12-14T23:30:00Z', delivered_at: null, recipient_email_message_id: null }), // 15 Dec in Amsterdam
    inst('s-open', { delivery_mode: 'scheduled', scheduled_at: '2026-12-12T09:00:00Z', revealed_at: '2026-12-12T10:00:00Z' }),
    inst('s-cancelled', { status: 'cancelled', delivery_mode: 'scheduled', scheduled_at: '2026-12-12T09:00:00Z' }),
    inst('s-orphan', { ...link('personal_date', 'deleted-date'), delivery_mode: 'scheduled', scheduled_at: '2026-12-20T09:00:00Z' }),
    inst('s-hidden-holiday', { ...link('holiday', 'hidden'), delivery_mode: 'scheduled', scheduled_at: '2026-12-09T09:00:00Z' }),
    inst('s-linked-visible', { ...link('holiday', 'sint'), delivery_mode: 'scheduled', scheduled_at: '2026-12-04T09:00:00Z' }),
    inst('s-next-month', { delivery_mode: 'scheduled', scheduled_at: '2027-01-01T09:00:00Z' }),
    inst('s-other-buyer', { buyer_profile_id: 'someone-else', delivery_mode: 'scheduled', scheduled_at: '2026-12-12T09:00:00Z' }),
  ];
  db.lg_checkout_intents = [
    { id: 'old', buyer_profile_id: ME, gift_template_id: 'tpl-1', is_gift: true, ...link('holiday', 'sint'), status: 'open', updated_at: '2026-11-01T00:00:00Z' },
    { id: 'new', buyer_profile_id: ME, gift_template_id: 'tpl-2', is_gift: true, ...link('holiday', 'sint'), status: 'open', updated_at: '2026-11-20T00:00:00Z' },
    { id: 'paying', buyer_profile_id: ME, gift_template_id: 'tpl-3', is_gift: true, ...link('holiday', 'sint'), status: 'pending_payment', updated_at: '2026-11-25T00:00:00Z' },
  ];
}

test('calendarGiftOf: one word per Gift from the existing delivery state; opened = revealed_at', () => {
  assert.equal(calendarGiftOf(inst('a', { revealed_at: '2026-12-01T00:00:00Z' })).status, 'opened');
  assert.equal(calendarGiftOf(inst('a', { status: 'scheduled', scheduled_at: '2026-12-01T00:00:00Z' })).status, 'scheduled');
  assert.equal(calendarGiftOf(inst('a')).status, 'sent');
  assert.equal(calendarGiftOf(inst('a', { delivery_mode: 'share', recipient_email_message_id: null })).status, 'arranged');
  assert.equal(calendarGiftOf(inst('a', { is_gift: false })).status, 'arranged');
  assert.equal(calendarGiftOf(inst('a', { is_gift: false })).is_gift, false);
  const g = calendarGiftOf(inst('a', { revealed_at: 'x', scheduled_at: '2026-03-28T23:30:00Z' }));
  assert.equal(g.opened, true);
  assert.equal(g.date, '2026-03-29'); // Amsterdam day
  assert.equal(g.title_nl, 'Tegoed');
});

test('a moment lists each active paid Gift with its own status; refunded Gifts are left out', async () => {
  seed();
  const moments = await listCalendarMoments({ customerId: ME, rangeStart: D('2026-12-01'), rangeEnd: D('2026-12-31') });
  const jaap = moments.find((m) => m.id === 'jaap');
  assert.deepEqual(jaap.gifts.map((g) => [g.id, g.status]).sort(), [['g-open', 'opened'], ['g-sched', 'scheduled']]);
  assert.equal(jaap.payment_status, 'paid');
  assert.equal(jaap.open_checkout, null);
  const sint = moments.find((m) => m.id === 'sint');
  assert.deepEqual(sint.gifts.map((g) => g.id).sort(), ['g-sint', 's-linked-visible']); // a linked Gift sits under its occasion, never standalone
  // the newest OPEN checkout is the one to resume (a pending payment cannot be edited)
  assert.deepEqual(sint.open_checkout, { intent_id: 'new', gift_id: 'tpl-2', is_gift: true });
  assert.equal(sint.has_open_checkout, true);
});

test('only refunded Gifts left: the moment is back to Gift needed', async () => {
  seed();
  db.gift_instances = [inst('r', { ...link('personal_date', 'jaap'), status: 'refunded' })];
  db.lg_checkout_intents = [];
  const [jaap] = (await listCalendarMoments({ customerId: ME, rangeStart: D('2026-12-01'), rangeEnd: D('2026-12-31') })).filter((m) => m.id === 'jaap');
  assert.equal(jaap.status, 'needed');
  assert.deepEqual(jaap.gifts, []);
});

test('guest: no Gifts, no checkout, moments still have the new fields', async () => {
  seed();
  const moments = await listCalendarMoments({ customerId: null, rangeStart: D('2026-12-01'), rangeEnd: D('2026-12-31') });
  assert.ok(moments.length > 0);
  for (const m of moments) { assert.deepEqual(m.gifts, []); assert.equal(m.open_checkout, null); }
});

test('standalone Gifts: scheduled in the month (Amsterdam day), active, not under an existing occasion', async () => {
  seed();
  const list = await listStandaloneGifts(ME, D('2026-12-01'), D('2026-12-31'));
  assert.deepEqual(list.map((g) => [g.id, g.date, g.status]), [
    ['s-hidden-holiday', '2026-12-09', 'sent'], // linked to a holiday the customer no longer sees
    ['s-open', '2026-12-12', 'opened'],
    ['s-late', '2026-12-15', 'scheduled'], // 23:30 UTC on the 14th = the 15th in Amsterdam
    ['s-orphan', '2026-12-20', 'sent'], // its personal date was deleted
  ]);
  assert.deepEqual(await listStandaloneGifts(ME, D('2027-01-01'), D('2027-01-31')).then((l) => l.map((g) => g.id)), ['s-next-month']);
  assert.deepEqual(await listStandaloneGifts(null, D('2026-12-01'), D('2026-12-31')), []);
});

test('GET /api/lg/calendar: standalone_gifts only for a signed-in month request (upcoming mode unchanged)', async () => {
  seed();
  const call = async (customer, query) => {
    let out;
    const res = { status(c) { this.c = c; return this; }, json(b) { out = { code: this.c, body: b }; return this; } };
    await getCalendar({ customer, query }, res);
    return out;
  };
  const month = await call({ customerId: ME }, { month: '2026-12' });
  assert.equal(month.code, 200);
  assert.equal(month.body.standalone_gifts.length, 4);
  assert.ok(Array.isArray(month.body.moments[0].gifts));
  const upcoming = await call({ customerId: ME }, {});
  assert.equal('standalone_gifts' in upcoming.body, false);
  const guest = await call(undefined, { month: '2026-12' });
  assert.equal('standalone_gifts' in guest.body, false);
});
