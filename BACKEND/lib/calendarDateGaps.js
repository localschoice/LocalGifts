/**
 * Gift Calendar annual dates check (client LG.pdf point 4, 30 Nov 2026): "We should prevent calendar occasions from becoming unavailable
 * simply because the annual dates have not been updated in time."
 *
 * Only occasions whose date Admin enters per year (rule_type 'explicit_dates': lunar / announced dates such as Suikerfeest, Diwali,
 * Burendag) can run out. Fixed, nth-weekday and Easter-based dates are computed every year and are never listed.
 * Listed: active catalogue occasions (not merged into another one) without a date for the current year, and - from 1 September
 * (Europe/Amsterdam) - without a date for next year. Pure function, no database access.
 */

export const NEXT_YEAR_WARNING_FROM_MONTH = 9; // 1 September: four months before the year runs out

/** Today's local date in Amsterdam as { year, month, day }. */
export function amsterdamToday(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now).filter((p) => p.type !== 'literal').map((p) => [p.type, Number(p.value)]));
  return { year: parts.year, month: parts.month, day: parts.day };
}

const hasDate = (holiday, year) => {
  const iso = holiday.explicit_dates?.[String(year)];
  return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso);
};

/** Occasions that need their date entered per year (and are shown in the calendar). */
export const needsYearlyDate = (h) => h?.rule_type === 'explicit_dates' && h.active !== false && h.in_catalogue !== false && !h.merged_into;

/**
 * @param {object[]} holidays gift_calendar_holidays rows
 * @param {{ now?: Date }} [opts]
 * @returns {{ checked_years: number[], next_year_window: boolean, warning_from: string, items: { id, name_nl, name_en, missing_years: number[], set_years: number[] }[] }}
 */
export function findMissingAnnualDates(holidays, { now = new Date() } = {}) {
  const today = amsterdamToday(now);
  const nextYearWindow = today.month >= NEXT_YEAR_WARNING_FROM_MONTH;
  const years = nextYearWindow ? [today.year, today.year + 1] : [today.year];
  const items = (holidays ?? [])
    .filter(needsYearlyDate)
    .map((h) => ({
      id: h.id,
      name_nl: h.name_nl,
      name_en: h.name_en,
      is_default: h.is_default ?? null,
      missing_years: years.filter((y) => !hasDate(h, y)),
      set_years: Object.keys(h.explicit_dates ?? {}).filter((y) => /^\d{4}$/.test(y)).map(Number).sort((a, b) => a - b),
    }))
    .filter((x) => x.missing_years.length)
    .sort((a, b) => a.missing_years[0] - b.missing_years[0] || String(a.name_nl).localeCompare(String(b.name_nl)));
  return {
    checked_years: years,
    next_year_window: nextYearWindow,
    warning_from: `${today.year}-${String(NEXT_YEAR_WARNING_FROM_MONTH).padStart(2, '0')}-01`,
    items,
  };
}
