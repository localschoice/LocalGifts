// Surprise Maker V2 (#33, client 24-25 Nov 2026) + the Gift Page V2 maker inputs, real browser, NL + EN, 375 / 390 / 1280 px (live business)
// and 320 / 390 px during onboarding (no second header, tracker on "Beoordeling" at step 3, "Stap 3 van 6", store-page block, joint submit).
// 25 Nov fix round: photo thumbnail row (main photo label, "+" upload, drag / keyboard reorder, link), included items with drag handles,
// "Naam van de Gift", "Geavanceerde instellingen", "Bekijk je Gift", step 3 included list + price pill + an icon per fact + "1 persoon".
// 26 Nov 2026: "Toon waarde op de cadeaubon" / "Show value on voucher" on step 1 (unchecked by default, saved, step 3 card follows it).
// Built on the 24 Nov corrections harness (same in-browser mocks). Original header of that harness:
// Client corrections 24 Nov 2026, real browser, NL + EN, phone + desktop:
//   #24       the card front = Title / Main message / Supporting text / Sender, each editable; the Reveal shows exactly that front and the
//             text above the card is no longer fixed occasion copy.
//   #54       the personalised Gift Reveal can be played on the Review & Pay page before payment.
//   #34 / #40 Gift Maker step 2 offers only the usage options switched on in Business Preferences; the choice is saved; the consumer
//             Gift page shows exactly the ticked options (pickup included).
// Production build on :3100 (APP); every API call is answered in the browser; nothing leaves localhost.
//   APP=http://localhost:3100 node scripts/verify-24nov-corrections.mjs
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/33-maker-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const V11 = JSON.parse(readFileSync(new URL('../../../../CLient /Nov 13/LocalGifts_Gift_Reveal_V11_TEKSTEN_EN_PREVIEW/04_DATA/occasions_nl_en.json', import.meta.url), 'utf8'));
const map = { overline: 'overline', headlineBlack: 'headline_black', headlineAccent: 'headline_accent', previewLabel: 'preview_label', previewText: 'preview_text' };
const OCC = V11.occasions.map((o, i) => {
  const copy = {}; for (const loc of ['nl', 'en']) { copy[loc] = { icon_alt: o.i18n[loc].name }; for (const [a, b] of Object.entries(map)) copy[loc][b] = o.i18n[loc][a]; }
  return { key: o.key, value: o.key === 'occasion.general' ? 'Any occasion' : o.i18n.en.name, label_nl: o.i18n.nl.name, label_en: o.i18n.en.name, category_key: o.categoryKey, icon_asset: o.iconAsset.split('/').pop(), icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: i < 7 && i > 0 ? i : null, is_default: o.key === 'occasion.general', copy };
});
const UNIVERSAL = OCC.find((o) => o.is_default);
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const BIZ = { role: 'owner', permissions: 'all', partnerId: 'p1', locale: 'nl', onboarding_status: 'live', onboarding_live_celebrated: true, locked_fields: { location: [], gift: [] } };
// a first-time business on the First Gift step (GET /api/business/me shape, business.auth controller)
const BIZ_ONBOARDING = { ...BIZ, onboarding_status: 'draft', onboarding_live_celebrated: false, onboarding_readiness: { business_complete: true, gift_complete: false, gift_count: 0, gift_id: null, payout_complete: false }, store_preview_available: true };
const GIFT = (usage) => ({ id: 'g-100', type: 'offer', status: 'published', availability_state: 'live', is_available: true, title_nl: 'Ontbijt voor twee', title_en: 'Breakfast for two', description_nl: 'Samen ontbijten.', description_en: 'Breakfast together.', price_cents: 10000, value_cents: null, reference_value_cents: 10000, is_flexible_value: false, validity_days: 730, images: [], inclusions: [], usage_options: usage, location: { id: 'loc-1', name: 'Cafe Flow', city: { name: 'Haarlem' }, active: true, service_location: [] } });
const PREFS = (on) => ({ available: true, groups: [{ key: 'fulfilment', label_nl: 'Uitvoering', label_en: 'Fulfilment Options', total: 4, options: [['on_site', 'In de zaak', 'At the Business'], ['pickup', 'Afhalen', 'Pickup'], ['delivery', 'Bezorgen', 'Delivery'], ['at_home', 'Aan huis', "At the Customer's Location"]].map(([k, nl, en]) => ({ key: `service.${k}`, label_nl: nl, label_en: en, selected: on.includes(k) })) }] });

const browser = await chromium.launch();
async function open({ width, locale, business = false, usage = null, prefsOn = [], onboarding = false }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 844 } });
  const st = { patches: [], posts: [], intent: null };
  await ctx.addInitScript(({ l, s, biz }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg_business_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    if (biz) localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
  }, { l: locale, s: SESSION, biz: business });
  const priced = (i) => ({ ...i, service_fee_cents: 199, video_fee_cents: i.video_message_url ? 99 : 0, amount_cents: 10000 + 199 + (i.video_message_url ? 99 : 0), gift_amount_cents: 10000, payment_fee_cents: 0 });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' && business ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    if (m !== 'GET' && process.env.DEBUG) console.log('WRITE', m, p);
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
    if (p === '/api/business/me') return business ? json({ ...(onboarding ? BIZ_ONBOARDING : BIZ), locale }) : json({ error: 'not_a_business' }, 401);
    if (p === '/api/business/locations/loc-1/lg/gifts/image' && m === 'POST') { st.uploads = (st.uploads ?? 0) + 1; return json({ url: `/gifts.jpg?upload=${st.uploads}` }); }
    if (p === '/api/business/locations') return json([{ id: 'loc-1', name: 'Cafe Flow', city: 'Haarlem', active: true }]);
    if (p === '/api/business/locations/loc-1/preferences') return json(PREFS(prefsOn));
    if (p === '/api/business/locations/loc-1/menu-photos') return json({ photos: [{ id: '11111111-1111-4111-8111-111111111111', category: 'Ontbijt', url: '/gifts.jpg' }, { id: '22222222-2222-4222-8222-222222222222', category: 'Diner', url: '/gifts.jpg' }] });
    if (p === '/api/business/locations/loc-1/lg/gifts' && m === 'POST') { st.posts.push(body); return json({ id: 'new-1', status: 'draft', ...body }, 201); }
    if (p.startsWith('/api/business/locations/loc-1/lg/gifts/new-1') && m === 'PATCH') { st.patches.push(body); return json({ id: 'new-1', status: 'draft', ...body }); }
    // edit flow: a saved Surprise with "Toon waarde op de cadeaubon" on (GET gift shape, business.lg.controller getGift)
    if (p === '/api/business/locations/loc-1/lg/gifts/g-edit') return json({ id: 'g-edit', location_id: 'loc-1', type: 'offer', status: 'draft', title_nl: 'Diner', title_en: 'Diner', description_nl: 'Drie gangen.', description_en: 'Drie gangen.', price_cents: 7900, value_cents: null, reference_value_cents: 9500, reference_value_verified_at: null, offer_conditions_nl: 'For 2 people.', offer_conditions_en: 'For 2 people.', validity_days: 731, image_url: '/gifts.jpg', images: ['/gifts.jpg'], inclusions: [], show_value_on_voucher: true, menu_photo_id: null, usage_options: ['on_site'], redeemed_count: 0, revenue_cents: 0, review_request: null, pending_change: null });
    if (p === '/api/categories') return json([]);
    if (p === '/api/lg/gifts/g-100') return json(GIFT(usage));
    if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: OCC, categories: [] });
    if (p === '/api/lg/checkout/intent' && m === 'POST') { st.intent = priced({ intent_id: 'int-1', status: 'open', gift_id: 'g-100', is_gift: !!body.is_gift, delivery_mode: 'now', locale, card_enabled: true, card_style: 'classic' }); return json(st.intent, 201); }
    if (p === '/api/lg/checkout/intent/int-1') {
      if (m === 'PATCH') { st.patches.push(body); const { gift_id: _g, ...rest } = body; st.intent = priced({ ...st.intent, ...rest }); } // eslint-disable-line no-unused-vars
      return json(st.intent);
    }
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    return json([]);
  });
  const page = await ctx.newPage(); page.setDefaultNavigationTimeout(120000); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}

// Gebruik & Contact V2.6 (18 Dec 2026): step 2 starts with no usage method ticked and asks "Is vooraf contact nodig?" instead of the
// reservation question; tick "In de zaak" and answer "No" so the existing flow can continue.
const answerUsage = async (page) => {
  await page.getByTestId('usage-loading').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  if (!(await page.getByTestId('usage-on_site').isChecked())) await page.getByTestId('usage-on_site').check();
  const r = page.getByTestId('usage-rule-none');
  if (await r.count() && !(await r.isChecked())) await r.locator('xpath=..').click();
};
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const L = {
  nl: { showValue: 'Toon waarde op de cadeaubon', name: 'Naam van de Gift', advanced: 'Geavanceerde instellingen', previewCta: 'Bekijk je Gift', mainPhoto: 'Hoofdfoto', dragHint: "Sleep om de volgorde te wijzigen. Max. 5 foto's.", includedLabel: 'Inbegrepen', oneP: '1 persoon', review: 'Beoordeling', reviewIntro: 'Zo ziet de klant jouw Gift.', step36: 'Stap 3 van 6', step33: 'Stap 3 van 3', back: 'Terug', submit: 'Verstuur voor beoordeling', joint: 'Je zaak en eerste Gift worden samen ingediend.', saved: 'Je eerste Gift is opgeslagen.', store: 'Bekijk je zaakpagina', choice: 'Zelf kiezen', surprise: 'Verrassing', title: 'Jouw Verrassing', recipient: 'Wat krijgt de ontvanger?', included: 'Inbegrepen items', photos: "Foto's van je cadeau", price: 'Prijs en waarde', menu: 'Menureferentie', none: 'Geen voorkeur', usage: 'Gebruiksdetails', people: 'Voor hoeveel personen is deze Verrassing?', one: '1 persoon', three: '3 personen', reservation: 'Is reserveren nodig?', valid24: '24 maanden geldig', valid36: '36 maanden geldig', months24: '24 maanden', edit: 'Aanpassen' },
  en: { showValue: 'Show value on voucher', name: 'Name of the gift', advanced: 'Advanced settings', previewCta: 'Preview your Gift', mainPhoto: 'Main photo', dragHint: 'Drag to change the order. Max. 5 photos.', includedLabel: 'Included', oneP: '1 person', review: 'Review', reviewIntro: 'This is how customers see your Gift.', step36: 'Step 3 of 6', step33: 'Step 3 of 3', back: 'Back', submit: 'Submit for review', joint: 'Your business and first Gift will be submitted together.', saved: 'Your first Gift has been saved.', store: 'Preview your Store Page', choice: 'Choice', surprise: 'Surprise', title: 'Your Surprise', recipient: 'What does the recipient get?', included: 'Included items', photos: 'Photos of your Gift', price: 'Price and value', menu: 'Menu reference', none: 'No preference', usage: 'Usage details', people: 'For how many people is this Surprise?', one: '1 person', three: '3 people', reservation: 'Is a reservation required?', valid24: 'Valid for 24 months', valid36: 'Valid for 36 months', months24: '24 months', edit: 'Edit' },
};
const FRESH = { state: { type: 'offer', details: { name: 'Diner voor twee', shortDescription: 'Een heerlijk driegangendiner.', sellingPrice: 79, referenceValue: 95, imageUrl: '/gifts.jpg', inclusions: ['Welkomstdrankje', 'Driegangendiner'] }, rules: {}, editingGiftId: null, editingGiftStatus: null, editingPendingChangeId: null, savedPayload: null, baseline: null }, version: 0 };

for (const locale of ['nl', 'en']) {
  const T = L[locale];
  for (const width of [375, 390, 1280]) {
    const tag = `${locale} ${width}px`;
    if (process.env.DEBUG) console.log('run', tag);
    const { ctx, page, st, errs } = await open({ width, locale, business: true, prefsOn: ['on_site', 'pickup', 'delivery'] });
    await page.addInitScript((seed) => sessionStorage.getItem('lg-gift-wizard-draft') || sessionStorage.setItem('lg-gift-wizard-draft', JSON.stringify(seed)), FRESH);

    // ── Step 1 ──
    await page.goto(`${APP}/business/gifts/create/details`, { waitUntil: 'networkidle' });
    await page.getByTestId('details-title').waitFor({ timeout: 20000 });
    ok((await text(page, '[data-testid=details-title]')) === T.title, `${tag} step 1 title "${T.title}"`);
    const body1 = await text(page, 'main, body');
    ok(body1.includes(T.recipient) && body1.includes(T.included) && body1.includes(T.photos) && body1.includes(T.price), `${tag} step 1 mockup sections`);
    ok(!/icon list|What's included \(|Wat is inbegrepen/i.test(body1), `${tag} no English leftover label and no dead "Wat is inbegrepen" field`);
    ok(await page.locator('input[name=whatIsIncluded]').count() === 0, `${tag} the unsaved free-text field is gone`);
    const items = () => page.locator('[data-testid=included-item] input').evaluateAll((els) => els.map((e) => e.value));
    ok(JSON.stringify(await items()) === JSON.stringify(['Welkomstdrankje', 'Driegangendiner']), `${tag} included items listed in order`);
    await page.getByTestId('included-add').click();
    await page.locator('[data-testid=included-item] input').last().fill('Dessert');
    const upBtn = page.locator('[data-testid=included-item]').nth(2).getByRole('button', { name: locale === 'nl' ? 'Omhoog' : 'Move up' });
    await upBtn.focus(); await page.keyboard.press('Enter');
    ok(JSON.stringify(await items()) === JSON.stringify(['Welkomstdrankje', 'Dessert', 'Driegangendiner']), `${tag} add + keyboard reorder (${await items()})`);
    ok(await page.locator('[data-testid=included-drag]').count() === 3, `${tag} every included item has a drag handle`);
    // drag "Driegangendiner" by its handle to the top, then back to the bottom
    const dragTo = async (fromIdx, toIdx) => {
      const h = await page.locator('[data-testid=included-drag]').nth(fromIdx).boundingBox();
      const target = await page.locator('[data-testid=included-item]').nth(toIdx).boundingBox();
      await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
      // a little past the target row, in small steps, so the reorder animation can follow (slow dev server)
      const ty = toIdx < fromIdx ? target.y - 12 : target.y + target.height + 12;
      for (let k = 1; k <= 30; k += 1) { await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2 + ((ty - (h.y + h.height / 2)) * k) / 30); await page.waitForTimeout(40); }
      // Reorder swaps one neighbour per drag event: keep the pointer moving a little at the target, like a hand does
      for (let k = 0; k < 8; k += 1) { await page.mouse.move(h.x + h.width / 2 + (k % 2), ty + (k % 2 ? 2 : -2)); await page.waitForTimeout(60); }
      await page.mouse.up(); await page.waitForTimeout(500);
    };
    await dragTo(2, 0);
    ok(JSON.stringify(await items()) === JSON.stringify(['Driegangendiner', 'Welkomstdrankje', 'Dessert']), `${tag} drag an included item to the top (${await items()})`);
    await dragTo(0, 2);
    ok(JSON.stringify(await items()) === JSON.stringify(['Welkomstdrankje', 'Dessert', 'Driegangendiner']), `${tag} drag it back to the bottom (${await items()})`);
    await page.locator('[data-testid=included-item]').first().getByTestId('included-remove').click();
    ok(JSON.stringify(await items()) === JSON.stringify(['Dessert', 'Driegangendiner']), `${tag} remove`);
    // type tiles (mockup: Zelf kiezen / Verrassing), name label
    ok(body1.includes(T.choice) && body1.includes(T.surprise) && await page.locator('button[aria-pressed=true]', { hasText: T.surprise }).count() === 1, `${tag} type tiles, ${T.surprise} selected`);
    ok(body1.includes(T.name), `${tag} label "${T.name}"`);
    // photos: one thumbnail row, main photo label on the first, "+" uploads, a link can be pasted, drag / keyboard reorder, remove
    const photoSrcs = () => page.locator('[data-testid=maker-photo] img').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
    ok(JSON.stringify(await photoSrcs()) === JSON.stringify(['/gifts.jpg']) && (await text(page, '[data-testid=maker-photo-main-label]')) === T.mainPhoto, `${tag} photo row with "${T.mainPhoto}" on the first`);
    ok((await text(page, '[data-testid=details-photos]')).includes(T.dragHint), `${tag} photo hint "${T.dragHint}"`);
    await page.getByTestId('maker-photo-input').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=maker-photo]').length === 2, null, { timeout: 8000 }).catch(() => {});
    await page.getByTestId('maker-photo-link-open').click();
    await page.getByTestId('maker-photo-link').fill('/gifts.jpg?link=1');
    await page.getByTestId('maker-photo-link-add').click();
    ok(JSON.stringify(await photoSrcs()) === JSON.stringify(['/gifts.jpg', '/gifts.jpg?upload=1', '/gifts.jpg?link=1']), `${tag} "+" upload and pasted link add photos (${await photoSrcs()})`);
    const ph0 = await page.locator('[data-testid=maker-photo]').nth(2).boundingBox();
    const ph1 = await page.locator('[data-testid=maker-photo]').nth(0).boundingBox();
    await page.mouse.move(ph0.x + ph0.width / 2, ph0.y + ph0.height / 2); await page.mouse.down();
    for (let k = 1; k <= 14; k += 1) { await page.mouse.move(ph0.x + ph0.width / 2 + ((ph1.x + 6 - (ph0.x + ph0.width / 2)) * k) / 14, ph0.y + ph0.height / 2); await page.waitForTimeout(16); }
    await page.mouse.up(); await page.waitForTimeout(400);
    ok((await photoSrcs())[0] === '/gifts.jpg?link=1', `${tag} drag a photo to the front makes it the main photo (${await photoSrcs()})`);
    const right = page.locator('[data-testid=maker-photo]').nth(0).getByTestId('maker-photo-right');
    await right.focus(); await page.keyboard.press('Enter');
    ok(JSON.stringify(await photoSrcs()) === JSON.stringify(['/gifts.jpg', '/gifts.jpg?link=1', '/gifts.jpg?upload=1']), `${tag} keyboard "move right" (${await photoSrcs()})`);
    await page.locator('[data-testid=maker-photo]').nth(2).getByTestId('maker-photo-remove').click();
    ok(JSON.stringify(await photoSrcs()) === JSON.stringify(['/gifts.jpg', '/gifts.jpg?link=1']), `${tag} remove a photo (${await photoSrcs()})`);
    const pv = await page.getByTestId('details-price-value').evaluate((el) => { const [a, b] = el.querySelectorAll('input'); const r1 = a.getBoundingClientRect(); const r2 = b.getBoundingClientRect(); return { sameRow: Math.abs(r1.top - r2.top) < 2, sideBySide: r2.left > r1.right }; });
    ok(pv.sameRow && pv.sideBySide, `${tag} selling price and regular value side by side`);
    ok((await text(page, '[data-testid=menu-reference]')).includes(T.menu) && await page.getByTestId('menu-ref-none').getAttribute('aria-checked') === 'true', `${tag} menu reference offered, "${T.none}" by default`);
    await page.getByTestId('menu-ref-22222222-2222-4222-8222-222222222222').click();
    ok(await page.getByTestId('menu-ref-22222222-2222-4222-8222-222222222222').getAttribute('aria-checked') === 'true', `${tag} pick the Diner menu photo`);
    // "Toon waarde op de cadeaubon": unchecked by default; ticked here at 390 / 1280 px, left off at 375 px
    const showValue = width !== 375;
    const sv = page.getByTestId('details-show-value-input');
    ok((await text(page, '[data-testid=details-show-value]')).includes(T.showValue), `${tag} checkbox "${T.showValue}"`);
    ok(await sv.count() === 1 && !(await sv.isChecked()), `${tag} show-value unchecked by default`);
    if (showValue) { await sv.check(); ok(await sv.isChecked(), `${tag} show-value can be ticked`); }
    const svBox = await page.getByTestId('details-show-value').evaluate((el) => { const r = el.getBoundingClientRect(); return { right: r.right, iw: innerWidth, sw: document.documentElement.scrollWidth }; });
    ok(svBox.right <= svBox.iw + 0.5 && svBox.sw <= svBox.iw + 1, `${tag} show-value row fits (${JSON.stringify(svBox)})`);
    if (width === 390 || width === 1280) await page.getByTestId('details-show-value').screenshot({ path: `${SHOTS}/show-value-${locale}-${width}.png` });
    if (width === 390) await page.screenshot({ path: `${SHOTS}/step1-${locale}.png`, fullPage: true });
    await page.getByRole('button', { name: locale === 'nl' ? /Volgende stap/ : /Next step/ }).click();
    await page.waitForURL(/\/rules/, { timeout: 15000 }).catch(() => {});

    // ── Step 2 ──
    await page.getByTestId('rules-title').waitFor({ timeout: 15000 });
    ok((await text(page, '[data-testid=rules-title]')) === T.usage, `${tag} step 2 title "${T.usage}"`);
    ok((await text(page, '[data-testid=rules-people]')).includes(T.people) && (await text(page, '[data-testid=rules-people-chip]')) === T.one, `${tag} people question, new Surprise defaults to ${T.one}`);
    await page.locator('[data-testid=rules-people] button').nth(1).click(); await page.locator('[data-testid=rules-people] button').nth(1).click();
    ok((await text(page, '[data-testid=rules-people-chip]')) === T.three, `${tag} chip follows the stepper (${T.three})`);
    // V2.6: the reservation question became "Is vooraf contact nodig?" in the usage section (verify-usage-contact-business.mjs covers it)
    ok(await page.locator('[data-testid=rules-reservation]').count() === 0, `${tag} old reservation question replaced`);
    await answerUsage(page);
    ok((await text(page, '[data-testid=rules-validity-text]')) === T.valid24, `${tag} validity card "${T.valid24}"`);
    ok(await page.getByText(locale === 'nl' ? 'Gedeeltelijk gebruiken' : 'Partial redemption').count() === 0, `${tag} no partial-redemption row on a Surprise`);
    ok((await text(page, '[data-testid=rules-preview]')).includes(T.previewCta), `${tag} step 2 button "${T.previewCta}"`);
    ok((await text(page, '#rules-additional-section > button')).includes(T.advanced), `${tag} "${T.advanced}"`);
    const btn = await page.getByTestId('rules-preview').evaluate((el) => { const r = el.getBoundingClientRect(); return { right: r.right, iw: window.innerWidth, sw: document.documentElement.scrollWidth }; });
    ok(btn.right <= btn.iw + 0.5 && btn.sw <= btn.iw + 1, `${tag} preview button fully on screen (${JSON.stringify(btn)})`);
    await page.locator('#rules-additional-section > button').click();
    await page.getByTestId('rules-validity-period').click();
    await page.getByRole('option', { name: locale === 'nl' ? '36 maanden' : '36 months' }).click();
    ok((await text(page, '[data-testid=rules-validity-text]')) === T.valid36, `${tag} validity period choice updates the card`);
    await page.getByTestId('rules-validity-period').click();
    await page.getByRole('option', { name: locale === 'nl' ? /24 maanden/ : /24 months/ }).click();
    ok(await page.getByPlaceholder(locale === 'nl' ? 'Alleen indien van toepassing, bijv. specifieke dagen.' : 'Only if applicable, e.g. specific days.').count() === 1, `${tag} terms row with the mockup placeholder`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/step2-${locale}.png`, fullPage: true });
    await page.getByTestId('rules-preview').click();
    await page.waitForURL(/\/preview/, { timeout: 30000 }).catch(() => {});
    if (!page.url().includes('/preview')) await page.screenshot({ path: `${SHOTS}/stuck-step2-${locale}-${width}.png`, fullPage: true });

    // ── Step 3 ──
    await page.getByTestId('preview-validity').waitFor({ timeout: 60000 });
    ok((await text(page, '[data-testid=preview-validity]')) === T.months24, `${tag} preview validity "${T.months24}" (no "undefined")`);
    ok(!(await text(page, 'body')).includes('undefined'), `${tag} no "undefined" anywhere on the preview`);
    ok(await page.getByTestId('maker-edit').count() === 1 && (await text(page, '[data-testid=maker-edit]')).includes(T.edit), `${tag} "${T.edit}" next to submit`);
    ok((await text(page, '[data-testid=preview-included]')) === `${T.includedLabel} Dessert Driegangendiner`, `${tag} step 3 lists the included items (${await text(page, '[data-testid=preview-included]')})`);
    ok(/rounded-full/.test(await page.getByTestId('preview-price').getAttribute('class')), `${tag} price as a pill`);
    const facts = await page.getByTestId('preview-facts').evaluate((el) => [...el.children].map((c) => ({ icon: !!c.querySelector('svg'), text: c.innerText.replace(/\s+/g, ' ') })));
    ok(facts.length === 6 && facts.every((f) => f.icon), `${tag} 6 facts, each with an icon (${facts.length})`);
    ok(facts[0].text.includes(T.three), `${tag} "Voor" shows ${T.three} (${facts[0].text})`);
    ok((await text(page, '[data-testid=preview-title]')) !== T.review && (await text(page, '[data-testid=preview-step]')) === T.step33 && await page.locator('header h1').count() === 1, `${tag} live business: normal header, "${T.step33}"`);
    // the step 3 card prints the t.w.v. (€95 > €79) only with the checkbox on
    const ref = await page.getByTestId('voucher-front-reference').allInnerTexts();
    ok(showValue ? (ref.length === 1 && /95/.test(ref[0])) : ref.length === 0, `${tag} step 3 card t.w.v. ${showValue ? 'shown' : 'hidden'} (${JSON.stringify(ref)})`);
    await page.locator('.lg-card').first().screenshot({ path: `${SHOTS}/step3-card-${locale}-${width}-${showValue ? 'on' : 'off'}.png` });
    if (width === 390) await page.screenshot({ path: `${SHOTS}/step3-${locale}.png`, fullPage: true });
    await page.getByTestId('maker-draft').click();
    await page.waitForTimeout(1500);
    const saved = [...st.posts, ...st.patches].at(-1) ?? {};
    ok(saved.menu_photo_id === '22222222-2222-4222-8222-222222222222', `${tag} menu reference saved (${saved.menu_photo_id})`);
    ok(saved.show_value_on_voucher === showValue, `${tag} show_value_on_voucher saved as ${showValue} (${saved.show_value_on_voucher})`);
    ok(JSON.stringify(saved.inclusions) === JSON.stringify(['Dessert', 'Driegangendiner']), `${tag} included items saved in order (${JSON.stringify(saved.inclusions)})`);
    ok(saved.image_url === '/gifts.jpg' && JSON.stringify(saved.images) === JSON.stringify(['/gifts.jpg', '/gifts.jpg?link=1']), `${tag} photos saved in order, first = main (${saved.image_url} ${JSON.stringify(saved.images)})`);
    ok(/^For 3 people\./.test(saved.offer_conditions_nl ?? saved.offer_conditions_en ?? ''), `${tag} person count saved (${saved.offer_conditions_nl})`);
    ok(saved.validity_days === 731 || saved.validity_days === '731', `${tag} 24 months saved as 731 days (${saved.validity_days})`);
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}

// During onboarding (a first-time business, status draft): the onboarding header is the only header, the maker's own steps follow it
for (const locale of ['nl', 'en']) {
  const T = L[locale];
  for (const width of [320, 390]) {
    const tag = `onboarding ${locale} ${width}px`;
    const { ctx, page, st, errs } = await open({ width, locale, business: true, onboarding: true, prefsOn: ['on_site'] });
    await page.addInitScript((seed) => sessionStorage.getItem('lg-gift-wizard-draft') || sessionStorage.setItem('lg-gift-wizard-draft', JSON.stringify(seed)), FRESH);
    await page.goto(`${APP}/business/gifts/create/details`, { waitUntil: 'networkidle' });
    await page.getByTestId('details-title').waitFor({ timeout: 30000 });
    const noSecondHeader = async () => (await page.locator('header h1').count()) === 0 && (await page.getByText(locale === 'nl' ? 'Cadeau maken' : 'Create a Gift', { exact: true }).count()) === 0;
    ok(await noSecondHeader(), `${tag} step 1 has no second "Cadeau maken" header`);
    ok(await page.getByRole('navigation', { name: /onboarding/i }).count() === 1 || await page.locator('nav ol li').count() === 6, `${tag} the 6-step onboarding tracker is shown`);
    // the NL/EN switch and the logo do not overlap (was at 320 px)
    const lap = await page.evaluate(() => {
      const logo = document.querySelector('[data-logo=business]')?.getBoundingClientRect();
      const toggle = [...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'EN')?.parentElement?.getBoundingClientRect();
      return logo && toggle ? { gap: logo.left - toggle.right, sw: document.documentElement.scrollWidth, iw: innerWidth } : null;
    });
    ok(lap && lap.gap >= 2 && lap.sw <= lap.iw + 1, `${tag} NL/EN switch clear of the logo (${JSON.stringify(lap)})`);
    ok(await page.getByTestId('details-show-value-input').count() === 1 && !(await page.getByTestId('details-show-value-input').isChecked()), `${tag} "${T.showValue}" offered, unchecked`);
    if (width === 320) await page.getByTestId('details-show-value').screenshot({ path: `${SHOTS}/show-value-${locale}-320.png` });
    await page.getByRole('button', { name: locale === 'nl' ? /Volgende stap/ : /Next step/ }).click();
    await page.getByTestId('rules-title').waitFor({ timeout: 30000 });
    ok(await noSecondHeader(), `${tag} step 2 has no second header`);
    ok(await page.getByRole('button', { name: T.back, exact: true }).isVisible(), `${tag} step 2 "${T.back}" with its label`);
    await answerUsage(page);
    await page.getByTestId('rules-preview').click();
    await page.getByTestId('preview-title').waitFor({ timeout: 30000 });
    await page.waitForTimeout(2200); // tracker intro animation
    ok(await noSecondHeader(), `${tag} step 3 has no second header`);
    ok((await text(page, '[data-testid=preview-title]')) === T.review && (await text(page, 'main, body')).includes(T.reviewIntro), `${tag} step 3 "${T.review}" + "${T.reviewIntro}"`);
    ok((await text(page, '[data-testid=preview-step]')) === T.step36, `${tag} "${T.step36}"`);
    const trk = await page.locator('nav ol > li').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    ok(trk.length === 6 && !/\b2\b/.test(trk[1]) && /\b3\b/.test(trk[2]), `${tag} tracker: First Gift done, Review current (${JSON.stringify(trk)})`);
    const facts = await page.getByTestId('preview-facts').evaluate((el) => [...el.children].map((c) => c.innerText.replace(/\s+/g, ' ')));
    ok(facts[0].includes(T.oneP) && !/1 (personen|people)/.test(facts[0]), `${tag} singular "${T.oneP}" (${facts[0]})`);
    ok((await text(page, '[data-testid=preview-included]')).startsWith(T.includedLabel), `${tag} included list on step 3`);
    await page.getByTestId('store-preview-block').waitFor({ timeout: 10000 }).catch(() => {});
    const block = await text(page, '[data-testid=store-preview-block]');
    ok(block.includes(T.saved) && await page.getByTestId('store-preview-cta').count() === 1, `${tag} "${T.saved}" + store page preview link (${block.slice(0, 60)})`);
    ok((await text(page, '[data-testid=maker-save]')).includes(T.submit) && (await text(page, 'body')).includes(T.joint), `${tag} footer "${T.submit}" + "${T.joint}"`);
    ok(await page.getByTestId('maker-edit').count() === 0 && await page.getByRole('button', { name: T.edit }).count() === 1, `${tag} "${T.edit}" next to submit`);
    const draft = st.posts.at(-1) ?? {};
    ok(JSON.stringify(draft.inclusions) === JSON.stringify(['Welkomstdrankje', 'Driegangendiner']) && draft.image_url === '/gifts.jpg', `${tag} first Gift saved as a draft on arrival (${JSON.stringify(draft.inclusions)})`);
    const geo = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    ok(geo.sw <= geo.iw + 1, `${tag} no sideways scroll (${JSON.stringify(geo)})`);
    const fit = await page.getByTestId('maker-save').evaluate((el) => { const r = el.getBoundingClientRect(); return { right: Math.round(r.right), h: Math.round(r.height), iw: innerWidth, clipped: el.scrollWidth > el.clientWidth + 1 }; });
    ok(fit.right <= fit.iw && fit.h >= 44 && !fit.clipped, `${tag} "${T.submit}" fully visible (${JSON.stringify(fit)})`);
    if (width === 390) await page.screenshot({ path: `${SHOTS}/onboarding-step3-${locale}.png`, fullPage: true });
    ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}

// Home Delivery on for the Gift (step 1) -> "Bezorgen" ticked and locked in step 2; without Bezorgen in the Business Preferences
// (the server would refuse it) continuing is blocked with a hint.
for (const [prefsOn, locale] of [[['on_site', 'delivery'], 'nl'], [['on_site'], 'en']]) {
  const tag = `delivery ${locale} prefs=${prefsOn.join('+')}`;
  const { ctx, page, st, errs } = await open({ width: 390, locale, business: true, prefsOn });
  const seed = { ...FRESH, state: { ...FRESH.state, details: { ...FRESH.state.details, deliveryEnabled: true, deliveryAck: true }, rules: { usageOptions: ['on_site'], usageContact: { on_site: 'none' }, usagePrefill: 'none' } } };
  await page.addInitScript((x) => sessionStorage.getItem('lg-gift-wizard-draft') || sessionStorage.setItem('lg-gift-wizard-draft', JSON.stringify(x)), seed);
  await page.goto(`${APP}/business/gifts/create/rules`, { waitUntil: 'networkidle' });
  await page.getByTestId('rules-usage').waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  if (prefsOn.includes('delivery')) {
    const box = page.getByTestId('usage-delivery');
    ok(await box.isChecked() && await box.isDisabled() && await page.getByTestId('usage-delivery-locked').isVisible(), `${tag} Bezorgen ticked + locked, with the reason`);
    await page.getByTestId('rules-preview').click();
    await page.waitForURL(/\/preview/, { timeout: 30000 }).catch(() => {});
    ok(page.url().includes('/preview'), `${tag} continues to step 3`);
    await page.getByTestId('maker-draft').click();
    await page.waitForTimeout(1500);
    const saved = [...st.posts, ...st.patches].at(-1) ?? {};
    ok(JSON.stringify(saved.usage_options) === JSON.stringify(['on_site', 'delivery']) && saved.delivery_enabled === true, `${tag} saved with delivery in the usage options (${JSON.stringify(saved.usage_options)})`);
  } else {
    // V2.6: the four boxes are always shown; Bezorgen stays off (disabled) when it is not switched on under Uitvoering
    ok(await page.getByTestId('usage-delivery').isDisabled() && !(await page.getByTestId('usage-delivery').isChecked()) && await page.getByTestId('usage-delivery-missing').isVisible(), `${tag} hint shown when Bezorgen is not a Business Preference`);
    await page.getByTestId('rules-preview').click();
    await page.waitForTimeout(1200);
    ok(page.url().includes('/rules') && (await page.getByTestId('usage-delivery-missing').getAttribute('role')) === 'alert', `${tag} continuing is blocked`);
  }
  ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

// Edit an existing 1-person Surprise: the count and reservation come back (was lost: "For 1 person." was not read back)
{
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl', business: true, prefsOn: ['on_site'] });
  const { parseOfferConditions } = await import('../src/lib/offerDetails.js');
  const parsed = parseOfferConditions('For 1 person. Reservation required.\n\nGeen feestdagen');
  ok(parsed.peopleCount === 1 && parsed.reservationRequired === true && parsed.restText === 'Geen feestdagen', `edit: "For 1 person." read back (${JSON.stringify(parsed)})`);
  // a saved Surprise with "Toon waarde op de cadeaubon" on opens step 1 with the box ticked (GET gift -> giftToWizardState -> form)
  await page.goto(`${APP}/business/gifts/g-edit?edit=1`, { waitUntil: 'networkidle' });
  await page.waitForURL(/\/create\/details/, { timeout: 60000 }).catch(() => {});
  await page.getByTestId('details-show-value-input').waitFor({ timeout: 30000 }).catch(() => {});
  ok(await page.getByTestId('details-show-value-input').isChecked().catch(() => false), `edit: the checkbox opens ticked for a Gift saved with it on (${page.url()})`);
  ok(errs.length === 0, 'edit: no page errors');
  await ctx.close();
}

// Client 15 Dec 2026: the Value (Choice) Gift maker has no "Images (optional)" section and no "Together" question; the Surprise keeps Together.
for (const [type, locale] of [['value', 'nl'], ['value', 'en'], ['offer', 'nl']]) {
  const tag = `${type} maker ${locale}`;
  const { ctx, page, errs } = await open({ width: 390, locale, business: true, prefsOn: ['on_site'] });
  const seed = { ...FRESH, state: { ...FRESH.state, type, details: type === 'value' ? { giftAmount: 50, sellingPrice: 50, enabledAmounts: [5000] } : FRESH.state.details } };
  await page.addInitScript((sd) => sessionStorage.getItem('lg-gift-wizard-draft') || sessionStorage.setItem('lg-gift-wizard-draft', JSON.stringify(sd)), seed);
  await page.goto(`${APP}/business/gifts/create/details`, { waitUntil: 'networkidle' });
  await page.getByTestId('details-title').waitFor({ timeout: 20000 });
  await page.waitForTimeout(400);
  const body = await text(page, 'main, body');
  const together = locale === 'nl' ? 'Kan de gever het samen' : 'Can the giver';
  const images = locale === 'nl' ? 'Afbeeldingen (optioneel)' : 'Images (optional)';
  if (type === 'value') {
    ok(/1. (Kies een tegoedwaarde|Choose a Gift value)/.test(body), `${tag}: the Value form is shown`);
    ok(!body.includes(images), `${tag}: no Images section`);
    ok(!body.includes(together), `${tag}: no Together question`);
  } else {
    ok(body.includes(together), `${tag}: Surprise still asks Together`);
  }
  ok(errs.length === 0, `${tag}: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
