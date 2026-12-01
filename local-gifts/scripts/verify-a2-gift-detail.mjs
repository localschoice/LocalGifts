// ONE MASTER 13 Nov 2026 §06 - A2 Gift Detail (Value + Offer) in a real browser, NL + EN, phone / tablet / desktop.
// Production build on :3100; backend stub on :3001; every other host aborted. Nothing reaches the live system.
//   node scripts/verify-a2-gift-detail.mjs        (WIDTHS=320,375,430,768,1280 by default; ENGINE=firefox / DEVICE=... supported)
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/a2-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const LOC = { id: 'loc-1', slug: 'cafe', name: 'Café de Proef', city: { name: 'Haarlem' }, address: 'Grote Markt 1, Haarlem', active: true, availability_state: 'live', coordinates: null };
const base = { status: 'published', availability_state: 'live', images: [], inclusions: [], validity_days: 730, location: LOC, description_nl: null, description_en: null, attributes: [] };
const GIFTS = {
  multi: { ...base, id: 'multi', type: 'value', title_nl: '€25 – €100 Gift Voucher', title_en: '€25 – €100 Gift Voucher', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [2500, 5000, 7500, 10000], flexible_markup_cents: 0, offer_conditions_nl: 'Niet inwisselbaar voor contant geld.', offer_conditions_en: 'Not exchangeable for cash.' },
  single: { ...base, id: 'single', type: 'value', title_nl: '€50 Gift Voucher', title_en: '€50 Gift Voucher', price_cents: 5000, value_cents: 5000, is_flexible_value: false, enabled_value_cents: null, flexible_markup_cents: 0, sibling_vouchers: [{ id: 'single', value_cents: 5000, price_cents: 5000 }] },
  none: { ...base, id: 'none', type: 'value', title_nl: 'Gift Voucher', title_en: 'Gift Voucher', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [], flexible_markup_cents: 0 },
  offer: { ...base, id: 'offer', type: 'offer', title_nl: 'Lunch voor 2', title_en: 'Lunch for 2', description_nl: 'Heerlijke lunch naar keuze.', description_en: 'A lovely lunch of your choice.', price_cents: 1500, value_cents: null, is_flexible_value: false,
    inclusions: ['Een lunch voor twee bij Café de Proef.', 'Kies uit de lunchgerechten van de kaart.'], validity_days: 800 },
};
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const p = new URL(req.url, 'http://x').pathname;
  const m = p.match(/^\/api\/lg\/gifts\/([a-z]+)$/);
  if (m && GIFTS[m[1]]) return send(200, GIFTS[m[1]]);
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/business/me') return send(401, {});
  return send(200, []);
});
await new Promise((r) => api.listen(3001, r));

const L = {
  nl: { badgeV: 'Zelf kiezen', badgeO: 'Verrassing', valTitle: 'Cadeautegoed', valDesc: 'Te besteden in de hele zaak.', choose: 'Kies een bedrag', free: 'Vrij te besteden', once: 'Eenmalig gebruik',
    facts: { value: ['In delen te besteden', '2 jaar geldig'], offer: ['1x gebruiken', '26 maanden geldig'] }, where: 'In de zaak', use: 'Hoe wil je deze Gift gebruiken?', terms: 'Alle voorwaarden', view: 'Bekijk Café de Proef', cta: 'Kies deze Gift',
    typeLine: 'Cadeautegoed · Zelf kiezen', get: 'Dit krijg je', none: 'niet te koop', title: 'Lunch voor 2', valid: 'Geldig: 2 jaar na aankoop.' },
  en: { badgeV: 'Choice', badgeO: 'Surprise', valTitle: 'Gift Credit', valDesc: 'To spend anywhere in the shop.', choose: 'Choose an amount', free: 'Free to spend', once: 'Single use',
    facts: { value: ['Spend in parts', 'Valid 2 years'], offer: ['Use once', 'Valid 26 months'] }, where: 'In store', use: 'How do you want to use this Gift?', terms: 'All terms', view: 'View Café de Proef', cta: 'Choose this Gift',
    typeLine: 'Gift Credit · Choice', get: 'What you get', none: "can't be bought", title: 'Lunch for 2', valid: 'Valid for 2 years after purchase.' },
};
const BANNED = /731|Vrije keuze|Your Choice|Free Choice|Kies je bedrag|Voor wie is deze Gift|Who is this Gift for|Over Café|About Café/;

const browser = await engine.launch();
const WIDTHS = (process.env.WIDTHS || '320,375,430,768,1280').split(',').map(Number);
for (const width of WIDTHS) {
  const desktop = width >= 1024;
  for (const locale of ['nl', 'en']) {
    const T = L[locale]; const tag = `${width}px ${locale}`;
    const ctx = await browser.newContext(ctxOptions(width, desktop ? 900 : 800));
    await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
    await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const go = async (id, q = '') => { await page.goto(`${APP}/gift/${id}${q}`, { waitUntil: 'networkidle' }); await page.locator('[data-testid=gift-title]').waitFor({ timeout: 20000 }).catch(() => {}); };
    // UI-C03 (16 Nov): two actions; "Cadeau geven" (give) and "Voor jezelf" (self) carry the Gift + amount in their links
    const bar = () => page.locator(desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]');
    const cta = () => bar().getByTestId('gift-cta-give');
    const selfCta = () => bar().getByTestId('gift-cta-self');
    const text = async () => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    const noH = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

    // ── Value with four enabled amounts ──
    await go('multi');
    let body = await text();
    ok((await page.locator('[data-testid=gift-type-badge]').innerText()).includes(T.badgeV), `${tag} value badge "${T.badgeV}"`);
    ok((await page.locator('[data-testid=gift-title]').innerText()).trim() === T.valTitle, `${tag} value title "${T.valTitle}"`);
    ok(body.includes(T.valDesc), `${tag} value one-line description`);
    ok(body.includes('Café de Proef') && body.includes('Haarlem'), `${tag} business · city`);
    // 30 Nov 2026: no price range beside the heading (the amounts below show it)
    ok(body.includes(T.choose) && await page.locator('[data-testid=amount-range]').count() === 0, `${tag} "${T.choose}" without a price range`);
    ok(await page.locator('[data-testid=voucher-amounts] [role=radio]').count() === 4, `${tag} only the 4 enabled amounts`);
    ok(await page.locator('[role=radio][aria-checked=true] [data-testid=amount-2500]').count() === 1, `${tag} lowest amount preselected`);
    // Gift Page V2 (25 Nov 2026): two chips (redemption + validity); "where" moved to the "Waar te gebruiken" block; the separate
    // free-to-spend panel is gone (the "In delen te besteden" chip says it)
    ok(!body.includes(T.free), `${tag} no separate free-to-spend panel (V2)`);
    const facts = await page.locator('[data-testid=gift-chips]').innerText();
    ok(T.facts.value.every((f) => facts.includes(f)) && await page.locator('[data-testid=gift-fact]').count() === 2, `${tag} value fact tiles ${T.facts.value.join(' / ')}`);
    ok((await page.locator('[data-testid=gift-panel-where]').innerText()).includes(T.where), `${tag} "Waar te gebruiken" lists ${T.where}`);
    ok(!BANNED.test(body), `${tag} no retired copy / day count on value page`);
    ok((await cta().getAttribute('data-checkout-href')).endsWith('amount=2500') && (await selfCta().getAttribute('data-checkout-href')).endsWith('amount=2500'), `${tag} both actions carry the chosen amount €25`);
    ok(await page.locator('[data-testid=gift-terms-body]').count() === 0, `${tag} terms closed by default`);
    await page.locator('[data-testid=gift-terms] button').click();
    const terms = await page.locator('[data-testid=gift-terms-body]').innerText();
    ok(terms.includes(T.valid) && /contant|cash/.test(terms), `${tag} terms open: validity + business conditions`);
    ok(await page.locator('[data-testid=gift-view-place]').getAttribute('href') === '/place/loc-1' && (await page.locator('[data-testid=gift-view-place]').innerText()).includes(T.view), `${tag} "${T.view}" opens the Store Page`);
    // order of sections (master hierarchy)
    const order = await page.evaluate(() => ['gift-hero', 'gift-merchant', 'gift-title', 'voucher-amounts', 'gift-chips', 'gift-terms', 'gift-view-place']
      .map((id) => document.querySelector(`[data-testid=${id}]`)?.getBoundingClientRect().top + window.scrollY ?? -1));
    ok(order.every((y, i) => y >= 0 && (i === 0 || y >= order[i - 1] - 1 || desktop)), `${tag} sections in master order ${order.map(Math.round).join(',')}`);
    // pick €50: CTA, URL and checkout link follow; survives reload (back navigation)
    await page.locator('[data-testid=amount-5000]').click();
    await page.waitForTimeout(400);
    ok(page.url().includes('amount=5000'), `${tag} chosen amount kept in the URL`);
    ok((await cta().getAttribute('data-checkout-href')).endsWith('/checkout/multi/personalise/now?amount=5000'), `${tag} checkout payload carries amount=5000`);
    ok((await selfCta().getAttribute('data-checkout-href')).endsWith('/checkout/multi/personalise/self?amount=5000'), `${tag} "${locale === 'nl' ? 'Voor jezelf' : 'For yourself'}" goes to the self path`);
    await page.reload({ waitUntil: 'networkidle' }); await page.locator('[data-testid=gift-title]').waitFor();
    ok(await page.locator('[role=radio][aria-checked=true] [data-testid=amount-5000]').count() === 1, `${tag} €50 still selected after reload/back`);
    ok(await noH(), `${tag} value page no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-value.png`, fullPage: true });

    // ── Value with one amount: no chooser ──
    await go('single');
    ok(await page.locator('[data-testid=voucher-amount-fixed]').count() === 1 && await page.locator('[data-testid=voucher-amounts]').count() === 0, `${tag} one amount: fixed price, no chooser`);
    ok((await cta().getAttribute('data-checkout-href')).endsWith('/checkout/single/personalise/now'), `${tag} one amount: gift action ready`);

    // ── Value with zero enabled amounts: not purchasable, explained ──
    await go('none');
    ok((await page.locator('[data-testid=gift-no-amounts]').innerText()).includes(T.none), `${tag} zero amounts explained`);
    ok(await cta().getAttribute('aria-disabled') === 'true', `${tag} zero amounts: CTA disabled`);

    // ── Offer ──
    await go('offer');
    body = await text();
    ok((await page.locator('[data-testid=gift-type-badge]').innerText()).includes(T.badgeO), `${tag} offer badge "${T.badgeO}"`);
    ok((await page.locator('[data-testid=gift-title]').innerText()).trim() === T.title, `${tag} offer title in ${locale}`);
    ok(await page.locator('[data-testid=voucher-amounts], [data-testid=voucher-amount-fixed]').count() === 0, `${tag} offer: no amount chooser`);
    const box = await page.locator('[data-testid=gift-price-box]').innerText();
    // 30 Nov 2026: price (+ person count) only; the type is the badge on the photo, the one Like sits beside the title
    ok(box.includes('€15') && !box.includes(T.badgeO) && await page.locator('[data-testid=gift-merchant-row] [data-testid=gift-like]').count() === 1, `${tag} offer price €15, no repeated type, Like on the row below the photo (V3)`);
    const ofacts = await page.locator('[data-testid=gift-chips]').innerText();
    ok(T.facts.offer.every((f) => ofacts.includes(f)), `${tag} offer fact tiles`);
    ok(body.includes(T.get), `${tag} "${T.get}" block present`);
    await page.locator('[data-testid=gift-panel-included] button').first().click(); // V2: closed by default
    ok((await page.locator('[data-testid=gift-what-you-get]').innerText()).includes('Een lunch voor twee bij Café de Proef.'), `${tag} "${T.get}" lists the real inclusions`);
    ok(!BANNED.test(body), `${tag} no retired copy on offer page`);
    ok((await cta().getAttribute('data-checkout-href')).endsWith('/checkout/offer/personalise/now') && (await selfCta().getAttribute('data-checkout-href')).endsWith('/checkout/offer/personalise/self'), `${tag} offer: both actions ready, no amount`);
    ok(await noH(), `${tag} offer page no horizontal scroll`);
    // the fixed CTA never hides the last row
    if (!desktop) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(200);
      const gap = await page.evaluate(() => document.querySelector('[data-testid=gift-cta]').getBoundingClientRect().top - document.querySelector('[data-testid=gift-view-place]').getBoundingClientRect().bottom);
      ok(gap >= 0, `${tag} fixed CTA does not cover "Bekijk" (${Math.round(gap)}px)`);
    }
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-offer.png`, fullPage: true });
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}
await browser.close(); api.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
