// Checkout Flow & UX/UI refinements (client brief 02, 30 Nov 2026), Send as Gift journey. Every API call mocked: nothing leaves localhost.
//  Step 1 Recipient  three equal tiles side by side (Zelf delen / Nu versturen per e-mail / Bezorging plannen), one selected (red outline,
//                    pink background), no extra explanation block, full-width fields; Link = name, Mail = name + email, Planned = + date / time.
//  Step 2 Occasion   3 x 2 grid (five shortcuts + Meer), the card front directly below (ribbon, no dots), "Samen genieten" below the card,
//                    "Verder naar boodschap", "Personalisatie overslaan"; Meer = compact overlay with the full library, closes on a choice.
//  Step 2 Message    the card back as a postcard (cream, red edge, air-mail stripes, handwriting); the video stamp only with a real video.
//  Also              entered data survives moving between steps; skip = personalisation_mode "none" (neutral Reveal); Reveal back = postcard.
//   APP=http://localhost:3100 node scripts/verify-checkout-30nov.mjs     (WIDTHS=360,390,1280 LOCALES=nl,en THEMES=light,dark)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/checkout-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (process.env.VERBOSE && m) console.log(c ? 'ok  ' : 'FAIL', m); if (c) pass += 1; else { fail += 1; fails.push(m); } };

const occ = (key, value, nl, en, rank, cat, icon, isDefault = false) => ({
  key, value, label_nl: nl, label_en: en, category_key: cat, icon_asset: icon, icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: rank, is_default: isDefault,
  copy: {
    nl: { overline: `KAART ${nl.toUpperCase()}`, headline_black: `${nl} kop`, headline_accent: 'voor jou', preview_label: 'Iets persoonlijks', preview_text: `Tekst ${nl}`, icon_alt: nl },
    en: { overline: `CARD ${en.toUpperCase()}`, headline_black: `${en} head`, headline_accent: 'for you', preview_label: 'Something personal', preview_text: `Text ${en}`, icon_alt: en },
  },
});
const OCCS = [
  occ('occasion.general', 'Any occasion', 'Universeel', 'Any occasion', null, 'occasion_category.general', '00_general.svg', true),
  occ('occasion.verjaardag', 'Birthday', 'Verjaardag', 'Birthday', 1, 'occasion_category.birthdays', '13_verjaardag.svg'),
  occ('occasion.kerstmis', 'Christmas', 'Kerstmis', 'Christmas', 2, 'occasion_category.holidays', '01_kerstmis.svg'),
  occ('occasion.bedankt', 'Thank you', 'Bedankt', 'Thank you', 3, 'occasion_category.appreciation', '37_bedankt.svg'),
  occ('occasion.zomaar', 'Just because', 'Zomaar', 'Just because', 4, 'occasion_category.spontaneous', '56_zomaar.svg'),
  occ('occasion.beterschap', 'Get well soon', 'Beterschap', 'Get well soon', 5, 'occasion_category.support', '44_beterschap.svg'),
  occ('occasion.moederdag', 'Mother’s Day', 'Moederdag', 'Mother’s Day', 6, 'occasion_category.holidays', '04_moederdag.svg'),
  ...[
    ['sinterklaas', 'St Nicholas Day', 'Sinterklaas', 'holidays', '02_sinterklaas.svg'], ['vaderdag', 'Father’s Day', 'Vaderdag', 'holidays', '05_vaderdag.svg'],
    ['pasen', 'Easter', 'Pasen', 'holidays', '06_pasen.svg'], ['nieuwjaar', 'New Year', 'Nieuwjaar', 'holidays', '07_nieuwjaar.svg'],
    ['mijlpaalverjaardag', 'Milestone Birthday', 'Mijlpaalverjaardag', 'birthdays', '14_mijlpaalverjaardag.svg'], ['huwelijksjubileum', 'Wedding Anniversary', 'Huwelijksjubileum', 'birthdays', '16_huwelijksjubileum.svg'],
    ['verliefd', 'New Love', 'Verliefd', 'love', '21_verliefd.svg'], ['bruiloft', 'Wedding', 'Bruiloft', 'love', '26_bruiloft.svg'],
    ['geslaagd', 'Passed an Exam', 'Geslaagd', 'milestones', '28_geslaagd.svg'], ['nieuwe_woning', 'New Home', 'Nieuwe woning', 'milestones', '33_nieuwe_woning.svg'],
    ['geboorte', 'New Baby', 'Geboorte', 'milestones', '36_geboorte.svg'], ['pensioen', 'Retirement', 'Pensioen', 'appreciation', '42_pensioen.svg'],
    ['sterkte', 'Stay Strong', 'Sterkte', 'support', '45_sterkte.svg'], ['babyshower', 'Baby Shower', 'Babyshower', 'family', '51_babyshower.svg'],
    ['ik_mis_je', 'I Miss You', 'Ik mis je', 'spontaneous', '58_ik_mis_je.svg'],
  ].map(([k, en, nl, cat, icon]) => occ(`occasion.${k}`, en, nl, en, null, `occasion_category.${cat}`, icon)),
];
const CATS = ['general', 'holidays', 'birthdays', 'love', 'milestones', 'appreciation', 'support', 'family', 'spontaneous'].map((k, i) => ({ key: `occasion_category.${k}`, label_nl: k, label_en: k, display_order: i }));
const GIFT = { id: 'gift-30', type: 'offer', status: 'published', availability_state: 'live', is_available: true, title_nl: 'Verrassing', title_en: 'Surprise', description_nl: 'x', description_en: 'x', price_cents: 5000, value_cents: null, reference_value_cents: 5000, is_flexible_value: false, validity_days: 730, images: [], inclusions: ['Ontbijt'], offer_conditions_nl: 'Voor 1 persoon.', offer_conditions_en: 'For 1 person.', location: { id: 'loc-1', name: 'Soulfood Originals', city: { name: 'Haarlem' }, active: true } };

const T = {
  nl: { tiles: ['Zelf delen', 'Nu versturen per e-mail', 'Bezorging plannen'], deliver: 'Hoe moet het cadeau bij de ontvanger komen?', name: 'Naam ontvanger', email: 'E-mailadres ontvanger', date: 'Verzenddatum', time: 'Tijd',
    occTitle: 'Maak het persoonlijk.' /* V9 3 Dec 2026 Step 2 mock-up */, grid: ['Verjaardag', 'Kerstmis', 'Bedankt', 'Zomaar', 'Beterschap', 'Meer'], more: 'Kies een gelegenheid', rest: 'Overige momenten', together: 'Samen genieten van dit cadeau',
    next: 'Verder naar boodschap', skip: 'Personalisatie overslaan', back: 'Achterkant van je kaart', backLabel: 'Terug', vaderdag: 'Vaderdag', edit: 'Bewerk tekst', other: 'Andere tekst', from: 'Van' },
  en: { tiles: ['Share yourself', 'Send now by email', 'Schedule delivery'], deliver: 'How should the gift reach the recipient?', name: 'Recipient name', email: 'Recipient email', date: 'Send date', time: 'Time',
    occTitle: 'Make it personal.' /* V9 3 Dec 2026 Step 2 mock-up */, grid: ['Birthday', 'Christmas', 'Thank you', 'Just because', 'Get well soon', 'More'], more: 'Choose an occasion', rest: 'Other occasions', together: 'Enjoy this Gift together',
    next: 'Continue to message', skip: 'Skip personalisation', back: 'Back of your card', backLabel: 'Back', vaderdag: 'Father’s Day', edit: 'Edit text', other: 'Other text', from: 'From' },
};
const VIDEO = '/reveal/gift-reveal-example.mp4';

const browser = await chromium.launch();

async function open({ width, locale, theme, resumed = null }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 820 } });
  await ctx.addInitScript(({ l, th }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('lg-theme', th);
  }, { l: locale, th: theme });
  const st = { patches: [], intent: null };
  const priced = (i) => ({ ...i, service_fee_cents: 199, video_fee_cents: i.video_message_url ? 99 : 0, amount_cents: 5199, gift_amount_cents: 5000, payment_fee_cents: 0 });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
    if (p === '/api/lg/gifts/gift-30') return json(GIFT);
    if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: OCCS, categories: CATS });
    if (p === '/api/lg/give/taxonomy') return json({ categories: [], preferences: [], occasions: [] });
    if (p === '/api/lg/checkout/payment-methods') return json({ methods: [], lg_covered_fee_cents: 32 });
    if (p === '/api/lg/checkout/intent' && m === 'POST') {
      st.intent = priced({ intent_id: 'int-30', status: 'open', gift_id: 'gift-30', is_gift: false, delivery_mode: 'now', scheduled_at: null, locale, recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: 'classic', card_enabled: true, personalisation_mode: null, card_type: null, invitation_draft: null, card_types_available: true, ...(resumed ?? {}) });
      return json(st.intent, 201);
    }
    if (p === '/api/lg/checkout/intent/int-30') {
      if (m === 'PATCH') { st.patches.push(body); const { gift_id: _g, ...rest } = body; st.intent = priced({ ...st.intent, ...rest }); }
      return json(st.intent ?? { error: 'not_found' }, st.intent ? 200 : 404);
    }
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/business/me' || p === '/api/customer/me' || p === '/api/lg/me') return json({ error: 'x' }, 401);
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, st, errs };
}

const text = async (page, sel) => ((await page.locator(sel).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const box = (page, sel) => page.locator(sel).first().boundingBox();
const noOverflow = (page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= innerWidth + 1);
const lastPatch = (st, pred) => [...st.patches].reverse().find(pred);

for (const width of (process.env.WIDTHS || '360,390,1280').split(',').map(Number)) {
  for (const locale of (process.env.LOCALES || 'nl,en').split(',')) {
    for (const theme of (process.env.THEMES || 'light,dark').split(',')) {
      if (theme === 'dark' && width === 360) continue; // dark: one phone width + desktop is enough
      const c = T[locale];
      const base = `${width}px ${locale} ${theme}`;

      // ── Journey A: Step 1 -> Occasion -> More -> Message -> back to Step 1 -> skip ────────────────────────────────────────────
      {
        const tag = `${base} A`;
        const { ctx, page, st, errs } = await open({ width, locale, theme });
        try {
          await page.goto(`${APP}/checkout/gift-30/personalise/now?flow=editor`, { waitUntil: 'domcontentloaded', timeout: 180000 });
          await page.locator('#recipientName').waitFor({ timeout: 180000 });
          await page.waitForTimeout(500);
          // Step 1 tiles
          const tiles = page.locator('[role=radio][data-testid^="delivery-"]');
          ok(await tiles.count() === 3, `${tag} three delivery tiles`);
          const tb = await Promise.all([0, 1, 2].map((i) => tiles.nth(i).boundingBox()));
          ok(tb.every((b) => b && Math.abs(b.y - tb[0].y) < 2 && Math.abs(b.width - tb[0].width) < 2 && Math.abs(b.height - tb[0].height) < 2), `${tag} tiles side by side, equal size (${tb.map((b) => b && `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`).join(' | ')})`);
          for (let i = 0; i < 3; i += 1) ok((await tiles.nth(i).innerText()).replace(/\s+/g, ' ').includes(c.tiles[i]), `${tag} tile ${i + 1} "${c.tiles[i]}"`);
          ok((await text(page, '[data-testid=recipient-delivery]')) !== '' && (await page.locator('body').innerText()).includes(c.deliver), `${tag} heading "${c.deliver}"`);
          ok(await page.locator('[data-testid=delivery-now]').getAttribute('aria-checked') === 'true', `${tag} "send now" selected by default`);
          const sel = await page.locator('[data-testid=delivery-now]').evaluate((el) => { const cs = getComputedStyle(el); return { b: cs.borderTopColor, bg: cs.backgroundColor }; });
          const un = await page.locator('[data-testid=delivery-share]').evaluate((el) => getComputedStyle(el).borderTopColor);
          ok(sel.b !== un, `${tag} selected tile has the brand outline (${sel.b} vs ${un})`);
          ok(await page.locator('[data-testid=share-info]').count() === 0, `${tag} no repeated explanation block`);
          ok(await page.locator('[data-testid=checkout-heading] img').count() === 0, `${tag} no decorative image in the header`);
          const fw = await box(page, '[data-testid=recipient-fields]'); const nw = await box(page, '#recipientName'); const ew = await box(page, '#recipientEmail');
          ok(fw && nw && ew && nw.width > fw.width - 4 && ew.width > fw.width - 4, `${tag} name and email full width (${nw?.width} / ${ew?.width} of ${fw?.width})`);
          ok((await text(page, 'label[for=recipientName]')).includes(c.name) && (await text(page, 'label[for=recipientEmail]')).includes(c.email), `${tag} field labels`);
          // Link: name only
          await page.click('[data-testid=delivery-share]');
          await page.waitForTimeout(300);
          ok(await page.locator('#recipientEmail').count() === 0 && await page.locator('#scheduledDate').count() === 0, `${tag} Link: name only`);
          // Planned: name + email + date + time, time empty
          await page.click('[data-testid=delivery-later]');
          await page.waitForTimeout(300);
          ok(await page.locator('#recipientEmail').count() === 1 && await page.locator('#scheduledDate').count() === 1 && await page.locator('#scheduledTime').count() === 1, `${tag} Planned: email + date + time`);
          ok((await text(page, 'label[for=scheduledDate]')).includes(c.date) && (await text(page, 'label[for=scheduledTime]')).includes(c.time), `${tag} Planned labels`);
          await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-1-planned.png`, fullPage: true }).catch(() => {});
          // Mail
          await page.click('[data-testid=delivery-now]');
          await page.fill('#recipientName', 'Mama');
          await page.fill('#recipientEmail', 'mama@example.invalid');
          await page.locator('#recipientEmailConfirm').pressSequentially('mama@example.invalid');
          ok(await noOverflow(page), `${tag} Step 1 no horizontal overflow`);
          await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-1-mail.png`, fullPage: true }).catch(() => {});
          await page.locator('[data-testid=checkout-continue]:visible').first().click();

          // Step 2: V9 (3 Dec 2026) first the two card types (none preselected), the Personal card opens the existing editor
          await page.getByTestId('card-type-choice').waitFor({ timeout: 20000 });
          ok((await page.getByTestId('card-type-card').getAttribute('aria-checked')) === 'false' && (await page.getByTestId('card-type-invitation').getAttribute('aria-checked')) === 'false', `${tag} Step 2: two card types, none preselected`);
          await page.getByTestId('card-type-card').click();
          // Step 2 Occasion
          await page.getByTestId('card-editor').waitFor({ timeout: 20000 });
          await page.waitForTimeout(400);
          ok((await text(page, '[data-testid=checkout-title]')) === c.occTitle, `${tag} occasion title "${c.occTitle}" (${await text(page, '[data-testid=checkout-title]')})`);
          const gridBtns = page.locator('[data-testid=occasion-list] > button');
          ok(await gridBtns.count() === 6, `${tag} 3 x 2 grid (6 tiles)`);
          const labels = await gridBtns.allInnerTexts();
          ok(labels.map((x) => x.trim()).join('|') === c.grid.join('|'), `${tag} grid = five shortcuts + More (${labels.map((x) => x.trim()).join('|')})`);
          const gb = await Promise.all([0, 1, 2, 3].map((i) => gridBtns.nth(i).boundingBox()));
          ok(Math.abs(gb[0].y - gb[2].y) < 2 && gb[3].y > gb[0].y + 10 && Math.abs(gb[3].x - gb[0].x) < 2, `${tag} three per row`);
          const lb = await box(page, '[data-testid=occasion-list]'); const fb = await box(page, '[data-testid=card-front]');
          ok(fb && lb && fb.y > lb.y + lb.height && fb.y - (lb.y + lb.height) < 70, `${tag} card front directly below the grid (${fb && lb ? Math.round(fb.y - lb.y - lb.height) : '?'} px)`);
          ok(await page.locator('[data-testid=card-front] [data-testid=card-ribbon]').count() === 1, `${tag} card front keeps the red ribbon`);
          ok(await page.locator('[data-testid=card-front] img').count() === 0 && await page.locator('[data-testid=card-front] [role=tablist], [data-testid=card-front] .rounded-full.size-1\\.5').count() === 0, `${tag} no decorative gift box / dots on the card front`);
          const gj = await box(page, '[data-testid=giver-joins]');
          ok(gj && gj.y > fb.y + fb.height && (await text(page, '[data-testid=giver-joins]')).includes(c.together), `${tag} "${c.together}" below the card`);
          ok((await text(page, '[data-testid=card-next]')).includes(c.next) && (await text(page, '[data-testid=card-skip]')) === c.skip, `${tag} "${c.next}" + "${c.skip}"`);
          ok((await text(page, '[data-testid=card-edit]')).includes(c.edit) && (await text(page, '[data-testid=card-other]')).includes(c.other), `${tag} Edit text / Other text kept`);
          // pencil on the card opens the editor; cancel restores
          await page.getByTestId('card-front-pencil').click();
          ok(await page.getByTestId('card-front-edit').count() === 1, `${tag} pencil opens the card text editor`);
          await page.getByTestId('card-edit-cancel').click();
          // pick Verjaardag from the grid: the card updates
          const before = await text(page, '[data-testid=card-front-headline]');
          await gridBtns.nth(0).click();
          await page.waitForTimeout(500);
          ok(await gridBtns.nth(0).getAttribute('aria-pressed') === 'true', `${tag} grid tile selected`);
          ok((await text(page, '[data-testid=card-front-headline]')) !== before, `${tag} card front follows the occasion`);
          ok(!!lastPatch(st, (b) => b.occasion === 'Birthday'), `${tag} occasion saved (Birthday)`);
          ok(await noOverflow(page), `${tag} occasion screen no horizontal overflow`);
          await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-2-occasion.png`, fullPage: true }).catch(() => {});
          // More overlay
          await page.getByTestId('occasion-all').click();
          await page.getByTestId('occasion-sheet').waitFor();
          ok((await text(page, '[data-testid=occasion-sheet]')).includes(c.more), `${tag} overlay "${c.more}"`);
          ok(await page.locator('[data-testid^=occasion-sheet-occasion]').count() === 15, `${tag} overlay shows 15 tiles first (${await page.locator('[data-testid^=occasion-sheet-occasion]').count()})`);
          ok((await text(page, '[data-testid=occasion-sheet-more]')).includes(c.rest), `${tag} "${c.rest}" opens the rest`);
          await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-2-more.png` }).catch(() => {});
          await page.getByTestId('occasion-sheet-more').click();
          ok(await page.locator('[data-testid^=occasion-sheet-occasion]').count() === OCCS.length, `${tag} complete library in the overlay (${await page.locator('[data-testid^=occasion-sheet-occasion]').count()}/${OCCS.length})`);
          await page.getByTestId('occasion-sheet-occasion.ik_mis_je').click();
          await page.getByTestId('occasion-sheet').waitFor({ state: 'detached', timeout: 5000 }).then(() => ok(true, ''), () => ok(false, `${tag} overlay closes on selection`));
          await page.waitForTimeout(400);
          ok((await text(page, '[data-testid=card-front-line1]')).includes(locale === 'nl' ? 'Ik mis je' : 'I Miss You') || !!lastPatch(st, (b) => b.occasion === 'I Miss You'), `${tag} card updated for the overlay choice`);
          ok(await page.locator('[data-testid="occasion-I Miss You"]').getAttribute('aria-pressed') === 'true' && await gridBtns.count() === 6, `${tag} overlay choice shown selected in the grid`);
          // Message
          await page.getByTestId('card-next').click();
          await page.getByTestId('card-back').waitFor();
          await page.waitForTimeout(300);
          ok((await text(page, '[data-testid=card-back-title]')) === c.back, `${tag} "${c.back}"`);
          const pc = await page.getByTestId('card-back').evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, kind: el.getAttribute('data-postcard'), stripes: !!el.querySelector('[data-testid=postcard-stripes]') }));
          ok(pc.kind === 'back' && pc.bg === 'rgb(251, 246, 236)' && pc.stripes, `${tag} postcard back: cream + air-mail stripes (${JSON.stringify(pc)})`);
          const fam = await page.getByTestId('card-back-message').evaluate((el) => getComputedStyle(el).fontFamily);
          ok(/LG Handwriting/.test(fam), `${tag} handwritten message (${fam.slice(0, 40)})`);
          ok(await page.getByTestId('card-video-stamp').count() === 0, `${tag} no stamp without a video`);
          ok(await page.getByTestId('card-view-full').count() === 1 && await page.locator('#checkout-video').count() === 1, `${tag} Preview + Video upload kept`);
          ok((await text(page, '[data-testid=card-skip]')) === c.skip, `${tag} skip on Message`);
          await page.getByTestId('card-edit').click();
          await page.getByTestId('card-edit-message').fill('Hoi mama, geniet ervan!');
          await page.getByTestId('card-edit-sender').fill('Frans');
          await page.getByTestId('card-edit-save').click();
          await page.waitForTimeout(500);
          ok((await text(page, '[data-testid=card-back-sender]')).includes('Frans'), `${tag} handwritten sender on the postcard`);
          ok(await noOverflow(page), `${tag} message screen no horizontal overflow`);
          await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-3-message.png`, fullPage: true }).catch(() => {});
          // Reveal preview: the back is the same postcard
          await page.getByTestId('card-view-full').click();
          await page.getByTestId('reveal-preview-overlay').waitFor();
          await page.locator('[data-testid=reveal-card-back]').first().waitFor({ state: 'attached', timeout: 20000 });
          const rb = await page.locator('[data-testid=reveal-card-back]').first().evaluate((el) => ({ cls: el.className, bg: getComputedStyle(el).backgroundColor, stripes: !!el.querySelector('.lgr-postcard-stripes') }));
          ok(/lgr-postcard/.test(rb.cls) && rb.bg === 'rgb(251, 246, 236)' && rb.stripes, `${tag} Reveal preview back = postcard (${rb.bg})`);
          await page.keyboard.press('Escape');
          await page.getByTestId('reveal-preview-overlay').waitFor({ state: 'detached', timeout: 5000 }).catch(async () => { await page.getByRole('button', { name: /sluit|close/i }).first().click().catch(() => {}); });
          // back to the occasion tab and back to Step 1: everything entered is still there
          await page.getByTestId('card-tab-opening').click();
          ok(await page.locator('[data-testid="occasion-I Miss You"]').getAttribute('aria-pressed') === 'true', `${tag} occasion kept between tabs`);
          await page.getByRole('button', { name: c.backLabel, exact: true }).filter({ visible: true }).first().click();
          await page.locator('#recipientName').waitFor({ timeout: 10000 });
          ok(await page.locator('#recipientName').inputValue() === 'Mama' && await page.locator('#recipientEmail').inputValue() === 'mama@example.invalid', `${tag} recipient kept after going back`);
          await page.locator('[data-testid=checkout-continue]:visible').first().click();
          await page.getByTestId('card-editor').waitFor({ timeout: 20000 });
          await page.getByTestId('card-tab-card').click();
          ok((await text(page, '[data-testid=card-back-message]')).includes('Hoi mama'), `${tag} message kept after going back and forth`);
          // Skip personalisation: no personal card, neutral Reveal (mode none), straight to Step 3
          await page.getByTestId('card-skip').click();
          await page.waitForURL(/\/payment/, { timeout: 20000 }).then(() => ok(true, ''), () => ok(false, `${tag} skip continues to Step 3`));
          const sk = lastPatch(st, (b) => 'personalisation_mode' in b);
          ok(sk?.personalisation_mode === 'none' && sk?.card_enabled === false && !sk?.personal_message, `${tag} skip = neutral Reveal without a personal card (${JSON.stringify({ m: sk?.personalisation_mode, c: sk?.card_enabled })})`);
          ok(errs.length === 0, `${tag} page errors: ${errs.join(' | ').slice(0, 300)}`);
        } catch (e) {
          ok(false, `${tag} crashed: ${e.message.split('\n')[0]}`);
          await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-A-crash.png`, fullPage: true }).catch(() => {});
        }
        await ctx.close();
      }

      // ── Journey B: a resumed checkout with a real video -> the postage stamp, playable ───────────────────────────────────────────
      {
        const tag = `${base} B video`;
        const { ctx, page, errs } = await open({ width, locale, theme, resumed: { is_gift: true, recipient_name: 'Mama', recipient_email: 'mama@example.invalid', personal_message: 'Hoi mama!', video_message_url: VIDEO, personalisation_mode: 'editor', occasion: 'Birthday' } });
        try {
          await page.goto(`${APP}/checkout/gift-30/personalise/now?flow=editor&step=card`, { waitUntil: 'domcontentloaded', timeout: 180000 });
          await page.getByTestId('card-back').waitFor({ timeout: 180000 });
          await page.waitForTimeout(800);
          ok(await page.getByTestId('card-video-stamp').isVisible(), `${tag} video shown as a stamp`);
          const sb = await box(page, '[data-testid=card-video-stamp]'); const cb = await box(page, '[data-testid=card-back]');
          ok(sb && cb && sb.x > cb.x + cb.width / 2 && sb.y < cb.y + 40, `${tag} stamp top-right`);
          // the text wraps around the stamp: no line of the message box overlaps it
          const overlap = await page.evaluate(() => {
            const st = document.querySelector('[data-testid=card-video-stamp]').getBoundingClientRect();
            const r = document.createRange(); r.selectNodeContents(document.querySelector('[data-testid=card-back-message]'));
            return [...r.getClientRects()].some((q) => q.right > st.left && q.left < st.right && q.bottom > st.top && q.top < st.bottom);
          });
          ok(!overlap, `${tag} message does not run under the stamp`);
          await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-4-video.png`, fullPage: true }).catch(() => {});
          await page.getByTestId('card-video-stamp').click();
          ok(await page.locator('[role=dialog] video').count() >= 1, `${tag} stamp plays the video`);
          ok(errs.length === 0, `${tag} page errors: ${errs.join(' | ').slice(0, 300)}`);
        } catch (e) {
          ok(false, `${tag} crashed: ${e.message.split('\n')[0]}`);
          await page.screenshot({ path: `${SHOTS}/${width}-${locale}-${theme}-B-crash.png`, fullPage: true }).catch(() => {});
        }
        await ctx.close();
      }
    }
  }
}
await browser.close();
console.log(`checkout 30 Nov: ${pass} passed, ${fail} failed (screenshots in ${SHOTS})`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fail ? 1 : 0);
