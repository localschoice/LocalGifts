// Gift Flow V4.4 + V16 copy library (client packs 17-18 Nov 2026) in a real browser, NL + EN, phone widths. API mocked in-browser.
//   APP=http://localhost:3210 node scripts/verify-gift-flow-v44.mjs     (WIDTHS=375,390,430 default; ENGINE=firefox supported)
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions, ENGINE } from './lib/deviceEnv.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || `/tmp/gift-flow-v44-shots-${ENGINE}`;
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const occ = (key, value, nl, en, rank, copyNl, copyEn, isDefault = false) => ({
  key, value, label_nl: nl, label_en: en, category_key: 'c', icon_asset: '13_verjaardag.svg', icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: rank, is_default: isDefault,
  copy: {
    nl: { overline: 'JOUW DAG', headline_black: 'Vandaag draait', headline_accent: 'alles om jou', preview_label: copyNl[0], preview_text: copyNl[1], icon_alt: 'i' },
    en: { overline: 'YOUR DAY', headline_black: 'Today is', headline_accent: 'all about you', preview_label: copyEn[0], preview_text: copyEn[1], icon_alt: 'i' },
  },
});
const OCCS = [
  occ('occasion.general', 'Any occasion', 'Universeel', 'Any occasion', null, ['ZOMAAR', 'Iets voor jou'], ['JUST BECAUSE', 'Something for you'], true),
  occ('occasion.verjaardag', 'Birthday', 'Verjaardag', 'Birthday', 1, ['HIEP HIEP', 'Kaarsjes uit'], ['HAPPY BIRTHDAY', 'Candles out']),
  occ('occasion.bedankt', 'Thank you', 'Bedankt', 'Thank you', 2, ['DANK JE', 'Merci'], ['THANKS', 'Cheers']),
  occ('occasion.pasen', 'Easter', 'Pasen', 'Easter', 3, ['PASEN', 'Vrolijk Pasen'], ['EASTER', 'Happy Easter']),
];
const GIFT = { id: 'g-multi', type: 'value', status: 'published', availability_state: 'live', title_nl: 'Cadeautegoed', title_en: 'Gift Credit', price_cents: 2500, value_cents: 2500, is_flexible_value: true, enabled_value_cents: [2500, 5000], flexible_markup_cents: 0, validity_days: 730, images: [], inclusions: [], location: { id: 'loc-1', name: 'Bistro Noor', city: { name: 'Haarlem' } } };
const OFFER = { ...GIFT, id: 'offer1', type: 'offer', is_flexible_value: false, enabled_value_cents: null, price_cents: 5995, value_cents: null, home_delivery: { available: true, delivery_days: ['friday'], delivery_windows: [{ start: '17:00', end: '19:00' }], min_notice_hours: 24 } };
const FULL_V = { type: 'value', value_cents: 2500, balance_cents: 2500, status: 'delivered', expires_at: '2028-11-11T22:59:59Z', location: { name: 'Bistro Noor', city: { name: 'Haarlem' } }, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit' },
  voucher: { type: 'value', theme: 'blue', status: 'ACTIVE', business_name: 'Bistro Noor', city: 'Haarlem', slogan_nl: 'x', original_cents: 2500, remaining_cents: 2500, expires_at: '2028-11-11T22:59:59Z', gift_id: 'LG-TEST', gift_code: 'ABCD-EFGH' } };
const F07 = { set_id: 'LG-F07', locale: 'nl', front: { kicker: 'JOUW VERJAARDAG', headline: ['Jij maakt', 'gewone dagen leuker'], accent: 'VANDAAG BEN JIJ AAN DE BEURT', closing: 'Gefeliciteerd!' }, back_suggestion: 'Gefeliciteerd! Op een jaar vol mooie momenten.', card_label: null, front_edited: false };
const baseTeaser = { status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Sophie', card: null, recipient_name: 'Mark', personal_message: null, video_message_url: null, occasion: 'Birthday', occasion_reveal: { key: 'occasion.verjaardag', copy: OCCS[1].copy, name: { nl: 'Verjaardag', en: 'Birthday' }, icon_asset: '13_verjaardag.svg' }, opened: false, locale: 'nl' };
const REVEALS = {
  withcard: { ...baseTeaser, card_enabled: true, card_copy: F07, card_emoji: '\u{1F44A}\u{1F3FF}', card_display_name: 'Mama' },
  nocard: { ...baseTeaser, card_enabled: false, card_copy: F07, card_emoji: null, card_display_name: null },
};

const browser = await engine.launch();
async function open({ width, height = 844, locale }) {
  const ctx = await browser.newContext(ctxOptions(width, height));
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); }, locale);
  const st = { intent: null, writes: [] };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname;
      if (req.method() !== 'GET') st.writes.push({ m: req.method(), p, body: req.postDataJSON?.() ?? null });
      if (p === '/api/lg/gifts/g-multi') return json(GIFT);
      if (p === '/api/lg/gifts/offer1') return json(OFFER);
      if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: OCCS, categories: [] });
      if (p === '/api/lg/checkout/intent' && req.method() === 'POST') {
        const b = req.postDataJSON() ?? {};
        st.intent = { intent_id: 'int-1', status: 'open', gift_id: b.gift_id, is_gift: false, delivery_mode: 'now', selected_value_cents: b.selected_value_cents ?? null, amount_cents: 2500, gift_amount_cents: 2500, service_fee_cents: 0, video_fee_cents: 0, payment_fee_cents: 0, locale: b.locale ?? 'nl', recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: null, delivery_pc4: b.delivery_pc4 ?? null, card_enabled: true, card_copy: null };
        return json(st.intent, 201);
      }
      if (p === '/api/lg/checkout/intent/int-1') { if (req.method() === 'PATCH') { const { gift_id: _g, ...rest } = req.postDataJSON() ?? {}; st.intent = { ...st.intent, ...rest }; } return json(st.intent); }
      const rv = p.match(/^\/api\/lg\/reveal\/([a-z]+)(\/teaser)?$/);
      if (rv && REVEALS[rv[1]]) return json(rv[2] ? { ...REVEALS[rv[1]], locale } : { ...REVEALS[rv[1]], ...FULL_V, locale, gift_id_public: 'LG-TEST', gift_code: 'ABCD-EFGH', qr_code_base64: null, sender_view: false });
      if (/\/delivery$/.test(p)) return json({ delivery: null });
      if (p.startsWith('/api/lg/cms')) return json({});
      if (p === '/api/business/me' || p === '/api/customer/me') return json({ error: 'x' }, 401);
      return json([]);
    }
    return url.hostname === 'localhost' ? route.continue() : route.abort();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}
const lastPatch = (st) => st.writes.filter((w) => w.m === 'PATCH').at(-1)?.body ?? {};
const waitPatch = async (page, st, pred, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (pred(lastPatch(st))) return true; await page.waitForTimeout(100); } return false; };
const inView = (page, sel) => page.locator(sel).first().evaluate((el) => { el.scrollIntoView({ block: 'end' }); const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.height > 0; }).catch(() => false);

const T = {
  nl: { stage1: 'Ontvanger', stage2: 'Personaliseren', stage3: 'Afronden', payTitle: 'Bijna klaar om te verrassen.', /* Checkout V7 (24 Nov 2026) */ thanks: 'Bedankt', helper: 'Laat leeg om dit voorstel te gebruiken', skip: 'Personalisatie overslaan', /* 30 Nov 2026 */ on: 'Inbegrepen', off: 'Geen persoonlijke kaart', for: 'Voor Mama', line1: 'Jij maakt', line2: 'gewone dagen leuker', f06: 'Ik zocht iets', unwrap: 'Pak mijn cadeau uit' },
  en: { stage1: 'Recipient', stage2: 'Personalisation', stage3: 'Checkout', payTitle: 'Your gift is almost ready.', /* Checkout V7 (24 Nov 2026) */ thanks: 'Thank you', helper: 'Leave empty to use this suggestion', skip: 'Skip personalisation', /* 30 Nov 2026 */ on: 'Included', off: 'No personal card', for: 'For Mama', line1: 'You make', line2: 'ordinary days brighter', f06: 'I looked for something', unwrap: 'Unwrap my gift' },
};

const WIDTHS = (process.env.WIDTHS || '375,390,430').split(',').map(Number);
for (const width of WIDTHS) {
  for (const locale of ['nl', 'en']) {
    const L = T[locale]; const tag = `${ENGINE} ${width}px ${locale}`;
    // ── Stage 1 -> 2: the card editor ──
    {
      const { ctx, page, st, errs } = await open({ width, height: width === 375 ? 667 : 844, locale });
      await page.goto(`${APP}/checkout/g-multi/personalise/now?amount=2500`, { waitUntil: 'networkidle' });
      await page.locator('#recipientName').waitFor({ timeout: 20000 });
      // phones show "1/3 <name>"; from 640px the number sits in the step circle, so only the active step's name is checked there
      ok(width >= 640 ? (await page.getByTestId('checkout-stage-label').first().innerText()).trim().length > 0 : (await page.getByTestId('checkout-stage-label').first().innerText()).includes(L.stage1), `${tag} stage 1/3 label`);
      await page.locator('#recipientName').fill('Lisa');
      await page.locator('#recipientEmail').fill('lisa@test.invalid');
      await page.locator('#recipientEmailConfirm').fill('lisa@test.invalid');
      await page.locator('[data-testid=checkout-continue]:visible').first().click();
      await page.getByTestId('card-editor').waitFor({ timeout: 8000 });
      ok((await page.getByTestId('checkout-stage-label').first().innerText()).includes(L.stage2), `${tag} stage 2/3 "${L.stage2}"`);
      ok(await page.locator('.fixed.inset-x-0.bottom-0 [data-testid="checkout-continue"]:visible').count() === 0, `${tag} one red CTA on 2/3 (sticky button steps aside)`);
      // default Universeel (fallback-only): existing occasion copy on the front, no slash
      await page.getByTestId(`occasion-Birthday`).click();
      await page.waitForTimeout(300);
      ok((await page.getByTestId('card-front-line1').innerText()) === L.line1 && (await page.getByTestId('card-front-line2').innerText()) === L.line2, `${tag} 2A: F07 two real lines`);
      ok(!(await page.getByTestId('card-front-headline').innerText()).includes('/'), `${tag} 2A: no slash`);
      ok(await waitPatch(page, st, (b) => b.card_copy?.set_id === 'LG-F07' && b.card_copy?.front?.headline?.[0] === L.line1), `${tag} snapshot set LG-F07 saved on the intent`);
      ok(await inView(page, '[data-testid="card-next"]'), `${tag} red Volgende fully visible (no cut-off)`);
      // Andere tekst -> F06 (no consent needed: nothing edited)
      await page.getByTestId('card-other').click();
      ok(await page.getByTestId('card-other-option').count() === 2, `${tag} Andere tekst: 2 approved options for Verjaardag`);
      await page.locator('[data-testid="card-other-option"][data-set="LG-F06"]').click();
      ok((await page.getByTestId('card-front-line1').innerText()).startsWith(L.f06.split(' ')[0]), `${tag} Andere tekst switched to F06`);
      // inline edit on positions, Annuleren restores
      await page.getByTestId('card-edit').click();
      ok(await page.getByTestId('card-edit-save').count() === 1 && await page.getByTestId('card-next').count() === 0, `${tag} editing: Annuleren + Opslaan replace normal actions`);
      await page.getByTestId('card-edit-line1').fill('Weg ermee');
      await page.getByTestId('card-edit-cancel').click();
      ok((await page.getByTestId('card-front-line1').innerText()).startsWith(L.f06.split(' ')[0]), `${tag} Annuleren restored the pre-edit text`);
      await page.getByTestId('card-edit').click();
      await page.getByTestId('card-edit-line1').fill('Mijn eigen kop');
      await page.getByTestId('card-edit-save').click();
      ok((await page.getByTestId('card-front-line1').innerText()) === 'Mijn eigen kop', `${tag} Opslaan commits the edit`);
      ok(await waitPatch(page, st, (b) => b.card_copy?.front_edited === true && b.card_copy.front.headline[0] === 'Mijn eigen kop'), `${tag} edited front saved`);
      // occasion change: edited front stays + offer; Andere tekst asks consent
      await page.getByTestId('occasion-Thank you').click();
      await page.waitForTimeout(300);
      ok((await page.getByTestId('card-front-line1').innerText()) === 'Mijn eigen kop' && await page.getByTestId('card-front-stale').count() === 1, `${tag} occasion change never overwrites an edited front (offer shown)`);
      await page.getByTestId('card-other').click();
      ok(await page.getByTestId('card-other-option').count() === 2, `${tag} Bedankt: F09 + F26 offered, none auto-picked`);
      await page.locator('[data-testid="card-other-option"]').first().click();
      ok(await page.getByTestId('card-consent').count() === 1, `${tag} replacing own text asks consent`);
      await page.getByTestId('card-consent-keep').click();
      await page.keyboard.press('Escape').catch(() => {});
      await page.getByTestId('card-other-sheet').click({ position: { x: 5, y: 5 } }).catch(() => {});
      ok((await page.getByTestId('card-front-line1').innerText()) === 'Mijn eigen kop', `${tag} "Mijn tekst houden" keeps it`);
      await page.getByTestId('occasion-Birthday').click();
      await page.getByTestId('card-front-use-suggestion').click();
      ok((await page.getByTestId('card-front-line1').innerText()) === L.line1, `${tag} explicit "Gebruik voorstel" restores the suggestion`);
      await page.screenshot({ path: `${SHOTS}/opening-${width}-${locale}.png`, fullPage: true });

      // Kaart tab: suggestion as placeholder, typed wins, name on card separate, emoji
      await page.getByTestId('card-next').click();
      await page.getByTestId('card-back').waitFor();
      ok(await page.getByTestId('card-back-message').getAttribute('data-source') === 'suggestion', `${tag} 2B suggestion shown light until written`);
      await page.getByTestId('card-edit').click();
      const ta = page.getByTestId('card-edit-message');
      ok((await ta.inputValue()) === '' && ((await ta.getAttribute('placeholder')) ?? '').length > 20, `${tag} textarea empty, suggestion only as placeholder`);
      ok((await page.getByTestId('card-message-count').innerText()).startsWith('0/500'), `${tag} counter 0/500 with suggestion`);
      ok((await page.getByTestId('card-message-helper').innerText()).includes(L.helper), `${tag} helper "${L.helper}…"`);
      await ta.fill('Lieve mam, geniet ervan!');
      await page.getByTestId('card-edit-name').fill('Mama');
      await page.getByTestId('card-edit-save').click();
      ok(await page.getByTestId('card-back-message').getAttribute('data-source') === 'typed', `${tag} typed message wins`);
      ok((await page.getByTestId('card-back-name').innerText()) === L.for, `${tag} name on card "${L.for}"`);
      ok(await waitPatch(page, st, (b) => b.personal_message === 'Lieve mam, geniet ervan!' && b.card_display_name === 'Mama' && b.recipient_name === 'Lisa'), `${tag} card name separate from delivery recipient`);
      // occasion change after typing: message untouched
      await page.getByTestId('card-tab-opening').click();
      await page.getByTestId('occasion-Thank you').click();
      await page.getByTestId('card-tab-card').click();
      ok((await page.getByTestId('card-back-message').innerText()) === 'Lieve mam, geniet ervan!', `${tag} occasion change never replaces a written message`);
      // emoji: long-press fist -> skin tones
      await page.getByTestId('card-emoji-button').click();
      const fist = page.getByTestId('card-emoji-fist');
      const box = await fist.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
      ok(await page.getByTestId('card-emoji-tones').count() === 1, `${tag} long press opens skin tones`);
      await page.getByTestId('card-emoji-tone-5').click();
      ok(await page.getByTestId('card-emoji-button').getAttribute('data-value') === '\u{1F44A}\u{1F3FF}', `${tag} fist + dark tone on the card`);
      ok(await waitPatch(page, st, (b) => b.card_emoji === '\u{1F44A}\u{1F3FF}'), `${tag} emoji saved`);
      await page.getByTestId('card-emoji-button').click();
      await page.getByTestId('card-emoji-hug').click();
      ok(await page.getByTestId('card-emoji-button').getAttribute('data-value') === '\u{1F917}', `${tag} short tap picks hugging face`);
      await page.screenshot({ path: `${SHOTS}/card-${width}-${locale}.png`, fullPage: true });
      // four-part preview from the card step (the separate in-page review step is gone, #65)
      await page.getByTestId('card-view-full').click();
      await page.getByTestId('gift-reveal-preview').waitFor({ timeout: 6000 });
      ok(await page.getByTestId('gift-reveal-preview').count() === 1, `${tag} full four-part preview opens from the card`);
      // #66: every slide fits the preview (no clipping, nothing below the edge), centred; the box/Gift slides carry no edit button
      for (const n of [1, 2, 3, 4]) {
        await page.getByTestId(`reveal-preview-tab-${n}`).click(); await page.waitForTimeout(n === 1 ? 1200 : 600);
        const m = await page.evaluate(() => {
          const b = document.querySelector('[data-testid=reveal-preview-body]').getBoundingClientRect();
          const st = document.querySelector('[data-testid^=reveal-preview-stage-]').getBoundingClientRect();
          return { fits: st.bottom <= b.bottom + 1 && st.top >= b.top - 1, centred: Math.abs((st.left + st.right) / 2 - (b.left + b.right) / 2) < 2, scroll: document.querySelector('[data-testid=reveal-preview-body]').scrollHeight - document.querySelector('[data-testid=reveal-preview-body]').clientHeight };
        });
        ok(m.fits && m.centred && m.scroll <= 1, `${tag} slide ${n} fits the preview, centred (${JSON.stringify(m)})`);
        if (n >= 3) ok(await page.getByTestId('reveal-preview-action-gift').count() === 0, `${tag} slide ${n}: no edit button (answer 5)`);
      }
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /sluit|close/i }).first().click().catch(() => {});
      await page.waitForTimeout(400);
      // #65: Kaart -> ONE "Controleer & betaal" page (3/3)
      await page.locator('[data-testid=checkout-continue]:visible').first().click();
      await page.waitForURL('**/checkout/g-multi/payment', { timeout: 8000 }).catch(() => {});
      await page.getByTestId('pay-title').waitFor({ timeout: 8000 });
      ok(page.url().endsWith('/checkout/g-multi/payment'), `${tag} card -> straight to the pay page (${page.url()})`);
      ok((await page.getByTestId('pay-title').innerText()) === L.payTitle, `${tag} title "${L.payTitle}"`);
      ok((await page.getByTestId('checkout-stage-label').first().innerText()).includes(L.stage3), `${tag} stage 3/3 "${L.stage3}"`);
      ok(await page.locator('#review-heading').count() === 0 && await page.locator('#detailsConfirmed').count() === 0, `${tag} no second review / no duplicate acknowledgement`);
      const cardRow = await page.getByTestId('pay-row-card').innerText();
      ok(cardRow.includes(L.thanks) && cardRow.includes('Mama'), `${tag} card row: occasion + name on card (${cardRow.replace(/\n/g, ' / ')})`);
      ok((await page.getByTestId('pay-row-recipient').innerText()).includes('lisa@test.invalid'), `${tag} recipient row`);
      await page.screenshot({ path: `${SHOTS}/pay-${width}-${locale}.png`, fullPage: true });
      // skip via the card row's Wijzigen -> back on the pay page, card off
      await page.getByTestId('pay-row-card').getByRole('button').last().click(); // the row's own "Wijzigen" (the #54 Reveal preview button sits inside the row, before it)
      await page.getByTestId('card-skip').waitFor({ timeout: 8000 });
      ok(await page.getByTestId('card-skip').count() === 1 && await page.locator('#recipientName').count() === 0, `${tag} Wijzigen (card) opens the card step`);
      await page.getByTestId('card-skip').click();
      await page.getByTestId('pay-title').waitFor({ timeout: 8000 });
      ok((await page.getByTestId('review-card-state').innerText()) === L.off, `${tag} skip: straight back to 3/3, card off`);
      ok(await waitPatch(page, st, (b) => b.card_enabled === false && b.personal_message === null), `${tag} skipped card sends no message`);
      // answer 8: the skipped choice stays while going back and forward; "Volgende" on the card adds it back with the saved draft
      await page.getByTestId('pay-row-card').getByRole('button').last().click(); // the row's own "Wijzigen" (the #54 Reveal preview button sits inside the row, before it)
      await page.getByTestId('card-skip').waitFor({ timeout: 8000 });
      await page.goBack(); await page.getByTestId('pay-title').waitFor({ timeout: 8000 });
      ok((await page.getByTestId('review-card-state').innerText()) === L.off, `${tag} back without choosing: card stays skipped`);
      await page.getByTestId('pay-row-card').getByRole('button').last().click(); // the row's own "Wijzigen" (the #54 Reveal preview button sits inside the row, before it)
      await page.getByTestId('card-skip').waitFor({ timeout: 8000 });
      await page.getByTestId('card-tab-card').click().catch(() => {});
      ok((await page.getByTestId('card-back-message').innerText()) === 'Lieve mam, geniet ervan!', `${tag} the skipped card's draft is kept`);
      await page.locator('[data-testid=checkout-continue]:visible').first().click();
      await page.getByTestId('pay-title').waitFor({ timeout: 8000 });
      ok(await waitPatch(page, st, (b) => b.card_enabled === true && b.personal_message === 'Lieve mam, geniet ervan!'), `${tag} "Volgende" restores the saved card`);
      ok(!(await page.getByTestId('pay-row-card').innerText()).includes(L.off), `${tag} card included again on 3/3`);
      // recipient Wijzigen keeps the entered values
      await page.getByTestId('pay-row-recipient').getByRole('button').click();
      await page.locator('#recipientName').waitFor({ timeout: 8000 });
      ok(await page.locator('#recipientName').inputValue() === 'Lisa' && await page.locator('#recipientEmailConfirm').inputValue() === 'lisa@test.invalid', `${tag} Wijzigen (recipient) keeps the entered values`);
      ok(errs.length === 0, `${tag} checkout no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // ── skip from the Opening tab ──
    {
      const { ctx, page, st, errs } = await open({ width, locale });
      await page.goto(`${APP}/checkout/g-multi/personalise/now?amount=2500`, { waitUntil: 'networkidle' });
      await page.locator('#recipientName').waitFor({ timeout: 20000 });
      await page.locator('#recipientName').fill('Lisa'); await page.locator('#recipientEmail').fill('l@test.invalid'); await page.locator('#recipientEmailConfirm').fill('l@test.invalid');
      await page.locator('[data-testid=checkout-continue]:visible').first().click();
      await page.getByTestId('card-skip').waitFor();
      ok((await page.getByTestId('card-skip').innerText()) === L.skip, `${tag} skip link text on Opening`);
      await page.getByTestId('card-skip').click();
      await page.getByTestId('pay-title').waitFor({ timeout: 8000 });
      ok((await page.getByTestId('review-card-state').innerText()) === L.off, `${tag} skip from Opening reaches 3/3`);
      ok(await waitPatch(page, st, (b) => b.card_enabled === false), `${tag} card_enabled=false saved`);
      ok(errs.length === 0, `${tag} skip no page errors`);
      await ctx.close();
    }
    // ── self route freezes S01; Home Delivery pc4 still passed ──
    {
      const { ctx, page, st, errs } = await open({ width, locale });
      await page.goto(`${APP}/checkout/offer1/personalise/self?pc4=1017`, { waitUntil: 'networkidle' });
      await page.locator('[data-testid=checkout-continue]:visible').first().waitFor({ timeout: 20000 });
      const create = st.writes.find((w) => w.p === '/api/lg/checkout/intent');
      ok(create?.body?.delivery_pc4 === '1017', `${tag} Home Delivery pc4 still sent (${create?.body?.delivery_pc4})`);
      await page.locator('[data-testid=checkout-continue]:visible').first().click();
      ok(await waitPatch(page, st, (b) => b.card_copy?.set_id === 'LG-S01' && !b.card_display_name), `${tag} self route: LG-S01, no invented sender`);
      ok(errs.length === 0, `${tag} self no page errors`);
      await ctx.close();
    }
    // ── recipient Reveal: 2A lines + accent, 2B suggestion, emoji, name on card; and without a card ──
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/gifts/reveal/withcard`, { waitUntil: 'networkidle' });
      // V9 section 13 (3 Dec 2026): the envelope says "Een cadeau voor jou"; the name on the card is the heading above the card
      await page.getByTestId('reveal-envelope-title').waitFor({ timeout: 20000 });
      // the mocked teaser carries the context locale, so the envelope copy follows it (NL / EN per V9 section 13)
      ok((await page.getByTestId('reveal-envelope-title').innerText()) === (locale === 'en' ? 'A gift for you' : 'Een cadeau voor jou'), `${tag} reveal: envelope title (teaser locale ${locale})`);
      await page.getByTestId('reveal-envelope').click();
      await page.waitForFunction(() => document.querySelector('[data-testid="reveal-front-text"]')?.dataset.typed === 'done', null, { timeout: 15000 }).catch(() => {});
      const front = await page.locator('[data-testid="reveal-front-text"] .sr-only').textContent();
      ok(front === 'Jij maakt\ngewone dagen leuker', `${tag} reveal: 2A typed as two lines (${JSON.stringify(front)})`);
      // #24 (24 Nov 2026): the front is Title / Main message / Supporting text / Sender; an older Gift's accent line reads inside the
      // supporting text, which appears after typing
      ok((await page.getByTestId('reveal-front-closing').innerText()).length > 3 && await page.getByTestId('reveal-front-accent').count() === 0, `${tag} reveal: supporting text after typing (accent folded in)`);
      await page.getByTestId('reveal-flip-card').click();
      await page.waitForTimeout(1500);
      const msg = await page.locator('[data-testid="reveal-message"] .sr-only').textContent();
      ok(msg === F07.back_suggestion, `${tag} reveal: empty message => approved 2B suggestion`);
      ok((await page.getByTestId('reveal-card-emoji').innerText()) === '\u{1F44A}\u{1F3FF}', `${tag} reveal: emoji + skin tone persisted`);
      await page.screenshot({ path: `${SHOTS}/reveal-card-${width}-${locale}.png` });
      await ctx.close();
      const r = await open({ width, locale });
      await r.page.goto(`${APP}/gifts/reveal/nocard`, { waitUntil: 'networkidle' });
      await r.page.getByTestId('reveal-envelope').waitFor({ timeout: 20000 });
      await r.page.waitForTimeout(2500);
      ok(await r.page.getByTestId('reveal-card').count() === 0, `${tag} reveal without card: no card scene, never a blank card`);
      ok((await r.page.getByTestId('reveal-unwrap').innerText()).includes(L.unwrap), `${tag} reveal without card: neutral opening + unwrap`);
      await r.page.screenshot({ path: `${SHOTS}/reveal-nocard-${width}-${locale}.png` });
      await r.page.getByTestId('reveal-unwrap').click();
      await r.page.waitForFunction(() => ['3', '4'].includes(document.querySelector('[data-testid="gift-reveal-v10"]')?.dataset.stage), null, { timeout: 8000 }).catch(() => {});
      ok(['3', '4'].includes(await r.page.getAttribute('[data-testid="gift-reveal-v10"]', 'data-stage')), `${tag} reveal without card: box + Gift follow`);
      ok(errs.length === 0 && r.errs.length === 0, `${tag} reveal no page errors ${[...errs, ...r.errs].slice(0, 2).join(' | ')}`);
      await r.ctx.close();
    }
  }
}
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${ENGINE}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
