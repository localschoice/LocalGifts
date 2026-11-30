// #72 + Give results refinement (client 27 Nov 2026): Give Home occasion -> Step 2 with the occasion preselected (Step 1 skipped) -> the
// ORIGINAL Give results layout (stepper, full-width Give result cards, category tabs, explore) with the occasion banner below the stepper,
// no selection chips, no in-content back arrow / title row, "Beschikbaar voor jou (N)" with the real total, "Wijzig je keuzes" on every
// width; the banner + count follow choices changed under "Wijzig je keuzes" (other occasion = its banner, no image = fallback, no
// occasion = no banner). Regular Give unchanged. Every API call is mocked in the browser.   APP=http://localhost:3100 node scripts/verify-72-occasion-results.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/72-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const o = (key, nl, en) => ({ key, label_nl: nl, label_en: en, icon_key: null });
const mom = (key, nl, en, occ = []) => ({ key, code: key, label_nl: nl, label_en: en, icon_key: null, is_self: false, wishes: { primary: [], secondary: [] }, occasion_keys: occ, refinement_keys: occ });
const TAX = {
  taxonomyVersion: '2026-11-24T00:00:00.000Z',
  moments: [mom('holidays', 'Feestdagen', 'Holidays', ['christmas']), mom('birthday', 'Verjaardag', 'Birthday', ['birthday']), mom('just_because', 'Zomaar', 'Just Because')],
  occasions: [o('christmas', 'Kerst', 'Christmas'), o('birthday', 'Verjaardag', 'Birthday')],
  preferences: [{ ...o('all', 'Alles', 'Everything'), is_all: true }, { ...o('food', 'Eten & drinken', 'Food & Drink'), is_all: false }, { ...o('together', 'Samen genieten', 'Enjoy Together'), is_all: false }],
  goals: [], wish_categories: [], wishes: [], relationships: [], participant_options: [], refinement_groups: [], limits: { max_explicit_wishes: 5 },
  step2: { who: [o('for_two', 'Voor twee', 'For Two')], offer_groups: [], cuisines: [], diets: [], environment: [], accessibility: [], facilities: [], services: [], interest_offer_groups: {} },
};
// GET /api/categories (plain array) and GET /api/lg/give/match3 card shape (lg.give3.controller.js shapeCard)
const CAT = { shops: '3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', eat_drink: '9a3dae7b-2340-4373-bc39-fe41027f59f3', experiences: '53c1bc93-bc29-4647-a3a1-3909dc375fdc', services_care: '7f391da4-2212-41c1-8d6e-eff1b83ebeb8' };
const CATS = [
  { id: CAT.shops, name: 'Shops', name_nl: 'Winkels', is_active: true, sort_order: 1 },
  { id: CAT.eat_drink, name: 'Eat & Drink', name_nl: 'Eten & Drinken', is_active: true, sort_order: 2 },
  { id: CAT.experiences, name: 'Experiences', name_nl: 'Ervaringen', is_active: true, sort_order: 3 },
  { id: CAT.services_care, name: 'Services & Care', name_nl: 'Diensten & Zorg', is_active: true, sort_order: 4 },
];
const card = (id, title, match, type = 'offer', cat = CAT.eat_drink, price = 7500) => ({ gift_id: id, title_nl: title, title_en: title, price_cents: price, image_url: null, matched_value_cents: null, type, value_cents: type === 'value' ? price : null, is_flexible_value: false, enabled_value_cents: null, flexible_markup_cents: 0, business: { id: 'l1', slug: 'de-markt', name: 'Restaurant De Markt', city: { name: 'Haarlem' } }, category_id: cat, category_ids: [cat], distance_m: 850, rating_average: null, rating_count: 0, matched_refinement_count: 0, verified_occasion_signal: true, match_reasons: [], match });
const D01 = { badge: 'perfect', rule_id: 'D01', reasons: [{ type: 'chip', key: 'food', label_nl: 'Eten & drinken', label_en: 'Food & Drinks' }, { type: 'chip', key: 'together', label_nl: 'Samen genieten', label_en: 'Enjoy Together' }], sentence: { nl: 'Heerlijk samen genieten van lekker eten.', en: 'Enjoy great food together.' } };
const NONE = { badge: 'found', rule_id: null, reasons: [], sentence: null };
const G1 = card('g-1', 'Kerstdiner voor twee', D01, 'offer', CAT.eat_drink, 7500);
const G2 = card('g-2', 'Wellness', NONE, 'value', CAT.services_care, 8900);
const G3 = card('g-3', 'Kerstpakket', NONE, 'offer', CAT.shops, 5500); // only in "more to explore"
const catRow = (key, nl, en, results) => ({ id: CAT[key], slug: key, label_nl: nl, label_en: en, image_url: null, sort_order: 1, results });
const RESULTS = {
  relevance_level: 2, strongest_level: 2, broadened: false, can_broaden: false, result_mode: 'personal_match', total_matches: 3,
  overall_top3: [G1, G2], explore_more: [G3], best_match_gift_id: 'g-1',
  top3_by_category: [catRow('eat_drink', 'Eten & Drinken', 'Eat & Drink', [G1]), catRow('services_care', 'Diensten & Zorg', 'Services & Care', [G2])],
  above_budget_alternative: null, empty_state_code: null, empty_state_actions: [], echo: {}, versions: {},
};
// total_matches follows the selected occasion, so a changed choice must change the number in the heading
const TOTAL_FOR = { christmas: 12, birthday: 5 }; const TOTAL_NONE = 7;
const PAGE_BDAY = { key: 'verjaardag', title: { nl: 'Verjaardagscadeaus', en: 'Birthday gifts' }, banner_title: { nl: 'Verjaardag', en: 'Birthday' }, banner_text: { nl: 'Verras iemand met een cadeau dat echt past.', en: 'Surprise someone with a gift that truly fits.' }, banner_image_url: null, countdown_days: null, gifts: [], categories: [] };
const PAGE = { key: 'kerst', title: { nl: 'Kerstcadeaus', en: 'Christmas gifts' }, banner_title: { nl: 'Kerst', en: 'Christmas' }, banner_text: { nl: 'Verras iemand met een bijzonder cadeau voor kerst.', en: 'Surprise someone with a special gift for Christmas.' }, banner_image_url: '/give-home/banner-kerst.jpg', countdown_days: 31, gifts: [], categories: [] };
const BUDGET = { minCents: 5001, maxCents: 10000, bandKey: '50_100' };

const browser = await chromium.launch();
async function open({ width, locale, give = null }) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript(({ l, g }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (g && !sessionStorage.getItem('lg-give3-answers')) sessionStorage.setItem('lg-give3-answers', JSON.stringify({ state: g, version: 0 }));
  }, { l: locale, g: give });
  const seen = { match: [] };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/lg/give/taxonomy3') return json(TAX);
    if (p === '/api/lg/give/match3') { const qp = Object.fromEntries(url.searchParams); seen.match.push(qp); return json({ ...RESULTS, total_matches: TOTAL_FOR[qp.occasion] ?? TOTAL_NONE }); }
    if (p === '/api/lg/occasion-pages/kerst') return json({ occasion: PAGE, gifts: [] }); // the real API shape
    if (p === '/api/lg/occasion-pages/verjaardag') return json({ occasion: PAGE_BDAY, gifts: [] });
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/categories') return json(CATS);
    if (p === '/api/business/me') return json({}, 401);
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, seen };
}
const readStore = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give3-answers') ?? '{}').state ?? {});
// a read can race a client navigation (dev server compiling the next route): wait for the page and read again
const store = async (page) => { try { return await readStore(page); } catch { await page.waitForLoadState('load').catch(() => {}); return readStore(page); } };

for (const locale of ['nl', 'en']) {
  for (const width of [320, 390, 1280]) {
    const tag = `${locale} ${width}px`;
    // 1. Give Home occasion deep link: Step 1 skipped, Step 2 with the occasion, page remembered
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/give/wish?occasion=christmas&page=kerst`, { waitUntil: 'networkidle' });
      await page.waitForURL(/\/give\/personalise/, { timeout: 20000 }).catch(() => {});
      ok(page.url().includes('/give/personalise'), `${tag} occasion link skips Step 1 (${page.url().replace(APP, '')})`);
      const s = await store(page);
      ok(s.occasionKey === 'christmas' && s.occasionPage === 'kerst', `${tag} occasion preselected + page remembered (${s.occasionKey}/${s.occasionPage})`);
      ok(errs.length === 0, `${tag} deep link: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // a page key that does not belong to the occasion never switches the layout
    {
      const { ctx, page } = await open({ width, locale });
      await page.goto(`${APP}/give/wish?occasion=christmas&page=verjaardag`, { waitUntil: 'networkidle' });
      await page.waitForURL(/\/give\/personalise/, { timeout: 20000 }).catch(() => {});
      ok((await store(page)).occasionPage == null, `${tag} a mismatching page key is ignored`);
      await ctx.close();
    }
    // 2. results: the original Give layout + the occasion banner
    {
      const { ctx, page, errs } = await open({ width, locale, give: { momentKey: 'holidays', occasionKey: 'christmas', occasionPage: 'kerst', budget: BUDGET, preferenceKeys: ['food', 'together'] } });
      await page.goto(`${APP}/give/review`, { waitUntil: 'networkidle' });
      await page.locator('[data-gift-id=g-1]').first().waitFor({ timeout: 20000 });
      await page.getByTestId('give3-occasion-hero').waitFor({ timeout: 10000 }).catch(() => {});
      const avail = locale === 'nl' ? 'Beschikbaar voor jou' : 'Available for you';
      // structure: stepper, then the banner, then the results heading
      const stepper = page.locator('nav[aria-label="Give flow progress"]');
      ok(await stepper.count() === 1, `${tag} original Give stepper shown`);
      ok(await page.getByTestId('give3-occasion-hero').count() === 1, `${tag} occasion banner shown`);
      const sb = await stepper.boundingBox(); const hb = await page.getByTestId('give3-occasion-hero').boundingBox(); const hd = await page.getByTestId('give3-heading').boundingBox();
      ok(sb && hb && hd && sb.y + sb.height <= hb.y + 1 && hb.y + hb.height <= hd.y + 1, `${tag} order: stepper > banner > results heading`);
      const banner = await page.getByTestId('occasion-banner').innerText();
      ok(banner.includes(PAGE.banner_title[locale]) && banner.includes(PAGE.banner_text[locale]), `${tag} banner text is live HTML from the occasion page`);
      ok(await page.getByTestId('occasion-banner').getAttribute('data-has-image') === 'true', `${tag} banner image + overlay`);
      ok(await page.getByTestId('occasion-title').count() === 0 && await page.getByTestId('occasion-back').count() === 0, `${tag} no in-content title row / back arrow`);
      // heading with the real total
      ok((await page.getByTestId('give3-heading').innerText()).trim() === `${avail} (12)`, `${tag} "${avail} (12)" ("${(await page.getByTestId('give3-heading').innerText()).trim()}")`);
      ok(await page.getByTestId('give3-heading').getAttribute('data-mode') === 'occasion', `${tag} occasion heading mode`);
      // no selection chips; every choice via "Wijzig je keuzes"
      ok(await page.getByTestId('give3-choices-row').count() === 0 && await page.getByTestId('give3-choices-panel').count() === 0 && await page.locator('[data-testid^=give3-chip-]').count() === 0, `${tag} no selection chips`);
      const edit = page.getByTestId('give3-edit-m');
      ok(await edit.isVisible() && (await edit.innerText()).trim() === (locale === 'nl' ? 'Wijzig je keuzes' : 'Change your choices') && await edit.getAttribute('href') === '/give/edit', `${tag} "Wijzig je keuzes" visible, links to the editor`);
      ok(await page.getByTestId('give3-found').count() === 0 && await page.getByTestId('give3-banner').count() === 0, `${tag} no duplicate count banner`);
      // original full-width Give result cards (no Discover tiles / grid)
      ok(await page.locator('[data-testid^=give3-occ-]').count() === 0, `${tag} no Discover category tiles / pills / grid`);
      ok(await page.getByTestId('give3-top-card').count() === 2 && await page.getByTestId('give3-card-link').count() > 0, `${tag} Give result cards`);
      if (width < 768) {
        const cb = await page.getByTestId('give3-top-card').first().boundingBox(); const tb = await page.getByTestId('give3-top').boundingBox();
        ok(cb && tb && cb.width >= tb.width - 2, `${tag} cards are full width on a phone (${cb?.width} / ${tb?.width})`);
      }
      ok(await page.getByTestId('give3-filters').count() === 1, `${tag} original category tabs kept`);
      { const n = await page.locator("[data-testid=give3-explore-card]:visible").count(); ok(n === 1, `${tag} "more to explore" kept (${n})`); }
      // badges + match lines unchanged
      const c1 = page.locator('[data-gift-id=g-1]').first(); const c2 = page.locator('[data-gift-id=g-2]').first();
      ok(await c1.getByTestId('give3-match-badge').getAttribute('data-badge') === 'perfect', `${tag} existing match badge kept`);
      ok((await c1.getByTestId('give3-why-line').innerText()).trim() === D01.sentence[locale], `${tag} subtle explanation line`);
      const check = await c1.locator('[data-testid=give3-why-line] svg').evaluate((el) => getComputedStyle(el).color);
      ok(/lab\(\d+(\.\d+)? (4\d|[5-9]\d)/.test(check) || /rgb\((1[5-9]\d|2\d\d), \d{1,2}, \d{1,2}\)/.test(check), `${tag} small red checkmark (${check})`);
      ok(await c2.getByTestId('give3-why-line').count() === 0 && await c2.getByTestId('give3-match-badge').count() === 1, `${tag} no explanation without a record; badge stays`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/occasion-results-${width}-${locale}.png`, fullPage: true });

      // change choices: another occasion -> its banner (no image = fallback) + new count
      await edit.click();
      await page.waitForURL(/\/give\/edit/, { timeout: 30000 }).catch(() => {});
      await page.getByTestId('give1-moment-birthday').click();
      await page.getByTestId('give-edit-refine-birthday').click();
      await page.getByTestId('give-edit-apply').click();
      await page.waitForURL(/\/give\/review/, { timeout: 30000 }).catch(() => {});
      await page.getByTestId('give3-heading').waitFor({ timeout: 20000 }).catch(() => {});
      await page.waitForFunction((t) => document.querySelector('[data-testid=give3-heading]')?.textContent.trim() === t, `${avail} (5)`, { timeout: 10000 }).catch(() => {});
      ok((await page.getByTestId('give3-heading').innerText()).trim() === `${avail} (5)`, `${tag} count follows the new choices ("${(await page.getByTestId('give3-heading').innerText()).trim()}")`);
      await page.getByTestId('occasion-banner').waitFor({ timeout: 10000 }).catch(() => {});
      ok(await page.getByTestId('give3-occasion-hero').getAttribute('data-page') === 'verjaardag', `${tag} banner follows the new occasion`);
      ok((await page.getByTestId('occasion-banner').innerText()).includes(PAGE_BDAY.banner_title[locale]), `${tag} new occasion's banner text`);
      ok(await page.getByTestId('occasion-banner').getAttribute('data-has-image') === 'false', `${tag} banner fallback without an image`);
      // no occasion -> no banner
      await page.getByTestId('give3-edit-m').click();
      await page.waitForURL(/\/give\/edit/, { timeout: 30000 }).catch(() => {});
      await page.getByTestId('give-edit-refine-birthday').click();
      await page.getByTestId('give-edit-apply').click();
      await page.waitForURL(/\/give\/review/, { timeout: 30000 }).catch(() => {});
      await page.waitForFunction((t) => document.querySelector('[data-testid=give3-heading]')?.textContent.trim() === t, `${avail} (7)`, { timeout: 20000 }).catch(() => {});
      ok((await page.getByTestId('give3-heading').innerText()).trim() === `${avail} (7)`, `${tag} count without an occasion`);
      ok(await page.getByTestId('give3-occasion-hero').count() === 0 && await page.getByTestId('occasion-banner').count() === 0, `${tag} banner hidden when no occasion is selected`);

      // the clicked Gift's match is kept for Gift detail
      await page.locator('[data-gift-id=g-1]').first().getByTestId('give3-card-link').click();
      await page.waitForURL(/\/gift\/g-1/, { timeout: 45000 }).catch(() => {});
      ok(page.url().includes('/gift/g-1'), `${tag} card opens Gift detail (${page.url().replace(APP, '')})`);
      ok((await store(page)).selectedGiftId === 'g-1', `${tag} selected match stored for Gift detail`);
      ok(errs.length === 0, `${tag} results: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // 3. regular Give is unchanged (same occasion, but not started from a Give Home occasion)
    {
      const { ctx, page, errs } = await open({ width, locale, give: { momentKey: 'holidays', occasionKey: 'christmas', occasionPage: null, budget: BUDGET, preferenceKeys: ['food', 'together'] } });
      await page.goto(`${APP}/give/review`, { waitUntil: 'networkidle' });
      await page.locator('[data-gift-id=g-1]').first().waitFor({ timeout: 20000 });
      ok(await page.getByTestId('give3-occasion-hero').count() === 0, `${tag} regular Give: no occasion hero`);
      ok(await page.getByTestId('give3-heading').getAttribute('data-mode') !== 'occasion', `${tag} regular Give: own heading`);
      ok(await page.locator('[data-gift-id=g-1]').first().getByTestId('give3-card-why').count() === 1, `${tag} regular Give: boxed explanation`);
      ok(await page.locator('nav[aria-label="Give flow progress"]').count() === 1 && await page.getByTestId('give3-card-link').count() > 0, `${tag} regular Give: stepper + Give result cards`);
      ok(await page.getByTestId('give3-choices-row').count() + await page.getByTestId('give3-choices-panel').count() === 2, `${tag} regular Give: selection chips kept`);
      // Client answer 2 (30 Nov 2026): every Give results heading shows the number of matches, not only occasion results.
      ok(/\(\d+\)$/.test((await page.getByTestId('give3-heading').innerText()).trim()) && await page.getByTestId('give3-count').count() === 1, `${tag} regular Give: heading shows (N)`);
      const sub = width >= 1024 ? await page.getByTestId('give3-subtitle').innerText().catch(() => '') : '';
      ok(!/ {2}|near for|van voor|bij voor/.test(sub), `${tag} regular Give: subtitle has no empty place ("${sub}")`);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/regular-results-${width}-${locale}.png`, fullPage: true });
      ok(errs.length === 0, `${tag} regular: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // 4. a regular Step 1 visit clears the occasion page
    {
      const { ctx, page } = await open({ width, locale, give: { momentKey: 'holidays', occasionKey: 'christmas', occasionPage: 'kerst', budget: BUDGET } });
      await page.goto(`${APP}/give/wish`, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => JSON.parse(sessionStorage.getItem('lg-give3-answers') ?? '{}').state?.occasionPage == null, null, { timeout: 10000 }).catch(() => {});
      ok((await store(page)).occasionPage == null, `${tag} regular Step 1 entry clears the occasion page`);
      await ctx.close();
    }
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
