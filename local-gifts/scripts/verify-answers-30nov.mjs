// Client confirmed answers, 30 Nov 2026 (LocalGifts_Confirmed_Answers.pdf) + LG.pdf point 3. Every API call is mocked in the browser.
//   Business: Home has four shortcut tiles and four overview tiles (LG.pdf 3); Sale Detail refund dialog shows "Behouden Gift-servicekosten"
//   (+ video) and that kept fees are LocalGifts' (answers 7/8), payment costs are no longer a kept row (8); a pending refund reads
//   "Terugbetaling in behandeling" (6); a scheduled sale shows "Gepland · date, time" on the list and the detail (12); the old address
//   correction page no longer offers a new address (11).
//   Customer: Given list "Gepland voor <date>, <time>" + "Gepland" badge (12), refund pending badge (6). The Store Page review tab
//   "LocalGifts" (answer 3) is checked by verify-store-hours-reviews-27nov.mjs.
//   NL + EN, 320 / 390 / 1280 px, light + dark.   APP=http://localhost:3100 node scripts/verify-answers-30nov.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/answers-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

// 2 Dec 2026 10:30 Amsterdam
const SCHEDULED_AT = '2026-12-02T09:30:00Z';
const T = {
  nl: {
    shortcuts: ['Nieuwe Gift', 'Mijn Storepagina', 'Menu & Prijzen', 'Openingstijden'],
    retained: 'Behouden Gift-servicekosten', video: 'Behouden Gift-servicekosten – video', note: 'Behouden kosten zijn van LocalGifts',
    pending: 'Terugbetaling in behandeling', scheduledAt: 'Gepland · 2 dec 2026, 10:30', givenPlanned: 'Gepland voor 2 dec 2026, 10:30', givenBadge: 'Gepland',
    m5330: '€53,30', m5032: '€50,32', m199: '€1,99', m99: '€0,99', paymentCosts: 'Extra betaalkosten', lgTab: 'LocalGifts',
  },
  en: {
    shortcuts: ['New Gift', 'My Store Page', 'Menu & Prices', 'Opening hours'],
    retained: 'Retained Gift service fee', video: 'Retained Gift service fee – video', note: 'Retained fees belong to LocalGifts',
    pending: 'Refund pending', scheduledAt: 'Scheduled · 2 Dec 2026, 10:30', givenPlanned: 'Scheduled for 2 Dec 2026, 10:30', givenBadge: 'Scheduled',
    m5330: '€53.30', m5032: '€50.32', m199: '€1.99', m99: '€0.99', paymentCosts: 'Extra payment costs', lgTab: 'LocalGifts',
  },
};

const quote = (delivered) => ({
  paid_cents: 5330, gift_value_cents: 5000, gift_service_fee_cents: 199, service_fee_refund_cents: delivered ? 0 : 199, retained_gift_service_fee_cents: delivered ? 199 : 0,
  video_fee_cents: 99, video_fee_refund_cents: delivered ? 0 : 99, retained_video_fee_cents: delivered ? 99 : 0, payment_fee_cents: 32, payment_fee_refund_cents: 32,
  refund_cents: delivered ? 5032 : 5330, reveal_delivered: delivered, video_delivered: delivered,
});
const actions = (over = {}) => ({ can_resend: true, resend_unavailable: null, resend_available_at: null, can_refund: true, refund_unavailable: null, refund_deadline: '2026-12-11T23:00:00.000Z', refund_quote: quote(false), ...over });
const now = new Date().toISOString();
const sale = (id, over = {}) => ({
  id, secure_token: `tok-${id}`, type: 'value', status: 'delivered', refund_lock: null, is_gift: true, buyer_email: 'liza@test.invalid', buyer_name: 'Liza Grij',
  recipient_name: 'Liz', recipient_email: 'liz@test.invalid', delivery_mode: 'now', delivered_at: now, revealed_at: null, delivery_attempts: 1, scheduled_at: null,
  price_paid_cents: 5000, value_cents: 5000, balance_cents: 5000, expires_at: '2027-09-16T00:00:00Z', refunded_amount_cents: null, refunded_at: null,
  created_at: now, location_id: 'loc-1', gift: { title_nl: 'Tegoed', title_en: 'Credit' }, voucher: null, gift_id: 'LG-ABCD2345', redemptions: [],
  timeline: [{ key: 'purchased', type: 'purchased', at: '2026-10-13T14:20:00Z' }],
  refund: null, redemption_status: 'not_redeemed', delivery_status: 'accepted_by_email_provider', refund_eligible: true, actions: actions(), ...over,
});
const SALES = {
  open: () => sale('open'),
  delivered: () => sale('delivered', { delivery_status: 'delivered', actions: actions({ refund_quote: quote(true) }) }),
  pending: () => sale('pending', { refund_lock: 'pending', voucher: { status: 'REFUND_PENDING' }, refund: { state: 'pending', amount_cents: 5330, at: now, reason: null, provider_confirmed: false },
    actions: actions({ can_resend: false, resend_unavailable: 'refund_pending', can_refund: false, refund_unavailable: 'refund_pending', refund_quote: null }) }),
  scheduled: () => sale('scheduled', { status: 'scheduled', delivery_mode: 'scheduled', delivered_at: null, scheduled_at: SCHEDULED_AT, delivery_status: 'scheduled' }),
};
const LIST = [
  { id: 'scheduled', gift_id_public: null, type: 'value', status: 'scheduled', is_gift: true, scheduled_at: SCHEDULED_AT, schedule_cancelled_at: null, price_paid_cents: 5000, value_cents: 5000, created_at: now, gift: { title_nl: 'Tegoed', title_en: 'Credit' }, refund: null },
  { id: 'pending', gift_id_public: null, type: 'value', status: 'delivered', is_gift: true, scheduled_at: null, price_paid_cents: 5000, value_cents: 5000, created_at: now, gift: { title_nl: 'Tegoed', title_en: 'Credit' }, refund: { state: 'pending', amount_cents: 5330 } },
];
const DASH = { payments_received_cents: 125000, value_redeemed_cents: 30000, payable_cents: 20000, active_gifts_count: 4, recent_sales: [] };
const GIVEN = [
  { id: 'g-sched', type: 'value', status: 'scheduled', delivery_status: 'scheduled', delivery_mode: 'scheduled', scheduled_at: SCHEDULED_AT, scheduled_timezone: 'Europe/Amsterdam', value_cents: 5000, recipient_name: 'Joost', price_paid_cents: 5000, created_at: now, expires_at: '2028-10-31T12:00:00Z', gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: { id: 'loc-1', name: 'Café Flow' }, role: 'given' },
  { id: 'g-pending', type: 'value', status: 'delivered', delivery_status: 'gift_opened', refund_pending: true, value_cents: 5000, recipient_name: 'Eva', delivered_at: now, price_paid_cents: 5000, created_at: now, expires_at: '2028-10-31T12:00:00Z', gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: { id: 'loc-1', name: 'Café Flow' }, role: 'given' },
];

const browser = await chromium.launch();
async function open({ width, locale, theme = 'light', business = true }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme });
  await ctx.addInitScript(({ l, s, k, th }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('lg-theme', th);
    if (!sessionStorage.getItem('a30-seeded')) { localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('a30-seeded', '1'); }
  }, { l: locale, s: SESSION, k: AUTH_KEY, th: theme });
  const calls = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    calls.push(`${req.method()} ${p}`);
    if (p === '/api/business/me') return business ? json({ role: 'owner', permissions: 'all', partnerId: 'p1', locale, onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } }) : json({ error: 'not_a_business' }, 403);
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Soulfood Originals', city: 'Haarlem', active: true }]);
    if (p.endsWith('/lg/dashboard')) return json(DASH);
    if (p === '/api/business/locations/loc-1/lg/sales') return json({ sales: LIST, page: 1, limit: 50, total: LIST.length, summary: { revenue_cents: 10000, orders: 2, refunded_cents: 0 } });
    let m = p.match(/^\/api\/business\/locations\/loc-1\/lg\/sales\/([^/]+)\/delivery$/);
    if (m) return json({ entitled: false, requests: [] });
    m = p.match(/^\/api\/business\/locations\/loc-1\/lg\/sales\/([^/]+)$/);
    if (m && SALES[m[1]]) return json(SALES[m[1]]());
    if (p === '/api/lg/me/given') return json({ items: GIVEN, page: 1, limit: 20, total: GIVEN.length });
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: 'user-a', email: USER.email, first_name: 'QA', onboarding_completed_at: now });
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, calls };
}
const norm = (s) => s.replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
const text = (page, id) => page.getByTestId(id).first().innerText().then(norm).catch(() => '');
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const goto = async (page, path, wait) => { await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 }); await page.locator(wait).first().waitFor({ timeout: 60000 }).catch(() => {}); await page.waitForTimeout(500); };

for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [320, 390, 1280]) {
    for (const theme of width === 390 ? ['light', 'dark'] : ['light']) {
      const tag = `${locale} ${width}px ${theme}`;

      // LG.pdf 3: Business Home, four tiles in both tile sections.
      {
        const { ctx, page, errs } = await open({ width, locale, theme });
        await goto(page, '/business/home', '[data-testid=home-shortcut]');
        const labels = (await page.getByTestId('home-shortcut').allInnerTexts()).map(norm);
        ok(JSON.stringify(labels) === JSON.stringify(L.shortcuts), `${tag} Home: four shortcut tiles ${labels.join(' | ')}`);
        await page.getByTestId('home-kpi').first().waitFor({ timeout: 20000 }).catch(() => {});
        ok(await page.getByTestId('home-kpi').count() === 4, `${tag} Home: four overview tiles`);
        const tops = await page.getByTestId('home-shortcut').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
        ok(new Set(tops).size === 2 && tops[0] === tops[1] && tops[2] === tops[3], `${tag} Home: shortcuts in two even rows (${tops.join(',')})`);
        ok(await noHScroll(page), `${tag} Home: no horizontal scroll`);
        await page.screenshot({ path: `${SHOTS}/home-${locale}-${width}-${theme}.png`, fullPage: true });
        ok(errs.length === 0, `${tag} Home: no page errors ${errs.slice(0, 2).join(' | ')}`);
        await ctx.close();
      }

      // Answers 7/8: refund dialog, nothing delivered (everything back) and delivered with video (service + video kept).
      {
        const { ctx, page, errs } = await open({ width, locale, theme });
        await goto(page, '/business/sales/open', '[data-testid=sale-actions]');
        await page.getByTestId('sale-refund').click();
        await page.getByTestId('refund-dialog').waitFor({ timeout: 10000 }).catch(() => {});
        ok((await text(page, 'refund-amount')).includes(L.m5330), `${tag} not delivered: full ${L.m5330} back (${await text(page, 'refund-amount')})`);
        ok((await text(page, 'refund-retained')).startsWith(L.retained), `${tag} label "${L.retained}" (${await text(page, 'refund-retained')})`);
        ok(await page.getByTestId('refund-payment-costs').count() === 0 && !(await text(page, 'refund-dialog')).includes(L.paymentCosts), `${tag} payment costs are not a kept row`);
        ok(await page.getByTestId('refund-retained-note').count() === 0, `${tag} nothing kept: no LocalGifts note`);
        await page.screenshot({ path: `${SHOTS}/refund-open-${locale}-${width}-${theme}.png` });
        await ctx.close();

        const b = await open({ width, locale, theme });
        await goto(b.page, '/business/sales/delivered', '[data-testid=sale-actions]');
        await b.page.getByTestId('sale-refund').click();
        await b.page.getByTestId('refund-dialog').waitFor({ timeout: 10000 }).catch(() => {});
        ok((await text(b.page, 'refund-retained')).includes(L.m199), `${tag} delivered: service fee kept ${L.m199}`);
        ok((await text(b.page, 'refund-video')).startsWith(L.video) && (await text(b.page, 'refund-video')).includes(L.m99), `${tag} delivered: video fee kept (${await text(b.page, 'refund-video')})`);
        ok((await text(b.page, 'refund-amount')).includes(L.m5032), `${tag} delivered: ${L.m5032} back`);
        ok((await text(b.page, 'refund-retained-note')).startsWith(L.note), `${tag} kept fees are LocalGifts' (${await text(b.page, 'refund-retained-note')})`);
        const fits = await b.page.getByTestId('refund-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
        ok(fits, `${tag} refund dialog fits`);
        await b.page.screenshot({ path: `${SHOTS}/refund-delivered-${locale}-${width}-${theme}.png` });
        ok(errs.length + b.errs.length === 0, `${tag} refund: no page errors ${[...errs, ...b.errs].slice(0, 2).join(' | ')}`);
        await b.ctx.close();
      }

      // Answer 6: pending refund; answer 12: scheduled on list + detail.
      {
        const { ctx, page, errs } = await open({ width, locale, theme });
        await goto(page, '/business/sales', '[data-testid=sale-scheduled-at]');
        ok((await text(page, 'sale-scheduled-at')) === L.scheduledAt, `${tag} list: "${L.scheduledAt}" (${await text(page, 'sale-scheduled-at')})`);
        ok((await text(page, 'sale-refund-badge')).toLowerCase() === L.pending.toLowerCase(), `${tag} list: refund badge "${L.pending}" (${await text(page, 'sale-refund-badge')})`);
        ok(await noHScroll(page), `${tag} list: no horizontal scroll`);
        await page.screenshot({ path: `${SHOTS}/sales-${locale}-${width}-${theme}.png`, fullPage: true });

        await goto(page, '/business/sales/scheduled', '[data-testid=sale-scheduled-at]');
        ok((await text(page, 'sale-scheduled-at')) === L.scheduledAt, `${tag} detail: "${L.scheduledAt}"`);
        await goto(page, '/business/sales/pending', '[data-testid=sale-refund-panel]');
        ok((await text(page, 'sale-status-pill')) === L.pending, `${tag} detail: pill "${L.pending}" (${await text(page, 'sale-status-pill')})`);
        ok((await page.getByTestId('sale-refund-panel').innerText()).includes(L.pending), `${tag} detail: refund panel "${L.pending}"`);
        await page.screenshot({ path: `${SHOTS}/sale-pending-${locale}-${width}-${theme}.png`, fullPage: true });

        // Answer 11: the old correction page offers no new address and lands on Sale Detail.
        await page.goto(`${APP}/business/sales/open/delivery`, { waitUntil: 'domcontentloaded', timeout: 180000 });
        await page.waitForURL(/\/business\/sales\/open$/, { timeout: 30000 }).catch(() => {});
        ok(new URL(page.url()).pathname === '/business/sales/open', `${tag} old delivery page -> Sale Detail (${page.url()})`);
        ok(await page.locator('input[type=email]').count() === 0, `${tag} no recipient address field`);
        ok(errs.length === 0, `${tag} sales: no page errors ${errs.slice(0, 2).join(' | ')}`);
        await ctx.close();
      }

      // Customer: Given list (answers 12 + 6).
      {
        const { ctx, page, errs } = await open({ width, locale, theme, business: false });
        await goto(page, '/my-gifts/given', '[data-testid=given-card]');
        const card = (id) => page.locator(`[data-testid=given-card][href="/given/${id}"]`);
        ok(norm(await card('g-sched').locator('[data-testid=given-scheduled-at]').innerText().catch(() => '')) === L.givenPlanned, `${tag} Given: "${L.givenPlanned}" (${norm(await card('g-sched').locator('[data-testid=given-scheduled-at]').innerText().catch(() => ''))})`);
        ok(norm(await card('g-sched').locator('[data-testid=given-status]').innerText().catch(() => '')) === L.givenBadge, `${tag} Given: badge "${L.givenBadge}"`);
        ok(norm(await card('g-pending').locator('[data-testid=given-status]').innerText().catch(() => '')) === L.pending, `${tag} Given: refund badge "${L.pending}"`);
        ok(await noHScroll(page), `${tag} Given: no horizontal scroll`);
        await page.screenshot({ path: `${SHOTS}/given-${locale}-${width}-${theme}.png`, fullPage: true });
        ok(errs.length === 0, `${tag} Given: no page errors ${errs.slice(0, 2).join(' | ')}`);
        await ctx.close();
      }
    }
  }
}

await browser.close();
console.log(`\nverify-answers-30nov: ${pass} passed, ${fail} failed`);
if (fail) { for (const f of fails) console.log('FAIL', f); process.exit(1); }
