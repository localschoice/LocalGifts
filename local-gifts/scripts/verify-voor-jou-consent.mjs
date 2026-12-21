// Haarlem pilot "Voor jou" (10 Dec 2026), workstreams D + E in the browser: the Q04 contact permission card on the customer's own
// redemption success screen (success first, nothing preselected, email + unchecked consent only after a positive frequency, refusal,
// skip, not eligible), the no-login confirm and unsubscribe pages, the profile's Contactvoorkeuren, and the business Klanten screen
// (Customers V2.1: overview, activity Top 5 with sorts, repeat intention, collapsed contacts, "not available", role gate, More tile). NL + EN, 390 / 1280 px, 320 px for overflow.
// Every API call is mocked in the browser (port 3001 is never reached); nothing leaves localhost.
//   APP=http://localhost:3152 [SHOTS=<dir>] node scripts/verify-voor-jou-consent.mjs
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3152';
const SHOTS = process.env.SHOTS || '/tmp/voor-jou-consent-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (process.env.VERBOSE) console.log(c ? 'ok  ' : 'FAIL', m); if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const userOf = (id, email) => ({ id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
const sessionOf = (user) => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated', email: user.email })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user });
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';
const cors = (req) => ({ 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' });

const now = '2026-12-10T10:00:00Z';
const FUTURE = '2028-10-31T12:00:00Z';
const QR = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const LOC = { id: 'loc-1', slug: 'x', name: 'Soulfood Originals', city: { name: 'Haarlem' }, availability_state: 'live' };
const USE1 = { redeemed_at: now, amount_cents: 2000, balance_after_cents: 3000 };
const voucher = (status, remaining) => ({ type: 'value', theme: 'yellow', status, status_reason: null, business_name: LOC.name, city: 'Haarlem', image_url: null,
  title_nl: 'Cadeautegoed', title_en: 'Gift credit', original_cents: 5000, remaining_cents: remaining, reference_value_cents: null, issued_at: now, expires_at: FUTURE,
  gift_id: 'LG-AAAA0001', gift_code: 'ABCD-EFGH', qr_data_url: QR, terms_path: '/gift-terms/t-1', has_terms_snapshot: true, legacy: false, inclusions: [] });
function giftDetail(redeemed) {
  const st = redeemed ? { status: 'partially_redeemed', balance_cents: 3000, redemptions: [USE1] } : { status: 'delivered', balance_cents: 5000, redemptions: [] };
  return { id: 'v-1', type: 'value', value_cents: 5000, price_paid_cents: 5000, created_at: now, updated_at: now, expires_at: FUTURE, is_gift: true, role: 'received',
    delivered_at: now, revealed_at: now, gift: { id: 'gift-1', title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: LOC,
    ...st, latest_redemption: st.redemptions.at(-1) ?? null, qr_code_base64: QR, gift_id_public: null,
    voucher: voucher(redeemed ? 'PARTIALLY_REDEEMED' : 'ACTIVE', st.balance_cents), delivery_orders: [] };
}
const statusOf = (redeemed) => ({ status: redeemed ? 'partially_redeemed' : 'delivered', type: 'value', value_cents: 5000, balance_cents: redeemed ? 3000 : 5000,
  redemption_count: redeemed ? 1 : 0, last_redemption: redeemed ? USE1 : null, redemptions: redeemed ? [USE1] : [] });
const CONSENT_NL = 'Ja, ik ontvang graag nieuws, aanbiedingen en inspiratie van Soulfood Originals. Mijn e-mailadres wordt hiervoor gedeeld met deze onderneming. Ik kan mij op ieder moment afmelden.';
const CONSENT_EN = 'Yes, I would like to receive news, offers and inspiration from Soulfood Originals. My email address will be shared with this business for this purpose. I can unsubscribe at any time.';
const OFFER = { eligible: true, location_id: 'loc-1', business_name: LOC.name, identified: true, prefill_email: 'anna@example.invalid', consent_text: { nl: CONSENT_NL, en: CONSENT_EN }, text_version: 'q04-v1-2026-12-10' };

const TOKEN = 'a'.repeat(64);
const CONSENTS = () => [
  { id: 'c-1', location_id: 'loc-1', business_name: 'Soulfood Originals', status: 'active', frequency: 'monthly', email: 'anna@example.invalid', requested_at: '2026-12-01T10:00:00Z', confirmed_at: '2026-12-01T10:00:00Z', withdrawn_at: null },
  { id: 'c-2', location_id: 'loc-2', business_name: 'Bakkerij Bart', status: 'pending', frequency: 'weekly', email: 'anna.werk@example.invalid', requested_at: '2026-12-08T10:00:00Z', confirmed_at: null, withdrawn_at: null },
  { id: 'c-3', location_id: 'loc-3', business_name: 'Bloem & Zo', status: 'withdrawn', frequency: 'quarterly', email: 'anna@example.invalid', requested_at: '2026-10-01T10:00:00Z', confirmed_at: '2026-10-01T10:00:00Z', withdrawn_at: '2026-11-01T10:00:00Z' },
];
const KLANTEN = {
  full: { period: '30d', timezone: 'Europe/Amsterdam', counts: { available: true, recognised: 12, new: 8, returning: 4, returning_pct: 33.3, avg_value_cents: 4250 },
    activity: { available: true, sort: 'recent', items: [
      { rank: 1, name: 'Sophie de Vries', reference: '1A2B', last_redeemed_at: '2026-12-17T13:32:00Z', gift_count: 8, value_cents: 28500 },
      { rank: 2, name: null, reference: 'A7F3', last_redeemed_at: '2026-12-17T10:08:00Z', gift_count: 1, value_cents: null },
    ] },
    feedback: { status: 'ok', respondents: 14, metrics: [{ key: 'would_return', count: 9 }] },
    contacts: { available: true, items: [{ email: 'sanne@example.invalid', frequency: 'monthly', signed_up_at: '2026-12-06T10:00:00Z' }, { email: 'mark@example.invalid', frequency: 'weekly', signed_up_at: '2026-12-04T10:00:00Z' }] } },
  empty: { period: '30d', counts: { available: false }, activity: { available: false, items: [] }, feedback: { status: 'insufficient' }, contacts: { available: true, items: [] } },
  zero: { period: '30d', counts: { available: true, recognised: 0, new: 0, returning: 0, returning_pct: null, avg_value_cents: null }, activity: { available: true, sort: 'recent', items: [] }, feedback: { status: 'insufficient' }, contacts: { available: true, items: [] } },
};

const T = {
  nl: { q04title: 'Af en toe iets leuks van Soulfood Originals?', monthly: 'Maximaal eens per maand', none: 'Liever niet', submit: 'Houd mij op de hoogte', pending: 'Je bent bijna aangemeld', refused: 'We delen niets met Soulfood Originals.',
    errConsent: 'Vink het vakje aan om je aan te melden.', skip: 'Overslaan / sluiten', consent: CONSENT_NL, success: 'Gift verzilverd!', confirmBtn: 'Bevestig mijn aanmelding', confirmed: 'Je bent aangemeld voor e-mail van Soulfood Originals.',
    bad: 'Deze link is niet geldig', unsubTitle: 'Afmelden voor e-mail van Soulfood Originals?', unsubDone: 'Je bent afgemeld', prefs: 'Contactvoorkeuren', active: 'Aangemeld', pendingSt: 'Wacht op bevestiging', withdrawn: 'Afgemeld',
    kl: 'Klanten', recognised: 'Herkenbare klanten', returningNote: 'Terugkerend betekent meerdere verschillende ingewisselde Gifts, niet noodzakelijk meerdere bezoeken.', na: 'Nog niet beschikbaar',
    neutral: 'Nog onvoldoende klantfeedback.', pct: '33,3%', avg: '€42,50', row1: 'Sophie de Vries', when1: '17 dec 2026 · 14:32', ref: 'Klant A7F3', gifts8: '8 Gifts', subRecent: 'Laatste 5 actieve klanten', subValue: 'Top 5 op waarde', activityEmpty: 'Nog geen klantactiviteit', active2: '2 actief', fb: 'Zou opnieuw voor jouw zaak kiezen · 14 reacties', fbPct: '64%', emptyContacts: 'Zodra iemand zich aanmeldt voor e-mail van jouw zaak, verschijnt het contact hier.', noAccess: 'Alleen eigenaren en managers kunnen Klanten bekijken.', month: 'Maand' },
  en: { q04title: 'Something nice from Soulfood Originals now and then?', monthly: 'At most once a month', none: 'No thanks', submit: 'Keep me updated', pending: 'You’re almost signed up', refused: 'We share nothing with Soulfood Originals.',
    errConsent: 'Tick the box to sign up.', skip: 'Skip / close', consent: CONSENT_EN, success: 'Gift redeemed!', confirmBtn: 'Confirm my sign-up', confirmed: 'You’re signed up for email from Soulfood Originals.',
    bad: 'This link is not valid', unsubTitle: 'Unsubscribe from email from Soulfood Originals?', unsubDone: 'You’ve been unsubscribed', prefs: 'Contact preferences', active: 'Subscribed', pendingSt: 'Waiting for confirmation', withdrawn: 'Unsubscribed',
    kl: 'Customers', recognised: 'Recognisable customers', returningNote: 'Returning means multiple distinct redeemed Gifts, not necessarily multiple visits.', na: 'Not available yet',
    neutral: 'Not enough customer feedback yet.', pct: '33.3%', avg: '€42.50', row1: 'Sophie de Vries', when1: '17 Dec 2026 · 14:32', ref: 'Customer A7F3', gifts8: '8 Gifts', subRecent: '5 most recently active customers', subValue: 'Top 5 by Gift value', activityEmpty: 'No customer activity yet', active2: '2 active', fb: 'Would choose your business again · 14 responses', fbPct: '64%', emptyContacts: 'When someone signs up for email from your business, their contact will appear here.', noAccess: 'Only owners and managers can see Customers.', month: 'Month' },
};

const browser = await engine.launch();

async function open({ width = 390, locale = 'nl', business = null, offer = OFFER, klanten = KLANTEN.full }) {
  const user = business ? userOf('owner-1', 'owner@example.invalid') : userOf('cust-1', 'anna@example.invalid');
  const st = { redeemed: false, posts: [], periods: [], sorts: [], consents: CONSENTS(), leaks: [] };
  const ctx = await browser.newContext(ctxOptions(width, width > 900 ? 900 : 844));
  await ctx.addInitScript(({ session, key, l }) => {
    localStorage.setItem(key, JSON.stringify(session)); localStorage.setItem('lg_locale', l); localStorage.setItem('lg_cookie_consent', 'all'); sessionStorage.setItem('lg-intro-seen', '1');
  }, { session: sessionOf(user), key: AUTH_KEY, l: locale });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors(req), body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(user) : route.abort();
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname; const m = req.method();
      const body = m === 'GET' ? null : (() => { try { return req.postDataJSON(); } catch { return null; } })();
      if (m !== 'GET') st.posts.push({ p, m, body });
      // customer
      if (p === '/api/lg/me/gifts/v-1/redemption-status') return json(statusOf(st.redeemed));
      if (p === '/api/lg/me/gifts/v-1/redemption-confirmed') return json({ verified: true, q04: offer });
      if (p === '/api/lg/me/gifts/v-1/contact-question') return json({ stored: true });
      if (p === '/api/lg/me/gifts/v-1/contact-consent') return json({ status: 'pending', business_name: LOC.name, email: body?.email, emailSent: true });
      if (p === '/api/lg/me/gifts/v-1') return json(giftDetail(st.redeemed));
      if (p === '/api/lg/contact-consents/confirm') return body?.token === TOKEN ? json({ status: 'active', business_name: LOC.name }) : json({ error: 'invalid' }, 404);
      if (p === '/api/lg/contact-consents/unsubscribe') {
        if (url.searchParams.get('token') === TOKEN || body?.token === TOKEN) return json(m === 'GET' ? { business_name: LOC.name, status: 'active' } : { status: 'withdrawn', business_name: LOC.name });
        return json({ error: 'invalid' }, 404);
      }
      if (p === '/api/lg/me/contact-consents') return json({ available: true, items: st.consents });
      const cm = p.match(/^\/api\/lg\/me\/contact-consents\/([^/]+)(\/withdraw|\/resubscribe)?$/);
      if (cm) {
        const row = st.consents.find((c) => c.id === cm[1]);
        if (m === 'PATCH') row.frequency = body.frequency;
        if (cm[2] === '/withdraw') row.status = 'withdrawn';
        if (cm[2] === '/resubscribe') row.status = 'active';
        return json({ status: row.status, frequency: row.frequency });
      }
      if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: 'cust-1', email: user.email, first_name: 'Anna', onboarding_completed_at: now });
      if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
      if (p.startsWith('/api/lg/cms')) return json({});
      // business
      if (p === '/api/business/me') {
        if (!business) return json({ error: 'not_a_business' }, 403);
        return json({ role: business, permissions: business === 'staff' ? ['lg_redeem_staff'] : 'all', partnerId: 'partner-a', locale, onboarding_status: 'live', onboarding_live_celebrated: true, onboarding_revision: null, locked_fields: { location: [], gift: [] },
          onboarding_readiness: { business_complete: true, gift_complete: true, gift_id: 'g-1', gift_count: 1, payout_complete: true, payout_verification_status: 'verified' } });
      }
      if (p === '/api/business/locations') return json([{ id: 'loc-1', name: LOC.name, active: true }]);
      if (p === '/api/business/locations/loc-1/customers') {
        st.periods.push(url.searchParams.get('period'));
        st.sorts.push(url.searchParams.get('sort'));
        return business === 'staff' ? json({ error: 'forbidden' }, 403) : json(klanten);
      }
      if (p === '/api/business/mollie') return json({ configured: false });
      return json(null);
    }
    if (url.hostname !== 'localhost') { if (!/(^|\.)(googleapis\.com|gstatic\.com|google\.com)$/.test(url.hostname)) st.leaks.push(req.url()); return route.abort(); }
    return route.continue();
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  return { ctx, page, st, errs };
}

const norm = (s) => (s ?? '').replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();
const txt = async (page, sel) => norm(await page.locator(sel).first().innerText().catch(() => ''));
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const tid = (id) => `[data-testid="${id}"]`;
const posts = (st, end) => st.posts.filter((x) => x.p.endsWith(end));

async function redeemOnUseScreen(page, st) {
  await page.goto(`${APP}/my-gifts/v-1/use`, { waitUntil: 'domcontentloaded' });
  await page.locator(tid('use-qr-card')).waitFor({ timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(1500);
  st.redeemed = true; // staff redeem at the counter
  await page.locator(tid('redeem-confirm')).waitFor({ timeout: 15000 }).catch(() => {});
}

// ── 1. Q04 on the success screen: positive path ──────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [390, 1280, ...(locale === 'nl' ? [320] : [])]) {
    const tag = `${locale} ${width}px q04`;
    const { ctx, page, st, errs } = await open({ width, locale });
    await redeemOnUseScreen(page, st);
    ok(await txt(page, '#redeem-confirm-title') === L.success, `${tag}: success shown first ("${await txt(page, '#redeem-confirm-title')}")`);
    await page.locator(tid('q04-card')).waitFor({ timeout: 8000 }).catch(() => {});
    ok(posts(st, '/redemption-confirmed').length === 1, `${tag}: device reported the redemption once`);
    ok(typeof posts(st, '/redemption-confirmed')[0]?.body?.session_id === 'string', `${tag}: session key sent`);
    ok(await page.locator(tid('q04-card')).count() === 1, `${tag}: Q04 card on the success screen`);
    ok(await page.locator('[data-testid="redeem-confirm"] h2, [data-testid="redeem-confirm"] [role=radiogroup]').count() <= 1, `${tag}: one question visible`);
    ok(await txt(page, '#q04-title') === L.q04title, `${tag}: title with the business name`);
    ok(await page.locator('[data-testid^="q04-option-"]:checked').count() === 0, `${tag}: no frequency preselected`);
    ok(await page.locator(tid('q04-email')).count() === 0, `${tag}: no email field before a positive choice`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/q04-ask-${locale}-${width}.png`, fullPage: true });
    await page.waitForTimeout(6500);
    ok(await page.locator(tid('redeem-confirm')).getAttribute('data-phase') === 'success', `${tag}: no auto-continue while the question is open`);

    await page.locator(tid('q04-option-monthly')).check();
    await page.locator(tid('q04-email')).waitFor({ timeout: 5000 }).catch(() => {});
    ok(await page.locator(tid('q04-email')).inputValue() === 'anna@example.invalid', `${tag}: account email prefilled`);
    ok(!(await page.locator(tid('q04-consent')).isChecked()), `${tag}: consent box unchecked by default`);
    ok(await txt(page, tid('q04-consent-text')) === L.consent, `${tag}: exact consent text`);
    await page.locator(tid('q04-submit')).click();
    ok(await txt(page, tid('q04-error')) === L.errConsent, `${tag}: cannot submit without ticking the box`);
    ok(posts(st, '/contact-consent').length === 0, `${tag}: nothing sent without consent`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/q04-email-${locale}-${width}.png`, fullPage: true });
    await page.locator(tid('q04-consent')).check();
    await page.locator(tid('q04-submit')).click();
    await page.locator('[data-testid="q04-card"][data-state="pending"]').waitFor({ timeout: 8000 }).catch(() => {});
    const sent = posts(st, '/contact-consent')[0]?.body ?? {};
    ok(sent.consent === true && sent.frequency === 'monthly' && sent.email === 'anna@example.invalid' && sent.locale === locale, `${tag}: request carries consent, frequency, email, locale`);
    ok((await txt(page, tid('q04-card'))).includes(L.pending), `${tag}: pending "check your email" state`);
    ok(await noHScroll(page), `${tag}: no horizontal scroll`);
    if (width !== 1280) await page.screenshot({ path: `${SHOTS}/q04-pending-${locale}-${width}.png`, fullPage: true });
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    ok(!st.leaks.length, `${tag}: no external requests ${st.leaks.join(' ')}`);
    await ctx.close();
  }
}

// ── 2. refusal, skip, not eligible ───────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const L = T[locale];
  {
    const { ctx, page, st } = await open({ locale });
    await redeemOnUseScreen(page, st);
    await page.locator(tid('q04-card')).waitFor({ timeout: 8000 }).catch(() => {});
    await page.locator(tid('q04-option-none')).click();
    await page.locator('[data-testid="q04-card"][data-state="refused"]').waitFor({ timeout: 5000 }).catch(() => {});
    ok(posts(st, '/contact-question')[0]?.body?.action === 'refused', `${locale} refusal: stored as refused`);
    ok((await txt(page, tid('q04-card'))).includes(L.refused), `${locale} refusal: shares nothing`);
    ok(await page.locator(tid('q04-email')).count() === 0 && posts(st, '/contact-consent').length === 0, `${locale} refusal: no email field, no consent request`);
    await page.screenshot({ path: `${SHOTS}/q04-refused-${locale}-390.png`, fullPage: true });
    await ctx.close();
  }
  {
    const { ctx, page, st } = await open({ locale });
    await redeemOnUseScreen(page, st);
    await page.locator(tid('q04-card')).waitFor({ timeout: 8000 }).catch(() => {});
    ok(await txt(page, tid('q04-skip')) === L.skip, `${locale} skip: "${L.skip}" link`);
    await page.locator(tid('q04-skip')).click();
    await page.waitForTimeout(300);
    ok(posts(st, '/contact-question')[0]?.body?.action === 'skipped', `${locale} skip: stored as skipped`);
    ok(await page.locator(tid('q04-card')).count() === 0, `${locale} skip: card gone`);
    await page.locator(tid('redeem-confirm-journey')).waitFor({ timeout: 9000 }).catch(() => {});
    ok(await page.locator(tid('redeem-confirm-journey')).count() === 1, `${locale} skip: auto-continue works again`);
    await ctx.close();
  }
  {
    const { ctx, page, st } = await open({ locale, offer: { eligible: false, reason: 'subscribed' } });
    await redeemOnUseScreen(page, st);
    await page.waitForTimeout(1500);
    ok(await page.locator(tid('q04-card')).count() === 0, `${locale} not eligible: no card`);
    ok(await txt(page, '#redeem-confirm-title') === L.success, `${locale} not eligible: success screen unchanged`);
    await ctx.close();
  }
}

// ── 3. confirm + unsubscribe pages (no login) ────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px links`;
    const { ctx, page, st, errs } = await open({ width, locale });
    await page.goto(`${APP}/contact-preferences/confirm?token=${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await page.locator(tid('consent-confirm')).waitFor({ timeout: 30000 }).catch(() => {});
    ok(posts(st, '/contact-consents/confirm').length === 0, `${tag}: opening the link alone confirms nothing`);
    ok(await txt(page, tid('consent-confirm')) === L.confirmBtn, `${tag}: confirm button`);
    await page.locator(tid('consent-confirm')).click();
    await page.locator(tid('consent-confirmed')).waitFor({ timeout: 8000 }).catch(() => {});
    ok(await txt(page, tid('consent-confirmed')) === L.confirmed, `${tag}: confirmed for the business`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/confirm-${locale}-${width}.png` });

    await page.goto(`${APP}/contact-preferences/confirm?token=${'b'.repeat(64)}`, { waitUntil: 'domcontentloaded' });
    await page.locator(tid('consent-confirm')).click({ timeout: 30000 }).catch(() => {});
    await page.locator(tid('consent-link-bad')).waitFor({ timeout: 8000 }).catch(() => {});
    ok(await txt(page, tid('consent-link-bad')) === L.bad, `${tag}: invalid confirm link`);

    await page.goto(`${APP}/contact-preferences/unsubscribe?token=${TOKEN}`, { waitUntil: 'domcontentloaded' });
    await page.locator(tid('consent-unsubscribe')).waitFor({ timeout: 30000 }).catch(() => {});
    ok(await txt(page, 'main h1') === L.unsubTitle, `${tag}: unsubscribe names the business`);
    ok(posts(st, '/contact-consents/unsubscribe').length === 0, `${tag}: opening the link alone unsubscribes nothing`);
    await page.locator(tid('consent-unsubscribe')).click();
    await page.locator(tid('consent-unsubscribed')).waitFor({ timeout: 8000 }).catch(() => {});
    ok(await txt(page, tid('consent-unsubscribed')) === L.unsubDone, `${tag}: unsubscribed`);
    ok(await noHScroll(page), `${tag}: no horizontal scroll`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/unsubscribe-${locale}-${width}.png` });
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}

// ── 4. Contactvoorkeuren in the profile ──────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [390, 1280, ...(locale === 'nl' ? [320] : [])]) {
    const tag = `${locale} ${width}px prefs`;
    const { ctx, page, st, errs } = await open({ width, locale });
    await page.goto(`${APP}/profile`, { waitUntil: 'domcontentloaded' });
    const row = page.locator(tid('profile-row-contact-preferences'));
    await row.waitFor({ timeout: 30000 }).catch(() => {});
    ok(norm(await row.innerText().catch(() => '')) === L.prefs, `${tag}: profile row "${L.prefs}"`);
    await page.goto(`${APP}/profile/contact-preferences`, { waitUntil: 'domcontentloaded' });
    await page.locator(tid('consent-row')).first().waitFor({ timeout: 30000 }).catch(() => {});
    ok(await page.locator(tid('consent-row')).count() === 3, `${tag}: one row per business`);
    const statuses = await page.locator(tid('consent-status')).allInnerTexts();
    ok(JSON.stringify(statuses.map(norm)) === JSON.stringify([L.active, L.pendingSt, L.withdrawn]), `${tag}: statuses ${statuses.join(',')}`);
    await page.locator(tid('consent-frequency')).first().selectOption('quarterly');
    await page.waitForTimeout(500);
    ok(st.posts.some((x) => x.m === 'PATCH' && x.p.endsWith('/c-1') && x.body?.frequency === 'quarterly'), `${tag}: frequency change sent`);
    await page.locator(tid('consent-withdraw')).first().click();
    await page.locator(tid('consent-withdraw-yes')).click();
    await page.waitForTimeout(800);
    ok(st.posts.some((x) => x.p.endsWith('/c-1/withdraw')), `${tag}: withdraw sent after confirmation`);
    await page.locator(tid('consent-resubscribe')).first().click();
    ok(!(await page.locator(tid('consent-resubscribe-box')).first().isChecked()), `${tag}: re-subscribe box unchecked`);
    ok(await noHScroll(page), `${tag}: no horizontal scroll`);
    if (width !== 1280) await page.screenshot({ path: `${SHOTS}/prefs-${locale}-${width}.png`, fullPage: true });
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}

// ── 5. Klanten (business) ────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [390, 1280, ...(locale === 'nl' ? [320] : [])]) {
    for (const role of ['owner', 'manager', 'staff']) {
      if (role !== 'owner' && width !== 390) continue;
      const tag = `${locale} ${width}px klanten ${role}`;
      const { ctx, page, st, errs } = await open({ width, locale, business: role });
      await page.goto(`${APP}/business/more`, { waitUntil: 'domcontentloaded' });
      await page.locator('[data-testid="more-operations"]').waitFor({ timeout: 30000 }).catch(() => {});
      const tile = page.locator('[data-testid="more-operations"] a[href="/business/more/customers"]');
      ok(await tile.count() === (role === 'staff' ? 0 : 1), `${tag}: More tile ${role === 'staff' ? 'hidden' : 'shown'}`);
      if (role === 'owner' && width !== 1280) await page.screenshot({ path: `${SHOTS}/more-${locale}-${width}.png` });
      if (role !== 'staff') ok(norm(await tile.innerText()) === L.kl, `${tag}: tile label "${L.kl}"`);
      await page.goto(`${APP}/business/more/customers`, { waitUntil: 'domcontentloaded' });
      if (role === 'staff') {
        await page.locator(tid('customers-no-access')).waitFor({ timeout: 30000 }).catch(() => {});
        ok(await txt(page, tid('customers-no-access')) === L.noAccess, `${tag}: no access text`);
        ok(!st.periods.length, `${tag}: no data requested`);
        await ctx.close();
        continue;
      }
      await page.locator(tid('customers-page')).waitFor({ timeout: 30000 }).catch(() => {});
      ok(await txt(page, tid('kl-recognised-value')) === '12' && await txt(page, tid('kl-new-value')) === '8' && await txt(page, tid('kl-returning-value')) === '4', `${tag}: three totals`);
      ok(await page.locator(tid('kl-returning-info-text')).count() === 0, `${tag}: explanation hidden until the info icon`);
      await page.locator(tid('kl-returning-info')).click();
      ok(await txt(page, tid('kl-returning-info-text')) === L.returningNote, `${tag}: returning note behind the info icon`);
      ok(await txt(page, tid('kl-returning-pct-value')) === L.pct, `${tag}: returning share ${L.pct}`);
      ok(await txt(page, tid('kl-avg-value-value')) === L.avg, `${tag}: average value ${L.avg}`);
      ok(await txt(page, tid('kl-activity-subtitle')) === L.subRecent && st.sorts[0] === 'recent', `${tag}: Recent is the default`);
      const rows = page.locator(tid('kl-activity-row'));
      ok(await rows.count() === 2, `${tag}: available rows only`);
      ok(norm(await rows.nth(0).locator(tid('kl-activity-name')).innerText()) === L.row1, `${tag}: customer name`);
      ok(norm(await rows.nth(0).locator(tid('kl-activity-date')).innerText()).replace('.', '') === L.when1, `${tag}: date + time in the business timezone (${norm(await rows.nth(0).locator(tid('kl-activity-date')).innerText())})`);
      ok(norm(await rows.nth(0).locator(tid('kl-activity-value')).innerText()) === '€285' && norm(await rows.nth(0).locator(tid('kl-activity-gifts')).innerText()) === L.gifts8, `${tag}: value + Gift count`);
      ok(norm(await rows.nth(1).locator(tid('kl-activity-name')).innerText()) === L.ref, `${tag}: reference when no name`);
      ok(norm(await rows.nth(1).locator(tid('kl-activity-value')).innerText()) === '—', `${tag}: unknown value is —, not €0`);
      await page.locator(tid('kl-sort-value')).click();
      await page.waitForTimeout(600);
      ok(st.sorts.includes('value') && await txt(page, tid('kl-activity-subtitle')) === L.subValue, `${tag}: Gift value sort + subtitle`);
      ok(await txt(page, tid('kl-feedback-pct')) === L.fbPct && await txt(page, tid('kl-feedback-would_return')) === L.fb, `${tag}: repeat intention % + responses`);
      ok(await page.locator(tid('kl-feedback-would_give')).count() === 0, `${tag}: only safe Q03 counts`);
      ok(await page.locator(tid('kl-contact-row')).count() === 0 && await txt(page, tid('kl-contacts-count')) === L.active2, `${tag}: contacts collapsed with the active total`);
      await page.locator(tid('kl-contacts-toggle')).click();
      ok(await page.locator(tid('kl-contact-row')).count() === 2, `${tag}: two active contacts after expanding`);
      ok((await txt(page, tid('kl-contacts-consent'))).length > 20, `${tag}: recognition is not consent note`);
      ok((await txt(page, tid('kl-contact-row'))).includes('sanne@example.invalid') && (await txt(page, tid('kl-contact-row'))).includes(L.month), `${tag}: newest contact first with frequency`);
      ok((await txt(page, tid('kl-contacts-duty'))).length > 20, `${tag}: frequency / withdrawal duty note`);
      ok(st.periods[0] === '30d', `${tag}: default last 30 days`);
      await page.locator(tid('customers-period')).selectOption('90d');
      await page.waitForTimeout(800);
      ok(st.periods.includes('90d'), `${tag}: period filter requests 90d`);
      ok(await noHScroll(page), `${tag}: no horizontal scroll`);
      if (role === 'owner') await page.screenshot({ path: `${SHOTS}/klanten-${locale}-${width}.png`, fullPage: true });
      ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
  for (const [name, fixture] of [['empty', KLANTEN.empty], ['zero', KLANTEN.zero]]) {
    const tag = `${locale} klanten ${name}`;
    const { ctx, page } = await open({ locale, business: 'owner', klanten: fixture });
    await page.goto(`${APP}/business/more/customers`, { waitUntil: 'domcontentloaded' });
    await page.locator(tid('customers-page')).waitFor({ timeout: 30000 }).catch(() => {});
    if (name === 'empty') {
      ok(await txt(page, tid('kl-recognised-na')) === L.na && await page.locator(tid('kl-recognised-value')).count() === 0, `${tag}: unsupported metric "not available", no 0`);
      ok(await txt(page, tid('kl-feedback-neutral')) === L.neutral, `${tag}: neutral feedback text`);
      ok(!/\d/.test(await txt(page, tid('kl-feedback'))), `${tag}: no numbers in the neutral feedback block`);
      ok(await txt(page, tid('kl-activity-na')) === L.na, `${tag}: activity not available`);
      await page.locator(tid('kl-contacts-toggle')).click();
      ok(await txt(page, tid('kl-contacts-empty')) === L.emptyContacts, `${tag}: empty contacts text`);
      await page.screenshot({ path: `${SHOTS}/klanten-empty-${locale}-390.png`, fullPage: true });
    } else {
      ok(await txt(page, tid('kl-recognised-value')) === '0', `${tag}: verified empty shows 0`);
      ok(await txt(page, tid('kl-returning-pct-value')) === '—' && await txt(page, tid('kl-avg-value-value')) === '—', `${tag}: undefined ratio and average are —`);
      ok(await txt(page, tid('kl-activity-empty')) === L.activityEmpty, `${tag}: no activity text`);
    }
    await ctx.close();
  }
}

await browser.close();
console.log(`verify-voor-jou-consent: ${pass} passed, ${fail} failed`);
if (fail) { console.log(fails.map((f) => `  FAIL ${f}`).join('\n')); process.exit(1); }
