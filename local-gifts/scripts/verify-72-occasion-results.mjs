// #72 (client 24 Nov 2026): Give occasion-based results. Give Home occasion -> Step 2 with the occasion preselected (Step 1 skipped) ->
// results in the occasion page's layout (title row + hero), "Beschikbaar voor jou", the existing match badges and a subtle red-check
// explanation; regular Give unchanged. Every API call is mocked in the browser.   APP=http://localhost:3100 node scripts/verify-72-occasion-results.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/72-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const o = (key, nl, en) => ({ key, label_nl: nl, label_en: en, icon_key: null });
const mom = (key, nl, en, occ = []) => ({ key, code: key, label_nl: nl, label_en: en, icon_key: null, is_self: false, wishes: { primary: [], secondary: [] }, occasion_keys: occ, refinement_keys: [] });
const TAX = {
  taxonomyVersion: '2026-11-24T00:00:00.000Z',
  moments: [mom('holidays', 'Feestdagen', 'Holidays', ['christmas']), mom('just_because', 'Zomaar', 'Just Because')],
  occasions: [o('christmas', 'Kerst', 'Christmas')],
  preferences: [{ ...o('all', 'Alles', 'Everything'), is_all: true }, { ...o('food', 'Eten & drinken', 'Food & Drink'), is_all: false }, { ...o('together', 'Samen genieten', 'Enjoy Together'), is_all: false }],
  goals: [], wish_categories: [], wishes: [], relationships: [], participant_options: [], refinement_groups: [], limits: { max_explicit_wishes: 5 },
  step2: { who: [o('for_two', 'Voor twee', 'For Two')], offer_groups: [], cuisines: [], diets: [], environment: [], accessibility: [], facilities: [], services: [], interest_offer_groups: {} },
};
const card = (id, title, match, type = 'offer') => ({ gift_id: id, title_nl: title, title_en: title, price_cents: 7500, type, image_url: null, business: { id: 'l1', name: 'Restaurant De Markt', city: { name: 'Haarlem' } }, category_id: 'c', category_ids: ['c'], distance_m: 850, rating_average: null, rating_count: 0, match_reasons: [], match });
const D01 = { badge: 'perfect', rule_id: 'D01', reasons: [{ type: 'chip', key: 'food', label_nl: 'Eten & drinken', label_en: 'Food & Drinks' }, { type: 'chip', key: 'together', label_nl: 'Samen genieten', label_en: 'Enjoy Together' }], sentence: { nl: 'Heerlijk samen genieten van lekker eten.', en: 'Enjoy great food together.' } };
const NONE = { badge: 'found', rule_id: null, reasons: [], sentence: null };
const RESULTS = { overall_top3: [card('g-1', 'Kerstdiner voor twee', D01), card('g-2', 'Wellness', NONE, 'value')], explore_more: [], top3_by_category: [], total_matches: 2, result_mode: 'match', relevance_level: 'subgoal', echo: {}, versions: {} };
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
    if (p === '/api/lg/give/match3') { seen.match.push(Object.fromEntries(url.searchParams)); return json(RESULTS); }
    if (p === '/api/lg/occasion-pages/kerst') return json(PAGE);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/business/me') return json({}, 401);
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, seen };
}
const store = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give3-answers') ?? '{}').state ?? {});

for (const locale of ['nl', 'en']) {
  for (const width of [390, 1280]) {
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
    // 2. results in the occasion layout
    {
      const { ctx, page, errs } = await open({ width, locale, give: { momentKey: 'holidays', occasionKey: 'christmas', occasionPage: 'kerst', budget: BUDGET, preferenceKeys: ['food', 'together'] } });
      await page.goto(`${APP}/give/review`, { waitUntil: 'networkidle' });
      await page.locator('[data-gift-id=g-1]').first().waitFor({ timeout: 20000 });
      await page.getByTestId('give3-occasion-hero').waitFor({ timeout: 10000 }).catch(() => {});
      ok(await page.getByTestId('give3-occasion-hero').count() === 1, `${tag} occasion hero shown`);
      ok((await page.getByTestId('occasion-title').innerText()).trim() === PAGE.title[locale], `${tag} title "${PAGE.title[locale]}"`);
      const banner = await page.getByTestId('occasion-banner').innerText();
      ok(banner.includes(PAGE.banner_title[locale]) && banner.includes(PAGE.banner_text[locale]), `${tag} hero text is live HTML from the occasion page`);
      ok(await page.getByTestId('occasion-banner').getAttribute('data-has-image') === 'true', `${tag} hero image`);
      ok((await page.getByTestId('give3-heading').innerText()).trim() === (locale === 'nl' ? 'Beschikbaar voor jou' : 'Available for you'), `${tag} "${locale === 'nl' ? 'Beschikbaar voor jou' : 'Available for you'}"`);
      const c1 = page.locator('[data-gift-id=g-1]').first(); const c2 = page.locator('[data-gift-id=g-2]').first();
      ok(await c1.getByTestId('give3-match-badge').getAttribute('data-badge') === 'perfect', `${tag} existing match badge kept`);
      ok((await c1.getByTestId('give3-why-line').innerText()).trim() === D01.sentence[locale], `${tag} subtle explanation line`);
      const check = await c1.locator('[data-testid=give3-why-line] svg').evaluate((el) => getComputedStyle(el).color);
      ok(/lab\(\d+(\.\d+)? (4\d|[5-9]\d)/.test(check) || /rgb\((1[5-9]\d|2\d\d), \d{1,2}, \d{1,2}\)/.test(check), `${tag} small red checkmark (${check})`);
      ok(await c1.getByTestId('give3-card-why').count() === 0 && await c1.getByTestId('give3-reason-badge').count() === 0, `${tag} no boxed explanation / chips in the occasion layout`);
      ok(await c2.getByTestId('give3-why-line').count() === 0 && await c2.getByTestId('give3-match-badge').count() === 1, `${tag} no explanation without a record; badge stays`);
      ok(await page.getByTestId('give3-found').count() === 0 && await page.getByTestId('give3-banner').count() === 0, `${tag} the regular results banner is replaced by the hero`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/occasion-results-${width}-${locale}.png`, fullPage: true });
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
      ok(errs.length === 0, `${tag} regular: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // 4. a regular Step 1 visit clears the occasion page
    {
      const { ctx, page } = await open({ width, locale, give: { momentKey: 'holidays', occasionKey: 'christmas', occasionPage: 'kerst', budget: BUDGET } });
      await page.goto(`${APP}/give/wish`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      ok((await store(page)).occasionPage == null, `${tag} regular Step 1 entry clears the occasion page`);
      await ctx.close();
    }
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
