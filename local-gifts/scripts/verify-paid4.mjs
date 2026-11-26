// The four client-approved tasks of 19-20 Nov 2026, in a real browser (every API call mocked in the browser; nothing leaves localhost):
//   #67 Give Step 3 match badge + "Why this gift fits" + preference badges (and the same explanation on Gift detail),
//   answer 10 Zaakvoorkeuren (19 preferences, 5 groups) + Account page, answer 6 "Ik doe mee" + self-gift texts,
//   answer 14 the recipient cancels a waiting delivery request.
//   APP=http://localhost:3100 node scripts/verify-paid4.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/paid4-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };

const o = (key, nl, en) => ({ key, label_nl: nl, label_en: en, icon_key: null });
const mom = (key, nl, en) => ({ key, code: key, label_nl: nl, label_en: en, icon_key: null, is_self: false, wishes: { primary: [], secondary: [] }, occasion_keys: [], refinement_keys: [] });
const TAX = {
  taxonomyVersion: '2026-11-20T00:00:00.000Z', moments: [mom('just_because', 'Zomaar', 'Just Because')], occasions: [],
  preferences: [{ ...o('all', 'Alles', 'Everything'), is_all: true }, { ...o('food', 'Eten & drinken', 'Food & Drink'), is_all: false }],
  goals: [], wish_categories: [], wishes: [], relationships: [], participant_options: [], refinement_groups: [], limits: { max_explicit_wishes: 5 },
  step2: { who: [o('for_two', 'Voor twee', 'For Two')], offer_groups: [{ ...o('A', 'Eten & drinken', 'Food & Drink'), offers: [o('dinner', 'Diner', 'Dinner')] }], cuisines: [], diets: [], environment: [], accessibility: [], facilities: [], services: [], interest_offer_groups: { food: ['A'] } },
};
const card = (id, title, match) => ({ gift_id: id, title_nl: title, title_en: title, price_cents: 4500, type: 'offer', image_url: null, business: { id: 'l1', name: 'Bistro Noor', city: { name: 'Haarlem' } }, category_id: 'c', category_ids: ['c'], distance_m: 850, rating_average: null, rating_count: 0, match_reasons: [], match });
// #67 FINAL V5 (24 Nov 2026): the server sends the selected record (D01 = Perfect, K01 = default, none = no block)
const PERFECT = { badge: 'perfect', rule_id: 'D01', reasons: [{ type: 'chip', key: 'food', label_nl: 'Eten & drinken', label_en: 'Food & Drinks' }, { type: 'chip', key: 'together', label_nl: 'Samen genieten', label_en: 'Enjoy Together' }], sentence: { nl: 'Heerlijk samen genieten van lekker eten.', en: 'Enjoy great food together.' } };
const FOUND = { badge: 'found', rule_id: 'K01', reasons: [{ type: 'chip', key: 'italian', label_nl: 'Italiaans', label_en: 'Italian' }], sentence: { nl: 'Met dit cadeau kun je genieten van de Italiaanse keuken.', en: 'You can use this gift for Italian cuisine.' } };
const NONE = { badge: 'found', rule_id: null, reasons: [], sentence: null };
const RESULTS = { overall_top3: [card('g-perfect', 'Diner voor twee', PERFECT), card('g-found', 'Lunch', FOUND), card('g-none', 'Koffie', NONE)], explore_more: [], top3_by_category: [], total_matches: 3, result_mode: 'match', relevance_level: 'subgoal', echo: {}, versions: {} };
const GIFT = { id: 'g-perfect', type: 'offer', status: 'published', availability_state: 'live', title_nl: 'Diner voor twee', title_en: 'Dinner for two', price_cents: 4500, validity_days: 730, images: [], inclusions: [], location: { id: 'l1', name: 'Bistro Noor', city: { name: 'Haarlem' } } };
const PREF_GROUPS = (sel = new Set()) => ({ available: true, groups: [
  ['location', 'Locatie & kenmerken', 'Location & Features', [['accessibility.wheelchair', 'Rolstoelvriendelijk', 'Wheelchair Accessible'], ['environment.water', 'Aan het water', 'Waterfront'], ['environment.beach', 'Aan het strand', 'Beachfront'], ['environment.city_centre', 'Centrum', 'Central Location'], ['facility.terrace', 'Terras', 'Outdoor Seating']]],
  ['setting', 'Omgeving', 'Setting', [['environment.nature', 'In de natuur', 'Natural Setting'], ['environment.indoors', 'Binnen', 'Indoor'], ['environment.outdoors', 'Buiten', 'Outdoor']]],
  ['accessibility', 'Toegankelijkheid', 'Accessibility', [['accessibility.accessible_toilet', 'Aangepast toilet', 'Accessible Toilet'], ['accessibility.low_sensory', 'Prikkelarme omgeving', 'Low-Stimulation Environment'], ['accessibility.visually_impaired', 'Geschikt voor bezoekers met een visuele beperking', 'Suitable for Visually Impaired Visitors']]],
  ['amenities', 'Voorzieningen', 'Amenities', [['facility.parking', 'Parkeergelegenheid', 'Parking Available'], ['facility.child_friendly', 'Kindvriendelijk', 'Child-Friendly'], ['facility.private_room', 'Privéruimte', 'Private Space'], ['facility.groups', 'Geschikt voor groepen', 'Suitable for Groups']]],
  ['fulfilment', 'Uitvoering', 'Fulfilment Options', [['service.on_site', 'In de zaak', 'At the Business'], ['service.pickup', 'Afhalen', 'Pickup'], ['service.delivery', 'Bezorgen', 'Delivery'], ['service.at_home', 'Aan huis', "At the Customer's Location"]]],
].map(([key, nl, en, opts]) => ({ key, label_nl: nl, label_en: en, total: opts.length, selected_count: opts.filter(([k]) => sel.has(k)).length, options: opts.map(([k, n, e]) => ({ key: k, label_nl: n, label_en: e, selected: sel.has(k) })) })) });
const inFuture = (min) => new Date(Date.now() + min * 60000).toISOString();

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', business = false, give = null }) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const st = { writes: [], prefs: new Set(['facility.terrace']), delivery: 'requested', intent: null };
  await ctx.addInitScript(({ l, s, biz, g }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (biz) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
    if (g && !sessionStorage.getItem('lg-give3-answers')) sessionStorage.setItem('lg-give3-answers', JSON.stringify({ state: g, version: 0 }));
  }, { l: locale, s: SESSION, biz: business, g: give });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    let body = null; try { body = req.postDataJSON(); } catch { body = null; }
    if (m !== 'GET') st.writes.push({ m, p, body });
    if (p === '/api/lg/give/taxonomy3') return json(TAX);
    if (p === '/api/lg/give/match3') return json(RESULTS);
    if (p === '/api/lg/gifts/g-perfect') return json(GIFT);
    const w = p.match(/^\/api\/lg\/gifts\/g-where-(none|home|both|store)$/);
    if (w) return json({ ...GIFT, id: `g-where-${w[1]}`, location: { ...GIFT.location, service_location: { none: [], home: ['at_home'], both: ['at_business', 'at_home'], store: ['at_business'] }[w[1]] } });
    if (p === '/api/business/me') return business ? json({ ...BIZ, locale }) : json({ error: 'x' }, 401);
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Bistro Noor', city: 'Haarlem', active: true }]);
    if (p === '/api/business/locations/loc-1/preferences') {
      if (m === 'PUT') st.prefs = new Set(body.preferences);
      return json(PREF_GROUPS(st.prefs));
    }
    if (p === '/api/lg/reveal/tok/delivery/cancel') {
      if (st.delivery !== 'requested') return json({ error: 'contact_business', message: 'x', phone: '0201234567' }, 409);
      st.delivery = 'cancelled'; return json({ request: { id: 'req-1', status: 'cancelled' } });
    }
    if (p === '/api/lg/reveal/tok/delivery') {
      const events = [{ status: 'requested', from: null, actor: 'recipient', at: inFuture(-5) }, ...(st.delivery === 'cancelled' ? [{ status: 'cancelled', from: 'requested', actor: 'recipient', at: inFuture(0) }] : st.delivery === 'confirmed' ? [{ status: 'confirmed', from: 'requested', actor: 'business', at: inFuture(0) }] : [])];
      return json({ delivery: { recipient_pc4: '1017', snapshot: {}, business: { name: 'Bistro Noor', phone: '0201234567' }, gift_state: 'valid', intake: { open: true }, can_request: st.delivery === 'cancelled', moments: [{ date: '2026-11-27', windows: [{ start: '17:00', end: '19:00' }] }],
        request: { id: 'req-1', reference: 'LG-12345', status: st.delivery, preferred_date: '2026-11-27', window_start: '17:00', window_end: '19:00', expires_at: inFuture(10), full_postcode: '1017 CJ', house_number: '1', street: 'Kerkstraat', city: 'Amsterdam', events }, server_now: new Date().toISOString() } });
    }
    if (p === '/api/lg/reveal/tok/teaser') return json({ status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: 'Geniet!', video_message_url: null, occasion: 'Birthday', occasion_reveal: null, opened: true, locale });
    if (p === '/api/lg/reveal/tok') return json({ status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: 'Geniet!', video_message_url: null, occasion: 'Birthday', occasion_reveal: null, opened: true, type: 'offer', value_cents: null, balance_cents: null, expires_at: '2028-11-11T22:59:59Z', location: { name: 'Bistro Noor', city: { name: 'Haarlem' } }, gift: { title_nl: 'Diner', title_en: 'Dinner' }, locale, gift_id_public: 'LG-T', gift_code: 'ABCD-EFGH', qr_code_base64: null, sender_view: false });
    if (p === '/api/lg/occasions') return json({ default_key: null, occasions: [], categories: [] });
    if (p === '/api/lg/checkout/intent' && m === 'POST') { st.intent = { intent_id: 'int-1', status: 'open', gift_id: body?.gift_id, is_gift: false, delivery_mode: 'now', amount_cents: 4500, gift_amount_cents: 4500, service_fee_cents: 0, video_fee_cents: 0, payment_fee_cents: 0, locale, card_enabled: true, card_copy: null }; return json(st.intent, 201); }
    if (p === '/api/lg/checkout/intent/int-1') { if (m === 'PATCH') { const { gift_id: _g, ...rest } = body ?? {}; st.intent = { ...st.intent, ...rest }; } return json(st.intent); }
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}
const lastPatch = (st) => st.writes.filter((w) => w.m === 'PATCH').at(-1)?.body ?? {};
const waitFor = async (page, fn, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await page.waitForTimeout(100); } return false; };

for (const locale of ['nl', 'en']) {
  // ── #67 match badges ──
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;
    const { ctx, page, errs } = await open({ width, locale, give: { momentKey: 'just_because', budget: { minCents: 2501, maxCents: 5000, bandKey: '25_50' }, preferenceKeys: ['food'] } });
    await page.goto(`${APP}/give/review`, { waitUntil: "networkidle" });
    const cards = page.locator('[data-gift-id]');
    await page.locator('[data-gift-id=g-perfect]').first().waitFor({ timeout: 20000 });
    const c1 = page.locator('[data-gift-id=g-perfect]').first(); const c2 = page.locator('[data-gift-id=g-found]').first(); const c3 = page.locator('[data-gift-id=g-none]').first();
    ok(await c1.getByTestId('give3-match-badge').getAttribute('data-badge') === 'perfect' && (await c1.getByTestId('give3-match-badge').innerText()).includes(locale === 'nl' ? 'Perfecte match' : 'Perfect match'), `${tag} Perfect match badge`);
    ok(await c2.getByTestId('give3-match-badge').getAttribute('data-badge') === 'found' && (await c2.getByTestId('give3-match-badge').innerText()).includes(locale === 'nl' ? 'Voor jou gevonden' : 'Found for you'), `${tag} Found for you badge`);
    ok(await c1.getByTestId('give3-match-badge').count() === 1 && await c1.getByTestId('give3-best-badge').count() === 0, `${tag} exactly one badge on the image`);
    const bb = await c1.getByTestId('give3-match-badge').boundingBox(); const cb = await c1.boundingBox();
    ok(bb.x - cb.x < 24 && bb.y - cb.y < 24, `${tag} badge top-left`);
    ok((await c1.getByTestId('give3-why-sentence').innerText()) === (locale === 'nl' ? PERFECT.sentence.nl : PERFECT.sentence.en), `${tag} two-reason sentence`);
    ok((await c1.getByTestId('give3-reason-badge').allInnerTexts()).map((x) => x.trim()).join('|') === (locale === 'nl' ? 'Eten & drinken|Samen genieten' : 'Food & Drinks|Enjoy Together'), `${tag} V5 D01: two chips in the record's order`);
    ok((await c1.getByTestId('give3-card-why').innerText()).includes(locale === 'nl' ? 'Waarom dit cadeau past' : 'Why this Gift fits'), `${tag} V5 title`);
    ok(await c2.getByTestId('give3-reason-badge').count() === 1 && (await c2.getByTestId('give3-why-sentence').innerText()) === (locale === 'nl' ? FOUND.sentence.nl : FOUND.sentence.en), `${tag} V5 K01: exact sentence + one chip`);
    ok(await c3.getByTestId('give3-card-why').count() === 0, `${tag} no reason -> section hidden`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/give-results-${width}-${locale}.png`, fullPage: true });
    await c1.getByTestId('give3-card-link').click();
    await page.getByTestId('gift-title').waitFor({ timeout: 15000 });
    ok((await page.getByTestId('gift-give-match').innerText()).includes(locale === 'nl' ? PERFECT.sentence.nl : PERFECT.sentence.en), `${tag} Gift detail shows the same explanation`);
    ok(errs.length === 0, `${tag} give: no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
    if (width !== 390) continue;
    void cards;
  }

  // ── answer 10: Zaakvoorkeuren + Account ──
  {
    const { ctx, page, st, errs } = await open({ locale, business: true });
    await page.goto(`${APP}/business/more`, { waitUntil: 'networkidle' });
    const prefLink = page.locator('a[href="/business/more/business-preferences"]');
    await prefLink.first().waitFor({ timeout: 20000 });
    ok(await page.locator('a[href="/business/more/account"]').count() === 1, `${locale} Meer › Account opens the account page`);
    await prefLink.first().click();
    await page.getByTestId('prefs-group-location').waitFor({ timeout: 15000 });
    ok(await page.locator('[data-testid^=prefs-group-]').count() === 5, `${locale} five groups`);
    ok(await page.locator('[data-testid^=pref-]').count() === 0, `${locale} groups collapsed by default`);
    ok((await page.getByTestId('prefs-count-location').innerText()) === '1/5', `${locale} selected/total per group (saved choice)`);
    for (const g of ['location', 'setting', 'accessibility', 'amenities', 'fulfilment']) await page.getByTestId(`prefs-toggle-${g}`).click();
    ok(await page.locator('input[data-testid^=pref-]').count() === 19, `${locale} 19 preferences`);
    const labels = await page.locator('[data-testid=prefs-group-fulfilment] label').allInnerTexts();
    ok(locale === 'nl' ? labels.join('|') === 'In de zaak|Afhalen|Bezorgen|Aan huis' : labels.join('|') === "At the Business|Pickup|Delivery|At the Customer's Location", `${locale} approved labels (${labels.join('|')})`);
    ok(await page.getByTestId('prefs-save').isDisabled(), `${locale} Save disabled without changes`);
    await page.locator('label').filter({ has: page.getByTestId('pref-environment.water') }).click();
    await page.locator('label').filter({ has: page.getByTestId('pref-service.on_site') }).click();
    await page.locator('label').filter({ has: page.getByTestId('pref-service.pickup') }).click();
    ok((await page.getByTestId('prefs-count-fulfilment').innerText()) === '2/4' && (await page.getByTestId('prefs-count-location').innerText()) === '2/5', `${locale} counts follow the choice`);
    await page.getByTestId('prefs-save').click(); await page.waitForTimeout(800);
    const put = st.writes.find((w) => w.m === 'PUT');
    ok(put && [...put.body.preferences].sort().join() === ['environment.water', 'facility.terrace', 'service.on_site', 'service.pickup'].sort().join(), `${locale} one Save sends the whole choice (${put?.body?.preferences})`);
    await page.screenshot({ path: `${SHOTS}/prefs-${locale}.png`, fullPage: true });
    await page.goto(`${APP}/business/more/account`, { waitUntil: 'networkidle' });
    await page.getByTestId('account-email').waitFor({ timeout: 15000 });
    ok((await page.getByTestId('account-email').innerText()).includes('owner@test.invalid') && await page.locator('input[type=password]').count() === 1, `${locale} Account: email + password change`);
    ok(errs.length === 0, `${locale} business: no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  // ── answer 6: "Ik doe mee" and the self texts ──
  {
    const { ctx, page, st, errs } = await open({ locale });
    await page.goto(`${APP}/checkout/g-perfect/personalise/now`, { waitUntil: 'networkidle' });
    await page.locator('#recipientName').waitFor({ timeout: 20000 });
    await page.locator('#recipientName').fill('Lisa'); await page.locator('#recipientEmail').fill('l@test.invalid'); await page.locator('#recipientEmailConfirm').fill('l@test.invalid');
    await page.locator('[data-testid=checkout-continue]:visible').first().click();
    await page.getByTestId('giver-joins').waitFor({ timeout: 10000 });
    ok(!(await page.getByTestId('giver-joins-toggle').isChecked()), `${locale} Ik doe mee off by default`);
    await page.getByTestId('card-other').click().catch(() => {});
    const before = await page.getByTestId('card-other-option').count().catch(() => 0);
    await page.keyboard.press('Escape'); await page.locator('[data-testid=card-other-sheet]').click({ position: { x: 5, y: 5 } }).catch(() => {});
    await page.getByTestId('giver-joins-toggle').check();
    ok(await waitFor(page, () => /^LG-J0[1-6]$/.test(lastPatch(st).card_copy?.set_id ?? '') && lastPatch(st).card_copy?.giver_joins === true), `${locale} ticking "Ik doe mee" picks a giver-joins text (${lastPatch(st).card_copy?.set_id})`);
    await page.getByTestId('card-other').click();
    const after = await page.getByTestId('card-other-option').count();
    ok(after >= before + 6, `${locale} the six giver-joins texts are offered only when ticked (${before} -> ${after})`);
    await page.locator('[data-testid=card-other-sheet]').click({ position: { x: 5, y: 5 } }).catch(() => {});
    await page.getByTestId('giver-joins-toggle').uncheck();
    ok(await waitFor(page, () => !/^LG-J/.test(lastPatch(st).card_copy?.set_id ?? '') && lastPatch(st).card_copy?.giver_joins === false), `${locale} unticking removes the together text (${lastPatch(st).card_copy?.set_id})`);
    ok(errs.length === 0, `${locale} joins: no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
    const s = await open({ locale });
    await s.page.goto(`${APP}/checkout/g-perfect/personalise/self`, { waitUntil: 'networkidle' });
    await s.page.getByTestId('self-text-choice').waitFor({ timeout: 20000 });
    ok(await s.page.locator('[data-testid^=self-text-LG-S]').count() === 3 && await s.page.getByTestId('self-text-LG-S01').isChecked(), `${locale} self: three approved texts, S01 by default`);
    await s.page.getByTestId('self-text-LG-S02').check();
    await s.page.locator('[data-testid=checkout-continue]:visible').first().click();
    ok(await waitFor(s.page, () => lastPatch(s.st).card_copy?.set_id === 'LG-S02'), `${locale} self: the chosen text is saved (${lastPatch(s.st).card_copy?.set_id})`);
    await s.page.screenshot({ path: `${SHOTS}/self-texts-${locale}.png`, fullPage: true });
    await s.ctx.close();
  }

  // ── answer 14: recipient cancels a waiting delivery request ──
  {
    const { ctx, page, st, errs } = await open({ locale });
    await page.goto(`${APP}/gifts/reveal/tok`, { waitUntil: 'networkidle' });
    const cancel = page.getByTestId('delivery-cancel');
    await cancel.waitFor({ timeout: 20000 }).catch(() => {});
    ok(await cancel.count() === 1, `${locale} waiting request: cancel offered`);
    await cancel.click();
    ok(st.writes.filter((w) => w.p.endsWith('/delivery/cancel')).length === 0 && await page.getByTestId('delivery-cancel-confirm').count() === 1, `${locale} cancel asks to confirm`);
    await page.getByTestId('delivery-cancel-yes').click(); await page.waitForTimeout(1200);
    ok(st.writes.some((w) => w.p.endsWith('/delivery/cancel') && w.body?.request_id === 'req-1'), `${locale} cancel sent for this request`);
    const state = await page.getByTestId('delivery-state').innerText().catch(() => '');
    ok(/geannuleerd|cancelled/i.test(state) && /blijft geldig|stays valid/i.test(state), `${locale} cancelled, Gift stays valid (${state.replace(/\n/g, ' / ')})`);
    ok(await page.getByTestId('delivery-request-cta').count() === 1, `${locale} a new request can be made`);
    await page.screenshot({ path: `${SHOTS}/delivery-cancelled-${locale}.png`, fullPage: true });
    ok(errs.length === 0, `${locale} delivery: no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
    const c = await open({ locale }); c.st.delivery = 'confirmed';
    await c.page.goto(`${APP}/gifts/reveal/tok`, { waitUntil: 'networkidle' });
    await c.page.getByTestId('delivery-state').waitFor({ timeout: 20000 }).catch(() => {});
    ok(await c.page.getByTestId('delivery-cancel').count() === 0 && (await c.page.getByTestId('delivery-after-accept').innerText()).length > 10, `${locale} accepted: no cancel, contact the restaurant`);
    await c.ctx.close();
  }
}

// ── answer 16: "Waar te gebruiken?" only what the business really offers; never pickup / reservations ──
for (const locale of ['nl', 'en']) {
  const { ctx, page, errs } = await open({ locale });
  // Gift Page V2 (25 Nov 2026): the modes are listed in the "Waar te gebruiken" block's subtitle (no longer a fact tile)
  const want = locale === 'nl' ? { none: 'In de zaak', store: 'In de zaak', home: 'Aan huis', both: 'In de zaak · Aan huis' } : { none: 'In store', store: 'In store', home: 'At home', both: 'In store · At home' };
  for (const [k, label] of Object.entries(want)) {
    await page.goto(`${APP}/gift/g-where-${k}`, { waitUntil: 'networkidle' });
    await page.getByTestId('gift-title').waitFor({ timeout: 20000 });
    const facts = [await page.locator('[data-testid=gift-panel-where] [data-panel-sub]').innerText()];
    ok(facts.map((x) => x.trim()).includes(label), `${locale} where-to-use (${k}): "${label}" (${facts.join(' | ')})`);
    const body = await page.locator('main').innerText();
    ok(!/afhalen|pickup|reserveren|make a reservation/i.test(body), `${locale} (${k}): no pickup / reservation feature shown`);
  }
  ok(errs.length === 0, `${locale} gift facts: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
