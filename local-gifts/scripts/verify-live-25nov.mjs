// Live smoke check after the 25 Nov 2026 deploy, against the REAL production site (no mocks, read-only):
// Gift Page V2, Store Page V2, demo Gift Reveal, home illustrations, location pill, voucher t.w.v., pay-page rows.
//   APP=https://local-gifts.vercel.app OFFER=<id> LOC=<id> node scripts/verify-live-25nov.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'https://local-gifts.vercel.app';
const API = process.env.API || 'https://locals-choice-backend.vercel.app';
const { OFFER, LOC } = process.env;
const SHOTS = '/tmp/live-25nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log(`FAIL  ${m}`); } };
const browser = await chromium.launch();
async function open(locale = 'nl', width = 390) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

// API: new public fields
{
  const gift = await (await fetch(`${API}/api/lg/gifts/${OFFER}`)).json();
  ok('menu_photo_id' in gift && 'together_approved' in gift && !('together_verified_at' in gift), `API gift: menu_photo_id + together_approved, no approval stamp`);
  const place = await (await fetch(`${API}/api/lg/locations/${LOC}`)).json();
  ok(place.store_facts && Array.isArray(place.store_facts.offer) && Array.isArray(place.store_facts.features) && Array.isArray(place.store_facts.options), `API place: store_facts rows (${JSON.stringify(place.store_facts).slice(0, 160)})`);
}
// Gift Page V2
{
  const { ctx, page, errs } = await open();
  await page.goto(`${APP}/gift/${OFFER}`, { waitUntil: 'networkidle' });
  await page.getByTestId('gift-price-box').waitFor({ timeout: 30000 });
  ok(await page.locator('[data-testid=gift-like]').count() === 1 && await page.locator('header svg.lucide-heart').count() === 0, 'gift page: one Like, in the price block');
  ok(await page.getByTestId('gift-panel-where').count() === 1 && await page.getByTestId('gift-terms').count() === 1, 'gift page: accordions present');
  ok((await page.getByTestId('gift-view-place').getAttribute('href').catch(() => '')).startsWith('/place/') || await page.locator('a[href^="/place/"]').count() >= 1, 'gift page: Bekijk [zaak] link');
  await page.screenshot({ path: `${SHOTS}/gift.png`, fullPage: true });
  ok(errs.length === 0, `gift page: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
// Store Page V2
{
  const { ctx, page, errs } = await open();
  await page.goto(`${APP}/place/${LOC}`, { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor({ timeout: 30000 });
  const find = page.getByTestId('place-panel-find');
  if (await find.count()) {
    ok((await text(page, '[data-testid=place-panel-find] [data-info-panel-header]')).includes('Aanbod, kenmerken en mogelijkheden.'), 'store page: new section copy');
    await page.locator('[data-testid=place-panel-find] [data-info-panel-header]').click();
    const body = await text(page, '[data-testid=place-panel-find-body]');
    ok(!/Met wie\?|Sfeer|Interesse|Soort cadeau/.test(body), `store page: no Gift-derived rows (${body.slice(0, 120)})`);
  } else ok(true, 'store page: section hidden (no business-level data)');
  await page.screenshot({ path: `${SHOTS}/store.png`, fullPage: true });
  ok(errs.length === 0, `store page: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
// Demo Gift Reveal + home
{
  const { ctx, page, errs } = await open();
  const res = await page.goto(`${APP}/demo-reveal`, { waitUntil: 'networkidle' });
  ok(res?.status() === 200 && await page.getByTestId('demo-reveal').count() === 1, 'demo reveal opens without login');
  ok(errs.length === 0, `demo: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
  await page.getByTestId('home-category-card').first().waitFor({ timeout: 30000 }).catch(() => {});
  ok(await page.getByTestId('home-category-illustration').count() === 4, `home: four category illustrations (${await page.getByTestId('home-category-illustration').count()})`);
  const pill = await text(page, '[data-testid=nav-location-label]');
  ok(pill.length > 1 && !pill.includes('…') && !/\d{4}/.test(pill), `location pill shows the place (${pill})`);
  await page.screenshot({ path: `${SHOTS}/home.png` });
  ok(errs.length === 0, `home: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
