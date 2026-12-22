// Gift Page refinement V2 (client pack 25 Nov 2026), real browser, NL + EN, 390 + 1280 px. Every API call is answered inside the browser;
// nothing leaves localhost. Covers the acceptance scenarios that are visible on the Gift page:
//   page order; one Like (none in the header or on the photo) that toggles; four blocks closed by default, each opening on its own, the
//   page growing while card headers keep their size; Where to use = exactly the saved modes (single + combinations), the postcode check only
//   with delivery, reservation status; included items in order (hidden when empty); terms only from data; Menu & Prijzen carousel (reference
//   first with a red outline, original order without / with a deleted reference, hidden without photos, full-size viewer); t.w.v. only for
//   a verified €135 vs €115 (page + the shared rule used by cards / vouchers); Gift service €1,99 and total €116,99; the short ownership
//   line (30 Nov 2026, replaces the "samen genieten" hint); Choice vs Surprise wording; "Bekijk [zaak]" opens the Store Page; no horizontal scroll; no page errors.
//   APP=http://localhost:3100 node scripts/verify-giftpage-v2.mjs        (WIDTHS=320,390,1280 default; ENGINE / DEVICE supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';
import { worthCents, giftWorthCents } from '../src/lib/worthValue.js';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/giftpage-v2-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

// ── the shared t.w.v. rule (lib/worthValue.js: Gift page, lib/voucher/model.js previews / vouchers) ──
ok(worthCents({ referenceCents: 13500, priceCents: 11500 }) === 13500, 'rule: verified €135 vs €115 shown');
ok(worthCents({ referenceCents: 11500, priceCents: 11500 }) === null, 'rule: equal hidden');
ok(worthCents({ referenceCents: 11000, priceCents: 11500 }) === null, 'rule: lower hidden');
ok(worthCents({ referenceCents: null, priceCents: 11500 }) === null, 'rule: none hidden');
ok(giftWorthCents({ type: 'offer', price_cents: 11500, reference_value_cents: 13500, reference_value_verified_at: null }) === null, 'rule: unverified (business row) hidden');
ok(giftWorthCents({ type: 'offer', price_cents: 11500, reference_value_cents: 13500, reference_value_verified_at: '2026-11-01' }) === 13500, 'rule: verified business row shown');
ok(giftWorthCents({ type: 'value', price_cents: 5000, value_cents: 5000, reference_value_cents: 9000 }) === null, 'rule: Choice never prints a t.w.v.');

const IMG = ['/brand-pages/01/02_Verrassingsontbijt.webp', '/brand-pages/01/05_Culinaire_avond.webp', '/brand-pages/01/07_Picknick.webp', '/brand-pages/01/04_Bonbonworkshop.webp'];
const MENU = { formats: ['photos'], structured_menu: null, photo_menu: { total: 4, categories: [
  { name: 'Ontbijt', photos: [{ id: 'm-ontbijt', url: IMG[0], alt: '' }] },
  { name: 'Lunch', photos: [{ id: 'm-lunch', url: IMG[1], alt: '' }] },
  { name: 'Diner', photos: [{ id: 'm-diner', url: IMG[2], alt: '' }, { id: 'm-diner2', url: IMG[3], alt: '' }] },
] } };
const ORIGINAL = ['m-ontbijt', 'm-lunch', 'm-diner', 'm-diner2'];
const LOC = { id: 'loc-1', name: 'Loci Gifts', city: { name: 'Haarlem' }, active: true, availability_state: 'live', service_location: [] };
const HD = { available: true, delivery_days: ['friday'], delivery_windows: [{ start: '17:00', end: '19:00' }], min_notice_hours: 24, allergens_nl: null, allergens_en: null };
const COND = 'For 2 people. Reservation required.\n\nNiet inwisselbaar voor geld.';
const base = { status: 'published', availability_state: 'live', is_available: true, images: [], attributes: [], validity_days: 731, location: LOC, is_flexible_value: false, description_nl: 'Zeven kleine gangen gekozen door de chef.', description_en: 'Seven small courses chosen by the chef.' };
const SURPRISE = { ...base, id: 'sur', type: 'offer', title_nl: 'Chefs proefmenu voor twee', title_en: "Chef's tasting menu for two", price_cents: 11500, value_cents: null, reference_value_cents: 13500,
  offer_conditions_nl: COND, offer_conditions_en: COND, inclusions: ['7-gangen proefmenu', 'Bijpassende wijnen', 'Sfeervolle beleving'], usage_options: ['on_site', 'pickup', 'delivery'], together_eligible: 'yes', together_approved: true, menu_photo_id: 'm-diner', home_delivery: HD,
  // Admin Give classification (real shape of the live API); must NOT appear under "Alle voorwaarden"
  attributes: [{ id: 'grp-1', system_key: 'attrgrp_with_whom', label_nl: 'Met wie?', label_en: 'Who with?', icon_key: 'users', display_order: 1, attributes: [{ id: 'attr-1', system_key: 'attr_for_two', label_nl: 'Voor twee', label_en: 'For two', icon_key: null, display_order: 1 }] }] };
const GIFTS = {
  sur: SURPRISE,
  eq: { ...SURPRISE, id: 'eq', reference_value_cents: 11500, home_delivery: null },
  low: { ...SURPRISE, id: 'low', reference_value_cents: 11000, home_delivery: null },
  unv: { ...SURPRISE, id: 'unv', reference_value_cents: null, home_delivery: null },
  pick: { ...SURPRISE, id: 'pick', reference_value_cents: null, usage_options: ['pickup'], home_delivery: null, inclusions: [], together_eligible: 'no', together_approved: false, menu_photo_id: 'm-gone', offer_conditions_nl: 'For 1 person.', offer_conditions_en: 'For 1 person.' },
  combo: { ...SURPRISE, id: 'combo', usage_options: ['on_site', 'at_home'], home_delivery: null, menu_photo_id: null, offer_conditions_nl: 'For 2 people.', offer_conditions_en: 'For 2 people.' },
  notapproved: { ...SURPRISE, id: 'notapproved', home_delivery: null, together_eligible: 'yes', together_approved: false },
  nomenu: { ...SURPRISE, id: 'nomenu', home_delivery: null, location: { ...LOC, id: 'loc-2' } },
  // Fix round 25 Nov: reservation from the saved terms (live 3d049360 / 289050ef have no Maker prefix), business-default modes, multi-amount
  termsres: { ...SURPRISE, id: 'termsres', home_delivery: null, usage_options: null, business_usage_options: ['on_site', 'pickup'], offer_conditions_nl: 'Minimaal 3 dagen vooraf reserveren. Vegetarische optie op aanvraag.', offer_conditions_en: 'Reservation required at least 3 days ahead. Vegetarian option on request.' },
  nores: { ...SURPRISE, id: 'nores', home_delivery: null, usage_options: null, business_usage_options: null, offer_conditions_nl: 'Niet inwisselbaar voor geld.', offer_conditions_en: 'Not exchangeable for cash.' },
  negated: { ...SURPRISE, id: 'negated', home_delivery: null, usage_options: ['on_site'], offer_conditions_nl: 'Reserveren is niet nodig.', offer_conditions_en: 'No reservation needed.' },
  multi: { ...base, id: 'multi', type: 'value', title_nl: 'Cadeautegoed', title_en: 'Gift credit', price_cents: 2500, value_cents: 2500, reference_value_cents: null, is_flexible_value: true, enabled_value_cents: [2500, 5000, 7500, 10000], flexible_markup_cents: 0, inclusions: [], usage_options: null, offer_conditions_nl: null, offer_conditions_en: null },
  photos: { ...SURPRISE, id: 'photos', home_delivery: null, images: [IMG[0], IMG[1], IMG[2]] },
  choice: { ...base, id: 'choice', type: 'value', title_nl: '€50 Gift Voucher', title_en: '€50 Gift Voucher', price_cents: 5000, value_cents: 5000, reference_value_cents: null, inclusions: [], usage_options: null, together_eligible: 'unknown', offer_conditions_nl: 'Niet inwisselbaar voor geld.', offer_conditions_en: 'Not exchangeable for cash.', sibling_vouchers: [{ id: 'choice', value_cents: 5000, price_cents: 5000 }] },
  // Client 15 Dec 2026: a Value Gift shows the business cover after the voucher card, never its own uploaded photos.
  choicecover: { ...base, id: 'choicecover', type: 'value', price_cents: 5000, value_cents: 5000, reference_value_cents: null, inclusions: [], usage_options: null, images: [IMG[0], IMG[1]], location: { ...LOC, images: [IMG[2]] }, sibling_vouchers: [{ id: 'choicecover', value_cents: 5000, price_cents: 5000 }] },
  choicenocover: { ...base, id: 'choicenocover', type: 'value', price_cents: 5000, value_cents: 5000, reference_value_cents: null, inclusions: [], usage_options: null, images: [IMG[0], IMG[1]], location: { ...LOC, images: [] }, sibling_vouchers: [{ id: 'choicenocover', value_cents: 5000, price_cents: 5000 }] },
};

const T = {
  nl: { worth: 't.w.v. €135', persons: 'Voor 2 personen', typeS: 'Verrassing', typeC: 'Zelf kiezen', once: '1x gebruiken', parts: 'In delen te besteden', valid: '2 jaar geldig',
    deliveryTitle: 'Waar wil je laten bezorgen?', check: 'Controleer', inherit: 'In de zaak · Afhalen',
    where: 'Waar te gebruiken', modes3: 'In de zaak · Afhalen · Bezorging', pickup: 'Afhalen', combo: 'In de zaak · Aan huis', resReq: 'Reserveren verplicht', resNone: 'Geen reservering vereist',
    get: 'Dit krijg je', terms: 'Alle voorwaarden', termValid: 'Geldig: 2 jaar na aankoop.', termRes: 'Reserveren vereist.', termParts: 'in delen', menu: 'Menu & Prijzen', view: 'Bekijk Loci Gifts',
    strong: 'Jij beheert de Gift.', service: 'Gift service', total: 'Totaal te betalen' },
  en: { worth: 'Worth €135', persons: 'For 2 people', typeS: 'Surprise', typeC: 'Choice', once: 'Use once', parts: 'Spend in parts', valid: 'Valid 2 years',
    deliveryTitle: 'Where would you like it delivered?', check: 'Check', inherit: 'In store · Pickup',
    where: 'Where to use', modes3: 'In store · Pickup · Delivery', pickup: 'Pickup', combo: 'In store · At home', resReq: 'Booking required', resNone: 'No reservation required',
    get: 'What you get', terms: 'All terms', termValid: 'Valid for 2 years after purchase.', termRes: 'Reservation required.', termParts: 'in parts', menu: 'Menu & Prices', view: 'View Loci Gifts',
    strong: 'You manage the Gift.', service: 'Gift service', total: 'Total to pay' },
};

const browser = await engine.launch();
// V2.6 (22 Dec 2026): the booking rule shows once, as the heading of "Zo gebruik je jouw Gift" under the tiles, never on a tile
const guideHeading = async (page) => ((await page.locator('[data-testid=gift-panel-where] [data-testid=usage-heading]').count()) ? (await page.locator('[data-testid=gift-panel-where] [data-testid=usage-heading]').first().innerText()).trim() : null);
const tileRule = async (page) => page.locator('[data-testid=gift-mode] [data-testid=gift-reservation]').count();

async function open({ width, locale }) {
  const ctx = await browser.newContext(ctxOptions(width, width > 900 ? 900 : 844));
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname;
    const g = p.match(/^\/api\/lg\/gifts\/([a-z]+)$/);
    if (g && GIFTS[g[1]]) return json({ ...GIFTS[g[1]], home_delivery: GIFTS[g[1]].home_delivery ?? null });
    if (/^\/api\/lg\/gifts\/[a-z]+\/delivery-check$/.test(p)) return json({ delivery: true, eligible: url.searchParams.get('pc4') === '1017' });
    if (p === '/api/lg/locations/loc-1/menu') return json(MENU);
    if (p === '/api/lg/locations/loc-2/menu') return json({ formats: [], photo_menu: null, structured_menu: null });
    if (p === '/api/business/me') return json({ error: 'x' }, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const txt = async (page, sel) => flat(await page.locator(sel).first().innerText().catch(() => ''));
const go = async (page, id) => { await page.goto(`${APP}/gift/${id}`, { waitUntil: 'networkidle', timeout: 90000 }).catch(() => {}); /* a busy dev server can keep the network open */ await page.getByTestId('gift-title').waitFor({ timeout: 60000 }).catch(() => {}); };
const panelBtn = (page, id) => page.locator(id === 'terms' ? '[data-testid=gift-terms] button[aria-expanded]' : `[data-testid=gift-panel-${id}] button[aria-expanded]`).first();
const noH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

const WIDTHS = (process.env.WIDTHS || '320,390,1280').split(',').map(Number);
for (const width of WIDTHS) {
  const desktop = width >= 1024;
  for (const locale of ['nl', 'en']) {
    const L = T[locale]; const tag = `${width}px ${locale}`;
    const { ctx, page, errs } = await open({ width, locale });
    const bar = desktop ? '[data-testid=gift-cta-desktop]' : '[data-testid=gift-cta]';

    // ── Surprise: order, t.w.v., price block, one Like ──
    await go(page, 'sur');
    await page.getByTestId('gift-panel-menu').waitFor({ timeout: 10000 }).catch(() => {});
    const ids = [...(desktop ? [] : ['gift-hero']), 'gift-merchant', 'gift-title', 'gift-worth', 'gift-description', 'gift-price-box', 'gift-chips', 'gift-panel-included', 'gift-panel-where', 'gift-terms', 'gift-panel-menu', 'gift-view-place', ...(desktop ? ['gift-cta-desktop'] : [])];
    const ys = await page.evaluate((list) => list.map((id) => { const el = document.querySelector(`[data-testid=${id}]`); return el ? el.getBoundingClientRect().top + window.scrollY : -1; }), ids);
    ok(ys.every((y, i) => y >= 0 && (i === 0 || y > ys[i - 1])), `${tag} page order ${ids.map((id, i) => `${id}@${Math.round(ys[i])}`).join(' ')}`);
    ok(await txt(page, '[data-testid=gift-worth]') === L.worth, `${tag} t.w.v. "${L.worth}" for verified €135 vs €115`);
    const box = await txt(page, '[data-testid=gift-price-box]');
    // 30 Nov 2026: no repeated type label beside the price (the badge on the photo carries it); the one Like sits beside the title
    ok(box.includes('€115') && box.includes(L.persons) && !box.includes(L.typeS), `${tag} price block €115 · ${L.persons}, no repeated type (${box})`);
    ok((await txt(page, '[data-testid=gift-type-badge]')) === L.typeS, `${tag} type badge "${L.typeS}" on the photo`);
    ok(await page.locator('[data-testid=gift-like]').count() === 1 && await page.locator('[data-testid=gift-merchant-row] [data-testid=gift-like]').count() === 1, `${tag} exactly one Like, beside the title`);
    ok(await page.locator('header svg.lucide-heart').count() === 0 && await page.locator('[data-testid=gift-hero] svg.lucide-heart').count() === 0, `${tag} no header / photo heart`);
    ok(await page.locator('[aria-pressed]').filter({ has: page.locator('svg.lucide-heart') }).count() === 1, `${tag} one heart button on the page`);
    const like = page.getByTestId('gift-like');
    const before = await like.getAttribute('aria-pressed');
    // Liking a Gift opens the existing "voor wie / welke gelegenheid" sheet (review #10); "Gewoon opslaan" saves it
    await like.click();
    await page.getByTestId('fav-just-save').click({ timeout: 8000 });
    await page.getByTestId('fav-keep-browsing').click({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    ok(await like.getAttribute('aria-pressed') !== before, `${tag} Like toggles on`);
    await like.click(); await page.waitForTimeout(300);
    ok(await like.getAttribute('aria-pressed') === before, `${tag} Like toggles back`);
    const chips = await txt(page, '[data-testid=gift-chips]');
    ok(chips.includes(L.once) && chips.includes(L.valid) && await page.getByTestId('gift-fact').count() === 2, `${tag} chips "${L.once}" + "${L.valid}" (${chips})`);

    // ── four blocks closed by default; each opens on its own; headers keep their size; the page grows ──
    const panels = ['included', 'where', 'terms', 'menu'];
    ok(await page.locator('[data-testid$=-body], [data-testid=gift-terms-body]').count() === 0, `${tag} all blocks closed by default`);
    ok(await page.locator('[data-testid=gift-panel-where] [data-panel-sub]').innerText().then((s) => s.trim()) === L.modes3, `${tag} Where subtitle = saved modes "${L.modes3}"`);
    const headerSizes = () => page.$$eval('[data-info-panel-header]', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; }));
    const otherSizes = () => page.evaluate((sel) => ['gift-price-box', 'gift-chips'].map((id) => Math.round(document.querySelector(`[data-testid=${id}]`).getBoundingClientRect().height)).concat([...document.querySelectorAll(`${sel} [data-testid^=gift-cta-]`)].filter((e) => e.tagName === 'BUTTON').map((e) => Math.round(e.getBoundingClientRect().height))), bar);
    const sizes0 = await headerSizes(); const other0 = await otherSizes();
    const h0 = await page.evaluate(() => document.documentElement.scrollHeight);
    await panelBtn(page, 'terms').click();
    ok(await page.getByTestId('gift-terms-body').count() === 1 && await page.locator('#gift-panel-where-body, #gift-panel-included-body, #gift-panel-menu-body').count() === 0, `${tag} terms opens on its own`);
    await panelBtn(page, 'terms').click();
    ok(await page.getByTestId('gift-terms-body').count() === 0, `${tag} terms closes again`);
    for (const id of panels) await panelBtn(page, id).click();
    await page.waitForTimeout(300);
    ok(await page.locator('[data-testid=gift-panel-where-body], [data-testid=gift-panel-included-body], [data-testid=gift-terms-body], [data-testid=gift-panel-menu-body]').count() === 4, `${tag} all four open at once`);
    const sizes1 = await headerSizes(); const other1 = await otherSizes();
    ok(JSON.stringify(sizes0) === JSON.stringify(sizes1), `${tag} card headers identical collapsed vs expanded (${sizes0.join(',')} / ${sizes1.join(',')})`);
    ok(JSON.stringify(other0) === JSON.stringify(other1), `${tag} price block, chips and buttons keep their size (${other0} / ${other1})`);
    ok(await page.evaluate(() => document.documentElement.scrollHeight) > h0, `${tag} the page grows when blocks open`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-expanded.png`, fullPage: true });

    // Where to use: tiles, reservation, delivery check
    const modes = await page.locator('[data-testid=gift-mode]').evaluateAll((els) => els.map((e) => e.dataset.mode));
    ok(JSON.stringify(modes) === JSON.stringify(['on_site', 'pickup', 'delivery']), `${tag} exactly the saved modes (${modes})`);
    ok(await guideHeading(page) === L.resReq && await tileRule(page) === 0, `${tag} reservation status "${L.resReq}" once, in the guide`);
    ok(await page.getByTestId('gift-delivery').count() === 1, `${tag} postcode check with delivery`);
    const dlv = await txt(page, '[data-testid=gift-delivery]');
    ok(dlv.includes(L.deliveryTitle) && await page.getByTestId('gift-delivery-pc4').getAttribute('placeholder') === 'Postcode' && (await txt(page, '[data-testid=gift-delivery-submit]')) === L.check, `${tag} delivery block copy "${L.deliveryTitle}" / Postcode / "${L.check}" (${dlv})`);
    const pcBox = await page.getByTestId('gift-delivery-pc4').boundingBox(); const btnBox = await page.getByTestId('gift-delivery-submit').boundingBox();
    ok(pcBox && btnBox && Math.abs(pcBox.y - btnBox.y) < 4 && btnBox.x > pcBox.x, `${tag} postcode input and Controleer on one row`);
    await page.getByTestId('gift-delivery-pc4').fill('1018');
    await page.getByTestId('gift-delivery-submit').click();
    await page.waitForFunction(() => document.querySelector('[data-testid=gift-delivery-result]')?.dataset.state === 'outside', null, { timeout: 5000 }).catch(() => {});
    ok(await page.locator(`${bar} [data-testid=gift-cta-give]`).getAttribute('aria-disabled') === 'true', `${tag} outside the area: purchase waits`);
    await page.getByTestId('gift-delivery-pc4').fill('1017');
    await page.waitForFunction(() => document.querySelector('[data-testid=gift-delivery-result]')?.dataset.state === 'eligible', null, { timeout: 5000 }).catch(() => {});
    ok(await page.locator(`${bar} [data-testid=gift-cta-give]`).getAttribute('aria-disabled') !== 'true', `${tag} eligible postcode: purchase possible`);
    await panelBtn(page, 'where').click(); await panelBtn(page, 'where').click();
    ok(await page.getByTestId('gift-delivery-pc4').inputValue() === '1017', `${tag} reopening keeps the confirmed postcode`);

    // Included items in order; terms only from data
    const items = await page.locator('[data-testid=gift-included-item]').allInnerTexts();
    ok(JSON.stringify(items.map((s) => s.trim())) === JSON.stringify(SURPRISE.inclusions), `${tag} included items in saved order`);
    const terms = await txt(page, '[data-testid=gift-terms-body]');
    ok(terms.includes(L.termValid) && terms.includes(L.termRes) && terms.includes('Niet inwisselbaar voor geld.'), `${tag} terms: validity, reservation, saved extra term`);
    ok(!/For 2 people|servicekosten|service fees|Te gebruiken:|Use this Gift:/.test(terms), `${tag} terms: no invented or duplicated lines (${terms})`);
    ok(await page.locator('[data-testid=gift-terms-body] [data-testid=gift-attribute-groups], [data-testid=gift-terms-body] h3').count() === 0 && !/Met wie|Who with|Sfeer|Soort cadeau/.test(terms), `${tag} terms: no Give classification groups`);
    ok(await page.locator('[data-testid=gift-panel-menu] svg.lucide-utensils').count() === 1, `${tag} Menu & Prijzen icon = fork and knife (Utensils)`);

    // Menu carousel: reference first, red outline, rest in original order, names, full-size viewer
    const menuIds = await page.locator('[data-testid=gift-menu-photo]').evaluateAll((els) => els.map((e) => e.dataset.photoId));
    ok(JSON.stringify(menuIds) === JSON.stringify(['m-diner', 'm-ontbijt', 'm-lunch', 'm-diner2']), `${tag} reference first, others in original order (${menuIds})`);
    const first = page.locator('[data-testid=gift-menu-photo]').first();
    ok(await first.getAttribute('data-selected') === 'true' && /border-primary/.test(await first.getAttribute('class')) && await page.locator('[data-testid=gift-menu-photo][data-selected=true]').count() === 1, `${tag} only the reference has the red outline`);
    const names = (await page.locator('[data-testid=gift-menu-photo-name]').allInnerTexts()).map((s) => s.trim());
    ok(JSON.stringify(names) === JSON.stringify(['Diner', 'Ontbijt', 'Lunch', 'Diner']), `${tag} existing short names (${names})`);
    await page.locator('[data-testid=gift-menu-photo]').nth(1).click();
    ok(await page.getByTestId('photo-viewer').isVisible().catch(() => false) && (await txt(page, '[data-testid=photo-viewer-counter]')) === '2/4', `${tag} photo opens full size at 2/4`);
    await page.getByTestId('photo-viewer-close').click();

    // Purchase hint (30 Nov 2026: one short ownership line, also with Together approved), Gift service, total
    const selfHint = await txt(page, `${bar} [data-testid=gift-cta-self-hint]`);
    ok(selfHint === L.strong, `${tag} short ownership line "${L.strong}" (${selfHint})`);
    const st = await txt(page, `${bar} [data-testid=gift-service-total]`);
    ok(st.includes(L.service) && /1[,.]99/.test(st) && /116[,.]99/.test(st) && st.includes(L.total), `${tag} Gift service €1,99 + total €116,99 (${st})`);
    ok(await noH(page), `${tag} no horizontal scroll (expanded)`);
    ok(errs.length === 0, `${tag} surprise: no page errors ${errs.slice(0, 2).join(' | ')}`);

    // Tapping a purchase action before the postcode opens "Waar te gebruiken"
    await go(page, 'sur');
    await page.locator(`${bar} [data-testid=gift-cta-give]`).click({ force: true }); // aria-disabled until a postcode is checked; a tap still opens the postcode check
    await page.waitForTimeout(500);
    ok(page.url().endsWith('/gift/sur') && await page.getByTestId('gift-delivery').count() === 1, `${tag} purchase without postcode opens the postcode check`);

    // Together said "yes" by the business but not yet approved by Admin: the same short line
    await go(page, 'notapproved');
    const unapprovedHint = await txt(page, `${bar} [data-testid=gift-cta-self-hint]`);
    ok(unapprovedHint === L.strong, `${tag} Together not Admin-approved: short line (${unapprovedHint})`);

    // ── t.w.v. hidden: equal / lower / unverified, no blank space ──
    for (const id of ['eq', 'low', 'unv']) {
      await go(page, id);
      const gap = await page.evaluate(() => document.querySelector('[data-testid=gift-description]').getBoundingClientRect().top - document.querySelector('[data-testid=gift-title]').getBoundingClientRect().bottom);
      ok(await page.getByTestId('gift-worth').count() === 0 && gap < 12, `${tag} t.w.v. hidden for ${id} (gap ${Math.round(gap)}px)`);
    }

    // ── one mode, no reservation, no inclusions, deleted menu reference, Together not approved ──
    await go(page, 'pick');
    await page.getByTestId('gift-panel-menu').waitFor({ timeout: 10000 }).catch(() => {});
    ok(await page.locator('[data-testid=gift-panel-where] [data-panel-sub]').innerText().then((s) => s.trim()) === L.pickup, `${tag} single mode "${L.pickup}"`);
    await panelBtn(page, 'where').click();
    ok(await page.locator('[data-testid=gift-mode]').count() === 1 && await page.getByTestId('gift-delivery').count() === 0, `${tag} pickup only: one tile, no postcode check`);
    ok(await page.getByTestId('gift-reservation').count() === 0, `${tag} pickup only, no reservation: no reservation line`);
    // 1 Dec #1: without saved items "What you get" stays, built from the Gift's own content (person count + the description)
    await panelBtn(page, 'included').click();
    ok(await page.getByTestId('gift-included-item').count() === 0 && (await txt(page, '[data-testid=gift-what-you-get]')) === (locale === 'nl' ? 'Voor 1 persoon' : 'For 1 person')
      && (await txt(page, '[data-testid=gift-included-text]')) === (locale === 'nl' ? base.description_nl : base.description_en), `${tag} no included items: block shows the person count + description`);
    ok((await txt(page, '[data-testid=gift-persons]')) === (locale === 'nl' ? 'Voor 1 persoon' : 'For 1 person'), `${tag} person count 1`);
    await panelBtn(page, 'menu').click();
    const pickIds = await page.locator('[data-testid=gift-menu-photo]').evaluateAll((els) => els.map((e) => e.dataset.photoId));
    ok(JSON.stringify(pickIds) === JSON.stringify(ORIGINAL) && await page.locator('[data-testid=gift-menu-photo][data-selected=true]').count() === 0, `${tag} deleted reference: original order, no outline`);
    const plainHint = await txt(page, `${bar} [data-testid=gift-cta-self-hint]`);
    ok(plainHint === L.strong, `${tag} Together not approved: "${L.strong}" (${plainHint})`);

    // ── combination without delivery; no reference ──
    await go(page, 'combo');
    await page.getByTestId('gift-panel-menu').waitFor({ timeout: 10000 }).catch(() => {});
    ok(await page.locator('[data-testid=gift-panel-where] [data-panel-sub]').innerText().then((s) => s.trim()) === L.combo, `${tag} combination "${L.combo}"`);
    await panelBtn(page, 'where').click();
    ok(await page.getByTestId('gift-delivery').count() === 0 && await guideHeading(page) === null && await tileRule(page) === 0, `${tag} no delivery check; no booking needed, no rule repeated`);
    await panelBtn(page, 'menu').click();
    const comboIds = await page.locator('[data-testid=gift-menu-photo]').evaluateAll((els) => els.map((e) => e.dataset.photoId));
    ok(JSON.stringify(comboIds) === JSON.stringify(ORIGINAL), `${tag} no reference: original order`);

    // ── no menu photos: block hidden ──
    await go(page, 'nomenu');
    await page.waitForTimeout(600);
    ok(await page.getByTestId('gift-panel-menu').count() === 0, `${tag} no menu photos: Menu & Prijzen hidden`);

    // ── Choice ──
    await go(page, 'choice');
    const cchips = await txt(page, '[data-testid=gift-chips]');
    ok(cchips.includes(L.parts) && !cchips.includes(L.once), `${tag} Choice chip "${L.parts}"`);
    ok(!(await txt(page, '[data-testid=voucher-amount-fixed]')).includes(L.typeC) && (await txt(page, '[data-testid=gift-type-badge]')) === L.typeC && await page.locator('[data-testid=gift-merchant-row] [data-testid=gift-like]').count() === 1, `${tag} Choice: amount without repeated type, badge on the photo, Like on the row below the photo (V3)`);
    ok(await page.getByTestId('gift-worth').count() === 0 && await page.getByTestId('gift-persons').count() === 0, `${tag} Choice: no t.w.v., no person count`);
    await panelBtn(page, 'terms').click();
    const cterms = await txt(page, '[data-testid=gift-terms-body]');
    ok(cterms.toLowerCase().includes(L.termParts) && !cterms.includes(L.termRes) && cterms.includes(locale === 'nl' ? 'Niet inwisselbaar' : 'Not exchangeable'), `${tag} Choice terms: partial use, no reservation, saved term`);
    ok(await noH(page), `${tag} Choice: no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-choice.png`, fullPage: true });

    // ── Choice photos (client 15 Dec 2026): voucher card, then the business cover; no cover = the voucher card only ──
    await go(page, 'choicecover');
    await page.waitForTimeout(500);
    ok((await txt(page, '[data-testid=gift-photo-counter]')) === '1/2', `${tag} Choice with cover: voucher card + cover (1/2)`);
    const heroImgs = await page.getByTestId('gift-hero').evaluate((el) => [...el.querySelectorAll('img')].map((i) => i.getAttribute('src') ?? ''));
    ok(!heroImgs.some((src) => src.includes(encodeURIComponent(IMG[0]).slice(0, 40)) || src === IMG[0]), `${tag} Choice: own uploaded photos not shown`);
    await go(page, 'choicenocover');
    await page.waitForTimeout(500);
    ok(await page.getByTestId('gift-photo-counter').count() === 0, `${tag} Choice without cover: only the standard voucher card`);

    // ── reservation from the saved terms (no Maker prefix): "required", never "none" ──
    await go(page, 'termsres');
    ok(await page.locator('[data-testid=gift-panel-where] [data-panel-sub]').innerText().then((s) => s.trim()) === L.inherit, `${tag} no own modes: business preferences "${L.inherit}"`);
    await panelBtn(page, 'where').click();
    ok(await guideHeading(page) === L.resReq && await tileRule(page) === 0, `${tag} terms say reserve: "${L.resReq}" (guide)`);
    await panelBtn(page, 'terms').click();
    const rterms = await txt(page, '[data-testid=gift-terms-body]');
    ok((rterms.match(/reserv/gi) ?? []).length === 1, `${tag} terms: the saved reservation sentence once, no extra line (${rterms})`);
    await go(page, 'nores');
    ok(await page.locator('[data-testid=gift-panel-where] [data-panel-sub]').innerText().then((s) => s.trim()) === (locale === 'nl' ? 'In de zaak' : 'In store'), `${tag} no own modes, no preferences: service_location fallback`);
    await panelBtn(page, 'where').click();
    ok(await page.getByTestId('gift-reservation').count() === 0, `${tag} unknown reservation: no reservation line`);
    await go(page, 'negated');
    await panelBtn(page, 'where').click();
    ok(await page.getByTestId('gift-reservation').count() === 0, `${tag} "no reservation needed" in terms is not a requirement`);

    // ── multi-amount Choice: type only on the photo badge (30 Nov 2026), heading on one line ──
    await go(page, 'multi');
    ok(await page.locator('[data-testid=voucher-amounts] [data-testid=gift-price-type]').count() === 0 && (await txt(page, '[data-testid=gift-type-badge]')) === L.typeC, `${tag} multi-amount: type "${L.typeC}" only on the photo badge`);
    const hBox = await page.locator('[data-testid=voucher-amounts] h2').evaluate((e) => ({ h: e.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(e).lineHeight), over: e.scrollWidth - e.parentElement.clientWidth }));
    ok(hBox.h <= hBox.lh * 1.3 && hBox.over <= 0, `${tag} multi-amount: "Kies een bedrag" on one line, not under the type (${Math.round(hBox.h)}px, overflow ${hBox.over}px)`);
    ok(await noH(page), `${tag} multi-amount: no horizontal scroll`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-multi.png`, fullPage: false });

    // ── purchase labels fit; sticky bar height on a phone ──
    await go(page, 'combo');
    const clipped = await page.locator(`${bar} button[data-testid^=gift-cta-]`).evaluateAll((els) => els.filter((e) => [...e.querySelectorAll('span')].some((s) => s.scrollWidth > s.clientWidth + 1)).length);
    ok(clipped === 0, `${tag} purchase labels not cut off`);
    if (!desktop) {
      // the reported case: a 568 px high phone (iPhone SE 1st gen); before the fix the bar took ~220 px
      const vp = page.viewportSize();
      await page.setViewportSize({ width: vp.width, height: 568 }); await page.waitForTimeout(300);
      const barH = await page.getByTestId('gift-cta').evaluate((e) => Math.round(e.getBoundingClientRect().height));
      const barText = await txt(page, '[data-testid=gift-cta]');
      ok(barH <= 170 && barText.includes(L.strong) && barText.includes(L.total) && /[,.]99/.test(barText), `${tag} sticky purchase bar on a 568 px phone ${barH}px, all content kept`);
      await page.screenshot({ path: `${SHOTS}/${width}x568-${locale}-bar.png` });
      await page.setViewportSize(vp);
    }

    // ── hero swipe ──
    if (!desktop) {
      await go(page, 'photos');
      const counter = () => txt(page, '[data-testid=gift-photo-counter]');
      ok((await counter()) === '1/3', `${tag} gallery starts at 1/3`);
      const swipe = (from, to) => page.getByTestId('gift-hero').evaluate((el, [a, b]) => {
        const r = el.getBoundingClientRect(); const y = r.top + r.height / 2;
        const mk = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
        el.querySelector('[data-gallery]').dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(a)], changedTouches: [mk(a)] }));
        el.querySelector('[data-gallery]').dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(b)] }));
      }, [from, to]);
      await swipe(300, 80); await page.waitForTimeout(150);
      ok((await counter()) === '2/3', `${tag} swipe left -> 2/3`);
      await swipe(80, 300); await swipe(80, 300); await page.waitForTimeout(150);
      ok((await counter()) === '3/3', `${tag} swipe right twice -> 3/3 (wraps)`);
      ok(await page.getByTestId('photo-viewer').count() === 0, `${tag} a swipe does not open the viewer`);
    }

    // ── "Bekijk [zaak]" goes to the Store Page ──
    await go(page, 'combo');
    ok((await txt(page, '[data-testid=gift-view-place]')).includes(L.view), `${tag} "${L.view}"`);
    await page.screenshot({ path: `${SHOTS}/${width}-${locale}-collapsed.png`, fullPage: true });
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await page.getByTestId('gift-view-place').click();
    await page.waitForURL(/\/place\/loc-1/, { timeout: 15000 }).catch(() => {});
    ok(/\/place\/loc-1/.test(page.url()), `${tag} business link opens the Store Page (${page.url().replace(APP, '')})`);
    await ctx.close();
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
