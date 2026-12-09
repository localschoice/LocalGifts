// Mollie Connect (client decisions 8 Dec 2026): the business Payments page (/business/more/payments), its More menu entry, the onboarding
// Activate card + route exception, and the checkout message for a business that cannot be paid (409 business_payments_unavailable).
// NL + EN, 390 / 1280 px (plus 320 px for overflow). Every API call is mocked in the browser; nothing leaves localhost, no database.
//   APP=http://localhost:3150 [SHOTS=<dir>] node scripts/verify-mollie-connect.mjs
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3150';
const SHOTS = process.env.SHOTS || '/tmp/mollie-connect-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (process.env.VERBOSE) console.log(c ? 'ok  ' : 'FAIL', m); if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'owner-1', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';
const cors = (req) => ({ 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' });

const SWITCH_FUTURE = '2027-02-01T00:00:00.000Z';
const BASE = { configured: true, create_account_available: true, switch_at: SWITCH_FUTURE, switch_active: false, testmode: false };
const CONN = { connected: true, organization_name: 'Bistro Noor B.V.', profile_id: 'pfl_x', can_receive_settlements: true, connected_at: '2026-12-08T10:00:00Z', last_synced_at: '2026-12-08T10:00:00Z' };
const STATUS = {
  not_connected: { ...BASE, state: 'not_connected', connected: false, ready: false },
  needs_data: { ...BASE, ...CONN, state: 'needs_data', ready: false, onboarding_status: 'needs-data', can_receive_payments: false, methods_enabled: [], last_error: null },
  in_review: { ...BASE, ...CONN, state: 'in_review', ready: false, onboarding_status: 'in-review', can_receive_payments: false, methods_enabled: [], last_error: null },
  setup_incomplete: { ...BASE, ...CONN, state: 'setup_incomplete', ready: false, onboarding_status: 'completed', can_receive_payments: true, methods_enabled: ['ideal'], last_error: null },
  methods_missing: { ...BASE, ...CONN, state: 'setup_incomplete', ready: false, onboarding_status: 'completed', can_receive_payments: true, methods_enabled: [], last_error: 'methods_missing' },
  error: { ...BASE, ...CONN, state: 'error', ready: false, onboarding_status: 'completed', can_receive_payments: true, methods_enabled: ['ideal', 'applepay'], last_error: 'refresh_failed' },
  refresh_failed: { ...BASE, ...CONN, state: 'setup_incomplete', ready: false, onboarding_status: 'completed', can_receive_payments: true, methods_enabled: ['ideal'], last_error: 'refresh_failed' },
  ready: { ...BASE, ...CONN, state: 'ready', ready: true, onboarding_status: 'completed', can_receive_payments: true, methods_enabled: ['ideal', 'applepay'], last_error: null, testmode: true },
};
// display state each fixture must show (methods_missing -> setup_incomplete, refresh_failed on a not-ready connection -> error)
const SHOWS = { not_connected: 'not_connected', needs_data: 'needs_data', in_review: 'in_review', setup_incomplete: 'setup_incomplete', methods_missing: 'setup_incomplete', error: 'error', refresh_failed: 'error', ready: 'ready' };

const T = {
  nl: {
    title: 'Mollie',
    state: { not_connected: 'Nog geen Mollie-account gekoppeld', needs_data: 'Mollie heeft nog gegevens van je nodig', in_review: 'Mollie controleert je gegevens', setup_incomplete: 'Zet iDEAL en Apple Pay aan in Mollie', error: 'De koppeling met Mollie werkt niet', ready: 'Klaar om betalingen te ontvangen' },
    connect: 'Koppel je Mollie-account', create: 'Maak een Mollie-account aan', reconnect: 'Koppel opnieuw', testmode: 'Testmodus', intro: 'Gift service (€1,99)',
    switchNotReady: 'Vanaf 1 februari 2027 kunnen klanten je Gifts alleen kopen als je Mollie-account klaar is.', switchActive: 'Klanten kunnen je Gifts nu niet kopen, tot je Mollie-account klaar is.',
    connected: 'Je Mollie-account is gekoppeld.', cbError: 'Koppelen met Mollie is niet gelukt.', denied: 'Je hebt de toegang in Mollie geweigerd.',
    ownerOnly: 'Alleen de eigenaar kan het Mollie-account koppelen of ontkoppelen.', dialog: 'Mollie-account ontkoppelen?', menu: 'Mollie', action: 'Actie nodig',
    obTitle: 'Koppel je Mollie-account', obReady: '✓ Mollie gekoppeld', checkout: 'Deze zaak kan op dit moment geen betalingen ontvangen. Probeer het later opnieuw.',
  },
  en: {
    title: 'Mollie',
    state: { not_connected: 'No Mollie account linked yet', needs_data: 'Mollie still needs some details from you', in_review: 'Mollie is checking your details', setup_incomplete: 'Turn on iDEAL and Apple Pay in Mollie', error: 'The link with Mollie is not working', ready: 'Ready to receive payments' },
    connect: 'Link your Mollie account', create: 'Create a Mollie account', reconnect: 'Link again', testmode: 'Test mode', intro: 'Gift service fee (€1.99)',
    switchNotReady: 'From 1 February 2027, customers can only buy your Gifts once your Mollie account is ready.', switchActive: 'Customers can’t buy your Gifts right now, until your Mollie account is ready.',
    connected: 'Your Mollie account is linked.', cbError: 'Linking with Mollie did not work.', denied: 'You declined access in Mollie.',
    ownerOnly: 'Only the owner can link or disconnect the Mollie account.', dialog: 'Disconnect your Mollie account?', menu: 'Mollie', action: 'Action needed',
    obTitle: 'Link your Mollie account', obReady: '✓ Mollie linked', checkout: 'This business can\'t receive payments right now. Please try again later.',
  },
};

const browser = await engine.launch();

async function openBusiness({ width = 390, locale = 'nl', role = 'owner', status = 'live', mollie = STATUS.not_connected, readiness = null }) {
  const st = { mollie: structuredClone(mollie), connects: [], syncs: 0, deletes: 0, leaks: [] };
  const ctx = await browser.newContext(ctxOptions(width, width > 900 ? 900 : 844));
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
        return json({ role, permissions: 'all', partnerId: 'partner-a', locale, onboarding_status: status, onboarding_live_celebrated: true, onboarding_revision: null, locked_fields: { location: [], gift: [] },
          onboarding_readiness: readiness ?? { business_complete: true, gift_complete: true, gift_id: 'g-1', gift_count: 1, payout_complete: true, payout_verification_status: 'verified' } });
      }
      if (p === '/api/business/locations') return json([{ id: 'loc-a', name: 'Bistro Noor', active: true }]);
      if (p === '/api/business/mollie' && m === 'GET') return json(st.mollie);
      if (p === '/api/business/mollie/connect' && m === 'POST') {
        const body = req.postDataJSON();
        st.connects.push(body);
        if (role !== 'owner') return json({ error: 'owner_only', code: 'owner_only' }, 403);
        return json({ url: `${APP}/__mollie_stub?flow=${body.flow}` });
      }
      if (p === '/api/business/mollie/sync' && m === 'POST') { st.syncs += 1; return json(st.mollie); }
      if (p === '/api/business/mollie' && m === 'DELETE') { st.deletes += 1; st.mollie = structuredClone(STATUS.not_connected); return json(st.mollie); }
      return json(null);
    }
    if (url.hostname === 'localhost' && url.pathname === '/__mollie_stub') return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Mollie stub</title><p>mollie</p>' });
    if (url.hostname !== 'localhost') { if (!/(^|\.)(googleapis\.com|gstatic\.com|google\.com)$/.test(url.hostname)) st.leaks.push(req.url()); return route.abort(); }
    return route.continue();
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  return { ctx, page, st, errs };
}

const goPayments = async (page, query = '') => {
  await page.goto(`${APP}/business/more/payments${query}`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('mollie-status-card').waitFor({ timeout: 30000 });
};
const txt = async (page, id) => ((await page.getByTestId(id).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const waitFor = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

// ── 1. every status renders its own text and actions ──────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [390, 1280]) {
    const { ctx, page, st, errs } = await openBusiness({ width, locale });
    for (const [name, fixture] of Object.entries(STATUS)) {
      const tag = `${locale} ${width}px ${name}`;
      st.mollie = structuredClone(fixture);
      await goPayments(page);
      const shows = SHOWS[name];
      ok((await page.getByTestId('mollie-status-card').getAttribute('data-state')) === shows, `${tag}: card state ${shows}`);
      ok((await txt(page, 'mollie-state-title')) === L.state[shows], `${tag}: title "${await txt(page, 'mollie-state-title')}"`);
      ok((await page.locator('header h1, header').first().innerText()).includes(L.title), `${tag}: page title ${L.title}`);
      ok((await txt(page, 'mollie-intro')).includes(L.intro), `${tag}: explainer mentions the Gift service fee`);
      ok(await page.getByTestId('mollie-connect').count() === (shows === 'not_connected' ? 1 : 0), `${tag}: connect button only when not connected`);
      ok(await page.getByTestId('mollie-create').count() === (shows === 'not_connected' ? 1 : 0), `${tag}: create button only when not connected (and available)`);
      ok(await page.getByTestId('mollie-reconnect').count() === (shows === 'error' ? 1 : 0), `${tag}: "${L.reconnect}" only in error`);
      const dash = page.getByTestId('mollie-dashboard');
      ok(await dash.count() === (['needs_data', 'setup_incomplete'].includes(shows) ? 1 : 0), `${tag}: Mollie dashboard link for needs_data / setup_incomplete`);
      if (await dash.count()) ok((await dash.getAttribute('href')) === 'https://my.mollie.com/dashboard' && (await dash.getAttribute('target')) === '_blank', `${tag}: dashboard opens my.mollie.com in a new tab`);
      ok(await page.getByTestId('mollie-refresh').count() === (fixture.connected ? 1 : 0), `${tag}: Refresh when connected`);
      ok(await page.getByTestId('mollie-disconnect').count() === (fixture.connected ? 1 : 0), `${tag}: Disconnect (owner) when connected`);
      if (shows === 'ready') {
        ok((await txt(page, 'mollie-org')) === 'Bistro Noor B.V.', `${tag}: organisation name`);
        ok((await txt(page, 'mollie-methods')) === 'iDEAL Apple Pay', `${tag}: methods on (${await txt(page, 'mollie-methods')})`);
        ok((await txt(page, 'mollie-testmode')) === L.testmode, `${tag}: test mode badge`);
        ok(await page.getByTestId('mollie-switch').count() === 0 || !(await txt(page, 'mollie-switch')).includes(L.switchNotReady), `${tag}: no "cannot be bought" warning when ready`);
      } else {
        ok(await page.getByTestId('mollie-testmode').count() === 0, `${tag}: no test mode badge`);
        ok((await txt(page, 'mollie-switch')) === L.switchNotReady, `${tag}: switch-over date warning (${await txt(page, 'mollie-switch')})`);
      }
      if (name === 'refresh_failed' || name === 'error') ok((await txt(page, 'mollie-state-body')).length > 0, `${tag}: reconnect explanation`);
      ok(await noHScroll(page), `${tag}: no horizontal scroll`);
      if (width === 390 && ['not_connected', 'ready', 'needs_data'].includes(name)) await page.screenshot({ path: `${SHOTS}/payments-${name}-${locale}-390.png`, fullPage: true });
      if (width === 1280 && name === 'ready') await page.screenshot({ path: `${SHOTS}/payments-ready-${locale}-1280.png`, fullPage: true });
    }
    // after the switch-over, not ready
    st.mollie = { ...structuredClone(STATUS.not_connected), switch_active: true, switch_at: '2026-12-01T00:00:00.000Z' };
    await goPayments(page);
    ok((await txt(page, 'mollie-switch')) === L.switchActive, `${locale} ${width}px: after the switch-over "${L.switchActive}"`);
    // create only when available
    st.mollie = { ...structuredClone(STATUS.not_connected), create_account_available: false };
    await goPayments(page);
    ok(await page.getByTestId('mollie-connect').count() === 1 && await page.getByTestId('mollie-create').count() === 0, `${locale} ${width}px: no create button when create_account_available is false`);
    // not configured on the server
    st.mollie = { ...structuredClone(STATUS.not_connected), configured: false, create_account_available: false };
    await goPayments(page);
    ok(await page.getByTestId('mollie-not-configured').count() === 1 && await page.getByTestId('mollie-connect').count() === 0, `${locale} ${width}px: not configured: notice, no connect button`);
    ok(errs.length === 0, `${locale} ${width}px: no page errors ${errs.join(' | ')}`);
    ok(st.leaks.length === 0, `${locale} ${width}px: nothing leaves localhost ${st.leaks.slice(0, 2)}`);
    await ctx.close();
  }
}

// 320 px: the longest state still fits
for (const locale of ['nl', 'en']) {
  const { ctx, page } = await openBusiness({ width: 320, locale, mollie: STATUS.ready });
  await goPayments(page);
  ok(await noHScroll(page), `${locale} 320px ready: no horizontal scroll`);
  ok(await page.evaluate(() => [...document.querySelectorAll('[data-testid=mollie-status-card] button, [data-testid=mollie-status-card] a')].every((e) => e.getBoundingClientRect().height >= 40)), `${locale} 320px: buttons are tap-sized`);
  await page.screenshot({ path: `${SHOTS}/payments-ready-${locale}-320.png`, fullPage: true });
  await ctx.close();
}

// ── 2. connect / create open Mollie with the right flow ───────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  for (const width of [390, 1280]) {
    for (const flow of ['connect', 'create']) {
      const tag = `${locale} ${width}px ${flow}`;
      const { ctx, page, st, errs } = await openBusiness({ width, locale });
      await goPayments(page);
      ok((await txt(page, `mollie-${flow}`)) === T[locale][flow], `${tag}: button label "${await txt(page, `mollie-${flow}`)}"`);
      await page.getByTestId(`mollie-${flow}`).click();
      const landed = await page.waitForURL(/__mollie_stub/, { timeout: 15000 }).then(() => true, () => false);
      ok(st.connects.length === 1 && st.connects[0].flow === flow, `${tag}: POST /api/business/mollie/connect with flow ${flow} (${JSON.stringify(st.connects)})`);
      ok(landed && page.url().endsWith(`flow=${flow}`), `${tag}: navigates to the returned url (${page.url()})`);
      ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── 3. the way back from Mollie ───────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px callback`;
    const { ctx, page, errs } = await openBusiness({ width, locale, mollie: STATUS.ready });
    await goPayments(page, '?mollie=connected');
    ok(await page.getByText(L.connected).first().waitFor({ timeout: 8000 }).then(() => true, () => false), `${tag}: success notice "${L.connected}"`);
    ok(await waitFor(() => !page.url().includes('mollie=')), `${tag}: query removed after connected (${page.url()})`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/callback-connected-${locale}.png` });
    await goPayments(page, '?mollie=error&reason=access_denied');
    ok(await page.getByText(L.cbError).first().waitFor({ timeout: 8000 }).then(() => true, () => false), `${tag}: error notice "${L.cbError}"`);
    ok(await page.getByText(L.denied).first().isVisible().catch(() => false), `${tag}: reason "${L.denied}"`);
    ok(await waitFor(() => !page.url().includes('mollie=')), `${tag}: query removed after error`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/callback-error-${locale}.png` });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('mollie-status-card').waitFor();
    await page.waitForTimeout(600);
    ok(await page.getByText(L.denied).count() === 0, `${tag}: a reload does not repeat the notice`);
    ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}

// ── 4. disconnect asks first; refresh re-reads ────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px disconnect`;
    const { ctx, page, st, errs } = await openBusiness({ width, locale, mollie: STATUS.ready });
    await goPayments(page);
    await page.getByTestId('mollie-refresh').click();
    ok(await waitFor(() => st.syncs === 1), `${tag}: Refresh calls POST /api/business/mollie/sync`);
    await page.getByTestId('mollie-disconnect').click();
    await page.getByTestId('mollie-disconnect-dialog').waitFor();
    ok((await page.getByTestId('mollie-disconnect-dialog').innerText()).includes(T[locale].dialog), `${tag}: confirmation "${T[locale].dialog}"`);
    ok(st.deletes === 0, `${tag}: nothing deleted before confirming`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/disconnect-dialog-${locale}.png` });
    await page.getByTestId('mollie-disconnect-cancel').click();
    await page.waitForTimeout(400);
    ok(st.deletes === 0 && await page.getByTestId('mollie-disconnect-dialog').count() === 0, `${tag}: cancel closes without DELETE`);
    await page.getByTestId('mollie-disconnect').click();
    await page.getByTestId('mollie-disconnect-confirm').click();
    ok(await waitFor(() => st.deletes === 1), `${tag}: confirm calls DELETE /api/business/mollie once`);
    ok(await waitFor(async () => (await page.getByTestId('mollie-status-card').getAttribute('data-state')) === 'not_connected'), `${tag}: card shows not connected afterwards`);
    ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}

// ── 5. a non-owner sees the status but no connect / disconnect ────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  for (const fixture of ['not_connected', 'ready']) {
    const tag = `${locale} manager ${fixture}`;
    const { ctx, page } = await openBusiness({ locale, role: 'manager', mollie: STATUS[fixture] });
    await goPayments(page);
    ok(await page.getByTestId('mollie-connect').count() === 0 && await page.getByTestId('mollie-create').count() === 0 && await page.getByTestId('mollie-disconnect').count() === 0, `${tag}: no connect / create / disconnect`);
    ok((await txt(page, 'mollie-owner-only')) === T[locale].ownerOnly, `${tag}: owner-only note`);
    await ctx.close();
  }
}

// ── 6. More menu entry ────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  for (const width of [390, 1280]) {
    for (const fixture of ['not_connected', 'ready']) {
      const tag = `${locale} ${width}px More (${fixture})`;
      const { ctx, page, errs } = await openBusiness({ width, locale, mollie: STATUS[fixture] });
      await page.goto(`${APP}/business/more`, { waitUntil: 'domcontentloaded' });
      const link = page.locator('a[href="/business/more/payments"]');
      ok(await link.waitFor({ timeout: 30000 }).then(() => true, () => false), `${tag}: Payments entry present`);
      await page.waitForTimeout(800);
      const label = (await link.innerText()).replace(/\s+/g, ' ').trim();
      ok(label.startsWith(T[locale].menu), `${tag}: label "${label}"`);
      ok(await page.getByTestId('more-mollie-status').count() === (fixture === 'ready' ? 0 : 1), `${tag}: "${T[locale].action}" only when not ready`);
      if (fixture !== 'ready') ok((await txt(page, 'more-mollie-status')) === T[locale].action, `${tag}: status label text`);
      if (fixture === 'not_connected' && width === 390) {
        await page.locator('#zaakbeheer').scrollIntoViewIfNeeded().catch(() => {});
        await page.screenshot({ path: `${SHOTS}/more-menu-${locale}.png`, fullPage: true });
        await link.click();
        ok(await page.waitForURL(/\/business\/more\/payments$/, { timeout: 15000 }).then(() => true, () => false), `${tag}: entry opens the Payments page`);
      }
      ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── 7. onboarding: the Activate card and the route exception ──────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  for (const status of ['approved_awaiting_payment', 'paid_awaiting_activation']) {
    for (const fixture of ['not_connected', 'ready']) {
      const tag = `${locale} ${status} ${fixture}`;
      const { ctx, page, errs } = await openBusiness({ locale, status, mollie: STATUS[fixture] });
      await page.goto(`${APP}/business/onboarding/activate`, { waitUntil: 'domcontentloaded' });
      const card = page.getByTestId('onboarding-mollie-card');
      ok(await card.waitFor({ timeout: 30000 }).then(() => true, () => false), `${tag}: Mollie card on the Activate step`);
      await page.waitForTimeout(600);
      const cardText = (await card.innerText()).replace(/\s+/g, ' ');
      ok(cardText.includes(fixture === 'ready' ? T[locale].obReady : T[locale].obTitle), `${tag}: card text "${cardText}"`);
      if (fixture === 'not_connected' && status === 'approved_awaiting_payment') await page.screenshot({ path: `${SHOTS}/onboarding-card-${locale}.png`, fullPage: true });
      await card.click();
      ok(await page.waitForURL(/\/business\/more\/payments$/, { timeout: 15000 }).then(() => true, () => false), `${tag}: card opens the Payments page`);
      ok(await page.getByTestId('mollie-status-card').waitFor({ timeout: 20000 }).then(() => true, () => false), `${tag}: Payments page renders during onboarding (no redirect)`);
      await page.waitForTimeout(500);
      ok(/\/business\/more\/payments$/.test(page.url()), `${tag}: stays on the Payments page (${page.url()})`);
      ok(await page.locator('a[href="/business/onboarding/activate"]').count() === 1, `${tag}: back arrow returns to the Activate step`);
      // the Mollie redirect back lands here too
      await page.goto(`${APP}/business/more/payments?mollie=connected`, { waitUntil: 'domcontentloaded' });
      ok(await page.getByText(T[locale].connected).first().waitFor({ timeout: 15000 }).then(() => true, () => false), `${tag}: Mollie redirect back works during onboarding`);
      ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
}
// other onboarding statuses keep their forced route
for (const [status, readiness, target] of [
  ['draft', { business_complete: false, gift_complete: false, gift_id: null, gift_count: 0 }, /\/business\/more\/profile/],
  ['in_review', null, /\/business\/onboarding\/review/],
]) {
  const tag = `onboarding ${status}`;
  const { ctx, page } = await openBusiness({ status, readiness });
  await page.goto(`${APP}/business/more/payments`, { waitUntil: 'domcontentloaded' });
  ok(await page.waitForURL(target, { timeout: 20000 }).then(() => true, () => false), `${tag}: /business/more/payments is not allowed, redirected (${page.url()})`);
  await ctx.close();
}

// ── 8. checkout: 409 business_payments_unavailable ────────────────────────────────────────────────────────────────────────────────
const GIFT = {
  id: 'g-100', type: 'value', status: 'published', availability_state: 'live', is_available: true, category: 'eat_drink', title_nl: 'Cadeautegoed', title_en: 'Gift credit',
  price_cents: 5000, value_cents: 5000, is_flexible_value: false, validity_days: 730, images: [], inclusions: [], usage_options: ['on_site'],
  location: { id: 'loc-1', name: 'Cafe Flow', address: 'Grote Markt 2, 2011 RD Haarlem', coordinates: { lat: 52.3812, lng: 4.6365 }, city: { name: 'Haarlem' }, service_location: ['at_business'], active: true },
};
const CUSTOMER = { id: 'user-a', email: 'clement@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { name: 'Clement Vos' } };
const CSESSION = { ...SESSION, access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: CUSTOMER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, user: CUSTOMER };
for (const locale of ['nl', 'en']) {
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px checkout`;
    const st = { intent: null, pays: 0 };
    const ctx = await browser.newContext({ ...ctxOptions(width, width > 900 ? 900 : 844), reducedMotion: 'reduce' });
    await ctx.addInitScript(({ l, s, key }) => {
      if (sessionStorage.getItem('__seeded')) return;
      sessionStorage.setItem('__seeded', '1');
      localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg_cookie_consent', 'all');
      localStorage.setItem(key, JSON.stringify(s));
    }, { l: locale, s: CSESSION, key: AUTH_KEY });
    await ctx.route('**/*', async (route) => {
      const req = route.request(); const url = new URL(req.url());
      const json = (body, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors(req), body: JSON.stringify(body) });
      if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(CUSTOMER) : route.abort();
      if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
      const m = req.method(); const p = url.pathname;
      if (m === 'OPTIONS') return json({});
      const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
      if (p === '/api/business/me') return json({ error: 'x' }, 403);
      if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: CUSTOMER.id, email: CUSTOMER.email, first_name: 'Clement', onboarding_completed_at: '2026-01-01T00:00:00Z' });
      if (p.startsWith('/api/lg/cms')) return json({});
      if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
      if (p === '/api/lg/gifts/g-100') return json(GIFT);
      if (p === '/api/lg/occasions') return json({ default_key: null, occasions: [], categories: [] });
      if (p === '/api/lg/give/taxonomy') return json({ categories: [], preferences: [], occasions: [] });
      if (p === '/api/lg/checkout/payment-methods') return json({ methods: [{ id: 'ideal', description: 'iDEAL', image: null, fee: null }, { id: 'applepay', description: 'Apple Pay', image: null, fee: null }], lg_covered_fee_cents: 32 });
      if (p === '/api/lg/checkout/intent' && m === 'POST') {
        st.intent = { intent_id: 'int-1', status: 'open', gift_id: 'g-100', is_gift: !!body.is_gift, delivery_mode: 'now', locale, amount_cents: 5199, gift_amount_cents: 5000, service_fee_cents: 199, video_fee_cents: 0, payment_fee_cents: 0, recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: 'classic', card_enabled: false, personalisation_mode: body.personalisation_mode ?? 'none', card_type: null, invitation_draft: null, card_types_available: true, buyer_email: CUSTOMER.email, buyer_name: 'Clement Vos' };
        return json(st.intent, 201);
      }
      if (p === '/api/lg/checkout/intent/int-1/pay' && m === 'POST') { st.pays += 1; return json({ error: 'business_payments_unavailable', message: 'x' }, 409); }
      if (p === '/api/lg/checkout/intent/int-1') {
        if (m === 'PATCH') { const { gift_id: _g, ...rest } = body; st.intent = { ...st.intent, ...rest }; }
        return json(st.intent ?? { error: 'not found' }, st.intent ? 200 : 404);
      }
      return json([]);
    });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(`${APP}/checkout/g-100/personalise/self?flow=none`, { waitUntil: 'domcontentloaded' });
    const atPay = await page.waitForURL(/\/payment/, { timeout: 60000 }).then(() => true, () => false);
    ok(atPay, `${tag}: reached the payment step (${page.url()})`);
    await page.locator('[data-testid^=pay-button]:visible').first().waitFor({ timeout: 60000 });
    await page.locator('#termsAccepted').check().catch(() => {});
    if (await page.locator('#buyerEmail').count()) { const v = await page.locator('#buyerEmail').inputValue().catch(() => ''); if (!v) await page.fill('#buyerEmail', CUSTOMER.email); }
    await page.locator('[data-testid^=pay-button]:visible').first().click();
    ok(await waitFor(() => st.pays === 1, 15000), `${tag}: pay request sent (${st.pays})`);
    const shown = await page.getByText(T[locale].checkout).first().waitFor({ timeout: 10000 }).then(() => true, () => false);
    ok(shown, `${tag}: message "${T[locale].checkout}"`);
    ok(/\/payment/.test(page.url()), `${tag}: stays on the payment step`);
    ok(await page.locator('[data-testid^=pay-button]:visible').first().isEnabled(), `${tag}: pay button usable again`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/checkout-409-${locale}.png`, fullPage: true });
    ok(errs.length === 0, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}

await browser.close();
console.log(`\nverify-mollie-connect: ${pass} passed, ${fail} failed`);
if (fail) { console.log(fails.map((f) => `  FAIL ${f}`).join('\n')); process.exit(1); }
