// Gift Calendar v1 (client brief 26 Nov 2026) - test data in the REAL shape of GET /api/lg/calendar?month=YYYY-MM
// (BACKEND/controllers/giftCalendar.controller.js getCalendar + services/giftCalendar.service.js listCalendarMoments / listStandaloneGifts).
// "Today" in the browser is fixed to 1 December 2026 (Europe/Amsterdam).
export const TODAY = '2026-12-01';
const dayNum = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
const daysFrom = (iso) => dayNum(iso) - dayNum(TODAY);

const gift = (id, status, o = {}) => ({ id, is_gift: true, status, opened: status === 'opened', recipient_name: null, title_nl: 'Cadeautegoed', title_en: 'Gift credit', date: null, ...o });

function personal(id, date, o = {}) {
  return {
    type: 'personal_date', id, name_nl: o.person_name ?? 'Jaap', name_en: o.person_name ?? 'Jaap', occasion_label: null, relationship: 'friend',
    person_id: `p-${id}`, person_name: 'Jaap', kind: 'birthday', recurrence: 'yearly', reminder_timing: null, moment_key: 'birthday',
    year: Number(date.slice(0, 4)), date, end_date: date, scope: 'personal', days_remaining: daysFrom(date), give_occasion_key: null,
    status: 'needed', payment_status: 'none', delivery_status: null, has_open_checkout: false, gifts: [], open_checkout: null, ...o,
  };
}
function holiday(id, date, nl, en, o = {}) {
  return {
    type: 'holiday', id, name_nl: nl, name_en: en, occasion_label: null, relationship: null, person_id: null, person_name: null, kind: null,
    recurrence: 'yearly', reminder_timing: null, moment_key: null, year: Number(date.slice(0, 4)), date, end_date: date, scope: 'annual',
    days_remaining: daysFrom(date), give_occasion_key: id, status: 'needed', payment_status: 'none', delivery_status: null,
    has_open_checkout: false, gifts: [], open_checkout: null, ...o,
  };
}

// 5 Dec: two personal occasions (Jaap opened, parents scheduled) + Sinterklaas with two linked Gifts + Hanukkah (4-12 Dec, ONE multi-day
// occurrence) -> red 2, gold 2; heading 4 occasions, 4 Gifts. 17 Dec: ten personal + one annual + one standalone -> 9+, plain, plain.
const ten = Array.from({ length: 10 }, (_, i) => personal(`ten-${i}`, '2026-12-17', { person_name: `Vriend ${i + 1}`, name_nl: `Vriend ${i + 1}`, name_en: `Vriend ${i + 1}` }));

export const DEC_MOMENTS = [
  holiday('hanukkah', '2026-12-04', 'Chanoeka', 'Hanukkah', { end_date: '2026-12-12' }),
  personal('jaap', '2026-12-05', { person_name: 'Jaap', name_nl: 'Jaap', name_en: 'Jaap', status: 'sent', payment_status: 'paid', delivery_status: 'gift_opened', gifts: [gift('g-jaap', 'opened', { recipient_name: 'Jaap' })] }),
  personal('ouders', '2026-12-05', { person_name: 'Ouders', name_nl: 'Ouders', name_en: 'Ouders', kind: 'anniversary', moment_key: 'love', status: 'delivery_scheduled', payment_status: 'paid', delivery_status: 'scheduled', gifts: [gift('g-ouders', 'scheduled', { recipient_name: 'Ouders' })] }),
  holiday('sinterklaas', '2026-12-05', 'Sinterklaas', 'Sinterklaas', { status: 'sent', payment_status: 'paid', delivery_status: 'gift_opened', gifts: [gift('g-partner', 'opened', { recipient_name: 'Partner' }), gift('g-moeder', 'scheduled', { recipient_name: 'Moeder' })] }),
  ...ten,
  holiday('vrijwilligers', '2026-12-17', 'Nationale Vrijwilligersdag', 'National Volunteer Day'),
  // the customer's own annual occasion (person-less personal date, migration 243): gold, not red
  personal('eigen', '2026-12-20', { person_id: null, person_name: null, name_nl: 'Vereniging', name_en: 'Vereniging', kind: 'other', occasion_label: 'Clubfeest', scope: 'annual', moment_key: null }),
  holiday('kerst', '2026-12-25', 'Kerst', 'Christmas', { end_date: '2026-12-26' }),
  personal('lisa', '2026-12-31', { person_name: 'Lisa', name_nl: 'Lisa', name_en: 'Lisa', has_open_checkout: true, open_checkout: { intent_id: 'intent-lisa', gift_id: 'gift-tpl-1', is_gift: true } }),
];

export const DEC_STANDALONE = [
  gift('s-ten', 'scheduled', { recipient_name: 'Noor', date: '2026-12-17' }),
  gift('s-mix-a', 'opened', { recipient_name: 'Sam', date: '2026-12-12' }),
  gift('s-mix-b', 'scheduled', { recipient_name: 'Eva', date: '2026-12-12' }),
  gift('s-blue-1', 'scheduled', { recipient_name: 'Tom', date: '2026-12-14' }),
  gift('s-blue-2', 'sent', { recipient_name: 'Mila', date: '2026-12-14' }),
  gift('s-blue-3', 'scheduled', { recipient_name: 'Bas', date: '2026-12-14' }),
  gift('s-green', 'opened', { recipient_name: 'Anna', date: '2026-12-15' }),
];

export const PROGRESS = { year: 2026, total: 13, arranged: 2, sent: 1 };

export function calendarResponse(month) {
  if (month === '2026-12') return { moments: DEC_MOMENTS, standalone_gifts: DEC_STANDALONE, progress: PROGRESS, signed_in: true };
  // November: Hanukkah is not there yet; an empty month otherwise
  return { moments: [], standalone_gifts: [], progress: PROGRESS, signed_in: true };
}

// Upcoming mode (no ?month): each item's next occurrence, no standalone_gifts (the controller only adds them for a month)
export function upcomingResponse() {
  const seen = new Set();
  const next = DEC_MOMENTS.filter((m) => { const k = `${m.type}:${m.id}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return { moments: next, progress: PROGRESS, signed_in: true };
}

export const PERSONAL_DATES = DEC_MOMENTS.filter((m) => m.type === 'personal_date').map((m) => ({
  id: m.id, customer_id: 'user-a', person_id: m.person_id, name: m.person_name, occasion_date: m.date, kind: m.kind, recurrence: 'yearly',
  reminder_timing: null, relationship: 'friend', occasion_label: null, give_occasion_key: null, person: { id: m.person_id, name: m.person_name, relationship: 'friend' },
}));
