/**
 * services/giftCalendar.service.js
 *
 * Gift Calendar (review-doc item 7, upgraded for LocalGifts 1.0 section 9). Merges admin-managed holidays (gift_calendar_holidays) and a
 * signed-in customer's own occasions (customer_personal_dates, each belonging to a PERSON in calendar_people, created once and reused every
 * year) into one sorted list of moments. Each moment carries a real Gift status derived from the EXISTING checkout / gift_instances lifecycle (no
 * second "did they buy it" tracking system): Gift Needed / Gift Arranged / Ready to Share / Delivery Scheduled / Gift Sent, with the payment
 * status and the delivery status kept as separate fields. Creating a calendar entry never creates a purchase or starts a delivery.
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { computeHolidayOccurrence, daysBetween } from '../lib/holidayRules.js';
import { todayInTimeZone, personalOccurrencesInRange, nextPersonalOccurrence } from '../lib/calendarDates.js';
import { deriveDeliveryStatus, DELIVERY_STATUS } from './lg.deliveryStatus.js';
import { GIVE_RELATIONSHIP_KEYS } from '../constants/give.js';

export const CALENDAR_STATUS = { NEEDED: 'needed', ARRANGED: 'arranged', READY_TO_SHARE: 'ready_to_share', DELIVERY_SCHEDULED: 'delivery_scheduled', SENT: 'sent' };
const STATUS_RANK = { needed: 0, arranged: 1, ready_to_share: 2, delivery_scheduled: 3, sent: 4 };
export const PERSONAL_KINDS = ['birthday', 'anniversary', 'other'];
export const RECURRENCES = ['yearly', 'once'];
export const REMINDER_TIMINGS = ['1_month', '2_weeks', '1_week', '3_days', 'same_day'];
/** The Give Moment a kind of occasion opens (birthday -> Birthday, anniversary -> Love & Togetherness); "other" has none and goes through the occasion. */
const KIND_TO_MOMENT = { birthday: 'birthday', anniversary: 'love' };

/**
 * A customer's personal dates with their person attached. Before migration 195 (people) is applied the join does not exist: fall back to the plain
 * rows so the calendar keeps working instead of failing.
 */
async function selectPersonalDates(customerId, orderByCreated = false) {
  const run = (cols) => {
    let q = supabaseAdmin.from('customer_personal_dates').select(cols).eq('customer_id', customerId);
    if (orderByCreated) q = q.order('created_at', { ascending: true });
    return q;
  };
  let res = await run('*, person:calendar_people(id, name, relationship)');
  if (res.error && /calendar_people|person_id|relationship/i.test(res.error.message ?? '')) res = await run('*');
  return res;
}

/** The customer's local calendar day (Europe/Amsterdam), as a UTC-midnight Date. */
const todayUTC = () => todayInTimeZone();

function serviceError(code, message, status = 400) {
  return Object.assign(new Error(message || code), { code, status });
}

/** Tries `year` and `year + 1` — the first real occurrence that isn't already past. */
function nextHolidayOccurrence(holiday, from) {
  for (const year of [from.getUTCFullYear(), from.getUTCFullYear() + 1]) {
    const occurrence = computeHolidayOccurrence(holiday, year);
    if (occurrence && occurrence >= from) return { occurrence, year };
  }
  return null;
}

/**
 * Every occurrence of a holiday that falls within [rangeStart, rangeEnd] (inclusive), checking each real calendar year the range spans.
 */
function holidayOccurrencesInRange(holiday, rangeStart, rangeEnd) {
  const out = [];
  for (let year = rangeStart.getUTCFullYear(); year <= rangeEnd.getUTCFullYear(); year++) {
    const occurrence = computeHolidayOccurrence(holiday, year);
    if (occurrence && occurrence >= rangeStart && occurrence <= rangeEnd) out.push({ occurrence, year });
  }
  return out;
}

/** The brief's status of one purchased gift, from its delivery state. A gift for yourself is simply "arranged". */
function statusOfInstance(instance) {
  if (instance.is_gift === false) return CALENDAR_STATUS.ARRANGED;
  switch (deriveDeliveryStatus(instance)) {
    case DELIVERY_STATUS.READY_TO_SHARE: return CALENDAR_STATUS.READY_TO_SHARE;
    case DELIVERY_STATUS.SCHEDULED: return CALENDAR_STATUS.DELIVERY_SCHEDULED;
    case DELIVERY_STATUS.SENDING:
    case DELIVERY_STATUS.ACCEPTED:
    case DELIVERY_STATUS.SENT:
    case DELIVERY_STATUS.OPENED: return CALENDAR_STATUS.SENT;
    default: return CALENDAR_STATUS.ARRANGED; // delivery failed / cancelled: paid for, still to be delivered
  }
}

/**
 * Real status, derived from the real purchase lifecycle. Per moment: `status` (Gift Needed / Arranged / Ready to Share / Delivery Scheduled /
 * Sent), `payment_status` (none / pending / paid), `delivery_status` (the delivery states of section 8, or null) and `has_open_checkout`
 * (a checkout was started but not paid). When several purchases are tagged to one moment, the furthest along wins.
 */
async function computeMomentStatuses(customerId, moments) {
  if (!customerId || moments.length === 0) return new Map();

  const orFilters = moments.map((m) => `and(calendar_moment_type.eq.${m.type},calendar_moment_id.eq.${m.id},calendar_moment_year.eq.${m.year})`).join(',');

  const [{ data: instances, error: instErr }, { data: intents, error: intentErr }] = await Promise.all([
    supabaseAdmin.from('gift_instances')
      .select('calendar_moment_type, calendar_moment_id, calendar_moment_year, status, is_gift, delivery_mode, delivered_at, schedule_cancelled_at, revealed_at, recipient_email_message_id')
      .eq('buyer_profile_id', customerId).or(orFilters),
    supabaseAdmin.from('lg_checkout_intents').select('calendar_moment_type, calendar_moment_id, calendar_moment_year, status')
      .eq('buyer_profile_id', customerId).or(orFilters),
  ]);
  if (instErr) throw instErr;
  if (intentErr) throw intentErr;

  const byKey = new Map();
  const key = (type, id, year) => `${type}:${id}:${year}`;
  const blank = () => ({ status: CALENDAR_STATUS.NEEDED, payment_status: 'none', delivery_status: null, has_open_checkout: false });

  for (const intent of intents ?? []) {
    if (intent.status !== 'open' && intent.status !== 'pending_payment') continue;
    const k = key(intent.calendar_moment_type, intent.calendar_moment_id, intent.calendar_moment_year);
    const entry = byKey.get(k) ?? blank();
    entry.has_open_checkout = true;
    if (intent.status === 'pending_payment' && entry.payment_status === 'none') entry.payment_status = 'pending';
    byKey.set(k, entry);
  }
  for (const instance of instances ?? []) {
    const k = key(instance.calendar_moment_type, instance.calendar_moment_id, instance.calendar_moment_year);
    const entry = byKey.get(k) ?? blank();
    const status = statusOfInstance(instance);
    if (STATUS_RANK[status] >= STATUS_RANK[entry.status]) {
      entry.status = status;
      entry.delivery_status = deriveDeliveryStatus(instance);
    }
    entry.payment_status = 'paid';
    byKey.set(k, entry);
  }
  return byKey;
}

/**
 * @param {object} opts
 * @param {string|null} opts.customerId - null for a guest (holidays only, no personal dates, no status)
 * @param {Date} [opts.rangeStart] / [opts.rangeEnd] - when both are given, EVERY occurrence in that window (for a month grid); omitted = each
 *   item's single next occurrence ("what's coming up": Home, Settings, the reminder job).
 * @returns {Promise<Array<object>>} sorted by occurrence date ascending
 */
export async function listCalendarMoments({ customerId, rangeStart, rangeEnd }) {
  const today = todayUTC();
  const isRangeQuery = !!(rangeStart && rangeEnd);

  const { data: holidays, error: holidaysErr } = await supabaseAdmin
    .from('gift_calendar_holidays')
    .select('*')
    .eq('active', true);
  if (holidaysErr) throw holidaysErr;

  let preferenceByHoliday = new Map();
  let personalDates = [];
  if (customerId) {
    const [{ data: prefs, error: prefsErr }, { data: dates, error: datesErr }] = await Promise.all([
      supabaseAdmin.from('customer_holiday_preferences').select('holiday_id, enabled').eq('customer_id', customerId),
      selectPersonalDates(customerId),
    ]);
    if (prefsErr) throw prefsErr;
    if (datesErr) throw datesErr;
    preferenceByHoliday = new Map((prefs ?? []).map((p) => [p.holiday_id, p.enabled]));
    personalDates = dates ?? [];
  }

  const moments = [];

  for (const holiday of holidays ?? []) {
    const enabled = preferenceByHoliday.has(holiday.id) ? preferenceByHoliday.get(holiday.id) : holiday.is_default;
    if (!enabled) continue;

    const occurrences = isRangeQuery
      ? holidayOccurrencesInRange(holiday, rangeStart, rangeEnd)
      : [nextHolidayOccurrence(holiday, today)].filter(Boolean);

    for (const occ of occurrences) {
      moments.push({
        type: 'holiday',
        id: holiday.id,
        name_nl: holiday.name_nl,
        name_en: holiday.name_en,
        occasion_label: null,
        relationship: null,
        person_id: null,
        person_name: null,
        kind: null,
        recurrence: 'yearly',
        reminder_timing: null,
        moment_key: null,
        occurrence: occ.occurrence,
        year: occ.year,
        give_occasion_key: holiday.give_occasion_key,
      });
    }
  }

  for (const personal of personalDates) {
    const personName = personal.person?.name ?? personal.name;
    const occurrences = isRangeQuery
      ? personalOccurrencesInRange(personal, rangeStart, rangeEnd)
      : [nextPersonalOccurrence(personal, today)].filter(Boolean);

    for (const occurrence of occurrences) {
      moments.push({
        type: 'personal_date',
        id: personal.id,
        name_nl: personName,
        name_en: personName,
        occasion_label: personal.occasion_label,
        relationship: personal.person?.relationship ?? personal.relationship ?? null,
        person_id: personal.person_id ?? null,
        person_name: personName,
        kind: personal.kind ?? 'other',
        recurrence: personal.recurrence ?? 'yearly',
        reminder_timing: personal.reminder_timing ?? null,
        moment_key: KIND_TO_MOMENT[personal.kind] ?? null,
        occurrence,
        year: occurrence.getUTCFullYear(),
        give_occasion_key: personal.give_occasion_key,
      });
    }
  }

  const statusByKey = await computeMomentStatuses(customerId, moments);
  const key = (type, id, year) => `${type}:${id}:${year}`;

  moments.sort((a, b) => a.occurrence - b.occurrence);

  return moments.map((m) => {
    const st = statusByKey.get(key(m.type, m.id, m.year));
    return {
      type: m.type,
      id: m.id,
      name_nl: m.name_nl,
      name_en: m.name_en,
      occasion_label: m.occasion_label,
      relationship: m.relationship,
      person_id: m.person_id,
      person_name: m.person_name,
      kind: m.kind,
      recurrence: m.recurrence,
      reminder_timing: m.reminder_timing,
      moment_key: m.moment_key,
      year: m.year,
      date: m.occurrence.toISOString().slice(0, 10),
      days_remaining: daysBetween(today, m.occurrence),
      give_occasion_key: m.give_occasion_key,
      status: st?.status ?? CALENDAR_STATUS.NEEDED,
      payment_status: st?.payment_status ?? 'none',
      delivery_status: st?.delivery_status ?? null,
      has_open_checkout: st?.has_open_checkout ?? false,
    };
  });
}

/** Annual progress: of the customer's own occasions in `year`, how many have a gift arranged (or already sent). Holidays are not counted. */
export async function getCalendarProgress(customerId, year = todayUTC().getUTCFullYear()) {
  const moments = await listCalendarMoments({ customerId, rangeStart: new Date(Date.UTC(year, 0, 1)), rangeEnd: new Date(Date.UTC(year, 11, 31)) });
  const mine = moments.filter((m) => m.type === 'personal_date');
  return {
    year,
    total: mine.length,
    arranged: mine.filter((m) => m.status !== CALENDAR_STATUS.NEEDED).length,
    sent: mine.filter((m) => m.status === CALENDAR_STATUS.SENT).length,
  };
}

// ─── People (created once, reused by every occasion and every year) ─────────

const cleanRelationship = (r) => (typeof r === 'string' && GIVE_RELATIONSHIP_KEYS.includes(r) ? r : null);
const cleanName = (n) => (typeof n === 'string' ? n.trim() : '');

export async function listPeople(customerId) {
  const [{ data: people, error: pErr }, { data: dates, error: dErr }] = await Promise.all([
    supabaseAdmin.from('calendar_people').select('*').eq('customer_id', customerId).order('name', { ascending: true }),
    supabaseAdmin.from('customer_personal_dates').select('*').eq('customer_id', customerId).order('created_at', { ascending: true }),
  ]);
  if (pErr) throw pErr;
  if (dErr) throw dErr;
  return (people ?? []).map((p) => ({ ...p, occasions: (dates ?? []).filter((d) => d.person_id === p.id) }));
}

/** The existing person with this name (case-insensitive), or a new one. Never creates a duplicate. */
export async function findOrCreatePerson(customerId, name, relationship = null) {
  const clean = cleanName(name);
  if (!clean) throw serviceError('name_required', 'A name is required');
  if (clean.length > 80) throw serviceError('name_too_long', 'A name can be at most 80 characters');
  const findExisting = async () => {
    const { data, error } = await supabaseAdmin.from('calendar_people').select('*').eq('customer_id', customerId); // a customer has a handful of people
    if (error) throw error;
    return (data ?? []).find((p) => p.name.trim().toLowerCase() === clean.toLowerCase()) ?? null;
  };
  const existing = await findExisting();
  if (existing) {
    const rel = cleanRelationship(relationship);
    if (rel && !existing.relationship) {
      const { data } = await supabaseAdmin.from('calendar_people').update({ relationship: rel }).eq('id', existing.id).select('*').single();
      return { person: data ?? existing, created: false };
    }
    return { person: existing, created: false };
  }
  const { data, error } = await supabaseAdmin.from('calendar_people').insert({ customer_id: customerId, name: clean, relationship: cleanRelationship(relationship) }).select('*').single();
  if (error) {
    if (error.code === '23505') { // lost a race with a concurrent create of the same name
      const again = await findExisting();
      if (again) return { person: again, created: false };
    }
    throw error;
  }
  return { person: data, created: true };
}

export async function createPerson(customerId, { name, relationship }) {
  return findOrCreatePerson(customerId, name, relationship);
}

async function getOwnedPerson(customerId, personId) {
  const { data, error } = await supabaseAdmin.from('calendar_people').select('*').eq('id', personId).eq('customer_id', customerId).maybeSingle();
  if (error) throw error;
  if (!data) throw serviceError('person_not_found', 'Person not found', 404);
  return data;
}

export async function updatePerson(customerId, personId, patch) {
  await getOwnedPerson(customerId, personId);
  const update = {};
  if (patch.name !== undefined) {
    const clean = cleanName(patch.name);
    if (!clean) throw serviceError('name_required', 'A name is required');
    if (clean.length > 80) throw serviceError('name_too_long', 'A name can be at most 80 characters');
    update.name = clean;
  }
  if (patch.relationship !== undefined) update.relationship = cleanRelationship(patch.relationship);
  if (!Object.keys(update).length) return getOwnedPerson(customerId, personId);
  const { data, error } = await supabaseAdmin.from('calendar_people').update(update).eq('id', personId).eq('customer_id', customerId).select('*').single();
  if (error) {
    if (error.code === '23505') throw serviceError('person_exists', 'You already have a person with that name', 409);
    throw error;
  }
  if (update.name) await supabaseAdmin.from('customer_personal_dates').update({ name: update.name }).eq('person_id', personId); // keep the legacy name column in step
  return data;
}

/** Deleting a person also removes their occasions (their reminders go with them). Past purchases are untouched. */
export async function deletePerson(customerId, personId) {
  const { data, error } = await supabaseAdmin.from('calendar_people').delete().eq('id', personId).eq('customer_id', customerId).select('id').maybeSingle();
  if (error) throw error;
  return !!data;
}

// ─── Personal dates / occasions CRUD (requires a real account — requireCustomerAuth) ───

export async function listPersonalDates(customerId) {
  const { data, error } = await selectPersonalDates(customerId, true);
  if (error) throw error;
  return data ?? [];
}

function validateOccasionFields({ kind, recurrence, reminderTiming, occasionLabel }) {
  if (kind !== undefined && !PERSONAL_KINDS.includes(kind)) throw serviceError('invalid_kind', `kind must be one of: ${PERSONAL_KINDS.join(', ')}`);
  if (recurrence !== undefined && !RECURRENCES.includes(recurrence)) throw serviceError('invalid_recurrence', `recurrence must be one of: ${RECURRENCES.join(', ')}`);
  if (reminderTiming !== undefined && reminderTiming !== null && !REMINDER_TIMINGS.includes(reminderTiming)) throw serviceError('invalid_reminder_timing', `reminder_timing must be one of: ${REMINDER_TIMINGS.join(', ')}`);
  if (occasionLabel && String(occasionLabel).length > 60) throw serviceError('label_too_long', 'The occasion name can be at most 60 characters');
}

/** Create an occasion for a person: pass `personId` (an existing person) or `name` (found or created, so a person is never duplicated). */
export async function createPersonalDate(customerId, { personId, name, relationship, occasionDate, kind = 'birthday', recurrence = 'yearly', occasionLabel, reminderTiming, giveOccasionKey }) {
  validateOccasionFields({ kind, recurrence, reminderTiming, occasionLabel });
  if (kind === 'other' && !(occasionLabel && String(occasionLabel).trim())) throw serviceError('occasion_label_required', 'Name this occasion (e.g. Housewarming)');
  const person = personId ? await getOwnedPerson(customerId, personId) : (await findOrCreatePerson(customerId, name, relationship)).person;

  const { data, error } = await supabaseAdmin
    .from('customer_personal_dates')
    .insert({
      customer_id: customerId,
      person_id: person.id,
      name: person.name,
      occasion_date: occasionDate,
      kind,
      recurrence,
      reminder_timing: reminderTiming ?? null,
      relationship: person.relationship,
      occasion_label: kind === 'other' ? String(occasionLabel).trim() : (occasionLabel ? String(occasionLabel).trim() : null),
      give_occasion_key: giveOccasionKey ?? null,
    })
    .select('*, person:calendar_people(id, name, relationship)')
    .single();
  if (error) throw error;
  return data;
}

export async function updatePersonalDate(customerId, dateId, patch) {
  validateOccasionFields({ kind: patch.kind, recurrence: patch.recurrence, reminderTiming: patch.reminderTiming, occasionLabel: patch.occasionLabel });
  const updateData = {};
  if (patch.personId !== undefined) {
    const person = await getOwnedPerson(customerId, patch.personId);
    updateData.person_id = person.id;
    updateData.name = person.name;
    updateData.relationship = person.relationship;
  } else if (patch.name !== undefined) {
    const { person } = await findOrCreatePerson(customerId, patch.name, patch.relationship);
    updateData.person_id = person.id;
    updateData.name = person.name;
    updateData.relationship = person.relationship;
  }
  if (patch.occasionDate !== undefined) updateData.occasion_date = patch.occasionDate;
  if (patch.kind !== undefined) updateData.kind = patch.kind;
  if (patch.recurrence !== undefined) updateData.recurrence = patch.recurrence;
  if (patch.reminderTiming !== undefined) updateData.reminder_timing = patch.reminderTiming;
  if (patch.occasionLabel !== undefined) updateData.occasion_label = patch.occasionLabel ? String(patch.occasionLabel).trim() : null;
  if (patch.giveOccasionKey !== undefined) updateData.give_occasion_key = patch.giveOccasionKey;

  const { data, error } = await supabaseAdmin
    .from('customer_personal_dates')
    .update(updateData)
    .eq('id', dateId)
    .eq('customer_id', customerId) // ownership check baked into the write itself, not a separate SELECT-then-check
    .select('*, person:calendar_people(id, name, relationship)')
    .maybeSingle();
  if (error) throw error;
  return data; // null if not found / not owned by this customer
}

export async function deletePersonalDate(customerId, dateId) {
  const { data, error } = await supabaseAdmin
    .from('customer_personal_dates')
    .delete()
    .eq('id', dateId)
    .eq('customer_id', customerId)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  return !!data;
}

// ─── Holiday preferences (per-customer on/off) ──────────────────────────────

export async function setHolidayPreference(customerId, holidayId, enabled) {
  const { error } = await supabaseAdmin
    .from('customer_holiday_preferences')
    .upsert({ customer_id: customerId, holiday_id: holidayId, enabled, updated_at: new Date().toISOString() }, { onConflict: 'customer_id,holiday_id' });
  if (error) throw error;
}

/** Every active holiday with this customer's effective enabled state — Settings screen's own list. */
export async function listHolidaysWithPreferences(customerId) {
  const [{ data: holidays, error: holidaysErr }, { data: prefs, error: prefsErr }] = await Promise.all([
    supabaseAdmin.from('gift_calendar_holidays').select('id, name_nl, name_en, country_code, is_default, sort_order').eq('active', true).order('sort_order', { ascending: true }),
    customerId
      ? supabaseAdmin.from('customer_holiday_preferences').select('holiday_id, enabled').eq('customer_id', customerId)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (holidaysErr) throw holidaysErr;
  if (prefsErr) throw prefsErr;

  const preferenceByHoliday = new Map((prefs ?? []).map((p) => [p.holiday_id, p.enabled]));
  return (holidays ?? []).map((h) => ({
    id: h.id,
    name_nl: h.name_nl,
    name_en: h.name_en,
    country_code: h.country_code,
    enabled: preferenceByHoliday.has(h.id) ? preferenceByHoliday.get(h.id) : h.is_default,
  }));
}

// ─── Reminder settings ───────────────────────────────────────────────────────

const DEFAULT_REMINDER_SETTINGS = { reminders_enabled: true, reminder_timing: '1_week', channel_email: true, channel_in_app: true };

export async function getReminderSettings(customerId) {
  const { data, error } = await supabaseAdmin
    .from('customer_gift_reminder_settings')
    .select('reminders_enabled, reminder_timing, channel_email, channel_in_app')
    .eq('customer_id', customerId)
    .maybeSingle();
  if (error) throw error;
  return data ?? DEFAULT_REMINDER_SETTINGS; // lazily-created row convention — same as lg_customer_settings
}

export async function updateReminderSettings(customerId, patch) {
  const updateData = {};
  if (patch.remindersEnabled !== undefined) updateData.reminders_enabled = patch.remindersEnabled;
  if (patch.reminderTiming !== undefined) updateData.reminder_timing = patch.reminderTiming;
  if (patch.channelEmail !== undefined) updateData.channel_email = patch.channelEmail;
  if (patch.channelInApp !== undefined) updateData.channel_in_app = patch.channelInApp;

  const { data, error } = await supabaseAdmin
    .from('customer_gift_reminder_settings')
    .upsert({ customer_id: customerId, ...DEFAULT_REMINDER_SETTINGS, ...updateData, updated_at: new Date().toISOString() }, { onConflict: 'customer_id' })
    .select('reminders_enabled, reminder_timing, channel_email, channel_in_app')
    .single();
  if (error) throw error;
  return data;
}

// ─── Admin holiday CRUD (direct user request: "a place in admin they can
// add or remove dates like the Holidays") ───────────────────────────────────

export async function adminListHolidays() {
  const { data, error } = await supabaseAdmin
    .from('gift_calendar_holidays')
    .select('*')
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function adminCreateHoliday(body) {
  const { data, error } = await supabaseAdmin.from('gift_calendar_holidays').insert(body).select('*').single();
  if (error) throw error;
  return data;
}

export async function adminUpdateHoliday(id, body) {
  const { data, error } = await supabaseAdmin
    .from('gift_calendar_holidays')
    .update({ ...body, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Soft-remove (active = false) — "remove" per the direct user request, not a hard delete (see migration 164's own comment on why). */
export async function adminRemoveHoliday(id) {
  const { data, error } = await supabaseAdmin
    .from('gift_calendar_holidays')
    .update({ active: false, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  return !!data;
}
