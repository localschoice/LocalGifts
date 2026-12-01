// Client decisions 11 Nov 2026 (labels, amounts per Gift, Store Page, My Gifts) in a real browser. Runs against a production build on
// :3100 (`npx next start -p 3100`); the backend is a stub on :3001 started here (what NEXT_PUBLIC_API_URL points at locally) and every
// request to any other host is aborted: nothing reaches the live system.
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/11nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const LOC = { id: 'loc-1', slug: 'soulfood', name: 'Soulfood Originals', city: { name: 'Haarlem' }, address: 'Grote Markt 1, Haarlem', active: true, availability_state: 'live', coordinates: null };
const base = { status: 'published', availability_state: 'live', images: [], inclusions: [], validity_days: 730, location: LOC, description_nl: null, description_en: null };
const MULTI = { ...base, id: 'g-multi', type: 'value', title_nl: '€25 – €75 Gift Voucher', title_en: '€25 – €75 Gift Voucher', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [2500, 5000, 7500], flexible_markup_cents: 0 };
const SINGLE = { ...base, id: 'g-single', type: 'value', title_nl: '€50 Gift Voucher', title_en: '€50 Gift Voucher', price_cents: 5000, value_cents: 5000, is_flexible_value: false, enabled_value_cents: null, flexible_markup_cents: 0, sibling_vouchers: [{ id: 'g-single', value_cents: 5000, price_cents: 5000 }] };
const OFFER = { ...base, id: 'g-offer', type: 'offer', title_nl: 'Lunch voor 2', title_en: 'Lunch for 2', price_cents: 4000, value_cents: null, is_flexible_value: false };
const PLACE = {
  ...LOC, category: 'Eat & Drink', category_nl: 'Eten & Drinken', weekly_hours: null, opening_hours: null, attributes: [], reviews: [], rating_average: null, rating_count: 0,
  gifts: [MULTI, OFFER], find_here: [{ key: 'surinamese', label_nl: 'Surinaams', label_en: 'Surinamese' }, { key: 'international', label_nl: 'Wereldkeuken', label_en: 'International Cuisine' }],
  images: [], gallery: [], special_dates: [], has_menu: false, has_menu_images: false,
};
const now = new Date().toISOString();
const inst = (id, status, extra = {}) => ({ id, type: 'value', status, value_cents: 5000, balance_cents: status === 'redeemed' ? 0 : 5000, price_paid_cents: 5000, created_at: now, updated_at: now, expires_at: '2028-11-11T00:00:00Z', is_gift: false, gift: { title_nl: '€50 Gift Voucher', title_en: '€50 Gift Voucher', image_url: null }, location: LOC, ...extra });
const myGiftsRequests = [];

const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (p === '/api/lg/gifts/g-multi') return send(200, MULTI);
  if (p === '/api/lg/gifts/g-single') return send(200, SINGLE);
  if (p === '/api/lg/gifts/g-offer') return send(200, OFFER);
  if (p === '/api/lg/locations/loc-1') return send(200, PLACE);
  if (p === '/api/lg/me/gifts') {
    const filter = url.searchParams.get('filter');
    myGiftsRequests.push(`${url.searchParams.get('tab')}:${filter}`);
    const items = filter === 'used' ? [inst('i-used', 'redeemed')] : filter === 'all' ? [inst('i-act', 'active'), inst('i-used', 'redeemed'), inst('i-exp', 'expired')] : [inst('i-act', 'active')];
    return send(200, { items, page: 1, limit: 20, total: items.length });
  }
  if (p === '/api/lg/me/cards') return send(200, { items: [] });
  if (p === '/api/lg/me/given') return send(200, { items: [] });
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/lg/me' || p === '/api/lg/me/profile') return send(200, { id: 'cust-1', email: 'qa@example.invalid', first_name: 'QA' });
  if (p === '/api/lg/website-phase') return send(200, { phase: 'LAUNCHED' });
  if (p === '/api/business/me') return send(403, { error: 'not_a_business' }); // a customer account, not a business
  return send(200, []);
});
await new Promise((r) => api.listen(3001, r));

// A Supabase-shaped customer session in localStorage (unsigned, never sent anywhere: other hosts are aborted).
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'cust-1', exp, role: 'authenticated', email: 'qa@example.invalid' })}.sig`;
const SESSION = JSON.stringify({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'cust-1', email: 'qa@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} } });

const browser = await engine.launch();
async function open(locale, { session = false, width = 390 } = {}) {
  const ctx = await browser.newContext(ctxOptions(width, 844));
  await ctx.addInitScript(({ l, s }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (s) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', s);
  }, { l: locale, s: session ? SESSION : null });
  await ctx.route('**/*', (route) => (new URL(route.request().url()).hostname === 'localhost' ? route.continue() : route.abort()));
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  return page;
}
const go = async (page, url, testid) => {
  await page.goto(`${APP}${url}`, { waitUntil: 'load', timeout: 120000 });
  if (testid) await page.locator(`[data-testid=${testid}]`).first().waitFor({ timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1200);
};

for (const locale of ['nl', 'en']) {
  // Final names (client answers doc, 12 Nov): Value = Zelf kiezen / Your Choice (EN became Free Choice per the 13 Nov master), Offer = Verrassing / Surprise; no subtitle any more.
  const V = locale === 'nl' ? ['Zelf kiezen'] : ['Choice']; // EN short name Choice (client answer 1, 19 Nov)
  const O = locale === 'nl' ? ['Verrassing'] : ['Surprise'];
  const OLD = /Vrije keuze|Vrije waarde|Your Choice|Free Choice/; // retired names (13 Nov master); Cadeautegoed / Gift Credit / Voor jou gekozen are back as long forms
  const page = await open(locale);

  // Gift Detail: multi-amount Gift
  await go(page, '/gift/g-multi', 'gift-title');
  const giftBody = await page.locator('body').innerText();
  ok(await page.locator('[data-testid=gift-type-sub]').count() === 0, `${locale} Gift page: no subtitle next to the type`);
  ok(giftBody.includes(V[0]) && !OLD.test(giftBody), `${locale} Gift page: type name "${V[0]}", no earlier name`);
  const chips = await page.locator('[data-testid=voucher-amounts] [role=radio]').allInnerTexts();
  ok(JSON.stringify(chips.map((c) => c.replace(/\s/g, ''))) === JSON.stringify(['€25', '€50', '€75']), `${locale} Gift page: only the enabled amounts (${chips.join(', ')})`);
  ok((await page.locator('[data-testid=voucher-amounts] [role=radio][aria-checked=true]').innerText()).includes('25'), `${locale} Gift page: lowest amount preselected`);
  const artBefore = await page.locator('[data-testid=gift-title]').evaluate(() => document.querySelector('main img, img')?.closest('div')?.parentElement?.innerHTML ?? '').catch(() => '');
  // the voucher card is drawn by the Voucher 1.0 component inside the Gift image frame: compare what it renders (colour + amount)
  const art = () => page.evaluate(() => { const f = document.querySelector('[data-testid=gift-hero]'); return f ? `${f.innerText.replace(/\s+/g, ' ').trim()}|${[...f.querySelectorAll('*')].map((e) => getComputedStyle(e).backgroundColor).filter((c) => c !== 'rgba(0, 0, 0, 0)').slice(0, 3).join(';')}` : ''; });
  const art25 = await art();
  await page.locator('[data-testid=voucher-amounts] [role=radio]').nth(2).click(); await page.waitForTimeout(800);
  const art75 = await art();
  ok(art25 && art75 && art25 !== art75 && /75/.test(art75) && !/flexib/i.test(art75), `${locale} Gift page: choosing EUR 75 changes the voucher artwork (${art25.slice(0, 60)} -> ${art75.slice(0, 60)})`);
  void artBefore;
  await page.goto(`${APP}/gift/g-multi?amount=7500`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
  ok((await page.locator('[data-testid=voucher-amounts] [role=radio][aria-checked=true]').innerText().catch(() => '')).includes('75'), `${locale} Gift page: ?amount=7500 (a Give match) opens preselected`);
  await page.goto(`${APP}/gift/g-multi?amount=10000`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
  ok((await page.locator('[data-testid=voucher-amounts] [role=radio][aria-checked=true]').innerText().catch(() => '')).includes('25'), `${locale} Gift page: a non-enabled amount (EUR 100) is ignored`);
  await page.screenshot({ path: `${SHOTS}/${locale}-gift-multi.png`, fullPage: true });

  // Gift Detail: one amount = fixed price, no selector
  await go(page, '/gift/g-single', 'gift-title');
  ok(await page.locator('[data-testid=voucher-amounts]').count() === 0 && await page.locator('[data-testid=voucher-amount-fixed]').count() === 1, `${locale} Gift page: one amount shows a fixed price, no selector`);
  await page.screenshot({ path: `${SHOTS}/${locale}-gift-single.png`, fullPage: true });

  // Gift Detail: Offer
  await go(page, '/gift/g-offer', 'gift-title');
  const offerBody = await page.locator('body').innerText();
  ok(offerBody.includes(O[0]) && !OLD.test(offerBody), `${locale} Offer page: "${O[0]}", no earlier name`);

  // Store Page
  await go(page, '/place/loc-1');
  const body = await page.locator('body').innerText();
  ok(body.includes(locale === 'nl' ? 'Eten & Drinken' : 'Eat & Drink'), `${locale} Store Page: Admin category in the reader's language`);
  const find = await page.locator('[data-testid=place-find-here]').innerText().catch(() => '');
  ok(find.includes(locale === 'nl' ? 'Hier kom je voor' : "What you'll find") && find.includes(locale === 'nl' ? 'Surinaams · Wereldkeuken' : 'Surinamese · International Cuisine'), `${locale} Store Page: "${locale === 'nl' ? 'Hier kom je voor' : "What you'll find"}" card (${find.replace(/\n/g, ' / ')})`);
  const quick = await page.locator('[data-testid=place-find-here]').locator('xpath=..').innerText().catch(() => '');
  ok(quick && !/\bRoute\b/.test(quick), `${locale} Store Page: no Route card in the quick-info grid`);
  ok(/€25\s*–\s*€75/.test(body), `${locale} Store Page: the multi-amount Gift card shows the range €25 – €75`);
  await page.screenshot({ path: `${SHOTS}/${locale}-store.png`, fullPage: true });
  ok(page.errors.length === 0, `${locale}: no page errors (${page.errors.slice(0, 2).join(' | ')})`);
  await page.context().close();

  // My Gifts: three tabs, Active / Used / All
  const me = await open(locale, { session: true });
  await go(me, '/my-gifts', 'mygifts-filter');
  const tabs = await me.locator('main nav a, div.max-w-5xl nav a').filter({ hasNotText: /^(Mijn Gifts|Mijn Cadeaus|My Gifts)$/ }).allInnerTexts();
  ok(tabs.length === 3 && !tabs.some((t) => /History|Geschiedenis/.test(t)), `${locale} My Gifts: three tabs, no History (${tabs.join(', ')})`);
  ok(tabs.includes(locale === 'nl' ? 'Zelf gekocht' : 'Purchased'), `${locale} My Gifts: "${locale === 'nl' ? 'Zelf gekocht' : 'Purchased'}" tab`);
  const labels = await me.locator('[data-testid=mygifts-filter] [role=radio]').allInnerTexts();
  ok(JSON.stringify(labels) === JSON.stringify(locale === 'nl' ? ['Actief', 'Gebruikt', 'Alles'] : ['Active', 'Used', 'All']), `${locale} My Gifts: filter labels ${labels.join(' / ')}`);
  await me.locator('[data-testid=mygifts-filter-all]').click(); await me.waitForTimeout(1500);
  ok(myGiftsRequests.includes('received:all'), `${locale} My Gifts: "All" asks the backend for filter=all`);
  ok(await me.locator('a[href^="/my-gifts/"]').filter({ hasText: '€50' }).count() >= 3, `${locale} My Gifts: All lists active, used and expired`);
  await me.screenshot({ path: `${SHOTS}/${locale}-mygifts-all.png`, fullPage: true });
  await go(me, '/my-gifts/bought', 'mygifts-filter');
  await go(me, '/my-gifts', 'mygifts-filter');
  ok((await me.locator('[data-testid=mygifts-filter-all]').getAttribute('aria-checked')) === 'true', `${locale} My Gifts: the chosen filter survives switching tabs`);
  await me.goto(`${APP}/my-gifts/history`, { waitUntil: 'load' }); await me.waitForTimeout(1500);
  ok(new URL(me.url()).pathname === '/my-gifts', `${locale} My Gifts: old /my-gifts/history link redirects to /my-gifts`);
  await me.context().close();
  myGiftsRequests.length = 0;
}

await browser.close();
api.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
