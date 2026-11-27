// Calendar Gifts - scheduled delivery (client 27 Nov 2026, item 1): a checkout that starts from a planned Gift in the Gift Calendar preselects
// "Bezorging plannen" / "Schedule delivery", fills in the occasion's date when it is known, leaves the time empty, and only continues once a valid
// date and time are chosen. A checkout that does not come from the calendar keeps its old default (send now, no date / time).
// Real browser, signed-in customer, every API call mocked (nothing leaves localhost, nothing is written). "Today" = 1 Dec 2026.
// Journeys: (1) calendar -> date 31 Dec -> "Doorgaan" (resumes the linked open checkout); (2) the calendar context Give sets for "Vind een Gift"
// (occasion 24 Dec), fresh checkout; (3) calendar context without a known date; (4) a normal checkout. NL + EN, 390 px and 1280 px.
//   APP=http://localhost:3100 node scripts/verify-calendar-scheduled-27nov.mjs     (WIDTHS=390,1280 LOCALES=nl,en)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { calendarResponse, upcomingResponse, PERSONAL_DATES } from './lib/calendarV1Fixtures.mjs';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/calendar-scheduled-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (process.env.VERBOSE && m) console.log(c ? 'ok  ' : 'FAIL', m); if (c) pass += 1; else { fail += 1; fails.push(m); } };

const NOW = new Date('2026-12-01T10:00:00+01:00');
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };

const GIFT = { id: 'gift-tpl-1', type: 'offer', status: 'published', availability_state: 'live', is_available: true, title_nl: 'Verrassing', title_en: 'Surprise', description_nl: 'Voor jou gekozen.', description_en: 'Chosen for you.', price_cents: 5000, value_cents: null, reference_value_cents: 5000, is_flexible_value: false, validity_days: 730, images: [], inclusions: ['Ontbijt'], offer_conditions_nl: 'Voor 1 persoon.', offer_conditions_en: 'For 1 person.', location: { id: 'loc-1', name: 'Cafe Flow', city: { name: 'Haarlem' }, active: true } };
const OCC = [{ key: 'occasion.general', value: 'Any occasion', label_nl: 'Universeel', label_en: 'Any occasion', category_key: 'general', icon_asset: 'general.svg', icon_accent: '#E92720', icon_background: '#FFF3F2', shortcut_rank: null, is_default: true,
  copy: { nl: { icon_alt: 'Universeel', overline: 'Voor jou', headline_black: 'Een cadeau', headline_accent: 'voor jou', preview_label: 'Bericht', preview_text: 'Veel plezier!' }, en: { icon_alt: 'Any occasion', overline: 'For you', headline_black: 'A gift', headline_accent: 'for you', preview_label: 'Message', preview_text: 'Enjoy!' } } }];

const T = {
  nl: { datePh: 'Kies een datum', timePh: 'Kies een tijd', err: 'Kies een datum en tijd', d31: '31', d24: '24' },
  en: { datePh: 'Choose a date', timePh: 'Choose a time', err: 'Pick a date and time', d31: '31', d24: '24' },
};

const browser = await chromium.launch();

async function open({ width, locale, calendarContext = null }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 800 } });
  await ctx.clock.setFixedTime(NOW);
  await ctx.addInitScript(({ l, s, cc }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    localStorage.setItem('sb-slcihhzhwbodncrxnohi-auth-token', JSON.stringify(s));
    // what Give1MomentScreen stores when Give is opened from the calendar ("Vind een Gift"), once per page context
    if (cc && !sessionStorage.getItem('lg-calendar-context')) sessionStorage.setItem('lg-calendar-context', JSON.stringify({ state: cc, version: 0 }));
  }, { l: locale, s: SESSION, cc: calendarContext });
  const st = { patches: [], creates: 0, intent: null };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    const body = (() => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } })();
    const priced = (i) => ({ ...i, service_fee_cents: 199, video_fee_cents: 0, amount_cents: 5199, gift_amount_cents: 5000, payment_fee_cents: 0 });
    if (p === '/api/lg/calendar') { const month = url.searchParams.get('month'); return json(month ? calendarResponse(month) : upcomingResponse()); }
    if (p === '/api/lg/me/calendar/dates') return json({ dates: PERSONAL_DATES });
    if (p === '/api/lg/me/calendar/people') return json({ people: [] });
    if (p === '/api/lg/me/calendar/holiday-preferences') return json({ holidays: [] });
    if (p === '/api/lg/me/calendar/reminder-settings') return json({ reminders_enabled: true, reminder_timing: '1_week', channel_email: true, channel_in_app: true });
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return json({ id: 'user-a', email: USER.email, first_name: 'QA', onboarding_completed_at: '2026-01-01T00:00:00Z' });
    if (p === '/api/business/me') return json({ error: 'not_a_business' }, 403);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/gifts/gift-tpl-1') return json(GIFT);
    if (p === '/api/lg/occasions') return json({ default_key: 'occasion.general', occasions: OCC, categories: [] });
    if (p === '/api/lg/give/taxonomy') return json({ categories: [], preferences: [], occasions: [] });
    if (p === '/api/lg/checkout/payment-methods') return json({ methods: [], lg_covered_fee_cents: 32 });
    if (p === '/api/lg/checkout/intent' && m === 'POST') {
      st.creates += 1;
      st.intent = priced({ intent_id: `int-${st.creates}`, status: 'open', gift_id: 'gift-tpl-1', is_gift: !!body.is_gift, delivery_mode: 'now', scheduled_at: null, locale, recipient_name: null, recipient_email: null, personal_message: null, video_message_url: null, occasion: null, card_style: 'classic', card_enabled: true, personalisation_mode: null, calendar_moment_type: body.calendar_moment_type ?? null, calendar_moment_id: body.calendar_moment_id ?? null });
      return json(st.intent, 201);
    }
    const im = p.match(/^\/api\/lg\/checkout\/intent\/([\w-]+)$/);
    if (im) {
      if (im[1] === 'intent-lisa' && !st.intent) {
        // the open checkout the calendar linked to Lisa's birthday (started earlier, delivery not chosen yet)
        st.intent = priced({ intent_id: 'intent-lisa', status: 'open', gift_id: 'gift-tpl-1', is_gift: true, delivery_mode: 'now', scheduled_at: null, locale, recipient_name: 'Lisa', recipient_email: 'lisa@example.invalid', personal_message: null, video_message_url: null, occasion: null, card_style: 'classic', card_enabled: true, personalisation_mode: 'editor', calendar_moment_type: 'personal_date', calendar_moment_id: 'lisa', calendar_moment_year: 2026 });
      }
      if (!st.intent || st.intent.intent_id !== im[1]) return json({ error: 'not_found' }, 404);
      if (m === 'PATCH') { st.patches.push(body); const { gift_id: _g, ...rest } = body; st.intent = priced({ ...st.intent, ...rest }); }
      return json(st.intent);
    }
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(60000);
  return { ctx, page, st, errs };
}

const radio = (page, v) => page.locator(`[data-testid=delivery-${v}]`).getAttribute('aria-checked');
const face = async (page, id) => (await page.locator(`#${id}`).innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

/** On the Delivery & recipient step: the schedule is preselected, the date is as expected, the time is empty; Continue is refused until a time
 * is picked, then the checkout moves on to the card editor and the intent is saved as scheduled at that date and time. */
async function checkScheduledStep(page, st, tag, c, { dateDigit, fillRecipient }) {
  await page.locator('#recipientName').waitFor();
  await page.locator('[data-testid=delivery-later]').waitFor();
  ok(await radio(page, 'later') === 'true' && await radio(page, 'now') === 'false', `${tag} scheduled delivery preselected`);
  const dateFace = await face(page, 'scheduledDate');
  if (dateDigit) ok(dateFace.includes(dateDigit) && !dateFace.includes(c.datePh), `${tag} date prefilled (${dateFace})`);
  else ok(dateFace === c.datePh, `${tag} no known date: date empty (${dateFace})`);
  ok(await face(page, 'scheduledTime') === c.timePh, `${tag} time left empty (${await face(page, 'scheduledTime')})`);
  if (fillRecipient) {
    await page.fill('#recipientName', 'Sanne');
    await page.fill('#recipientEmail', 'sanne@example.invalid');
  }
  await page.fill('#recipientEmailConfirm', fillRecipient ? 'sanne@example.invalid' : 'lisa@example.invalid');
  await page.locator('[data-testid=checkout-continue]:visible').first().click();
  await page.waitForTimeout(600);
  ok(await page.locator('#recipientName').count() === 1, `${tag} Continue blocked without a time`);
  ok((await page.locator('[aria-live=polite]').allInnerTexts()).some((x) => x.includes(c.err)), `${tag} asks for "${c.err}"`);
  if (!dateDigit) {
    await page.locator('#scheduledDate').click();
    await page.locator('[role=gridcell] button:not([disabled])', { hasText: /^15$/ }).first().click();
  }
  await page.locator('#scheduledTime').click();
  await page.getByRole('option', { name: '18', exact: true }).first().click();
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  ok(await face(page, 'scheduledTime') === '18:00', `${tag} time picked (18:00)`);
  await page.waitForTimeout(900); // the immediate PATCH of the picked time
  const last = [...st.patches].reverse().find((x) => 'delivery_mode' in x);
  const expectDate = dateDigit === '31' ? '2026-12-31' : dateDigit === '24' ? '2026-12-24' : '2026-12-15';
  ok(last?.delivery_mode === 'scheduled' && last?.scheduled_at === new Date(`${expectDate}T17:00:00Z`).toISOString(), `${tag} schedule saved in checkout (${last?.delivery_mode} ${last?.scheduled_at})`);
  await page.locator('[data-testid=checkout-continue]:visible').first().click();
  await page.locator('#recipientName').waitFor({ state: 'detached', timeout: 20000 }).then(() => ok(true, ''), () => ok(false, `${tag} Continue works once date and time are set`));
}

for (const width of (process.env.WIDTHS || '390,1280').split(',').map(Number)) {
  for (const locale of (process.env.LOCALES || 'nl,en').split(',')) {
    const c = T[locale];
    const base = `${width}px ${locale}`;

    // 1) From the calendar: 31 Dec (Lisa) -> Doorgaan resumes the linked checkout
    {
      const tag = `${base} calendar Doorgaan`;
      const { ctx, page, st, errs } = await open({ width, locale });
      try {
        await page.goto(`${APP}/calendar`, { waitUntil: 'domcontentloaded', timeout: 180000 });
        await page.getByTestId('calendar-view-toggle').waitFor({ timeout: 180000 });
        await page.locator('button[data-date="2026-12-31"]').click();
        await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
        await page.getByTestId('calendar-date-details').getByTestId('cal-continue').click();
        await page.waitForURL(/\/checkout\/gift-tpl-1\/personalise\/now/, { timeout: 60000 });
        const cc = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-calendar-context') || 'null')?.state);
        ok(cc?.calType === 'personal_date' && cc?.calId === 'lisa' && cc?.calYear === 2026 && cc?.calDate === '2026-12-31', `${tag} calendar moment carried into checkout (${JSON.stringify(cc)})`);
        await checkScheduledStep(page, st, tag, c, { dateDigit: c.d31, fillRecipient: false });
        await page.screenshot({ path: `${SHOTS}/${width}-${locale}-doorgaan.png` }).catch(() => {});
        ok(errs.length === 0, `${tag} page errors: ${errs.join(' | ')}`);
      } catch (e) {
        ok(false, `${tag} crashed: ${e.message.split('\n')[0]}`);
        await page.screenshot({ path: `${SHOTS}/${width}-${locale}-doorgaan-crash.png` }).catch(() => {});
      }
      await ctx.close();
    }

    // 2) "Vind een Gift": Give stored the calendar moment (Sinterklaas-like holiday on 24 Dec); fresh checkout
    {
      const tag = `${base} calendar Give`;
      const { ctx, page, st, errs } = await open({ width, locale, calendarContext: { calType: 'holiday', calId: 'kerst', calYear: 2026, calDate: '2026-12-24', calAt: NOW.getTime() } });
      try {
        await page.goto(`${APP}/checkout/gift-tpl-1/personalise/now?flow=editor`, { waitUntil: 'domcontentloaded', timeout: 180000 });
        await checkScheduledStep(page, st, tag, c, { dateDigit: c.d24, fillRecipient: true });
        ok(st.patches.some((x) => x.calendar_moment_id === 'kerst') || st.intent?.calendar_moment_id === 'kerst', `${tag} purchase still tagged to the calendar moment`);
        ok(errs.length === 0, `${tag} page errors: ${errs.join(' | ')}`);
      } catch (e) {
        ok(false, `${tag} crashed: ${e.message.split('\n')[0]}`);
        await page.screenshot({ path: `${SHOTS}/${width}-${locale}-give-crash.png` }).catch(() => {});
      }
      await ctx.close();
    }

    // 3) From the calendar without a known date: scheduled preselected, date and time both to choose
    {
      const tag = `${base} calendar no date`;
      const { ctx, page, st, errs } = await open({ width, locale, calendarContext: { calType: 'holiday', calId: 'kerst', calYear: 2026, calDate: null, calAt: NOW.getTime() } });
      try {
        await page.goto(`${APP}/checkout/gift-tpl-1/personalise/now?flow=editor`, { waitUntil: 'domcontentloaded', timeout: 180000 });
        await checkScheduledStep(page, st, tag, c, { dateDigit: null, fillRecipient: true });
        ok(errs.length === 0, `${tag} page errors: ${errs.join(' | ')}`);
      } catch (e) {
        ok(false, `${tag} crashed: ${e.message.split('\n')[0]}`);
        await page.screenshot({ path: `${SHOTS}/${width}-${locale}-nodate-crash.png` }).catch(() => {});
      }
      await ctx.close();
    }

    // 4) A normal checkout (not from the calendar) keeps its default: send now, no schedule fields
    {
      const tag = `${base} normal checkout`;
      const { ctx, page, errs } = await open({ width, locale });
      try {
        await page.goto(`${APP}/checkout/gift-tpl-1/personalise/now?flow=editor`, { waitUntil: 'domcontentloaded', timeout: 180000 });
        await page.locator('#recipientName').waitFor();
        await page.locator('[data-testid=delivery-now]').waitFor();
        await page.waitForTimeout(800);
        ok(await radio(page, 'now') === 'true' && await radio(page, 'later') === 'false', `${tag} default stays "send now"`);
        ok(await page.locator('#scheduledDate').count() === 0 && await page.locator('#scheduledTime').count() === 0, `${tag} no date / time fields`);
        ok(errs.length === 0, `${tag} page errors: ${errs.join(' | ')}`);
      } catch (e) {
        ok(false, `${tag} crashed: ${e.message.split('\n')[0]}`);
      }
      await ctx.close();
    }
  }
}
await browser.close();
console.log(`calendar scheduled delivery: ${pass} passed, ${fail} failed`);
for (const f of fails) console.log('  FAIL', f);
process.exit(fail ? 1 : 0);
