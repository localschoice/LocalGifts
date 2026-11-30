// ONE MASTER 13 Nov 2026 §10 - My Gifts (Ontvangen / Zelf gekocht / Gegeven) in a real browser, NL + EN, phone / tablet / desktop.
// Production build on :3100; backend stub on :3001; a local, unsigned customer session; every other host aborted.
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/mygifts-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const LONGBIZ = 'Brasserie & Patisserie Het Gouden Hoekje aan de Spaarne';
const LOC = (name = 'Café Flow') => ({ id: 'loc-1', slug: 'x', name, city: { name: 'Haarlem' }, availability_state: 'live' });
const now = '2026-11-13T10:00:00Z';
const inst = (id, extra) => ({ id, type: 'value', status: 'delivered', value_cents: 10000, balance_cents: 10000, price_paid_cents: 10000, created_at: now, updated_at: now,
  expires_at: '2028-10-31T12:00:00Z', is_gift: true, revealed_at: null, buyer_name: 'Sophie', gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: LOC(), ...extra });
const RECEIVED = {
  active: [inst('r-active', {}), inst('r-opened', { type: 'offer', value_cents: null, balance_cents: null, revealed_at: '2026-10-20T10:00:00Z', gift: { title_nl: "Chef's Tasting Menu voor Twee", title_en: "Chef's Tasting Menu for Two", image_url: null }, location: LOC('Bistro Noor') }),
    inst('r-partial', { status: 'partially_redeemed', balance_cents: 4000, last_redeemed_at: '2026-11-01T10:00:00Z', location: LOC(LONGBIZ) })],
  used: [inst('r-used', { status: 'redeemed', balance_cents: 0, last_redeemed_at: '2026-10-12T10:00:00Z' })],
};
RECEIVED.all = [...RECEIVED.active, ...RECEIVED.used, inst('r-exp', { status: 'expired', expires_at: '2026-09-01T10:00:00Z' }), inst('r-ref', { status: 'refunded', refunded_at: '2026-10-02T10:00:00Z' })];
const BOUGHT = { active: [inst('b-1', { is_gift: false, value_cents: 5000, balance_cents: 5000, location: LOC('LocalGifts') })], used: [], all: [] };
BOUGHT.all = BOUGHT.active;
const GIVEN = [
  { id: 'g-1', type: 'offer', status: 'delivered', delivery_status: 'gift_opened', recipient_name: 'Joost', delivered_at: '2026-10-31T10:00:00Z', price_paid_cents: 999, created_at: now, gift: { title_nl: 'Pachira', title_en: 'Pachira', image_url: null }, location: LOC('B&B Bloemen') },
  { id: 'g-2', type: 'value', status: 'partially_redeemed', value_cents: 5000, recipient_name: 'Lotte van den Berg-Hoogeveen', delivered_at: '2026-10-24T10:00:00Z', price_paid_cents: 5000, created_at: now, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: LOC('LocalGifts') },
  { id: 'g-3', type: 'offer', status: 'scheduled', recipient_name: 'Tom', scheduled_at: '2026-12-20T09:00:00Z', scheduled_timezone: 'Europe/Amsterdam', price_paid_cents: 7950, created_at: now, gift: { title_nl: "Chef's Tasting Menu voor Twee", title_en: "Chef's Tasting Menu for Two", image_url: null }, location: LOC('Bistro Noor') },
];
const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const url = new URL(req.url, 'http://x'); const p = url.pathname;
  if (p === '/api/lg/me/gifts') {
    const src = url.searchParams.get('tab') === 'bought' ? BOUGHT : RECEIVED;
    const items = src[url.searchParams.get('filter') || 'active'] ?? [];
    return send(200, { items: items.map((i) => ({ ...i, role: url.searchParams.get('tab') === 'bought' ? 'self' : 'received' })), page: 1, limit: 20, total: items.length });
  }
  if (p === '/api/lg/me/cards') return send(200, { items: [] });
  if (p === '/api/lg/me/given') return send(200, { items: GIVEN.map((g) => ({ ...g, role: 'given' })), page: 1, limit: 20, total: GIVEN.length });
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/lg/me' || p === '/api/lg/me/profile') return send(200, { id: 'cust-1', email: 'qa@example.invalid', first_name: 'QA', onboarding_completed_at: now });
  if (p === '/api/lg/website-phase') return send(200, { phase: 'LAUNCHED' });
  if (p === '/api/business/me') return send(403, { error: 'not_a_business' });
  return send(200, []);
});
await new Promise((r) => api.listen(3001, r));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'cust-1', exp, role: 'authenticated', email: 'qa@example.invalid' })}.sig`;
const SESSION = JSON.stringify({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'cust-1', email: 'qa@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} } });

const L = {
  nl: { tabs: ['Ontvangen', 'Zelf gekocht', 'Gegeven'], count: (n) => `${n} Cadeau${n === 1 ? '' : 's'}`, active: 'Actief', opened: 'Cadeau geopend', partial: 'Deels gebruikt', used: 'Gebruikt', expired: 'Verlopen', refunded: 'Terugbetaald',
    valid: 'Geldig t/m 31 okt 2028', avail: '€100 beschikbaar', availOf: '€40 van €100 beschikbaar', openedOn: 'Geopend op 20 okt 2026', usedOn: 'Gebruikt op 12 okt 2026', title: '€100 Cadeautegoed', offer: "Chef's Tasting Menu voor Twee",
    to: 'Aan Joost', sent: 'Verzonden op 31 okt 2026', planned: 'Gepland voor 20 dec 2026, 10:00', fUsed: 'Gebruikt', fAll: 'Alles', sched: 'Gepland', expiredOn: 'Verlopen op 1 sep 2026', refundedOn: 'Terugbetaald op 2 okt 2026' },
  en: { tabs: ['Received', 'Purchased', 'Given'], count: (n) => `${n} Gift${n === 1 ? '' : 's'}`, active: 'Active', opened: 'Gift opened', partial: 'Partly used', used: 'Used', expired: 'Expired', refunded: 'Refunded',
    valid: 'Valid until 31 Oct 2028', avail: '€100 available', availOf: '€40 of €100 available', openedOn: 'Opened on 20 Oct 2026', usedOn: 'Used on 12 Oct 2026', title: '€100 Gift Credit', offer: "Chef's Tasting Menu for Two",
    to: 'To Joost', sent: 'Sent on 31 Oct 2026', planned: 'Scheduled for 20 Dec 2026, 10:00', fUsed: 'Used', fAll: 'All', sched: 'Scheduled', expiredOn: 'Expired on 1 Sept 2026', refundedOn: 'Refunded on 2 Oct 2026' },
};
const norm = (s) => s.replace(/ | /g, ' ').replace(/\s+/g, ' ');

const browser = await engine.launch();
const WIDTHS = (process.env.WIDTHS || '320,375,430,768,1280').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const T = L[locale]; const tag = `${width}px ${locale}`;
    const ctx = await browser.newContext(ctxOptions(width, 900));
    await ctx.addInitScript(({ l, s }) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', s); }, { l: locale, s: SESSION });
    await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const go = async (path, wait = '[data-testid=mygifts-count]') => { await page.goto(APP + path, { waitUntil: 'networkidle' }); await page.locator(wait).first().waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(500); };
    const clipped = () => page.evaluate(() => [...document.querySelectorAll('[data-testid=mygift-card] p, [data-testid=mygift-card] span, a[href^="/given/"] p, a[href^="/given/"] span')]
      .filter((e) => !e.childElementCount && e.textContent.trim() && (e.scrollWidth > e.clientWidth + 1 || getComputedStyle(e).textOverflow === 'ellipsis')).map((e) => e.textContent.trim().slice(0, 30)));
    const noH = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

    await go('/my-gifts');
    const head = norm(await page.locator('main').innerText().catch(() => page.locator('body').innerText()));
    ok(await page.locator('[data-testid=mygifts-giftbox] img').evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false), `${tag} decorative gift box shown`);
    const tabs = await page.locator('[data-testid=mygifts-tabs] a').allInnerTexts();
    ok(JSON.stringify(tabs.map((x) => x.trim())) === JSON.stringify(T.tabs) && await page.locator('[data-testid=mygifts-tabs] a svg').count() === 3, `${tag} 3 tabs with icons ${tabs.join('/')}`);
    ok(!/Geschiedenis|History/.test(head), `${tag} no History tab`);
    ok((await page.locator('[data-testid=mygifts-count]').innerText()).trim() === T.count(3) && await page.locator('[data-testid=mygift-card]').count() === 3, `${tag} received active: visible count "${T.count(3)}"`);
    const cards = (await page.locator('[data-testid=mygift-card]').allInnerTexts()).map(norm);
    if (process.env.DEBUG) console.log(cards, (await page.locator('a[href^="/given/"]').allInnerTexts()));
    ok(cards[0].includes(T.active) && cards[0].includes(T.title) && cards[0].includes(T.avail) && cards[0].includes(T.valid), `${tag} active card: badge, title, balance, full validity`);
    ok(cards[1].includes(T.opened) && cards[1].includes(T.offer) && cards[1].includes(T.openedOn) && cards[1].includes(T.valid), `${tag} opened card: "${T.opened}" + opened date + validity`);
    ok(cards[2].includes(T.partial) && cards[2].includes(T.availOf) && cards[2].includes(LONGBIZ), `${tag} partial card: "${T.partial}" + remaining of total + long business name`);
    ok((await clipped()).length === 0, `${tag} received: no clipped/ellipsised text ${(await clipped()).join(' | ')}`);
    ok(await noH(), `${tag} received: no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-received.png`, fullPage: true });
    await page.locator('[data-testid=mygifts-filter-used]').click(); await page.waitForTimeout(800);
    const used = norm(await page.locator('[data-testid=mygift-card]').first().innerText());
    ok((await page.locator('[data-testid=mygifts-count]').innerText()).trim() === T.count(1) && used.includes(T.used) && used.includes(T.usedOn), `${tag} Used filter: count 1, "${T.used}" + used date`);
    await page.locator('[data-testid=mygifts-filter-all]').click(); await page.waitForTimeout(800);
    const all = (await page.locator('[data-testid=mygift-card]').allInnerTexts()).map(norm);
    ok(all.length === 6 && (await page.locator('[data-testid=mygifts-count]').innerText()).trim() === T.count(6), `${tag} All filter: 6 incl. expired + refunded`);
    ok(all.some((c) => c.includes(T.expired) && c.includes(T.expiredOn)) && all.some((c) => c.includes(T.refunded) && c.includes(T.refundedOn)), `${tag} expired + refunded show their real dates`);
    await page.locator('[data-testid=mygifts-filter-active]').click();

    await go('/my-gifts/bought');
    ok((await page.locator('[data-testid=mygifts-count]').innerText()).trim() === T.count(1), `${tag} bought: count 1`);
    const bc = norm(await page.locator('[data-testid=mygift-card]').first().innerText());
    ok(bc.includes(T.active) && !bc.includes(T.opened), `${tag} bought card: Active, never "opened"`);

    await go('/my-gifts/given', 'a[href^="/given/"]');
    ok((await page.locator('[data-testid=mygifts-count]').innerText()).trim() === T.count(3), `${tag} given: count 3`);
    const gc = (await page.locator('a[href^="/given/"]').allInnerTexts()).map(norm);
    if (process.env.DEBUG) console.log(gc);
    ok(gc[0].includes(T.to) && gc[0].includes(T.sent) && gc[0].includes('€9,99') && gc[1].includes(locale === 'nl' ? '€50 Cadeautegoed' : '€50 Gift Credit'), `${tag} given card: recipient, sent date, amount`);
    ok(gc[1].includes(T.partial) && gc[1].includes('Lotte van den Berg-Hoogeveen'), `${tag} given partial: "${T.partial}", full recipient name`);
    ok(gc[2].includes(T.planned), `${tag} given scheduled: planned date`);
    ok(!gc.join(' ').match(locale === 'nl' ? /\bTo |\bSent / : /\bAan |Verzonden/), `${tag} given: no mixed-language strings`);
    ok((await clipped()).length === 0, `${tag} given: no clipped text ${(await clipped()).join(' | ')}`);
    ok(await noH(), `${tag} given: no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-given.png`, fullPage: true });
    await go('/my-gifts/given/scheduled', 'a[href^="/given/"]');
    ok((await page.locator('[data-testid=mygifts-count]').innerText()).trim() === T.count(1), `${tag} given ${T.sched}: count 1`);
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}
await browser.close(); api.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
