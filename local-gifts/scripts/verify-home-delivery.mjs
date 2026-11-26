// Home Delivery (16 Nov 2026 master pack) in a real browser, NL + EN, phone + desktop.
// Production build on :3100. Every API call is mocked inside the browser (nothing leaves localhost; no backend needed).
//   node scripts/verify-home-delivery.mjs     (WIDTHS=375,1280 default; ENGINE=firefox supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/home-delivery-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const LOC = { id: 'loc-1', name: 'Bistro Noor', city: { name: 'Haarlem' }, active: true, availability_state: 'live' };
const OFFER = {
  id: 'offer1', status: 'published', availability_state: 'live', images: [], inclusions: ['Voorgerecht', 'Hoofdgerecht', 'Dessert'], validity_days: 731, location: LOC,
  type: 'offer', title_nl: 'Thuismenu voor twee', title_en: 'Home menu for two', description_nl: 'Vast driegangenmenu.', description_en: 'Fixed three-course menu.',
  price_cents: 5995, attributes: [],
  home_delivery: { available: true, delivery_days: ['friday', 'saturday'], delivery_windows: [{ start: '17:00', end: '19:00' }], min_notice_hours: 24, allergens_nl: 'Bevat gluten en melk.', allergens_en: 'Contains gluten and milk.' },
};
const PLAIN = { ...OFFER, id: 'plain', home_delivery: null };
// Recipient (revealed Gift, page 4 directly: opened=true)
const FULL_O = { type: 'offer', value_cents: null, balance_cents: null, status: 'delivered', expires_at: '2028-11-11T22:59:59Z', location: { name: 'Bistro Noor', city: { name: 'Haarlem' } }, gift: { title_nl: 'Thuismenu voor twee', title_en: 'Home menu for two' } };
const TEASER = { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: 'Geniet ervan!', video_message_url: null, occasion: 'Birthday', occasion_reveal: null, opened: true, locale: 'nl' };
const SNAP = { allergens_nl: 'Bevat gluten en melk.', allergens_en: 'Contains gluten and milk.', delivery_days: ['friday', 'saturday'], delivery_windows: [{ start: '17:00', end: '19:00' }, { start: '19:00', end: '21:00' }], min_notice_hours: 24 };
const MOMENTS = [{ date: '2026-11-20', windows: [{ start: '19:00', end: '21:00' }] }, { date: '2026-11-21', windows: SNAP.delivery_windows }];
const baseDelivery = (extra = {}) => ({ recipient_pc4: '1017', snapshot: SNAP, business: { name: 'Bistro Noor', phone: '020 123 4567' }, gift_state: 'valid', intake: { open: true, closes_at: '22:00' }, can_request: true, moments: MOMENTS, request: null, ...extra });
const reqBase = { id: 'q1', preferred_date: '2026-11-21', window_start: '17:00', window_end: '19:00', full_postcode: '1017 CJ', house_number: '582', street: 'Herengracht', city: 'Amsterdam', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 15 * 60000).toISOString() };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };

const browser = await engine.launch();
async function open({ width, locale, business = false, state = {} }) {
  const ctx = await browser.newContext(ctxOptions(width, 900));
  const writes = [];
  await ctx.addInitScript(({ l, biz, s }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (biz) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, biz: business, s: SESSION });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (req.method() !== 'GET') writes.push({ m: req.method(), p, body: req.postDataJSON?.() ?? null });
      let rv = p.match(/^\/api\/lg\/reveal\/(hd[a-z]*)\/teaser$/);
      if (rv) return json({ ...TEASER, locale });
      rv = p.match(/^\/api\/lg\/reveal\/(hd[a-z]*)$/);
      if (rv) return json({ ...TEASER, ...FULL_O, locale, gift_id_public: 'LG-TEST', gift_code: 'ABCD-EFGH', qr_code_base64: null, sender_view: false });
      rv = p.match(/^\/api\/lg\/reveal\/(hd[a-z]*)\/delivery\/address$/);
      if (rv) return json({ address: { street: 'Herengracht', city: 'Amsterdam' } });
      rv = p.match(/^\/api\/lg\/reveal\/(hd[a-z]*)\/delivery$/);
      if (rv) {
        const tok = rv[1];
        if (req.method() === 'POST') {
          const b = req.postDataJSON();
          if (!b.postcode.startsWith('1017')) return json({ error: 'postcode_area_mismatch' }, 400);
          state.recipientRequest = { ...reqBase, status: 'requested', preferred_date: b.date, window_start: b.window_start, window_end: b.window_end, phone: b.phone };
          return json({ request: state.recipientRequest }, 201);
        }
        if (tok === 'hdnone') return json({ delivery: null });
        if (tok === 'hdclosed') return json({ delivery: baseDelivery({ intake: { open: false, reopens: { date: '2026-11-19', time: '12:00' } }, can_request: false }) });
        if (tok === 'hdexp') return json({ delivery: baseDelivery({ request: { ...reqBase, status: 'expired', expires_at: new Date(Date.now() - 60000).toISOString() } }) });
        if (tok === 'hdcancel') return json({ delivery: baseDelivery({ request: { ...reqBase, status: 'cancelled' } }) });
        if (tok === 'hdprep') return json({ delivery: baseDelivery({ moments: [], can_request: false, request: { ...reqBase, reference: 'LG-55555', status: 'on_the_way', events: [{ status: 'requested', at: '2026-11-18T17:32:00Z' }, { status: 'confirmed', at: '2026-11-18T17:36:00Z' }, { status: 'preparing', at: '2026-11-18T17:42:00Z' }, { status: 'on_the_way', at: '2026-11-18T18:08:00Z' }] } }) });
        if (tok === 'hddecl') return json({ delivery: baseDelivery({ request: { ...reqBase, status: 'declined', events: [{ status: 'requested', at: '2026-11-18T17:32:00Z' }, { status: 'declined', at: '2026-11-18T17:35:00Z' }] } }) });
        if (tok === 'hdconf') return json({ delivery: baseDelivery({ moments: [], can_request: false, request: { ...reqBase, status: 'confirmed', agreed_date: '2026-11-21', agreed_window_start: '18:00', agreed_window_end: '19:00' } }) });
        if (state.recipientRequest) return json({ delivery: baseDelivery({ moments: [], can_request: false, request: state.recipientRequest }) });
        return json({ delivery: baseDelivery() });
      }
      if (p === '/api/lg/gifts/offer1') return json(OFFER);
      if (p === '/api/lg/gifts/plain') return json(PLAIN);
      if (p === '/api/lg/gifts/offer1/delivery-check') { await new Promise((r) => setTimeout(r, 150)); return json({ delivery: true, eligible: url.searchParams.get('pc4') === '1017' }); }
      if (p === '/api/lg/checkout/intent' && req.method() === 'POST') return json({ intent_id: 'int-1', status: 'open', gift_id: 'offer1', is_gift: false, amount_cents: 5995, gift_amount_cents: 5995, service_fee_cents: 0, video_fee_cents: 0, payment_fee_cents: 0, locale, delivery_pc4: '1017' }, 201);
      if (p.startsWith('/api/lg/checkout/intent/int-1')) return json({ intent_id: 'int-1', status: 'open', gift_id: 'offer1', is_gift: false, amount_cents: 5995, locale, delivery_pc4: '1017' });
      if (p === '/api/business/me') return business ? json(BIZ) : json({ error: 'x' }, 401);
      if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Bistro Noor' }]);
      if (p === '/api/business/locations/loc-1/lg/delivery-settings') {
        if (req.method() === 'PUT') {
          const b = req.postDataJSON();
          if (b.enabled && (!String(b.pc4_areas).trim() || !b.delivery_days.length)) return json({ error: 'incomplete_settings' }, 400);
          state.settings = { location_id: 'loc-1', enabled: b.enabled, pc4_areas: String(b.pc4_areas).split(/[\s,]+/).filter(Boolean), delivery_days: b.delivery_days, delivery_windows: b.delivery_windows, min_notice_hours: b.min_notice_hours };
          return json({ available: true, settings: state.settings });
        }
        return json({ available: true, settings: state.settings ?? { location_id: 'loc-1', enabled: false, pc4_areas: [], delivery_days: [], delivery_windows: [], min_notice_hours: 24 } });
      }
      // A4 order mock: same transitions and errors as the server
      const TR = { accept: [['requested'], 'confirmed'], decline: [['requested'], 'declined'], start_preparing: [['confirmed'], 'preparing'], on_the_way: [['preparing'], 'on_the_way'], delivered: [['on_the_way'], 'delivered'], issue: [['preparing', 'on_the_way'], 'delivery_issue'], cancel: [['confirmed', 'preparing'], 'cancelled'] };
      const acts = (st) => Object.entries(TR).filter(([, v]) => v[0].includes(st)).map(([k]) => k);
      const view = (r) => ({ ...r, actions: acts(r.status), events: r.events ?? [{ status: 'requested', from: null, actor: 'recipient', at: r.created_at }] });
      if (p === '/api/business/locations/loc-1/lg/delivery-requests') return json({ requests: (state.requests ?? []).map(view), server_now: new Date().toISOString() });
      const one = p.match(/^\/api\/business\/locations\/loc-1\/lg\/delivery-requests\/([^/]+)$/);
      if (one) { const r = (state.requests ?? []).find((x) => x.id === one[1]); return r ? json({ request: view(r), server_now: new Date().toISOString() }) : json({ error: 'not_found' }, 404); }
      const rr = p.match(/^\/api\/business\/locations\/loc-1\/lg\/delivery-requests\/([^/]+)\/respond$/);
      if (rr) {
        const r = (state.requests ?? []).find((x) => x.id === rr[1]);
        const b = req.postDataJSON();
        if (r?.late) return json({ error: 'request_not_pending', message: 'late' }, 409);
        const action = b.action === 'cancel' && r?.status === 'requested' ? 'decline' : b.action;
        const t = TR[action];
        if (!r || !t || !t[0].includes(r.status)) return json({ error: 'action_not_available' }, 409);
        if (b.expected && b.expected !== r.status) return json({ error: 'stale_status' }, 409);
        r.events = [...(r.events ?? [{ status: 'requested', from: null, actor: 'recipient', at: r.created_at }]), { status: t[1], from: r.status, actor: 'business', at: new Date().toISOString() }];
        r.status = t[1];
        if (b.agreed_date) Object.assign(r, { agreed_date: b.agreed_date, agreed_window_start: b.agreed_window_start, agreed_window_end: b.agreed_window_end });
        return json({ request: view(r) });
      }
      if (p.startsWith('/api/business/locations/loc-1/lg/sales')) return json({ sales: [], total: 0, page: 1 });
      if (p.startsWith('/api/lg/cms')) return json({});
      return json([]);
    }
    return url.hostname === 'localhost' ? route.continue() : route.abort();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, writes, errs, state };
}

const T = {
  nl: { missing: 'Vul de postcode van de ontvanger in', in: 'In bezorggebied', out: 'Buiten bezorggebied', allergens: 'Bevat gluten', respond: 'Binnen 15 minuten reageren', confirmed: 'Bezorging bevestigd', late: 'Te laat', inbox: 'Bezorgverzoeken', incomplete: 'Voeg minstens', saved: 'Opgeslagen' },
  en: { missing: 'Enter the recipient’s postcode', in: 'In the delivery area', out: 'Outside the delivery area', allergens: 'Contains gluten', respond: 'Respond within 15 minutes', confirmed: 'Delivery confirmed', late: 'Too late', inbox: 'Delivery requests', incomplete: 'To switch delivery on', saved: 'Saved' },
};
const iso = (minFromNow) => new Date(Date.now() + minFromNow * 60000).toISOString();
const reqRow = (id, extra = {}) => ({ id, status: 'requested', preferred_date: '2026-11-21', window_start: '17:00', window_end: '19:00', full_postcode: '1017 CJ', house_number: '582', street: 'Herengracht', city: 'Amsterdam', phone: '0612345678', created_at: iso(-5), expires_at: iso(10), gift: { title_nl: 'Thuismenu voor twee', title_en: 'Home menu for two', recipient_name: 'Mark' }, ...extra });

const WIDTHS = (process.env.WIDTHS || '375,1280').split(',').map(Number);
for (const width of WIDTHS) {
  const desktop = width >= 1024;
  for (const locale of ['nl', 'en']) {
    const L = T[locale]; const tag = `${width}px ${locale}`;

    // ── Giver: PC4 check gates "Kies deze Gift" ──
    {
      const { ctx, page, writes, errs } = await open({ width, locale });
      await page.goto(`${APP}/gift/offer1`, { waitUntil: 'networkidle' });
      // Gift Page V2 (25 Nov 2026): the postcode check lives in the "Waar te gebruiken" block (closed by default); tapping a purchase action
      // without a postcode opens it. Open it here the way a customer would.
      await page.locator('[data-testid=gift-panel-where] button').first().waitFor({ timeout: 20000 }).catch(() => {});
      await page.locator('[data-testid=gift-panel-where] button').first().click().catch(() => {});
      await page.getByTestId('gift-delivery').waitFor({ timeout: 20000 }).catch(() => {});
      const bar = page.locator(desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]');
      const giveBtn = bar.getByTestId('gift-cta-give');
      ok(await page.getByTestId('gift-delivery').count() === 1, `${tag} delivery block on the Gift page`);
      ok((await page.getByTestId('gift-delivery-result').innerText()).includes(L.missing), `${tag} "${L.missing}" before a postcode`);
      ok((await page.getByTestId('gift-allergens').innerText()).includes(L.allergens), `${tag} allergens shown before purchase`);
      ok(await giveBtn.getAttribute('aria-disabled') === 'true', `${tag} CTA disabled without a postcode`);
      await page.getByTestId('gift-delivery-pc4').fill('1018');
      await page.waitForFunction(() => document.querySelector('[data-testid=gift-delivery-result]')?.dataset.state === 'outside', null, { timeout: 5000 }).catch(() => {});
      ok((await page.getByTestId('gift-delivery-result').innerText()).includes(L.out), `${tag} "${L.out}" for 1018`);
      ok(await giveBtn.getAttribute('aria-disabled') === 'true', `${tag} CTA stays disabled outside the area`);
      await page.getByTestId('gift-delivery-pc4').fill('1017');
      await page.waitForFunction(() => document.querySelector('[data-testid=gift-delivery-result]')?.dataset.state === 'eligible', null, { timeout: 5000 }).catch(() => {});
      ok((await page.getByTestId('gift-delivery-result').innerText()).includes(L.in), `${tag} "${L.in}" for 1017`);
      ok(await giveBtn.getAttribute('aria-disabled') !== 'true', `${tag} CTA enabled inside the area`);
      ok((await giveBtn.getAttribute('data-checkout-href'))?.includes('pc4=1017') && (await bar.getByTestId('gift-cta-self').getAttribute('data-checkout-href'))?.includes('pc4=1017'), `${tag} both checkout links carry pc4=1017`);
      await page.getByTestId('gift-delivery-pc4').fill('12');
      await page.waitForTimeout(100);
      ok(await giveBtn.getAttribute('aria-disabled') === 'true', `${tag} editing the postcode disables the CTA again`);
      await page.getByTestId('gift-delivery-pc4').fill('1017');
      await page.waitForFunction(() => document.querySelector('[data-testid=gift-delivery-result]')?.dataset.state === 'eligible', null, { timeout: 5000 }).catch(() => {});
      await page.getByTestId('gift-delivery').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/giver-${width}-${locale}.png` });
      await bar.getByTestId('gift-cta-self').click(); if (await page.getByTestId('pf-popup').waitFor({ timeout: 1500 }).then(() => true, () => false)) await page.getByTestId('pf-choose-editor').click(); // 24 Nov 2026 (#24): the popup only for a Surprise for several people
      await page.waitForURL(/personalise\/self/, { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const create = writes.find((w) => w.p === '/api/lg/checkout/intent');
      ok(create?.body?.delivery_pc4 === '1017', `${tag} checkout intent carries delivery_pc4 (${create?.body?.delivery_pc4})`);
      ok(errs.length === 0, `${tag} giver no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();

      const r2 = await open({ width, locale });
      await r2.page.goto(`${APP}/gift/plain`, { waitUntil: 'networkidle' });
      await r2.page.getByTestId('gift-title').waitFor({ timeout: 20000 }).catch(() => {});
      ok(await r2.page.getByTestId('gift-delivery').count() === 0, `${tag} an ordinary Offer shows no delivery block`);
      const plainBtn = r2.page.locator(desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]').getByTestId('gift-cta-give');
      ok(await plainBtn.getAttribute('aria-disabled') !== 'true', `${tag} an ordinary Offer stays purchasable`);
      await r2.ctx.close();
    }

    // ── Recipient: request through the original Gift link (no account) ──
    {
      const RT = locale === 'nl'
        ? { req: 'Vraag bezorging aan', again: 'Vraag opnieuw aan', pending: 'Wacht op bevestiging', by: 'Reageert uiterlijk om', closed: 'Aanvragen kan tijdens openingstijden', conf: 'Bezorging bevestigd', exp: 'Bezorgverzoek vervallen', canc: 'Bezorgverzoek geannuleerd', valid: 'Je Gift blijft geldig', paid: 'al betaald', mismatch: 'bezorggebied' }
        : { req: 'Request delivery', again: 'Request again', pending: 'Waiting for confirmation', by: 'Responds by', closed: 'Requests are possible during opening hours', conf: 'Delivery confirmed', exp: 'Delivery request expired', canc: 'Delivery request cancelled', valid: 'Your Gift stays valid', paid: 'already paid', mismatch: 'delivery area' };
      const { ctx, page, writes, errs } = await open({ width, locale });
      await page.goto(`${APP}/gifts/reveal/hd`, { waitUntil: 'networkidle' });
      await page.getByTestId('delivery-panel').waitFor({ timeout: 20000 }).catch(() => {});
      ok(await page.getByTestId('delivery-panel').count() === 1, `${tag} recipient: delivery panel on the revealed Gift`);
      const panel = page.getByTestId('delivery-panel');
      ok((await panel.innerText().catch(() => '')).includes(RT.paid), `${tag} recipient: "delivery already paid"`);
      ok((await page.getByTestId('delivery-allergens').innerText().catch(() => '')).includes(L.allergens), `${tag} recipient: allergens after reveal`);
      await page.getByTestId('delivery-request-cta').click();
      await page.getByTestId('delivery-form').waitFor({ timeout: 5000 }).catch(() => {});
      ok(await page.getByTestId('delivery-postcode').inputValue() === '1017', `${tag} recipient: postcode starts with the purchase PC4`);
      await page.getByTestId('delivery-postcode').fill('1018 AB');
      await page.getByTestId('delivery-house').fill('582');
      await page.getByTestId('delivery-phone').fill('0612345678');
      await page.getByTestId('delivery-submit').click();
      await page.getByTestId('delivery-form-error').waitFor({ timeout: 5000 }).catch(() => {});
      ok((await page.getByTestId('delivery-form-error').innerText().catch(() => '')).includes(RT.mismatch), `${tag} recipient: another postcode area is refused and explained`);
      await page.getByTestId('delivery-postcode').fill('1017 CJ');
      await page.waitForFunction(() => document.querySelector('[data-testid=delivery-street]')?.value === 'Herengracht', null, { timeout: 4000 }).catch(() => {});
      ok(await page.getByTestId('delivery-street').inputValue() === 'Herengracht' && await page.getByTestId('delivery-city').inputValue() === 'Amsterdam', `${tag} recipient: street + city filled from postcode + number`);
      await page.getByTestId('delivery-date').selectOption('2026-11-21');
      await page.getByTestId('delivery-window-select').selectOption('19:00-21:00');
      await page.screenshot({ path: `${SHOTS}/recipient-form-${width}-${locale}.png`, fullPage: true });
      await page.getByTestId('delivery-submit').click();
      await page.locator('[data-testid=delivery-state][data-state=pending]').waitFor({ timeout: 6000 }).catch(() => {});
      const post = writes.filter((w) => w.p === '/api/lg/reveal/hd/delivery').at(-1);
      ok(post?.body?.postcode === '1017 CJ' && post.body.date === '2026-11-21' && post.body.window_start === '19:00' && post.body.phone === '0612345678', `${tag} recipient: request body ${JSON.stringify(post?.body)}`);
      const st = await page.getByTestId('delivery-state').innerText().catch(() => '');
      ok(st.includes(RT.pending) && st.includes(RT.by) && /\d{2}:\d{2}/.test(st), `${tag} recipient: "${RT.pending}" + deadline time`);
      ok(await page.getByTestId('delivery-request-cta').count() === 0, `${tag} recipient: no second request while one waits`);
      await page.screenshot({ path: `${SHOTS}/recipient-pending-${width}-${locale}.png`, fullPage: true });
      ok(errs.length === 0, `${tag} recipient no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();

      for (const [tok, expectText, cta] of [['hdclosed', RT.closed, false], ['hdexp', RT.exp, true], ['hdcancel', RT.canc, true], ['hdconf', RT.conf, false], ['hdprep', locale === 'nl' ? 'onderweg' : 'on the way', false], ['hddecl', locale === 'nl' ? 'Bestelling geweigerd' : 'Order declined', true]]) {
        const r = await open({ width, locale });
        await r.page.goto(`${APP}/gifts/reveal/${tok}`, { waitUntil: 'networkidle' });
        await r.page.getByTestId('delivery-panel').waitFor({ timeout: 20000 }).catch(() => {});
        const txt = await r.page.getByTestId('delivery-panel').innerText().catch(() => '');
        ok(txt.includes(expectText), `${tag} recipient ${tok}: "${expectText}"`);
        if (tok === 'hdprep') ok((await r.page.getByTestId('delivery-timeline').innerText().catch(() => '')).includes('LG-55555'), `${tag} recipient: order progress with reference`);
        if (tok === 'hdexp' || tok === 'hdcancel' || tok === 'hddecl') ok(txt.includes(RT.valid) && (await r.page.getByTestId('delivery-request-cta').innerText().catch(() => '')).includes(RT.again), `${tag} recipient ${tok}: Gift stays valid + "${RT.again}"`);
        if (tok === 'hdclosed') ok(await r.page.getByTestId('delivery-request-cta').count() === 0 && (await r.page.getByTestId('delivery-closed').count()) === 1, `${tag} recipient closed: no request possible, no timer`);
        if (tok === 'hdconf') ok(txt.includes('18:00') && txt.includes('020 123 4567'), `${tag} recipient confirmed: agreed time + restaurant contact`);
        if (!cta && tok !== 'hdclosed') ok(await r.page.getByTestId('delivery-request-cta').count() === 0, `${tag} recipient ${tok}: no request button`);
        await r.page.screenshot({ path: `${SHOTS}/recipient-${tok}-${width}-${locale}.png`, fullPage: true });
        ok(r.errs.length === 0, `${tag} recipient ${tok} no page errors ${r.errs.slice(0, 2).join(' | ')}`);
        await r.ctx.close();
      }
      const n = await open({ width, locale });
      await n.page.goto(`${APP}/gifts/reveal/hdnone`, { waitUntil: 'networkidle' });
      await n.page.getByTestId('reveal-stage-4').waitFor({ timeout: 20000 }).catch(() => {});
      await n.page.waitForTimeout(800);
      ok(await n.page.getByTestId('delivery-panel').count() === 0, `${tag} recipient: an ordinary Offer shows no delivery panel`);
      await n.ctx.close();
    }

    // ── Business: settings ──
    {
      BIZ.locale = locale;
      const { ctx, page, writes, errs } = await open({ width, locale, business: true });
      await page.goto(`${APP}/business/more/delivery`, { waitUntil: 'networkidle' });
      await page.getByTestId('delivery-settings').waitFor({ timeout: 20000 }).catch(() => {});
      ok(await page.getByTestId('delivery-settings').count() === 1, `${tag} settings page renders`);
      await page.getByTestId('delivery-enabled').click();
      await page.getByTestId('delivery-settings-save').click();
      await page.getByTestId('delivery-settings-error').waitFor({ timeout: 5000 }).catch(() => {});
      ok((await page.getByTestId('delivery-settings-error').innerText().catch(() => '')).includes(L.incomplete), `${tag} switching on without areas explains what is missing`);
      await page.getByTestId('delivery-areas').fill('1017, 1018');
      await page.getByTestId('delivery-day-friday').click();
      await page.getByTestId('delivery-day-saturday').click();
      await page.getByTestId('delivery-notice').fill('12');
      await page.getByTestId('delivery-settings-save').click();
      await page.getByTestId('delivery-settings-saved').waitFor({ timeout: 5000 }).catch(() => {});
      const put = writes.filter((w) => w.m === 'PUT').at(-1);
      ok(put?.body?.enabled === true && put.body.pc4_areas === '1017, 1018' && put.body.delivery_days.join() === 'friday,saturday' && put.body.min_notice_hours === 12 && put.body.delivery_windows.length === 1, `${tag} PUT body ${JSON.stringify(put?.body)}`);
      ok(await page.getByTestId('delivery-settings-saved').count() === 1, `${tag} "${L.saved}"`);
      await page.screenshot({ path: `${SHOTS}/settings-${width}-${locale}.png`, fullPage: true });
      ok(errs.length === 0, `${tag} settings no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── Business: A4 orders — Sales inbox → order detail → accept → preparing → on the way → delivered; late / decline / other time ──
    {
      const OT = locale === 'nl'
        ? { start: 'Start voorbereiding', way: 'Markeer als onderweg', delivered: 'Markeer als bezorgd', sure: 'Weet je zeker', declineQ: 'Wil je deze bestelling weigeren?', accepted: 'Geaccepteerd', done: 'Bezorgd', declined: 'Bestelling geweigerd', notStarted: 'Nog niet gestart', orders: 'Bestellingen' }
        : { start: 'Start preparing', way: 'Mark as on the way', delivered: 'Mark as delivered', sure: 'Are you sure', declineQ: 'Do you want to decline this order?', accepted: 'Accepted', done: 'Delivered', declined: 'Order declined', notStarted: 'Not started yet', orders: 'Orders' };
      const state = { requests: [reqRow('r1', { reference: 'LG-11111' }), reqRow('r2', { late: true, expires_at: iso(1), reference: 'LG-22222' }), reqRow('r3', { reference: 'LG-33333' }), reqRow('r4', { reference: 'LG-44444' })] };
      const { ctx, page, writes, errs } = await open({ width, locale, business: true, state });
      await page.goto(`${APP}/business/sales`, { waitUntil: 'networkidle' });
      await page.getByTestId('delivery-inbox').waitFor({ timeout: 20000 }).catch(() => {});
      ok((await page.getByTestId('delivery-inbox').innerText().catch(() => '')).includes(L.inbox), `${tag} order inbox on Sales`);
      ok(await page.getByTestId('order-card').count() === 4, `${tag} four open orders`);
      ok(/\d+:\d{2}/.test(await page.getByTestId('order-countdown').first().innerText()), `${tag} countdown on the urgent card`);
      await page.screenshot({ path: `${SHOTS}/inbox-${width}-${locale}.png`, fullPage: true });
      await page.getByTestId('order-card').first().click();
      await page.waitForURL(/\/business\/orders\/r1/, { timeout: 15000 }).catch(() => {});
      const detail = page.getByTestId('delivery-request');
      await detail.waitFor({ timeout: 15000 }).catch(() => {});
      ok(page.url().endsWith('/business/orders/r1'), `${tag} card opens the order detail`);
      ok(await page.getByTestId('order-action-accept').count() === 1 && await page.getByTestId('order-action-decline').count() === 1, `${tag} awaiting: Accept + Decline only`);
      ok((await page.locator('[data-testid=order-step][data-step=awaiting]').innerText()).match(/\d+:\d{2}/), `${tag} awaiting step shows the countdown`);
      await page.screenshot({ path: `${SHOTS}/order-awaiting-${width}-${locale}.png`, fullPage: true });
      const step = async (testid, expectStatus) => {
        await page.getByTestId(testid).click();
        await page.locator(`[data-testid=delivery-request][data-status=${expectStatus}]`).waitFor({ timeout: 6000 }).catch(() => {});
      };
      await step('order-action-accept', 'confirmed');
      ok(await page.locator('[data-testid=delivery-request][data-status=confirmed]').count() === 1, `${tag} accepted`);
      ok(await page.locator('[data-testid=order-step][data-step=awaiting]').count() === 0, `${tag} countdown gone after acceptance`);
      ok((await page.getByTestId('order-action-start_preparing').innerText()).includes(OT.start) && await page.getByTestId('order-action-on_the_way').count() === 0, `${tag} accepted: only "${OT.start}" next`);
      ok(await page.locator('[data-testid=order-step][data-step=preparing]').getAttribute('data-done') === 'false', `${tag} preparing not completed yet`);
      await page.screenshot({ path: `${SHOTS}/order-accepted-${width}-${locale}.png`, fullPage: true });
      await step('order-action-start_preparing', 'preparing');
      ok((await page.getByTestId('order-action-on_the_way').innerText()).includes(OT.way) && await page.getByTestId('order-action-delivered').count() === 0, `${tag} preparing: only "${OT.way}" next`);
      await page.screenshot({ path: `${SHOTS}/order-preparing-${width}-${locale}.png`, fullPage: true });
      await step('order-action-on_the_way', 'on_the_way');
      await page.getByTestId('order-action-delivered').click();
      ok((await page.getByTestId('order-confirm').innerText()).includes(OT.sure), `${tag} delivered asks for confirmation`);
      await page.getByTestId('order-confirm-yes').click();
      await page.locator('[data-testid=delivery-request][data-status=delivered]').waitFor({ timeout: 6000 }).catch(() => {});
      ok(await page.locator('[data-testid=delivery-request][data-status=delivered]').count() === 1, `${tag} delivered`);
      ok(await page.locator('[data-testid^=order-action-]').count() === 0, `${tag} delivered: no further action`);
      ok(await page.locator('[data-testid=order-step][data-done=true]').count() === 5, `${tag} all five steps completed with times`);
      await page.screenshot({ path: `${SHOTS}/order-delivered-${width}-${locale}.png`, fullPage: true });
      const seq = writes.filter((w) => w.p.endsWith('/r1/respond')).map((w) => w.body.action).join(',');
      ok(seq === 'accept,start_preparing,on_the_way,delivered', `${tag} transitions in order: ${seq}`);
      ok(writes.filter((w) => w.p.endsWith('/r1/respond')).every((w) => !!w.body.expected), `${tag} every action carries the status it was based on`);

      // late accept
      await page.goto(`${APP}/business/orders/r2`, { waitUntil: 'networkidle' });
      await page.getByTestId('order-action-accept').click();
      await page.getByTestId('delivery-error').waitFor({ timeout: 5000 }).catch(() => {});
      ok((await page.getByTestId('delivery-error').innerText().catch(() => '')).length > 0, `${tag} a late accept is refused and explained`);
      // decline with confirmation
      await page.goto(`${APP}/business/orders/r3`, { waitUntil: 'networkidle' });
      await page.getByTestId('order-action-decline').click();
      ok((await page.getByTestId('order-confirm').innerText()).includes(OT.declineQ), `${tag} "${OT.declineQ}"`);
      await page.getByTestId('order-confirm-yes').click();
      await page.locator('[data-testid=delivery-request][data-status=declined]').waitFor({ timeout: 6000 }).catch(() => {});
      ok(await page.locator('[data-testid=delivery-request][data-status=declined]').count() === 1 && (await page.getByTestId('order-status').innerText()).includes(OT.declined), `${tag} declined`);
      // accept with a phone-agreed time
      await page.goto(`${APP}/business/orders/r4`, { waitUntil: 'networkidle' });
      await page.getByTestId('delivery-other-time').click();
      await page.getByTestId('delivery-accept-agreed').click();
      await page.waitForTimeout(800);
      ok(writes.some((w) => w.p.endsWith('/r4/respond') && w.body?.agreed_date === '2026-11-21' && w.body?.agreed_window_start === '17:00'), `${tag} accept with a phone-agreed time`);
      // Meer → Bestellingen list
      await page.goto(`${APP}/business/orders`, { waitUntil: 'networkidle' });
      await page.getByTestId('orders-list').waitFor({ timeout: 10000 }).catch(() => {});
      ok((await page.locator('h1, header').first().innerText()).includes(OT.orders) && await page.getByTestId('orders-filter-history').count() === 1, `${tag} Bestellingen page with filters`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal scroll`);
      ok(errs.length === 0, `${tag} orders no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
