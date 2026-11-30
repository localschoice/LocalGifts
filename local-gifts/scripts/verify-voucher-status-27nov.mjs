// 27 Nov 2026 (client item 2) - expired and cancelled vouchers: grey in the My Gifts / Given lists and on the Gift page, status
// readable (Verlopen / Expired, Geannuleerd / Cancelled), no download action, and a readable message when the server refuses a
// download. Production build on :3100 (APP env to override); backend stub on :3001; a local, unsigned customer session; every
// other host aborted. NL + EN, 390 + 1280 px.
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/voucher-status-27nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const now = '2026-11-27T10:00:00Z';
const PAST = '2026-09-01T10:00:00Z';
const FUTURE = '2028-10-31T12:00:00Z';
const QR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const LOC = { id: 'loc-1', slug: 'x', name: 'Café Flow', city: { name: 'Haarlem' }, availability_state: 'live' };
const inst = (id, extra) => ({ id, type: 'value', status: 'delivered', value_cents: 5000, balance_cents: 5000, price_paid_cents: 5000, created_at: now, updated_at: now,
  expires_at: FUTURE, is_gift: false, role: 'self', revealed_at: null, gift: { id: 'gift-1', title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: LOC, ...extra });
const voucher = (status, extra = {}) => ({ type: 'value', theme: 'yellow', status, status_reason: null, business_name: 'Café Flow', city: 'Haarlem', slogan_nl: null, slogan_en: null,
  image_url: null, title_nl: 'Cadeautegoed', title_en: 'Gift credit', original_cents: 5000, remaining_cents: 5000, reference_value_cents: null, issued_at: now, expires_at: FUTURE,
  gift_id: 'LG-AAAA0001', gift_code: null, qr_data_url: null, terms_path: '/gift-terms/t-1', has_terms_snapshot: true, legacy: false, conditions_nl: null, conditions_en: null, inclusions: [], ...extra });
const ACTIVE_V = () => voucher('ACTIVE', { gift_code: 'ABCD-EFGH', qr_data_url: QR });

const DETAIL = {
  'd-ok': inst('d-ok', { voucher: ACTIVE_V() }),
  'd-stale': inst('d-stale', { voucher: ACTIVE_V() }), // the page still shows it active; the server says it expired meanwhile
  'd-expired': inst('d-expired', { status: 'expired', expires_at: PAST, voucher: voucher('EXPIRED', { expires_at: PAST }) }),
  'd-lagging': inst('d-lagging', { status: 'delivered', expires_at: PAST, voucher: voucher('EXPIRED', { expires_at: PAST }) }),
  'd-cancelled': inst('d-cancelled', { status: 'cancelled', voucher: voucher('BLOCKED', { status_reason: 'cancelled' }) }),
  'd-refunded': inst('d-refunded', { status: 'refunded', refunded_at: '2026-10-02T10:00:00Z', voucher: voucher('REFUNDED') }),
  // Client answer 6 (30 Nov 2026): a refund Mollie has not confirmed yet reads "Terugbetaling in behandeling" / "Refund pending".
  'd-pending': inst('d-pending', { refund_pending: true, voucher: voucher('REFUND_PENDING') }),
};
const DOWNLOAD = {
  'd-ok': [200, { voucher: ACTIVE_V() }],
  'd-stale': [410, { error: 'Voucher download not available', code: 'voucher_expired', voucher_status: 'EXPIRED' }],
};
const LIST = [inst('l-active', {}), inst('l-expired', { status: 'expired', expires_at: PAST }), inst('l-lagging', { expires_at: PAST }), inst('l-cancelled', { status: 'cancelled' }), inst('l-refunded', { status: 'refunded', refunded_at: '2026-10-02T10:00:00Z' }), inst('l-pending', { refund_pending: true })];
const GIVEN = [
  { id: 'g-active', type: 'value', status: 'delivered', delivery_status: 'gift_opened', value_cents: 5000, recipient_name: 'Joost', delivered_at: now, price_paid_cents: 5000, created_at: now, expires_at: FUTURE, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: LOC },
  { id: 'g-expired', type: 'value', status: 'delivered', value_cents: 5000, recipient_name: 'Lotte', delivered_at: now, price_paid_cents: 5000, created_at: now, expires_at: PAST, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: LOC },
  { id: 'g-pending', type: 'value', status: 'delivered', delivery_status: 'gift_opened', refund_pending: true, value_cents: 5000, recipient_name: 'Eva', delivered_at: now, price_paid_cents: 5000, created_at: now, expires_at: FUTURE, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: LOC },
  { id: 'g-cancelled', type: 'value', status: 'cancelled', value_cents: 5000, recipient_name: 'Tom', delivered_at: now, price_paid_cents: 5000, created_at: now, expires_at: FUTURE, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: LOC },
];
const downloadCalls = [];

const api = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const url = new URL(req.url, 'http://x'); const p = url.pathname;
  let m = p.match(/^\/api\/lg\/me\/gifts\/([^/]+)\/voucher-download$/);
  if (m) { downloadCalls.push(m[1]); const [code, body] = DOWNLOAD[m[1]] ?? [410, { code: 'voucher_expired' }]; return send(code, body); }
  m = p.match(/^\/api\/lg\/me\/gifts\/([^/]+)$/);
  if (m) return DETAIL[m[1]] ? send(200, { ...DETAIL[m[1]], redemptions: [], delivery_orders: [] }) : send(404, { error: 'Gift not found' });
  if (p === '/api/lg/me/gifts') {
    const filter = url.searchParams.get('filter') || 'active';
    const items = filter === 'all' ? LIST : LIST.slice(0, 1);
    return send(200, { items, page: 1, limit: 20, total: items.length });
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
  nl: { pending: 'Terugbetaling in behandeling', expired: 'Verlopen', cancelled: 'Geannuleerd', refunded: 'Terugbetaald', blocked: 'Deze Gift is verlopen en kan niet meer worden gedownload.', blockedWord: 'Geblokkeerd' },
  en: { pending: 'Refund pending', expired: 'Expired', cancelled: 'Cancelled', refunded: 'Refunded', blocked: 'This Gift has expired, so it can no longer be downloaded.', blockedWord: 'Blocked' },
};
const norm = (s) => s.replace(/ | /g, ' ').replace(/\s+/g, ' ');
const isGrey = (loc) => loc.evaluate((el) => /grayscale/.test(getComputedStyle(el).filter)).catch(() => false);

const browser = await engine.launch();
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const T = L[locale]; const tag = `${width}px ${locale}`;
    const ctx = await browser.newContext({ ...ctxOptions(width, 900), acceptDownloads: true });
    await ctx.addInitScript(({ l, s }) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', s); }, { l: locale, s: SESSION });
    await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const go = async (path, wait) => { await page.goto(APP + path, { waitUntil: 'networkidle' }); await page.locator(wait).first().waitFor({ timeout: 20000 }).catch(() => {}); await page.waitForTimeout(500); };

    // ─── My Gifts list (All filter) ───
    await go('/my-gifts/bought', '[data-testid=mygifts-count]');
    await page.locator('[data-testid=mygifts-filter-all]').click().catch(() => {}); await page.waitForTimeout(900);
    const card = (id) => page.locator(`[data-testid=mygift-card][href="/my-gifts/${id}"]`);
    for (const [id, kind, label] of [['l-expired', 'expired', T.expired], ['l-lagging', 'expired', T.expired], ['l-cancelled', 'cancelled', T.cancelled], ['l-refunded', 'refunded', T.refunded]]) {
      ok(await card(id).getAttribute('data-voucher-closed').catch(() => null) === kind, `${tag} list ${id}: marked ${kind}`);
      ok(await isGrey(card(id).locator('.grayscale').first()), `${tag} list ${id}: shown in grey`);
      ok(norm(await card(id).locator('[data-testid=mygift-status]').innerText().catch(() => '')).includes(label), `${tag} list ${id}: status reads "${label}"`);
    }
    ok(norm(await card('l-pending').locator('[data-testid=mygift-status]').innerText().catch(() => '')).includes(T.pending), `${tag} list refund pending: "${T.pending}"`);
    ok(!norm(await card('l-pending').innerText().catch(() => '')).includes(T.refunded), `${tag} list refund pending: never "${T.refunded}"`);
    ok(await card('l-active').getAttribute('data-voucher-closed').catch(() => 'x') === null && await card('l-active').locator('.grayscale').count() === 0, `${tag} list active Gift: not grey`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-list.png`, fullPage: true });

    // ─── Given list ───
    await go('/my-gifts/given', '[data-testid=given-card]');
    const given = (id) => page.locator(`[data-testid=given-card][href="/given/${id}"]`);
    ok(await isGrey(given('g-expired').locator('.grayscale').first()) && norm(await given('g-expired').locator('[data-testid=given-status]').innerText().catch(() => '')) === T.expired, `${tag} given expired-by-date: grey + "${T.expired}"`);
    ok(await isGrey(given('g-cancelled').locator('.grayscale').first()) && norm(await given('g-cancelled').locator('[data-testid=given-status]').innerText().catch(() => '')) === T.cancelled, `${tag} given cancelled: grey + "${T.cancelled}"`);
    ok(await given('g-active').locator('.grayscale').count() === 0, `${tag} given active: not grey`);
    ok(norm(await given('g-pending').locator('[data-testid=given-status]').innerText().catch(() => '')) === T.pending, `${tag} given refund pending: "${T.pending}"`);

    // ─── Gift page (detail) ───
    for (const [id, label] of [['d-expired', T.expired], ['d-lagging', T.expired], ['d-cancelled', T.cancelled], ['d-refunded', T.refunded]]) {
      await go(`/my-gifts/${id}`, '[data-testid=voucher-status-label]');
      const text = norm(await page.locator('[data-testid=voucher-status-label]').innerText().catch(() => ''));
      ok(text.toLowerCase().startsWith(label.toLowerCase()), `${tag} detail ${id}: status label "${label}" (got "${text}")`);
      ok(await isGrey(page.locator('[data-testid=voucher-card-grey]')), `${tag} detail ${id}: card in grey`);
      ok(await page.locator('[data-testid=voucher-download]').count() === 0 && await page.getByRole('button', { name: /download/i }).count() === 0, `${tag} detail ${id}: no download action`);
      if (id === 'd-cancelled') ok(!norm(await page.locator('body').innerText()).includes(T.blockedWord), `${tag} detail cancelled: not "${T.blockedWord}"`);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${id}.png`, fullPage: true });
    }

    // refund pending: the card says so, never "refunded"
    await go('/my-gifts/d-pending', '[data-testid=voucher-card-viewer], [data-testid=voucher-download]');
    await page.waitForTimeout(500);
    ok(norm(await page.locator('body').innerText()).includes(T.pending), `${tag} detail refund pending: "${T.pending}" shown`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-d-pending.png`, fullPage: true });

    // active Gift: download asks the server first, then saves the file
    downloadCalls.length = 0;
    await go('/my-gifts/d-ok', '[data-testid=voucher-download]');
    ok(await page.locator('[data-testid=voucher-card-grey]').count() === 0, `${tag} detail active: not grey`);
    const dl = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
    await page.locator('[data-testid=voucher-download-front]').click().catch(() => {});
    ok(!!(await dl), `${tag} detail active: front download produces a file`);
    ok(downloadCalls.includes('d-ok'), `${tag} detail active: the server was asked before the download`);

    // page opened while active, the server refuses: readable message, no file, buttons gone
    await go('/my-gifts/d-stale', '[data-testid=voucher-download]');
    let gotFile = false; page.once('download', () => { gotFile = true; });
    await page.locator('[data-testid=voucher-download-pair]').click().catch(() => {});
    await page.locator('[data-testid=voucher-download-blocked]').waitFor({ timeout: 10000 }).catch(() => {});
    const msg = norm(await page.locator('[data-testid=voucher-download-blocked]').innerText().catch(() => ''));
    ok(msg === T.blocked, `${tag} blocked download: message "${T.blocked}" (got "${msg}")`);
    await page.waitForTimeout(800);
    ok(!gotFile, `${tag} blocked download: no file saved`);
    ok(await page.locator('[data-testid=voucher-download-front]').count() === 0, `${tag} blocked download: download buttons removed`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-blocked.png`, fullPage: true });

    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal scroll`);
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}
await browser.close(); api.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
