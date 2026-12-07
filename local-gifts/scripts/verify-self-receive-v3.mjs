// Self Receive checkout V3 (client brief, 3 Dec 2026): the optional Invitation on Step 3 of Zelf ontvangen.
//   Step 3   "Iemand uitnodigen?" block (no Optional badge, cream Invitation envelope, "Bekijk voorbeeld" + "+ Uitnodiging maken"), buyer
//            section "Jouw gegevens", the example (image + link) opens the same sample invitation preview (not the old video).
//   Editor   create opens the invitation editor directly (no card / invitation chooser), "Uitnodiging opslaan" returns to Step 3 with
//            preview / edit / remove; cancel and browser back keep the saved invitation (unsaved edits are not saved); remove = initial block.
//   Modes    the Self Receive draft stays with Self Receive: Send as a Gift Step 2 is unchanged (both types, none preselected), switching back
//            restores the draft, a removed draft stays removed.
//   Payment  a failed payment keeps the draft and shares nothing; the retry pays the same invitation; paid shows the invitation share panel
//            (public link, managed in My invitations).
//   NL + EN, 390 + 1280 px. Production build on :3100 (APP); every API call is answered inside the browser by a stateful mock.
//   APP=http://localhost:3100 node scripts/verify-self-receive-v3.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { INVITE_FORMATS } from '../../BACKEND/constants/inviteFormats.js';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/self-receive-v3-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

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


const T = {
  nl: { title: 'Iemand uitnodigen?', body: 'De Gift blijft van jou. Na betaling kun je de uitnodiging delen.', example: 'Bekijk voorbeeld', create: '+ Uitnodiging maken', details: 'Jouw gegevens', exampleTitle: 'Voorbeelduitnodiging', save: 'Uitnodiging opslaan', cancel: 'Annuleren', share: 'Deel je uitnodiging', manage: 'Beheer in Mijn uitnodigingen' },
  en: { title: 'Want to invite someone?', body: 'The Gift stays yours. After payment, you can share the invitation.', example: 'View example', create: '+ Create invitation', details: 'Your details', exampleTitle: 'Example invitation', save: 'Save invitation', cancel: 'Cancel', share: 'Share your invitation', manage: 'Manage in My invitations' },
};
const INV_TOKEN = 'V'.repeat(43);

function newState() { return { intent: null, creates: 0, patches: [], pays: [], outcome: 'failed' }; }
/** A stateful stand-in for the checkout API that applies the server's rules: the draft is stamped with the mode it was saved in
 *  (lg.giftInvitation.service.js), mode 'none' clears the card, an Invitation clears the personal-card message. */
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
      st.intent = { intent_id: `int-${st.creates}`, status: 'open', gift_id: 'g-100', is_gift: !!body.is_gift, delivery_mode: 'now', locale: body.locale ?? 'nl', amount_cents: 5199, gift_amount_cents: 5000, service_fee_cents: 199, video_fee_cents: 0, payment_fee_cents: 0, recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: 'classic', card_enabled: true, personalisation_mode: body.personalisation_mode ?? null, card_type: null, invitation_draft: null, invitation_scope: null, card_types_available: true, buyer_email: signedIn ? USER.email : null, buyer_name: 'Clement Vos' };
      return json(st.intent, 201);
    }
    let mm;
    if ((mm = p.match(/^\/api\/lg\/checkout\/intent\/(int-\d+)\/pay$/)) && m === 'POST') { st.pays.push({ body, intent: structuredClone(st.intent) }); return json({ payment_id: `pay-${st.pays.length}` }); }
    if ((mm = p.match(/^\/api\/lg\/checkout\/(pay-\d+)\/status$/))) {
      const paidIntent = st.pays.at(-1)?.intent ?? {};
      if (st.outcome !== 'paid') return json({ status: st.outcome, gift_id: 'g-100', is_gift: false });
      const inv = !paidIntent.is_gift && paidIntent.card_type === 'invitation' && paidIntent.invitation_scope === 'self' && paidIntent.personalisation_mode !== 'none';
      return json({ status: 'paid', gift_id: 'g-100', is_gift: false, delivery_mode: 'now', card_style: 'classic', amount_cents: 5199, buyer_email: USER.email, ...(inv ? { invitation_token: INV_TOKEN, invitation_title: paidIntent.invitation_draft?.title ?? null } : {}) });
    }
    if ((mm = p.match(/^\/api\/lg\/checkout\/intent\/(int-\d+)$/))) {
      if (!st.intent || st.intent.intent_id !== mm[1]) return json({ error: 'not found' }, 404);
      if (m === 'PATCH') {
        st.patches.push(body);
        const { gift_id: _g, ...rest } = body;
        const isGift = 'is_gift' in rest ? !!rest.is_gift : st.intent.is_gift;
        const mode = rest.personalisation_mode ?? st.intent.personalisation_mode;
        if (mode === 'none') Object.assign(rest, { card_enabled: false, personal_message: null, video_message_url: null });
        if (rest.card_type === 'invitation') Object.assign(rest, { personal_message: null, video_message_url: null, card_copy: null });
        if (rest.invitation_draft) { rest.invitation_draft = { ...rest.invitation_draft, scope: isGift ? 'gift' : 'self' }; rest.invitation_scope = rest.invitation_draft.scope; }
        if ('invitation_draft' in rest && rest.invitation_draft === null) rest.invitation_scope = null;
        st.intent = { ...st.intent, ...rest };
      }
      return json(st.intent);
    }
    return json([]);
  });
}

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', st }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 844 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(({ l, s, key }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', 'light');
    localStorage.setItem(key, JSON.stringify(s));
  }, { l: locale, s: SESSION, key: AUTH_KEY });
  await mockApi(ctx, st, { signedIn: true });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, errs };
}
const NAV = 60000;
const text = async (page, id) => (await page.getByTestId(id).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
const state = (page) => page.getByTestId('self-invite').getAttribute('data-state').catch(() => null);
const waitFor = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const barOf = (width) => (width < 1024 ? '[data-testid=gift-cta]' : '[data-testid=gift-cta-desktop]');
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function toStep3(page, width) {
  await page.goto(`${APP}/gift/g-100`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator(`${barOf(width)} [data-testid=gift-cta-self]`).click({ timeout: 120000 });
  await page.waitForURL(/\/checkout\/g-100\/payment/, { timeout: NAV });
  await page.getByTestId('self-review').waitFor({ timeout: NAV });
  await page.getByTestId('self-invite').waitFor({ timeout: NAV });
}
/** "+ Uitnodiging maken" -> the editor (no chooser) -> moment -> front -> details -> "Uitnodiging opslaan" -> Step 3. */
async function createInvitation(page, tag, Tl, { title = null } = {}) {
  await page.getByTestId('self-invite-create').click();
  await page.waitForURL(/\/personalise\/self\?flow=editor/, { timeout: NAV });
  await page.getByTestId('invite-checkout-editor').waitFor({ timeout: NAV });
  ok(await page.getByTestId('card-type-choice').count() === 0 && await page.getByTestId('card-type-card').count() === 0, `${tag} create opens the invitation editor directly (no card / invitation chooser)`);
  ok(await page.getByTestId('card-editor').count() === 0, `${tag} no Personal card editor`);
  await page.getByTestId('invite-moment-samen_tafelen').click(); await page.waitForTimeout(150);
  await page.getByTestId('invite-checkout-next').click(); await page.waitForTimeout(150);
  await page.getByTestId('invite-checkout-next').click(); await page.waitForTimeout(150);
  if (title) await page.getByTestId('invite-title').fill(title);
  ok((await text(page, 'checkout-continue')).includes(Tl.save), `${tag} finish reads "${Tl.save}" (${await text(page, 'checkout-continue')})`);
  ok((await text(page, 'invite-checkout-cancel')) === Tl.cancel && await page.getByTestId('card-skip').count() === 0, `${tag} "${Tl.cancel}" instead of skip`);
  await page.locator('[data-testid=invite-checkout-editor] [data-testid=checkout-continue]').click();
  await page.waitForURL(/\/checkout\/g-100\/payment/, { timeout: NAV });
  await page.getByTestId('self-review').waitFor({ timeout: NAV });
}

const SHOTDIR = process.env.V3_SHOTS || SHOTS;
mkdirSync(SHOTDIR, { recursive: true });

// ── 1. Step 3 empty + example + create / save / preview / edit / cancel / back / remove, NL + EN, 390 + 1280 ─────────────────────────
for (const locale of ['nl', 'en']) {
  for (const width of [390, 1280]) {
    const Tl = T[locale]; const tag = `${locale} ${width}px`; const st = newState();
    const { ctx, page, errs } = await open({ width, locale, st });
    await toStep3(page, width);
    ok(st.patches.at(-1)?.personalisation_mode === 'none' && st.patches.at(-1)?.is_gift === false, `${tag} Zelf ontvangen: Step 3 without anything extra`);

    // empty block
    ok((await state(page)) === 'empty', `${tag} the optional invitation block`);
    ok((await text(page, 'self-invite-title')) === Tl.title, `${tag} heading "${Tl.title}"`);
    ok((await text(page, 'self-invite-body')) === Tl.body, `${tag} description`);
    ok((await text(page, 'self-invite-example')) === Tl.example && (await text(page, 'self-invite-create')) === Tl.create, `${tag} "${Tl.example}" + "${Tl.create}"`);
    const blockText = await text(page, 'self-invite');
    ok(!/optioneel|optional/i.test(blockText) && await page.getByTestId('self-reveal-badge').count() === 0, `${tag} no Optional badge (${blockText})`);
    ok(await page.getByTestId('self-reveal').count() === 0 && await page.getByTestId('pf-example-video').count() === 0, `${tag} no old Gift Reveal block / video`);
    ok(await page.getByTestId('self-invite-envelope').isVisible(), `${tag} invitation envelope (cream, LG seal)`);
    ok(await page.locator('[data-testid=self-invite-envelope-wrap] [data-testid*=seal], [data-testid=self-invite-envelope-wrap] svg, [data-testid=self-invite-envelope-wrap] img').count() > 0, `${tag} envelope artwork rendered`);
    ok((await text(page, 'pay-row-from')).includes(Tl.details), `${tag} buyer section "${Tl.details}"`);
    // visually secondary: the create button is outlined, the pay button filled
    const createBg = await page.getByTestId('self-invite-create').evaluate((e) => getComputedStyle(e).backgroundColor);
    const payBg = await page.locator('[data-testid^=pay-button]:visible').first().evaluate((e) => getComputedStyle(e).backgroundColor);
    ok(createBg !== payBg, `${tag} create is secondary to pay (${createBg} vs ${payBg})`);
    ok(await noHScroll(page), `${tag} no horizontal scroll`);
    if (locale === 'nl' && width === 390) await page.screenshot({ path: `${SHOTDIR}/v3-step3-empty-nl-390.png`, fullPage: true });

    // example: from the link and from the envelope image, the same sample invitation
    for (const from of ['self-invite-example', 'self-invite-envelope']) {
      await page.getByTestId(from).first().click();
      await page.getByTestId('reveal-preview-overlay').waitFor({ timeout: 15000 });
      ok((await text(page, 'reveal-preview-title')) === Tl.exampleTitle, `${tag} ${from} opens the sample invitation ("${Tl.exampleTitle}")`);
      ok(await page.getByTestId('pf-example-video').count() === 0, `${tag} ${from}: not the old example video`);
      await page.getByTestId('reveal-preview-close').click();
      ok(await waitFor(async () => await page.getByTestId('reveal-preview-overlay').count() === 0), `${tag} ${from}: closes back to Step 3`);
    }
    ok(st.patches.every((b) => b.card_type !== 'invitation'), `${tag} viewing the example saves nothing`);

    // create -> editor (no chooser) -> save -> Step 3 saved
    await createInvitation(page, tag, Tl);
    ok(await waitFor(async () => (await state(page)) === 'saved'), `${tag} back on Step 3 with the invitation saved`);
    const saved = st.intent;
    ok(saved.card_type === 'invitation' && saved.is_gift === false && saved.invitation_scope === 'self' && !!saved.invitation_draft, `${tag} saved on the order as a Self Receive invitation (scope ${saved.invitation_scope})`);
    ok(!saved.personal_message && !saved.reveal_recipient_email, `${tag} no personal-card message, no Reveal recipient`);
    const name0 = await text(page, 'self-invite-name');
    ok(name0.length > 0, `${tag} summary shows the invitation (${name0})`);
    ok(await page.getByTestId('self-invite-preview').isVisible() && await page.getByTestId('self-invite-edit').isVisible() && await page.getByTestId('self-invite-remove').isVisible(), `${tag} preview / edit / remove`);
    ok(/1[,.]99/.test(await page.locator('body').innerText()), `${tag} no extra cost beyond the Gift service`);
    if (width === 390) {
      // Self Receive V3: phone layout, the invitation block, the pay button and any fixed/sticky bar never overlap (checked at the top,
      // with the block in view and at the bottom of the page), screenshot after the animations have finished.
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
      await page.waitForTimeout(400);
      const overlaps = [];
      for (const pos of ['top', 'block', 'bottom']) {
        if (pos === 'block') await page.getByTestId('self-invite').scrollIntoViewIfNeeded();
        else await page.evaluate((p) => window.scrollTo(0, p === 'top' ? 0 : document.documentElement.scrollHeight), pos);
        await page.waitForTimeout(250);
        overlaps.push(...(await page.evaluate((p) => {
          const r = (el) => el.getBoundingClientRect();
          const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom && a.height > 0 && b.height > 0;
          const block = document.querySelector('[data-testid=self-invite]'); const pay = document.querySelector('[data-testid=pay-button-mobile]');
          const out = [];
          if (block && pay && hit(r(block), r(pay))) out.push(`${p}: invitation block overlaps the pay button`);
          const bars = [...document.querySelectorAll('body *')].filter((el) => { const s = getComputedStyle(el); return (s.position === 'fixed' || s.position === 'sticky') && s.visibility !== 'hidden' && s.display !== 'none' && r(el).height > 0 && r(el).bottom > 0 && r(el).top < window.innerHeight; });
          for (const bar of bars) {
            if (bar.contains(block) || bar.contains(pay) || (block && block.contains(bar)) || (pay && pay.contains(bar))) continue;
            const name = bar.getAttribute('data-testid') || bar.tagName.toLowerCase();
            const vis = (el) => { const b = r(el); return b.bottom > 0 && b.top < window.innerHeight; };
            if (block && vis(block) && hit(r(bar), r(block))) out.push(`${p}: ${name} overlaps the invitation block`);
            if (pay && vis(pay) && hit(r(bar), r(pay))) out.push(`${p}: ${name} overlaps the pay button`);
          }
          return out;
        }, pos)));
      }
      ok(overlaps.length === 0, `${tag} invitation block, pay button and fixed bars do not overlap (${overlaps.join('; ') || 'none'})`);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
      await page.waitForTimeout(300);
      if (locale === 'nl') {
        await page.screenshot({ path: `${SHOTDIR}/v3-step3-saved-nl-390.png`, fullPage: true });
        await page.getByTestId('self-invite').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SHOTDIR}/v3-step3-saved-nl-390-viewport.png` });
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(250);
        await page.screenshot({ path: `${SHOTDIR}/v3-step3-saved-nl-390-bottom.png` });
        await page.evaluate(() => window.scrollTo(0, 0));
      }
    }

    // preview: the buyer's own invitation
    await page.getByTestId('self-invite-preview').click();
    await page.getByTestId('reveal-preview-overlay').waitFor({ timeout: 15000 });
    ok((await text(page, 'reveal-preview-title')) !== Tl.exampleTitle, `${tag} preview shows the buyer's own invitation, not the sample`);
    await page.getByTestId('reveal-preview-close').click();
    await waitFor(async () => await page.getByTestId('reveal-preview-overlay').count() === 0);

    // edit -> change the title -> cancel: the saved invitation is kept, the unsaved edit is not saved
    const before = st.patches.length;
    await page.getByTestId('self-invite-edit').click();
    await page.getByTestId('invite-checkout-editor').waitFor({ timeout: NAV });
    ok(await page.getByTestId('card-type-choice').count() === 0, `${tag} edit opens the invitation editor directly`);
    await page.getByTestId('invite-title').fill('Niet bewaard');
    await page.waitForTimeout(1500); // longer than the autosave debounce
    ok(st.patches.length === before, `${tag} unsaved edits are not autosaved (${st.patches.length - before} PATCH)`);
    await page.getByTestId('invite-checkout-cancel').click();
    await page.waitForURL(/\/payment/, { timeout: NAV });
    ok(await waitFor(async () => (await state(page)) === 'saved') && (await text(page, 'self-invite-name')) === name0, `${tag} cancel: back on Step 3, saved invitation kept (${await text(page, 'self-invite-name')})`);

    // edit -> browser back: the same
    await page.getByTestId('self-invite-edit').click();
    await page.getByTestId('invite-checkout-editor').waitFor({ timeout: NAV });
    await page.getByTestId('invite-title').fill('Ook niet bewaard');
    await page.goBack();
    await page.waitForURL(/\/payment/, { timeout: NAV });
    ok(await waitFor(async () => (await state(page)) === 'saved') && (await text(page, 'self-invite-name')) === name0 && st.intent.invitation_draft?.title !== 'Ook niet bewaard', `${tag} back: saved invitation kept`);

    // edit -> save: the change is saved
    await page.getByTestId('self-invite-edit').click();
    await page.getByTestId('invite-checkout-editor').waitFor({ timeout: NAV });
    await page.getByTestId('invite-title').fill('Etentje met Sanne');
    await page.locator('[data-testid=invite-checkout-editor] [data-testid=checkout-continue]').click();
    await page.waitForURL(/\/payment/, { timeout: NAV });
    ok(await waitFor(async () => (await text(page, 'self-invite-name')) === 'Etentje met Sanne') && st.intent.invitation_draft?.title === 'Etentje met Sanne', `${tag} edit + save updates the invitation`);

    // remove -> the initial block
    await page.getByTestId('self-invite-remove').click();
    ok(await waitFor(async () => (await state(page)) === 'empty'), `${tag} remove: back to the initial block`);
    ok(st.intent.personalisation_mode === 'none' && st.intent.card_enabled === false && !st.intent.invitation_draft && st.intent.card_type == null, `${tag} remove saved: no invitation on the order`);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('self-invite').waitFor({ timeout: NAV });
    ok((await state(page)) === 'empty', `${tag} removed stays removed after a reload`);
    ok(errs.length === 0, `${tag} no page errors (${errs.slice(0, 2).join(' | ')})`);
    await ctx.close();
  }
}

// ── 2. Mode switching (section 04): the Self Receive draft stays with Self Receive; Send as a Gift unchanged ─────────────────────────
for (const locale of ['nl', 'en']) {
  const Tl = T[locale]; const tag = `${locale} switch`; const st = newState();
  const { ctx, page, errs } = await open({ locale, st });
  await toStep3(page, 390);
  await createInvitation(page, tag, Tl, { title: 'Alleen voor mij' });
  ok(await waitFor(async () => (await state(page)) === 'saved'), `${tag} self invitation saved`);

  // to Send as a Gift: Step 1 -> Step 2 shows the two card types, none preselected (the self draft does not leak)
  await page.goto(`${APP}/gift/g-100`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=gift-cta] [data-testid=gift-cta-give]').click({ timeout: 120000 });
  await page.getByTestId('recipient-delivery').waitFor({ timeout: NAV });
  await page.getByTestId('delivery-share').click();
  await page.fill('#recipientName', 'Sanne');
  await page.locator('[data-testid=checkout-continue]:visible').first().click();
  await page.getByTestId('card-type-choice').waitFor({ timeout: NAV });
  ok(await waitFor(async () => st.intent.is_gift === true), `${tag} the order switched to Send as a Gift`);
  ok((await page.getByTestId('card-type-card').first().getAttribute('aria-checked')) === 'false' && (await page.getByTestId('card-type-invitation').first().getAttribute('aria-checked')) === 'false', `${tag} Send as a Gift Step 2: both card types offered, none preselected (unchanged)`);
  ok(await page.getByTestId('card-skip').count() > 0, `${tag} Send as a Gift keeps its skip`);
  // choosing Invitation on Send opens the moment picker, never the self draft
  await page.getByTestId('card-type-invitation').first().click();
  await page.getByTestId('invite-checkout-editor').waitFor({ timeout: NAV });
  ok((await page.getByTestId('invite-checkout-editor').getAttribute('data-step')) === 'moment', `${tag} Send's invitation starts at the moment picker (no self draft: ${await page.getByTestId('invite-checkout-editor').getAttribute('data-step')})`);

  // back to Zelf ontvangen: the saved self invitation comes back
  await page.goto(`${APP}/gift/g-100`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=gift-cta] [data-testid=gift-cta-self]').click({ timeout: 120000 });
  await page.waitForURL(/\/payment/, { timeout: NAV });
  await page.getByTestId('self-invite').waitFor({ timeout: NAV });
  ok(await waitFor(async () => (await state(page)) === 'saved'), `${tag} back to Zelf ontvangen: the saved invitation is restored`);
  ok(await waitFor(async () => st.intent.is_gift === false && st.intent.card_type === 'invitation' && st.intent.invitation_scope === 'self' && st.intent.invitation_draft?.title === 'Alleen voor mij'), `${tag} restored on the order (${st.intent.invitation_draft?.title}, scope ${st.intent.invitation_scope})`);

  // remove, switch to Send and back: removed stays removed
  await page.getByTestId('self-invite-remove').click();
  await waitFor(async () => (await state(page)) === 'empty');
  await page.goto(`${APP}/gift/g-100`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=gift-cta] [data-testid=gift-cta-give]').click({ timeout: 120000 });
  await page.getByTestId('recipient-delivery').waitFor({ timeout: NAV });
  await page.goto(`${APP}/gift/g-100`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid=gift-cta] [data-testid=gift-cta-self]').click({ timeout: 120000 });
  await page.waitForURL(/\/payment/, { timeout: NAV });
  await page.getByTestId('self-invite').waitFor({ timeout: NAV });
  await page.waitForTimeout(800);
  ok((await state(page)) === 'empty' && !st.intent.invitation_draft, `${tag} a removed invitation stays removed after switching modes`);
  ok(errs.length === 0, `${tag} no page errors (${errs.slice(0, 2).join(' | ')})`);
  await ctx.close();
}

// ── 3. Payment: failed keeps the draft (no invitation live), retry pays it; paid shows the share panel ───────────────────────────────
for (const locale of ['nl', 'en']) {
  const Tl = T[locale]; const tag = `${locale} pay`; const st = newState();
  const { ctx, page, errs } = await open({ locale, st });
  await toStep3(page, 390);
  await createInvitation(page, tag, Tl, { title: 'Samen eten' });
  await waitFor(async () => (await state(page)) === 'saved');
  const payNow = async () => {
    await page.locator('#termsAccepted').check().catch(() => {});
    await page.locator('[data-testid^=pay-button]:visible').first().click();
    await page.waitForURL(/\/checkout\/thank-you/, { timeout: NAV });
  };
  st.outcome = 'failed';
  await payNow();
  ok(st.pays.length === 1 && st.pays[0].intent.card_type === 'invitation' && st.pays[0].intent.invitation_scope === 'self', `${tag} pay sends the Self Receive order with the invitation`);
  ok(!st.pays[0].intent.reveal_recipient_email, `${tag} no Reveal recipient needed for the invitation`);
  await page.waitForTimeout(1500);
  ok(await page.getByTestId('thankyou-invite-share').count() === 0 && await page.getByTestId('thankyou-paid').count() === 0, `${tag} failed payment: no invitation shared`);
  await page.goto(`${APP}/checkout/g-100/payment`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('self-invite').waitFor({ timeout: NAV });
  ok(await waitFor(async () => (await state(page)) === 'saved') && (await text(page, 'self-invite-name')) === 'Samen eten', `${tag} after the failed payment the draft is kept on Step 3`);
  st.outcome = 'paid';
  await payNow();
  ok(st.pays.length === 2 && st.pays[1].intent.invitation_draft?.title === 'Samen eten', `${tag} retry pays the same invitation`);
  await page.getByTestId('thankyou-invite-share').waitFor({ timeout: NAV });
  const share = await text(page, 'thankyou-invite-share');
  ok(share.includes(Tl.share) && share.includes(Tl.manage), `${tag} thank-you: "${Tl.share}" + "${Tl.manage}"`);
  ok((await text(page, 'invite-share-url')).includes(`/invite/${INV_TOKEN}`), `${tag} shares the public invitation link (${await text(page, 'invite-share-url')})`);
  ok(!/SECR-ETCD|LG-SECRETID/.test(share), `${tag} the share panel carries no Gift code`);
  ok((await page.getByTestId('thankyou-invite-manage').getAttribute('href')) === '/invites', `${tag} managed in My invitations`);
  if (locale === 'nl') await page.screenshot({ path: `${SHOTDIR}/v3-thankyou-nl-390.png`, fullPage: true });
  ok(errs.length === 0, `${tag} no page errors (${errs.slice(0, 2).join(' | ')})`);
  await ctx.close();
}

// ── 4. Send as a Gift Step 2 at desktop stays as before (chooser, both types, skip) ───────────────────────────────────────────────
{
  const st = newState(); const { ctx, page, errs } = await open({ width: 1280, st });
  await page.goto(`${APP}/checkout/g-100/personalise/now?flow=editor`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('recipient-delivery').waitFor({ timeout: 120000 });
  await page.getByTestId('delivery-share').click();
  await page.fill('#recipientName', 'Sanne');
  await page.locator('[data-testid=checkout-continue]:visible').first().click();
  await page.getByTestId('card-type-choice').waitFor({ timeout: NAV });
  ok(await page.getByTestId('card-type-card').first().isVisible() && await page.getByTestId('card-type-invitation').first().isVisible(), 'send desktop: both card types');
  ok(await page.getByTestId('self-invite').count() === 0, 'send desktop: no Self Receive block');
  ok(errs.length === 0, `send desktop: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

await browser.close();
console.log(`Self Receive V3: ${pass} passed, ${fail} failed  (screenshots: ${SHOTDIR})`);
if (fail) { for (const f of fails) console.log('  FAIL', f); process.exit(1); }
