/**
 * scripts/verify-greeting-cards-a1.mjs - A1 (15 greeting cards) in a real browser against a running local-gifts build, with every API call mocked: nothing
 * reaches a backend or database. Covers the card picker and moments, live preview, reset, language drafts, refresh, escaping, overflow, missing art,
 * a failed save, a sold pre-A1 card, and the one-page-at-a-time inside.
 *
 * Usage: node scripts/verify-greeting-cards-a1.mjs 3341     (next start -p 3341). Optional: SHOTS=<dir> for screenshots.
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const BASE = `http://localhost:${process.argv[2] || '3341'}`;
const SHOTS = process.env.SHOTS;
const { templates: T, moments: M } = JSON.parse(readFileSync(new URL('./fixtures/greeting-cards-a1.json', import.meta.url)));
let pass = 0; let fail = 0;
const check = (l, c, x = '') => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : x); if (c) pass += 1; else fail += 1; };
const GIFT = { id: 'g1', type: 'offer', status: 'published', title_nl: 'Diner bij Noor', title_en: 'Dinner at Noor', description_nl: 'Drie gangen', description_en: 'Three courses', price_cents: 5000, value_cents: null, image_url: '/gift-fallback.png', images: [], location: { id: 'l1', name: 'Bistro Noor', address: 'Kerkstraat 1', images: [], city: { name: 'Zandvoort' } } };
const TAX = { occasions: [{ id: 'o1', label_en: 'Birthday', label_nl: 'Verjaardag', icon_key: 'gift' }, { id: 'o2', label_en: 'Just because', label_nl: 'Zomaar', icon_key: 'heart' }] };

async function mockedContext(browser, { viewport = { width: 1280, height: 950 }, locale = 'nl', failPatch = () => false, blockArt = false } = {}) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript((l) => { if (!localStorage.getItem('lg_locale')) localStorage.setItem('lg_locale', l); }, locale);
  await ctx.route('**/auth/v1/**', (r) => r.abort());
  const state = { intent: null, patches: [] };
  if (blockArt) await ctx.route('**/greeting-cards/**', (r) => r.abort());
  await ctx.route('http://localhost:3001/**', (r) => {
    const req = r.request(); const p = new URL(req.url()).pathname; const m = req.method();
    const j = (b, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(b) });
    if (m === 'OPTIONS') return j({});
    if (p === '/api/lg/card-templates') return j({ templates: T, moments: M, default_template_code: 'CARD09' });
    if (p.endsWith('/checkout/intent') && m === 'POST') { state.intent = { intent_id: 'i1', status: 'open', gift_id: 'g1', is_gift: false, locale: 'nl', amount_cents: 5000, service_fee_cents: 199, video_fee_cents: 0 }; return j(state.intent, 201); }
    if (p.includes('/checkout/intent/i1') && m === 'PATCH') {
      const body = req.postDataJSON();
      state.patches.push(body);
      if (failPatch(state)) return j({ error: 'Saving failed' }, 500);
      const tpl = T.find((t) => t.id === body.card_template_id);
      state.intent = { ...state.intent, ...body, card_content_version: tpl?.content_version ?? null };
      return j(state.intent);
    }
    if (p.includes('/checkout/intent/i1')) return j(state.intent ?? {});
    if (p.includes('/gifts/g1')) return j(GIFT);
    if (p.includes('taxonomy')) return j(TAX);
    return j({});
  });
  return { ctx, state };
}

async function toEditor(page, { fresh = true } = {}) {
  await page.goto(`${BASE}/checkout/g1/personalise/now`, { waitUntil: 'networkidle' });
  if (fresh) {
    await page.fill('#recipientName', 'Sophie');
    await page.fill('#recipientEmail', 'sophie@stub.invalid');
    await page.fill('#recipientEmailConfirm', 'sophie@stub.invalid');
    await page.getByRole('button', { name: /Verder|Doorgaan|Continue|Volgende|Next/ }).last().click();
  }
  await page.waitForSelector('[data-testid=giftcard-editor]', { timeout: 10000 });
}
// A reload starts on the Recipient step, where the email is confirmed again (existing behaviour).
async function reEnter(page) {
  await page.waitForSelector('#recipientEmailConfirm');
  await page.fill('#recipientEmailConfirm', 'sophie@stub.invalid');
  await page.getByRole('button', { name: /Verder|Doorgaan|Continue|Volgende|Next/ }).last().click();
  await page.waitForSelector('[data-testid=giftcard-editor]');
}
const frontTitle = (page) => page.locator('[data-testid=giftcard-front-title]').innerText();

const browser = await chromium.launch();

// ── picker, moments, preview ──
{
  const { ctx, state } = await mockedContext(browser);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  let dialog = false; page.on('dialog', (d) => { dialog = true; d.dismiss(); });
  const art = []; page.on('request', (r) => { if (r.url().includes('/greeting-cards/')) art.push(r.url().split('/').pop()); });
  await toEditor(page);
  await page.waitForTimeout(600);
  check('editor loads thumbnails and one front, no inside art, no PNG', art.some((a) => a === 'thumb.webp') && !art.some((a) => a.startsWith('inside') || a === 'front.png') && art.filter((a) => a.startsWith('front')).length <= 2, art.join());
  check('all 15 cards in the picker', (await page.locator('[data-testid^=giftcard-pick-]').count()) === 15);
  check('default direct purchase card is CARD09 Botanic', (await page.getAttribute('[data-testid=giftcard-pick-CARD09]', 'aria-checked')) === 'true');
  check('nine moments plus All cards', (await page.locator('[data-testid^=giftcard-moment-]').count()) === 10);
  check('front shows default text NL', (await frontTitle(page)).replace(/\s+/g, ' ') === 'Speciaal voor jou');
  for (const mo of M) {
    await page.click(`[data-testid=giftcard-moment-${mo.key}]`);
    const order = await page.$$eval('[data-testid^=giftcard-pick-]', (els) => els.map((e) => e.dataset.testid.replace('giftcard-pick-', '')));
    check(`moment ${mo.key}: top three first, in order, all 15 remain`, order.slice(0, 3).join() === mo.card_codes.join() && new Set(order).size === 15, order.join());
  }
  await page.click('[data-testid=giftcard-moment-all]');
  await page.click('[data-testid=giftcard-pick-CARD03]');
  check('picking a card shows its default title', (await frontTitle(page)).replace(/\s+/g, ' ') === 'Van harte!');
  check('its subtitle in the field', (await page.inputValue('#cardSubtitle')) === T[2].subtitle_nl);
  check('its message in the field', (await page.inputValue('#personalMessage')) === T[2].message_nl);
  check('no sample names in the message', !/Sophie,|Emma/.test(await page.inputValue('#personalMessage')));

  await page.fill('#cardTitle', 'Hoera voor jou');
  await page.fill('#cardSubtitle', 'Eigen subtitel');
  await page.fill('#personalMessage', 'Mijn eigen bericht\nmet twee regels');
  await page.fill('#cardSender', 'Oma Jo');
  check('live front: title', (await frontTitle(page)).replace(/\s+/g, ' ') === 'Hoera voor jou');
  check('live front: subtitle', (await page.locator('[data-testid=giftcard-front-subtitle]').innerText()) === 'Eigen subtitel');
  await page.click('[data-testid=giftcard-tab-inside]');
  await page.waitForSelector('[data-testid=giftcard-inside]');
  check('live inside: message', (await page.locator('[data-testid=giftcard-message]').innerText()).includes('Mijn eigen bericht'));
  check('inside uses the real recipient', (await page.locator('[data-testid=giftcard-greeting]').innerText()) === 'Lieve Sophie,');
  check('inside uses the real sender', (await page.locator('[data-testid=giftcard-sender]').innerText()) === 'Liefs, Oma Jo');
  check('inside shows the real Gift, not a sample', (await page.locator('[data-testid=giftcard-gift-title]').first().innerText()) === 'Diner bij Noor');
  check('inside shows the real business', (await page.locator('[data-testid=giftcard-gift-business]').first().innerText()) === 'Bistro Noor');
  await page.waitForTimeout(900);
  const last = state.patches.at(-1);
  check('saved on the order: card, front text, subtitle, message, sender', last.card_template_id === T[2].id && last.card_title === 'Hoera voor jou' && last.card_subtitle === 'Eigen subtitel' && last.personal_message.startsWith('Mijn eigen') && last.sender_name === 'Oma Jo', JSON.stringify(last));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editor-desktop.png`, fullPage: true });

  // refresh keeps the edits
  await page.reload({ waitUntil: 'networkidle' });
  await reEnter(page);
  check('refresh: front text kept', (await page.inputValue('#cardTitle')) === 'Hoera voor jou');
  check('refresh: subtitle kept', (await page.inputValue('#cardSubtitle')) === 'Eigen subtitel');
  check('refresh: message kept', (await page.inputValue('#personalMessage')).startsWith('Mijn eigen bericht'));
  check('refresh: card kept', (await page.getAttribute('[data-testid=giftcard-pick-CARD03]', 'aria-checked')) === 'true');

  // language: edits never overwritten
  await page.evaluate(() => localStorage.setItem('lg_locale', 'en'));
  await page.reload({ waitUntil: 'networkidle' });
  await reEnter(page);
  check('EN: this language gets its own default', (await page.inputValue('#cardTitle')) === T[2].title_en, await page.inputValue('#cardTitle'));
  check('EN: told the other language is kept', (await page.locator('[data-testid=giftcard-other-lang]').count()) === 1);
  await page.fill('#cardTitle', 'Hooray');
  await page.waitForTimeout(800);
  await page.evaluate(() => localStorage.setItem('lg_locale', 'nl'));
  await page.reload({ waitUntil: 'networkidle' });
  await reEnter(page);
  check('back to NL: NL edit restored, not translated', (await page.inputValue('#cardTitle')) === 'Hoera voor jou', await page.inputValue('#cardTitle'));
  check('back to NL: NL message restored', (await page.inputValue('#personalMessage')).startsWith('Mijn eigen bericht'));

  // the language toggle on the page itself, no reload
  await page.getByRole('radio', { name: /^EN$|English/ }).or(page.getByRole('button', { name: /^EN$/ })).first().click();
  await page.waitForFunction(() => document.querySelector('#cardTitle')?.value === 'Hooray');
  check('toggle to EN in place: the EN edit comes back', true);
  await page.getByRole('radio', { name: /^NL$|Nederlands/ }).or(page.getByRole('button', { name: /^NL$/ })).first().click();
  await page.waitForFunction(() => document.querySelector('#cardTitle')?.value === 'Hoera voor jou');
  check('toggle to NL in place: the NL edit comes back', true);

  // reset
  await page.click('[data-testid=giftcard-reset]');
  check('reset asks first', (await page.locator('[data-testid=giftcard-reset-confirm]').count()) === 1);
  await page.click('[data-testid=giftcard-reset-no]');
  check('reset: keep my text keeps it', (await page.inputValue('#cardTitle')) === 'Hoera voor jou');
  await page.click('[data-testid=giftcard-reset]');
  await page.click('[data-testid=giftcard-reset-yes]');
  check('reset: default text back', (await page.inputValue('#cardTitle')) === T[2].title_nl && (await page.inputValue('#personalMessage')) === T[2].message_nl);
  check('reset: button gone with nothing edited', (await page.locator('[data-testid=giftcard-reset]').count()) === 0);

  // escaping
  await page.fill('#cardTitle', '<img src=x onerror=alert(1)>');
  await page.fill('#personalMessage', '<script>alert(2)</script><b>vet</b>');
  await page.click('[data-testid=giftcard-tab-front]');
  check('title shown as text', (await frontTitle(page)).includes('<img src=x'));
  check('no injected element on the front', (await page.locator('[data-testid=giftcard-front-title] img').count()) === 0);
  await page.click('[data-testid=giftcard-tab-inside]');
  check('message shown as text', (await page.locator('[data-testid=giftcard-message]').innerText()).includes('<script>'));
  check('no injected element inside', (await page.locator('[data-testid=giftcard-message] b, [data-testid=giftcard-message] script').count()) === 0);
  await page.waitForTimeout(300);
  check('no alert fired', !dialog);

  // too many lines
  await page.fill('#personalMessage', Array(18).fill('regel').join('\n'));
  await page.selectOption?.('#none', '').catch(() => {});
  const occasion = page.getByText('Verjaardag').first();
  if (await occasion.count()) await occasion.click();
  await page.getByRole('button', { name: /Verder|Doorgaan|Continue|Volgende|Next/ }).last().click();
  await page.waitForSelector('[data-testid=giftcard-message-error]', { timeout: 4000 }).catch(() => {});
  check('too many lines: localized correction, stays on the step', (await page.locator('[data-testid=giftcard-message-error]').innerText().catch(() => '')).includes('past niet'));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// ── overflow on the rendered card, every card, narrow and wide ──
{
  const LONG_TITLE = 'W'.repeat(60); const SPACED = 'Een hele lange tekst voor op de kaart die zestig tekens haalt';
  const LONG_MSG = `${'Lieve mensen, dit is een lange tekst met 😀 emoji en woorden. '.repeat(8)}`.slice(0, 500);
  for (const [name, viewport] of [['phone', { width: 360, height: 760 }], ['desktop', { width: 1280, height: 900 }]]) {
    const ctx = await browser.newContext({ viewport });
    await ctx.route('**/auth/v1/**', (r) => r.abort());
    let cur;
    await ctx.route('http://localhost:3001/**', (r) => {
      const p = new URL(r.request().url()).pathname;
      const j = (b) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(b) });
      const base = { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'S'.repeat(50), recipient_name: 'Sophie', personal_message: LONG_MSG, locale: 'nl', card: { template_code: cur.t.code, theme: cur.t.theme, art_version: 'a1-v1', title: cur.title, subtitle: 'x'.repeat(60), content_version: 2 } };
      if (p.endsWith('/teaser')) return j(base);
      if (p.includes('/api/lg/reveal/')) return j({ ...base, type: 'offer', gift: { title_nl: 'Een Gift met een hele lange naam die maar door blijft gaan zonder einde in zicht', title_en: 'x', description_nl: 'Omschrijving', image_url: null }, location: { id: 'l', name: 'Bistro Noor', images: [] } });
      return j({});
    });
    const page = await ctx.newPage();
    let bad = [];
    for (const t of T) for (const title of [LONG_TITLE, SPACED]) {
      cur = { t, title };
      await page.goto(`${BASE}/gifts/reveal/x${t.code}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid=card-landing-front]');
      await page.evaluate(() => document.fonts.ready);
      const r = await page.evaluate(() => {
        const card = document.querySelector('[data-testid=card-landing-front]').getBoundingClientRect();
        const ti = document.querySelector('[data-testid=card-landing-front-title]').getBoundingClientRect();
        const su = document.querySelector('[data-testid=card-landing-front-subtitle]').getBoundingClientRect();
        return { in: ti.left >= card.left && ti.right <= card.right && ti.top >= card.top && su.bottom <= card.bottom && su.right <= card.right };
      });
      if (!r.in) bad.push(`${t.code} front ${title.slice(0, 5)}`);
    }
    check(`${name}: long and unbroken front text stays on all 15 cards`, bad.length === 0, bad.join());
    bad = [];
    for (const t of T) {
      cur = { t, title: 'Titel' };
      await page.goto(`${BASE}/gifts/reveal/x${t.code}`, { waitUntil: 'networkidle' });
      await page.click('[data-testid=card-open]');
      await page.waitForSelector('[data-testid=giftcard-inside]');
      await page.waitForTimeout(700);
      const r = await page.evaluate(() => {
        const a = document.querySelector('[data-testid=giftcard-message-area]');
        const doc = document.documentElement;
        return { clip: a.scrollHeight - a.clientHeight, wide: doc.scrollWidth - doc.clientWidth };
      });
      if (r.clip > 1 || r.wide > 0) bad.push(`${t.code} ${JSON.stringify(r)}`);
    }
    check(`${name}: a full 500-character message fits the page on all 15 cards`, bad.length === 0, bad.join());
    await ctx.close();
  }
}

// ── inside on a phone: one page at a time ──
{
  const { ctx } = await mockedContext(browser, { viewport: { width: 390, height: 844 } });
  await ctx.route('http://localhost:3001/api/lg/reveal/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    const b = { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Emma', recipient_name: 'Sophie', personal_message: 'Tekst', locale: 'nl', card: { template_code: 'CARD05', theme: 'a1_blush', art_version: 'a1-v1', title: 'Voor iemand bijzonders', subtitle: 'Met liefde gegeven.', content_version: 2 } };
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(p.endsWith('/teaser') ? b : { ...b, type: 'offer', gift: GIFT, location: GIFT.location }) });
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/gifts/reveal/phone`, { waitUntil: 'networkidle' });
  await page.click('[data-testid=card-open]');
  await page.waitForSelector('[data-testid=giftcard-inside]');
  await page.waitForTimeout(700);
  check('phone: message page visible, gift page not', (await page.locator('[data-testid=giftcard-message]').isVisible()) && !(await page.locator('[data-testid=giftcard-gift]').isVisible()));
  await page.click('[data-testid=giftcard-page-gift]');
  check('phone: tab goes to the gift page', (await page.locator('[data-testid=giftcard-gift]').isVisible()) && !(await page.locator('[data-testid=giftcard-message]').isVisible()));
  const size = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-testid=giftcard-gift-title]')).fontSize));
  check('phone: gift title at a readable size', size >= 14, String(size));
  await page.focus('[data-testid=giftcard-page-message]');
  await page.keyboard.press('Enter');
  check('phone: pages work from the keyboard', await page.locator('[data-testid=giftcard-message]').isVisible());
  await ctx.close();
}

// ── editor and preview sheet on a phone ──
{
  const { ctx } = await mockedContext(browser, { viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await toEditor(page);
  await page.fill('#cardTitle', 'Live op de telefoon');
  await page.locator('button:visible', { hasText: /Bekijk.*kaart|voorbeeld|Preview/i }).first().click();
  // the desktop column stays in the DOM, hidden: the sheet's copy is the visible one
  await page.locator('[data-testid=giftcard-front]:visible').first().waitFor();
  check('phone: preview sheet shows the live title', (await page.locator('[data-testid=giftcard-front-title]:visible').first().innerText()).replace(/\s+/g, ' ') === 'Live op de telefoon');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('phone: no sideways page scroll', wide <= 0, String(wide));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editor-mobile-preview.png` });
  await ctx.close();
}

// ── a Gift sold before A1 ──
{
  const { ctx } = await mockedContext(browser);
  const art = [];
  await ctx.route('**/greeting-cards/**', (r) => { art.push(r.request().url()); r.abort(); });
  await ctx.route('http://localhost:3001/api/lg/reveal/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    const b = { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Oma', recipient_name: 'Sophie', personal_message: 'Gefeliciteerd lieverd', locale: 'nl', card: { template_code: 'CARD01', theme: 'birthday', art_version: null, title: 'Gefeliciteerd!', subtitle: 'Op een dag vol plezier', content_version: 1 } };
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(p.endsWith('/teaser') ? b : { ...b, type: 'offer', gift: GIFT, location: GIFT.location }) });
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/gifts/reveal/old`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid=card-landing-front]');
  check('sold CARD01: old drawn Birthday card', (await page.getAttribute('[data-testid=card-landing-front]', 'data-theme')) === 'birthday');
  check('sold CARD01: its own title', (await page.locator('[data-testid=card-landing-front]').innerText()).includes('Gefeliciteerd!'));
  if (SHOTS) await page.locator('[data-testid=card-landing-front]').screenshot({ path: `${SHOTS}/sold-card01-front.png` });
  await page.click('[data-testid=card-open]');
  await page.waitForSelector('[data-testid=giftcard-inside]');
  check('sold CARD01: old inside, old sign-off', (await page.locator('[data-testid=giftcard-sender]').innerText()) === 'Van Oma');
  check('sold CARD01: no new art requested', art.length === 0, art.join());
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sold-card01-inside.png` });
  await ctx.close();
}

// ── missing art, failed save ──
{
  const { ctx, state } = await mockedContext(browser, { blockArt: true, failPatch: (s) => s.patches.length === 2 });
  const page = await ctx.newPage();
  await toEditor(page);
  await page.click('[data-testid=giftcard-pick-CARD12]');
  await page.waitForTimeout(600);
  check('art missing: text still on the card', (await frontTitle(page)).replace(/\s+/g, ' ') === 'Op naar avontuur');
  check('art missing: selection kept', (await page.getAttribute('[data-testid=giftcard-pick-CARD12]', 'aria-checked')) === 'true');
  await page.fill('#cardTitle', 'Bewaard');
  await page.waitForTimeout(900);
  check('failed save: text stays in the form', (await page.inputValue('#cardTitle')) === 'Bewaard');
  await page.fill('#cardTitle', 'Bewaard 2');
  await page.waitForTimeout(900);
  check('next save goes through after a failure', state.patches.at(-1).card_title === 'Bewaard 2', JSON.stringify(state.patches.map((x) => x.card_title)));
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
