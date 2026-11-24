/**
 * LocalGifts 1.0 section 9 - helpers for the Gift Calendar's link into Give and its status wording. Pure, no React.
 */

/**
 * "Find a gift" for a calendar moment: opens Give on the right Moment with the occasion and the person already known (so they are not asked again),
 * and says which calendar entry the gift is for so the purchase can be linked back to it. Same shape the reminder email/notification links use
 * (BACKEND/jobs/lgCalendarReminders.js:giveEntryPath).
 */
export function giveEntryHref(moment) {
  const params = new URLSearchParams();
  if (moment.moment_key) params.set('moment', moment.moment_key);
  if (moment.give_occasion_key) params.set('occasion', moment.give_occasion_key);
  if (moment.person_name) params.set('recipient', moment.person_name);
  if (moment.relationship) params.set('relationship', moment.relationship);
  params.set('cal_type', moment.type);
  params.set('cal_id', moment.id);
  params.set('cal_year', String(moment.year));
  if (moment.date) params.set('cal_date', moment.date);
  return `/give/wish?${params.toString()}`;
}

/** The status wording of the brief (Gift Needed / Gift Arranged / Ready to Share / Delivery Scheduled / Gift Sent): key, English fallback, tone. */
export const CALENDAR_STATUS_META = {
  needed: { key: 'calendar.status.needed', label: 'Gift needed', tone: 'bg-orange-100 text-orange-800' },
  arranged: { key: 'calendar.status.arranged', label: 'Gift arranged', tone: 'bg-sky-100 text-sky-800' },
  ready_to_share: { key: 'calendar.status.ready_to_share', label: 'Ready to share', tone: 'bg-emerald-100 text-emerald-800' },
  delivery_scheduled: { key: 'calendar.status.delivery_scheduled', label: 'Delivery scheduled', tone: 'bg-violet-100 text-violet-800' },
  sent: { key: 'calendar.status.sent', label: 'Gift sent', tone: 'bg-emerald-100 text-emerald-800' },
};

export const OCCASION_KINDS = ['birthday', 'anniversary', 'other'];
export const REMINDER_OPTIONS = ['1_month', '2_weeks', '1_week', '3_days', 'same_day'];
export const RELATIONSHIP_KEYS = ['partner', 'family', 'friend', 'colleague', 'other'];

/** The title of an occasion: "Emma's birthday" / "Emma: Housewarming" / a holiday's own name. */
export function occasionTitle(moment, locale, t) {
  if (moment.type === 'holiday') return locale === 'nl' ? moment.name_nl : moment.name_en;
  const who = moment.person_name || moment.name_en;
  if (moment.kind === 'birthday') return t('calendar.title.birthday', "{name}'s birthday").replace('{name}', who);
  if (moment.kind === 'anniversary') return t('calendar.title.anniversary', "{name}'s anniversary").replace('{name}', who);
  return `${who}: ${moment.occasion_label || t('calendar.kind.other', 'Other occasion')}`;
}
