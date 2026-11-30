/**
 * W02 Business Gift journey + W03 Remaining balance, real browser against `next start`, every API mocked with the real responses of the backend services
 * (BACKEND/scripts/w02-w03-fixtures.mjs). No backend, no database; any request leaving localhost is aborted.
 *
 * Run: next build; `npx next start -p 3461`; then
 *   W_BASE=http://localhost:3461 W_FIXTURES=<fixtures.json> W_SHOTS=<dir> W_IMG=<photo.jpg> W_OFFER_IMG=<photo.png> node scripts/verify-w02-w03.mjs
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.W_BASE ?? 'http://localhost:3461';
const SHOTS = process.env.W_SHOTS ?? '/tmp/w02-shots';
const FIX = JSON.parse(fs.readFileSync(process.env.W_FIXTURES, 'utf8'));
fs.mkdirSync(SHOTS, { recursive: true });

const LOC = 'loc-a';
const VIEWPORTS = { mobile: { width: 390, height: 844 }, small: { width: 320, height: 640 }, desktop: { width: 1280, height: 800 } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'customer-1', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`;
const SESSION = { access_token: TOKEN, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const businessSession = (locale, role = 'owner') => ({ role, permissions: 'all', partnerId: 'partner-a', locale, onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await chromium.launch();

async function open({ viewport, locale, role = 'owner', onApi = null, sale = null }) {
  const ctx = await browser.newContext({ viewport, permissions: ['clipboard-read', 'clipboard-write'] });
  const state = { leaks: [], errors: [], writes: [] };
  await ctx.addInitScript(({ s, locale }) => {
    localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
    localStorage.setItem('lg_locale', locale);
    localStorage.setItem('lg_cookie_consent', 'all');
  }, { s: SESSION, locale });
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.hostname === 'img.test') {
      const file = url.pathname.includes('offer') ? process.env.W_OFFER_IMG : process.env.W_IMG;
      return file ? route.fulfill({ path: file, headers }) : route.abort();
    }
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port === '3001') {
      const p = url.pathname;
      if (req.method() === 'OPTIONS') return json({});
      if (req.method() !== 'GET') state.writes.push(`${req.method()} ${p}`);
      if (onApi) { const out = onApi({ p, method: req.method() }); if (out) return json(out.body, out.status); }
      if (p === '/api/business/me') return json(businessSession(locale, role));
      if (p === '/api/business/locations') return json([{ id: LOC, name: 'Bistro Noor' }]);
      const saleId = p.match(/\/lg\/sales\/([^/]+)$/)?.[1];
      if (saleId) return json(sale ?? Object.values(FIX.sales).find((s) => s.id === saleId));
      const myGift = p.match(/\/me\/gifts\/([^/]+)$/)?.[1];
      if (myGift) return json(Object.values(FIX.myGifts).find((s) => s.id === myGift));
      return json(null);
    }
    if (url.hostname !== 'localhost') { state.leaks.push(req.url()); return route.abort(); }
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => state.errors.push(e.message));
  return { ctx, page, state };
}

const settled = async (page) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(450); };

/** Document overflow and every button whose text is wider than the button. */
const layoutFaults = (page) => page.evaluate(() => {
  const faults = [];
  if (document.documentElement.scrollWidth > window.innerWidth) faults.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
  for (const el of document.querySelectorAll('main button, main a[data-slot="button"], main [data-testid="sale-actions"] a')) {
    if (el.scrollWidth > el.clientWidth + 1) faults.push(`clipped: ${el.textContent.trim().slice(0, 40)}`);
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth + 1) faults.push(`off screen: ${el.textContent.trim().slice(0, 40)}`);
  }
  return faults;
});

const COPY = {
  nl: { timeline: 'Verloop van het cadeau', purchased: 'Cadeau gekocht', partial: 'Gedeeltelijk verzilverd', opened: 'Cadeau geopend', refundTitle: 'Cadeau terugbetaald', refundAmount: 'Terugbetaald bedrag', refundDate: 'Datum terugbetaling', reason: 'Reden', pending: 'Terugbetaling in behandeling', failed: 'Terugbetaling niet gelukt', copy: 'Beveiligde cadeaulink kopiëren', resend: 'Cadeau opnieuw versturen', refund: 'Cadeau terugbetalen', amount: 'Bedrag', balance: 'Resterend tegoed', status: 'Status', sent: 'Cadeau verzonden', e100: '€100,00', e7: '€7,00', e25: '€25,00', partialNote: 'al deels gebruikt' },
  en: { timeline: 'Gift timeline', purchased: 'Gift purchased', partial: 'Partially redeemed', opened: 'Gift opened', refundTitle: 'Gift refunded', refundAmount: 'Refunded amount', refundDate: 'Refund date', reason: 'Reason', pending: 'Refund pending', failed: 'Refund failed', copy: 'Copy secure Gift link', resend: 'Resend Gift', refund: 'Refund Gift', amount: 'Amount', balance: 'Remaining balance', status: 'Status', sent: 'Gift sent', e100: '€100.00', e7: '€7.00', e25: '€25.00', partialNote: 'partly used' },
};
const TIME_RE = /\d{1,2} \w+\.? 2026, \d{2}:\d{2}/;

for (const locale of ['nl', 'en']) {
  const c = COPY[locale];
  for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
    for (const [name, sale] of Object.entries(FIX.sales)) {
      const { ctx, page, state } = await open({ viewport, locale });
      const tag = `${locale}-${vpName}-${name}`;
      await page.goto(`${BASE}/business/sales/${sale.id}`);
      await page.getByTestId('sale-timeline').waitFor({ timeout: 15000 });
      await settled(page);
      await page.screenshot({ path: path.join(SHOTS, `sale-${tag}.png`), fullPage: true });
      const text = await page.locator('body').innerText();
      const html = await page.content();
      const secrets = FIX.secrets[name];
      const leaked = ['PRIVATE-MESSAGE-FIXTURE', '+31699999999', 'RAW-PROVIDER-ERROR-FIXTURE', secrets.gift_code, secrets.redemption_token, secrets.legacy_id].filter((x) => x && html.includes(x));
      const faults = await layoutFaults(page);
      check(`${tag}: no crash, no overflow, no clipped button`, state.errors.length === 0 && faults.length === 0, [...state.errors, ...faults].join('; '));
      check(`${tag}: nothing private in the page`, leaked.length === 0, leaked.join(', '));
      check(`${tag}: no external request`, state.leaks.length === 0, state.leaks.join(' '));
      check(`${tag}: timeline matches the record`, await page.getByTestId('sale-timeline').locator('li').count() === sale.timeline.length && text.includes(c.timeline) && text.includes(c.purchased));
      check(`${tag}: copy-link action kept`, text.includes(c.copy));
      // 27 Nov Refund & Resend (SaleActions.jsx): both buttons are always shown; a server "no" disables the button and shows the reason
      check(`${tag}: resend enabled only when the server allows it`, text.includes(c.resend) && (await page.getByTestId('sale-resend').isEnabled()) === !!sale.actions.can_resend);
      check(`${tag}: refund enabled only when the server allows it`, text.includes(c.refund) && (await page.getByTestId('sale-refund').isEnabled()) === !!sale.actions.can_refund);
      check(`${tag}: no raw status text`, !/Cannot refund|partially_redeemed|delivery_failed|REFUND_PENDING/.test(text));
      await ctx.close();
    }
  }

  // Specifics, once per locale on a phone.
  {
    const { ctx, page } = await open({ viewport: VIEWPORTS.mobile, locale });
    await page.goto(`${BASE}/business/sales/${FIX.sales.partial.id}`);
    await page.getByTestId('sale-timeline').waitFor();
    const stats = await page.getByTestId('sale-stats').innerText();
    check(`${locale}: €100 with €7 left: amount and balance apart`, stats.includes(c.e100) && stats.includes(c.e7));
    const tl = await page.getByTestId('sale-timeline').innerText();
    check(`${locale}: partial redemption has real amounts and a timestamp`, tl.includes(locale === 'nl' ? '€50,00 verzilverd' : '€50.00 redeemed') && tl.includes(locale === 'nl' ? '€7,00 resterend' : '€7.00 remaining') && TIME_RE.test(tl), tl.replace(/\n/g, ' | '));
    check(`${locale}: opening event shown because it is recorded`, tl.includes(c.opened));
    // 27 Nov Refund & Resend: the server's reason code is shown under the (disabled) buttons in the app's own words
    check(`${locale}: clear note instead of the raw refund error`, (await page.getByTestId('sale-action-reasons').innerText()).includes(locale === 'nl' ? 'gedeeltelijk verzilverd' : 'partially redeemed'));
    check(`${locale}: card front keeps €100`, (await page.getByTestId('sale-card').locator('[role=img]').first().getAttribute('aria-label')).includes('€100'));
    check(`${locale}: card back shows no code, says so`, (await page.getByTestId('sale-card').innerText()).match(/alleen zichtbaar voor de ontvanger|only shown to the recipient/));
    await page.getByRole('button', { name: c.copy }).click();
    await page.waitForTimeout(200);
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    check(`${locale}: copy link gives the reveal link`, clip.endsWith(`/gifts/reveal/${FIX.sales.partial.secure_token}`), clip);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ viewport: VIEWPORTS.mobile, locale });
    await page.goto(`${BASE}/business/sales/${FIX.sales.refunded.id}`);
    const panel = page.getByTestId('sale-refund-panel');
    await panel.waitFor();
    const text = await panel.innerText();
    check(`${locale}: refund panel shows real amount, moment and reason`, [c.refundTitle, c.refundAmount, c.refundDate, c.reason, c.e25, 'Op verzoek van koper'].every((x) => text.includes(x)) && text.includes('2026, 17:03'), text.replace(/\n/g, ' | '));
    await ctx.close();
  }
  for (const [name, title] of [['refund_pending', c.pending], ['refund_failed', c.failed]]) {
    const { ctx, page } = await open({ viewport: VIEWPORTS.mobile, locale });
    await page.goto(`${BASE}/business/sales/${FIX.sales[name].id}`);
    const panel = page.getByTestId('sale-refund-panel');
    await panel.waitFor();
    const text = await panel.innerText();
    check(`${locale}: ${name} panel, not shown as refunded`, text.includes(title) && !text.includes(c.refundTitle) && !text.includes(c.refundAmount), text.replace(/\n/g, ' | '));
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ viewport: VIEWPORTS.mobile, locale });
    await page.goto(`${BASE}/business/sales/${FIX.sales.no_history.id}`);
    await page.getByTestId('sale-timeline').waitFor();
    const tl = await page.getByTestId('sale-timeline').locator('li').allInnerTexts();
    check(`${locale}: no delivery or opening history: purchase only`, tl.length === 1 && tl[0].includes(c.purchased), tl.join('|'));
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ viewport: VIEWPORTS.mobile, locale, role: 'staff', sale: FIX.salesStaff.partial });
    await page.goto(`${BASE}/business/sales/${FIX.salesStaff.partial.id}`);
    await page.getByTestId('sale-timeline').waitFor();
    const text = await page.locator('body').innerText();
    // 27 Nov Refund & Resend: staff see both buttons disabled with the server's "not authorised" reason (never usable), and no recipient email
    check(`${locale}: staff cannot resend or refund, and no recipient email`, !(await page.getByTestId('sale-resend').isEnabled()) && !(await page.getByTestId('sale-refund').isEnabled()) && (await page.getByTestId('sale-action-reasons').innerText()).includes(locale === 'nl' ? 'geen toegang' : 'not authorised') && !text.includes('ty@stub.invalid'));
    await ctx.close();
  }
  {
    // A stale screen: the refund page submits and the server refuses. No English backend text may appear.
    // the fixtures are dated 2 Nov, so by now the 14-day refund period has passed: this stale screen still shows the form (server said yes earlier)
    const staleSale = { ...FIX.sales.unused, actions: { ...FIX.sales.unused.actions, can_refund: true, refund_unavailable: null } };
    const { ctx, page, state } = await open({ viewport: VIEWPORTS.mobile, locale, sale: staleSale, onApi: ({ p, method }) => (method === 'POST' && p.endsWith('/refund') ? { status: 409, body: { error: 'invalid_transition', message: 'Cannot refund a gift with status "partially_redeemed"' } } : null) });
    await page.goto(`${BASE}/business/sales/${FIX.sales.unused.id}/refund`);
    await page.locator('#reason').fill('Test');
    await page.locator('button[type=submit]').click();
    const alert = page.getByRole('alert').first();
    await alert.waitFor();
    const text = await alert.innerText();
    check(`${locale}: refused refund reads as a clear message`, !text.includes('Cannot refund') && text.includes(locale === 'nl' ? 'kan niet meer worden terugbetaald' : 'can no longer be refunded'), text);
    check(`${locale}: refund post went out once`, state.writes.filter((w) => w.endsWith('/refund')).length === 1);
    await ctx.close();
  }
  {
    const { ctx, page, state } = await open({ viewport: VIEWPORTS.mobile, locale });
    await page.goto(`${BASE}/business/sales/${FIX.sales.refunded.id}/refund`);
    await page.getByText(locale === 'nl' ? 'Terug naar deze verkoop' : 'Back to this sale').waitFor();
    // client answer 11 (30 Nov): the old delivery form is gone, an old bookmark lands on Sale Detail
    await page.goto(`${BASE}/business/sales/${FIX.sales.refunded.id}/delivery`);
    await page.waitForURL((u) => u.pathname === `/business/sales/${FIX.sales.refunded.id}`);
    await page.getByTestId('sale-actions').waitFor();
    check(`${locale}: refund page refuses a refunded Gift, old delivery page returns to the sale, nothing posted`, state.writes.length === 0);
    await ctx.close();
  }

  // ── W03: the recipient's balance screen ─────────────────────────────────────
  const AVAILABLE = locale === 'nl' ? 'Beschikbaar tegoed' : 'Available balance';
  const ORIGINAL = locale === 'nl' ? 'Oorspronkelijk bedrag' : 'Original amount';
  const VALID = locale === 'nl' ? 'Geldig tot' : 'Valid until';
  const REDEEM = locale === 'nl' ? 'Inwisselen met QR of code' : 'Redeem with QR or code';
  const euro = (n) => (locale === 'nl' ? `€ ${n},00` : `€ ${n}.00`);
  const expected = {
    unused: { available: euro(100), original: euro(100), date: locale === 'nl' ? '3 november 2028' : '3 November 2028', usable: true, theme: 'ivory' },
    partial: { available: euro(7), original: euro(100), date: locale === 'nl' ? '3 november 2028' : '3 November 2028', usable: true, theme: 'ivory' },
    redeemed: { available: locale === 'nl' ? 'Volledig verzilverd' : 'Fully redeemed', original: euro(100), usable: false, theme: 'ivory' },
    refunded: { available: locale === 'nl' ? 'Terugbetaald' : 'Refunded', original: euro(25), usable: false },
    refund_pending: { available: locale === 'nl' ? 'Niet inwisselbaar' : 'Not redeemable', original: euro(50), usable: false },
    refund_failed: { available: locale === 'nl' ? 'Niet inwisselbaar' : 'Not redeemable', original: euro(50), usable: false },
    one_year: { available: euro(100), original: euro(100), date: locale === 'nl' ? '2 november 2027' : '2 November 2027', usable: true },
  };
  for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
    for (const [name, want] of Object.entries(expected)) {
      const gift = FIX.myGifts[name];
      const { ctx, page, state } = await open({ viewport, locale });
      const tag = `${locale}-${vpName}-${name}`;
      await page.goto(`${BASE}/my-gifts/${gift.id}`);
      await page.getByTestId('value-balance-card').waitFor({ timeout: 15000 });
      await settled(page);
      await page.screenshot({ path: path.join(SHOTS, `balance-${tag}.png`), fullPage: true });
      const panel = await page.getByTestId('value-balance-card').innerText();
      check(`W03 ${tag}: no crash`, state.errors.length === 0, state.errors.join('; '));
      check(`W03 ${tag}: available and original apart`, (await page.getByTestId('balance-available').innerText()).includes(want.available) && (await page.getByTestId('balance-original').innerText()).includes(want.original) && panel.includes(AVAILABLE) && panel.includes(ORIGINAL) && panel.includes(VALID) === !['redeemed', 'refunded'].includes(name), panel.replace(/\n/g, ' | '));
      if (want.date) check(`W03 ${tag}: real expiry`, (await page.getByTestId('balance-valid-until').innerText()).includes(want.date));
      const front = await page.locator('.lg-card').first().getAttribute('aria-label');
      check(`W03 ${tag}: card keeps the original denomination`, front.includes(`€${gift.value_cents / 100}`), front);
      check(`W03 ${tag}: redeem offered only when usable`, (await page.getByRole('link', { name: REDEEM }).count() > 0) === want.usable);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      check(`W03 ${tag}: no overflow`, !overflow);
      await ctx.close();
    }
  }
  {
    const { ctx, page } = await open({ viewport: VIEWPORTS.mobile, locale });
    await page.goto(`${BASE}/my-gifts/${FIX.myGifts.partial.id}`);
    await page.getByTestId('value-balance-card').waitFor();
    await page.getByRole('tab').nth(1).click();
    await page.waitForTimeout(250);
    const back = await page.locator('.lg-card').first().innerText();
    check(`W03 ${locale}: card back: €100 credit and €7 remaining apart, code present for the holder`, back.includes(euro(100)) && back.includes(euro(7)) && back.includes(FIX.myGifts.partial.voucher.gift_code), back.replace(/\n/g, ' | ').slice(0, 200));
    await page.screenshot({ path: path.join(SHOTS, `balance-${locale}-mobile-partial-back.png`), fullPage: true });
    await ctx.close();
  }
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) { console.log(failed.map((f) => `FAILED: ${f.name}`).join('\n')); process.exit(1); }
