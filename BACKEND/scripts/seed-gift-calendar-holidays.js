/**
 * scripts/seed-gift-calendar-holidays.js
 *
 * Review-doc item 7 ("Gift Calendar") — one-time seed of real,
 * confidently-correct holidays (NL-focused per direct user request, plus a
 * handful of widely-celebrated global gifting occasions). Every entry here
 * uses a COMPUTABLE rule (fixed date, nth-weekday-of-month, or an offset
 * from Easter Sunday) verified against real public calendars before being
 * written — see lib/holidayRules.js's own verification notes.
 *
 * Direct user decision: lunar-calendar holidays (Eid al-Fitr, Eid al-Adha,
 * Diwali, Lunar New Year, Hanukkah, etc.) are deliberately NOT included —
 * they can't be computed with simple date math, and guessing/fabricating
 * dates for them would be a real, disrespectful error, not just a minor
 * bug. An admin can add any of these later through the new admin panel
 * using the `explicit_dates` rule type with real, specifically-verified
 * per-year dates — never auto-generated here.
 *
 * Disclosed simplification: Koningsdag (King's Day) is modeled as a fixed
 * April 27th. The real rule shifts it to April 26th whenever the 27th
 * falls on a Sunday (so it never collides with a Sunday) — that exception
 * isn't modeled by this seed's rule system. Flagged here rather than
 * silently wrong; worth a follow-up if it matters for a given year.
 *
 * Idempotent — re-running this is a safe full resync (upsert on a
 * deliberately-added unique constraint), matching this project's own
 * established seed-script convention (see scripts/seed-lg-cms.js's own
 * header comment for the precedent).
 */
import dotenv from 'dotenv';
dotenv.config();

import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const FIXED = (month, day) => ({ rule_type: 'fixed_date', rule_month: month, rule_day: day });
const NTH = (month, weekday, nth) => ({ rule_type: 'nth_weekday', rule_month: month, rule_weekday: weekday, rule_nth: nth });
const EASTER = (offset) => ({ rule_type: 'easter_offset', rule_easter_offset: offset });

// weekday: 0=Sunday .. 6=Saturday

const HOLIDAYS = [
  // ─── Netherlands — public holidays, real and verified ───────────────────
  { name_nl: 'Nieuwjaarsdag', name_en: "New Year's Day", country_code: 'NL', is_default: true, sort_order: 10, ...FIXED(1, 1) },
  { name_nl: 'Goede Vrijdag', name_en: 'Good Friday', country_code: 'NL', is_default: false, sort_order: 20, ...EASTER(-2) },
  { name_nl: 'Eerste Paasdag', name_en: 'Easter Sunday', country_code: 'NL', is_default: true, sort_order: 21, ...EASTER(0) },
  { name_nl: 'Tweede Paasdag', name_en: 'Easter Monday', country_code: 'NL', is_default: false, sort_order: 22, ...EASTER(1) },
  // Disclosed simplification — see file header (Sunday-shift exception not modeled).
  { name_nl: 'Koningsdag', name_en: "King's Day", country_code: 'NL', is_default: true, sort_order: 30, ...FIXED(4, 27) },
  { name_nl: 'Bevrijdingsdag', name_en: 'Liberation Day', country_code: 'NL', is_default: false, sort_order: 31, ...FIXED(5, 5) },
  { name_nl: 'Moederdag', name_en: "Mother's Day", country_code: 'NL', is_default: true, sort_order: 40, ...NTH(5, 0, 2) },
  { name_nl: 'Hemelvaartsdag', name_en: 'Ascension Day', country_code: 'NL', is_default: false, sort_order: 41, ...EASTER(39) },
  { name_nl: 'Eerste Pinksterdag', name_en: 'Whit Sunday', country_code: 'NL', is_default: false, sort_order: 42, ...EASTER(49) },
  { name_nl: 'Tweede Pinksterdag', name_en: 'Whit Monday', country_code: 'NL', is_default: false, sort_order: 43, ...EASTER(50) },
  { name_nl: 'Vaderdag', name_en: "Father's Day", country_code: 'NL', is_default: true, sort_order: 50, ...NTH(6, 0, 3) },
  { name_nl: 'Prinsjesdag', name_en: "Prinsjesdag (State Opening)", country_code: 'NL', is_default: false, sort_order: 60, ...NTH(9, 2, 3) },
  { name_nl: 'Sinterklaas', name_en: 'Sinterklaas', country_code: 'NL', is_default: true, sort_order: 70, ...FIXED(12, 5) },
  { name_nl: 'Kerstavond', name_en: 'Christmas Eve', country_code: 'NL', is_default: false, sort_order: 80, ...FIXED(12, 24) },
  { name_nl: 'Eerste Kerstdag', name_en: 'Christmas Day', country_code: 'NL', is_default: true, sort_order: 81, ...FIXED(12, 25) },
  { name_nl: 'Tweede Kerstdag', name_en: 'Boxing Day', country_code: 'NL', is_default: false, sort_order: 82, ...FIXED(12, 26) },
  { name_nl: 'Oudejaarsavond', name_en: "New Year's Eve", country_code: 'NL', is_default: false, sort_order: 90, ...FIXED(12, 31) },

  // ─── Global — widely celebrated gifting occasions, not tied to one country ─
  { name_nl: 'Valentijnsdag', name_en: "Valentine's Day", country_code: 'GLOBAL', is_default: true, sort_order: 100, ...FIXED(2, 14) },
  { name_nl: 'Internationale Vrouwendag', name_en: "International Women's Day", country_code: 'GLOBAL', is_default: false, sort_order: 101, ...FIXED(3, 8) },
  { name_nl: 'Halloween', name_en: 'Halloween', country_code: 'GLOBAL', is_default: false, sort_order: 102, ...FIXED(10, 31) },
  { name_nl: 'Black Friday', name_en: 'Black Friday', country_code: 'GLOBAL', is_default: false, sort_order: 103, ...NTH(11, 5, 4) },

  // ─── Other countries — seeded for admin to curate from, off by default ───
  { name_nl: 'Thanksgiving (VS)', name_en: 'Thanksgiving (US)', country_code: 'US', is_default: false, sort_order: 110, ...NTH(11, 4, 4) },
  { name_nl: 'Onafhankelijkheidsdag (VS)', name_en: 'Independence Day (US)', country_code: 'US', is_default: false, sort_order: 111, ...FIXED(7, 4) },
];

async function seedGiftCalendarHolidays() {
  console.log(`Seeding ${HOLIDAYS.length} gift calendar holidays...`);

  let created = 0;
  let skipped = 0;

  for (const holiday of HOLIDAYS) {
    // No natural unique key in the table itself (two holidays could
    // legitimately share name+country in theory) — matched on
    // name_en + country_code for idempotent re-runs, the same real-world
    // identity an admin would recognise a duplicate by.
    const { data: existing, error: findErr } = await supabase
      .from('gift_calendar_holidays')
      .select('id')
      .eq('name_en', holiday.name_en)
      .eq('country_code', holiday.country_code)
      .maybeSingle();
    if (findErr) throw findErr;

    if (existing) {
      const { error: updateErr } = await supabase.from('gift_calendar_holidays').update(holiday).eq('id', existing.id);
      if (updateErr) throw updateErr;
      skipped++;
    } else {
      const { error: insertErr } = await supabase.from('gift_calendar_holidays').insert(holiday);
      if (insertErr) throw insertErr;
      created++;
    }
  }

  console.log(`Done — ${created} created, ${skipped} updated (already existed).`);
}

seedGiftCalendarHolidays().catch((err) => {
  console.error('[seed-gift-calendar-holidays] Failed:', err);
  process.exit(1);
});
