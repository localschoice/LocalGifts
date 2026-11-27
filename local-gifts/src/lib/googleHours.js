// Store Page opening hours (client 27 Nov 2026, item 4). The API sends `google_hours` when Google has hours for the linked listing
// ({ source, weekly, days }, BACKEND/lib/googleHours.js); this folds them into the same shape the Store Page already reads
// (`weekly_hours` + single-date `special_dates`), so the status badge, the tile and the Openingstijden panel all use one source.
// Without `google_hours` the place is returned unchanged: the hours saved in LocalGifts apply.

/** @returns {object} the place, with Google's hours in place of the saved ones when present */
export function withGoogleHours(place) {
  const g = place?.google_hours;
  if (!g?.weekly) return place;
  return {
    ...place,
    weekly_hours: g.weekly,
    opening_hours: null,
    // Google's current hours for the coming seven days: one dated entry per day (a day without periods = Closed from Google)
    special_dates: (g.days ?? []).map((d) => ({ date: d.date, end_date: null, closed: d.periods.length === 0, periods: d.periods, google_special: !!d.special })),
    hours_from_google: true,
  };
}
