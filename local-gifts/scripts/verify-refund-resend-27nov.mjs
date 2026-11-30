// Refund & Resend | Business (client spec 26 Nov 2026): Sale Detail buttons (active / disabled grey with the reason beneath, once when
// shared), the two confirmations with the exact amounts, the calls they make, the automatic refresh and the Gift Journey lines.
// Every API call is mocked in the browser (logged-in live business).   APP=http://localhost:3300 node scripts/verify-refund-resend-27nov.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3300';
const SHOTS = process.env.SHOTS || '/tmp/refund-resend-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

const L = {
  nl: {
    resend: 'Cadeau opnieuw versturen', refund: 'Cadeau terugbetalen', resendTitle: 'Cadeau opnieuw versturen?', refundTitle: 'Cadeau terugbetalen?',
    resendBody: 'Het cadeau wordt opnieuw naar de oorspronkelijke ontvanger verstuurd.', resendConfirm: 'Opnieuw versturen',
    consequence: 'Na terugbetaling kan dit cadeau niet meer worden gebruikt.', method: 'Het bedrag wordt teruggestort via de oorspronkelijke betaalmethode.',
    paid: 'Oorspronkelijk betaald', retained: 'Behouden Gift-servicekosten', amount: 'Terug te betalen', confirm: 'Terugbetaling bevestigen', cancel: 'Annuleren',
    resent: 'Cadeau opnieuw verstuurd.', pending: 'Terugbetaling in behandeling.',
    period: 'De reguliere terugbetalingstermijn is verstreken.', cooldown: 'Probeer het over enkele minuten opnieuw.', noChannel: 'Geen verzendkanaal beschikbaar.',
    refunded: 'Dit cadeau is terugbetaald.', noAccess: 'Je hebt geen toegang tot deze actie.', partial: 'Dit cadeau is gedeeltelijk verzilverd.',
    events: ['Cadeau opnieuw versturen gestart', 'Cadeau opnieuw verstuurd', 'Terugbetaling in behandeling', 'Cadeau terugbetaald'],
    refundLine: 'Retour: €50,00 | Behouden Gift-servicekosten: €1,99', retainedNote: 'Behouden door LocalGifts, geen deel van je omzet.', m5199: '€51,99', m5000: '€50,00', m199: '€1,99', m0: '€0,00', journeyTitle: 'Verloop van het cadeau',
  },
  en: {
    resend: 'Resend Gift', refund: 'Refund Gift', resendTitle: 'Resend this Gift?', refundTitle: 'Refund this Gift?',
    resendBody: 'The Gift will be resent to the original recipient.', resendConfirm: 'Resend',
    consequence: 'The Gift can no longer be used after the refund.', method: 'The amount will be refunded via the original payment method.',
    paid: 'Originally paid', retained: 'Retained Gift service fee', amount: 'Refund amount', confirm: 'Confirm refund', cancel: 'Cancel',
    resent: 'Gift successfully resent.', pending: 'Refund pending.',
    period: 'The standard refund period has expired.', cooldown: 'Please try again in a few minutes.', noChannel: 'No delivery channel available.',
    refunded: 'This Gift has been refunded.', noAccess: 'You are not authorised to perform this action.', partial: 'This Gift has been partially redeemed.',
    events: ['Gift resend started', 'Gift resent', 'Refund pending', 'Gift refunded'],
    refundLine: 'Refunded: €50.00 | Retained Gift service fee: €1.99', retainedNote: 'Retained by LocalGifts, not part of your revenue.', m5199: '€51.99', m5000: '€50.00', m199: '€1.99', m0: '€0.00', journeyTitle: 'Gift timeline',
  },
};

const quote = (delivered) => ({
  paid_cents: 5199, gift_value_cents: 5000, gift_service_fee_cents: 199, service_fee_refund_cents: delivered ? 0 : 199,
  retained_gift_service_fee_cents: delivered ? 199 : 0, video_fee_cents: 0, video_fee_refund_cents: 0, retained_video_fee_cents: 0, payment_fee_cents: 0, payment_fee_refund_cents: 0,
  refund_cents: delivered ? 5000 : 5199, reveal_delivered: delivered, video_delivered: false,
});
const actions = (over = {}) => ({ can_resend: true, resend_unavailable: null, resend_available_at: null, can_refund: true, refund_unavailable: null, refund_deadline: '2026-12-11T23:00:00.000Z', refund_quote: quote(false), ...over });
const now = new Date().toISOString();
const sale = (id, over = {}) => ({
  id, secure_token: `tok-${id}`, type: 'value', status: 'delivered', refund_lock: null, is_gift: true, buyer_email: 'liza@test.invalid', buyer_name: 'Liza Grij',
  recipient_name: 'Liz', recipient_email: 'liz@test.invalid', delivery_mode: 'now', delivered_at: now, revealed_at: null, delivery_attempts: 1,
  price_paid_cents: 5000, value_cents: 5000, balance_cents: 5000, expires_at: '2027-09-16T00:00:00Z', refunded_amount_cents: null, refunded_at: null,
  created_at: now, location_id: 'loc-1', gift: { title_nl: 'Tegoed', title_en: 'Credit' }, voucher: null, gift_id: 'LG-ABCD2345', redemptions: [],
  timeline: [{ key: 'purchased', type: 'purchased', at: '2026-10-13T14:20:00Z' }, { key: 'd1', type: 'delivery_sent', at: '2026-10-14T04:01:00Z' }],
  refund: null, redemption_status: 'not_redeemed', delivery_status: 'accepted_by_email_provider', refund_eligible: true, actions: actions(), ...over,
});
const REFUNDED_TIMELINE = [
  { key: 'purchased', type: 'purchased', at: '2026-10-13T14:20:00Z' },
  { key: 'rs', type: 'resend_started', at: '2026-11-26T08:39:30Z' },
  { key: 'rd', type: 'resent', at: '2026-11-26T08:40:00Z' },
  { key: 'rp', type: 'refund_pending', at: '2026-11-26T09:15:00Z', amount_cents: 5000 },
  { key: 'rf', type: 'refunded', at: '2026-11-26T09:16:00Z', amount_cents: 5000, retained_service_fee_cents: 199, provider_confirmed: true },
];
const BLOCK = (reason) => actions({ can_resend: false, resend_unavailable: reason, can_refund: false, refund_unavailable: reason, refund_quote: null });
const SALES = {
  within: () => sale('within'),
  delivered: () => sale('delivered', { actions: actions({ refund_quote: quote(true) }), delivery_status: 'delivered' }),
  after: () => sale('after', { actions: actions({ can_refund: false, refund_unavailable: 'period_expired', refund_quote: null }) }),
  partial: () => sale('partial', { status: 'partially_redeemed', balance_cents: 3000, actions: actions({ can_refund: false, refund_unavailable: 'partially_redeemed', refund_quote: null }) }),
  nochannel: () => sale('nochannel', { is_gift: false, actions: actions({ can_resend: false, resend_unavailable: 'no_channel' }) }),
  refunded: () => sale('refunded', { status: 'refunded', balance_cents: 0, refunded_amount_cents: 5000, timeline: REFUNDED_TIMELINE, refund: { state: 'completed', amount_cents: 5000, at: '2026-11-26T09:16:00Z', reason: null, provider_confirmed: true, retained_service_fee_cents: 199 }, actions: BLOCK('refunded') }),
  staff: () => sale('staff', { actions: BLOCK('not_authorised') }),
};

const browser = await chromium.launch();
async function open({ width, locale, role = 'owner' }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const calls = [];
  const state = {}; // sale id -> override after an action
  await ctx.addInitScript(({ l, s, k }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    if (!sessionStorage.getItem('rr-seeded')) { localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('rr-seeded', '1'); }
  }, { l: locale, s: SESSION, k: AUTH_KEY });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) {
      if (url.pathname === '/auth/v1/user') return json(USER);
      return route.abort();
    }
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    if (p === '/api/business/me') return json({ role, permissions: 'all', partnerId: 'p1', locale, onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } });
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Soulfood Originals', city: 'Haarlem', active: true }]);
    let m = p.match(/^\/api\/business\/locations\/loc-1\/lg\/sales\/([^/]+)\/resend$/);
    if (m && req.method() === 'POST') {
      calls.push({ kind: 'resend', id: m[1], key: req.headers()['idempotency-key'], body: req.postDataJSON() });
      state[m[1]] = { actions: actions({ can_resend: false, resend_unavailable: 'cooldown', resend_available_at: new Date(Date.now() + 300000).toISOString() }) };
      return json({ status: 'resent', resent_at: new Date().toISOString() });
    }
    m = p.match(/^\/api\/business\/locations\/loc-1\/lg\/instances\/([^/]+)\/refund$/);
    if (m && req.method() === 'POST') {
      calls.push({ kind: 'refund', id: m[1], key: req.headers()['idempotency-key'], body: req.postDataJSON() });
      state[m[1]] = { refund_lock: 'pending', refund: { state: 'pending', amount_cents: 5000, at: new Date().toISOString(), reason: null, provider_confirmed: false }, actions: BLOCK('refund_pending') };
      return json({ id: m[1], status: 'delivered', refund_lock: 'pending', refund_cents: 5000 }, 202);
    }
    m = p.match(/^\/api\/business\/locations\/loc-1\/lg\/sales\/([^/]+)\/delivery$/);
    if (m) return json({ entitled: false, requests: [] });
    m = p.match(/^\/api\/business\/locations\/loc-1\/lg\/sales\/([^/]+)$/);
    if (m && SALES[m[1]]) return json({ ...SALES[m[1]](), ...(state[m[1]] ?? {}) });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, calls };
}
const go = async (page, id) => {
  await page.goto(`${APP}/business/sales/${id}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('sale-actions').waitFor({ timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
};
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const reasons = async (page) => (await page.getByTestId('sale-action-reasons').locator('p').allInnerTexts().catch(() => [])).map((s) => s.trim());
const isGrey = async (loc) => { await new Promise((r) => setTimeout(r, 400)); return loc.evaluate((el) => {
  // resolve any CSS colour (oklch tokens included) to rgb via a 1px canvas
  const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d');
  x.fillStyle = getComputedStyle(el).backgroundColor; x.fillRect(0, 0, 1, 1);
  const bg = [...x.getImageData(0, 0, 1, 1).data];
  return el.disabled && Math.max(...bg.slice(0, 3)) - Math.min(...bg.slice(0, 3)) < 12 && bg[0] < 250;
}); };
const text = (page, id) => page.getByTestId(id).innerText().then((s) => s.replace(/\s+/g, ' ').trim());

for (const locale of ['nl', 'en']) {
  const T = L[locale];
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;

    // 01 Within the refund period, Reveal not confirmed: both active; refund dialog returns everything; Cancel sends nothing.
    {
      const { ctx, page, errs, calls } = await open({ width, locale });
      await go(page, 'within');
      const resendBtn = page.getByTestId('sale-resend'); const refundBtn = page.getByTestId('sale-refund');
      ok((await resendBtn.innerText()).trim() === T.resend && (await refundBtn.innerText()).trim() === T.refund, `${tag} button labels`);
      ok(await resendBtn.isEnabled() && await refundBtn.isEnabled(), `${tag} within period: both active`);
      ok((await reasons(page)).length === 0, `${tag} within period: no reason line`);
      await page.screenshot({ path: `${SHOTS}/01-within-${locale}-${width}.png`, fullPage: true });
      await refundBtn.click();
      await page.getByTestId('refund-dialog').waitFor({ timeout: 10000 });
      const dialog = await text(page, 'refund-dialog');
      ok(dialog.includes(T.refundTitle) && dialog.includes(T.consequence) && dialog.includes(T.method), `${tag} refund dialog copy`);
      ok((await text(page, 'refund-paid')).includes(T.paid) && (await text(page, 'refund-paid')).includes(T.m5199), `${tag} originally paid ${await text(page, 'refund-paid')}`);
      ok((await text(page, 'refund-retained')).includes(T.retained) && (await text(page, 'refund-retained')).includes(T.m0), `${tag} undelivered keeps no Gift service`);
      ok((await text(page, 'refund-amount')).includes(T.amount) && (await text(page, 'refund-amount')).includes(T.m5199), `${tag} refund amount 51,99`);
      ok((await page.getByTestId('refund-dialog-confirm').innerText()).trim() === T.confirm && (await page.getByTestId('refund-dialog-cancel').innerText()).trim() === T.cancel, `${tag} refund dialog buttons`);
      await page.screenshot({ path: `${SHOTS}/03-refund-unconfirmed-${locale}-${width}.png` });
      await page.getByTestId('refund-dialog-cancel').click();
      await page.getByTestId('refund-dialog').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
      ok(calls.length === 0, `${tag} Cancel sends nothing`);

      // Resend: dialog explains the original recipient, then one call, toast, cooldown reason after the refresh.
      await resendBtn.click();
      await page.getByTestId('resend-dialog').waitFor({ timeout: 10000 });
      const rd = await text(page, 'resend-dialog');
      ok(rd.includes(T.resendTitle) && rd.includes(T.resendBody) && rd.includes('liz@test.invalid'), `${tag} resend dialog copy + recipient`);
      ok((await page.getByTestId('resend-dialog-confirm').innerText()).trim() === T.resendConfirm, `${tag} resend confirm label`);
      await page.screenshot({ path: `${SHOTS}/04-resend-dialog-${locale}-${width}.png` });
      await page.getByTestId('resend-dialog-confirm').click();
      await page.getByText(T.resent).waitFor({ timeout: 10000 }).catch(() => {});
      ok(await page.getByText(T.resent).count() > 0, `${tag} resend toast`);
      ok(calls.filter((c) => c.kind === 'resend').length === 1 && !!calls[0].key, `${tag} one resend call with an idempotency key`);
      await page.waitForFunction(() => document.querySelector('[data-testid=sale-resend]')?.disabled, null, { timeout: 10000 }).catch(() => {});
      ok(await resendBtn.isDisabled() && await isGrey(resendBtn), `${tag} after resend: resend disabled and grey (cooldown)`);
      ok(JSON.stringify(await reasons(page)) === JSON.stringify([T.cooldown]), `${tag} cooldown reason ${(await reasons(page)).join(' | ')}`);
      ok(await refundBtn.isEnabled(), `${tag} refund still active during the resend cooldown`);
      ok(await noHScroll(page), `${tag} no horizontal scroll`);
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // Reveal delivered: Gift service kept, €50 refunded; confirm sends the shown amount; pending blocks both with one reason.
    {
      const { ctx, page, errs, calls } = await open({ width, locale });
      await go(page, 'delivered');
      await page.getByTestId('sale-refund').click();
      await page.getByTestId('refund-dialog').waitFor({ timeout: 10000 });
      ok((await text(page, 'refund-retained')).includes(T.m199), `${tag} delivered keeps the Gift service ${await text(page, 'refund-retained')}`);
      ok((await text(page, 'refund-amount')).includes(T.m5000), `${tag} delivered refund 50,00`);
      await page.screenshot({ path: `${SHOTS}/02-refund-delivered-${locale}-${width}.png` });
      await page.getByTestId('refund-dialog-confirm').click();
      await page.getByText(T.pending).first().waitFor({ timeout: 10000 }).catch(() => {});
      const refundCall = calls.find((c) => c.kind === 'refund');
      ok(refundCall?.body?.expected_refund_cents === 5000 && !!refundCall?.key, `${tag} refund call sends the shown amount + key ${JSON.stringify(refundCall?.body)}`);
      ok(!('amount_cents' in (refundCall?.body ?? {})), `${tag} the business never sends an amount to refund`);
      await page.waitForFunction(() => document.querySelector('[data-testid=sale-refund]')?.disabled, null, { timeout: 10000 }).catch(() => {});
      ok(await page.getByTestId('sale-resend').isDisabled() && await page.getByTestId('sale-refund').isDisabled(), `${tag} pending refund blocks both`);
      ok(JSON.stringify(await reasons(page)) === JSON.stringify([T.pending]), `${tag} shared pending reason shown once ${(await reasons(page)).join(' | ')}`);
      ok(errs.length === 0, `${tag} delivered no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // 02 After the period / partially redeemed / no channel / refunded / staff.
    {
      const { ctx, page, errs, calls } = await open({ width, locale });
      await go(page, 'after');
      ok(await page.getByTestId('sale-resend').isEnabled(), `${tag} after period: resend active`);
      ok(await page.getByTestId('sale-refund').isDisabled() && await isGrey(page.getByTestId('sale-refund')), `${tag} after period: refund disabled and grey`);
      ok(JSON.stringify(await reasons(page)) === JSON.stringify([T.period]), `${tag} period reason beneath ${(await reasons(page)).join(' | ')}`);
      await page.getByTestId('sale-refund').click({ force: true }).catch(() => {});
      ok(await page.getByTestId('refund-dialog').count() === 0, `${tag} a disabled refund opens nothing`);
      await page.screenshot({ path: `${SHOTS}/05-after-period-${locale}-${width}.png`, fullPage: true });

      await go(page, 'partial');
      ok(await page.getByTestId('sale-resend').isEnabled() && await page.getByTestId('sale-refund').isDisabled(), `${tag} partially redeemed: resend only`);
      ok(JSON.stringify(await reasons(page)) === JSON.stringify([T.partial]), `${tag} partial reason`);

      await go(page, 'nochannel');
      ok(await page.getByTestId('sale-resend').isDisabled() && await page.getByTestId('sale-refund').isEnabled(), `${tag} no channel: refund only`);
      ok(JSON.stringify(await reasons(page)) === JSON.stringify([T.noChannel]), `${tag} no-channel reason`);

      await go(page, 'refunded');
      ok(await page.getByTestId('sale-resend').isDisabled() && await page.getByTestId('sale-refund').isDisabled(), `${tag} refunded: both disabled`);
      ok(JSON.stringify(await reasons(page)) === JSON.stringify([T.refunded]), `${tag} refunded reason once`);
      const journey = page.getByTestId('sale-timeline');
      const jt = (await journey.innerText()).replace(/\s+/g, ' ');
      ok(jt.includes(T.journeyTitle), `${tag} journey title`);
      ok(T.events.every((e) => jt.includes(e)), `${tag} journey events ${T.events.filter((e) => !jt.includes(e)).join(' | ')}`);
      const order = await journey.locator('li').evaluateAll((lis) => lis.map((li) => li.dataset.event));
      ok(JSON.stringify(order) === JSON.stringify(['purchased', 'resend_started', 'resent', 'refund_pending', 'refunded']), `${tag} journey order ${order.join(',')}`);
      // Client answers 7 (30 Nov 2026): the kept fee is labelled "Retained Gift service fee" and marked as LocalGifts' money.
      ok((await text(page, 'journey-refund-detail')).startsWith(T.refundLine), `${tag} refund line "${await text(page, 'journey-refund-detail')}"`);
      ok((await text(page, 'journey-retained-note')) === T.retainedNote, `${tag} retained note "${await text(page, 'journey-retained-note')}"`);
      await journey.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/06-journey-refunded-${locale}-${width}.png`, fullPage: true });
      ok(calls.length === 0, `${tag} looking sends nothing`);
      ok(errs.length === 0, `${tag} states no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    {
      const { ctx, page } = await open({ width, locale, role: 'staff' });
      await go(page, 'staff');
      ok(await page.getByTestId('sale-resend').isDisabled() && await page.getByTestId('sale-refund').isDisabled(), `${tag} staff: both disabled`);
      ok(JSON.stringify(await reasons(page)) === JSON.stringify([T.noAccess]), `${tag} staff reason once ${(await reasons(page)).join(' | ')}`);
      await ctx.close();
    }
  }
}

await browser.close();
console.log(`${pass} passed, ${fail} failed`);
if (fails.length) console.log(fails.map((f) => `  FAIL ${f}`).join('\n'));
console.log(`Screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
