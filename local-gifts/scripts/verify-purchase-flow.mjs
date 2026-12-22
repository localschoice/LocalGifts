// Universal Purchase Flow (client brief 23 Nov 2026, personalisation rules of 24 Nov 2026 #24): Gift page purchase options + Gift Service
// disclosure; checkout brief 02 (30 Nov 2026): NO popup - Zelf ontvangen always goes straight to checkout (Step 3), where a Gift Reveal can
// be added (verify-self-reveal-30nov.mjs covers that block in depth); Cadeau versturen goes straight to the two-screen editor. Tap-to-edit card
// texts, preview without losing edits, payment page per journey, and the Reveal-only share page (no QR / code). NL + EN, phone and desktop.
// Production build on :3100 (APP), stateful backend stub on :3001; every other host is aborted.   APP=http://localhost:3100 node scripts/verify-purchase-flow.mjs
import http from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
// NAV_MS: a dev server (hot reload) compiles routes on first visit and needs more time than the production build
const NAV_MS = Number(process.env.NAV_MS || 20000);
const SHOTS = process.env.SHOTS || '/tmp/purchase-flow-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const V11 = JSON.parse(readFileSync(process.env.V11_JSON || new URL('../../../../CLient /Nov 13/LocalGifts_Gift_Reveal_V11_TEKSTEN_EN_PREVIEW/04_DATA/occasions_nl_en.json', import.meta.url), 'utf8'));
const map = { overline: 'overline', headlineBlack: 'headline_black', headlineAccent: 'headline_accent', previewLabel: 'preview_label', previewText: 'preview_text' };
const OCC = V11.occasions.map((o, i) => {
  const copy = {}; for (const loc of ['nl', 'en']) { copy[loc] = { icon_alt: o.i18n[loc].name }; for (const [a, b] of Object.entries(map)) copy[loc][b] = o.i18n[loc][a]; }
  return { key: o.key, value: o.key === 'occasion.general' ? 'Any occasion' : o.i18n.en.name, label_nl: o.i18n.nl.name, label_en: o.i18n.en.name, category_key: o.categoryKey, icon_asset: o.iconAsset.split('/').pop(), icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: i < 7 && i > 0 ? i : null, is_default: o.key === 'occasion.general', copy };
});
const GIFT = { id: 'g-100', offer_conditions_nl: 'Voor 2 personen. Reserveren gewenst.', offer_conditions_en: 'For 2 people. Booking advised.', type: 'offer', status: 'published', availability_state: 'live', is_available: true, title_nl: 'Verrassing', title_en: 'Surprise', description_nl: 'Voor jou gekozen.', description_en: 'Chosen for you.', price_cents: 10000, value_cents: null, reference_value_cents: 10000, is_flexible_value: false, validity_days: 730, images: [], inclusions: ['Ontbijt voor twee'], location: { id: 'loc-1', name: 'Cafe Flow', city: { name: 'Haarlem' }, active: true } };
// a Surprise for one person and a Choice Gift: Zelf ontvangen goes straight to checkout, no popup
const SINGLE = { ...GIFT, id: 'g-200', offer_conditions_nl: 'Voor 1 persoon.', offer_conditions_en: 'For 1 person.' };
const CHOICE = { ...GIFT, id: 'g-300', type: 'value', title_nl: 'Zelf kiezen', title_en: 'Your Choice', reference_value_cents: null, value_cents: 10000, offer_conditions_nl: null, offer_conditions_en: null };
const GIFTS = { 'g-100': GIFT, 'g-200': SINGLE, 'g-300': CHOICE };
const SHARE_TOKEN = 'Abcdefghijklmnopqrstuvwxyz012345';

let intent = null; let creates = 0; const patches = [];
const SERVICE = 199;
const priced = (i) => { const video = i.video_message_url ? 99 : 0; return { ...i, service_fee_cents: SERVICE, video_fee_cents: video, amount_cents: 10000 + SERVICE + video, gift_amount_cents: 10000 }; };
const api = http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const body = await new Promise((r) => { let d = ''; req.on('data', (c) => { d += c; }); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); });
  const p = new URL(req.url, 'http://x').pathname;
  const gm = p.match(/^\/api\/lg\/gifts\/(g-\d+)$/);
  if (gm && GIFTS[gm[1]]) return send(200, GIFTS[gm[1]]);
  if (p === '/api/lg/occasions') return send(200, { default_key: 'occasion.general', occasions: OCC, categories: [] });
  if (p === '/api/lg/checkout/intent' && req.method === 'POST') {
    creates += 1;
    intent = priced({ intent_id: `int-${creates}`, status: 'open', gift_id: body.gift_id ?? 'g-100', is_gift: !!body.is_gift, delivery_mode: 'now', locale: body.locale ?? 'nl', recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: 'classic', card_enabled: true, personalisation_mode: null, payment_fee_cents: 0, card_type: null, invitation_draft: null, card_types_available: true });
    return send(201, intent);
  }
  const m = p.match(/^\/api\/lg\/checkout\/intent\/(int-\d+)$/);
  if (m) {
    if (!intent || intent.intent_id !== m[1]) return send(404, { error: 'not found' });
    if (req.method === 'PATCH') {
      patches.push(body);
      const { gift_id: _g, ...rest } = body; // eslint-disable-line no-unused-vars
      if (rest.personalisation_mode === 'none') Object.assign(rest, { card_enabled: false, personal_message: null, video_message_url: null }); // as the server enforces
      intent = priced({ ...intent, ...rest });
    }
    return send(200, intent);
  }
  if (p === `/api/lg/reveal-share/${SHARE_TOKEN}`) {
    return send(200, { status: 'ok', shared: true, sender_name: 'Clement', recipient_name: null, personal_message: 'Zondag ontbijten we samen!', video_message_url: null, card_enabled: true, card_copy: null, card_emoji: null, card_display_name: 'Mam en pap', occasion: 'Thank you', occasion_reveal: null, gift: { type: 'offer', title_nl: 'Ontbijt voor twee', title_en: 'Breakfast for two', value_cents: null, business_name: 'Cafe Flow', city: 'Haarlem' }, locale: 'nl' });
  }
  if (p.startsWith('/api/lg/reveal-share/')) return send(404, { error: 'not_found' });
  // real shape of GET /api/lg/checkout/payment-methods (lg.checkout.controller.js getCheckoutPaymentMethods)
  if (p === '/api/lg/checkout/payment-methods') return send(200, { methods: [{ id: 'ideal', description: 'iDEAL', image: null, fee: { fixedCents: 32, percent: 0 } }, { id: 'creditcard', description: 'Creditcard', image: null, fee: { fixedCents: 25, percent: 1.8 } }], lg_covered_fee_cents: 32 });
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/lg/give/taxonomy') return send(200, { categories: [], preferences: [], occasions: [] });
  if (p === '/api/business/me') return send(401, {});
  if (p === '/api/lg/website-phase') return send(200, { phase: 'LAUNCHED' });
  return send(200, []);
});
await new Promise((r) => api.listen(3001, r));

const L = {
  nl: { self: 'Zelf ontvangen', send: 'Cadeau versturen', selfTitle: 'Ga je anderen verrassen of samen genieten?', skip: 'Gift Reveal overslaan', guided: 'Stap voor stap personaliseren', editor: 'Zelf personaliseren', red: 'Maak een persoonlijke Gift Reveal', watch: 'Bekijk voorbeeld', next: 'Afronden' /* V9 3 Dec 2026 */, openNext: 'Verder naar boodschap', openTitle: 'Maak het persoonlijk.' /* V9 3 Dec 2026 Step 2 mock-up */, cardTitle: 'Maak het persoonlijk.', occTitle: 'Wat is de gelegenheid?', tab1: 'Gelegenheid', tab2: 'Boodschap', front: 'Voorkant van de kaart', back: 'Achterkant van je kaart', service: 'Gift service', recTitle: 'Voor wie is het cadeau?', payTitle: 'Bijna klaar om te verrassen.', selfPayTitle: 'Bijna klaar!', steps: ['Ontvanger', 'Personaliseren', 'Afronden'], title: 'Verrassing', backLabel: 'Terug', preview: 'Bekijk Gift Reveal', total: 'Totaal te betalen', selfFooter: 'Jij beheert de Gift. Anderen zien alleen de Gift Reveal.', none: 'Zonder Gift Reveal' },
  en: { self: 'Receive yourself', send: 'Send a Gift', selfTitle: 'Are you surprising someone or enjoying something together?', skip: 'Skip Gift Reveal', guided: 'Personalize step by step', editor: 'Personalize yourself', red: 'Create a personal Gift Reveal', watch: 'View example', next: 'Continue to Step 3' /* V9 3 Dec 2026 */, openNext: 'Continue to message', openTitle: 'Make it personal.' /* V9 3 Dec 2026 Step 2 mock-up */, cardTitle: 'Make it personal.', occTitle: "What's the occasion?", tab1: 'Occasion', tab2: 'Message', front: 'Front of the card', back: 'Back of your card', service: 'Gift service', recTitle: 'Who is the gift for?', payTitle: 'Your gift is almost ready.', selfPayTitle: 'Almost done!', steps: ['Recipient', 'Personalisation', 'Checkout'], title: 'Surprise', backLabel: 'Back', preview: 'Preview Gift Reveal', total: 'Total to pay', selfFooter: 'You manage the Gift. Others only see the Gift Reveal.', none: 'Without Gift Reveal' },
};

const browser = await engine.launch();
async function newPage(locale, width) {
  const ctx = await browser.newContext(ctxOptions(width, 860));
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(Math.max(30000, NAV_MS));
  return { ctx, page, errs };
}
// brand red as the browser reports it: rgb(...) or Tailwind 4's lab(L a b) with a strong positive a (red axis)
const isRed = (c) => { const rgb = c.match(/rgb\((\d+), (\d+), (\d+)/); if (rgb) return +rgb[1] > 150 && +rgb[2] < 80 && +rgb[3] < 80; const lab = c.match(/lab\(([\d.]+) ([\d.-]+) ([\d.-]+)/); return !!lab && +lab[2] > 40; };
const text = async (page, sel) => (await page.locator(sel).innerText().catch(() => '')).replace(/\s+/g, ' ');
// Checkout fixes 25 Nov: no page may scroll sideways (the pay page did at 320 px)
const hscroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// every stepper marker shows its label and stays on screen (labels were hidden below 360 px)
const stepperOk = (page) => page.locator('[data-testid=checkout-stepper]:visible [data-step]').evaluateAll((els) => els.every((e) => e.innerText.replace(/\d/g, '').trim().length > 2 && e.getBoundingClientRect().right <= document.documentElement.clientWidth && e.getBoundingClientRect().left >= 0));
const backBtn = (page, width, label) => (width < 1024 ? page.locator(`header button[aria-label="${label}"]`).first() : page.getByTestId('pay-back'));
const barOf = (width) => (width < 1024 ? '[data-testid=gift-cta]' : '[data-testid=gift-cta-desktop]');

const LOCALES = (process.env.LOCALES || 'nl,en').split(',');
const WIDTHS = (process.env.WIDTHS || '320,390,1280').split(',').map(Number);
for (const locale of LOCALES) {
  const T = L[locale];
  for (const width of WIDTHS) {
    const tag = `${locale} ${width}px`;
    const bar = barOf(width);
    // ── Gift page + popup (multi-person Surprise, Zelf ontvangen) ─────────────────────────────────────────────
    {
      const { ctx, page, errs } = await newPage(locale, width);
      await page.goto(`${APP}/gift/g-100`, { waitUntil: 'networkidle' });
      await page.locator(`${bar} [data-testid=gift-cta-self]`).waitFor({ timeout: NAV_MS });
      ok((await text(page, `${bar} [data-testid=gift-cta-self]`)).includes(T.self), `${tag} left button "${T.self}"`);
      ok((await text(page, `${bar} [data-testid=gift-cta-give]`)).includes(T.send), `${tag} right button "${T.send}"`);
      // Gift page refinement 30 Nov 2026: one short ownership line under each button
      ok((await text(page, `${bar} [data-testid=gift-cta-self-hint]`)) === (locale === 'nl' ? 'Jij beheert de Gift.' : 'You manage the Gift.') && (await text(page, `${bar} [data-testid=gift-cta-give-hint]`)) === (locale === 'nl' ? 'De ontvanger beheert de Gift.' : 'The recipient manages the Gift.'), `${tag} ownership line under both buttons`);
      const st = await text(page, `${bar} [data-testid=gift-service-total]`);
      ok(st.includes(T.service) && /1[,.]99/.test(st) && /101[,.]99/.test(st) && st.includes(T.total), `${tag} Gift Service €1,99 + total €101,99 before checkout: ${st}`);
      // 30 Nov 2026 (brief 02): no popup any more, also not for a Surprise for several people
      await page.locator(`${bar} [data-testid=gift-cta-self]`).click();
      await page.waitForURL(/\/checkout\//, { timeout: NAV_MS });
      ok(await page.getByTestId('pf-popup').count() === 0 && page.url().includes('flow=none') && page.url().includes('/personalise/self'), `${tag} multi-person Surprise: Zelf ontvangen opens no popup, straight to checkout (${page.url().replace(APP, '')})`);
      await page.waitForURL(/\/payment/, { timeout: NAV_MS }).catch(() => {});
      ok(page.url().includes('/payment'), `${tag} multi-person Surprise reaches Step 3 directly`);
      const head = await page.request.get(`${APP}/reveal/gift-reveal-example.mp4`);
      ok(head.ok() && /video\/mp4/.test(head.headers()['content-type'] ?? ''), `${tag} example MP4 is served as video/mp4 (${head.status()})`);
      ok(errs.length === 0, `${tag} gift page: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }

    // ── no popup: a one-person Surprise and a Choice Gift go straight to checkout ─────────────────────────────
    for (const gid of ['g-200', 'g-300']) {
      const { ctx, page, errs } = await newPage(locale, width);
      await page.goto(`${APP}/gift/${gid}`, { waitUntil: 'networkidle' });
      await page.locator(`${bar} [data-testid=gift-cta-self]`).click({ timeout: NAV_MS });
      await page.waitForURL(/\/checkout\//, { timeout: NAV_MS });
      ok(await page.getByTestId('pf-popup').count() === 0 && page.url().includes('flow=none') && page.url().includes('/personalise/self'), `${tag} ${gid} Zelf ontvangen: no popup, straight to checkout (${page.url().replace(APP, '')})`);
      await page.waitForURL(/\/payment/, { timeout: NAV_MS }).catch(() => {});
      ok(page.url().includes('/payment'), `${tag} ${gid} reaches the payment page`);
      ok(errs.length === 0, `${tag} ${gid}: no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }

    // ── the journeys: send (editor) + self (straight to Step 3; "Gift Reveal toevoegen" opens the editor = flow editor) ─────
    // Self Receive checkout V3 (3 Dec 2026): Self Receive's optional extra on Step 3 is now the Invitation (no Personal card editor), covered
    // by verify-self-receive-v3.mjs; the self + editor journey through the Personal card editor is retired here.
    const journeys = [['send', 'editor'], ['self', 'none']];
    for (const [kind, flow] of journeys) {
      const jtag = `${tag} ${kind}+${flow}`;
      intent = null; creates = 0; patches.length = 0;
      const { ctx, page, errs } = await newPage(locale, width);
      await page.goto(`${APP}/gift/g-100`, { waitUntil: 'networkidle' });
      await page.locator(`${bar} [data-testid=gift-cta-${kind === 'self' ? 'self' : 'give'}]`).click({ timeout: NAV_MS });
      await page.waitForURL(/\/checkout\/g-100\//, { timeout: NAV_MS });
      ok(page.url().includes(`/personalise/${kind === 'self' ? 'self' : 'now'}`) && page.url().includes(`flow=${kind === 'self' ? 'none' : flow}`), `${jtag} lands on the checkout route (${page.url().replace(APP, '')})`);
      if (kind === 'self' && flow !== 'none') {
        // Step 3 first, then "Gift Reveal toevoegen" opens Step 2 (the editor)
        await page.waitForURL(/\/payment/, { timeout: NAV_MS });
        await page.getByTestId('self-reveal-add').click({ timeout: NAV_MS });
        await page.waitForURL(/\/personalise\/self\?flow=editor/, { timeout: NAV_MS });
      }
      if (kind === 'send') ok(await page.getByTestId('pf-popup').count() === 0, `${jtag} Cadeau versturen shows no popup`);

      if (kind === 'send') {
        await page.locator('#recipientName').waitFor({ timeout: NAV_MS });
        ok((await text(page, '[data-testid=checkout-title]')) === T.recTitle, `${jtag} V7 page 1 title "${T.recTitle}"`);
        const marks = await page.locator('[data-testid=checkout-stepper]:visible [data-step]').evaluateAll((els) => els.map((e) => [e.dataset.step, e.dataset.state, e.innerText.replace(/\s+/g, ' ').trim()]));
        ok(marks.length === 3 && marks.map((m) => m[2].replace(/^\d\s*/, '')).join('|') === T.steps.join('|') && marks[0][1] === 'active', `${jtag} V7 three markers ${JSON.stringify(marks)}`);
        ok(!/2A|2B|Stap \d van|Step \d of/.test(await page.locator('main').innerText()), `${jtag} no 2A/2B or "Step X of 3" text`);
        ok(await stepperOk(page), `${jtag} recipient page: all three step labels visible on screen`);
        ok((await hscroll(page)) <= 0, `${jtag} recipient page: no horizontal scroll`);
        await page.fill('#recipientName', 'Sanne');
        await page.fill('#recipientEmail', 'sanne@example.invalid');
        await page.fill('#recipientEmailConfirm', 'sanne@example.invalid');
        await page.locator('[data-testid=checkout-continue]:visible').first().click();
      } else {
        ok(await page.locator('#recipientName').count() === 0, `${jtag} Self Receive never shows Delivery & recipient`);
      }

      if (flow !== 'none') {
        // V9 (3 Dec 2026): Step 2 first offers the two card types (none preselected); the Personal card opens the existing editor
        await page.getByTestId('card-type-choice').waitFor({ timeout: NAV_MS });
        ok((await page.getByTestId('card-type-card').getAttribute('aria-checked')) === 'false' && (await page.getByTestId('card-type-invitation').getAttribute('aria-checked')) === 'false', `${jtag} Step 2: two card types, none preselected`);
        await page.getByTestId('card-type-card').click();
        const ed = page.getByTestId('card-editor');
        await ed.waitFor({ timeout: NAV_MS });
        ok((await ed.getAttribute('data-tab')) === 'opening', `${jtag} editor opens on 1/2 Opening`);
        const h = await text(page, '[data-testid=checkout-title]');
        ok(h.includes(T.openTitle), `${jtag} opening heading "${T.openTitle}" (${h})`);
        ok((await text(page, '[data-testid=card-tab-opening]')).includes(T.tab1) && (await text(page, '[data-testid=card-tab-card]')).includes(T.tab2), `${jtag} tabs "${T.tab1}" / "${T.tab2}"`);
        ok((await text(page, '#checkout-occasion')).includes(T.occTitle), `${jtag} "${T.occTitle}" inside the opening screen`);
        ok(await page.locator('[data-testid=card-editor] #checkout-occasion').count() === 1, `${jtag} occasion picker sits inside the editor`);
        ok(await page.getByTestId('giver-joins').count() === 1, `${jtag} "Ik doe mee" on the opening screen`);
        const pressed = await page.locator('#checkout-occasion [aria-pressed=true], #checkout-occasion [aria-checked=true]').first().innerText().catch(() => '');
        // 30 Nov 3x2 grid: the default universal occasion stays out of the grid, so no shortcut tile is pressed until one is chosen
        ok(pressed.trim() === '' || /Universeel|Universal|Any/i.test(pressed), `${jtag} Universal preselected (${pressed.trim() || 'no shortcut pressed'})`);
        const bedankt = page.locator('#checkout-occasion').getByRole('button', { name: locale === 'nl' ? /Bedankt/ : /Thank you/ }).first();
        if (await bedankt.count()) await bedankt.click();
        ok((await text(page, '[data-testid=card-editor]')).includes(T.front), `${jtag} "${T.front}"`);
        ok((await text(page, '[data-testid=card-front-headline]')).length > 3, `${jtag} front auto-filled from the text library`);
        const line2 = await page.getByTestId('card-front-line2').evaluate((el) => getComputedStyle(el).color).catch(() => '');
        ok(line2 === '' || isRed(line2), `${jtag} front line 2 is red (${line2})`);
        // tap a text on the card: its own field opens, cancel keeps it
        await page.getByTestId('card-front-line1').click();
        ok(await page.getByTestId('card-edit-line1').isVisible(), `${jtag} tapping the front headline opens its field`);
        await page.getByTestId('card-edit-cancel').click();
        ok(await page.getByTestId('card-skip').count() >= 1, `${jtag} "${T.skip}" on the opening screen`);
        if (locale === 'nl' && width === 390) await page.screenshot({ path: `${SHOTS}/editor-opening-${kind}-${flow}-nl.png`, fullPage: true });
        ok((await text(page, '[data-testid=card-next]')).includes(T.openNext), `${jtag} opening CTA "${T.openNext}"`);
        await page.getByTestId('card-next').click();
        ok((await ed.getAttribute('data-tab')) === 'card', `${jtag} 2/2 Card`);
        ok((await text(page, '[data-testid=checkout-title]')).includes(T.cardTitle), `${jtag} card heading "${T.cardTitle}"`);
        ok((await text(page, '[data-testid=card-back-title]')) === T.back, `${jtag} "${T.back}"`);
        ok(await page.locator('[data-testid=checkout-stepper]:visible [data-step=personalise]').getAttribute('data-state') === 'active', `${jtag} stepper on the Message page: Personalisation active`);
        ok(await page.locator('#checkout-video').count() === 1, `${jtag} video feature on the card screen`);
        ok((await hscroll(page)) <= 0 && await stepperOk(page), `${jtag} message page: no horizontal scroll, step labels visible`);
        await page.getByTestId('card-back-message').click();
        await page.getByTestId('card-edit-message').fill('Zondag ontbijten we samen!');
        await page.getByTestId('card-edit-save').click();
        const after = await text(page, '[data-testid=card-back-message]');
        if (locale === 'nl' && width === 390) await page.screenshot({ path: `${SHOTS}/editor-card-${kind}-${flow}-nl.png`, fullPage: true });
        await page.getByTestId('card-view-full').click();
        await page.getByTestId('reveal-preview-overlay').waitFor();
        await page.getByTestId('reveal-preview-close').click();
        ok((await text(page, '[data-testid=card-back-message]')) === after && after.includes('Zondag ontbijten'), `${jtag} closing the preview keeps every change`);
        ok((await text(page, '[data-testid=card-editor] [data-testid=checkout-continue]')).includes(T.next), `${jtag} card CTA "${T.next}"`);
        await page.locator('[data-testid=card-editor] [data-testid=checkout-continue]').click();
      }

      await page.waitForURL(/\/checkout\/g-100\/payment/, { timeout: NAV_MS }).catch(() => {});
      ok(page.url().includes('/payment'), `${jtag} reaches the one checkout (${page.url().replace(APP, '')})`);
      const last = patches.at(-1) ?? {};
      ok(last.personalisation_mode === flow, `${jtag} choice saved on the order (${last.personalisation_mode})`);
      ok(last.is_gift === (kind === 'send'), `${jtag} ownership: is_gift ${last.is_gift}`);
      if (flow === 'none') ok(last.card_enabled === false && !last.personal_message && !last.video_message_url, `${jtag} without Gift Reveal: no card, message or video sent`);
      else {
        ok(last.card_enabled !== false && !!last.occasion, `${jtag} Gift Reveal kept with an occasion (${last.occasion})`);
        ok(last.personal_message === 'Zondag ontbijten we samen!', `${jtag} the card message is in the order`);
      }
      await page.getByTestId('pay-review').waitFor({ timeout: 15000 }).catch(() => {});
      const payTitle = kind === 'self' ? T.selfPayTitle : T.payTitle;
      ok((await text(page, '[data-testid=pay-title]')) === payTitle, `${jtag} pay page title "${payTitle}"`);
      ok(await page.getByTestId('pay-eyebrow').count() === 0, `${jtag} no "Step X of 3" line on the pay page`);
      const payMarks = await page.locator('[data-testid=checkout-stepper]:visible [data-step]').evaluateAll((els) => els.map((e) => e.dataset.state));
      const nSteps = { send: { editor: 3 }, self: { editor: 2, none: 1 } }[kind][flow];
      if (nSteps === 1) ok(payMarks.length === 0, `${jtag} a one-step purchase shows no stepper (${payMarks})`);
      else ok(payMarks.length === nSteps && payMarks.at(-1) === 'active' && payMarks.slice(0, -1).every((x) => x === 'done'), `${jtag} ${nSteps} markers, earlier ones completed, Checkout active (${payMarks})`);
      ok((await hscroll(page)) <= 0, `${jtag} pay page: no horizontal scroll (${await hscroll(page)} px)`);
      if (payMarks.length) ok(await stepperOk(page), `${jtag} pay page: step labels visible`);
      const giftCard = await text(page, '[data-testid=review-gift-card]');
      ok(giftCard.includes(T.title) && (locale === 'en' || !giftCard.includes('Surprise')), `${jtag} gift card title in the page language (${giftCard})`);
      if (width >= 1024) {
        const side = await text(page, '[data-testid=gift-summary-card]');
        ok(side.includes(T.title) && (locale === 'en' || !side.includes('Surprise')), `${jtag} order summary title in the page language (${side})`);
      }
      if (flow !== 'none' && kind === 'self') {
        ok((await page.getByTestId('self-reveal').getAttribute('data-state')) === 'added', `${jtag} Step 3: the Gift Reveal block shows the added Reveal`);
        ok(await page.getByTestId('pay-reveal-preview').count() === 0 && await page.getByTestId('pay-row-card').count() === 0, `${jtag} Step 3: no separate card tile / preview card`);
        await page.getByTestId('self-reveal-preview').click(); await page.getByTestId('reveal-preview-overlay').waitFor({ timeout: 8000 }); await page.getByTestId('reveal-preview-close').click();
        ok(page.url().includes('/payment') && await page.getByTestId('pay-review').isVisible(), `${jtag} closing the preview returns to the pay page`);
      } else if (flow !== 'none') {
        const pv = page.getByTestId('pay-reveal-preview');
        const cb = await page.getByTestId('review-gift-card').boundingBox(); const vb = await pv.boundingBox();
        ok(cb && vb && vb.y > cb.y && vb.y - (cb.y + cb.height) < 40, `${jtag} "${T.preview}" sits directly below the gift summary`);
        ok((await pv.innerText()).includes(T.preview), `${jtag} "${T.preview}" on the pay page`);
        const gb = await page.locator('[data-testid=pay-review]').boundingBox(); const pb = await pv.boundingBox();
        ok(pb && gb && pb.y < gb.y, `${jtag} preview sits above the review rows (below the gift)`);
        // Gebruik & Contact V2.6: usage conditions repeated before payment, below the Reveal preview, above the review rows
        const ub = await page.getByTestId('usage-conditions').boundingBox();
        ok(ub && ub.y > pb.y && ub.y < gb.y, `${jtag} usage conditions shown before payment (below the preview)`);
        await pv.click(); await page.getByTestId('reveal-preview-overlay').waitFor({ timeout: 8000 }); await page.getByTestId('reveal-preview-close').click();
        ok(page.url().includes('/payment') && await page.getByTestId('pay-review').isVisible(), `${jtag} closing the preview returns to the pay page`);
      } else ok(await page.getByTestId('pay-reveal-preview').count() === 0, `${jtag} no preview without Gift Reveal`);
      const pay = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      ok(pay.includes(T.service) && /1[,.]99/.test(pay) && /101[,.]99/.test(pay), `${jtag} payment shows Gift Service €1,99 and €101,99`);
      ok(!/Cadeaukaart|Gift card\b/.test(pay), `${jtag} no old "Gift card" fee name`);
      if (kind === 'self') ok((await page.getByTestId('self-invite').getAttribute('data-state').catch(() => null)) === 'empty', `${jtag} Step 3 offers the optional Invitation (V3)`);
      else if (flow === 'none') ok(await page.getByTestId('pay-row-reveal-none').count() === 1 && pay.includes(T.none), `${jtag} payment says "${T.none}"`);
      else ok(await page.getByTestId('pay-row-card').count() === 1, `${jtag} payment shows the personal card row`);
      if (locale === 'nl' && width === 390) await page.screenshot({ path: `${SHOTS}/pay-${kind}-${flow}-nl.png`, fullPage: true });
      if (kind === 'send') {
        // "Wijzigen" on Ontvanger & verzending: after Doorgaan the buyer is back on the pay page (not through Occasion -> Message again)
        await page.locator('[data-testid=pay-row-recipient] button').first().click();
        await page.locator('#recipientName').waitFor({ timeout: NAV_MS });
        ok((await text(page, '[data-testid=checkout-title]')) === T.recTitle && (await page.inputValue('#recipientName')) === 'Sanne', `${jtag} recipient "Wijzigen" opens the filled recipient step`); // the page drops ?step= from the URL once read
        await page.fill('#recipientName', 'Sanne B');
        await page.locator('[data-testid=checkout-continue]:visible').first().click();
        await page.waitForURL(/\/payment/, { timeout: NAV_MS }).catch(() => {});
        await page.getByTestId('pay-review').waitFor({ timeout: 15000 }).catch(() => {});
        ok(page.url().includes('/payment') && (await text(page, '[data-testid=review-delivery-title]')).includes('Sanne B'), `${jtag} after the recipient edit Doorgaan returns straight to the pay page (${page.url().replace(APP, '')})`);
        ok(patches.at(-1)?.personal_message === 'Zondag ontbijten we samen!', `${jtag} the recipient edit keeps the card message`);
      }
      // the back arrow goes to the previous step of this journey: the Message tab, or the Gift page without Gift Reveal (self + none)
      await backBtn(page, width, T.backLabel).click();
      if (flow === 'none') {
        await page.waitForURL(/\/gift\/g-100/, { timeout: NAV_MS }).catch(() => {});
        ok(/\/gift\/g-100/.test(page.url()), `${jtag} pay back arrow -> Gift page (${page.url().replace(APP, '')})`);
      } else {
        await page.getByTestId('card-editor').waitFor({ timeout: NAV_MS }).catch(() => {});
        ok((await page.getByTestId('card-editor').getAttribute('data-tab').catch(() => null)) === 'card' && (await text(page, '[data-testid=checkout-title]')).includes(T.cardTitle), `${jtag} pay back arrow -> Message tab (${page.url().replace(APP, '')})`);
      }
      ok(errs.length === 0, `${jtag} no page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── Reveal-only share page ─────────────────────────────────────────────────────────────────────────────────
for (const locale of LOCALES) {
  const { ctx, page, errs } = await newPage(locale, 390);
  await page.goto(`${APP}/reveal-share/${SHARE_TOKEN}`, { waitUntil: 'networkidle' });
  await page.getByTestId('share-reveal').waitFor({ timeout: NAV_MS });
  ok((await page.getByTestId('share-reveal').getAttribute('data-slide')) === '1', `${locale} share page opens the Reveal at slide 1`);
  await page.waitForFunction(() => document.querySelector('[data-testid=share-reveal]')?.dataset.slide === '2', null, { timeout: 12000 }).catch(() => {});
  ok((await page.getByTestId('share-reveal').getAttribute('data-slide')) === '2', `${locale} share page plays on to the card`);
  const body = await page.locator('body').innerText();
  ok(!/QR|Gift-code|gift code|LG-[A-Z0-9]{4}/i.test(body), `${locale} share page shows no QR / Gift code`);
  ok(await page.locator('img[alt*="QR" i], canvas').count() === 0, `${locale} no QR image`);
  ok(errs.length === 0, `${locale} share page: no page errors ${errs.join(' | ')}`);
  await page.goto(`${APP}/reveal-share/not-a-token`, { waitUntil: 'networkidle' });
  ok(await page.getByTestId('share-not-found').count() === 1, `${locale} invalid share link shows its own state`);
  await ctx.close();
}

await browser.close();
api.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
