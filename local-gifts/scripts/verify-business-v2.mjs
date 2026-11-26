// Task 1 (Gift Maker drafts) + Task 2 (Business Dashboard V2), 18 Nov 2026, in a real browser. NL + EN, phones + desktop.
// Production build (APP, default http://localhost:3230). Every API call is mocked inside the browser: nothing leaves localhost.
//   APP=http://localhost:3230 node scripts/verify-business-v2.mjs     (WIDTHS=375,390,430,1280 default; ENGINE=firefox supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3230';
const SHOTS = process.env.SHOTS || `/tmp/business-v2-shots-${process.env.ENGINE || 'chromium'}`;
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };
const LOC = { id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', active: true }; // same shape as GET /api/business/locations
const iso = (min) => new Date(Date.now() + min * 60000).toISOString();
// order dates relative to today (fixed dates went stale on 23 Nov 2026 and dropped the orders from Home)
const dayPlus = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

const baseGift = { location_id: 'loc-1', type: 'offer', description_nl: 'Driegangen', description_en: 'Three courses', images: ['https://img.test/a.jpg'], image_url: 'https://img.test/a.jpg', inclusions: [], quantity_sold: 0, validity_days: 731, together_eligible: 'unknown', delivery_enabled: false, review_request: null, pending_change: null };
function initialGifts() {
  return [
    { ...baseGift, id: 'a1', status: 'published', title_nl: 'Diner voor twee', title_en: 'Dinner for two', price_cents: 5000, reference_value_cents: 6000, offer_conditions_nl: 'For 2 people.', pending_change: { id: 'pc1', status: 'changes_requested', decision_note: 'Foto aanpassen', fields: {} } },
    { ...baseGift, id: 'r1', status: 'draft', title_nl: 'Lunch', title_en: 'Lunch', price_cents: 2500, reference_value_cents: 3000, review_request: { id: 'rr1', status: 'pending' } },
    { ...baseGift, id: 'x1', status: 'draft', title_nl: 'High tea', title_en: 'High tea', price_cents: 3500, reference_value_cents: 4000, review_request: { id: 'rr2', status: 'rejected' } },
    { ...baseGift, id: 'd2', status: 'draft', title_nl: 'Brunch compleet', title_en: 'Brunch compleet', price_cents: 4000, reference_value_cents: 5000, offer_conditions_nl: 'For 2 people.\n\nAlleen in het weekend' },
  ];
}
// built per request: the deadlines are minutes from now, and the suite runs longer than that
const REQUESTS = () => [
  { id: 'q-late', gift: { public_id: 'LG-AAA111', title_nl: 'Thuismenu', title_en: 'Home menu' }, status: 'requested', expires_at: iso(12), preferred_date: dayPlus(2), window_start: '17:00', window_end: '19:00', full_postcode: '1017 CJ', house_number: '1', phone: '0611111111', gift_instance_id: 'i1' },
  { id: 'q-soon', gift: { public_id: 'LG-BBB222', title_nl: 'Thuismenu', title_en: 'Home menu' }, status: 'requested', expires_at: iso(4), preferred_date: dayPlus(2), window_start: '19:00', window_end: '21:00', full_postcode: '1017 CJ', house_number: '2', phone: '0622222222', gift_instance_id: 'i2' },
  { id: 'q-conf', status: 'confirmed', expires_at: iso(-30), preferred_date: dayPlus(3), window_start: '17:00', window_end: '19:00', full_postcode: '1017 CJ', house_number: '3', phone: '0633333333', gift_instance_id: 'i3' },
];
const DASH = { payments_received_cents: 125000, value_redeemed_cents: 40000, payable_cents: 38000, payouts_completed_cents: 0, active_gifts_count: 1, recent_sales: [{ id: 'i1', gift_id_public: 'LG-1', price_paid_cents: 5000, is_gift: true, status: 'delivered', created_at: iso(-60), gift: { title_nl: 'Diner voor twee', title_en: 'Dinner for two' } }], attention_required: { delivery_failed_count: 1, rejected_redemptions_count: 0 } };

const browser = await engine.launch();
async function open({ width, locale, empty = false, createDelayMs = 0, deliveryEnabled = false }) {
  const ctx = await browser.newContext(ctxOptions(width, 900));
  const state = { gifts: empty ? [] : initialGifts(), writes: [], nextId: 1 };
  await ctx.addInitScript(({ l, s }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, s: SESSION });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname === 'img.test') return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>' });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    let body = null; try { body = req.postDataJSON(); } catch { body = null; }
    if (m !== 'GET') state.writes.push({ m, p, body });
    const L = '/api/business/locations/loc-1';
    if (p === '/api/business/me') return json({ ...BIZ, locale });
    if (p === '/api/business/locations') return json([LOC]);
    if (p === `${L}/lg/gifts` && m === 'GET') return json({ location: LOC, gifts: state.gifts });
    if (p === `${L}/lg/gifts` && m === 'POST') {
      if (createDelayMs) await new Promise((r) => setTimeout(r, createDelayMs));
      const g = { ...baseGift, ...body, id: `n${state.nextId++}`, status: 'draft', review_request: null, pending_change: null };
      delete g.save_as_draft; state.gifts.push(g); return json(g, 201);
    }
    const gm = p.match(new RegExp(`^${L}/lg/gifts/([a-z0-9]+)$`));
    if (gm) {
      const g = state.gifts.find((x) => x.id === gm[1]);
      if (!g) return json({ error: 'Gift not found' }, 404);
      if (m === 'PATCH') { const { save_as_draft: _f, ...rest } = body ?? {}; Object.assign(g, rest); return json(g); }
      return json({ ...g, redeemed_count: 0, revenue_cents: 0 });
    }
    const pub = p.match(new RegExp(`^${L}/lg/gifts/([a-z0-9]+)/publish$`));
    if (pub) { const g = state.gifts.find((x) => x.id === pub[1]); if (g) g.review_request = { id: 'new', status: 'pending' }; await new Promise((r) => setTimeout(r, 300)); return json({ review_requested: true, gift: g }); }
    if (p === `${L}/lg/delivery-requests`) return json({ requests: empty ? [] : REQUESTS(), server_now: new Date().toISOString() });
    if (p === `${L}/lg/delivery-settings`) return json({ available: true, settings: { location_id: 'loc-1', enabled: deliveryEnabled, pc4_areas: [], delivery_days: [], delivery_windows: [], min_notice_hours: 24 } });
    if (p === `${L}/lg/dashboard`) return json(empty ? { ...DASH, recent_sales: [], attention_required: { delivery_failed_count: 0 } } : DASH);
    if (p.startsWith(`${L}/lg/sales`)) return json({ sales: [], total: 0, page: 1, summary: {} });
    // Real response shapes for the Meer destination pages (business.promote.service.js / business.profile.service.js).
    if (p === `${L}/promote`) return json({ businessName: 'Bistro Noor', url: 'https://localgifts.nl/place/loc-1', qrCodeDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' });
    if (p === `${L}/hours`) return json({ id: 'loc-1', timezone: 'Europe/Amsterdam', opening_hours: null, pending_review: false, special_dates: [], weekly_hours: Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d) => [d, [{ open: '12:00', close: '22:00' }]])) });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, state, errs };
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const go = async (page, path) => { await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 90000 }); await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {}); await page.waitForTimeout(300); };

const T = {
  nl: { orders: 'Bestellingen', order: '1 bestelling vraagt actie', viewOrder: 'Bekijk bestelling', tabs: ['Home', 'Gifts', 'Scan', 'Verkopen', 'Meer'], urgent: 'Nu te doen', clear: 'Niets dringends', giftTabs: ['Actief', 'Concepten', 'In beoordeling'], save: 'Concept opslaan', cont: 'Verder bewerken', untitled: 'Naamloos concept', more: ['Zaakgegevens', 'Fotogalerij beheren', 'Menu & Prijzen', 'Openingstijden', 'Zaakvoorkeuren', 'Thuisbezorging'], manual: 'code' },
  en: { orders: 'Orders', order: '1 order needs action', viewOrder: 'View order', tabs: ['Home', 'Gifts', 'Scan', 'Sales', 'More'], urgent: 'To do now', clear: 'Nothing urgent', giftTabs: ['Active', 'Drafts', 'In review'], save: 'Save draft', cont: 'Continue editing', untitled: 'Untitled draft', more: ['Business details', 'Manage photo gallery', 'Menu & Prices', 'Opening hours', 'Business preferences', 'Home delivery'], manual: 'code' },
};

const WIDTHS = (process.env.WIDTHS || '375,390,430,1280').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const L = T[locale]; const tag = `${width}px ${locale}`;

    // ── Task 2: navigation + Home ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await go(page, '/business');
      await page.waitForURL(/\/business\/home/, { timeout: 15000 }).catch(() => {});
      ok(page.url().endsWith('/business/home'), `${tag} a signed-in business lands on Home (${page.url()})`);
      await page.getByTestId('business-home').waitFor({ timeout: 15000 }).catch(() => {});
      const tabs = page.getByTestId('business-tabbar').locator('a');
      const labels = (await tabs.allInnerTexts()).map((s) => s.trim());
      ok(JSON.stringify(labels) === JSON.stringify(L.tabs), `${tag} 5 tabs in order: ${labels.join(' · ')}`);
      const hrefs = await tabs.evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      ok(hrefs[2] === '/business/redeem', `${tag} Scan opens the scanner route directly`);
      const boxes = await Promise.all([0, 2, 4].map((i) => tabs.nth(i).boundingBox()));
      ok(boxes[1] && Math.abs(boxes[1].x + boxes[1].width / 2 - (boxes[0].x + boxes[2].x + boxes[2].width) / 2) < 6, `${tag} Scan is the center tab`);
      const scanBubble = await page.getByTestId('tab-scan').locator('span').first().evaluate((e) => getComputedStyle(e).backgroundColor);
      ok(scanBubble !== 'rgba(0, 0, 0, 0)' && scanBubble !== 'transparent', `${tag} Scan visually emphasized (${scanBubble})`);
      ok((await page.getByTestId('home-urgent').innerText()).includes(L.urgent), `${tag} Home starts with "${L.urgent}"`);
      const tasks = await page.getByTestId('home-task').evaluateAll((as) => as.map((a) => a.dataset.task));
      ok(tasks[0] === 'dr-q-soon' && tasks[1] === 'dr-q-late', `${tag} the soonest delivery deadline comes first (${tasks.slice(0, 3).join(',')})`);
      ok(tasks.includes('dc-q-conf') && tasks.includes('gr-x1') && tasks.includes('gc-a1') && tasks.includes('mail-failed') && tasks.includes('drafts'), `${tag} genuine tasks: delivery, rejected Gift, change, failed email, drafts (${tasks.join(',')})`);
      ok(tasks.indexOf('dc-q-conf') < tasks.indexOf('gr-x1'), `${tag} dated tasks before undated ones`);
      const first = page.getByTestId('home-task').first();
      ok((await first.innerText()).includes(L.order) && (await first.getByTestId('home-task-detail').innerText()).includes('LG-BBB222') && /\d+ min/.test(await first.getByTestId('home-task-detail').innerText()), `${tag} order card: "${L.order}" with reference, Gift and time left`);
      ok((await first.getByTestId('home-task-cta').innerText()).includes(L.viewOrder) && await first.getAttribute('href') === '/business/orders/q-soon', `${tag} "${L.viewOrder}" links to /business/orders/<request>`);
      ok(!(await page.getByTestId('home-shortcuts').innerText()).match(/\bScan\b/), `${tag} no Scan shortcut on Home`);
      ok(await page.getByTestId('home-kpis').count() === 1 && (await page.getByTestId('home-kpis').innerText()).includes('1.250') === (locale === 'nl'), `${tag} KPIs from the dashboard (${(await page.getByTestId('home-kpis').innerText()).slice(0, 60).replace(/\n/g, ' ')})`);
      ok(await noHScroll(page), `${tag} Home no horizontal scroll`);
      const nav = await page.getByTestId('business-tabbar').boundingBox();
      ok(nav && nav.y + nav.height <= (await page.evaluate(() => window.innerHeight)) + 1, `${tag} tab bar fully on screen`);
      await page.screenshot({ path: `${SHOTS}/home-${width}-${locale}.png`, fullPage: true });

      await page.getByTestId('tab-scan').click();
      await page.waitForURL(/\/business\/redeem/, { timeout: 15000 }).catch(() => {});
      await page.locator('#code').waitFor({ timeout: 15000 }).catch(() => {});
      ok(page.url().includes('/business/redeem') && await page.locator('#code').count() === 1, `${tag} Scan tab opens the scanner screen with manual code entry`);
      ok(await page.getByTestId('tab-scan').getAttribute('aria-current') === 'page', `${tag} Scan tab active on the scanner`);
      await page.screenshot({ path: `${SHOTS}/scan-${width}-${locale}.png` });
      await page.getByTestId('tab-sales').click();
      await page.waitForURL(/\/business\/sales/, { timeout: 15000 }).catch(() => {});
      ok(page.url().endsWith('/business/sales'), `${tag} Verkopen tab opens Sales`);
      ok(errs.length === 0, `${tag} nav/home no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();

      const e = await open({ width, locale, empty: true });
      await go(e.page, '/business/home');
      await e.page.getByTestId('home-all-clear').waitFor({ timeout: 15000 }).catch(() => {});
      ok((await e.page.getByTestId('home-all-clear').innerText().catch(() => '')).includes(L.clear), `${tag} calm empty state when nothing is urgent`);
      await e.ctx.close();
    }

    // ── Task 2: Meer destinations (grouped since the 26 Nov Business Center refinement; verify-business-center.mjs covers the rest) ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await go(page, '/business/more');
      await page.getByTestId('more-management').waitFor({ timeout: 15000 }).catch(() => {});
      const main = (await page.getByTestId('more-management').locator('[data-testid=more-item]').allInnerTexts()).map((s) => s.trim());
      ok(JSON.stringify(main) === JSON.stringify(L.more), `${tag} Zaakbeheer lists ${main.join(' | ')}`);
      const other = await page.locator('[data-testid=more-item]').count();
      ok(other >= 14, `${tag} all existing destinations kept (${other})`);
      const ops = (await page.getByTestId('more-operations').locator('[data-testid=more-item]').allInnerTexts()).map((x) => x.trim());
      const hrefs = await page.locator('[data-testid=more-item]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      await page.screenshot({ path: `${SHOTS}/more-${width}-${locale}.png`, fullPage: true });
      if (width === 375 || width === 1280) {
        for (const href of hrefs.filter((h) => h !== '/business/orders')) {
          const before = errs.length;
          await go(page, href);
          const path = href.split('#')[0];
          const landed = new URL(page.url()).pathname;
          const broken = await page.getByText(/Application error|This page could not be found|404/).count();
          ok(landed === path && broken === 0 && errs.length === before, `${tag} Meer → ${href} opens (${landed}) ${errs.slice(before).join(' | ')}`);
        }
      }
      ok(errs.length === 0, `${tag} Meer no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
      const d = await open({ width, locale, deliveryEnabled: true });
      await go(d.page, '/business/more');
      await d.page.getByTestId('more-operations').waitFor({ timeout: 15000 }).catch(() => {});
      await d.page.waitForTimeout(500);
      const withOrders = (await d.page.getByTestId('more-operations').locator('[data-testid=more-item]').allInnerTexts()).map((x) => x.trim());
      const ordersHref = await d.page.getByTestId('more-operations').locator('[data-testid=more-item]').first().getAttribute('href');
      ok(withOrders[0] === L.orders && ordersHref === '/business/orders', `${tag} delivery on: "${L.orders}" first in Meer (${withOrders[0]} -> ${ordersHref})`);
      ok(!ops.includes(L.orders), `${tag} delivery off: no "${L.orders}" in Meer`);
      await d.ctx.close();
    }

    // ── Task 1: Gifts tabs + save draft at step 1 + resume + save again + submit ──
    {
      const { ctx, page, state, errs } = await open({ width, locale, createDelayMs: 400 });
      await go(page, '/business/gifts');
      await page.getByTestId('gifts-tab-active').waitFor({ timeout: 15000 }).catch(() => {});
      const tabTexts = await Promise.all(['active', 'drafts', 'review'].map((k) => page.getByTestId(`gifts-tab-${k}`).innerText()));
      ok(tabTexts.every((x, i) => x.startsWith(L.giftTabs[i])), `${tag} Gifts tabs ${tabTexts.join(' | ')}`);
      await page.getByTestId('gifts-tab-review').click();
      ok(await page.locator('[data-testid=gift-row][data-gift-id=r1]').count() === 1, `${tag} a submitted Gift sits under "${L.giftTabs[2]}"`);
      await page.getByTestId('gifts-tab-drafts').click();
      ok(await page.locator('[data-testid=gift-row][data-gift-id=x1]').count() === 1 && await page.locator('[data-testid=gift-row][data-gift-id=r1]').count() === 0, `${tag} drafts tab: rejected draft yes, in-review no`);
      ok(await page.getByTestId('gift-continue-editing').count() >= 2, `${tag} each draft has "${L.cont}"`);

      // New Gift: fill only the name, save as draft (required price etc. still empty).
      await go(page, '/business/gifts/create/details');
      if (process.env.DEBUG_C) { console.log('ERRS', errs.join(' || ')); console.log('URL', page.url()); console.log((await page.locator('body').innerText()).slice(0, 800)); }
      await page.getByRole('button', { name: locale === 'nl' ? /Verrassing/ : /Surprise/ }).first().click();
      await page.locator('input[name=name]').fill('Kaasplank');
      const saveBtn = page.getByTestId('gift-save-draft');
      ok((await saveBtn.innerText()).includes(L.save), `${tag} "${L.save}" in the Gift Maker step 1`);
      await saveBtn.dblclick();
      await page.waitForURL(/\/business\/gifts\?tab=drafts/, { timeout: 15000 }).catch(() => {});
      const posts = state.writes.filter((w) => w.m === 'POST' && w.p.endsWith('/lg/gifts'));
      ok(posts.length === 1, `${tag} double tap creates exactly one Gift (${posts.length})`);
      ok(posts[0]?.body?.save_as_draft === true && posts[0].body.title_nl === 'Kaasplank' && posts[0].body.type === 'offer' && posts[0].body.price_cents === undefined, `${tag} draft body: partial, flagged draft ${JSON.stringify(posts[0]?.body).slice(0, 120)}`);
      ok(state.writes.every((w) => !w.p.endsWith('/publish')), `${tag} saving a draft never publishes`);
      const newId = state.gifts.at(-1).id;
      await page.locator(`[data-testid=gift-row][data-gift-id=${newId}]`).waitFor({ timeout: 10000 }).catch(() => {});
      ok(await page.locator(`[data-testid=gift-row][data-gift-id=${newId}]`).count() === 1, `${tag} the new draft appears under ${L.giftTabs[1]}`);
      await page.screenshot({ path: `${SHOTS}/drafts-${width}-${locale}.png`, fullPage: true });

      // Resume: same fields restored, save again = PATCH on the same id.
      await page.locator(`[data-testid=gift-row][data-gift-id=${newId}] [data-testid=gift-continue-editing]`).click();
      await page.waitForURL(/\/gifts\/create\/details/, { timeout: 15000 }).catch(() => {});
      await page.locator('input[name=name]').waitFor({ timeout: 10000 }).catch(() => {});
      ok(await page.locator('input[name=name]').inputValue() === 'Kaasplank', `${tag} "${L.cont}" restores the saved name`);
      ok(await page.locator('input[name=sellingPrice]').inputValue() === '', `${tag} a price never entered stays empty (not 0)`);
      await page.locator('input[name=name]').fill('Kaasplank deluxe');
      await page.getByTestId('gift-save-draft').click();
      await page.waitForURL(/\/business\/gifts\?tab=drafts/, { timeout: 15000 }).catch(() => {});
      const patches = state.writes.filter((w) => w.m === 'PATCH' && w.p.endsWith(`/lg/gifts/${newId}`));
      ok(patches.length === 1 && patches[0].body.title_nl === 'Kaasplank deluxe' && patches[0].body.save_as_draft === true, `${tag} saving again updates the same Gift (PATCH ${patches.length}, POST ${state.writes.filter((w) => w.m === 'POST' && w.p.endsWith('/lg/gifts')).length})`);
      ok(state.gifts.length === 5, `${tag} still one record for the draft (${state.gifts.length} Gifts)`);

      // Submitting an incomplete Gift: field errors, data kept.
      await page.locator(`[data-testid=gift-row][data-gift-id=${newId}] [data-testid=gift-continue-editing]`).click();
      await page.waitForURL(/\/gifts\/create\/details/, { timeout: 15000 }).catch(() => {});
      await page.locator('input[name=name]').waitFor({ timeout: 10000 }).catch(() => {});
      await page.getByRole('button', { name: locale === 'nl' ? /Volgende stap/ : /Next step/ }).click();
      await page.waitForTimeout(400);
      ok(page.url().includes('/create/details') && await page.locator('p.text-destructive').count() > 0, `${tag} incomplete Gift: field errors, stays on step 1`);
      const kept = await page.locator('input[name=name]').inputValue();
      ok(kept === 'Kaasplank deluxe', `${tag} entered data kept after validation (${kept}, ${page.url()})`);
      await page.screenshot({ path: `${SHOTS}/validation-${width}-${locale}.png`, fullPage: true });

      // Complete draft -> submit through the existing review (publish once, even on a double tap).
      await go(page, '/business/gifts?tab=drafts');
      await page.locator('[data-testid=gift-row][data-gift-id=d2] [data-testid=gift-continue-editing]').click();
      await page.waitForURL(/\/gifts\/create\/details/, { timeout: 15000 }).catch(() => {});
      await page.locator('input[name=name]').waitFor({ timeout: 10000 }).catch(() => {});
      for (const [sel, v] of [['input[name=whatIsIncluded]', 'Brood, eieren, koffie'], ['input[name=shortDescription]', 'Uitgebreide brunch']]) {
        if (await page.locator(sel).count() && !(await page.locator(sel).inputValue())) await page.locator(sel).fill(v);
      }
      await page.getByRole('button', { name: locale === 'nl' ? /Volgende stap/ : /Next step/ }).click();
      await page.waitForURL(/\/create\/rules/, { timeout: 10000 }).catch(() => {});
      ok(page.url().includes('/create/rules'), `${tag} complete draft passes step 1 validation`);
      await page.locator('form button[type=submit]').last().click();
      await page.waitForURL(/\/create\/preview/, { timeout: 10000 }).catch(() => {});
      await page.getByTestId('maker-publish').waitFor({ timeout: 10000 }).catch(() => {});
      await page.getByTestId('maker-publish').dblclick();
      await page.waitForURL(/\/business\/gifts$/, { timeout: 15000 }).catch(() => {});
      const pubs = state.writes.filter((w) => w.p.endsWith('/d2/publish'));
      ok(pubs.length === 1, `${tag} submit goes through the existing publish/review once (${pubs.length})`);
      ok(state.writes.filter((w) => w.m === 'POST' && w.p.endsWith('/lg/gifts')).length === 1, `${tag} submitting a resumed draft creates no new Gift`);
      ok(errs.length === 0, `${tag} Gift Maker no page errors ${errs.slice(0, 2).join(' | ')}`);
      ok(await noHScroll(page), `${tag} Gifts no horizontal scroll`);
      await ctx.close();
    }
  }
}
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
