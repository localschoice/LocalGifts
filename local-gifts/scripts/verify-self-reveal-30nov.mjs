// Checkout brief 02 (30 Nov 2026), sections 2 + 5.1: Zelf ontvangen / Receive Yourself goes Giftpage -> Step 3 -> Payment with NO popup
// (also for a Surprise for several people). Step 3 shows the Gift, the Zelf ontvangen confirmation, the optional Gift Reveal (example
// preview + "Gift Reveal toevoegen"), the buyer, the existing costs and payment; no separate card tile. Adding a Reveal opens Step 2 (the
// existing editor) and returns to Step 3, which then shows the Reveal with Bekijken / Bewerken / Verwijderen and asks the Reveal recipient's
// name + email (required before paying, saved on the order, never as the owner). Removing it keeps the typed card for this session.
// The Reveal-only share page counts an opening only from the emailed link (?via=email). NL + EN, 320 / 390 / 1280 px, light + dark.
// Production build on :3100 (APP), stateful backend stub on :3001; every other host is aborted.
//   APP=http://localhost:3100 node scripts/verify-self-reveal-30nov.mjs
import http from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const NAV_MS = Number(process.env.NAV_MS || 20000);
const SHOTS = process.env.SHOTS || '/tmp/self-reveal-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const V11 = JSON.parse(readFileSync(process.env.V11_JSON || new URL('../../../../CLient /Nov 13/LocalGifts_Gift_Reveal_V11_TEKSTEN_EN_PREVIEW/04_DATA/occasions_nl_en.json', import.meta.url), 'utf8'));
const map = { overline: 'overline', headlineBlack: 'headline_black', headlineAccent: 'headline_accent', previewLabel: 'preview_label', previewText: 'preview_text' };
const OCC = V11.occasions.map((o, i) => {
  const copy = {}; for (const loc of ['nl', 'en']) { copy[loc] = { icon_alt: o.i18n[loc].name }; for (const [a, b] of Object.entries(map)) copy[loc][b] = o.i18n[loc][a]; }
  return { key: o.key, value: o.key === 'occasion.general' ? 'Any occasion' : o.i18n.en.name, label_nl: o.i18n.nl.name, label_en: o.i18n.en.name, category_key: o.categoryKey, icon_asset: o.iconAsset.split('/').pop(), icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: i < 7 && i > 0 ? i : null, is_default: o.key === 'occasion.general', copy };
});
// a Surprise for several people: the one Gift that used to open the purchase popup on Zelf ontvangen
const GIFT = { id: 'g-100', offer_conditions_nl: 'Voor 2 personen. Reserveren gewenst.', offer_conditions_en: 'For 2 people. Booking advised.', together_eligible: 'yes', type: 'offer', status: 'published', availability_state: 'live', is_available: true, title_nl: 'Ontbijt voor twee', title_en: 'Breakfast for two', description_nl: 'Samen ontbijten.', description_en: 'Breakfast together.', price_cents: 10000, value_cents: null, reference_value_cents: 10000, is_flexible_value: false, validity_days: 730, images: [], inclusions: ['Ontbijt voor twee'], location: { id: 'loc-1', name: 'Cafe Flow', city: { name: 'Haarlem' }, active: true } };
const SHARE_TOKEN = 'Abcdefghijklmnopqrstuvwxyz012345';

const st = { intent: null, creates: 0, patches: [], pays: [], opened: 0 };
const SERVICE = 199;
const priced = (i) => { const video = i.video_message_url ? 99 : 0; return { ...i, service_fee_cents: SERVICE, video_fee_cents: video, amount_cents: 10000 + SERVICE + video, gift_amount_cents: 10000 }; };
const api = http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(json === undefined ? '' : JSON.stringify(json)); };
  const body = await new Promise((r) => { let d = ''; req.on('data', (c) => { d += c; }); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); });
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/api/lg/gifts/g-100') return send(200, GIFT);
  if (p === '/api/lg/occasions') return send(200, { default_key: 'occasion.general', occasions: OCC, categories: [] });
  if (p === '/api/lg/checkout/intent' && req.method === 'POST') {
    st.creates += 1;
    st.intent = priced({ intent_id: `int-${st.creates}`, status: 'open', gift_id: 'g-100', is_gift: !!body.is_gift, delivery_mode: 'now', locale: body.locale ?? 'nl', recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: 'classic', card_enabled: true, personalisation_mode: body.personalisation_mode ?? null, reveal_recipient_name: null, reveal_recipient_email: null, payment_fee_cents: 0, card_type: null, invitation_draft: null, card_types_available: true });
    return send(201, st.intent);
  }
  const pay = p.match(/^\/api\/lg\/checkout\/intent\/(int-\d+)\/pay$/);
  if (pay && req.method === 'POST') { st.pays.push({ body, intent: { ...st.intent } }); return send(200, { checkoutUrl: 'about:blank' }); }
  const m = p.match(/^\/api\/lg\/checkout\/intent\/(int-\d+)$/);
  if (m) {
    if (!st.intent || st.intent.intent_id !== m[1]) return send(404, { error: 'not found' });
    if (req.method === 'PATCH') {
      st.patches.push(body);
      const { gift_id: _g, ...rest } = body; // eslint-disable-line no-unused-vars
      const mode = rest.personalisation_mode ?? st.intent.personalisation_mode;
      // as the server enforces: "none" = no card, message or video; a Reveal recipient only for Self Receive + Gift Reveal
      if (mode === 'none') Object.assign(rest, { card_enabled: false, personal_message: null, video_message_url: null, reveal_recipient_name: null, reveal_recipient_email: null });
      if (rest.reveal_recipient_email) rest.reveal_recipient_email = rest.reveal_recipient_email.trim().toLowerCase();
      st.intent = priced({ ...st.intent, ...rest });
    }
    return send(200, st.intent);
  }
  if (p === `/api/lg/reveal-share/${SHARE_TOKEN}/opened` && req.method === 'POST') { st.opened += 1; return send(204); }
  if (p === `/api/lg/reveal-share/${SHARE_TOKEN}`) {
    return send(200, { status: 'ok', shared: true, sender_name: 'Clement', recipient_name: 'Mam', personal_message: 'Zondag ontbijten we samen!', video_message_url: null, card_enabled: true, card_copy: null, card_emoji: null, card_display_name: null, occasion: 'Thank you', occasion_reveal: null, gift: { type: 'offer', title_nl: 'Ontbijt voor twee', title_en: 'Breakfast for two', value_cents: null, business_name: 'Cafe Flow', city: 'Haarlem' }, locale: 'nl' });
  }
  if (p === '/api/lg/checkout/payment-methods') return send(200, { methods: [{ id: 'ideal', description: 'iDEAL', image: null, fee: { fixedCents: 32, percent: 0 } }], lg_covered_fee_cents: 32 });
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/lg/give/taxonomy') return send(200, { categories: [], preferences: [], occasions: [] });
  if (p === '/api/business/me') return send(401, {});
  if (p === '/api/lg/website-phase') return send(200, { phase: 'LAUNCHED' });
  return send(200, []);
});
await new Promise((r) => api.listen(3001, r));

const L = {
  nl: { self: 'Zelf ontvangen', selfTitle: 'Zelf ontvangen', title: 'Bijna klaar!', subtitle: 'Bekijk, controleer en betaal je cadeau.', selfBody: 'Je ontvangt de Gift na betaling in je account.', optional: 'Optioneel', added: 'Toegevoegd', pitch: 'Iemand verrassen of samen genieten? Voeg een persoonlijke Gift Reveal toe.', example: 'Bekijk voorbeeld', add: 'Gift Reveal toevoegen', preview: 'Bekijken', edit: 'Bewerken', remove: 'Verwijderen', to: 'Wie ontvangt de Gift Reveal?', errName: 'Vul de naam in', errEmail: 'Vul een geldig e-mailadres in', service: 'Gift service', video: 'Gift service – video', from: 'Van' },
  en: { self: 'Receive yourself', selfTitle: 'Receive it yourself', title: 'Almost done!', subtitle: 'Review, check and pay for your gift.', selfBody: 'You receive the Gift in your account after payment.', optional: 'Optional', added: 'Added', pitch: 'Surprising someone or enjoying it together? Add a personal Gift Reveal.', example: 'View example', add: 'Add Gift Reveal', preview: 'Preview', edit: 'Edit', remove: 'Remove', to: 'Who receives the Gift Reveal?', errName: 'Fill in the name', errEmail: 'Enter a valid email address', service: 'Gift service', video: 'Gift service – video', from: 'From' },
};
const MSG = 'Zondag ontbijten we samen!';

const browser = await engine.launch();
async function newPage(locale, width, theme = 'light') {
  const ctx = await browser.newContext(ctxOptions(width, 860));
  await ctx.addInitScript(([l, th]) => { localStorage.setItem('lg_locale', l); localStorage.setItem('lg-theme', th); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, [locale, theme]);
  await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(Math.max(30000, NAV_MS));
  return { ctx, page, errs };
}
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const hscroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const barOf = (width) => (width < 1024 ? '[data-testid=gift-cta]' : '[data-testid=gift-cta-desktop]');
const bodyText = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
const waitFor = async (fn, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

const LOCALES = (process.env.LOCALES || 'nl,en').split(',');
const WIDTHS = (process.env.WIDTHS || '320,390,1280').split(',').map(Number);
for (const locale of LOCALES) {
  const T = L[locale];
  for (const width of WIDTHS) {
    for (const theme of width === 390 ? ['light', 'dark'] : ['light']) {
      const tag = `${locale} ${width}px ${theme}`;
      Object.assign(st, { intent: null, creates: 0, patches: [], pays: [] });
      const { ctx, page, errs } = await newPage(locale, width, theme);
      const bar = barOf(width);

      // ── Giftpage -> Step 3, no popup (also for a Surprise for several people) ──
      await page.goto(`${APP}/gift/g-100`, { waitUntil: 'networkidle' });
      await page.locator(`${bar} [data-testid=gift-cta-self]`).click({ timeout: NAV_MS });
      await page.waitForURL(/\/checkout\/g-100\//, { timeout: NAV_MS });
      ok(await page.getByTestId('pf-popup').count() === 0, `${tag} no purchase popup`);
      await page.waitForURL(/\/payment/, { timeout: NAV_MS }).catch(() => {});
      ok(page.url().includes('/checkout/g-100/payment'), `${tag} Zelf ontvangen goes straight to Step 3 (${page.url().replace(APP, '')})`);
      await page.getByTestId('self-review').waitFor({ timeout: NAV_MS });
      ok(st.patches.at(-1)?.personalisation_mode === 'none' && st.patches.at(-1)?.is_gift === false, `${tag} saved as Self Receive without Gift Reveal`);

      // ── Step 3, without a Gift Reveal ──
      ok((await text(page, '[data-testid=pay-title]')) === T.title, `${tag} title "${T.title}" (${await text(page, '[data-testid=pay-title]')})`);
      ok((await text(page, '[data-testid=pay-subtitle]')) === T.subtitle, `${tag} subtitle`);
      const conf = await text(page, '[data-testid=self-confirm]');
      ok(conf.includes(T.selfTitle) && conf.includes(T.selfBody), `${tag} Zelf ontvangen confirmation (${conf})`);
      ok((await page.getByTestId('self-reveal').getAttribute('data-state')) === 'empty', `${tag} Gift Reveal block offers the optional Reveal`);
      ok((await text(page, '[data-testid=self-reveal-badge]')) === T.optional, `${tag} badge "${T.optional}"`);
      const block = await text(page, '[data-testid=self-reveal]');
      ok(block.includes(T.pitch) && block.includes(T.example) && block.includes(T.add), `${tag} pitch, "${T.example}" and "${T.add}" (${block})`);
      ok(await page.getByTestId('self-reveal-thumb').isVisible(), `${tag} example thumbnail`);
      ok(await page.getByTestId('pay-row-card').count() === 0 && await page.getByTestId('pay-reveal-preview').count() === 0 && await page.getByTestId('pay-row-reveal-none').count() === 0, `${tag} no separate Personal Card tile`);
      ok(await page.getByTestId('pay-row-recipient').count() === 0, `${tag} no recipient row (the buyer keeps the Gift)`);
      ok(await page.getByTestId('pay-row-from').count() === 1 && (await text(page, '[data-testid=pay-row-from]')).includes(T.from), `${tag} buyer details ("${T.from}")`);
      let pay = await bodyText(page);
      ok(pay.includes(T.service) && /1[,.]99/.test(pay) && /101[,.]99/.test(pay) && !pay.includes(T.video), `${tag} costs: Gift service €1,99 always, no video fee (total €101,99)`);
      ok(await page.locator('[data-testid=checkout-stepper]:visible [data-step]').count() === 0, `${tag} one-step journey: no stepper`);
      ok((await hscroll(page)) <= 0, `${tag} Step 3 has no horizontal scroll (${await hscroll(page)} px)`);
      if (theme === 'dark') {
        ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag} dark mode applies to Step 3`);
        const bg = await page.getByTestId('self-reveal').evaluate((e) => getComputedStyle(e).backgroundColor);
        const fg = await page.locator('[data-testid=self-reveal] p').first().evaluate((e) => getComputedStyle(e).color);
        ok(bg !== 'rgb(255, 255, 255)' && bg !== fg, `${tag} dark Gift Reveal card (${bg} / ${fg})`);
      }
      if (width === 390) await page.screenshot({ path: `${SHOTS}/step3-empty-${locale}-${theme}.png`, fullPage: true });

      // example preview: the fullscreen MP4, closing returns to Step 3
      await page.getByTestId('self-reveal-example').click();
      await page.getByTestId('pf-example-video').waitFor({ timeout: 8000 });
      ok((await page.getByTestId('pf-example-player').getAttribute('src').catch(() => null)) === '/reveal/gift-reveal-example.mp4', `${tag} "${T.example}" plays the example Reveal`);
      await page.getByTestId('pf-example-close').click();
      ok(await page.getByTestId('pf-example-video').count() === 0 && page.url().includes('/payment'), `${tag} closing the example returns to Step 3`);

      // ── "Gift Reveal toevoegen" -> Step 2 (the existing editor) -> back to Step 3 ──
      await page.getByTestId('self-reveal-add').click();
      await page.waitForURL(/\/personalise\/self\?flow=editor/, { timeout: NAV_MS });
      // V9 (3 Dec 2026): Step 2 first offers the two card types (none preselected); the Personal card opens the existing editor
      await page.getByTestId('card-type-choice').waitFor({ timeout: NAV_MS });
      ok((await page.getByTestId('card-type-card').getAttribute('aria-checked')) === 'false' && (await page.getByTestId('card-type-invitation').getAttribute('aria-checked')) === 'false', `${tag} Step 2: two card types, none preselected`);
      await page.getByTestId('card-type-card').click();
      const ed = page.getByTestId('card-editor');
      await ed.waitFor({ timeout: NAV_MS });
      ok((await ed.getAttribute('data-tab')) === 'opening', `${tag} Add opens Step 2 on the occasion screen`);
      await page.getByTestId('card-next').click();
      await page.getByTestId('card-back-message').click();
      await page.getByTestId('card-edit-message').fill(MSG);
      await page.getByTestId('card-edit-save').click();
      await page.locator('[data-testid=card-editor] [data-testid=checkout-continue]').click();
      await page.waitForURL(/\/checkout\/g-100\/payment/, { timeout: NAV_MS });
      await page.getByTestId('self-review').waitFor({ timeout: NAV_MS });
      const last = st.patches.at(-1) ?? {};
      ok(last.personalisation_mode === 'editor' && last.is_gift === false && last.card_enabled !== false && last.personal_message === MSG, `${tag} Reveal saved on the order, still Self Receive (${last.personalisation_mode}, is_gift ${last.is_gift})`);
      ok((await page.getByTestId('self-reveal').getAttribute('data-state')) === 'added', `${tag} back on Step 3 with the Reveal added`);
      ok((await text(page, '[data-testid=self-reveal-badge]')) === T.added, `${tag} badge "${T.added}"`);
      ok((await text(page, '[data-testid=self-reveal-summary]')).includes(MSG), `${tag} the Reveal summary shows the message`);
      const actions = await text(page, '[data-testid=self-reveal-actions]');
      ok(actions.includes(T.preview) && actions.includes(T.edit) && actions.includes(T.remove), `${tag} "${T.preview}" / "${T.edit}" / "${T.remove}" (${actions})`);
      ok((await text(page, '[data-testid=self-reveal-recipient]')).includes(T.to), `${tag} asks "${T.to}"`);
      ok(/QR/.test(await text(page, '[data-testid=self-reveal-hint]')), `${tag} says the Gift (QR + code) stays with the buyer`);
      const marks = await page.locator('[data-testid=checkout-stepper]:visible [data-step]').evaluateAll((els) => els.map((e) => e.dataset.state));
      ok(marks.length === 2 && marks[0] === 'done' && marks[1] === 'active', `${tag} stepper Personalisation done, Checkout active (${marks})`);
      ok((await hscroll(page)) <= 0, `${tag} Step 3 with Reveal: no horizontal scroll`);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/step3-added-${locale}-${theme}.png`, fullPage: true });

      // paying needs the Reveal recipient (a guest buyer's own email is checked first, so fill it in: this step tests the Reveal fields)
      await page.fill('#buyerEmail', 'koper@example.invalid');
      await page.locator('#termsAccepted').check();
      await page.locator('[data-testid^=pay-button]:visible').first().click();
      await page.waitForTimeout(300);
      ok(st.pays.length === 0, `${tag} no payment without the Reveal recipient`);
      ok((await text(page, '[data-testid=self-reveal-recipient]')).includes(T.errName), `${tag} name error shown`);
      await page.fill('#revealRecipientName', 'Mam');
      await page.fill('#revealRecipientEmail', 'not-an-email');
      await page.locator('[data-testid^=pay-button]:visible').first().click();
      await page.waitForTimeout(300);
      ok(st.pays.length === 0 && (await text(page, '[data-testid=self-reveal-recipient]')).includes(T.errEmail), `${tag} email error shown, still no payment`);
      await page.fill('#revealRecipientEmail', 'Mam@Example.invalid');
      await page.locator('#revealRecipientName').focus(); // blur the email field: saved on the order
      ok(await waitFor(() => st.intent.reveal_recipient_email === 'mam@example.invalid' && st.intent.reveal_recipient_name === 'Mam'), `${tag} Reveal recipient saved on blur (${st.intent.reveal_recipient_email})`);
      ok(!st.intent.recipient_email && st.intent.is_gift === false, `${tag} the Reveal recipient is never the owner (recipient_email empty, is_gift false)`);

      // preview
      await page.getByTestId('self-reveal-preview').click();
      await page.getByTestId('reveal-preview-overlay').waitFor({ timeout: 8000 });
      await page.getByTestId('reveal-preview-close').click();
      ok(page.url().includes('/payment') && (await page.inputValue('#revealRecipientName')) === 'Mam', `${tag} closing the preview keeps Step 3 and its fields`);

      // edit -> Step 2 with the card kept -> back to Step 3 with the fields kept
      await page.getByTestId('self-reveal-edit').click();
      await page.waitForURL(/\/personalise\/self\?flow=editor/, { timeout: NAV_MS });
      await ed.waitFor({ timeout: NAV_MS });
      await page.getByTestId('card-next').click();
      ok((await text(page, '[data-testid=card-back-message]')) === MSG, `${tag} Edit reopens the editor with the typed message`);
      await page.locator('[data-testid=card-editor] [data-testid=checkout-continue]').click();
      await page.waitForURL(/\/payment/, { timeout: NAV_MS });
      await page.getByTestId('self-review').waitFor({ timeout: NAV_MS });
      ok((await page.inputValue('#revealRecipientName')) === 'Mam' && (await page.inputValue('#revealRecipientEmail')) === 'mam@example.invalid', `${tag} the Reveal recipient is kept across the steps`);

      // remove -> back to no Reveal (and the price without anything extra); adding again brings the card back
      await page.getByTestId('self-reveal-remove').click();
      ok(await waitFor(async () => (await page.getByTestId('self-reveal').getAttribute('data-state')) === 'empty'), `${tag} Remove: back to the optional Reveal`);
      ok(st.patches.at(-1)?.personalisation_mode === 'none' && !st.intent.reveal_recipient_email, `${tag} Remove saved: without Gift Reveal, no Reveal recipient`);
      pay = await bodyText(page);
      ok(/101[,.]99/.test(pay), `${tag} price after Remove: €101,99`);
      await page.getByTestId('self-reveal-add').click();
      await page.waitForURL(/\/personalise\/self\?flow=editor/, { timeout: NAV_MS });
      await ed.waitFor({ timeout: NAV_MS });
      await page.getByTestId('card-next').click();
      ok((await text(page, '[data-testid=card-back-message]')) === MSG, `${tag} adding the Reveal again brings the typed message back`);
      await page.locator('[data-testid=card-editor] [data-testid=checkout-continue]').click();
      await page.waitForURL(/\/payment/, { timeout: NAV_MS });
      await page.getByTestId('self-review').waitFor({ timeout: NAV_MS });

      // pay: the order carries the Reveal recipient, the buyer keeps the Gift
      await page.fill('#revealRecipientName', 'Mam');
      await page.fill('#revealRecipientEmail', 'mam@example.invalid');
      if (!(await page.inputValue('#buyerEmail').catch(() => ''))) await page.fill('#buyerEmail', 'koper@example.invalid');
      await page.locator('#termsAccepted').check();
      await page.locator('[data-testid^=pay-button]:visible').first().click();
      ok(await waitFor(() => st.pays.length === 1), `${tag} payment starts once the Reveal recipient is filled in`);
      const paid = st.pays[0]?.intent ?? {};
      ok(paid.is_gift === false && paid.personalisation_mode === 'editor' && paid.reveal_recipient_name === 'Mam' && paid.reveal_recipient_email === 'mam@example.invalid' && !paid.recipient_email, `${tag} paid order: Self Receive + Reveal to Mam, no owner change`);
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }

  // ── Zelf ontvangen "Wijzigen" returns to the Gift page ──
  {
    Object.assign(st, { intent: null, creates: 0, patches: [], pays: [] });
    const { ctx, page, errs } = await newPage(locale, 390);
    await page.goto(`${APP}/gift/g-100`, { waitUntil: 'networkidle' });
    await page.locator('[data-testid=gift-cta] [data-testid=gift-cta-self]').click({ timeout: NAV_MS });
    await page.getByTestId('self-review').waitFor({ timeout: NAV_MS });
    // with a Gift Reveal added, going back to the Gift page and choosing Zelf ontvangen again keeps it (no data lost)
    await page.getByTestId('self-reveal-add').click();
    await page.getByTestId('card-type-card').click({ timeout: NAV_MS }); // V9: choose the Personal card on Step 2
    await page.getByTestId('card-editor').waitFor({ timeout: NAV_MS });
    await page.getByTestId('card-next').click();
    await page.locator('[data-testid=card-editor] [data-testid=checkout-continue]').click();
    await page.waitForURL(/\/payment/, { timeout: NAV_MS });
    await page.getByTestId('self-review').waitFor({ timeout: NAV_MS });
    await page.getByTestId('self-confirm-change').click();
    await page.waitForURL(/\/gift\/g-100/, { timeout: NAV_MS }).catch(() => {});
    ok(/\/gift\/g-100/.test(page.url()), `${locale} "Wijzigen" on Zelf ontvangen goes back to the Gift page`);
    await page.locator('[data-testid=gift-cta] [data-testid=gift-cta-self]').click({ timeout: NAV_MS });
    await page.waitForURL(/\/payment/, { timeout: NAV_MS }).catch(() => {});
    await page.getByTestId('self-review').waitFor({ timeout: NAV_MS }).catch(() => {});
    ok(page.url().includes('/payment') && (await page.getByTestId('self-reveal').getAttribute('data-state').catch(() => null)) === 'added', `${locale} Zelf ontvangen again: straight back to Step 3 with the Gift Reveal kept`);
    ok(errs.length === 0, `${locale} change: no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }

  // ── the Reveal-only page: an opening counts only from the emailed link ──
  {
    st.opened = 0;
    const { ctx, page, errs } = await newPage(locale, 390);
    await page.goto(`${APP}/reveal-share/${SHARE_TOKEN}`, { waitUntil: 'networkidle' });
    await page.getByTestId('share-reveal').waitFor({ timeout: NAV_MS });
    await page.waitForTimeout(500);
    ok(st.opened === 0, `${locale} the buyer's own view of the share link is not counted`);
    await page.goto(`${APP}/reveal-share/${SHARE_TOKEN}?via=email`, { waitUntil: 'networkidle' });
    await page.getByTestId('share-reveal').waitFor({ timeout: NAV_MS });
    ok(await waitFor(() => st.opened === 1), `${locale} opening from the email marks the Reveal opened (${st.opened})`);
    const body = await page.locator('body').innerText();
    ok(!/\bQR\b|Gift-code|gift code/i.test(body) && await page.locator('img[alt*="QR" i], canvas').count() === 0, `${locale} share page shows no QR / Gift code`);
    ok(errs.length === 0, `${locale} share: no page errors ${errs.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
}

await browser.close();
api.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
