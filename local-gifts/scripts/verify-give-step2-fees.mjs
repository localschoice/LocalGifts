// Give 1.0 Step 2 (two accordions since "Met wie?" was removed 26 Nov 2026, live counts, Jouw selectie) and the payment-cost line (PC-01) in a real browser. Runs against a
// production build on :3100 (`npx next start -p 3100`); the backend is a stub on :3001 started here and every other host is aborted:
// nothing reaches the live system. The stub returns counts that depend on the request, so the check sees real request -> number flow.
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/give-step2-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const o = (key, nl, en) => ({ key, label_nl: nl, label_en: en, icon_key: null });
const TAX = {
  taxonomyVersion: '2026-11-11T00:00:00.000Z',
  moments: [{ key: 'birthday', code: 'M01', label_nl: 'Verjaardag', label_en: 'Birthday', icon_key: null, is_self: false, wishes: { primary: [], secondary: [] }, occasion_keys: [] }],
  preferences: [
    { key: 'all', code: 'A', label_nl: 'Alles', label_en: 'Everything', is_all: true }, { key: 'food', code: 'B', label_nl: 'Eten & drinken', label_en: 'Food & Drink', is_all: false },
    { key: 'relax', code: 'C', label_nl: 'Ontspanning', label_en: 'Relaxation', is_all: false }, { key: 'experience', code: 'D', label_nl: 'Een belevenis', label_en: 'An Experience', is_all: false },
    { key: 'physical', code: 'E', label_nl: 'Iets tastbaars', label_en: 'Something Tangible', is_all: false }, { key: 'together', code: 'F', label_nl: 'Samen genieten', label_en: 'Enjoy Together', is_all: false },
    { key: 'sport', code: 'G', label_nl: 'Sport & activiteiten', label_en: 'Sports & Activities', is_all: false }, { key: 'value', code: 'H', label_nl: 'Laat ze zelf kiezen', label_en: 'Let Them Choose', is_all: false },
  ],
  goals: [], wish_categories: [], wishes: [], relationships: [], occasions: [], participant_options: [], refinement_groups: [], limits: { max_explicit_wishes: 5 },
  step2: {
    who: [o('for_one', 'Voor één', 'For One'), o('for_two', 'Voor twee', 'For Two'), o('with_children', 'Met kinderen', 'With Children')],
    offer_groups: [
      { ...o('A', 'Eten & drinken', 'Food & Drink'), offers: [o('dinner', 'Diner', 'Dinner'), o('high_tea', 'High tea', 'High Tea')] },
      { ...o('B', 'Ontspanning & verzorging', 'Relaxation & Personal Care'), offers: [o('massage', 'Massage', 'Massage'), o('practical_services', 'Praktische diensten', 'Practical Services')] },
      { ...o('D', 'Winkels & producten', 'Shops & Products'), offers: [o('flowers_plants', 'Bloemen & planten', 'Flowers & Plants'), o('practical_services', 'Praktische diensten', 'Practical Services')] },
    ],
    cuisines: ['italian:Italiaans:Italian', 'chinese:Chinees:Chinese', 'indonesian:Indonesisch:Indonesian', 'indian:Indiaas:Indian', 'mediterranean:Mediterraans:Mediterranean', 'mexican:Mexicaans:Mexican', 'dutch:Nederlands:Dutch', 'fish_seafood:Vis & seafood:Fish & Seafood', 'japanese:Japans & sushi:Japanese & Sushi', 'thai:Thais:Thai'].map((x) => { const [k, n, e] = x.split(':'); return o(k, n, e); }),
    diets: [o('vegan', 'Vegan', 'Vegan')], environment: [o('beach', 'Aan het strand', 'By the Beach')], accessibility: [o('wheelchair', 'Rolstoeltoegankelijk', 'Wheelchair Accessible')],
    facilities: [o('terrace', 'Terras', 'Terrace')], services: [o('pickup', 'Afhalen', 'Pickup')],
    interest_offer_groups: { food: ['A'], relax: ['B'], physical: ['D'], value: ['A', 'B', 'D'] },
  },
};
const countsRequests = [];
const matchRequests = [];
const keysOf = (dimList) => dimList.map((x) => x.key);
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale,idempotency-key', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (p === '/api/lg/give/taxonomy3') return send(200, TAX);
  if (p === '/api/lg/give/counts3') {
    const q = Object.fromEntries(url.searchParams);
    countsRequests.push(q);
    // request-dependent numbers: "Diner" doubles when offers=dinner is active, so the page must reflect the latest answer.
    // Real counts3 shape (controller getGive3Counts): no "who" key since "Met wie?" was removed (26 Nov 2026).
    const s2 = TAX.step2;
    const offer = Object.fromEntries(keysOf(s2.offer_groups.flatMap((g) => g.offers)).map((k, i) => [k, i + 1]));
    if (String(q.offers ?? '').split(',').includes('dinner')) offer.dinner = 6;
    return send(200, { current_total: 3, counts: {
      offer,
      cuisine: Object.fromEntries(keysOf(s2.cuisines).map((k, i) => [k, i])), diet: { vegan: 2 }, environment: { beach: 1 }, accessibility: { wheelchair: 2 },
      facility: { terrace: 5 }, service: { pickup: 1 }, gift_type: { value: 7, offer: 9 },
    } });
  }
  if (p === '/api/lg/give/match3') { matchRequests.push(Object.fromEntries(url.searchParams)); return send(200, { overall_top3: [], explore_more: [], top3_by_category: [], total_matches: 0, empty_state_code: 'no_matches', empty_state_actions: [], echo: {}, versions: {} }); }
  // checkout (PC-01)
  if (p === '/api/lg/gifts/g-1') return send(200, { id: 'g-1', type: 'offer', status: 'published', availability_state: 'live', title_nl: 'Lunch voor 2', title_en: 'Lunch for 2', price_cents: 5000, value_cents: null, images: [], inclusions: [], validity_days: 730, location: { id: 'l1', name: 'Soulfood', city: { name: 'Haarlem' } } });
  if (p === '/api/lg/checkout/intent/int-1') return send(200, { intent_id: 'int-1', status: 'open', gift_id: 'g-1', is_gift: false, delivery_mode: null, amount_cents: 5000, gift_amount_cents: 5000, service_fee_cents: 0, video_fee_cents: 0, payment_fee_cents: 0, buyer_email: 'qa@example.invalid', buyer_name: 'QA', locale: 'nl', card_style: null });
  if (p === '/api/lg/checkout/payment-methods') return send(200, { methods: [{ id: 'ideal', description: 'iDEAL', image: null, fee: { fixedCents: 32, percent: 0 } }, { id: 'creditcard', description: 'Creditcard', image: null, fee: { fixedCents: 25, percent: 1.8 } }], lg_covered_fee_cents: 50 });
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/business/me') return send(403, { error: 'not_a_business' });
  return send(200, []);
});
await new Promise((r) => api.listen(3001, r));

const browser = await engine.launch();
async function open(locale, state) {
  const ctx = await browser.newContext(ctxOptions(390, 844));
  await ctx.addInitScript(({ l, s }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (s) sessionStorage.setItem('lg-give3-answers', JSON.stringify({ state: s, version: 0 }));
    sessionStorage.setItem('lg-checkout-intent-g-1', 'int-1');
  }, { l: locale, s: state });
  await ctx.route('**/*', (route) => (new URL(route.request().url()).hostname === 'localhost' ? route.continue() : route.abort()));
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  return page;
}
const text = (page, sel) => page.locator(sel).first().innerText().catch(() => '');
const baseState = { momentKey: 'birthday', preferenceKeys: [], budget: { bandKey: '25_50', minCents: 2501, maxCents: 5000 }, step2: { who: [], offer: [], cuisine: [], diet: [], environment: [], accessibility: [], facility: [], service: [] }, giftType: null };

for (const locale of ['nl', 'en']) {
  const nl = locale === 'nl';
  const page = await open(locale, baseState);
  await page.goto(`${APP}/give/personalise`, { waitUntil: 'load', timeout: 120000 });
  await page.locator('[data-testid=give1-specific]').waitFor({ timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.getByTestId('give1-more-toggle').click(); await page.waitForTimeout(300); // UI-C02: the three rows sit behind one optional row
  const rows = await page.locator('[data-testid^=give1-acc-] > button').allInnerTexts();
  ok(rows.length === 2 && rows[0].includes(nl ? 'Aanbod' : 'Offer') && rows[1].includes(nl ? 'Locatie & kenmerken' : 'Location & features'), `${locale}: two closed rows Aanbod / Locatie & kenmerken (no Met wie?)`);
  ok(await page.locator('[data-testid=give1-acc-who], [data-testid^=s2-who-]').count() === 0 && !(await text(page, '[data-testid=give1-specific]')).includes(nl ? 'Met wie' : 'Who with'), `${locale}: "${nl ? 'Met wie?' : 'Who with?'}" is gone, also from the optional row's subtitle`);
  ok(await page.locator('[id^=give1-acc-panel-]').count() === 0, `${locale}: both collapsed by default`);
  ok(await page.locator('[data-testid=give1-preferences] [role=group] > *').count() === 8, `${locale}: 8 interest photos (4x2)`);

  // Aanbod: Everything = all groups; cuisines under food with "All" first, no count on All; More cuisines
  await page.locator('[data-testid=give1-acc-offer] > button').click(); await page.waitForTimeout(600);
  const offerTxt = (await text(page, '[data-testid=give1-acc-offer]')).toLowerCase(); // group titles are styled uppercase
  ok(offerTxt.includes((nl ? 'Eten & drinken' : 'Food & Drink').toLowerCase()) && offerTxt.includes((nl ? 'Winkels & producten' : 'Shops & Products').toLowerCase()), `${locale}: Everything shows every offer group`);
  // ONE MASTER 13 Nov §04: several groups = compact headings; cuisines live inside Eten & drinken and appear once it is opened
  ok(await page.locator('[data-testid=s2-cuisine-all]').count() === 0 && await page.locator('[data-testid^=s2-group-toggle-]').count() >= 2, `${locale}: several groups shown as compact headings, cuisines not dumped`);
  await page.locator('[data-testid=s2-group-toggle-A]').click(); await page.waitForTimeout(300);
  ok((await text(page, '[data-testid=s2-offer-dinner]')).includes('(1)'), `${locale}: Diner shows its live count (1)`);
  await page.locator('[data-testid=s2-offer-dinner]').click(); await page.waitForTimeout(1200);
  ok(countsRequests.some((q) => q.offers === 'dinner'), `${locale}: selecting sends offers=dinner to the counts request`);
  ok((await text(page, '[data-testid=s2-offer-dinner]')).includes('(6)'), `${locale}: the count follows the latest answer (6)`);
  await page.locator('[data-testid=s2-offer-dinner]').click(); await page.waitForTimeout(600);
  ok(!(await text(page, '[data-testid=s2-cuisine-all]')).includes('('), `${locale}: no count on "${nl ? 'Alles' : 'All'}"`);
  ok((await page.locator('[data-testid=s2-cuisine-all]').getAttribute('aria-checked')) === 'true', `${locale}: cuisine "All" active first`);
  ok(await page.locator('[data-testid^=s2-cuisine-]:not([data-testid=s2-cuisine-all]):not([data-testid$=-count])').count() === 8, `${locale}: first 8 cuisines, then "More cuisines"`);
  await page.locator('[data-testid=s2-more-cuisines]').click(); await page.waitForTimeout(300);
  ok(await page.locator('[data-testid^=s2-cuisine-]:not([data-testid=s2-cuisine-all]):not([data-testid$=-count])').count() === 10, `${locale}: More cuisines reveals the rest`);
  await page.locator('[data-testid=s2-cuisine-thai]').click(); await page.waitForTimeout(300);
  ok((await page.locator('[data-testid=s2-cuisine-all]').getAttribute('aria-checked')) === 'false', `${locale}: picking a cuisine deselects All`);
  ok((await text(page, '[data-testid=s2-type-offer]')).includes('(9)') && (await text(page, '[data-testid=s2-type-value]')).includes('(7)'), `${locale}: Gift Type options show counts`);
  await page.screenshot({ path: `${SHOTS}/${locale}-step2-aanbod.png`, fullPage: true });

  // Interest "Eten & drinken" only -> only group A; Let Them Choose -> Surprise disabled
  await page.locator('[data-testid=give1-pref-relax]').click(); await page.waitForTimeout(800);
  const relaxOffers = await text(page, '[data-testid=give1-acc-offer]');
  ok(relaxOffers.includes('Massage') && !relaxOffers.includes(nl ? 'Diner' : 'Dinner'), `${locale}: interest Ontspanning shows only group B`);
  ok(await page.locator('[data-testid=s2-cuisine-all]').count() === 0, `${locale}: cuisines hidden when food is not relevant`);
  const lastCounts = countsRequests[countsRequests.length - 1] ?? {};
  ok(!lastCounts.cuisines, `${locale}: the hidden cuisine filter is cleared, not sent (no invisible filter)`);
  await page.locator('[data-testid=give1-pref-relax]').click();
  await page.locator('[data-testid=give1-pref-value]').click(); await page.waitForTimeout(800);
  ok(await page.locator('[data-testid=s2-type-offer]').isDisabled() && (await page.locator('[data-testid=s2-type-value]').getAttribute('aria-checked')) === 'true', `${locale}: Let Them Choose forces Gift Credit, Surprise disabled`);
  ok(countsRequests[countsRequests.length - 1]?.gift_type === 'value', `${locale}: gift_type=value is sent with Let Them Choose`);

  // Locatie & kenmerken
  await page.locator('[data-testid=give1-acc-place] > button').click(); await page.waitForTimeout(600);
  ok(await page.locator('[data-testid=s2-location]').count() === 1, `${locale}: editable location chip`);
  ok((await text(page, '[data-testid=s2-feat-accessibility-wheelchair]')).includes('(2)'), `${locale}: accessibility chip (one of the first five) with count`);
  ok(await page.locator('[data-testid=s2-feat-facility-terrace]').count() === 1 && await page.locator('[data-testid=s2-svc-pickup]').count() === 0, `${locale}: Terras among the first five, the rest behind "More features"`);
  await page.locator('[data-testid=s2-more-features]').click(); await page.waitForTimeout(300);
  ok(await page.locator('[data-testid=s2-svc-pickup]').count() === 1, `${locale}: More features reveals the other facilities and service`);
  await page.locator('[data-testid=s2-feat-accessibility-wheelchair]').click(); await page.waitForTimeout(600);

  const summary = await text(page, '[data-testid=give1-selection]');
  ok(!summary.includes(nl ? 'Voor twee' : 'For Two') && summary.includes(nl ? 'Rolstoeltoegankelijk' : 'Wheelchair Accessible') && summary.includes('Laat ze zelf kiezen'.slice(0, nl ? 5 : 0)), `${locale}: Jouw selectie = the real active filters (${summary.replace(/\n/g, ' ').slice(0, 120)})`);
  ok(!/\(\d+\)/.test(await text(page, '[data-testid=give3-show-results]')), `${locale}: no count on the CTA`);
  await page.screenshot({ path: `${SHOTS}/${locale}-step2-place.png`, fullPage: true });
  ok(page.errors.length === 0, `${locale}: no page errors (${page.errors.slice(0, 2).join(' | ')})`);
  await page.context().close();
}

// "Met wie?" removed (client 26 Nov 2026): a session saved before the change still holding step2.who never filters. Step 2 and the
// Edit Choices screen show no who row or chip, "Jouw keuzes" leaves it out, and neither counts3 nor match3 receives a who param.
for (const locale of ['nl', 'en']) {
  const nl = locale === 'nl';
  const stale = { ...baseState, step2: { ...baseState.step2, who: ['for_two'] } };
  for (const route of ['personalise', 'edit']) {
    countsRequests.length = 0;
    const page = await open(locale, stale);
    await page.goto(`${APP}/give/${route}`, { waitUntil: 'load', timeout: 120000 });
    await page.locator('[data-testid=give1-specific]').waitFor({ timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.getByTestId('give1-more-toggle').click(); await page.waitForTimeout(400);
    ok(await page.locator('[data-testid=give1-acc-who], [data-testid^=s2-who-]').count() === 0, `${locale} ${route}: no Met wie? row with a stale who choice`);
    const summary = await text(page, '[data-testid=give1-selection]');
    ok(summary && !summary.includes(nl ? 'Voor twee' : 'For Two'), `${locale} ${route}: Jouw keuzes leaves the stale who out (${summary.replace(/\n/g, ' ').slice(0, 80)})`);
    ok(countsRequests.length > 0 && countsRequests.every((q) => !('who' in q)), `${locale} ${route}: counts3 never receives who (${countsRequests.length} requests)`);
    const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give3-answers') || '{}')?.state?.step2 ?? {});
    ok(!('who' in saved), `${locale} ${route}: the stale who is dropped from the saved answers`);
    ok(page.errors.length === 0, `${locale} ${route}: no page errors (${page.errors.slice(0, 2).join(' | ')})`);
    await page.screenshot({ path: `${SHOTS}/${locale}-${route}-stale-who.png`, fullPage: true });
    await page.context().close();
  }
  // Results (match3) from the same stale session
  matchRequests.length = 0;
  const page = await open(locale, stale);
  await page.goto(`${APP}/give/review`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(3000);
  ok(matchRequests.length > 0 && matchRequests.every((q) => !('who' in q)), `${locale} results: match3 never receives who (${matchRequests.length} requests)`);
  await page.context().close();
}

// Payment costs (PC-01): iDEAL covered, card shows the excess before paying
for (const locale of ['nl', 'en']) {
  const page = await open(locale, null);
  await page.goto(`${APP}/checkout/g-1/payment`, { waitUntil: 'load', timeout: 120000 });
  await page.locator('[data-testid=payment-method-ideal]').waitFor({ timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1000);
  ok(await page.locator('[data-testid=payment-fee-line]').count() === 0, `${locale} payment: iDEAL (EUR 0.32) adds nothing`);
  await page.locator('[data-testid=payment-method-creditcard]').click(); await page.waitForTimeout(500);
  const fee = await text(page, '[data-testid=payment-fee-line]');
  ok(fee.includes(locale === 'nl' ? 'Extra betaalkosten' : 'Extra payment costs') && /0[.,]65/.test(fee), `${locale} payment: card shows the excess EUR 0.65 before paying (${fee.replace(/\n/g, ' ')})`);
  ok(/50[.,]65/.test(await text(page, '[data-testid=checkout-total]')), `${locale} payment: total includes it`);
  await page.screenshot({ path: `${SHOTS}/${locale}-payment-card.png`, fullPage: true });
  await page.context().close();
}

await browser.close();
api.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
