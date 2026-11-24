// ONE MASTER 13 Nov 2026 §07 / R1-R4 - the sender's Gift Reveal preview in checkout, real browser, NL + EN, phone / tablet / desktop.
// RV-01 (Give birthday preselects the V10 key), RV-02 (no Give occasion: Universal), RV-04 (open 1-4 separately, each change action
// returns to the existing field, edits show on re-preview, "Wijzig Gift" keeps the draft with a new amount), RV-05 (slide 3 only plays on
// demand; "Bekijk volledig" runs the sequence and lands on 4), RV-07 (no code / QR / expiry / balance before purchase), RV-08 (sizes,
// 500 characters, long names). Production build on :3100, stateful backend stub on :3001, every other host aborted.
import http from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const API_PORT = Number(process.env.API_PORT || 3001); // V16: APP / API_PORT override the ports (the browser rewrites :3001 to API_PORT)
const SHOTS = process.env.SHOTS || '/tmp/reveal-preview-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };
const V11 = JSON.parse(readFileSync(process.env.V11_JSON || new URL('../../../../CLient /Nov 13/LocalGifts_Gift_Reveal_V11_TEKSTEN_EN_PREVIEW/04_DATA/occasions_nl_en.json', import.meta.url), 'utf8'));
const map = { overline: 'overline', headlineBlack: 'headline_black', headlineAccent: 'headline_accent', previewLabel: 'preview_label', previewText: 'preview_text' };
const OCC = V11.occasions.map((o, i) => {
  const copy = {}; for (const loc of ['nl', 'en']) { copy[loc] = { icon_alt: o.i18n[loc].name }; for (const [a, b] of Object.entries(map)) copy[loc][b] = o.i18n[loc][a]; }
  return { key: o.key, value: o.key === 'occasion.general' ? 'Any occasion' : o.i18n.en.name, label_nl: o.i18n.nl.name, label_en: o.i18n.en.name, category_key: o.categoryKey, icon_asset: o.iconAsset.split('/').pop(), icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: i < 7 && i > 0 ? i : null, is_default: o.key === 'occasion.general', copy };
});
const BDAY = OCC.find((o) => o.key === 'occasion.verjaardag');
const XMAS = OCC.find((o) => o.key === 'occasion.kerstmis');
const GIFT = { id: 'g-multi', type: 'value', status: 'published', availability_state: 'live', title_nl: 'Cadeautegoed', title_en: 'Gift Credit', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [2500, 5000, 7500], flexible_markup_cents: 0, validity_days: 730, images: [], inclusions: [], location: { id: 'loc-1', name: 'Bistro Noor', city: { name: 'Haarlem' } } };

let intent = null; let creates = 0; const patches = [];
const api = http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': 'content-type,authorization,x-lg-locale,idempotency-key', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (code, json) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(json)); };
  const body = await new Promise((r) => { let d = ''; req.on('data', (c) => { d += c; }); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); });
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/api/lg/gifts/g-multi') return send(200, GIFT);
  if (p === '/api/lg/occasions') return send(200, { default_key: 'occasion.general', occasions: OCC, categories: [] });
  if (p === '/api/lg/checkout/intent' && req.method === 'POST') {
    creates += 1;
    intent = { intent_id: `int-${creates}`, status: 'open', gift_id: 'g-multi', is_gift: true, delivery_mode: 'now', selected_value_cents: body.selected_value_cents ?? 2500, amount_cents: body.selected_value_cents ?? 2500, gift_amount_cents: body.selected_value_cents ?? 2500, service_fee_cents: 0, video_fee_cents: 0, payment_fee_cents: 0, locale: body.locale ?? 'nl', recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: null };
    return send(201, intent);
  }
  const m = p.match(/^\/api\/lg\/checkout\/intent\/(int-\d+)$/);
  if (m) {
    if (!intent || intent.intent_id !== m[1]) return send(404, { error: 'not found' });
    if (req.method === 'PATCH') {
      patches.push(body);
      const { gift_id: _g, ...rest } = body; // eslint-disable-line no-unused-vars
      intent = { ...intent, ...rest };
      if (body.selected_value_cents) intent = { ...intent, amount_cents: body.selected_value_cents, gift_amount_cents: body.selected_value_cents };
    }
    return send(200, intent);
  }
  if (p.startsWith('/api/lg/cms')) return send(200, {});
  if (p === '/api/lg/give/taxonomy') return send(200, { categories: [], preferences: [], occasions: [] });
  if (p === '/api/business/me') return send(401, {});
  return send(200, []);
});
await new Promise((r) => api.listen(API_PORT, r));

const LONG = 'Maximiliaan-Alexander van der Westhuizen';
const MSG = `Lieve ${LONG}, `.concat('dit is een heel lang bericht om te zien of alles netjes past. '.repeat(10)).slice(0, 500);
const L = {
  nl: { row: 'Bekijk jouw Gift Reveal', next: 'Doorgaan', tabs: ['Opening', 'Kaart', 'Uitpakken', 'Jouw Gift'], changeOcc: 'Wijzig gelegenheid', editMsg: 'Bewerk bericht', changeGift: 'Wijzig Gift', play: 'Speel af', full: 'Bekijk volledig' },
  en: { row: 'View your Gift Reveal', next: 'Continue', tabs: ['Opening', 'Card', 'Unwrapping', 'Your Gift'], changeOcc: 'Change occasion', editMsg: 'Edit message', changeGift: 'Change Gift', play: 'Play', full: 'View full' },
};

const browser = await engine.launch();
const WIDTHS = (process.env.WIDTHS || '320,375,430,768,1280').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    for (const scenario of ['birthday', 'none']) {
      if (scenario === 'none' && width !== 375) continue; // RV-02 once per locale is enough
      const T = L[locale]; const tag = `${width}px ${locale} ${scenario}`;
      intent = null; creates = 0; patches.length = 0;
      const ctx = await browser.newContext(ctxOptions(width, 860));
      await ctx.addInitScript(({ l, give }) => {
        localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
        if (give && !sessionStorage.getItem('lg-give3-answers')) sessionStorage.setItem('lg-give3-answers', JSON.stringify({ state: { momentKey: 'birthday' }, version: 0 }));
      }, { l: locale, give: scenario === 'birthday' });
      await ctx.route('**/*', (r) => {
        const u = new URL(r.request().url());
        if (u.hostname !== 'localhost') return r.abort();
        if (u.port === '3001' && API_PORT !== 3001) { u.port = String(API_PORT); return r.continue({ url: u.toString() }); }
        return r.continue();
      });
      const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
      await page.goto(`${APP}/checkout/g-multi/personalise/now?amount=2500`, { waitUntil: 'networkidle' });
      await page.locator('#recipientName').waitFor({ timeout: 20000 });
      await page.fill('#recipientName', LONG);
      await page.fill('#recipientEmail', 'ontvanger@example.invalid');
      await page.fill('#recipientEmailConfirm', 'ontvanger@example.invalid');
      await page.getByRole('button', { name: new RegExp(`^${T.next}`) }).last().click();
      // Gift Flow V4.4 (18 Nov): the four-slide preview opens from the card editor's Kaart tab ("Bekijk volledig"), below the video.
      await page.getByTestId('card-tab-card').waitFor({ timeout: 15000 });
      await page.getByTestId('card-tab-card').click();
      const row = page.getByTestId('card-view-full');
      await row.waitFor({ timeout: 15000 });
      const rowBox = await row.boundingBox(); const videoBox = await page.locator('#checkout-video').boundingBox();
      ok(rowBox && videoBox && rowBox.y > videoBox.y, `${tag} "Bekijk volledig" sits below the video, above Volgende`);
      // RV-01 / RV-02: which occasion is selected
      await row.click();
      const ov = page.getByTestId('reveal-preview-overlay');
      await ov.waitFor();
      const s1 = (await ov.innerText()).replace(/\s+/g, ' ');
      const want = scenario === 'birthday' ? BDAY : OCC[0];
      // #24 (24 Nov 2026): slide 1 no longer has a fixed occasion headline above the card; the chosen occasion shows on the card (its own
      // texts, or the V16 text it maps to) and in the "Voor ... · occasion" line
      const occName = locale === 'nl' ? want.label_nl : want.label_en;
      ok(want.is_default ? s1.includes(want.copy[locale].headline_black) : s1.includes(occName), `${tag} RV-0${scenario === 'birthday' ? 1 : 2}: slide 1 shows ${want.key}`);
      ok(s1.includes(LONG), `${tag} slide 1 uses the real recipient name`);
      ok(!/€|Bistro Noor|ontvanger@/.test(await page.getByTestId('reveal-preview-body').innerText()), `${tag} slide 1 never shows the Gift, amount, business or email`);
      const tabs = (await page.locator('[data-testid^=reveal-preview-tab-]').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
      ok(tabs.length === 4 && T.tabs.every((l, i) => tabs[i].includes(`${i + 1}/4`) && tabs[i].includes(l)), `${tag} four slide tabs ${tabs.join(' | ')}`);
      if (scenario === 'none') { ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await ctx.close(); continue; }

      // RV-04: change occasion from slide 1 -> existing picker; pick Kerstmis; reopen shows it
      await page.getByTestId('reveal-preview-action-occasion').click();
      await page.waitForTimeout(400);
      ok(await ov.count() === 0, `${tag} change occasion closes the preview`);
      const focused = await page.evaluate(() => !!document.activeElement?.closest('#checkout-occasion'));
      ok(focused, `${tag} focus lands in the existing occasion picker`);
      const xmasLabel = locale === 'nl' ? XMAS.label_nl : XMAS.label_en;
      const xmasBtn = page.locator('#checkout-occasion').getByRole('button', { name: new RegExp(xmasLabel) }).first();
      if (await xmasBtn.count()) await xmasBtn.click();
      else { await page.locator('#checkout-occasion').getByRole('button', { name: /Alle momenten|All occasions/ }).first().click(); await page.getByRole('button', { name: new RegExp(xmasLabel) }).first().click(); }
      await page.waitForTimeout(400);
      await page.getByTestId('card-tab-card').click();
      await page.getByTestId('card-edit').click();
      await page.fill('#personalMessage', MSG);
      await page.getByTestId('card-edit-save').click();
      await page.waitForTimeout(200);
      await row.click(); await ov.waitFor();
      ok((await ov.innerText()).includes(locale === 'nl' ? XMAS.label_nl : XMAS.label_en), `${tag} re-preview slide 1 shows the new occasion (kerstmis)`);
      // slide 2: real message, no fake video stamp
      await page.getByTestId('reveal-preview-tab-2').click();
      await page.getByTestId('reveal-flip-card').click(); // V16: one card, the message is on its back
      const msgText = (await page.locator('[data-testid=reveal-message] .sr-only').textContent()).replace(/\s+/g, ' ').trim();
      ok(msgText === MSG.replace(/\s+/g, ' ').trim(), `${tag} slide 2: the full 500-character message (${msgText.length})`);
      ok(await page.getByTestId('reveal-video-stamp').count() === 0, `${tag} slide 2: no video stamp without a video`);
      await page.getByTestId('reveal-preview-action-message').click();
      await page.waitForTimeout(400);
      ok(await page.evaluate(() => document.activeElement?.id === 'personalMessage'), `${tag} edit message focuses the existing message field`);
      await page.getByTestId('card-edit-cancel').click(); // V4.4: the message field is the card's inline editor; leave it as it was
      // slide 3: rests until played; play -> lands on 4
      await row.click(); await ov.waitFor();
      await page.getByTestId('reveal-preview-tab-3').click(); await page.waitForTimeout(700);
      ok(await page.getByTestId('reveal-stage-3').getAttribute('data-phase') === 'idle' && await page.getByTestId('reveal-box').getAttribute('data-turns') === '0', `${tag} slide 3 does not play on a tab switch`);
      await page.getByTestId('reveal-preview-action-play').click();
      await page.waitForFunction(() => document.querySelector('[data-testid=gift-reveal-preview]')?.dataset.slide === '4', null, { timeout: 15000 }).catch(() => {});
      ok(await page.getByTestId('gift-reveal-preview').getAttribute('data-slide') === '4', `${tag} play runs the box and ends on slide 4`);
      // slide 4: real Gift, no issued data
      const s4 = (await page.getByTestId('reveal-preview-body').innerText()).replace(/\s+/g, ' ');
      ok(s4.includes('Bistro Noor') && s4.includes('€25'), `${tag} slide 4: real business + selected amount`);
      ok(!/Geldig t\/m|Valid until|LG-|QR|saldo|balance/i.test(s4) && await page.locator('[data-testid=reveal-preview-body] img[src^="data:image"]').count() === 0, `${tag} RV-07: slide 4 has no expiry, code, QR or balance`);
      ok(await page.getByTestId('reveal-view-voucher').count() === 0, `${tag} slide 4: no voucher/redeem button before purchase`);
      // full run: starts at 1 and ends at 4
      await page.getByTestId('reveal-preview-full').click();
      ok(await page.getByTestId('gift-reveal-preview').getAttribute('data-slide') === '1', `${tag} "${T.full}" starts at slide 1`);
      // V16: the envelope hands over to the card, the card turns, the back's CTA opens the box
      await page.waitForFunction(() => document.querySelector('[data-testid=gift-reveal-preview]')?.dataset.slide === '2', null, { timeout: 10000 });
      await page.getByTestId('reveal-flip-card').click(); await page.getByTestId('reveal-card-flip').click(); await page.waitForTimeout(950);
      await page.getByTestId('reveal-unwrap').click();
      await page.waitForFunction(() => document.querySelector('[data-testid=gift-reveal-preview]')?.dataset.slide === '4', null, { timeout: 15000 }).catch(() => {});
      ok(await page.getByTestId('gift-reveal-preview').getAttribute('data-slide') === '4', `${tag} full run plays slide 3 by itself and lands on 4`);
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag} overlay: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-slide4.png` });
      await page.getByTestId('reveal-preview-tab-1').click();
      ok(await page.getByTestId('reveal-preview-body').evaluate((e) => e.scrollTop) === 0, `${tag} each slide opens at its top`);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${SHOTS}/${width}-${locale}-slide1.png` });
      // Client answer 5 (19 Nov 2026): the box and Gift slides no longer carry an edit button ("Wijzig Gift" removed).
      await page.getByTestId('reveal-preview-tab-4').click();
      ok(await page.getByTestId('reveal-preview-action-gift').count() === 0, `${tag} slide 4 has no "${T.changeGift}" button (answer 5)`);
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}
await browser.close(); api.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
