// Gift Calendar v1 add-occasion sheet (client brief 26 Nov 2026, pages 4, 6, 7, 9), real browser, every API call mocked with the REAL response
// shapes (GET /api/lg/me/calendar/holiday-preferences = listHolidaysWithPreferences, /dates, /people, PUT/POST/PATCH bodies as the controller reads
// them); nothing leaves localhost. "Today" = 1 Dec 2026. Checks, NL + EN at 320 / 390 / 1280 px: four suggestions (Verjaardag, Jubileum, the two
// next annual occasions), "Meer gelegenheden" search + grouping Persoonlijk / Jaarlijks + alphabetical order + "Zelf invullen" last, personal needs
// a contact, the reminder multi-select (summary, exclusive "Geen herinnering"), save payloads (personal, annual follow, custom annual), reopening
// preserves the saved reminders (annual + editing a personal date), library date / range and automatic recurrence, no horizontal scroll.
//   APP=http://localhost:3200 node scripts/verify-calendar-v1-add.mjs     (WIDTHS=320,390,1280 LOCALES=nl,en SHOTS=/tmp/x)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { calendarResponse, upcomingResponse, PERSONAL_DATES } from './lib/calendarV1Fixtures.mjs';

const APP = process.env.APP || 'http://localhost:3200';
const SHOTS = process.env.SHOTS || '/tmp/calendar-v1-add-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); console.log('FAIL', m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };

// The 36 catalogue occasions as listHolidaysWithPreferences returns them on 1 Dec 2026 (next occurrence from the brief's date register).
const L = (id, nl, en, def, next, end = next) => ({ id, name_nl: nl, name_en: en, country_code: 'NL', enabled: def, is_default: def, in_catalogue: true, followed: false, reminder_offsets: null, duration_days: 1 + (Date.parse(end) - Date.parse(next)) / 86400000, next_date: next, end_date: end, give_occasion_key: null });
const LIBRARY = [
  L('new_year', 'Nieuwjaarsdag', "New Year's Day", true, '2027-01-01'), L('valentines', 'Valentijnsdag', "Valentine's Day", true, '2027-02-14'),
  L('cny', 'Chinees Nieuwjaar', 'Chinese New Year', true, '2027-02-06'), L('fitr', 'Suikerfeest', 'Eid al-Fitr', true, '2027-03-09'),
  L('good_friday', 'Goede Vrijdag', 'Good Friday', true, '2027-03-26'), L('easter', 'Pasen', 'Easter', true, '2027-03-28', '2027-03-29'),
  L('kings', 'Koningsdag', "King's Day", true, '2027-04-27'), L('liberation', 'Bevrijdingsdag', 'Liberation Day', true, '2027-05-05'),
  L('mothers', 'Moederdag', "Mother's Day", true, '2027-05-09'), L('ascension', 'Hemelvaart', 'Ascension Day', true, '2027-05-06'),
  L('pentecost', 'Pinksteren', 'Pentecost', true, '2027-05-16', '2027-05-17'), L('adha', 'Offerfeest', 'Eid al-Adha', true, '2027-05-16'),
  L('grandparents', 'Grootouderdag', "Grandparents' Day", true, '2027-06-04'), L('fathers', 'Vaderdag', "Father's Day", true, '2027-06-20'),
  L('friendship', 'Internationale Vriendschapsdag', 'International Friendship Day', true, '2027-07-30'), L('animal', 'Dierendag', 'World Animal Day', true, '2027-10-04'),
  L('diwali', 'Diwali', 'Diwali', true, '2027-10-29'), L('hanukkah', 'Chanoeka', 'Hanukkah', true, '2026-12-04', '2026-12-12'),
  L('sinterklaas', 'Sinterklaas', 'Sinterklaas', true, '2026-12-05'), L('kerst', 'Kerst', 'Christmas', true, '2026-12-25', '2026-12-26'),
  L('nye', 'Oudejaarsavond', "New Year's Eve", true, '2026-12-31'),
  L('compliment', 'Complimentendag', 'Compliment Day', false, '2027-03-01'), L('women', 'Internationale Vrouwendag', "International Women's Day", false, '2027-03-08'),
  L('passover', 'Pesach', 'Passover', false, '2027-04-21', '2027-04-29'), L('nursing', 'Dag van de Zorg', 'Nursing Day', false, '2027-05-12'),
  L('families', 'Dag van het Gezin', 'International Day of Families', false, '2027-05-15'), L('cleaners', 'Dag van de Schoonmaker', "Cleaners' Day", false, '2027-06-15'),
  L('keti', 'Keti Koti', 'Keti Koti', false, '2027-07-01'), L('neighbours', 'Burendag', "Neighbours' Day", false, '2027-09-18'),
  L('older', 'Dag van de Ouderen', 'International Day of Older Persons', false, '2027-10-01'), L('teachers', 'Dag van de Leraar', "Teachers' Day", false, '2027-10-05'),
  L('carers', 'Dag van de Mantelzorg', "Carers' Day", false, '2027-11-10'), L('martin', 'Sint-Maarten', "Saint Martin's Day", false, '2027-11-11'),
  L('men', 'Internationale Mannendag', "International Men's Day", false, '2027-11-19'), L('children', 'Wereldkinderdag', "World Children's Day", false, '2027-11-20'),
  L('volunteer', 'Nationale Vrijwilligersdag', 'National Volunteer Day', false, '2026-12-07'),
];
const PEOPLE = [{ id: 'p-jaap', customer_id: 'user-a', name: 'Jaap', relationship: 'friend', occasions: [] }, { id: 'p-ouders', customer_id: 'user-a', name: 'Ouders', relationship: 'family', occasions: [] }];

const T = {
  nl: { add: 'Gelegenheid toevoegen', sugg: ['Verjaardag', 'Jubileum', 'Chanoeka', 'Sinterklaas'], more: 'Meer gelegenheden', personal: 'Persoonlijk', annual: 'Jaarlijks', custom: 'Zelf invullen',
    search: 'kerst', searchHit: 'Kerst', none: 'Geen herinnering', def: '7 dagen', three: '30 dagen, 7 dagen, 1 dag', two: '7 dagen, 1 dag', fourteen: '14 dagen', personErr: 'Selecteer een persoon of voeg iemand toe',
    who: 'Voor wie?', auto: 'Automatisch, elk jaar', sintDate: '5 december 2026', kerstDate: '25 december – 26 december 2026', optional: 'Optioneel', newPerson: '+ Nieuwe persoon toevoegen', housewarming: 'Housewarming' },
  en: { add: 'Add occasion', sugg: ['Birthday', 'Anniversary', 'Hanukkah', 'Sinterklaas'], more: 'More occasions', personal: 'Personal', annual: 'Annual', custom: 'Enter your own',
    search: 'christ', searchHit: 'Christmas', none: 'No reminder', def: '7 days', three: '30 days, 7 days, 1 day', two: '7 days, 1 day', fourteen: '14 days', personErr: 'Select a person or add a new one',
    who: 'Who is it for?', auto: 'Automatic, every year', sintDate: '5 December 2026', kerstDate: '25 December – 26 December 2026', optional: 'Optional', newPerson: '+ Add a new person', housewarming: 'Housewarming' },
};

async function open(browser, width, locale) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 760 } });
  await ctx.clock.setFixedTime(new Date('2026-12-01T10:00:00+01:00'));
  await ctx.addInitScript(({ l, s }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, s: SESSION });
  // Server state the mocks keep, like the real backend: personal dates (Jaap's birthday with three offsets + a named occasion) and preferences.
  const st = {
    writes: [],
    dates: [
      ...PERSONAL_DATES.map((d) => (d.id === 'jaap' ? { ...d, reminder_offsets: [30, 7, 1], reminder_timing: '1_month' } : { ...d, reminder_offsets: null })),
      { id: 'hw', customer_id: 'user-a', person_id: 'p-ouders', name: 'Ouders', occasion_date: '2027-04-10', kind: 'other', recurrence: 'once', reminder_timing: null, reminder_offsets: null, occasion_label: 'Housewarming', person: { id: 'p-ouders', name: 'Ouders', relationship: 'family' } },
    ],
    prefs: {},
  };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    if (m !== 'GET') st.writes.push({ m, p, body });
    if (p === '/api/lg/calendar') { const month = url.searchParams.get('month'); return json(month ? calendarResponse(month) : upcomingResponse()); }
    if (p === '/api/lg/me/calendar/dates' && m === 'GET') return json({ dates: st.dates });
    if (p === '/api/lg/me/calendar/dates' && m === 'POST') { const row = { id: `new-${st.dates.length}`, person_id: body.scope === 'annual' ? null : body.person_id ?? 'p-new', ...body }; st.dates.push(row); return json(row, 201); }
    if (p.startsWith('/api/lg/me/calendar/dates/') && m === 'PATCH') { const id = p.split('/').pop(); const d = st.dates.find((x) => x.id === id); Object.assign(d, body); return json(d); }
    if (p === '/api/lg/me/calendar/people') return json({ people: PEOPLE });
    if (p === '/api/lg/me/calendar/holiday-preferences') return json({ holidays: LIBRARY.map((h) => (st.prefs[h.id] ? { ...h, enabled: st.prefs[h.id].enabled, followed: st.prefs[h.id].enabled, reminder_offsets: st.prefs[h.id].reminder_offsets ?? null } : h)) });
    if (p.startsWith('/api/lg/me/calendar/holiday-preferences/') && m === 'PUT') { st.prefs[p.split('/').pop()] = body; return route.fulfill({ status: 204, headers: cors }); }
    if (p === '/api/lg/me/calendar/reminder-settings') return json({ reminders_enabled: true, reminder_timing: '1_week', channel_email: true, channel_in_app: true });
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: 'user-a', email: USER.email, first_name: 'QA', onboarding_completed_at: '2026-01-01T00:00:00Z' });
    if (p === '/api/business/me') return json({ error: 'not_a_business' }, 403);
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  await page.goto(`${APP}/calendar`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('calendar-view-toggle').waitFor({ timeout: 180000 });
  return { ctx, page, st, errs };
}

const texts = (loc) => loc.evaluateAll((els) => els.map((e) => e.textContent.trim()));
const lastWrite = (st, m, re) => [...st.writes].reverse().find((w) => w.m === m && re.test(w.p));

const browser = await chromium.launch();
for (const width of (process.env.WIDTHS || '320,390,1280').split(',').map(Number)) {
  for (const locale of (process.env.LOCALES || 'nl,en').split(',')) {
    const tag = `${width}px ${locale}`; const c = T[locale];
    const { ctx, page, st, errs } = await open(browser, width, locale);
    const collator = new Intl.Collator(locale, { sensitivity: 'base' });
    const openSheet = async () => { await page.getByRole('button', { name: c.add }).last().click(); await page.getByTestId('occ-save').waitFor(); await page.getByTestId('occ-suggestions').locator('[data-testid^="occ-suggestion-hol-"]').nth(1).waitFor(); };
    const closeSheet = async () => { await page.keyboard.press('Escape'); await page.getByTestId('occ-save').waitFor({ state: 'detached' }).catch(() => {}); await page.waitForTimeout(300); };
    const summary = () => page.getByTestId('occ-reminders-summary').innerText();
    try {
      // ── Suggestions ──
      await openSheet();
      const sugg = await texts(page.getByTestId('occ-suggestions').locator('[data-testid^="occ-suggestion-"]'));
      ok(JSON.stringify(sugg) === JSON.stringify(c.sugg), `${tag} four suggestions ${sugg}`);
      ok(await page.getByTestId('occ-more').innerText().then((s) => s.includes(c.more)), `${tag} "${c.more}"`);
      ok((await page.getByTestId('occ-reminders').count()) === 0, `${tag} fields appear only after choosing an occasion`);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-1-suggestions.png` });

      // ── More occasions: groups, alphabetical, custom last, search ──
      await page.getByTestId('occ-more').click();
      const panel = page.getByTestId('occ-more-panel');
      const pNames = await texts(panel.getByTestId('occ-group-personal').getByTestId('occ-option-name'));
      const aNames = await texts(panel.getByTestId('occ-group-annual').getByTestId('occ-option-name'));
      ok((await panel.getByTestId('occ-group-personal').locator('h4').innerText()).toLowerCase() === c.personal.toLowerCase(), `${tag} group heading ${c.personal}`);
      ok((await panel.getByTestId('occ-group-annual').locator('h4').innerText()).toLowerCase() === c.annual.toLowerCase(), `${tag} group heading ${c.annual}`);
      ok(pNames.includes(c.sugg[0]) && pNames.includes(c.sugg[1]) && pNames.includes(c.housewarming), `${tag} personal group has birthday, anniversary and the own "Housewarming" (${pNames})`);
      ok(aNames.length === 36, `${tag} all 36 annual occasions (${aNames.length})`);
      ok(JSON.stringify(pNames) === JSON.stringify([...pNames].sort(collator.compare)) && JSON.stringify(aNames) === JSON.stringify([...aNames].sort(collator.compare)), `${tag} alphabetical within each group`);
      const order = await panel.locator('[data-testid="occ-group-personal"], [data-testid="occ-group-annual"], [data-testid="occ-custom"]').evaluateAll((els) => els.map((e) => e.dataset.testid));
      ok(order.join() === 'occ-group-personal,occ-group-annual,occ-custom', `${tag} Personal, Annual, then Enter your own last (${order})`);
      ok((await panel.getByTestId('occ-custom').innerText()).includes(c.custom), `${tag} "${c.custom}"`);
      ok((await panel.getByTestId('occ-option-hol-passover').innerText()).includes(c.optional), `${tag} optional occasion marked "${c.optional}"`);
      ok((await page.locator('[role="tab"], [data-testid^="occ-tab"]').filter({ hasText: c.personal }).count()) === 0, `${tag} no category tabs`);
      await page.getByTestId('occ-search').fill(c.search);
      const hits = await texts(panel.getByTestId('occ-option-name'));
      ok(hits.length === 1 && hits[0] === c.searchHit, `${tag} search "${c.search}" -> ${hits}`);
      await page.getByTestId('occ-search').fill('zzzz');
      ok((await panel.getByTestId('occ-option-name').count()) === 0 && (await panel.getByTestId('occ-custom').isVisible()), `${tag} no results, custom still offered`);
      await page.getByTestId('occ-search').fill(c.search);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/${width}-${locale}-2-more-search.png` });
      await panel.getByTestId('occ-option-hol-kerst').click();
      ok((await page.getByTestId('occ-library-date').innerText()).includes(c.kerstDate), `${tag} Kerst: library date range "${await page.getByTestId('occ-library-date').innerText()}"`);
      ok((await page.getByTestId('occ-selected-extra').innerText()).includes(c.searchHit), `${tag} chosen occasion shown as a selected chip`);
      await closeSheet();

      // ── Personal: needs a contact; reminders multi-select; payload ──
      await openSheet();
      await page.getByTestId('occ-suggestion-kind-birthday').click();
      ok((await page.locator('#occ-person-h').innerText()) === c.who, `${tag} "${c.who}"`);
      ok((await page.getByTestId('occ-person-new').innerText()).trim() === c.newPerson, `${tag} "${c.newPerson}"`);
      ok((await summary()) === c.def, `${tag} default reminder = customer setting (${await summary()})`);
      await page.getByTestId('occ-save').click();
      ok((await page.getByTestId('occ-error').innerText()) === c.personErr, `${tag} personal occasion requires a contact`);
      ok(!lastWrite(st, 'POST', /calendar\/dates$/), `${tag} nothing saved without a contact`);
      await page.getByTestId('occ-person-new').click();
      await page.getByTestId('occ-name').fill('Emma');
      await page.getByTestId('occ-date').fill('2027-03-14');
      await page.getByTestId('occ-reminders-toggle').click();
      await page.getByTestId('occ-remind-30').click();
      await page.getByTestId('occ-remind-1').click();
      ok((await summary()) === c.three, `${tag} collapsed field shows the values "${await summary()}"`);
      await page.getByTestId('occ-remind-none').click();
      const checked = await page.locator('[data-testid^="occ-remind-"]').evaluateAll((els) => els.filter((e) => e.getAttribute('aria-checked') === 'true').map((e) => e.dataset.testid));
      ok(checked.join() === 'occ-remind-none' && (await summary()) === c.none, `${tag} "${c.none}" is exclusive (${checked})`);
      await page.getByTestId('occ-remind-7').click();
      await page.getByTestId('occ-remind-1').click();
      ok((await page.getByTestId('occ-remind-none').getAttribute('aria-checked')) === 'false' && (await summary()) === c.two, `${tag} picking a day clears "${c.none}" (${await summary()})`);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/${width}-${locale}-3-personal-reminders.png` });
      const box = await page.getByTestId('occ-reminders').boundingBox();
      ok(box.x >= 0 && box.x + box.width <= width + 0.5, `${tag} reminder field fits the screen`);
      await page.getByTestId('occ-save').click();
      await page.getByTestId('occ-save').waitFor({ state: 'detached' });
      const post = lastWrite(st, 'POST', /calendar\/dates$/)?.body;
      ok(post && post.name === 'Emma' && post.kind === 'birthday' && post.occasion_date === '2027-03-14' && post.recurrence === 'yearly' && JSON.stringify(post.reminder_offsets) === '[7,1]' && !post.person_id, `${tag} personal save payload ${JSON.stringify(post)}`);

      // ── Annual library occasion: library date, automatic recurrence, no person; follow + offsets; reopen preserves ──
      await openSheet();
      await page.getByTestId('occ-suggestion-hol-sinterklaas').click();
      ok((await page.getByTestId('occ-library-date').innerText()).includes(c.sintDate), `${tag} Sinterklaas library date`);
      ok((await page.getByTestId('occ-repeat-hint').innerText()) === c.auto && (await page.getByTestId('occ-repeat').count()) === 0, `${tag} annual repeats automatically`);
      ok((await page.locator('#occ-person-h').count()) === 0, `${tag} v1: no person on an annual occasion`);
      await page.getByTestId('occ-reminders-toggle').click();
      await page.getByTestId('occ-remind-7').click(); // off
      await page.getByTestId('occ-remind-14').click();
      ok((await summary()) === c.fourteen, `${tag} annual reminders ${await summary()}`);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/${width}-${locale}-4-annual.png` });
      await page.getByTestId('occ-save').click();
      await page.getByTestId('occ-save').waitFor({ state: 'detached' });
      const put = lastWrite(st, 'PUT', /holiday-preferences\/sinterklaas$/)?.body;
      ok(put && put.enabled === true && JSON.stringify(put.reminder_offsets) === '[14]', `${tag} annual save = follow with offsets ${JSON.stringify(put)}`);
      await openSheet();
      await page.getByTestId('occ-suggestion-hol-sinterklaas').click();
      ok((await summary()) === c.fourteen, `${tag} reopening Sinterklaas keeps "${c.fourteen}" (${await summary()})`);
      await closeSheet();

      // ── Custom: personal or annual, private, no person for annual ──
      await openSheet();
      await page.getByTestId('occ-more').click();
      await page.getByTestId('occ-custom').click();
      await page.getByTestId('occ-custom-name').fill('Clubfeest');
      await page.getByTestId('occ-custom-scope-personal').click();
      ok((await page.locator('#occ-person-h').count()) === 1, `${tag} custom personal asks who it is for`);
      await page.getByTestId('occ-custom-scope-annual').click();
      ok((await page.locator('#occ-person-h').count()) === 0, `${tag} custom annual has no person`);
      await page.getByTestId('occ-date').fill('2027-06-12');
      await page.getByTestId('occ-repeat').click(); // yearly -> once
      if (width === 390) await page.screenshot({ path: `${SHOTS}/${width}-${locale}-5-custom.png` });
      await page.getByTestId('occ-save').click();
      await page.getByTestId('occ-save').waitFor({ state: 'detached' });
      const custom = lastWrite(st, 'POST', /calendar\/dates$/)?.body;
      ok(custom && custom.scope === 'annual' && custom.occasion_label === 'Clubfeest' && custom.recurrence === 'once' && custom.occasion_date === '2027-06-12' && !custom.name && !custom.person_id, `${tag} custom annual payload ${JSON.stringify(custom)}`);

      // ── Edit a saved personal occasion: its reminders are preserved, an edit saves them ──
      await page.locator('button[data-date="2026-12-05"]').click();
      await page.keyboard.press('Escape');
      await page.getByTestId('cal-occasion-title').filter({ hasText: 'Jaap' }).first().click();
      await page.getByTestId('occ-save').waitFor();
      ok((await page.getByTestId('occ-person-p-jaap').getAttribute('aria-pressed')) === 'true', `${tag} edit: person kept`);
      ok((await summary()) === c.three, `${tag} edit: saved reminders shown "${await summary()}"`);
      ok((await page.getByTestId('occ-option-hol-sinterklaas').count()) === 0 && (await page.getByTestId('occ-suggestion-hol-sinterklaas').count()) === 0, `${tag} edit: no annual library options`);
      await page.getByTestId('occ-reminders-toggle').click();
      await page.getByTestId('occ-remind-none').click();
      await page.getByTestId('occ-save').click();
      await page.getByTestId('occ-save').waitFor({ state: 'detached' });
      const patch = lastWrite(st, 'PATCH', /calendar\/dates\/jaap$/)?.body;
      ok(patch && JSON.stringify(patch.reminder_offsets) === '[]' && patch.person_id === 'p-jaap' && patch.kind === 'birthday', `${tag} edit payload ${JSON.stringify(patch)}`);
      await page.waitForTimeout(500);
      await page.getByTestId('cal-occasion-title').filter({ hasText: 'Jaap' }).first().click();
      await page.getByTestId('occ-save').waitFor();
      ok((await summary()) === c.none, `${tag} reopen after edit: "${c.none}"`);
      await closeSheet();

      const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
      ok(scrollW <= width + 1, `${tag} no horizontal scroll (${scrollW})`);
      ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`);
    } catch (e) {
      fail += 1; fails.push(`${tag} ${e.message.split('\n')[0]}`); console.log('ERROR', tag, e.message.split('\n')[0]);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-error.png` }).catch(() => {});
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) console.log(fails.join('\n'));
process.exit(fail ? 1 : 0);
