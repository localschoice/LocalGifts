// 16 Nov 2026 - UI-C01..C03 + Developer Addendum (5 points) in a real browser, NL + EN, phone / tablet / desktop.
// Production build on :3100. Every API call is mocked inside the browser (nothing leaves localhost; no backend needed).
//   node scripts/verify-16nov.mjs      (WIDTHS=375,768,1280 default; ENGINE=firefox supported)
import { mkdirSync, readFileSync } from 'node:fs';
import { engine, ctxOptions, ENGINE } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/16nov-shots';
mkdirSync(SHOTS, { recursive: true });
const PHOTO = readFileSync(new URL('../public/generated/home-hero.jpg', import.meta.url));
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const LOC = { id: 'loc-1', name: 'Bistro Noor', city: { name: 'Haarlem' }, active: true, availability_state: 'live' };
const base = { status: 'published', availability_state: 'live', images: [], inclusions: [], validity_days: 730, location: LOC, description_nl: null, description_en: null, attributes: [] };
const GIFTS = {
  multi: { ...base, id: 'multi', type: 'value', title_nl: 'Tegoed', title_en: 'Credit', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [2500, 5000], flexible_markup_cents: 0 },
  none: { ...base, id: 'none', type: 'value', title_nl: 'Tegoed', title_en: 'Credit', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [], flexible_markup_cents: 0 },
  photos: { ...base, id: 'photos', type: 'offer', title_nl: 'Diner voor twee', title_en: 'Dinner for two', price_cents: 5000, images: ['https://img.test/a.jpg', 'https://img.test/b.jpg', 'https://img.test/c.jpg'], image_url: 'https://img.test/a.jpg' },
};
const CATS = [
  { id: '3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', name: 'Shops', name_nl: 'Winkels', is_active: true, sort_order: 1 },
  { id: '9a3dae7b-2340-4373-bc39-fe41027f59f3', name: 'Eat & Drink', name_nl: 'Eten & Drinken', is_active: true, sort_order: 2 },
  { id: '53c1bc93-bc29-4647-a3a1-3909dc375fdc', name: 'Experiences', name_nl: 'Ervaringen', is_active: true, sort_order: 3 },
  { id: '7f391da4-2212-41c1-8d6e-eff1b83ebeb8', name: 'Services & Care', name_nl: 'Diensten & Zorg', is_active: true, sort_order: 4 },
];
const mom = (key, nl, en, refine = []) => ({ key, code: key, label_nl: nl, label_en: en, icon_key: null, is_self: false, wishes: { primary: [], secondary: [] }, occasion_keys: [], refinement_keys: refine });
const o = (key, nl, en) => ({ key, label_nl: nl, label_en: en, icon_key: null });
const TAX = {
  taxonomyVersion: '2026-11-16T00:00:00.000Z',
  moments: [mom('birthday', 'Verjaardag', 'Birthday'), mom('thank_you', 'Bedankt', 'Thank You'), mom('just_because', 'Zomaar', 'Just Because'), mom('holidays', 'Feestdagen', 'Holidays', ['christmas'])],
  occasions: [o('christmas', 'Kerst', 'Christmas')],
  preferences: [{ ...o('all', 'Alles', 'Everything'), is_all: true }, ...['food:Eten & drinken:Food & Drink', 'relax:Ontspanning:Relaxation', 'experience:Een belevenis:An Experience', 'physical:Iets tastbaars:Something Tangible', 'together:Samen genieten:Enjoy Together', 'sport:Iets actiefs:Get Active', 'value:Laat ze zelf kiezen:Let Them Choose'].map((x) => { const [k, n, e] = x.split(':'); return { ...o(k, n, e), is_all: false }; })],
  goals: [], wish_categories: [], wishes: [], relationships: [], participant_options: [], refinement_groups: [], limits: { max_explicit_wishes: 5 },
  step2: { who: [o('for_two', 'Voor twee', 'For Two')], offer_groups: [{ ...o('A', 'Eten & drinken', 'Food & Drink'), offers: [o('dinner', 'Diner', 'Dinner')] }], cuisines: [], diets: [], environment: [], accessibility: [], facilities: [], services: [], interest_offer_groups: { food: ['A'] } },
};
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };

const browser = await engine.launch();
async function open({ width, locale, give = null, business = false, menuState = null, slowWrites = 0 }) {
  const ctx = await browser.newContext(ctxOptions(width, 900));
  const state = { writes: [], menuState, intent: null };
  await ctx.addInitScript(({ l, g, biz, s }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (g && !sessionStorage.getItem('lg-give3-answers')) sessionStorage.setItem('lg-give3-answers', JSON.stringify({ state: g, version: 0 }));
    if (biz) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, g: give, biz: business, s: SESSION });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname === 'img.test') return route.fulfill({ status: 200, contentType: 'image/jpeg', body: PHOTO });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (req.method() !== 'GET') { state.writes.push({ m: req.method(), p, body: req.postDataJSON?.() ?? null }); if (slowWrites) await new Promise((r) => setTimeout(r, slowWrites)); }
      const g = p.match(/^\/api\/lg\/gifts\/([a-z]+)$/); if (g && GIFTS[g[1]]) return json(GIFTS[g[1]]);
      if (p === '/api/categories') return json(CATS);
      if (p === '/api/lg/gifts' || p === '/api/lg/discover' || p.startsWith('/api/lg/discover')) return json({ gifts: [], places: [], total: 0 });
      if (p === '/api/lg/give/taxonomy3') return json(TAX);
      if (p === '/api/lg/give/counts3') return json({ counts: { offer: { dinner: 2 } }, current_total: 4 });
      if (p === '/api/lg/give/match3') return json({ overall_top3: [], explore_more: [], top3_by_category: [], total_matches: 0, empty_state_code: 'no_matches', empty_state_actions: ['adjust_budget', 'change_preferences'], echo: {}, versions: {} });
      if (p === '/api/lg/checkout/intent' && req.method() === 'POST') { state.intent = { intent_id: 'int-1', status: 'open', gift_id: 'multi', is_gift: false, delivery_mode: null, selected_value_cents: 2500, amount_cents: 2500, gift_amount_cents: 2500, service_fee_cents: 0, video_fee_cents: 0, payment_fee_cents: 0, locale }; return json(state.intent, 201); }
      if (p.startsWith('/api/lg/checkout/intent/int-1')) return json(state.intent ?? {});
      if (p === '/api/lg/occasions') return json({ occasions: [], categories: [] });
      if (p === '/api/business/me') return business ? json(BIZ) : json({ error: 'x' }, 401);
      if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Bistro Noor' }]);
      if (p === '/api/business/locations/loc-1/structured-menu') return json(state.menuState);
      if (p === '/api/business/locations/loc-1/menu-visibility') { state.menuState = { ...state.menuState, menu_visibility: req.postDataJSON().visibility }; await new Promise((r) => setTimeout(r, 600)); return json(state.menuState); }
      if (p.startsWith('/api/lg/cms')) return json({});
      return json([]);
    }
    return url.hostname === 'localhost' ? route.continue() : route.abort();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, state, errs };
}
const rgb = (page, sel, prop = 'backgroundColor') => page.locator(sel).first().evaluate((e, p) => getComputedStyle(e)[p], prop);
const noH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const T = {
  nl: { self: 'Zelf ontvangen', give: 'Cadeau versturen' /* 23 Nov 2026 purchase flow names */, parts: 'In delen te besteden', noPref: 'Geen voorkeur', more: 'Nog specifieker zoeken?', cta: 'Bekijk cadeaus', edit: 'Wijzig je keuzes', vis: 'Zichtbaar op je pagina' },
  en: { self: 'Receive it yourself', give: 'Send as a gift', parts: 'Spend in parts', noPref: 'No preference', more: 'Search more specifically?', cta: 'View gifts', edit: 'Change your choices', vis: 'Shown on your page' },
};

const WIDTHS = (process.env.WIDTHS || '375,768,1280').split(',').map(Number);
for (const width of WIDTHS) {
  const desktop = width >= 1024;
  for (const locale of ['nl', 'en']) {
    const L = T[locale]; const tag = `${width}px ${locale}`;

    // ── UI-C03 + Addendum 4 + Addendum 3 (viewer) ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/gift/multi`, { waitUntil: 'networkidle' }); await page.getByTestId('gift-title').waitFor();
      const bar = page.locator(desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]');
      const self = bar.getByTestId('gift-cta-self'); const giveBtn = bar.getByTestId('gift-cta-give');
      ok((await self.innerText()).trim() === L.self && (await giveBtn.innerText()).trim() === L.give, `${tag} C03 labels "${L.self}" / "${L.give}"`);
      const sb = await self.boundingBox(); const gb = await giveBtn.boundingBox();
      ok(sb && gb && Math.abs(sb.y - gb.y) < 2 && sb.x < gb.x && gb.width >= sb.width - 1, `${tag} C03 side by side, self left`);
      const isWhite = (c) => /^(rgb\(255, 255, 255\)|lab\(100 0 0\)|oklch\(1 0 0\))$/.test(c);
      const giveBg = await rgb(page, `${desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]'} [data-testid=gift-cta-give]`);
      const selfBg = await rgb(page, `${desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]'} [data-testid=gift-cta-self]`);
      const giveColor = await rgb(page, `${desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]'} [data-testid=gift-cta-self]`, 'color');
      ok(!isWhite(giveBg) && isWhite(selfBg) && giveBg === giveColor, `${tag} C03 give solid red, self white with red text (${giveBg} / ${selfBg})`);
      ok((await self.getAttribute('data-checkout-href')).endsWith('/checkout/multi/personalise/self?amount=2500') && (await giveBtn.getAttribute('data-checkout-href')).endsWith('/checkout/multi/personalise/now?amount=2500'), `${tag} C03 both carry Gift + amount`);
      ok((await page.getByTestId('gift-chips').innerText()).includes(L.parts), `${tag} Addendum 4: "${L.parts}"`);
      ok(await page.locator('[data-testid=gift-for-who]').count() === 0, `${tag} C03 old single choice removed`);
      if (!desktop) {
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        ok(await page.getByTestId('gift-cta').isVisible(), `${tag} C03 bar stays sticky while scrolling`);
      }
      await self.click(); if (await page.getByTestId('pf-popup').waitFor({ timeout: 1500 }).then(() => true, () => false)) await page.getByTestId('pf-choose-editor').click(); // 24 Nov 2026 (#24): the popup only for a Surprise for several people
      ok(await bar.locator('[aria-busy=true]').count() === 1 || page.url().includes('/checkout/multi/'), `${tag} C03 first tap locks both buttons`);
      // #24 (24 Nov 2026): Zelf ontvangen on a Choice Gift goes straight to checkout (no popup, flow=none)
      await page.waitForURL(/\/checkout\/multi\/(personalise\/self|payment)/, { timeout: 15000 }).catch(() => {});
      ok(/\/checkout\/multi\/(personalise\/self\?amount=2500|payment)/.test(page.url()), `${tag} C03 "${L.self}" reaches the existing self checkout (${page.url().replace(APP, '')})`);
      await page.getByTestId('checkout-continue').waitFor({ timeout: 15000 }).catch(() => {});
      ok(await page.locator('#recipientName').count() === 0 && await page.locator('#personalMessage').count() === 0 && await page.getByTestId('reveal-preview-row').count() === 0, `${tag} C03 self path skips recipient, message and Reveal`);
      await page.goto(`${APP}/gift/none`, { waitUntil: 'networkidle' }); await page.getByTestId('gift-title').waitFor();
      ok(await page.locator(`${desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]'} [data-testid=gift-cta-self]`).getAttribute('aria-disabled') === 'true' && await page.locator(`${desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]'} [data-testid=gift-cta-give]`).getAttribute('aria-disabled') === 'true', `${tag} C03 no amount: both unusable`);
      await page.goto(`${APP}/gift/photos`, { waitUntil: 'networkidle' }); await page.getByTestId('gift-title').waitFor();
      await page.getByTestId('gift-photo-open').click();
      ok(await page.getByTestId('photo-viewer').isVisible() && (await page.getByTestId('photo-viewer-counter').innerText()).trim() === '1/3', `${tag} Addendum 3: viewer opens at 1/3`);
      await page.getByTestId('photo-viewer-next').click();
      ok((await page.getByTestId('photo-viewer-counter').innerText()).trim() === '2/3', `${tag} viewer next`);
      await page.keyboard.press('ArrowLeft');
      ok((await page.getByTestId('photo-viewer-counter').innerText()).trim() === '1/3', `${tag} viewer arrow key`);
      if (!desktop && ENGINE !== 'firefox') { // synthetic touch events need Chromium's touch emulation
        const box = await page.getByTestId('photo-viewer').boundingBox();
        await page.getByTestId('photo-viewer').dispatchEvent('touchstart', { touches: [{ identifier: 1, clientX: box.width * 0.8, clientY: 300 }], changedTouches: [{ identifier: 1, clientX: box.width * 0.8, clientY: 300 }] }).catch(() => {});
        await page.getByTestId('photo-viewer').dispatchEvent('touchend', { touches: [], changedTouches: [{ identifier: 1, clientX: box.width * 0.2, clientY: 300 }] }).catch(() => {});
        ok((await page.getByTestId('photo-viewer-counter').innerText()).trim() === '2/3', `${tag} viewer swipe`);
      }
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-viewer.png` });
      await page.getByTestId('photo-viewer-close').click();
      ok(await page.getByTestId('photo-viewer').count() === 0, `${tag} viewer closes`);
      ok(errs.length === 0, `${tag} C03 no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── Addendum 5: checkout continue keeps label + size, spinner, no double submit ──
    {
      const { ctx, page, state, errs } = await open({ width, locale, slowWrites: 1500 });
      await page.goto(`${APP}/checkout/multi/personalise/self?amount=2500`, { waitUntil: 'networkidle' });
      const btn = page.locator('[data-testid=checkout-continue]').filter({ visible: true }).first();
      await btn.waitFor({ timeout: 15000 });
      const label = (await btn.innerText()).trim(); const before = await btn.boundingBox();
      const writes0 = state.writes.length;
      await btn.click(); await page.waitForTimeout(150);
      const during = await btn.boundingBox();
      ok(await btn.getAttribute('data-loading') === 'true' && await btn.locator('[data-testid=button-spinner]').count() === 1, `${tag} Addendum 5: spinner while processing`);
      ok((await btn.innerText()).trim() === label && Math.abs(before.width - during.width) < 1 && Math.abs(before.height - during.height) < 1, `${tag} Addendum 5: same label and size`);
      await btn.click({ force: true }).catch(() => {}); await page.waitForTimeout(100);
      ok(state.writes.length - writes0 <= 1, `${tag} Addendum 5: no repeat submission (${state.writes.length - writes0})`);
      ok(errs.length === 0, `${tag} Addendum 5 no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── UI-C01 Discover ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/discover`, { waitUntil: 'networkidle' });
      await page.getByTestId('discover-cat-shops').waitFor({ timeout: 15000 });
      const tab = page.locator('[aria-label=Discover] a').first();
      // the design system caps every weight at 600 (globals.css); the tabs grow from 14px to 16px with a darker inactive colour
      ok(Number(await tab.evaluate((e) => getComputedStyle(e).fontWeight)) >= 600 && parseFloat(await tab.evaluate((e) => getComputedStyle(e).fontSize)) >= 16, `${tag} C01 tabs larger`);
      const muted = await Promise.all(['shops', 'eat_drink', 'experiences', 'services_care'].map((k) => rgb(page, `[data-testid=discover-cat-${k}]`)));
      ok(new Set(muted).size === 4 && !muted.includes('rgb(214, 40, 40)'), `${tag} C01 nothing selected: four muted tints ${muted.join(' ')}`);
      const want = { shops: 'rgb(214, 40, 40)', eat_drink: 'rgb(8, 123, 64)', services_care: 'rgb(8, 117, 181)' };
      for (const [k, c] of Object.entries(want)) {
        await page.getByTestId(`discover-cat-${k}`).click(); await page.waitForTimeout(250);
        ok((await rgb(page, `[data-testid=discover-cat-${k}]`)) === c && (await rgb(page, `[data-testid=discover-cat-${k}]`, 'color')) === 'rgb(255, 255, 255)', `${tag} C01 ${k} selected ${c}, white label`);
        const chip = page.locator('[data-testid^=active-chip-category-]').first();
        ok(await chip.count() === 1 && (await chip.evaluate((e) => getComputedStyle(e).backgroundColor)) !== 'rgb(255, 255, 255)', `${tag} C01 ${k} chip in category tint`);
        await page.getByTestId(`discover-cat-${k}`).click(); await page.waitForTimeout(200);
      }
      await page.getByTestId('discover-cat-experiences').click(); await page.waitForTimeout(250);
      ok((await rgb(page, '[data-testid=discover-cat-experiences]', 'backgroundImage')).includes('linear-gradient'), `${tag} C01 Ervaringen orange gradient`);
      ok((await rgb(page, '[data-testid=discover-cat-shops]')) !== 'rgb(214, 40, 40)', `${tag} C01 other tiles stay muted`);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-discover.png` });
      ok(await noH(page), `${tag} C01 no horizontal scroll`);
      ok(errs.length === 0, `${tag} C01 no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── UI-C02 Give Step 2 + Addendum 1 edit ──
    {
      const { ctx, page, errs } = await open({ width, locale, give: { momentKey: 'just_because' } });
      await page.goto(`${APP}/give/personalise`, { waitUntil: 'networkidle' });
      await page.getByTestId('give3-budget').waitFor({ timeout: 15000 });
      ok(await page.locator('[data-testid=give3-budget] [aria-pressed=true]').count() === 0, `${tag} C02 no budget preselected`);
      ok(await page.getByTestId('give1-preferences').count() === 0 && await page.getByTestId('give1-specific').count() === 0, `${tag} C02 before budget: only budget`);
      ok(await page.getByTestId('give3-show-results').isDisabled() && (await page.getByTestId('give3-show-results').innerText()).includes(L.cta), `${tag} C02 "${L.cta}" visible but disabled`);
      ok((await page.getByTestId('give3-budget-any').innerText()).includes(L.noPref), `${tag} C02 "${L.noPref}" chip`);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-c02a.png` });
      await page.getByTestId('give3-budget-any').click(); await page.waitForTimeout(500);
      ok(await page.getByTestId('give1-preferences').isVisible() && await page.locator('[data-testid^=give1-pref-]').count() === 8, `${tag} C02 Geen voorkeur reveals the 8 interests`);
      ok((await page.getByTestId('give1-more-toggle').innerText()).includes(L.more) && await page.getByTestId('give1-acc-who').count() === 0, `${tag} C02 one collapsed "${L.more}" row`);
      ok(await page.getByTestId('give1-selection').isVisible() && await page.getByTestId('give3-show-results').isEnabled(), `${tag} C02 summary + CTA enabled`);
      await page.getByTestId('give1-pref-food').click(); await page.getByTestId('give1-pref-relax').click();
      await page.getByTestId('give1-more-toggle').click(); await page.waitForTimeout(300);
      ok(await page.getByTestId('give1-acc-offer').count() === 1 && await page.getByTestId('give1-acc-who').count() === 0, `${tag} C02 advanced groups open on request (no "Met wie?", removed 26 Nov)`);
      await page.getByTestId('give3-budget-25_50').click(); await page.waitForTimeout(300);
      await page.reload({ waitUntil: 'networkidle' }); await page.getByTestId('give1-preferences').waitFor({ timeout: 15000 });
      ok(await page.getByTestId('give3-budget-25_50').getAttribute('aria-pressed') === 'true' && await page.getByTestId('give1-pref-food').getAttribute('aria-pressed') !== 'false', `${tag} C02 returning visitor keeps choices`);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-c02b.png`, fullPage: true });
      ok(await noH(page), `${tag} C02 no horizontal scroll`);
      // Addendum 1
      await page.goto(`${APP}/give/review`, { waitUntil: 'networkidle' });
      // no-match results: both "change" actions open the same editor (the normal results header link is tested in verify-give)
      const editLink = page.locator('[data-testid=give3-act-prefs], [data-testid=give3-edit], [data-testid=give3-edit-m]').filter({ visible: true }).first();
      await editLink.waitFor({ timeout: 15000 });
      ok((await editLink.getAttribute('href')) === '/give/edit' && (await page.getByTestId('give3-act-budget').getAttribute('href')) === '/give/edit', `${tag} A1 results actions open the editor`);
      await editLink.click(); await page.waitForURL(/\/give\/edit/, { timeout: 10000 }).catch(() => {});
      await page.getByTestId('give-edit').waitFor({ timeout: 15000 });
      ok(await page.getByTestId('give1-moment-just_because').getAttribute('aria-pressed') === 'true' && await page.getByTestId('give-edit-budget-25_50').getAttribute('aria-pressed') === 'true', `${tag} A1 saved choices preselected`);
      await page.getByTestId('give1-moment-holidays').click(); await page.waitForTimeout(300);
      ok(page.url().includes('/give/edit') && await page.getByTestId('give-edit-refine').count() === 1, `${tag} A1 changing occasion does not advance; refinements shown`);
      await page.getByTestId('give-edit-budget-100_plus').click();
      await page.getByTestId('give-edit-close').click(); await page.waitForURL(/\/give\/review/, { timeout: 10000 }).catch(() => {});
      const st1 = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give3-answers')).state);
      ok(page.url().includes('/give/review') && st1.momentKey === 'just_because' && st1.budget?.bandKey === '25_50', `${tag} A1 X restores previous choices`);
      await page.goto(`${APP}/give/edit`, { waitUntil: 'networkidle' }); await page.getByTestId('give-edit').waitFor();
      await page.getByTestId('give1-moment-birthday').click(); await page.getByTestId('give-edit-budget-up_to_25').click();
      await page.getByTestId('give-edit-apply').click(); await page.waitForURL(/\/give\/review/, { timeout: 10000 }).catch(() => {});
      const st2 = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give3-answers')).state);
      ok(page.url().includes('/give/review') && st2.momentKey === 'birthday' && st2.budget?.bandKey === 'up_to_25', `${tag} A1 "Toon cadeaus" applies and returns to results`);
      ok(errs.length === 0, `${tag} C02/A1 no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }

    // ── Addendum 2: menu visibility (business) ──
    {
      const menuState = { business_live: true, photo_count: 2, draft: null, in_review: null, changes_required: null, approved_waiting: null, published: { revision_number: 3, counts: { items: 5 } }, history: [], menu_visibility: 'both', can_choose_visibility: true };
      BIZ.locale = locale; // the business app follows the business account's own language
      const { ctx, page, state, errs } = await open({ width, locale, business: true, menuState });
      await page.goto(`${APP}/business/menu`, { waitUntil: 'networkidle' });
      await page.getByTestId('hub-visibility').waitFor({ timeout: 20000 }).catch(() => {});
      ok((await page.getByTestId('hub-visibility').innerText().catch(() => '')).includes(L.vis), `${tag} A2 "${L.vis}" card for a LIVE business with an approved menu`);
      ok(await page.getByTestId('hub-visibility-both').getAttribute('aria-checked') === 'true', `${tag} A2 default both`);
      await page.getByTestId('hub-visibility-photos').click(); await page.waitForTimeout(150);
      ok(await page.locator('[data-testid=hub-visibility-photos] svg.animate-spin').count() === 1, `${tag} A2 spinner while saving`);
      await page.waitForTimeout(900);
      const put = state.writes.find((w) => w.p.endsWith('/menu-visibility'));
      ok(put?.m === 'PUT' && put.body?.visibility === 'photos' && await page.getByTestId('hub-visibility-photos').getAttribute('aria-checked') === 'true', `${tag} A2 saves photos only`);
      await ctx.close();
      const r2 = await open({ width, locale, business: true, menuState: { ...menuState, published: null, can_choose_visibility: false } });
      await r2.page.goto(`${APP}/business/menu`, { waitUntil: 'networkidle' }); await r2.page.getByTestId('hub-photos').waitFor({ timeout: 20000 }).catch(() => {});
      ok(await r2.page.getByTestId('hub-visibility').count() === 0, `${tag} A2 hidden until the Structured Menu is approved`);
      ok(errs.length === 0 && r2.errs.length === 0, `${tag} A2 no page errors ${[...errs, ...r2.errs].slice(0, 2).join(' | ')}`);
      await r2.ctx.close();
    }
  }
}
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
