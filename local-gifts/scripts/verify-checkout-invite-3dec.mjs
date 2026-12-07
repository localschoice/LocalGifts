// Gift Reveal & Invite integration (client brief FINAL V9, 3 Dec 2026), sections 1-10 + 12: Invite inside Step 2 of the Gift checkout.
//   Step 2   two choices (Persoonlijke kaart / Uitnodiging), none preselected, "Beide inbegrepen bij de Gift service (€1,99)", skip kept;
//            a choice collapses into the compact selector with the editor right below (no confirm, no page change); internal tabs
//            (Gelegenheid / Boodschap; Moment / Voorkant / Uitnodiging) all clickable; switching tabs and card types keeps both editors'
//            content; restored selection after a reload; "Afronden"; no Invite header / bottom nav / Wishlist inside checkout.
//   Routes   Send as a Gift (Step 1 -> 2 -> 3) and Receive Yourself (Step 3 -> Step 2 -> Step 3), both card types; skip keeps the existing
//            route behaviour; only the selected type is saved (card_type + invitation_draft, no personal-card message with an Invitation).
//   Defaults the business + address suggested (Gift with a visit location), the category wording ("Ik neem je mee uit eten"); an edited
//            message and a removed location are never overwritten / restored, also not when switching moments.
//   Step 3   the Invitation row + preview: invitation envelope -> front -> back -> "Bekijk de Gift" -> the Gift.
//   Reveal   recipient link: envelope -> front -> back -> "Bekijk de Gift" -> the box / their Gift; public invitation link: the same, then
//            a code-free Gift (no QR, no Gift code, no claim / redeem); a standalone invitation ends at the back (no Gift CTA).
//   Matrix   NL / EN, 320 / 390 / 1280 px, light / dark (390), no horizontal scroll.
// Production build on :3100 (APP); every API call is answered inside the browser by a stateful mock; every other host is aborted.
//   APP=http://localhost:3100 node scripts/verify-checkout-invite-3dec.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { INVITE_FORMATS } from '../../BACKEND/constants/inviteFormats.js';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/checkout-invite-3dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const L = {
  nl: { title: 'Maak het persoonlijk.', subtitle: 'Hoe wil je iemand verrassen?', card: 'Persoonlijke kaart', invite: 'Uitnodiging', included: 'Beide inbegrepen bij de Gift service (€1,99).', skip: 'Personalisatie overslaan', moment: 'Voor welk moment?', next: 'Volgende', finish: 'Afronden', suggest: 'Ik neem je mee uit eten', viewGift: 'Bekijk de Gift', tabs: ['Moment', 'Voorkant', 'Uitnodiging'], cardTabs: ['Gelegenheid', 'Boodschap'], signIn: 'Log in om een uitnodiging toe te voegen' },
  en: { title: 'Make it personal.', subtitle: 'How would you like to surprise someone?', card: 'Personal card', invite: 'Invitation', included: 'Both included in the Gift service (€1.99).', skip: 'Skip personalisation', moment: 'Which moment?', next: 'Next', finish: 'Continue to Step 3', suggest: 'I’m taking you out for dinner', viewGift: 'View the Gift', tabs: ['Moment', 'Front', 'Invitation'], cardTabs: ['Occasion', 'Message'], signIn: 'Sign in to add an invitation' },
};
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'clement@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { name: 'Clement Vos' } };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

const GIFT = {
  id: 'g-100', type: 'value', status: 'published', availability_state: 'live', is_available: true, category: 'eat_drink', title_nl: 'Cadeautegoed', title_en: 'Gift credit',
  price_cents: 5000, value_cents: 5000, is_flexible_value: false, validity_days: 730, images: [], inclusions: [], usage_options: ['on_site'],
  location: { id: 'loc-1', name: 'Cafe Flow', address: 'Grote Markt 2, 2011 RD Haarlem', coordinates: { lat: 52.3812, lng: 4.6365 }, city: { name: 'Haarlem' }, service_location: ['at_business'], active: true },
};
const GENERAL = { key: 'occasion.general', value: 'Any occasion', label_nl: 'Universeel', label_en: 'Any occasion', category_key: 'c', icon_asset: '01.svg', icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: null, is_default: true, copy: { nl: { overline: 'VOOR JOU', headline_black: 'Er wacht iets', headline_accent: 'leuks op je', preview_label: 'IETS PERSOONLIJKS', preview_text: 'Een bericht.', icon_alt: 'x' }, en: { overline: 'FOR YOU', headline_black: 'Something nice', headline_accent: 'awaits you', preview_label: 'SOMETHING PERSONAL', preview_text: 'A message.', icon_alt: 'x' } } };
const VOUCHER = { type: 'value', theme: 'blue', status: 'ACTIVE', business_name: 'Cafe Flow', city: 'Haarlem', original_cents: 5000, remaining_cents: 5000, expires_at: '2028-11-11T22:59:59Z', gift_id: 'LG-SECRETID', gift_code: 'SECR-ETCD' };
const INV_VIEW = {
  title: 'Samen tafelen', locale: 'nl', format_key: 'samen_tafelen', front: { mode: 'color', bg_color: '#F3E7D7', photo_url: null, lines: [{ text: 'Samen', font: 'script', size: 40, color: '#3A1F1D' }, { text: 'tafelen', font: 'serif', size: 52, color: '#3A1F1D' }] },
  message: 'Ik neem je mee uit eten', sender_name: 'Clement', event_date: null, start_time: null, end_time: null, address: 'Grote Markt 2, Haarlem', lat: null, lng: null, place_name: 'Cafe Flow', location_note: null, emoji: null,
  lifecycle: 'active', rsvp: { enabled: false }, wishlist: null,
};

function newState() { return { intent: null, creates: 0, patches: [], pays: [] }; }
async function mockApi(ctx, st, { signedIn }) {
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const cors = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' && signedIn ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    const m = req.method(); const p = url.pathname;
    if (m === 'OPTIONS') return json({});
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
    if (p === '/api/business/me') return json({ error: 'x' }, signedIn ? 403 : 401);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return signedIn ? json({ id: USER.id, email: USER.email, first_name: 'Clement', onboarding_completed_at: '2026-01-01T00:00:00Z' }) : json({ error: 'x' }, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    if (p === '/api/lg/gifts/g-100') return json(GIFT);
    if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: [GENERAL], categories: [] });
    if (p === '/api/lg/give/taxonomy') return json({ categories: [], preferences: [], occasions: [] });
    if (p === '/api/lg/invite-formats') return json({ formats: INVITE_FORMATS });
    if (p === '/api/lg/checkout/payment-methods') return json({ methods: [{ id: 'ideal', description: 'iDEAL', image: null, fee: null }], lg_covered_fee_cents: 32 });
    if (p === '/api/lg/checkout/intent' && m === 'POST') {
      st.creates += 1;
      st.intent = { intent_id: `int-${st.creates}`, status: 'open', gift_id: 'g-100', is_gift: !!body.is_gift, delivery_mode: 'now', locale: body.locale ?? 'nl', amount_cents: 5199, gift_amount_cents: 5000, service_fee_cents: 199, video_fee_cents: 0, payment_fee_cents: 0, recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: 'classic', card_enabled: true, personalisation_mode: body.personalisation_mode ?? null, card_type: null, invitation_draft: null, card_types_available: true, buyer_email: signedIn ? USER.email : null };
      return json(st.intent, 201);
    }
    let mm;
    if ((mm = p.match(/^\/api\/lg\/checkout\/intent\/(int-\d+)\/pay$/)) && m === 'POST') { st.pays.push({ body, intent: { ...st.intent } }); return json({ checkoutUrl: 'about:blank' }); }
    if ((mm = p.match(/^\/api\/lg\/checkout\/intent\/(int-\d+)$/))) {
      if (!st.intent || st.intent.intent_id !== mm[1]) return json({ error: 'not found' }, 404);
      if (m === 'PATCH') {
        st.patches.push(body);
        const { gift_id: _g, ...rest } = body;
        const mode = rest.personalisation_mode ?? st.intent.personalisation_mode;
        if (mode === 'none') Object.assign(rest, { card_enabled: false, personal_message: null, video_message_url: null });
        if (rest.card_type === 'invitation') Object.assign(rest, { personal_message: null, video_message_url: null, card_copy: null }); // as the server enforces
        st.intent = { ...st.intent, ...rest };
      }
      return json(st.intent);
    }
    // the Gift's own Reveal (recipient link) with an Invitation, and a standalone / Gift-linked public invitation
    if (p === '/api/lg/reveal/rcpt/teaser') return json({ status: 'delivered', card_style: 'classic', is_gift: true, sender_name: 'Clement', card: null, recipient_name: 'Sanne', personal_message: null, video_message_url: null, card_enabled: true, card_copy: null, occasion: 'Any occasion', occasion_reveal: null, opened: false, locale: 'nl', invitation: { ...INV_VIEW, gift: null, token: 'T'.repeat(43) } });
    if (p === '/api/lg/reveal/rcpt') return json({ status: 'delivered', is_gift: true, sender_name: 'Clement', recipient_name: 'Sanne', type: 'value', value_cents: 5000, balance_cents: 5000, location: { name: 'Cafe Flow', city: { name: 'Haarlem' } }, gift: { title_nl: 'Cadeautegoed', title_en: 'Gift credit' }, voucher: VOUCHER, gift_id_public: 'LG-SECRETID', gift_code: 'SECR-ETCD', qr_code_base64: null, sender_view: false, locale: 'nl' });
    if (p === `/api/lg/invite/${'G'.repeat(43)}`) return json({ ...INV_VIEW, kind: 'gift', gift: { available: true, type: 'value', title_nl: 'Cadeautegoed', title_en: 'Gift credit', value_cents: 5000, business_name: 'Cafe Flow', city: 'Haarlem' } });
    if (p === `/api/lg/invite/${'S'.repeat(43)}`) return json({ ...INV_VIEW, kind: 'standalone', gift: null });
    return json([]);
  });
}

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', theme = 'light', signedIn = true, st, reducedMotion = 'reduce' }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 844 }, reducedMotion });
  await ctx.addInitScript(({ l, th, s, key }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', th);
    if (s) localStorage.setItem(key, JSON.stringify(s)); else localStorage.removeItem(key);
  }, { l: locale, th: theme, s: signedIn ? SESSION : null, key: AUTH_KEY });
  await mockApi(ctx, st, { signedIn });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs };
}
const go = async (page, path, testId) => {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  if (testId) await page.getByTestId(testId).first().waitFor({ timeout: 120000 });
  await page.waitForTimeout(300);
};
const text = async (page, id) => (await page.getByTestId(id).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const waitFor = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const lastPatch = (st, key) => [...st.patches].reverse().find((b) => key in b) ?? null;
const selected = (page, type) => page.getByTestId(`card-type-${type}`).first().getAttribute('aria-checked');

/** Step 1 of Send as a Gift (share link: no email needed) -> Step 2. */
async function toStep2Send(page) {
  await go(page, '/checkout/g-100/personalise/now', 'recipient-delivery');
  await page.getByTestId('delivery-share').click();
  await page.fill('#recipientName', 'Sanne');
  await page.locator('[data-testid=checkout-continue]:visible').first().click();
  await page.getByTestId('card-type-choice').waitFor({ timeout: 20000 });
}
async function pickMoment(page, key) { await page.getByTestId(`invite-moment-${key}`).click(); await page.waitForTimeout(150); }
async function openTab(page, key) { await page.getByTestId(`invite-checkout-tab-${key}`).click(); await page.waitForTimeout(150); }

// ── 1. Send as a Gift: initial choice, card <-> invitation without data loss, smart defaults, restore, Step 3, preview (NL + EN, 390) ──
for (const locale of ['nl', 'en']) {
  const T = L[locale]; const tag = `send ${locale}`; const st = newState();
  const { ctx, page, errs } = await open({ locale, st });
  await toStep2Send(page);
  const url2 = page.url();
  ok((await text(page, 'checkout-title')) === T.title, `${tag} title "${T.title}" (${await text(page, 'checkout-title')})`);
  ok((await text(page, 'checkout-subtitle')) === T.subtitle, `${tag} subtitle "${T.subtitle}"`);
  const choice = await text(page, 'card-type-choice');
  ok(choice.includes(T.card) && choice.includes(T.invite) && choice.includes(T.included) && choice.includes(T.skip), `${tag} two choices + Gift service note + skip (${choice})`);
  ok(await selected(page, 'card') === 'false' && await selected(page, 'invitation') === 'false', `${tag} none preselected`);
  ok(await page.getByTestId('card-editor').count() === 0 && await page.getByTestId('invite-checkout-editor').count() === 0, `${tag} no editor before a choice`);
  ok(await page.locator('nav[data-testid=bottom-nav], [data-testid=invite-flow]').count() === 0, `${tag} no Invite header / bottom nav inside checkout`);
  await page.screenshot({ path: `${SHOTS}/step2-choice-${locale}.png`, fullPage: true });

  // Personal card: compact selector + the existing editor right below, no confirm, same page
  await page.getByTestId('card-type-card').click();
  await page.getByTestId('card-editor').waitFor({ timeout: 10000 });
  ok(page.url() === url2, `${tag} choosing never changes the page`);
  ok(await page.getByTestId('card-type-selector').isVisible() && await selected(page, 'card') === 'true' && await selected(page, 'invitation') === 'false', `${tag} compact selector, Personal card selected`);
  const cardTabs = await text(page, 'card-editor');
  ok(T.cardTabs.every((x) => cardTabs.includes(x)), `${tag} Personal card tabs ${T.cardTabs}`);
  ok(await waitFor(() => lastPatch(st, 'card_type')?.card_type === 'card'), `${tag} card type saved (card)`);
  await page.getByTestId('card-tab-card').click(); // tabs clickable
  await page.getByTestId('card-back-message').click();
  await page.getByTestId('card-edit-message').fill('Hallo Sanne');
  await page.getByTestId('card-edit-save').click();
  ok((await text(page, 'checkout-continue')).includes(T.finish), `${tag} "${T.finish}" on the Personal card`);
  await page.screenshot({ path: `${SHOTS}/step2-card-${locale}.png`, fullPage: true });

  // Invitation: moment first, choosing a moment creates the draft at once (with the smart defaults), Volgende -> Voorkant
  await page.getByTestId('card-type-invitation').click();
  await page.getByTestId('invite-checkout-editor').waitFor({ timeout: 10000 });
  ok(page.url() === url2 && await selected(page, 'invitation') === 'true', `${tag} Invitation selected, same page`);
  ok((await text(page, 'invite-moment')).includes(T.moment), `${tag} "${T.moment}"`);
  const tabs = await text(page, 'invite-checkout-editor');
  ok(T.tabs.every((x) => tabs.includes(x)), `${tag} Invitation tabs ${T.tabs}`);
  ok(await page.getByTestId('invite-checkout-next').isDisabled(), `${tag} Volgende waits for a moment`);
  await pickMoment(page, 'samen_tafelen');
  ok((await page.getByTestId('invite-checkout-editor').getAttribute('data-step')) === 'moment', `${tag} choosing a moment does not jump ahead`);
  ok(await waitFor(() => lastPatch(st, 'invitation_draft')?.invitation_draft?.format_key === 'samen_tafelen'), `${tag} draft saved on the order`);
  const d0 = lastPatch(st, 'invitation_draft').invitation_draft;
  ok(d0.place_name === 'Cafe Flow' && /Grote Markt 2/.test(d0.address ?? ''), `${tag} business + address suggested (${d0.place_name} / ${d0.address})`);
  ok(d0.message === T.suggest, `${tag} category wording suggested (${d0.message})`);
  ok(d0.rsvp_enabled === false && !('wishlist_on' in d0), `${tag} RSVP off by default, no Wishlist in the draft`);
  await page.getByTestId('invite-checkout-next').click();
  ok((await page.getByTestId('invite-checkout-editor').getAttribute('data-step')) === 'front', `${tag} Volgende -> Voorkant`);
  ok(await page.getByTestId('invite-design-lg').isDisabled() && (await page.getByTestId('invite-design-color').getAttribute('aria-pressed') ?? 'true') !== 'false', `${tag} LG backgrounds disabled, custom colour (default)`);
  await openTab(page, 'details');
  ok(await page.getByTestId('invite-wishlist-toggle').count() === 0, `${tag} no Wishlist on a Gift-linked invitation`);
  ok((await text(page, 'invite-place-name')) === 'Cafe Flow', `${tag} suggested place shown on the card`);
  // edit the message, remove the location
  await page.getByTestId('invite-back-message-edit').click();
  await page.getByTestId('invite-message-input').fill('Eigen tekst');
  await page.getByTestId('invite-sheet-message-save').click();
  await page.getByTestId('invite-row-location').click();
  await page.getByTestId('invite-loc-clear').click();
  await page.waitForTimeout(700);
  ok(await page.getByTestId('invite-place-name').count() === 0, `${tag} location removed`);
  // switch card types both ways: both editors keep their content and stage
  await page.getByTestId('card-type-card').click();
  await page.getByTestId('card-editor').waitFor();
  ok((await page.getByTestId('card-editor').getAttribute('data-tab')) === 'card' && (await text(page, 'card-back-message')).includes('Hallo Sanne'), `${tag} Personal card content + tab kept after switching`);
  await page.getByTestId('card-type-invitation').click();
  await page.getByTestId('invite-checkout-editor').waitFor();
  ok((await page.getByTestId('invite-checkout-editor').getAttribute('data-step')) === 'details' && (await text(page, 'invite-back-message')) === 'Eigen tekst', `${tag} Invitation content + stage kept after switching`);
  // another moment: the edited message and the removed location are never overwritten / restored
  await openTab(page, 'moment');
  await pickMoment(page, 'verjaardag');
  await openTab(page, 'details');
  ok((await text(page, 'invite-back-message')) === 'Eigen tekst' && await page.getByTestId('invite-place-name').count() === 0, `${tag} new moment keeps the edited message and the removed location`);
  ok(await waitFor(() => { const d = lastPatch(st, 'invitation_draft')?.invitation_draft; return d?.format_key === 'verjaardag' && d.message === 'Eigen tekst' && !d.address; }), `${tag} saved draft follows (no suggestion re-applied)`);
  ok(await noHScroll(page), `${tag} Step 2 no horizontal scroll`);
  await page.screenshot({ path: `${SHOTS}/step2-invite-${locale}.png`, fullPage: true });

  // re-entry: the saved selection is restored (compact selector + the Invitation editor with its draft)
  await page.waitForTimeout(700);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=checkout-continue]:visible, [data-testid=card-type-selector]').first().waitFor({ timeout: 60000 });
  if (await page.getByTestId('card-type-selector').count() === 0) { await page.locator('[data-testid=checkout-continue]:visible').first().click(); await page.getByTestId('card-type-selector').waitFor(); }
  ok(await selected(page, 'invitation') === 'true' && await page.getByTestId('invite-checkout-editor').count() === 1, `${tag} re-entry restores the compact selector + Invitation editor`);
  await openTab(page, 'details');
  ok((await text(page, 'invite-back-message')) === 'Eigen tekst', `${tag} restored draft keeps the buyer's text`);

  // Afronden -> Step 3: only the Invitation goes into the Gift
  await page.locator('[data-testid=invite-checkout-editor] [data-testid=checkout-continue]').click();
  await page.waitForURL(/\/payment/, { timeout: 30000 });
  const sent = lastPatch(st, 'card_type');
  ok(sent.card_type === 'invitation' && sent.personal_message === null && !sent.video_message_url && sent.card_copy === null && sent.is_gift === true, `${tag} Step 3: Invitation only, recipient owns (is_gift true)`);
  await page.getByTestId('pay-row-invitation').waitFor({ timeout: 20000 });
  ok((await text(page, 'pay-row-invitation')).includes(locale === 'nl' ? 'Verjaardag' : 'Birthday'), `${tag} Step 3 invitation row (${await text(page, 'pay-row-invitation')})`);
  ok(await page.getByTestId('pay-row-occasion').count() === 0 && await page.getByTestId('pay-row-message').count() === 0, `${tag} no personal-card rows with an Invitation`);
  // Step 3 preview: invitation envelope -> front -> back -> "Bekijk de Gift" -> the Gift
  await page.getByTestId('pay-reveal-preview').click();
  await page.getByTestId('reveal-preview-overlay').waitFor();
  ok(await page.locator('[data-testid=reveal-preview-overlay] [data-testid=invite-envelope]').count() === 1, `${tag} preview starts with the invitation envelope`);
  const cta = page.locator('[data-testid=reveal-preview-overlay] [data-testid=invite-view-gift]');
  ok(await cta.waitFor({ timeout: 20000 }).then(() => true, () => false), `${tag} back of the card shows "${T.viewGift}"`);
  ok((await cta.innerText()).includes(T.viewGift), `${tag} CTA label`);
  await cta.click();
  ok(await waitFor(() => page.getByTestId('reveal-preview-tab-3').getAttribute('aria-selected').then((v) => v === 'true')), `${tag} "${T.viewGift}" opens the Gift presentation`);
  await page.getByTestId('reveal-preview-tab-4').click();
  ok(await page.getByTestId('reveal-preview-voucher').isVisible(), `${tag} Gift slide`);
  await page.getByTestId('reveal-preview-close').click();
  ok(errs.length === 0, `${tag} no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 2. Both routes x both card types reach Step 3; skip keeps the route behaviour; signed out cannot add an invitation ─────────────
// Self Receive checkout V3 (3 Dec 2026): Receive Yourself offers only the Invitation, opened straight from Step 3 (no card-type choice);
// its cancel returns to Step 3 without an invitation. The full V3 flow is covered by verify-self-receive-v3.mjs.
for (const route of ['send', 'self']) {
  for (const type of route === 'self' ? ['invitation'] : ['card', 'invitation']) {
    const tag = `${route} ${type}`; const st = newState();
    const { ctx, page, errs } = await open({ st });
    if (route === 'send') await toStep2Send(page);
    else {
      await go(page, '/checkout/g-100/personalise/self?flow=editor&step=invitation', 'invite-checkout-editor');
      ok(await page.getByTestId('card-type-choice').count() === 0, `${tag}: V3 opens the invitation editor directly (no card-type choice)`);
    }
    if (route === 'send') await page.getByTestId(`card-type-${type}`).click();
    if (type === 'card') {
      await page.getByTestId('card-next').click();
      await page.locator('[data-testid=card-editor] [data-testid=checkout-continue]').click();
    } else {
      await pickMoment(page, 'zomaar_samen');
      await page.getByTestId('invite-checkout-next').click();
      await page.getByTestId('invite-checkout-next').click();
      await page.locator('[data-testid=invite-checkout-editor] [data-testid=checkout-continue]').click();
    }
    await page.waitForURL(/\/payment/, { timeout: 30000 });
    const p = lastPatch(st, 'card_type');
    ok(p?.card_type === type && p.is_gift === (route === 'send'), `${tag}: saved ${p?.card_type}, is_gift ${p?.is_gift}`);
    if (route === 'self') {
      await page.getByTestId('self-review').waitFor();
      ok(await waitFor(async () => (await page.getByTestId('self-invite').getAttribute('data-state').catch(() => null)) === 'saved'), `${tag}: back on Step 3 with the invitation saved`);
      ok((await text(page, 'self-invite-name')).length > 0, `${tag}: Step 3 summary shows the invitation (${await text(page, 'self-invite-name')})`);
    }
    ok(errs.length === 0, `${tag} no page errors (${errs.join(' | ')})`);
    await ctx.close();
  }
  // skip from the first choice
  {
    const st = newState(); const tag = `${route} skip`;
    const { ctx, page } = await open({ st });
    if (route === 'send') {
      await toStep2Send(page);
      await page.locator('[data-testid=card-type-choice] [data-testid=card-skip]').click();
    } else {
      // V3: Step 3 -> "+ Uitnodiging maken" -> cancel -> Step 3 without an invitation
      await go(page, '/checkout/g-100/personalise/self?flow=none', null);
      await page.getByTestId('self-invite-create').click({ timeout: 60000 });
      await page.getByTestId('invite-checkout-editor').waitFor({ timeout: 30000 });
      await page.getByTestId('invite-checkout-cancel').click();
    }
    await page.waitForURL(/\/payment/, { timeout: 30000 });
    if (route === 'self') ok(await waitFor(async () => (await page.getByTestId('self-invite').getAttribute('data-state').catch(() => null)) === 'empty'), `${tag}: cancel returns to Step 3 without an invitation`);
    const p = st.patches.at(-1);
    // the send route here opens without ?flow= (an old link): skip keeps answer 8's card-off behaviour and sends no mode; with a flow it
    // becomes personalisation_mode 'none'
    ok((p.personalisation_mode === 'none' || (route === 'send' && p.personalisation_mode === undefined)) && p.card_enabled === false && p.is_gift === (route === 'send'), `${tag}: continues without Gift Reveal (${p.personalisation_mode}), route kept`);
    await ctx.close();
  }
}
{
  const st = newState(); const { ctx, page } = await open({ st, signedIn: false });
  await toStep2Send(page);
  await page.getByTestId('card-type-invitation').click();
  ok((await text(page, 'invite-checkout-sign-in')).includes(L.nl.signIn), 'signed out: Invitation asks to sign in (managed in My invitations)');
  ok(/\/sign-in\?next=%2Fcheckout%2Fg-100/.test(await page.getByTestId('invite-checkout-sign-in-link').getAttribute('href')), 'sign-in returns to this checkout');
  await ctx.close();
}

// ── 3. Matrix: Step 2 layout at 320 / 1280 px and dark mode ───────────────────────────────────────────────────────────────────────
for (const [width, theme] of [[320, 'light'], [390, 'dark'], [1280, 'light']]) {
  const st = newState(); const tag = `${width}px ${theme}`;
  const { ctx, page, errs } = await open({ st, width, theme });
  await toStep2Send(page);
  ok(await noHScroll(page), `${tag} choice: no horizontal scroll`);
  await page.getByTestId('card-type-invitation').click();
  await pickMoment(page, 'samen_tafelen');
  await page.getByTestId('invite-checkout-next').click();
  ok(await noHScroll(page), `${tag} Invitation front: no horizontal scroll`);
  const sel = await page.getByTestId('card-type-selector').boundingBox();
  ok(sel && sel.x >= 0 && sel.x + sel.width <= width + 0.5, `${tag} compact selector fits`);
  if (theme === 'dark') ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag} dark mode on`);
  await page.screenshot({ path: `${SHOTS}/step2-${width}-${theme}.png`, fullPage: true });
  ok(errs.length === 0, `${tag} no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── 4. Reveal: recipient link, public Gift-linked link (code-free), standalone ends at the back ─────────────────────────────────────
{
  const st = newState(); const { ctx, page, errs } = await open({ st, signedIn: false });
  // Self Receive V3 run: with reduced motion the closed envelope (and Reveal stage 1) shows for only ~400 ms, so both are checked in one
  // animation-frame poll started before the page loads instead of a locator wait followed by a separate count.
  const envSeen = page.waitForFunction(() => !!document.querySelector('[data-testid=invite-envelope]') && !!document.querySelector('[data-testid=reveal-stage-1]'), null, { polling: 'raf', timeout: 120000 }).then(() => true, () => false);
  await go(page, '/gifts/reveal/rcpt', null);
  ok(await envSeen, 'recipient: the invitation envelope opens the Reveal');
  await page.getByTestId('invite-view-gift').waitFor({ timeout: 20000 });
  ok((await page.locator('[data-testid=invite-reveal]').getAttribute('data-side')) === 'back', 'recipient: "Bekijk de Gift" on the back');
  await page.getByTestId('invite-view-gift').click();
  ok(await waitFor(() => page.getByTestId('gift-reveal-v10').getAttribute('data-stage').then((s) => s === '3' || s === '4'), 15000), 'recipient: the Gift presentation follows (box / Gift)');
  ok(errs.length === 0, `recipient: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}
{
  const st = newState(); const { ctx, page, errs } = await open({ st, signedIn: false });
  await go(page, `/invite/${'G'.repeat(43)}`, 'invite-envelope');
  await page.getByTestId('invite-view-gift').waitFor({ timeout: 20000 });
  await page.getByTestId('invite-view-gift').click();
  await page.getByTestId('invite-gift-presentation').waitFor();
  ok(await waitFor(() => page.getByTestId('reveal-preview-voucher').isVisible().catch(() => false), 20000), 'public link: the Gift presentation reaches the Gift');
  const html = await page.content();
  ok(!/SECR-ETCD|LG-SECRETID/.test(html), 'public link: no Gift code / Gift id');
  ok(await page.locator('[data-testid*=qr], img[alt*=QR i]').count() === 0, 'public link: no QR code');
  ok(await page.locator('[data-testid*=claim], [data-testid*=redeem]').count() === 0, 'public link: no claim / redeem action');
  ok(await page.getByTestId('invite-gift-view-only').isVisible(), 'public link: view-only note');
  await page.getByTestId('invite-gift-back').click();
  ok(await page.getByTestId('invite-gift-presentation').count() === 0, 'public link: back to the invitation');
  ok(errs.length === 0, `public link: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}
{
  const st = newState(); const { ctx, page } = await open({ st, signedIn: false });
  await go(page, `/invite/${'S'.repeat(43)}`, 'invite-envelope');
  await page.locator('[data-testid=invite-reveal][data-side=back]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  ok(await page.getByTestId('invite-view-gift').count() === 0, 'standalone invitation ends at the back (no Gift CTA)');
  await ctx.close();
}

await browser.close();
console.log(`\nCheckout + Invite 3 Dec: ${pass} passed, ${fail} failed`);
if (fails.length) console.log(fails.map((f) => `  - ${f}`).join('\n'));
console.log(`Screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
