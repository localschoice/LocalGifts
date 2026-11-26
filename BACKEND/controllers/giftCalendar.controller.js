/**
 * controllers/giftCalendar.controller.js
 *
 * Gift Calendar (review-doc item 7; LocalGifts 1.0 section 9). The list endpoint is guest-viewable (optionalCustomerAuth, routes/lg.js — holidays
 * only for a guest); every other endpoint here requires a real account (requireCustomerAuth, routes/lg.customer.js) — people, occasions,
 * preferences and reminder settings are all per-customer data with nothing meaningful to show a guest.
 */
import {
  listCalendarMoments,
  listStandaloneGifts,
  getCalendarProgress,
  listPeople,
  createPerson,
  updatePerson,
  deletePerson,
  listPersonalDates,
  createPersonalDate,
  updatePersonalDate,
  deletePersonalDate,
  listHolidaysWithPreferences,
  setHolidayPreference,
  getReminderSettings,
  updateReminderSettings,
} from '../services/giftCalendar.service.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (iso) => DATE_RE.test(iso) && !Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso;

/** Wraps a handler: service errors carry their own status + code; anything else is a 500. */
const handle = (name, fn) => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (err) {
    if (err?.status && err?.code) return res.status(err.status).json({ error: err.code, message: err.message });
    console.error(`[giftCalendar] ${name} error:`, err);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// ?month=YYYY-MM returns every occurrence within that whole month (for a grid view) instead of just each item's single next-upcoming one.
// Malformed/missing falls back to the original "what's coming up" mode.
function parseMonthRange(monthParam) {
  if (!monthParam || !/^\d{4}-\d{2}$/.test(monthParam)) return null;
  const [year, month] = monthParam.split('-').map(Number);
  if (month < 1 || month > 12) return null;
  const rangeStart = new Date(Date.UTC(year, month - 1, 1));
  const rangeEnd = new Date(Date.UTC(year, month, 0)); // day 0 of next month = last day of this month
  return { rangeStart, rangeEnd };
}

export const getCalendar = handle('getCalendar', async (req, res) => {
  const customerId = req.customer?.customerId ?? null;
  const range = parseMonthRange(req.query.month);
  const [moments, progress, standalone] = await Promise.all([
    listCalendarMoments({ customerId, rangeStart: range?.rangeStart, rangeEnd: range?.rangeEnd }),
    customerId ? getCalendarProgress(customerId, range ? range.rangeStart.getUTCFullYear() : undefined) : Promise.resolve(null),
    // Gift Calendar v1: Gifts with a scheduled date that are not under an occasion (month view only)
    customerId && range ? listStandaloneGifts(customerId, range.rangeStart, range.rangeEnd) : Promise.resolve(null),
  ]);
  return res.status(200).json({ moments, progress, signed_in: !!customerId, ...(standalone ? { standalone_gifts: standalone } : {}) });
});

// ─── People ─────────────────────────────────────────────────────────────────

export const getPeople = handle('getPeople', async (req, res) => res.status(200).json({ people: await listPeople(req.customer.customerId) }));

export const postPerson = handle('postPerson', async (req, res) => {
  const { name, relationship } = req.body ?? {};
  const { person, created } = await createPerson(req.customer.customerId, { name, relationship });
  return res.status(created ? 201 : 200).json({ ...person, already_existed: !created });
});

export const patchPerson = handle('patchPerson', async (req, res) => {
  const { name, relationship } = req.body ?? {};
  return res.status(200).json(await updatePerson(req.customer.customerId, req.params.personId, { name, relationship }));
});

export const removePerson = handle('removePerson', async (req, res) => {
  const deleted = await deletePerson(req.customer.customerId, req.params.personId);
  if (!deleted) return res.status(404).json({ error: 'not_found' });
  return res.status(204).send();
});

// ─── Occasions (personal dates) ─────────────────────────────────────────────

export const getPersonalDates = handle('getPersonalDates', async (req, res) => res.status(200).json({ dates: await listPersonalDates(req.customer.customerId) }));

export const postPersonalDate = handle('postPersonalDate', async (req, res) => {
  const { person_id, name, occasion_date, relationship, occasion_label, give_occasion_key, kind, recurrence, reminder_timing, reminder_offsets, scope } = req.body ?? {};
  const ownAnnual = scope === 'annual'; // the customer's own yearly occasion, no person (migration 243 add sheet)
  if (!ownAnnual && !person_id && (!name || typeof name !== 'string' || !name.trim())) return res.status(400).json({ error: 'name_required' });
  if (!occasion_date || !isRealDate(occasion_date)) return res.status(400).json({ error: 'occasion_date_required', message: 'occasion_date must be a real date, YYYY-MM-DD' });
  const created = await createPersonalDate(req.customer.customerId, {
    personId: person_id || undefined,
    name: typeof name === 'string' ? name.trim() : undefined,
    relationship: relationship || null,
    occasionDate: occasion_date,
    kind: kind ?? undefined,
    recurrence: recurrence ?? undefined,
    reminderTiming: reminder_timing ?? undefined,
    reminderOffsets: reminder_offsets,
    occasionLabel: occasion_label || null,
    giveOccasionKey: give_occasion_key || null,
    scope: ownAnnual ? 'annual' : 'personal',
  });
  return res.status(201).json(created);
});

export const patchPersonalDate = handle('patchPersonalDate', async (req, res) => {
  const { person_id, name, occasion_date, relationship, occasion_label, give_occasion_key, kind, recurrence, reminder_timing, reminder_offsets, scope } = req.body ?? {};
  if (occasion_date !== undefined && !isRealDate(occasion_date)) return res.status(400).json({ error: 'invalid_occasion_date', message: 'occasion_date must be a real date, YYYY-MM-DD' });
  const updated = await updatePersonalDate(req.customer.customerId, req.params.dateId, {
    personId: person_id,
    name: name !== undefined ? String(name).trim() : undefined,
    occasionDate: occasion_date,
    relationship,
    kind,
    recurrence,
    reminderTiming: reminder_timing,
    reminderOffsets: reminder_offsets,
    occasionLabel: occasion_label,
    giveOccasionKey: give_occasion_key,
    scope: scope === 'annual' ? 'annual' : undefined,
  });
  if (!updated) return res.status(404).json({ error: 'not_found' });
  return res.status(200).json(updated);
});

export const removePersonalDate = handle('removePersonalDate', async (req, res) => {
  const deleted = await deletePersonalDate(req.customer.customerId, req.params.dateId);
  if (!deleted) return res.status(404).json({ error: 'not_found' });
  return res.status(204).send();
});

// ─── Holiday preferences + reminder settings ────────────────────────────────

export const getHolidayPreferences = handle('getHolidayPreferences', async (req, res) => res.status(200).json({ holidays: await listHolidaysWithPreferences(req.customer.customerId) }));

export const putHolidayPreference = handle('putHolidayPreference', async (req, res) => {
  const { enabled, reminder_offsets } = req.body ?? {};
  if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'enabled_required' });
  // reminder_offsets (optional): days before, e.g. [7, 1]; [] = no reminder. Saved with the followed holiday (migration 243).
  await setHolidayPreference(req.customer.customerId, req.params.holidayId, enabled, reminder_offsets);
  return res.status(204).send();
});

export const getGiftReminderSettings = handle('getGiftReminderSettings', async (req, res) => res.status(200).json(await getReminderSettings(req.customer.customerId)));

export const patchGiftReminderSettings = handle('patchGiftReminderSettings', async (req, res) => {
  const { reminders_enabled, reminder_timing, channel_email, channel_in_app } = req.body ?? {};
  const VALID_TIMINGS = ['1_month', '2_weeks', '1_week', '3_days', 'same_day'];
  if (reminder_timing !== undefined && !VALID_TIMINGS.includes(reminder_timing)) return res.status(400).json({ error: 'invalid_reminder_timing' });
  const updated = await updateReminderSettings(req.customer.customerId, {
    remindersEnabled: reminders_enabled,
    reminderTiming: reminder_timing,
    channelEmail: channel_email,
    channelInApp: channel_in_app,
  });
  return res.status(200).json(updated);
});
