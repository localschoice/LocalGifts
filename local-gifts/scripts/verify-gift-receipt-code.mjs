// Gift security (proposal 4 Dec 2026, client approval 7 Dec 2026): the Receipt code of a Gift the buyer shares themselves.
//   Sender     thank-you page + Given detail show the code with "Copy code"; the share message / share link never contain it; Given has
//              "New code" with a confirmation (the old code and every device session stop working).
//   Recipient  the code screen in front of the existing Reveal (NL/EN, 390 + 1280 px, numeric keyboard, paste, errors, lockout message,
//              "No code? Ask the sender."); a correct code opens the Reveal; a refresh keeps access; another device needs the code; a
//              session the server no longer accepts asks again; signed in, the Gift is saved only after the code (claim carries the session).
//   Legacy     a shared Gift from before the release (no code) opens straight away; a Gift saved to another account shows the owner screen.
// Production build (APP, default :3200); every API call is answered inside the browser by a stateful mock that applies the server's rules.
//   APP=http://localhost:3200 node scripts/verify-gift-receipt-code.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3200';
const SHOTS = process.env.SHOTS || '/tmp/gift-receipt-code-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const userOf = (id, email, name) => ({ id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { name } });
const sessionOf = (user) => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user });
const SENDER = userOf('user-sender', 'clement@test.invalid', 'Clement Vos');
const RECIPIENT = userOf('user-recipient', 'sam@test.invalid', 'Sam de Wit');
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

const TOKEN = 'a1'.repeat(32); // the shared Gift (with a code)
const TOKEN_EN = 'b2'.repeat(32); // the same rules, bought in English
const LEGACY = 'c3'.repeat(32); // shared before the release: no code
const SAVED = 'd4'.repeat(32); // saved to another account
const CODE = '482619';

const GIFT = {
  id: 'g-100', type: 'value', status: 'published', availability_state: 'live', is_available: true, category: 'eat_drink', title_nl: 'Cadeautegoed', title_en: 'Gift credit',
  price_cents: 5000, value_cents: 5000, is_flexible_value: false, validity_days: 730, images: [], inclusions: [], usage_options: ['on_site'],
  location: { id: 'loc-1', name: 'Cafe Flow', address: 'Grote Markt 2, 2011 RD Haarlem', city: { name: 'Haarlem' }, active: true },
};
const occ = { key: 'occasion.general', content_version: 1, category_key: 'c', category: { nl: 'Universeel', en: 'Any occasion' }, name: { nl: 'Universeel', en: 'Any occasion' }, icon_asset: '01.svg', icon_accent: '#E92720', icon_background: '#FFF3F2',
  copy: { nl: { overline: 'VOOR JOU', headline_black: 'Er wacht iets', headline_accent: 'leuks op je', preview_label: 'IETS PERSOONLIJKS', preview_text: 'Een bericht.', icon_alt: 'x' }, en: { overline: 'FOR YOU', headline_black: 'Something nice', headline_accent: 'awaits you', preview_label: 'SOMETHING PERSONAL', preview_text: 'A message.', icon_alt: 'x' } } };
const teaserOf = (locale) => ({ status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Clement', card: null, recipient_name: 'Sam', personal_message: 'Fijne verjaardag, Sam!', video_message_url: null, card_enabled: true, occasion: 'Birthday', occasion_reveal: occ, opened: false, locale });
const FULL = { type: 'value', value_cents: 5000, balance_cents: 5000, status: 'delivered', expires_at: '2028-11-11T22:59:59Z', location: { name: 'Cafe Flow', city: { name: 'Haarlem' } }, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit' },
  voucher: { type: 'value', theme: 'blue', status: 'ACTIVE', business_name: 'Cafe Flow', city: 'Haarlem', original_cents: 5000, remaining_cents: 5000, expires_at: '2028-11-11T22:59:59Z', gift_id: 'LG-SECRET', gift_code: 'SECR-ETCD' } };

/** The server's rules, in memory: one code per Gift (version), device sessions per version, 5 wrong -> wait, New code ends sessions. */
function newServer() {
  const gifts = {
    [TOKEN]: { code: CODE, version: 1, verified: false, failed: 0, waitUntil: 0, locale: 'nl', saved: null },
    [TOKEN_EN]: { code: '135790', version: 1, verified: false, failed: 0, waitUntil: 0, locale: 'en', saved: null },
  };
  return { gifts, sessions: {}, claims: [], verifies: 0, renews: 0, fullHits: 0, teaserHitsWithoutAccess: 0, seq: 0 };
}

async function mockApi(ctx, srv, { user = null } = {}) {
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' && user ? json(user) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    const m = req.method(); const p = url.pathname;
    if (m === 'OPTIONS') return json({});
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
    const access = req.headers()['x-gift-access'] ?? null;
    const sessionOk = (token) => { const s = srv.sessions[access]; const g = srv.gifts[token]; return !!(s && g && s.token === token && s.version === g.version); };

    if (p === '/api/business/me') return json({ error: 'x' }, user ? 403 : 401);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return user ? json({ id: user.id, email: user.email, first_name: 'Clement', onboarding_completed_at: '2026-01-01T00:00:00Z' }) : json({ error: 'x' }, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    if (p === '/api/lg/gifts/g-100') return json(GIFT);
    if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: [occ], categories: [] });

    // sender: thank-you status + Given detail + New code
    if (p === '/api/lg/checkout/pay-1/status') {
      const g = srv.gifts[TOKEN];
      return json({ status: 'paid', gift_id: 'g-100', is_gift: true, delivery_mode: 'share', delivery_status: 'ready_to_share', card_style: 'classic', recipient_name: 'Sam', secure_token: TOKEN, amount_cents: 5199, price_paid_cents: 5000, value_cents: 5000, reference: 'tr_1',
        receipt_code: g.verified ? { state: 'opened', code: null, can_renew: true } : { state: 'active', code: g.code, can_renew: true } });
    }
    if (p === '/api/lg/me/given/inst-1' && m === 'GET') {
      const g = srv.gifts[TOKEN];
      return json({ id: 'inst-1', type: 'value', status: 'delivered', is_gift: true, delivery_mode: 'share', delivery_status: 'ready_to_share', recipient_name: 'Sam', value_cents: 5000, balance_cents: 5000, price_paid_cents: 5000, delivered_at: '2026-12-07T10:00:00Z', created_at: '2026-12-07T10:00:00Z', expires_at: '2028-12-07T22:59:59Z',
        gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit', image_url: null }, location: { id: 'loc-1', name: 'Cafe Flow', city: { name: 'Haarlem' } }, voucher: null, share_token: TOKEN, role: 'given', redemptions: [], reaction: null, delivery_orders: [],
        receipt_code: g.saved ? { state: 'saved', code: null, can_renew: false } : g.verified ? { state: 'opened', code: null, can_renew: true } : { state: 'active', code: g.code, can_renew: true } });
    }
    if (p === '/api/lg/me/given/inst-1/receipt-code' && m === 'POST') {
      if (user?.id !== SENDER.id) return json({ error: 'not_found' }, 404);
      const g = srv.gifts[TOKEN];
      srv.renews += 1; g.version += 1; g.code = String(700000 + srv.renews); g.verified = false; g.failed = 0; g.waitUntil = 0;
      return json({ receipt_code: { state: 'active', code: g.code, can_renew: true } });
    }

    // recipient: teaser / code / full / claim
    let mm;
    if ((mm = p.match(/^\/api\/lg\/reveal\/([0-9a-f]{64})\/teaser$/))) {
      const token = mm[1];
      if (token === LEGACY) return json(teaserOf('nl'));
      if (token === SAVED) return json(user?.id === RECIPIENT.id ? teaserOf('nl') : { access: 'owner_only', status: null, locale: 'nl' });
      const g = srv.gifts[token];
      if (!g) return json({ error: 'Gift not found' }, 404);
      if (g.saved && user?.id === g.saved) return json(teaserOf(g.locale));
      if (!sessionOk(token)) { srv.teaserHitsWithoutAccess += 1; return json({ access: 'receipt_code', status: null, locale: g.locale }); }
      return json(teaserOf(g.locale));
    }
    if ((mm = p.match(/^\/api\/lg\/reveal\/([0-9a-f]{64})\/receipt-code$/)) && m === 'POST') {
      srv.verifies += 1;
      const g = srv.gifts[mm[1]];
      if (!g) return json({ error: 'not_found' }, 404);
      if (g.waitUntil > Date.now()) return json({ error: 'too_many_attempts', retry_after_seconds: 900 }, 429);
      const typed = String(body.code ?? '').replace(/\D/g, '');
      if (typed.length !== 6) return json({ error: 'invalid_format' }, 400);
      if (typed !== g.code) {
        g.failed += 1;
        if (g.failed >= 5) { g.waitUntil = Date.now() + 900000; return json({ error: 'too_many_attempts', retry_after_seconds: 900 }, 429); }
        return json({ error: 'invalid_code', attempts_left: 5 - g.failed }, 401);
      }
      g.failed = 0; g.verified = true; srv.seq += 1;
      const tokenValue = `sess-${srv.seq}-${'x'.repeat(40)}`;
      srv.sessions[tokenValue] = { token: mm[1], version: g.version };
      return json({ access_token: tokenValue, expires_at: new Date(Date.now() + 30 * 86400000).toISOString() });
    }
    if ((mm = p.match(/^\/api\/lg\/reveal\/([0-9a-f]{64})\/claim$/)) && m === 'POST') {
      srv.claims.push({ token: mm[1], access, user: user?.id ?? null });
      const g = srv.gifts[mm[1]];
      if (mm[1] === LEGACY) return json({ status: 'success', claimed: true });
      if (!g || !user) return json({ error: 'not_found' }, 404);
      if (user.id === SENDER.id) return json({ error: 'sender_cannot_claim' }, 403);
      if (!sessionOk(mm[1])) return json({ error: 'receipt_code_required' }, 403);
      g.saved = user.id;
      for (const k of Object.keys(srv.sessions)) if (srv.sessions[k].token === mm[1]) delete srv.sessions[k];
      return json({ status: 'success', claimed: true });
    }
    if ((mm = p.match(/^\/api\/lg\/reveal\/([0-9a-f]{64})$/))) {
      const token = mm[1]; const g = srv.gifts[token];
      const allowed = token === LEGACY || (g && (sessionOk(token) || (g.saved && g.saved === user?.id)));
      if (!allowed) return json({ error: 'receipt_code_required' }, 403);
      srv.fullHits += 1;
      return json({ ...teaserOf(g?.locale ?? 'nl'), ...FULL, gift_id_public: 'LG-SECRET', gift_code: 'SECR-ETCD', qr_code_base64: null, sender_view: false });
    }
    return json([]);
  });
}

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', user = null, srv, permissions = [] }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 844 }, reducedMotion: 'reduce', permissions });
  await ctx.addInitScript(({ l, s, key }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', 'light');
    if (s) localStorage.setItem(key, JSON.stringify(s));
    window.__shared = [];
    try { Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { window.__shared.push(data); } }); } catch { /* no share sheet stub */ }
  }, { l: locale, s: user ? sessionOf(user) : null, key: AUTH_KEY });
  await mockApi(ctx, srv, { user });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs };
}
const text = async (page, id) => (await page.getByTestId(id).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const waitFor = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const codeScreen = (page) => page.getByTestId('receipt-code-screen').waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
const revealShown = (page) => page.locator('[data-testid="gift-reveal-v10"]').waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
async function typeCode(page, code) {
  await page.getByTestId('receipt-code-input').fill('');
  await page.getByTestId('receipt-code-input').fill(code);
  await page.getByTestId('receipt-code-submit').click();
}

// ─── A. thank-you page: code + Copy code, never in the share message ──────────────────────────────────────────────────────────────
for (const [locale, width] of [['nl', 390], ['en', 1280]]) {
  const srv = newServer();
  const tag = `A ${locale} ${width}`;
  const { ctx, page, errs } = await open({ width, locale, user: SENDER, srv, permissions: ['clipboard-read', 'clipboard-write'] });
  await page.goto(`${APP}/checkout/thank-you?payment_id=pay-1`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('receipt-code-card').waitFor({ timeout: 60000 }).catch(() => {});
  ok(await text(page, 'receipt-code-value') === '482 619', `${tag} the thank-you page shows the code (482 619)`);
  ok((await text(page, 'receipt-code-card')).includes(locale === 'nl' ? 'Ontvangstcode' : 'Receipt code'), `${tag} labelled ${locale === 'nl' ? 'Ontvangstcode' : 'Receipt code'}`);
  ok((await text(page, 'receipt-code-separate')).length > 10, `${tag} "share it separately" note`);
  await page.getByTestId('receipt-code-copy').click();
  ok(await waitFor(async () => (await page.evaluate(() => navigator.clipboard.readText())) === CODE), `${tag} Copy code puts exactly the code on the clipboard`);
  ok((await text(page, 'receipt-code-copy')).includes(locale === 'nl' ? 'gekopieerd' : 'copied'), `${tag} Copy code confirms`);
  ok(!(await text(page, 'gift-share-url')).includes(CODE), `${tag} the share link does not contain the code`);
  const hrefs = await page.locator('[data-testid="gift-share-link"] a').evaluateAll((as) => as.map((a) => decodeURIComponent(a.getAttribute('href') ?? '')));
  ok(hrefs.length > 0 && hrefs.every((h) => !h.includes(CODE) && !h.includes('482 619')), `${tag} WhatsApp / SMS / email share messages do not contain the code`);
  await page.getByTestId('thankyou-share').click();
  const shared = await page.evaluate(() => window.__shared);
  ok(shared.length === 1 && !JSON.stringify(shared).includes(CODE) && JSON.stringify(shared).includes(TOKEN), `${tag} "Share your gift" sends the link only`);
  ok(await noHScroll(page), `${tag} no horizontal scroll`);
  await page.screenshot({ path: `${SHOTS}/thankyou-${locale}-${width}.png`, fullPage: true });
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

// ─── B. recipient: code screen NL/EN 390 + 1280, errors, paste, lockout message ───────────────────────────────────────────────────
for (const [token, locale] of [[TOKEN, 'nl'], [TOKEN_EN, 'en']]) {
  for (const width of [390, 1280]) {
    const srv = newServer();
    const tag = `B ${locale} ${width}`;
    const { ctx, page, errs } = await open({ width, locale: locale === 'nl' ? 'en' : 'nl', srv }); // the purchase locale wins over the app's
    await page.goto(`${APP}/gifts/reveal/${token}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    ok(await codeScreen(page), `${tag} the code screen comes first`);
    const title = await text(page, 'receipt-code-title');
    ok(title === (locale === 'nl' ? 'Er wacht een cadeau op je!' : 'A Gift is waiting for you!'), `${tag} title in the purchase language (${title})`);
    ok((await text(page, 'receipt-code-ask')) === (locale === 'nl' ? 'Geen code? Vraag het de afzender.' : 'No code? Ask the sender.'), `${tag} "No code? Ask the sender."`);
    ok((await text(page, 'receipt-code-submit')) === (locale === 'nl' ? 'Open mijn cadeau' : 'Open my Gift'), `${tag} button "Open my Gift"`);
    const input = page.getByTestId('receipt-code-input');
    ok(await input.getAttribute('inputmode') === 'numeric' && await input.getAttribute('autocomplete') === 'one-time-code', `${tag} numeric keyboard + one-time-code`);
    ok(!!(await page.locator(`label[for="${await input.getAttribute('id')}"]`).count()), `${tag} the field has a label`);
    const html = await page.content();
    ok(!/Fijne verjaardag|Clement|Cafe Flow|SECR-ETCD/.test(html), `${tag} nothing about the Gift on the page before the code`);
    ok(srv.fullHits === 0, `${tag} the full Gift was not requested`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/code-${locale}-${width}.png` });
    else await page.screenshot({ path: `${SHOTS}/code-${locale}-${width}.png` });
    ok(await noHScroll(page), `${tag} no horizontal scroll`);

    await page.getByTestId('receipt-code-submit').click();
    ok((await text(page, 'receipt-code-error')).length > 5 && srv.verifies === 0, `${tag} empty: a format error, no request`);
    await typeCode(page, '000001');
    ok(await waitFor(async () => (await text(page, 'receipt-code-error')).includes(locale === 'nl' ? 'klopt niet' : 'not correct')), `${tag} wrong code: clear error`);
    ok(await input.getAttribute('aria-invalid') === 'true', `${tag} the field is marked invalid`);
    if (width === 390) {
      for (let i = 0; i < 4; i += 1) { await typeCode(page, `00000${i + 2}`); await page.waitForTimeout(250); }
      const lock = await text(page, 'receipt-code-error');
      ok(lock.includes('15') && lock.includes(locale === 'nl' ? 'minuten' : 'minutes'), `${tag} five wrong tries: the 15 minute wait message (${lock})`);
      await page.screenshot({ path: `${SHOTS}/code-locked-${locale}.png` });
    } else {
      // paste with separators: only the digits are kept
      await input.fill('');
      await input.fill(locale === 'nl' ? '482 619' : '135-790');
      ok((await input.inputValue()) === (locale === 'nl' ? CODE : '135790'), `${tag} a pasted code with a space / dash keeps only the digits`);
      await page.getByTestId('receipt-code-submit').click();
      ok(await revealShown(page), `${tag} the correct code opens the existing Reveal`);
      ok(srv.fullHits === 0, `${tag} the Reveal starts at page 1 (no Gift loaded yet)`);
    }
    ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}

// ─── C. correct code -> Reveal; refresh keeps access; another device needs the code; New code ends the session ───────────────────
{
  const srv = newServer();
  const recipient = await open({ srv });
  const { page } = recipient;
  await page.goto(`${APP}/gifts/reveal/${TOKEN}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await codeScreen(page);
  await typeCode(page, CODE);
  ok(await revealShown(page), 'C the correct code opens the Reveal');
  const stored = await page.evaluate((t) => localStorage.getItem(`lg-gift-access:${t}`), TOKEN);
  ok(!!stored && !stored.includes(CODE), 'C the device keeps a session token (never the code itself)');
  await page.reload({ waitUntil: 'domcontentloaded' });
  ok(await revealShown(page) && await page.getByTestId('receipt-code-screen').count() === 0, 'C refresh keeps access (no code asked again)');
  await page.goto(`${APP}/gifts/reveal/${TOKEN}?view=voucher`, { waitUntil: 'domcontentloaded' });
  ok(await waitFor(async () => srv.fullHits > 0) && await page.getByTestId('receipt-code-screen').count() === 0, 'C the voucher view (QR / code) loads with the session');

  const other = await open({ srv, width: 1280 });
  await other.page.goto(`${APP}/gifts/reveal/${TOKEN}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  ok(await codeScreen(other.page), 'C another device needs the code');
  await other.ctx.close();

  // the sender's Given page: code opened -> state, New code -> confirmation -> a new code; the old device session ends
  const sender = await open({ srv, user: SENDER, width: 390, permissions: ['clipboard-read', 'clipboard-write'] });
  await sender.page.goto(`${APP}/given/inst-1`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await sender.page.getByTestId('receipt-code-card').waitFor({ timeout: 60000 }).catch(() => {});
  ok(await sender.page.getByTestId('receipt-code-card').getAttribute('data-state') === 'opened' && await sender.page.getByTestId('receipt-code-value').count() === 0, 'C Given: after opening the sender no longer sees the code');
  await sender.page.getByTestId('receipt-code-new').click();
  ok(await sender.page.getByTestId('receipt-code-confirm').isVisible(), 'C New code asks for confirmation first');
  await sender.page.getByTestId('receipt-code-confirm-yes').click();
  ok(await waitFor(async () => (await text(sender.page, 'receipt-code-value')) === '700 001'), 'C New code shows the new code');
  ok(srv.renews === 1, 'C one New code request');
  await sender.page.screenshot({ path: `${SHOTS}/given-new-code.png`, fullPage: true });
  await sender.ctx.close();

  await page.goto(`${APP}/gifts/reveal/${TOKEN}`, { waitUntil: 'domcontentloaded' });
  ok(await codeScreen(page), 'C after New code the earlier device needs the code again');
  ok(await page.getByTestId('receipt-code-session-ended').isVisible(), 'C ... with the "enter the code again" note');
  await typeCode(page, CODE);
  ok(await waitFor(async () => (await text(page, 'receipt-code-error')).length > 5), 'C the old code no longer works');
  await typeCode(page, '700001');
  ok(await revealShown(page), 'C the new code opens it');
  ok(recipient.errs.length === 0, `C no page errors ${recipient.errs.join(' | ')}`);
  await recipient.ctx.close();
}

// ─── D. Given detail: code + Copy code (active), EN desktop ──────────────────────────────────────────────────────────────────────
{
  const srv = newServer();
  const { ctx, page, errs } = await open({ srv, user: SENDER, width: 1280, locale: 'en', permissions: ['clipboard-read', 'clipboard-write'] });
  await page.goto(`${APP}/given/inst-1`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('receipt-code-card').waitFor({ timeout: 60000 }).catch(() => {});
  ok(await text(page, 'receipt-code-value') === '482 619', 'D Given shows the active code');
  await page.getByTestId('receipt-code-copy').click();
  ok(await waitFor(async () => (await page.evaluate(() => navigator.clipboard.readText())) === CODE), 'D Given: Copy code');
  ok((await text(page, 'receipt-code-new')).includes('New code'), 'D Given: "New code" button');
  const hrefs = await page.locator('[data-testid="gift-share-link"] a').evaluateAll((as) => as.map((a) => decodeURIComponent(a.getAttribute('href') ?? '')));
  ok(hrefs.every((h) => !h.includes(CODE)), 'D Given: the share messages do not contain the code');
  await page.screenshot({ path: `${SHOTS}/given-en-1280.png`, fullPage: true });
  ok(errs.length === 0, `D no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

// ─── E. claim: a signed-in recipient saves the Gift only after the code (the claim carries the device session) ───────────────────
{
  const srv = newServer();
  const { ctx, page, errs } = await open({ srv, user: RECIPIENT });
  await page.goto(`${APP}/gifts/reveal/${TOKEN}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  ok(await codeScreen(page), 'E signed in: the code screen still comes first');
  await page.waitForTimeout(800);
  ok(srv.claims.length === 0, 'E no save attempt before the code');
  await typeCode(page, CODE);
  ok(await revealShown(page), 'E the Reveal opens after the code');
  ok(await waitFor(async () => srv.claims.length > 0), 'E the Gift is saved to the account after the code');
  ok(srv.claims[0]?.access?.startsWith('sess-') && srv.gifts[TOKEN].saved === RECIPIENT.id, 'E the save request carried the device session');
  ok(errs.length === 0, `E no page errors ${errs.join(' | ')}`);
  await ctx.close();
  // afterwards a signed-out visitor with the link gets the owner screen (server: owner_only)
  srv.gifts[TOKEN].saved = RECIPIENT.id;
}

// ─── F. legacy shared Gift opens without a code; a Gift saved to another account shows the owner screen ──────────────────────────
{
  const srv = newServer();
  const { ctx, page, errs } = await open({ srv });
  await page.goto(`${APP}/gifts/reveal/${LEGACY}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  ok(await revealShown(page) && await page.getByTestId('receipt-code-screen').count() === 0, 'F a Gift shared before the release opens without a code');
  await page.goto(`${APP}/gifts/reveal/${SAVED}`, { waitUntil: 'domcontentloaded' });
  ok(await page.getByTestId('reveal-owner-only').waitFor({ timeout: 30000 }).then(() => true).catch(() => false), 'F a Gift saved to an account: the owner screen for anyone else');
  ok(await page.getByTestId('reveal-owner-sign-in').count() === 1, 'F ... with "Sign in"');
  ok(!/Fijne verjaardag|SECR-ETCD/.test(await page.content()), 'F ... and nothing of the Gift');
  await page.screenshot({ path: `${SHOTS}/owner-only.png` });
  ok(errs.length === 0, `F no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (fails.length) console.log(`Failed:\n - ${fails.join('\n - ')}`);
process.exit(fail ? 1 : 0);
