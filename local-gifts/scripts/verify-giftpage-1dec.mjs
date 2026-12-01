// #1 (client brief 1 Dec 2026): "Dit krijg je" / "What you get" restored on the Gift page, directly below the redemption + validity line
// and directly above "Waar te gebruiken"; block order Dit krijg je / Waar te gebruiken / Alle voorwaarden / Menu & Prijzen. Shows for a
// Choice (flexible and fixed) and for a Surprise with and without saved inclusion lines; same flat row style as the other blocks.
// Real browser, NL + EN, 320 / 390 / 1280 px, light + dark; every API call answered inside the browser.
//   APP=http://localhost:3100 node scripts/verify-giftpage-1dec.mjs     (WIDTHS=320,390,1280 default; ENGINE / DEVICE supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/giftpage-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const LOC = { id: 'loc-1', name: 'Soulfood Originals', city: { name: 'Haarlem' }, active: true, availability_state: 'live', service_location: [] };
const MENU = { formats: ['photos'], structured_menu: null, photo_menu: { total: 1, categories: [{ id: 'c1', name: 'Diner', photos: [{ id: 'm1', url: '/brand-pages/01/05_Culinaire_avond.webp', name: 'Diner' }] }] } };
const base = { status: 'published', availability_state: 'live', is_available: true, images: [], attributes: [], validity_days: 731, location: LOC, inclusions: [], home_delivery: null, usage_options: ['on_site'] };
const GIFTS = {
  choice: { ...base, id: 'choice', type: 'value', title_nl: 'Cadeautegoed', title_en: 'Gift credit', price_cents: 5000, value_cents: 5000, is_flexible_value: true, enabled_value_cents: [5000, 10000], flexible_markup_cents: 0 },
  fixed: { ...base, id: 'fixed', type: 'value', title_nl: '€25 cadeaubon', title_en: '€25 voucher', price_cents: 2500, value_cents: 2500, is_flexible_value: false, description_nl: 'Ook geldig op de lunchkaart.', description_en: 'Also valid on the lunch menu.', sibling_vouchers: [{ id: 'fixed', value_cents: 2500, price_cents: 2500 }] },
  surprise: { ...base, id: 'surprise', type: 'offer', title_nl: 'Proeverij voor twee', title_en: 'Tasting for two', price_cents: 4750, inclusions: ['Vijf gerechten', 'Twee drankjes'],
    offer_conditions_nl: 'For 2 people. Reservation required.', offer_conditions_en: 'For 2 people. Reservation required.', description_nl: 'Vijf kleine gerechten.', description_en: 'Five small dishes.' },
  // the common live case: a Surprise without saved inclusion lines (the block used to disappear)
  plain: { ...base, id: 'plain', type: 'offer', title_nl: 'Diner voor twee', title_en: 'Dinner for two', price_cents: 6000, offer_conditions_nl: 'For 2 people.', offer_conditions_en: 'For 2 people.',
    description_nl: 'Een driegangendiner met een glas wijn.', description_en: 'A three-course dinner with a glass of wine.' },
};
const T = {
  nl: { get: 'Dit krijg je', where: 'Waar te gebruiken', terms: 'Alle voorwaarden', menu: 'Menu & Prijzen', persons: 'Voor 2 personen', creditChoose: 'Cadeautegoed ter waarde van het bedrag dat je kiest', credit: (a) => `Cadeautegoed van €${a}`, shop: 'Te besteden in de hele zaak.' },
  en: { get: 'What you get', where: 'Where to use', terms: 'All terms', menu: 'Menu & Prices', persons: 'For 2 people', creditChoose: 'Gift credit in the amount you choose', credit: (a) => `Gift credit of €${a}`, shop: 'To spend anywhere in the shop.' },
};

const browser = await engine.launch();
async function open({ width, locale, theme }) {
  const ctx = await browser.newContext(ctxOptions(width, width > 900 ? 900 : 844));
  await ctx.addInitScript(({ l, th }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', th);
  }, { l: locale, th: theme });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    const g = p.match(/^\/api\/lg\/gifts\/([a-z]+)$/);
    if (g && GIFTS[g[1]]) return json(GIFTS[g[1]]);
    if (/^\/api\/lg\/locations\/[^/]+\/menu$/.test(p)) return json(MENU);
    if (p === '/api/business/me') return json({ error: 'x' }, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const txt = async (page, sel) => flat(await page.locator(sel).first().innerText().catch(() => ''));
const go = async (page, id, q = '') => { await page.goto(`${APP}/gift/${id}${q}`, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {}); await page.getByTestId('gift-title').waitFor({ timeout: 60000 }).catch(() => {}); };
const noH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const items = async (page) => (await page.locator('[data-testid=gift-what-you-get] li').allInnerTexts()).map(flat);
// euro amounts compared without the locale's decimal separator
const euro = (s) => s.replace(/(\d),00\b/g, '$1').replace(/(\d)\.00\b/g, '$1');

async function checkOrder(page, tag, withMenu) {
  await page.getByTestId('gift-panel-included').waitFor({ timeout: 10000 }).catch(() => {});
  if (withMenu) await page.getByTestId('gift-panel-menu').waitFor({ timeout: 10000 }).catch(() => {});
  const ids = ['gift-chips', 'gift-panel-included', 'gift-panel-where', 'gift-terms', ...(withMenu ? ['gift-panel-menu'] : []), 'gift-view-place'];
  const ys = await page.evaluate((list) => list.map((id) => { const el = document.querySelector(`[data-testid=${id}]`); return el ? el.getBoundingClientRect().top + window.scrollY : -1; }), ids);
  ok(ys.every((y, i) => y >= 0 && (i === 0 || y > ys[i - 1])), `${tag} order ${ids.map((id, i) => `${id}@${Math.round(ys[i])}`).join(' ')}`);
  // directly below the summary line, directly above Where to use: adjacent rows of the one flat section
  const adj = await page.evaluate(() => {
    const inc = document.querySelector('[data-testid=gift-panel-included]');
    return { first: inc?.parentElement?.firstElementChild === inc, next: inc?.nextElementSibling?.dataset.testid, prevSection: inc?.parentElement?.previousElementSibling?.dataset.testid };
  });
  ok(adj.first && adj.next === 'gift-panel-where' && adj.prevSection === 'gift-chips', `${tag} directly below the summary, directly above Where (${JSON.stringify(adj)})`);
  const inc = await page.locator('[data-testid=gift-panel-included]').evaluate((e) => e.dataset.variant);
  ok(inc === 'flat' && await page.locator('[data-testid=gift-panel-included] [data-panel-icon]').count() === 1 && await page.locator('[data-testid=gift-panel-included] [data-panel-sub]').count() === 0, `${tag} same flat row style, small icon, no subtitle`);
}

const WIDTHS = (process.env.WIDTHS || '320,390,1280').split(',').map(Number);
for (const theme of ['light', 'dark']) {
  for (const width of WIDTHS) {
    for (const locale of ['nl', 'en']) {
      const L = T[locale]; const tag = `${theme} ${width}px ${locale}`;
      const { ctx, page, errs } = await open({ width, locale, theme });

      // Choice (flexible): block present before an amount is chosen, follows the chosen amount
      await go(page, 'choice');
      await checkOrder(page, `${tag} choice`, true);
      ok((await txt(page, '[data-testid=gift-panel-included] button')) === L.get, `${tag} title "${L.get}"`);
      ok(await page.getByTestId('gift-panel-included-body').count() === 0, `${tag} closed by default like the other blocks`);
      await page.locator('[data-testid=gift-panel-included] button[aria-expanded]').click();
      let li = await items(page);
      // Review #38: a Value Gift always opens with its default amount preselected (here the lowest, €50), so the block names that amount
      ok(euro(li[0]) === L.credit(50) && li[1] === L.shop && li.length === 3, `${tag} choice with the preselected amount: ${li.join(' | ')}`);
      await page.locator('[data-testid=amount-10000]').click(); await page.waitForTimeout(300);
      li = await items(page);
      ok(euro(li[0]) === L.credit(100), `${tag} choice follows the chosen amount (${li[0]})`);
      ok(await noH(page), `${tag} choice: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-${locale}-choice.png`, fullPage: true });

      // Choice (fixed amount) with a description: credit lines + the description
      await go(page, 'fixed');
      await checkOrder(page, `${tag} fixed`, true);
      await page.locator('[data-testid=gift-panel-included] button[aria-expanded]').click();
      li = await items(page);
      ok(euro(li[0]) === L.credit(25) && (await txt(page, '[data-testid=gift-included-text]')) === (locale === 'nl' ? GIFTS.fixed.description_nl : GIFTS.fixed.description_en), `${tag} fixed choice: ${li[0]} + description`);

      // Surprise with saved items: person count + the items in order, no repeated description
      await go(page, 'surprise');
      await checkOrder(page, `${tag} surprise`, true);
      await page.locator('[data-testid=gift-panel-included] button[aria-expanded]').click();
      li = await items(page);
      ok(JSON.stringify(li) === JSON.stringify([L.persons, ...GIFTS.surprise.inclusions]) && await page.getByTestId('gift-included-text').count() === 0, `${tag} surprise items: ${li.join(' | ')}`);

      // Surprise without saved items: still shown (person count + description)
      await go(page, 'plain');
      await checkOrder(page, `${tag} plain surprise`, true);
      await page.locator('[data-testid=gift-panel-included] button[aria-expanded]').click();
      li = await items(page);
      ok(JSON.stringify(li) === JSON.stringify([L.persons]) && (await txt(page, '[data-testid=gift-included-text]')) === (locale === 'nl' ? GIFTS.plain.description_nl : GIFTS.plain.description_en), `${tag} surprise without items: person count + description`);
      ok((await txt(page, '[data-testid=gift-panel-where] button')).startsWith(L.where) && (await txt(page, '[data-testid=gift-terms] button')) === L.terms && (await txt(page, '[data-testid=gift-panel-menu] button')) === L.menu, `${tag} other row titles unchanged`);
      ok(await noH(page), `${tag} surprise: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-${locale}-surprise.png`, fullPage: true });

      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}
await browser.close();
console.log(`verify-giftpage-1dec: ${pass} passed, ${fail} failed`);
for (const f of fails) console.log(`  FAIL ${f}`);
process.exit(fail ? 1 : 0);
