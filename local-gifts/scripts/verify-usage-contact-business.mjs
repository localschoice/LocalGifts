// Gebruik & Contact V2.6 (client brief 18 Dec 2026), business side, real browser, NL + EN, phone width (390 px; 320 px overflow check):
//   - Meer: the former Zaakvoorkeuren page is now "Kenmerken" / "Features" (groups, counts, Uitvoering intact; #fulfilment opens it) and a new
//     "Zaakvoorkeuren" / "Business preferences" page: methods limited to Uitvoering, "Is vooraf contact nodig?" once (per method on request),
//     direct-contact note for delivery only, channel, collapsed instructions + links, live customer preview, save above the tab bar,
//     expected_updated_at, 409 keeps the form, read-only for staff, missing public contact warning.
//   - Home card after Go Live: complete suggestion (Ja, opslaan / Aanpassen / Later), incomplete (setup + Later), hidden otherwise.
//   - Gift Maker step 2: new draft prefill from defaults / first Gift (provisional) / nothing, at least one method, contact answer required,
//     payload (usage_options, usage_contact for selected methods only, usage_provisional, reservation line), legacy Gift edit keeps its
//     reservation as "required" and never calls the prefill, Herstel standaardinstellingen, one-time shortcut.
// Every API call is answered in the browser; nothing leaves localhost.
//   APP=http://localhost:3161 [SHOTS=<dir>] node scripts/verify-usage-contact-business.mjs
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3161';
const SHOTS = process.env.SHOTS || '/tmp/usage-contact-business-shots';
mkdirSync(SHOTS, { recursive: true });
const { usageCopy } = await import('../src/lib/i18n/usage/index.js');
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (process.env.VERBOSE) console.log(c ? 'ok  ' : 'FAIL', m); if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'owner-1', email: 'owner@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated', email: USER.email })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';
const cors = (req) => ({ 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' });

const PREFS = (on) => ({ available: true, groups: [
  { key: 'location', label_nl: 'Locatie & kenmerken', label_en: 'Location & features', total: 2, options: [{ key: 'loc.terrace', label_nl: 'Terras', label_en: 'Terrace', selected: true }, { key: 'loc.parking', label_nl: 'Parkeren', label_en: 'Parking', selected: false }] },
  { key: 'fulfilment', label_nl: 'Uitvoering', label_en: 'Fulfilment Options', total: 4, options: [['on_site', 'In de zaak', 'At the Business'], ['pickup', 'Afhalen', 'Pickup'], ['delivery', 'Bezorgen', 'Delivery'], ['at_home', 'Aan huis', "At the Customer's Location"]].map(([k, nl, en]) => ({ key: `service.${k}`, label_nl: nl, label_en: en, selected: on.includes(k) })) },
] });
const UD = (o = {}) => ({ status: 'unset', defaults: null, updated_at: null, suggestion: null, allowed_methods: ['on_site', 'pickup', 'delivery'], contact: { phone: '+31 20 123 4567', email: 'info@zaak.invalid', preferred: 'phone', channel: null }, links: { book: null, order: null, declared: false, declared_at: null }, can_edit: true, home_card: false, shortcut: false, ...o });
const FIRST = { methods: ['on_site', 'pickup'], contact: { on_site: 'recommended', pickup: 'recommended' }, instructions_nl: null, instructions_en: null, complete: true };
const DEFAULTS = { methods: ['on_site', 'pickup'], contact: { on_site: 'required', pickup: 'none' }, instructions_nl: 'Vermeld je Gift.', instructions_en: 'Mention your Gift.' };
const LEGACY = { id: 'g-legacy', location_id: 'loc-1', type: 'offer', status: 'draft', title_nl: 'Diner', title_en: 'Diner', description_nl: 'Drie gangen.', description_en: 'Drie gangen.', price_cents: 7900, value_cents: null, reference_value_cents: 9500, reference_value_verified_at: null, offer_conditions_nl: 'For 2 people. Reservation required.', offer_conditions_en: 'For 2 people. Reservation required.', validity_days: 731, image_url: '/gifts.jpg', images: ['/gifts.jpg'], inclusions: [], show_value_on_voucher: false, menu_photo_id: null, usage_options: ['on_site', 'pickup'], redeemed_count: 0, revenue_cents: 0, review_request: null, pending_change: null };
const FRESH = { state: { type: 'offer', details: { name: 'Diner voor twee', shortDescription: 'Een heerlijk driegangendiner.', sellingPrice: 79, referenceValue: 95, imageUrl: '/gifts.jpg', inclusions: ['Welkomstdrankje'] }, rules: {}, editingGiftId: null, editingGiftStatus: null, editingPendingChangeId: null, savedPayload: null, baseline: null }, version: 0 };

const browser = await engine.launch();

async function open({ locale = 'nl', width = 390, role = 'owner', ud = UD(), prefill = { source: 'none', provisional: false, methods: [], contact: null }, prefsOn = ['on_site', 'pickup', 'delivery'] }) {
  const st = { ud, prefill, puts: [], defers: 0, dismisses: 0, prefillCalls: 0, giftPosts: [], fail409: false, leaks: [] };
  const ctx = await browser.newContext(ctxOptions(width, 844));
  await ctx.addInitScript(({ s, key, l }) => {
    localStorage.setItem(key, JSON.stringify(s)); localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); localStorage.setItem('lg_cookie_consent', 'all');
    sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
  }, { s: SESSION, key: AUTH_KEY, l: locale });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors(req), body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') {
      if (url.hostname === 'localhost') return route.continue();
      if (!/(^|\.)(googleapis\.com|gstatic\.com|google\.com)$/.test(url.hostname)) st.leaks.push(req.url());
      return route.abort();
    }
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
    const base = '/api/business/locations/loc-1';
    if (p === '/api/business/me') return json({ role, permissions: role === 'staff' ? ['lg_redeem_staff'] : 'all', partnerId: 'p1', locale, onboarding_status: 'live', onboarding_live_celebrated: true, onboarding_revision: null, locked_fields: { location: [], gift: [] }, onboarding_readiness: { business_complete: true, gift_complete: true, gift_id: 'g-1', gift_count: 1, payout_complete: true } });
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Cafe Flow', city: 'Haarlem', active: true }]);
    if (p === `${base}/preferences`) return json(PREFS(prefsOn));
    if (p === `${base}/usage-defaults` && m === 'GET') return json(st.ud);
    if (p === `${base}/usage-defaults` && m === 'PUT') {
      st.puts.push(body);
      if (role === 'staff') return json({ error: 'forbidden', message: 'Only owners and managers can change business preferences.' }, 403);
      if (st.fail409) return json({ error: 'stale_write', message: 'Someone else changed these preferences.' }, 409);
      st.ud = { ...st.ud, status: 'confirmed', defaults: { methods: body.methods, contact: body.contact, instructions_nl: body.instructions_nl ?? null, instructions_en: body.instructions_en ?? null }, updated_at: `2026-12-22T10:00:0${st.puts.length}Z`, home_card: false, shortcut: false };
      return json(st.ud);
    }
    if (p === `${base}/usage-defaults/defer` && m === 'POST') { st.defers += 1; st.ud = { ...st.ud, status: 'deferred', home_card: false, shortcut: true }; return json(st.ud); }
    if (p === `${base}/usage-defaults/dismiss-shortcut` && m === 'POST') { st.dismisses += 1; st.ud = { ...st.ud, shortcut: false }; return json(st.ud); }
    if (p === `${base}/usage-prefill`) { st.prefillCalls += 1; return json(st.prefill); }
    if (p === `${base}/lg/gifts` && m === 'POST') { st.giftPosts.push(body); return json({ id: 'new-1', status: 'draft', ...body }, 201); }
    if (p === `${base}/lg/gifts/g-legacy`) return json(LEGACY);
    if (p === `${base}/menu-photos`) return json({ photos: [] });
    if (p.endsWith('/lg/dashboard')) return json({ payments_received_cents: 0, value_redeemed_cents: 0, payable_cents: 0, active_gifts_count: 0, recent_sales: [] });
    if (p.endsWith('/lg/delivery-requests')) return json({ requests: [] });
    if (p === '/api/business/mollie') return json({ configured: false });
    if (p === '/api/categories') return json([]);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    return json([]);
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(30000); page.setDefaultNavigationTimeout(120000);
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}

const norm = (s) => (s ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
const txt = async (page, sel) => norm(await page.locator(sel).first().innerText().catch(() => ''));
const tid = (id) => `[data-testid="${id}"]`;
const pick = (page, id) => page.locator(tid(id)).locator('xpath=..').click(); // sr-only radios: click their label
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const toastText = async (page) => { await page.locator('[data-sonner-toast]').first().waitFor({ timeout: 8000 }).catch(() => {}); return norm(await page.locator('[data-sonner-toast]').allInnerTexts().then((a) => a.join(' | ')).catch(() => '')); };

for (const locale of ['nl', 'en']) {
  const u = usageCopy(locale);
  const L = { features: u('us.features.title'), prefs: u('us.prefs.title') };

  // ── 1. Meer menu + Kenmerken rename ───────────────────────────────────────────────────────────────────────────────────────────
  {
    const tag = `${locale} kenmerken`;
    const { ctx, page, errs, st } = await open({ locale });
    await page.goto(`${APP}/business/more`, { waitUntil: 'networkidle' });
    await page.locator(tid('more-management')).waitFor();
    const items = await page.locator(`${tid('more-management')} a`).evaluateAll((els) => els.map((e) => [e.getAttribute('href'), e.innerText.trim()]));
    const feat = items.find(([h]) => h === '/business/more/business-preferences');
    const pref = items.find(([h]) => h === '/business/more/usage-preferences');
    ok(feat?.[1] === L.features, `${tag}: menu entry "${L.features}" for the former page (${feat?.[1]})`);
    ok(pref?.[1] === L.prefs, `${tag}: new menu entry "${L.prefs}" (${pref?.[1]})`);
    ok(items.findIndex(([h]) => h === '/business/more/usage-preferences') === items.findIndex(([h]) => h === '/business/more/business-preferences') + 1, `${tag}: Zaakvoorkeuren right below Kenmerken`);
    await page.goto(`${APP}/business/more/business-preferences#fulfilment`, { waitUntil: 'networkidle' });
    await page.locator(tid('prefs-group-fulfilment')).waitFor();
    ok((await txt(page, 'h1')) === L.features, `${tag}: page title "${L.features}" (${await txt(page, 'h1')})`);
    ok((await txt(page, 'body')).includes(u('us.features.intro')), `${tag}: intro text`);
    ok((await txt(page, tid('prefs-count-fulfilment'))) === '3/4' && (await txt(page, tid('prefs-count-location'))) === '1/2', `${tag}: counts kept`);
    await page.waitForTimeout(300);
    ok(await page.locator('#prefs-fulfilment').count() === 1, `${tag}: #fulfilment opens Uitvoering`);
    ok(await page.locator(tid('pref-service.pickup')).isChecked(), `${tag}: saved Uitvoering values intact`);
    ok(!errs.length && !st.leaks.length, `${tag}: no page errors / external requests ${errs.join(' | ')}`);
    await ctx.close();
  }

  // ── 2. Zaakvoorkeuren page ────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    const tag = `${locale} prefs`;
    const { ctx, page, errs, st } = await open({ locale });
    await page.goto(`${APP}/business/more/usage-preferences`, { waitUntil: 'networkidle' });
    await page.locator(tid('usage-prefs-form')).waitFor();
    ok((await txt(page, 'h1')) === L.prefs, `${tag}: title "${L.prefs}"`);
    ok((await txt(page, '#usage-methods')).includes(u('us.prefs.methodsQ')), `${tag}: methods question`);
    ok(await page.locator('[data-testid^="prefs-usage-"]:checked').count() === 0, `${tag}: no method preselected`);
    ok(await page.locator(tid('prefs-usage-at_home')).isDisabled() && !(await page.locator(tid('prefs-usage-on_site')).isDisabled()), `${tag}: only Uitvoering methods enabled (Aan huis off)`);
    ok(await page.locator(tid('usage-uitvoering-link')).getAttribute('href') === '/business/more/business-preferences#fulfilment', `${tag}: note + link to Kenmerken → Uitvoering`);
    ok(await page.locator(tid('prefs-instructions-toggle')).getAttribute('aria-expanded') === 'false' && await page.locator(tid('prefs-links-toggle')).getAttribute('aria-expanded') === 'false', `${tag}: instructions and links collapsed`);
    // save button above the fixed bottom navigation
    const geo = await page.evaluate(() => {
      const b = document.querySelector('[data-testid="prefs-save-usage"]').getBoundingClientRect();
      const nav = [...document.querySelectorAll('nav, div, ul')].find((e) => getComputedStyle(e).position === 'fixed' && e.getBoundingClientRect().bottom >= window.innerHeight - 1 && e.getBoundingClientRect().height > 40);
      return { bottom: b.bottom, navTop: nav ? nav.getBoundingClientRect().top : window.innerHeight, h: window.innerHeight };
    });
    ok(geo.bottom <= geo.navTop + 1, `${tag}: save button above the tab bar (${Math.round(geo.bottom)} <= ${Math.round(geo.navTop)})`);
    // nothing chosen -> required
    await page.locator(tid('prefs-save-usage')).click();
    ok((await txt(page, tid('prefs-usage-error'))) === u('us.pickOne') && st.puts.length === 0, `${tag}: at least one method required, nothing sent`);
    // delivery only -> direct note, no question
    await page.locator(tid('prefs-usage-delivery')).check();
    ok(await page.locator(tid('prefs-contact')).count() === 0 && (await txt(page, tid('prefs-direct-note'))) === u('us.directNote'), `${tag}: delivery only skips the question (direct note)`);
    ok((await txt(page, tid('prefs-preview-methods'))) === u('us.method.delivery') && (await txt(page, tid('prefs-preview-action'))) === u('us.act.contact'), `${tag}: delivery preview "Neem contact op met de zaak"`);
    await page.locator(tid('prefs-usage-delivery')).uncheck();
    // on site only -> question, no per-method toggle
    await page.locator(tid('prefs-usage-on_site')).check();
    ok(await page.locator(tid('prefs-rule')).count() === 1 && await page.locator(tid('prefs-per-method')).count() === 0, `${tag}: one method -> question, no "Aanpassen per gebruiksvorm"`);
    await page.locator(tid('prefs-usage-pickup')).check();
    ok(await page.locator(tid('prefs-rule')).count() === 1 && await page.locator(tid('prefs-per-method')).count() === 1, `${tag}: both -> asked once + per-method toggle`);
    ok((await txt(page, tid('prefs-rule'))).includes(u('us.contact.none')) && (await txt(page, tid('prefs-rule'))).includes(u('us.contact.recommended')) && (await txt(page, tid('prefs-rule'))).includes(u('us.contact.required')), `${tag}: three answers`);
    await page.locator(tid('prefs-save-usage')).click();
    ok((await txt(page, tid('prefs-contact-error'))) === u('us.answerContact') && st.puts.length === 0, `${tag}: contact answer required`);
    await pick(page, 'prefs-rule-recommended');
    ok((await txt(page, tid('prefs-preview-methods'))) === `${u('us.method.on_site')} · ${u('us.method.pickup')}`, `${tag}: preview method line`);
    ok((await txt(page, tid('prefs-preview-heading'))) === u('us.head.recommended') && (await txt(page, tid('prefs-preview-action'))) === u('us.act.callAvailability'), `${tag}: live preview "${u('us.head.recommended')}" / "${u('us.act.callAvailability')}"`);
    ok(await page.locator(`${tid('prefs-preview')} a, ${tid('prefs-preview')} button`).count() === 0, `${tag}: preview actions inactive`);
    // per method
    await page.locator(tid('prefs-per-method')).check();
    ok(await page.locator(tid('prefs-rule-on_site')).count() === 1 && await page.locator(tid('prefs-rule-pickup')).count() === 1, `${tag}: per method -> one answer each`);
    await pick(page, 'prefs-rule-pickup-required');
    ok(await page.locator(tid('prefs-preview-row')).count() === 2 && (await txt(page, tid('prefs-preview'))).includes(u('us.act.callOrder')), `${tag}: preview per method ("${u('us.act.callOrder')}")`);
    // channel + email preview
    await pick(page, 'prefs-channel-email');
    ok((await txt(page, tid('prefs-preview'))).includes(u('us.act.mailOrder')), `${tag}: preview follows the preferred channel`);
    // links: https + unchecked declaration
    await page.locator(tid('prefs-links-toggle')).click();
    await page.locator(tid('prefs-link-book')).fill('http://boek.invalid');
    ok((await txt(page, tid('prefs-link-book-error'))) === u('us.linkHttps'), `${tag}: link must be https`);
    await page.locator(tid('prefs-link-book')).fill('https://boek.invalid/reserveren');
    ok(await page.locator(tid('prefs-declaration')).count() === 1 && !(await page.locator(tid('prefs-declaration')).isChecked()), `${tag}: declaration shown unchecked`);
    await page.locator(tid('prefs-declaration')).check();
    await page.locator(tid('prefs-instructions-toggle')).click();
    await page.locator(tid('prefs-instr-nl')).fill('Vermeld je Gift bij het reserveren.');
    ok((await txt(page, tid('prefs-preview-instructions'))).length > 0 || locale === 'en', `${tag}: preview shows the instructions`);
    await page.screenshot({ path: `${SHOTS}/prefs-${locale}-390.png`, fullPage: true });
    ok(await noHScroll(page), `${tag}: no horizontal scroll`);
    // 409 keeps the form
    st.fail409 = true;
    await page.locator(tid('prefs-save-usage')).click();
    ok((await toastText(page)).includes(u('us.stale')), `${tag}: 409 -> "${u('us.stale')}"`);
    ok(st.puts[0]?.expected_updated_at === null, `${tag}: expected_updated_at sent (null for a first save)`);
    ok(await page.locator(tid('prefs-usage-pickup')).isChecked() && await page.locator(tid('prefs-rule-pickup-required')).isChecked(), `${tag}: form kept after the failed save`);
    st.fail409 = false;
    await page.locator(tid('prefs-save-usage')).click();
    await page.waitForTimeout(800);
    const put = st.puts.at(-1) ?? {};
    ok(JSON.stringify(put.methods) === '["on_site","pickup"]' && put.contact?.on_site === 'recommended' && put.contact?.pickup === 'required', `${tag}: PUT methods + rules (${JSON.stringify(put.contact)})`);
    ok(put.channel === 'email' && put.book_link === 'https://boek.invalid/reserveren' && put.links_declared === true && put.instructions_nl === 'Vermeld je Gift bij het reserveren.', `${tag}: PUT channel, link, declaration, instructions`);
    ok((await toastText(page)).includes(u('us.saved')), `${tag}: saved toast`);
    // after save the form shows the saved values with the new version; next save sends it
    await page.locator(tid('prefs-usage-pickup')).waitFor();
    ok(await page.locator(tid('prefs-usage-pickup')).isChecked(), `${tag}: saved defaults shown`);
    await page.locator(tid('prefs-save-usage')).click();
    await page.waitForTimeout(600);
    ok(st.puts.at(-1)?.expected_updated_at === '2026-12-22T10:00:02Z', `${tag}: second save sends the stored version`);
    ok(!errs.length && !st.leaks.length, `${tag}: no page errors / external requests ${errs.join(' | ')}`);
    await ctx.close();
  }

  // ── 2b. read-only (staff) + missing public contact ────────────────────────────────────────────────────────────────────────────
  {
    const tag = `${locale} prefs read-only`;
    const { ctx, page, errs, st } = await open({ locale, role: 'staff', ud: UD({ can_edit: false, status: 'confirmed', defaults: DEFAULTS, updated_at: '2026-12-20T10:00:00Z', contact: { phone: null, email: null, preferred: null, channel: null } }) });
    await page.goto(`${APP}/business/more/usage-preferences`, { waitUntil: 'networkidle' });
    await page.locator(tid('usage-prefs-form')).waitFor();
    ok((await txt(page, tid('usage-prefs-readonly'))) === u('us.readOnly'), `${tag}: read-only note`);
    ok(await page.locator(tid('prefs-save-usage')).count() === 0, `${tag}: no save button`);
    ok(await page.locator(tid('prefs-usage-on_site')).isChecked() && await page.locator(tid('prefs-usage-on_site')).isDisabled(), `${tag}: saved defaults shown, disabled`);
    ok(await page.locator(tid('prefs-per-method')).isChecked(), `${tag}: different answers open "per method"`);
    ok((await txt(page, tid('prefs-missing-contact'))).includes(u('us.missingContact')) && await page.locator(`${tid('prefs-missing-contact')} a[href="/business/more/profile"]`).count() === 1, `${tag}: missing public contact warning + link`);
    ok(st.puts.length === 0 && !errs.length, `${tag}: nothing written, no errors ${errs.join(' | ')}`);
    await ctx.close();
  }

  // ── 3. Home card ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    const tag = `${locale} home live`;
    const { ctx, page, errs, st } = await open({ locale, ud: UD({ home_card: true, suggestion: FIRST }) });
    await page.goto(`${APP}/business/home`, { waitUntil: 'networkidle' });
    await page.locator(tid('usage-home-card')).waitFor();
    ok((await txt(page, '#usage-home-title')) === u('us.home.liveTitle'), `${tag}: "${u('us.home.liveTitle')}"`);
    ok((await txt(page, tid('usage-home-card'))).includes(u('us.home.liveBody')), `${tag}: body`);
    ok((await txt(page, tid('usage-home-preview-methods'))) === `${u('us.method.on_site')} · ${u('us.method.pickup')}` && (await txt(page, tid('usage-home-preview-heading'))) === u('us.head.recommended') && (await txt(page, tid('usage-home-preview-action'))) === u('us.act.callAvailability'), `${tag}: preview of the first Gift's choices`);
    ok((await txt(page, tid('usage-home-yes'))) === u('us.home.yes') && (await txt(page, tid('usage-home-edit'))) === u('us.home.edit') && (await txt(page, tid('usage-home-later'))) === u('us.home.later'), `${tag}: Ja, opslaan / Aanpassen / Later`);
    ok(await page.locator(tid('home-shortcuts')).count() === 1, `${tag}: rest of Home unchanged`);
    await page.screenshot({ path: `${SHOTS}/home-live-${locale}-390.png`, fullPage: true });
    ok(await noHScroll(page), `${tag}: no horizontal scroll`);
    await page.locator(tid('usage-home-yes')).click();
    await page.locator(tid('usage-home-card')).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    const put = st.puts[0] ?? {};
    ok(JSON.stringify(put.methods) === '["on_site","pickup"]' && put.contact?.on_site === 'recommended' && put.expected_updated_at === null, `${tag}: "Ja, opslaan" saves the suggestion (${JSON.stringify(put)})`);
    ok(await page.locator(tid('usage-home-card')).count() === 0, `${tag}: card gone after saving`);
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  {
    const tag = `${locale} home later/edit`;
    const { ctx, page, errs, st } = await open({ locale, ud: UD({ home_card: true, suggestion: FIRST }) });
    await page.goto(`${APP}/business/home`, { waitUntil: 'networkidle' });
    await page.locator(tid('usage-home-edit')).click();
    await page.waitForURL(/usage-preferences\?from=suggestion/);
    await page.locator(tid('usage-prefs-form')).waitFor();
    ok(await page.locator(tid('prefs-usage-on_site')).isChecked() && await page.locator(tid('prefs-usage-pickup')).isChecked() && await page.locator(tid('prefs-rule-recommended')).isChecked(), `${tag}: "Aanpassen" opens the page prefilled from the first Gift`);
    ok(st.puts.length === 0, `${tag}: nothing saved by opening`);
    await page.goto(`${APP}/business/home`, { waitUntil: 'networkidle' });
    await page.locator(tid('usage-home-later')).click();
    await page.locator(tid('usage-home-card')).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    ok(st.defers === 1 && await page.locator(tid('usage-home-card')).count() === 0, `${tag}: "Later" defers and hides the card`);
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  {
    const tag = `${locale} home check`;
    const { ctx, page, errs } = await open({ locale, ud: UD({ home_card: true, suggestion: { ...FIRST, contact: { on_site: 'none' }, complete: false } }) });
    await page.goto(`${APP}/business/home`, { waitUntil: 'networkidle' });
    await page.locator(tid('usage-home-card')).waitFor();
    ok((await txt(page, '#usage-home-title')) === u('us.home.checkTitle'), `${tag}: "${u('us.home.checkTitle')}"`);
    ok(await page.locator(tid('usage-home-yes')).count() === 0 && await page.locator(tid('usage-home-edit')).count() === 0, `${tag}: no "Ja, opslaan" / "Aanpassen"`);
    ok((await txt(page, tid('usage-home-setup'))) === u('us.setup') && await page.locator(tid('usage-home-later')).count() === 1, `${tag}: setup + Later only`);
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  {
    const tag = `${locale} home none`;
    const { ctx, page, errs } = await open({ locale, ud: UD({ status: 'deferred', home_card: false, shortcut: true }) });
    await page.goto(`${APP}/business/home`, { waitUntil: 'networkidle' });
    await page.locator(tid('home-shortcuts')).waitFor();
    await page.waitForTimeout(500);
    ok(await page.locator(tid('usage-home-card')).count() === 0, `${tag}: no card when not offered`);
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }

  // ── 4. Gift Maker step 2 ──────────────────────────────────────────────────────────────────────────────────────────────────────
  const openRules = async (opts) => {
    const r = await open({ locale, ...opts });
    await r.page.addInitScript((seed) => sessionStorage.getItem('lg-gift-wizard-draft') || sessionStorage.setItem('lg-gift-wizard-draft', JSON.stringify(seed)), FRESH);
    await r.page.goto(`${APP}/business/gifts/create/rules`, { waitUntil: 'networkidle' });
    await r.page.locator(tid('rules-usage')).waitFor();
    await r.page.locator(tid('usage-loading')).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    return r;
  };
  {
    const tag = `${locale} maker none`;
    const { ctx, page, errs, st } = await openRules({});
    ok(st.prefillCalls === 1, `${tag}: prefill asked once (${st.prefillCalls})`);
    ok(await page.locator('[data-testid^="usage-"][type=checkbox]:checked').count() === 0, `${tag}: four boxes start unchecked`);
    ok((await txt(page, tid('rules-usage'))).includes(u('us.gift.methodsQ')), `${tag}: "${u('us.gift.methodsQ')}"`);
    ok(await page.locator(tid('rules-reservation')).count() === 0, `${tag}: old reservation question gone`);
    ok(await page.locator(tid('usage-provisional')).count() === 0 && await page.locator(tid('usage-restore-defaults')).count() === 0, `${tag}: no provisional note, no restore without defaults`);
    ok(await page.locator(tid('usage-uitvoering-link')).count() === 1, `${tag}: Kenmerken → Uitvoering note + link`);
    await page.locator('[data-testid=rules-people] button').nth(1).click(); // 2 people, typed before the usage choices
    await page.locator(tid('rules-preview')).click();
    await page.waitForTimeout(400);
    ok((await txt(page, tid('usage-error'))) === u('us.pickOne') && page.url().endsWith('/create/rules'), `${tag}: at least one method required ("${u('us.pickOne')}")`);
    await page.locator(tid('usage-on_site')).check();
    await page.locator(tid('rules-preview')).click();
    await page.waitForTimeout(400);
    ok((await txt(page, tid('usage-contact-error'))) === u('us.answerContact') && page.url().endsWith('/create/rules'), `${tag}: contact answer required`);
    await pick(page, 'usage-rule-required');
    ok((await txt(page, tid('usage-preview-heading'))) === u('us.head.required.on_site') && (await txt(page, tid('usage-preview-action'))) === u('us.act.callBook'), `${tag}: preview "${u('us.head.required.on_site')}" / "${u('us.act.callBook')}"`);
    await page.locator(tid('usage-delivery')).check();
    ok(await page.locator(tid('usage-per-method')).count() === 0 && (await txt(page, `${tid('usage-contact')} ${tid('usage-direct-note')}`)) === u('us.directNote'), `${tag}: delivery added -> direct note, still asked once`);
    await page.screenshot({ path: `${SHOTS}/maker-${locale}-390.png`, fullPage: true });
    ok(await noHScroll(page), `${tag}: no horizontal scroll`);
    await page.locator(tid('rules-preview')).click();
    await page.waitForURL(/create\/preview/);
    await page.locator(tid('maker-draft')).click();
    await page.waitForTimeout(1200);
    const post = st.giftPosts[0] ?? {};
    ok(JSON.stringify(post.usage_options) === '["on_site","delivery"]', `${tag}: usage_options sent (${JSON.stringify(post.usage_options)})`);
    ok(JSON.stringify(post.usage_contact) === '{"on_site":"required"}', `${tag}: only selected methods' rules sent (${JSON.stringify(post.usage_contact)})`);
    ok(post.usage_provisional === false, `${tag}: usage_provisional false`);
    ok(/Reservation required\./.test(post.offer_conditions_nl ?? ''), `${tag}: "required" keeps the reservation line (${post.offer_conditions_nl})`);
    ok(/^For 2 people\./.test(post.offer_conditions_nl ?? ''), `${tag}: usage choices never reset other fields of the step (${post.offer_conditions_nl})`);
    ok(!errs.length && !st.leaks.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  {
    const tag = `${locale} maker defaults`;
    const { ctx, page, errs, st } = await openRules({ ud: UD({ status: 'confirmed', defaults: DEFAULTS, updated_at: '2026-12-20T10:00:00Z' }), prefill: { source: 'defaults', provisional: false, ...DEFAULTS } });
    ok(await page.locator(tid('usage-on_site')).isChecked() && await page.locator(tid('usage-pickup')).isChecked() && !(await page.locator(tid('usage-delivery')).isChecked()), `${tag}: methods copied from the defaults`);
    ok(await page.locator(tid('usage-per-method')).isChecked() && await page.locator(tid('usage-rule-on_site-required')).isChecked() && await page.locator(tid('usage-rule-pickup-none')).isChecked(), `${tag}: rules copied (per method)`);
    ok(await page.locator(tid('usage-provisional')).count() === 0, `${tag}: not provisional`);
    ok(await page.locator(tid('usage-shortcut')).count() === 0, `${tag}: no shortcut once confirmed`);
    // change, then restore (draft only, nothing saved to defaults)
    await page.locator(tid('usage-pickup')).uncheck();
    await page.locator(tid('usage-delivery')).check();
    await page.locator(tid('usage-restore-defaults')).click();
    ok(await page.locator(tid('usage-pickup')).isChecked() && !(await page.locator(tid('usage-delivery')).isChecked()) && await page.locator(tid('usage-rule-pickup-none')).isChecked(), `${tag}: "${u('us.reset')}" restores the draft`);
    ok(st.puts.length === 0, `${tag}: restore never writes the defaults`);
    await page.locator(tid('usage-instructions-toggle')).click();
    ok((await page.locator(tid('usage-instr-nl')).inputValue()) === 'Vermeld je Gift.', `${tag}: instructions copied`);
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  {
    const tag = `${locale} maker first gift`;
    const { ctx, page, errs, st } = await openRules({ ud: UD({ status: 'deferred', shortcut: true }), prefill: { source: 'first_gift', provisional: true, ...FIRST } });
    ok(await page.locator(tid('usage-on_site')).isChecked() && await page.locator(tid('usage-pickup')).isChecked() && await page.locator(tid('usage-rule-recommended')).isChecked(), `${tag}: first Gift's choices copied`);
    ok((await txt(page, tid('usage-provisional'))) === u('us.provisional'), `${tag}: provisional note`);
    ok((await txt(page, tid('usage-shortcut'))).includes(u('us.shortcut.save')) && (await txt(page, tid('usage-shortcut'))).includes(u('us.shortcut.dismiss')), `${tag}: one-time shortcut shown`);
    await page.locator(tid('usage-shortcut-dismiss')).click();
    await page.locator(tid('usage-shortcut')).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    ok(st.dismisses === 1 && await page.locator(tid('usage-shortcut')).count() === 0, `${tag}: "Niet meer tonen" dismisses`);
    ok(await page.locator(tid('usage-pickup')).isChecked(), `${tag}: draft kept after dismiss`);
    await page.locator(tid('rules-preview')).click();
    await page.waitForURL(/create\/preview/);
    await page.locator(tid('maker-draft')).click();
    await page.waitForTimeout(1200);
    const post = st.giftPosts[0] ?? {};
    ok(post.usage_provisional === false && JSON.stringify(post.usage_contact) === '{"on_site":"recommended","pickup":"recommended"}', `${tag}: reviewing the step clears provisional (${post.usage_provisional})`);
    ok(!/Reservation required/.test(post.offer_conditions_nl ?? ''), `${tag}: recommended is not a reservation`);
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  {
    const tag = `${locale} maker shortcut save`;
    const { ctx, page, errs, st } = await openRules({ ud: UD({ status: 'deferred', shortcut: true }) });
    await page.locator(tid('usage-shortcut-save')).click();
    ok(st.puts.length === 0 && (await txt(page, tid('usage-error'))) === u('us.pickOne'), `${tag}: shortcut needs a choice first`);
    await page.locator(tid('usage-pickup')).check();
    await pick(page, 'usage-rule-none');
    await page.locator(tid('usage-shortcut-save')).click();
    await page.locator(tid('usage-shortcut')).waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    ok(JSON.stringify(st.puts[0]?.methods) === '["pickup"]' && st.puts[0]?.contact?.pickup === 'none', `${tag}: "Opslaan als zaakvoorkeuren" saves this draft's choices`);
    ok(await page.locator(tid('usage-shortcut')).count() === 0 && await page.locator(tid('usage-pickup')).isChecked(), `${tag}: shortcut gone, draft intact`);
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
  {
    const tag = `${locale} maker legacy edit`;
    const { ctx, page, errs, st } = await open({ locale, ud: UD({ status: 'confirmed', defaults: { ...DEFAULTS, contact: { on_site: 'none', pickup: 'none' } }, updated_at: '2026-12-20T10:00:00Z' }), prefill: { source: 'defaults', provisional: false, ...DEFAULTS } });
    await page.goto(`${APP}/business/gifts/g-legacy?edit=1`, { waitUntil: 'networkidle' });
    await page.waitForURL(/\/create\/details/, { timeout: 60000 }).catch(() => {});
    await page.goto(`${APP}/business/gifts/create/rules`, { waitUntil: 'networkidle' });
    await page.locator(tid('rules-usage')).waitFor();
    await page.waitForTimeout(600);
    ok(st.prefillCalls === 0, `${tag}: no defaults reapplied to an existing Gift (prefill calls ${st.prefillCalls})`);
    ok(await page.locator(tid('usage-on_site')).isChecked() && await page.locator(tid('usage-pickup')).isChecked(), `${tag}: stored methods loaded`);
    ok(await page.locator(tid('usage-rule-required')).isChecked(), `${tag}: saved reservation -> "${u('us.contact.required')}"`);
    await page.locator(tid('rules-preview')).click();
    await page.waitForURL(/create\/preview/);
    ok((await txt(page, tid('preview-facts'))).includes(locale === 'nl' ? 'Ja' : 'Yes'), `${tag}: step 3 still reads reservation required`);
    ok(!errs.length, `${tag}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}

// ── 5. 320 px overflow on the two new surfaces ───────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page, errs } = await open({ locale: 'nl', width: 320, ud: UD({ home_card: true, suggestion: FIRST }) });
  await page.goto(`${APP}/business/home`, { waitUntil: 'networkidle' });
  await page.locator(tid('usage-home-card')).waitFor();
  ok(await noHScroll(page), '320px: Home card without horizontal scroll');
  await page.goto(`${APP}/business/more/usage-preferences`, { waitUntil: 'networkidle' });
  await page.locator(tid('usage-prefs-form')).waitFor();
  await page.locator(tid('prefs-usage-on_site')).check(); await page.locator(tid('prefs-usage-pickup')).check(); await page.locator(tid('prefs-per-method')).check();
  ok(await noHScroll(page), '320px: Zaakvoorkeuren without horizontal scroll');
  await page.screenshot({ path: `${SHOTS}/prefs-nl-320.png`, fullPage: true });
  ok(!errs.length, `320px: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

await browser.close();
console.log(`verify-usage-contact-business: ${pass} passed, ${fail} failed`);
if (fail) { for (const f of fails) console.log('  FAIL', f); process.exit(1); }
