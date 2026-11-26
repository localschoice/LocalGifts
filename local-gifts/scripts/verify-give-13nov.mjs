// ONE MASTER 13 Nov 2026 §02-05 - Give 1.0 final in a real browser, NL + EN, phone / tablet / desktop.
// Step 1: nine moments row-major, direct moments advance, broad moments refine inline (4 chips + Anders + free text + Volgende), Overslaan
// = null moment, deep link with a valid occasion opens Step 2, an unknown one does not. Step 2: Budget starts on Alles (no "Required"),
// compact Aanbod subgroups, cuisines / diet only inside Eten & drinken, long Gift Type names, five first features, inline location +
// radius, Jouw selectie incl. occasion + radius, counts only on options, confirmed zero disables "Toon cadeaus" with direct fixes, a counts
// failure is shown as unavailable (never as 0). Production build on :3100; backend stub on :3001; every other host aborted.
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/give-13nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const o = (key, nl, en) => ({ key, label_nl: nl, label_en: en, icon_key: null });
const mom = (key, code, nl, en, refine = []) => ({ key, code, label_nl: nl, label_en: en, icon_key: null, is_self: key === 'for_myself', wishes: { primary: [], secondary: [] }, occasion_keys: [], refinement_keys: refine });
const MOMENTS = [
  mom('birthday', 'M01', 'Verjaardag', 'Birthday'), mom('thank_you', 'M05', 'Bedankt', 'Thank You'), mom('just_because', 'M08', 'Zomaar', 'Just Because'),
  mom('for_myself', 'M09', 'Voor mezelf', 'For Myself'), mom('holidays', 'M02', 'Feestdagen', 'Holidays', ['christmas', 'sinterklaas', 'new_year', 'easter']),
  mom('celebrate', 'M03', 'Iets te vieren', 'Something to Celebrate', ['graduated', 'birth', 'new_job', 'anniversary']),
  mom('love', 'M04', 'Liefde & samen', 'Love & Together', ['valentines', 'wedding_day', 'anniversary', 'thinking_of_you']),
  mom('support', 'M06', 'Steuntje in de rug', 'A Little Support', ['get_well', 'strength', 'pick_me_up', 'here_for_you']),
  mom('new_beginning', 'M07', 'Succes & nieuwe start', 'Success & New Start', ['new_job', 'moving', 'graduation', 'retirement']),
];
const OCCASIONS = [o('christmas', 'Kerst', 'Christmas'), o('sinterklaas', 'Sinterklaas', 'St Nicholas'), o('new_year', 'Nieuwjaar', 'New Year'), o('easter', 'Pasen', 'Easter'),
  o('graduated', 'Geslaagd', 'Passed'), o('birth', 'Geboorte', 'New Baby'), o('new_job', 'Nieuwe baan', 'New Job'), o('anniversary', 'Jubileum', 'Anniversary'),
  o('valentines', 'Valentijnsdag', "Valentine's Day"), o('wedding_day', 'Trouwdag', 'Wedding Anniversary'), o('thinking_of_you', 'Ik denk aan je', 'Thinking of You'),
  o('get_well', 'Beterschap', 'Get Well Soon'), o('strength', 'Sterkte', 'Strength'), o('pick_me_up', 'Opkikker', 'Pick-Me-Up'), o('here_for_you', 'Ik ben er voor je', "I'm Here for You"),
  o('moving', 'Verhuizing', 'New Home'), o('graduation', 'Afstuderen', 'Graduation'), o('retirement', 'Pensioen', 'Retirement')];
const TAX = {
  taxonomyVersion: '2026-11-13T00:00:00.000Z', moments: MOMENTS, occasions: OCCASIONS,
  preferences: [
    { key: 'all', code: 'A', label_nl: 'Alles', label_en: 'Everything', is_all: true }, { key: 'food', code: 'B', label_nl: 'Eten & drinken', label_en: 'Food & Drink', is_all: false },
    { key: 'relax', code: 'C', label_nl: 'Ontspanning', label_en: 'Relaxation', is_all: false }, { key: 'experience', code: 'D', label_nl: 'Een belevenis', label_en: 'An Experience', is_all: false },
    { key: 'physical', code: 'E', label_nl: 'Iets tastbaars', label_en: 'Something Tangible', is_all: false }, { key: 'together', code: 'F', label_nl: 'Samen genieten', label_en: 'Enjoy Together', is_all: false },
    { key: 'sport', code: 'G', label_nl: 'Iets actiefs', label_en: 'Get Active', is_all: false }, { key: 'value', code: 'H', label_nl: 'Laat ze zelf kiezen', label_en: 'Let Them Choose', is_all: false },
  ],
  goals: [], wish_categories: [], wishes: [], relationships: [], participant_options: [], refinement_groups: [], limits: { max_explicit_wishes: 5 },
  step2: {
    who: [o('for_one', 'Voor één', 'For One'), o('for_two', 'Voor twee', 'For Two'), o('with_children', 'Met kinderen', 'With Children'), o('for_group', 'Voor een groep', 'For a Group')],
    offer_groups: [
      { ...o('A', 'Eten & drinken', 'Food & Drink'), offers: [o('dinner', 'Uit eten / Diner', 'Dining Out / Dinner'), o('high_tea', 'High tea', 'High Tea')] },
      { ...o('B', 'Ontspanning & verzorging', 'Relaxation & Personal Care'), offers: [o('massage', 'Massage', 'Massage')] },
      { ...o('C', 'Belevenissen', 'Experiences'), offers: [o('day_out', 'Dagje uit', 'Day Out')] },
      { ...o('D', 'Winkels & producten', 'Shops & Products'), offers: [o('flowers_plants', 'Bloemen & planten', 'Flowers & Plants')] },
    ],
    cuisines: ['italian:Italiaans:Italian', 'thai:Thais:Thai'].map((x) => { const [k, n, e] = x.split(':'); return o(k, n, e); }),
    diets: [o('vegan', 'Veganistisch', 'Vegan')],
    environment: [o('beach', 'Aan het strand', 'By the Beach'), o('water', 'Aan het water', 'By the Water'), o('city_centre', 'Centrum', 'City Centre'), o('nature', 'In de natuur', 'In Nature')],
    accessibility: [o('wheelchair', 'Rolstoelvriendelijk', 'Wheelchair Friendly'), o('low_sensory', 'Prikkelarme omgeving', 'Low-Sensory Environment')],
    facilities: [o('terrace', 'Terras', 'Terrace'), o('parking', 'Parkeergelegenheid', 'Parking Available')], services: [o('pickup', 'Afhalen', 'Pickup')],
    interest_offer_groups: { food: ['A'], relax: ['B'], experience: ['C', 'B'], physical: ['D'], value: ['A', 'B', 'C', 'D'] },
  },
};
const countsReq = [];
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale,idempotency-key', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const url = new URL(req.url, 'http://x'); const p = url.pathname;
  if (p === '/api/lg/give/taxonomy3') return send(200, TAX);
  if (p === '/api/lg/give/counts3') {
    const q = Object.fromEntries(url.searchParams); countsReq.push(q);
    // "Met wie?" removed (26 Nov 2026): zero / failure are triggered through Locatie & kenmerken instead; counts3 has no "who" key.
    if ((q.facilities ?? '').includes('parking')) return send(500, { error: 'boom' });
    const zero = (q.environment ?? '').includes('nature');
    return send(200, { counts: { offer: { dinner: 2, high_tea: 1, massage: 1, day_out: 1, flowers_plants: 1 }, cuisine: { italian: 1, thai: 1 }, diet: { vegan: 1 },
      environment: { beach: 1, water: 1, city_centre: 2, nature: 0 }, accessibility: { wheelchair: 2, low_sensory: 0 }, facility: { terrace: 3, parking: 1 }, service: { pickup: 1 }, gift_type: { value: 3, offer: 4 } }, current_total: zero ? 0 : 5 });
  }
  if (p === '/api/lg/give/match3') return send(200, { overall_top3: [], explore_more: [], top3_by_category: [], total_matches: 0, empty_state_code: 'no_matches', empty_state_actions: [], echo: {}, versions: {} });
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/business/me') return send(403, { error: 'not_a_business' });
  return send(200, []);
});
await new Promise((r) => api.listen(3001, r));

const L = {
  nl: { order: ['Verjaardag', 'Bedankt', 'Zomaar', 'Voor mezelf', 'Feestdagen', 'Iets te vieren', 'Liefde & samen', 'Steuntje in de rug', 'Succes & nieuwe start'], xmas: 'Kerst', skip: 'Overslaan', other: 'Anders',
    req: /Verplicht/, alles: 'Alles', typeV: 'Cadeautegoed — Zelf kiezen', typeO: 'Verrassing — Voor jou gekozen', active: 'Iets actiefs', unavail: 'niet beschikbaar', zero: 'Geen cadeaus' },
  en: { order: ['Birthday', 'Thank You', 'Just Because', 'For Myself', 'Holidays', 'Something to Celebrate', 'Love & Together', 'A Little Support', 'Success & New Start'], xmas: 'Christmas', skip: 'Skip', other: 'Other',
    req: /Required/, alles: 'Any', typeV: 'Gift Credit — Choice', typeO: 'Surprise — Chosen for You', active: 'Get Active', unavail: 'unavailable', zero: 'No Gifts' },
};
const browser = await engine.launch();
const WIDTHS = (process.env.WIDTHS || '320,375,430,768,1280').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const T = L[locale]; const tag = `${width}px ${locale}`;
    const ctx = await browser.newContext(ctxOptions(width, 900));
    await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
    await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const store = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give3-answers') || '{}').state ?? {});
    const noH = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    const goWish = async (q = '') => { await page.goto(`${APP}/give/wish${q}`, { waitUntil: 'networkidle' }); await page.locator('[data-testid^=give1-moment-]').first().waitFor({ timeout: 20000 }).catch(() => {}); };

    // ── Step 1 ──
    await goWish();
    const labels = (await page.locator('[data-testid^=give1-moment-]').allInnerTexts()).map((x) => x.trim());
    ok(JSON.stringify(labels) === JSON.stringify(T.order), `${tag} nine moments in row-major order ${labels.join(' / ')}`);
    await page.getByTestId('give1-moment-birthday').click();
    await page.waitForURL(/\/give\/personalise/, { timeout: 10000 }).catch(() => {});
    ok(page.url().includes('/give/personalise') && (await store()).momentKey === 'birthday', `${tag} direct moment advances to Step 2`);
    await goWish();
    await page.getByTestId('give1-moment-holidays').click(); await page.waitForTimeout(300);
    ok(page.url().includes('/give/wish') && await page.getByTestId('give1-refine').count() === 1, `${tag} broad moment stays and offers refinements`);
    const chipTxt = (await page.locator('[data-testid^=give1-refine-]:not([data-testid=give1-refine-next]):not([data-testid=give1-refine-other-text])').allInnerTexts()).map((x) => x.trim());
    ok(chipTxt.length === 5 && chipTxt[0] === T.xmas && chipTxt[4] === T.other, `${tag} four chips + ${T.other}: ${chipTxt.join(', ')}`);
    await page.getByTestId('give1-refine-christmas').click(); await page.waitForTimeout(200);
    ok((await store()).occasionKey === 'christmas', `${tag} chip selects the canonical occasion`);
    await page.getByTestId('give1-refine-christmas').click(); await page.waitForTimeout(200);
    ok((await store()).occasionKey == null, `${tag} chip is deselectable`);
    await page.getByTestId('give1-refine-other').click();
    await page.getByTestId('give1-refine-other-text').fill('Housewarming bij Sam');
    ok((await store()).occasionKey == null, `${tag} free text never becomes a matching tag`);
    await page.getByTestId('give1-moment-celebrate').click(); await page.waitForTimeout(200);
    ok(await page.getByTestId('give1-refine-new_job').count() === 1 && await page.getByTestId('give1-refine-christmas').count() === 0, `${tag} changing the parent swaps the refinements`);
    await page.getByTestId('give1-refine-new_job').click();
    await page.getByTestId('give1-refine-next').click();
    await page.waitForURL(/\/give\/personalise/, { timeout: 10000 }).catch(() => {});
    const st1 = await store();
    ok(st1.momentKey === 'celebrate' && st1.occasionKey === 'new_job', `${tag} Volgende saves moment + refinement`);
    await goWish();
    await page.getByTestId('give1-skip').click();
    await page.waitForURL(/\/give\/personalise/, { timeout: 10000 }).catch(() => {});
    const st2 = await store();
    ok(st2.momentKey == null && st2.occasionKey == null, `${tag} ${T.skip}: Step 2 with no occasion`);
    // UI-C02 (16 Nov): a skipped Step 1 is fine; the CTA waits only for an explicit budget choice
    await page.getByTestId('give3-budget').waitFor({ timeout: 15000 });
    await page.getByTestId('give3-budget-any').click(); await page.waitForTimeout(300);
    ok(await page.getByTestId('give3-show-results').isEnabled(), `${tag} CTA usable after skip + budget`);
    // deep links
    await goWish('?occasion=christmas');
    await page.waitForURL(/\/give\/personalise/, { timeout: 10000 }).catch(() => {});
    const st3 = await store();
    ok(page.url().includes('/give/personalise') && st3.occasionKey === 'christmas' && st3.momentKey === 'holidays', `${tag} deep link ?occasion=christmas opens Step 2 (moment holidays)`);
    ok(st3.budget == null && (st3.preferenceKeys ?? []).length === 0, `${tag} a new entry starts clean (no budget yet, Interests Alles)`);
    await goWish('?occasion=made_up'); await page.waitForTimeout(800);
    ok(page.url().includes('/give/wish'), `${tag} unknown occasion stays on Step 1 (nothing guessed)`);

    // ── Step 2 ──
    await page.goto(`${APP}/give/personalise`, { waitUntil: 'networkidle' });
    await page.getByTestId('give3-budget').waitFor({ timeout: 15000 });
    ok(await page.locator('[data-testid=give3-budget] [aria-pressed=true]').count() === 0, `${tag} UI-C02: no budget preselected`);
    await page.getByTestId('give3-budget-any').click();
    await page.locator('[data-testid=give1-specific]').waitFor({ timeout: 15000 });
    const budgetTxt = await page.getByTestId('give3-budget').innerText();
    ok(!T.req.test(budgetTxt), `${tag} no "Required" badge`);
    await page.getByTestId('give1-more-toggle').click(); await page.waitForTimeout(300);
    ok(!/\(\d+\)/.test(budgetTxt) && !/\(\d+\)/.test(await page.getByTestId('give1-preferences').innerText()), `${tag} no counts on budget or interest tiles`);
    ok((await page.getByTestId('give1-pref-sport').innerText()).includes(T.active), `${tag} tile "${T.active}"`);
    await page.locator('[data-testid=give1-acc-offer] > button').click(); await page.waitForTimeout(400);
    ok(await page.locator('[data-testid^=s2-group-toggle-]').count() === 4 && await page.locator('[data-testid=s2-cuisine-all]').count() === 0, `${tag} Aanbod: compact subgroup headings, nothing dumped`);
    ok(!/\(\d+\)/.test(await page.locator('[data-testid=give1-acc-offer] > button').innerText()), `${tag} no count on accordion header`);
    await page.getByTestId('s2-group-toggle-A').click(); await page.waitForTimeout(300);
    ok(await page.getByTestId('s2-cuisine-all').count() === 1 && await page.getByTestId('s2-diet-vegan').count() === 0 && await page.getByTestId('s2-show-diet').count() === 1, `${tag} Eten & drinken: cuisines shown, diet on request`);
    await page.getByTestId('s2-show-diet').click();
    ok(await page.getByTestId('s2-diet-vegan').count() === 1, `${tag} diet revealed on request`);
    ok((await page.getByTestId('s2-type-value').innerText()).includes(T.typeV) && (await page.getByTestId('s2-type-offer').innerText()).includes(T.typeO), `${tag} Gift Type long names`);
    await page.getByTestId('s2-offer-dinner').click(); await page.waitForTimeout(300);
    await page.getByTestId('s2-group-toggle-A').click(); await page.waitForTimeout(200);
    ok(await page.getByTestId('s2-offer-dinner').count() === 1, `${tag} a group with an active choice stays open (no hidden filter)`);
    await page.locator('[data-testid=give1-acc-place] > button').click(); await page.waitForTimeout(400);
    ok(await page.getByTestId('s2-location').count() === 1 && await page.getByTestId('s2-loc-near').count() === 1 && await page.getByTestId('s2-radius-10').count() === 1, `${tag} inline location: city / near me / radius (no extra page)`);
    const first5 = await page.locator('[data-testid^=s2-feat-]:not([data-testid$=-count])').count();
    ok(first5 === 5 && await page.getByTestId('s2-fac-parking').count() === 0, `${tag} five first features, the rest under "More"`);
    await page.getByTestId('s2-radius-10').click(); await page.waitForTimeout(800);
    ok(countsReq.at(-1)?.radius_km === '10', `${tag} radius 10 km recalculates counts`);
    const sel = await page.getByTestId('give1-selection').innerText();
    ok(sel.includes('10 km') && sel.includes(locale === 'nl' ? 'Kerst' : 'Christmas') && sel.includes(locale === 'nl' ? 'Uit eten' : 'Dining Out'), `${tag} Jouw selectie: occasion, offer, radius (${sel.replace(/\s+/g, ' ').slice(0, 90)})`);
    ok(!/\(\d+\)|\d+ (cadeaus|gifts)/i.test(sel) && !/\(\d+\)/.test(await page.getByTestId('give3-show-results').innerText()), `${tag} no number on summary or CTA`);
    // zero + unavailable
    ok(await page.locator('[data-testid=give1-acc-who], [data-testid^=s2-who-]').count() === 0, `${tag} no "Met wie?" row (removed 26 Nov)`);
    await page.getByTestId('s2-more-features').click(); await page.waitForTimeout(300);
    await page.getByTestId('s2-env-nature').click(); await page.waitForTimeout(1000);
    ok(await page.getByTestId('give3-show-results').isDisabled() && (await page.getByTestId('give1-zero').innerText()).includes(T.zero), `${tag} confirmed zero disables CTA with an explanation`);
    await page.getByTestId('give1-zero-clear').click(); await page.waitForTimeout(1000);
    ok(await page.getByTestId('give3-show-results').isEnabled() && await page.getByTestId('give1-zero').count() === 0, `${tag} direct fix restores the CTA`);
    if (!(await page.getByTestId('s2-fac-parking').count())) { await page.getByTestId('s2-more-features').click(); await page.waitForTimeout(300); }
    await page.getByTestId('s2-fac-parking').click(); await page.waitForTimeout(1200);
    ok((await page.getByTestId('s2-counts-unavailable').innerText()).includes(T.unavail) && !(await page.getByTestId('s2-feat-facility-terrace').innerText()).includes('(0)') && await page.getByTestId('give3-show-results').isEnabled(), `${tag} counts failure: "unavailable", never 0, CTA not blocked`);
    ok(await noH(), `${tag} Step 2 no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-step2.png`, fullPage: true });
    await goWish(); await page.getByTestId('give1-moment-love').click(); await page.waitForTimeout(300);
    ok(await noH(), `${tag} Step 1 refinement: no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-step1.png`, fullPage: true });
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}
await browser.close(); api.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
