// Selected Partners (client brief 15 Dec 2026, V3): business Step 4 (/business/onboarding/activate) for a business approved with a
// private offer, plus the unchanged Standard offer. NL + EN, 390 / 1280 px (+ 320 px overflow). Every API call is mocked in the browser.
//   APP=http://localhost:3150 [SHOTS=<dir>] node scripts/verify-selected-partner-step4.mjs
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3150';
const SHOTS = process.env.SHOTS || '/tmp/selected-partner-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (process.env.VERBOSE) console.log(c ? 'ok  ' : 'FAIL', m); if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'owner-1', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';
const cors = (req) => ({ 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' });

const offer = (m) => {
  const fee = Math.round((9900 * (12 - m)) / 12); const vat = Math.round(fee * 0.21);
  return { id: `offer-${m}`, version: 1, status: 'approved', free_months: m, selected_partner: m > 0, standard_fee_cents: 9900, annual_fee_cents: fee, vat_rate_bps: 2100, vat_cents: vat, total_cents: fee + vat, currency: 'EUR', benefit_percent: Math.round((m / 12) * 100) };
};
const SAVE = { nl: { 3: '€24,75', 6: '€49,50', 9: '€74,25' }, en: { 3: '€24.75', 6: '€49.50', 9: '€74.25' } };
const EXPECT = {
  nl: { 3: ['€74,25', '€15,59', '€89,84'], 6: ['€49,50', '€10,40', '€59,90'], 9: ['€24,75', '€5,20', '€29,95'], months: (n) => `${n} maanden gratis.`, cta: 'Betaal', needed: 'Ga akkoord met de abonnementsvoorwaarden', held: 'We controleren je betaling', title: 'Welkom bij onze selectie.' },
  en: { 3: ['€74.25', '€15.59', '€89.84'], 6: ['€49.50', '€10.40', '€59.90'], 9: ['€24.75', '€5.20', '€29.95'], months: (n) => `${n} months free.`, cta: 'Pay', needed: 'Please accept the subscription terms', held: 'We are checking your payment', title: 'Welcome to our selection.' },
};

const browser = await engine.launch();

async function open({ width = 390, height, locale = 'nl', subOffer = offer(6), attempt = null, status = 'approved_awaiting_payment', subscription = null, path = '/business/onboarding/activate' }) {
  const st = { selects: [], discards: 0, leaks: [] };
  const ctx = await browser.newContext(ctxOptions(width, height || (width > 900 ? 900 : 844)));
  await ctx.addInitScript(({ session, key, l }) => {
    localStorage.setItem(key, JSON.stringify(session)); localStorage.setItem('lg_locale', l); localStorage.setItem('lg_cookie_consent', 'all');
  }, { session: SESSION, key: AUTH_KEY, l: locale });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors(req), body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname; const m = req.method();
      if (p === '/api/business/me') {
        return json({ role: 'owner', permissions: 'all', partnerId: 'partner-a', locale, onboarding_status: status, onboarding_live_celebrated: true, onboarding_revision: 1, locked_fields: { location: [], gift: [] },
          onboarding_readiness: { business_complete: true, gift_complete: true, gift_id: 'g-1', gift_count: 1, payout_complete: true, payout_verification_status: 'verified' } });
      }
      if (p === '/api/business/locations') return json([{ id: 'loc-a', name: 'Bistro Noor', active: true }]);
      if (p === '/api/business/subscription' && m === 'GET') return json({ subscription, latest_attempt: attempt, offer: subOffer });
      if (p === '/api/business/subscription/select-plan' && m === 'POST') {
        const body = req.postDataJSON(); st.selects.push(body);
        if (subOffer?.selected_partner && !body.terms_accepted) return json({ error: 'terms_not_accepted' }, 400);
        return json({ checkoutUrl: `${APP}/__mollie_stub` });
      }
      if (p === '/api/business/subscription/discard-attempt' && m === 'POST') { st.discards += 1; attempt = null; return json({ ok: true }); }
      if (p === '/api/business/mollie') return json({ configured: true, state: 'not_connected', connected: false, ready: false, switch_active: false });
      return json(null);
    }
    if (url.hostname === 'localhost' && url.pathname === '/__mollie_stub') return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Mollie stub</title><p>mollie</p>' });
    if (url.hostname !== 'localhost') { if (!/(^|\.)(googleapis\.com|gstatic\.com|google\.com)$/.test(url.hostname)) st.leaks.push(req.url()); return route.abort(); }
    return route.continue();
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded' });
  return { ctx, page, st, errs };
}
const txt = async (page, id) => ((await page.getByTestId(id).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
// Full-page shot without stitching: grow the window to the page height first (a stitched shot repeats the sticky header).
async function shot(page, path) {
  await page.waitForTimeout(900);
  const vp = page.viewportSize();
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: vp.width, height: Math.max(vp.height, h) });
  await page.waitForTimeout(400);
  await page.screenshot({ path });
  await page.setViewportSize(vp);
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// 1. each Selected offer shows the right amounts, terms are required, payment sends terms_accepted
for (const locale of ['nl', 'en']) {
  const L = EXPECT[locale];
  for (const width of [390, 1280]) {
    for (const m of [3, 6, 9]) {
      const tag = `${locale} ${width}px ${m}m`;
      const { ctx, page, st, errs } = await open({ width, locale, subOffer: offer(m) });
      ok(await page.getByTestId('selected-partner').waitFor().then(() => true, () => false), `${tag}: Selected offer shown`);
      await page.waitForTimeout(700);
      ok((await page.locator('h1').first().innerText()).includes(L.title), `${tag}: title`);
      ok((await txt(page, 'sp-months')) === L.months(m), `${tag}: months "${await txt(page, 'sp-months')}"`);
      ok((await txt(page, 'sp-standard')) === '€99', `${tag}: standard €99 struck through`);
      ok((await txt(page, 'sp-fee')) === L[m][0], `${tag}: fee ${await txt(page, 'sp-fee')}`);
      const bd = await txt(page, 'sp-breakdown');
      ok(bd.includes(L[m][0]) && bd.includes(L[m][1]) && bd.includes(L[m][2]), `${tag}: breakdown "${bd}"`);
      ok(await page.getByTestId('launch-partner').count() === 0, `${tag}: no Standard card`);
      ok((await txt(page, 'sp-saving')).includes(SAVE[locale][m]), `${tag}: saving "${await txt(page, 'sp-saving')}"`);
      ok((await txt(page, 'sp-total')) === L[m][2], `${tag}: total ${await txt(page, 'sp-total')}`);
      ok((await txt(page, 'sp-cta')) === `${L.cta} ${L[m][2]}`, `${tag}: CTA "${await txt(page, 'sp-cta')}"`);
      await page.waitForTimeout(800);
      const states = await page.locator('nav li[data-step]').evaluateAll((els) => els.map((e) => `${e.dataset.step}:${e.dataset.state}`).join(' '));
      ok(states === 'business:complete first_gift:complete review:complete payout_details:complete activate:current live:upcoming', `${tag}: tracker on Activate "${states}"`);
      const renewal = await txt(page, 'sp-renewal');
      ok(/live/.test(renewal) && !/notice|opzegtermijn|maand van tevoren/i.test(renewal), `${tag}: renewal from Go Live, no notice "${renewal}"`);
      if (m === 6 && width === 390) await shot(page, `${SHOTS}/step4-${locale}-${width}.png`);
      if (m === 6 && width === 1280) await shot(page, `${SHOTS}/step4-${locale}-${width}.png`);
      ok(await page.getByTestId('sp-terms').count() === 0, `${tag}: terms not on the page until opened`);
      await page.getByTestId('sp-terms-toggle').click();
      ok(await page.getByTestId('sp-terms-sheet').waitFor({ timeout: 5000 }).then(() => true, () => false), `${tag}: terms sheet opens`);
      const terms = await txt(page, 'sp-terms');
      ok(terms.includes(L[m][0]) && terms.includes(L[m][2]) && !terms.includes('{'), `${tag}: terms filled in`);
      ok(!/one month|notice period|opzegtermijn|een maand voor/i.test(terms), `${tag}: no one-month notice in terms`);
      if (m === 6 && width === 390) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/step4-${locale}-terms.png` }); }
      await page.getByTestId('sp-terms-close').click();
      await page.getByTestId('sp-terms-sheet').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      await page.getByTestId('sp-cta').click();
      ok(await page.getByTestId('sp-terms-error').waitFor({ timeout: 5000 }).then(() => true, () => false), `${tag}: terms error without checkbox`);
      ok((await txt(page, 'sp-terms-error')).startsWith(L.needed), `${tag}: terms error text`);
      ok(st.selects.length === 0, `${tag}: no payment without terms`);
      if (m === 9) {
        await page.getByTestId('sp-terms-toggle').click();
        await page.getByTestId('sp-terms-accept').click();
        await page.getByTestId('sp-terms-sheet').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
        ok(await page.getByTestId('sp-terms-check').isChecked(), `${tag}: accept in the sheet ticks the box`);
      } else await page.getByTestId('sp-terms-check').check();
      await page.getByTestId('sp-cta').click();
      ok(await page.waitForURL(/__mollie_stub/, { timeout: 15000 }).then(() => true, () => false), `${tag}: goes to Mollie`);
      ok(st.selects.length === 1 && st.selects[0].terms_accepted === true && st.selects[0].plan_type === 'day_one', `${tag}: select-plan body ${JSON.stringify(st.selects)}`);
      ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
  // 320 px: nothing overflows
  const { ctx, page } = await open({ width: 320, locale, subOffer: offer(9) });
  await page.getByTestId('selected-partner').waitFor();
  await page.waitForTimeout(700);
  ok(await noHScroll(page), `${locale} 320px: no horizontal scroll`);
  await shot(page, `${SHOTS}/step4-${locale}-320.png`);
  await ctx.close();
}

// 1b. mobile: the payment button is visible without scrolling
for (const [w, h] of [[360, 640], [375, 667], [390, 844]]) {
  for (const locale of ['nl', 'en']) {
    const { ctx, page } = await open({ width: w, height: h, locale, subOffer: offer(6) });
    await page.getByTestId('selected-partner').waitFor();
    await page.waitForTimeout(900);
    const box = await page.getByTestId('sp-cta').boundingBox();
    const scrollY = await page.evaluate(() => window.scrollY);
    ok(box && scrollY === 0 && box.y >= 0 && box.y + box.height <= h, `${locale} ${w}x${h}: CTA in first screen (bottom ${box && Math.round(box.y + box.height)})`);
    if (locale === 'nl') await page.screenshot({ path: `${SHOTS}/step4-first-screen-${w}x${h}.png` });
    await ctx.close();
  }
}

// 1c. Standard: the payment button is visible without scrolling too, and a returning business sees "Standaard"
for (const [w, h] of [[360, 640], [375, 667], [390, 844]]) {
  for (const locale of ['nl', 'en']) {
    const { ctx, page } = await open({ width: w, height: h, locale, subOffer: null });
    await page.getByTestId('launch-partner').waitFor();
    await page.waitForTimeout(1200);
    const box = await page.getByTestId('lp-cta').boundingBox();
    const scrollY = await page.evaluate(() => window.scrollY);
    ok(box && scrollY === 0 && box.y >= 0 && box.y + box.height <= h, `standard ${locale} ${w}x${h}: CTA in first screen (bottom ${box && Math.round(box.y + box.height)})`);
    if (locale === 'nl') await page.screenshot({ path: `${SHOTS}/standard-first-screen-${w}x${h}.png` });
    await ctx.close();
  }
}
{
  const { ctx, page } = await open({ locale: 'nl', subOffer: null, subscription: { status: 'cancelled', access_active: false, plan_type: 'day_one' } });
  await page.getByTestId('lp-card').waitFor();
  const card = await txt(page, 'lp-card');
  ok(/^Standaard/i.test(card) && !/Launch Partner/i.test(card), `returning standard: "Standaard" label "${card.slice(0, 40)}"`);
  await ctx.close();
}

// 2. Standard (no offer, or a 0-month offer) keeps the existing €99 card and pays without terms
for (const [name, subOffer] of [['no offer', null], ['standard offer', offer(0)]]) {
  const { ctx, page, st, errs } = await open({ locale: 'nl', subOffer });
  ok(await page.getByTestId('launch-partner').waitFor().then(() => true, () => false), `${name}: Standard card`);
  ok(await page.getByTestId('selected-partner').count() === 0, `${name}: no Selected card`);
  ok((await txt(page, 'lp-price')) === '€99', `${name}: €99`);
  ok((await txt(page, 'lp-total')).includes('€119,79'), `${name}: €119,79 incl. VAT "${await txt(page, 'lp-total')}"`);
  ok((await txt(page, 'lp-cta')) === 'Betaal €119,79', `${name}: CTA "${await txt(page, 'lp-cta')}"`);
  if (name === 'no offer') await shot(page, `${SHOTS}/standard-nl-390.png`);
  await page.getByTestId('lp-cta').click();
  ok(await page.waitForURL(/__mollie_stub/, { timeout: 15000 }).then(() => true, () => false), `${name}: goes to Mollie`);
  ok(st.selects.length === 1 && !('terms_accepted' in st.selects[0]), `${name}: no terms flag ${JSON.stringify(st.selects)}`);
  ok(errs.length === 0, `${name}: no page errors`);
  await ctx.close();
}

// 3. held payment, and a Selected retry after a failed payment goes back to the offer (terms again)
for (const locale of ['nl', 'en']) {
  const { ctx, page } = await open({ locale, attempt: { status: 'held', plan_type: 'day_one', price_cents: 5990, created_at: '2026-12-15T10:00:00Z' } });
  ok(await page.getByText(EXPECT[locale].held).first().waitFor({ timeout: 20000 }).then(() => true, () => false), `${locale}: held screen`);
  ok(await page.getByTestId('selected-partner').count() === 0, `${locale}: no offer / pay button while held`);
  await shot(page, `${SHOTS}/held-${locale}.png`);
  await ctx.close();
}
{
  const { ctx, page, st } = await open({ locale: 'nl', attempt: { status: 'failed', plan_type: 'day_one', price_cents: 5990, created_at: '2026-12-15T10:00:00Z' } });
  const retry = page.getByRole('button', { name: /Opnieuw naar betaling/ });
  ok(await retry.waitFor({ timeout: 20000 }).then(() => true, () => false), 'failed: retry button');
  await retry.click();
  ok(await page.getByTestId('selected-partner').waitFor({ timeout: 15000 }).then(() => true, () => false), 'failed: retry shows the offer again');
  ok(st.discards === 1 && st.selects.length === 0, `failed: attempt discarded, no payment without terms (${st.discards}/${st.selects.length})`);
  await ctx.close();
}

// 4. rejoin: a live business whose subscription ended pays Standard incl. VAT, or the new offer Admin assigned (terms required)
const ENDED = { status: 'cancelled', access_active: false, plan_type: 'day_one', current_period_end: '2026-11-01T00:00:00Z' };
{
  const { ctx, page, st, errs } = await open({ locale: 'nl', status: 'live', subscription: ENDED, subOffer: null, path: '/business/activation/plan' });
  ok(await page.getByTestId('plan-total').waitFor({ timeout: 20000 }).then(() => true, () => false), 'rejoin standard: plan page');
  ok((await txt(page, 'plan-net')).startsWith('€99'), `rejoin standard: €99 excl. "${await txt(page, 'plan-net')}"`);
  ok((await txt(page, 'plan-total')).includes('€119,79'), `rejoin standard: €119,79 "${await txt(page, 'plan-total')}"`);
  ok(await page.getByTestId('sp-terms-check').count() === 0, 'rejoin standard: no terms checkbox');
  ok(/Standaard/i.test(await page.locator('body').innerText()) && !/Launch Partner/.test(await page.locator('body').innerText()), 'rejoin standard: "Standaard", no "Launch Partner"');
  ok(await page.getByRole('button', { name: 'Betaal €119,79' }).count() === 1, 'rejoin standard: CTA "Betaal €119,79"');
  await shot(page, `${SHOTS}/rejoin-standard-nl.png`);
  await page.getByRole('button', { name: /€119,79/ }).click();
  ok(await page.waitForURL(/__mollie_stub/, { timeout: 15000 }).then(() => true, () => false), 'rejoin standard: goes to Mollie');
  ok(st.selects.length === 1 && !('terms_accepted' in st.selects[0]), `rejoin standard: no terms flag ${JSON.stringify(st.selects)}`);
  ok(errs.length === 0, `rejoin standard: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}
{
  const { ctx, page, st, errs } = await open({ locale: 'nl', status: 'live', subscription: ENDED, subOffer: offer(6), path: '/business/activation/plan' });
  ok(await page.getByTestId('plan-offer').waitFor({ timeout: 20000 }).then(() => true, () => false), 'rejoin offer: offer shown');
  ok((await txt(page, 'plan-net')).startsWith('€49,50'), `rejoin offer: €49,50 "${await txt(page, 'plan-net')}"`);
  ok((await txt(page, 'plan-total')).includes('€59,90'), `rejoin offer: €59,90 "${await txt(page, 'plan-total')}"`);
  ok(await page.getByRole('button', { name: 'Betaal €59,90' }).count() === 1, 'rejoin offer: CTA "Betaal €59,90"');
  await shot(page, `${SHOTS}/rejoin-offer-nl.png`);
  const pay = page.getByRole('button', { name: /€59,90/ });
  await pay.click();
  ok(await page.getByTestId('sp-terms-error').waitFor({ timeout: 5000 }).then(() => true, () => false), 'rejoin offer: terms required');
  ok(st.selects.length === 0, 'rejoin offer: no payment without terms');
  await page.getByTestId('sp-terms-toggle').click();
  await page.getByTestId('sp-terms-accept').click();
  await page.getByTestId('sp-terms-sheet').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await pay.click();
  ok(await page.waitForURL(/__mollie_stub/, { timeout: 15000 }).then(() => true, () => false), 'rejoin offer: goes to Mollie');
  ok(st.selects.length === 1 && st.selects[0].terms_accepted === true, `rejoin offer: terms sent ${JSON.stringify(st.selects)}`);
  ok(errs.length === 0, `rejoin offer: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

await browser.close();
console.log(`selected-partner-step4: ${pass} passed, ${fail} failed`);
if (fail) { console.log(fails.map((f) => ` - ${f}`).join('\n')); process.exit(1); }
