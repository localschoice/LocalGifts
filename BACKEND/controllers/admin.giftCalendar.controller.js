/**
 * controllers/admin.giftCalendar.controller.js
 *
 * Review-doc item 7 ("Gift Calendar") — direct user request: "create a
 * place in admin they can add or remove dates like the Holidays."
 */
import { adminListHolidays, adminCreateHoliday, adminUpdateHoliday, adminRemoveHoliday, adminAnnualDateGaps } from '../services/giftCalendar.service.js';

const RULE_TYPES = ['fixed_date', 'nth_weekday', 'easter_offset', 'explicit_dates'];

function validateHolidayBody(body, { partial = false } = {}) {
  const errors = {};
  if (!partial || body.name_nl !== undefined) {
    if (!body.name_nl || typeof body.name_nl !== 'string') errors.name_nl = 'required';
  }
  if (!partial || body.name_en !== undefined) {
    if (!body.name_en || typeof body.name_en !== 'string') errors.name_en = 'required';
  }
  if (!partial || body.rule_type !== undefined) {
    if (!RULE_TYPES.includes(body.rule_type)) errors.rule_type = `must be one of ${RULE_TYPES.join(', ')}`;
  }
  if (body.rule_type === 'fixed_date' && (!body.rule_month || !body.rule_day)) {
    errors.rule = 'fixed_date requires rule_month and rule_day';
  }
  if (body.rule_type === 'nth_weekday' && (!body.rule_month || body.rule_nth == null || body.rule_weekday == null)) {
    errors.rule = 'nth_weekday requires rule_month, rule_nth and rule_weekday';
  }
  if (body.rule_type === 'easter_offset' && body.rule_easter_offset == null) {
    errors.rule = 'easter_offset requires rule_easter_offset';
  }
  if (body.rule_type === 'explicit_dates' && (!body.explicit_dates || typeof body.explicit_dates !== 'object')) {
    errors.rule = 'explicit_dates requires an explicit_dates object, e.g. { "2026": "2026-03-20" }';
  }
  if (body.duration_days !== undefined && !(Number.isInteger(body.duration_days) && body.duration_days >= 1 && body.duration_days <= 14)) errors.duration_days = 'must be a whole number of days, 1-14';
  if (body.weekend_shift !== undefined && !['none', 'sunday_to_saturday', 'nearest_weekday'].includes(body.weekend_shift)) errors.weekend_shift = 'must be none, sunday_to_saturday or nearest_weekday';
  return errors;
}

// Only real, writable columns — never lets req.body pass through id/created_at/etc. untouched.
function pickHolidayFields(body) {
  const out = {};
  // duration_days / weekend_shift / in_catalogue: migration 243 (multi-day occasions, Koningsdag-style weekend shifts, catalogue visibility).
  for (const key of ['name_nl', 'name_en', 'country_code', 'rule_type', 'rule_month', 'rule_day', 'rule_nth', 'rule_weekday', 'rule_easter_offset', 'explicit_dates', 'give_occasion_key', 'is_default', 'active', 'sort_order', 'duration_days', 'weekend_shift', 'in_catalogue']) {
    if (body[key] !== undefined) out[key] = body[key];
  }
  return out;
}

export async function listHolidays(req, res) {
  try {
    const holidays = await adminListHolidays();
    return res.status(200).json({ holidays });
  } catch (err) {
    console.error('[admin.giftCalendar] listHolidays error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function createHoliday(req, res) {
  try {
    const errors = validateHolidayBody(req.body ?? {});
    if (Object.keys(errors).length > 0) return res.status(400).json({ errors });
    const created = await adminCreateHoliday(pickHolidayFields(req.body));
    return res.status(201).json(created);
  } catch (err) {
    console.error('[admin.giftCalendar] createHoliday error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export async function updateHoliday(req, res) {
  try {
    const errors = validateHolidayBody(req.body ?? {}, { partial: true });
    if (Object.keys(errors).length > 0) return res.status(400).json({ errors });
    const updated = await adminUpdateHoliday(req.params.id, pickHolidayFields(req.body));
    if (!updated) return res.status(404).json({ error: 'not_found' });
    return res.status(200).json(updated);
  } catch (err) {
    console.error('[admin.giftCalendar] updateHoliday error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/** "Remove" per the direct user request — a soft remove (active=false), not a hard delete; see migration 164's own comment for why. */
export async function removeHoliday(req, res) {
  try {
    const removed = await adminRemoveHoliday(req.params.id);
    if (!removed) return res.status(404).json({ error: 'not_found' });
    return res.status(204).send();
  } catch (err) {
    console.error('[admin.giftCalendar] removeHoliday error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

/** GET /api/admin/calendar-holidays/date-gaps - occasions without a date for this year (and, from 1 September, next year). */
export async function annualDateGaps(req, res) {
  try {
    return res.status(200).json(await adminAnnualDateGaps());
  } catch (err) {
    console.error('[admin.giftCalendar] annualDateGaps error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
