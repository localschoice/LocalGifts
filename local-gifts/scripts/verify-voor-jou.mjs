// Haarlem pilot "Voor jou" (brief V7.2, client answers 10 Dec 2026). API mocked with page.route, nothing leaves localhost. The mock
// question endpoint runs the REAL server rule (BACKEND/services/lg.questions.service.js pickProactiveQuestion) over the events the page
// posts, so the caps are the server's own.
//   1. Navigation: guests keep Home / Ontdek / Geven / Inloggen; signed in the fifth tab is Voor jou -> /voor-jou (phone + desktop header).
//   2. Voor jou: greeting, profile icon -> /profile, cold start (no action cards, local inspiration, one question), real cards when data
//      exists (unused Gifts, calendar moment, invitation needing action) and hidden when done / past, honest empty suggestions.
//   3. Q01 / Q02 click flow into Give Step 3 (/give/review) with the right match3 params: budget popup (+ All budgets), closing keeps the
//      page, essential recipient step, known budget + birthday -> Step 3 directly.
//   4. Caps: a skipped proactive question is not replaced by another one in the same session.
//   5. Q03: multi-positive, Maybe / Prefer new exclusive, one answer posted, thanks.
//   6. Customer-initiated entry on Home + Discover (proactive=false).
//   NL + EN, 320 / 390 / 1280 px, no horizontal scroll. Screenshots to SHOTS.
//   APP=http://localhost:3151 node scripts/verify-voor-jou.mjs
import { mkdirSync } from 'node:fs';
import { engine, ctxOptions } from './lib/deviceEnv.mjs';

process.env.SUPABASE_URL ??= 'http://127.0.0.1:9';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'stub';
const { pickProactiveQuestion } = await import('../../BACKEND/services/lg.questions.service.js');

const APP = process.env.APP || 'http://localhost:3151';
const SHOTS = process.env.SHOTS || '/tmp/voor-jou-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); console.log('FAIL', m); } };

const L = {
  nl: { tabsOut: ['Home', 'Ontdek', 'Geven', 'Inloggen'], tab: 'Voor jou', title: 'Voor jou', greeting: 'Fijn dat je er bent.', q01: 'Waar heb je zin in?', q02: 'Voor wie zoek je iets leuks?', q03: 'Voor herhaling vatbaar?', local: 'Lokale inspiratie', mine: 'Misschien iets voor jou', help: 'Ontdek iets leuks dichtbij', all: 'Alle budgetten', together: 'Samen genieten' },
  en: { tabsOut: ['Home', 'Discover', 'Give', 'Sign in'], tab: 'For you', title: 'For you', greeting: 'Good to see you.', q01: 'What are you in the mood for?', q02: 'Who are you looking for something special for?', q03: 'Would you do it again?', local: 'Local inspiration', mine: 'Maybe something for you', help: 'Discover something special nearby', all: 'All budgets', together: 'Enjoy something together' },
};

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'owner@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';
const POINT = { label: 'Haarlem', lat: 52.38, lng: 4.64 };
const today = (d = 0) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

const TAX = {
  taxonomyVersion: 'vj-test',
  moments: [{ key: 'birthday', label_nl: 'Verjaardag', label_en: 'Birthday' }, { key: 'just_because', label_nl: 'Zomaar', label_en: 'Just Because' }, { key: 'for_myself', label_nl: 'Voor mezelf', label_en: 'For Myself' }],
  preferences: [{ key: 'all', is_all: true, label_nl: 'Alles', label_en: 'Everything' }, { key: 'together', label_nl: 'Samen genieten', label_en: 'Together' }, { key: 'experience', label_nl: 'Een belevenis', label_en: 'An Experience' }],
  relationships: [{ key: 'myself', label_nl: 'Mezelf', label_en: 'Myself' }, { key: 'someone_else', label_nl: 'Iemand anders', label_en: 'Someone else' }],
  occasions: [{ key: 'birthday', label_nl: 'Verjaardag', label_en: 'Birthday' }], goals: [], wishes: [], refinement_groups: [], participant_options: [], step2: {},
};
const GIFT = (i) => ({ id: `g${i}`, title_nl: `Lunch voor 2 #${i}`, title_en: `Lunch for 2 #${i}`, type: 'offer', price_cents: 1500 + i * 100, image_url: null, location: { id: `loc-${i}`, name: 'Soulfood Originals' } });
const MOMENT = (o) => ({ type: 'personal_date', id: 'pd-1', name_nl: 'Emma', name_en: 'Emma', person_name: 'Emma', kind: 'birthday', relationship: 'friend', moment_key: 'birthday', give_occasion_key: 'birthday', year: 2026, date: today(9), end_date: today(9), days_remaining: 9, status: 'needed', gifts: [], open_checkout: null, scope: 'personal', ...o });
const INVITE = (o) => ({ id: 'inv-1', title: 'Borrel', lifecycle: 'active', rsvp_enabled: true, rsvp_window: { new: true }, event_date: today(20), totals: { yes: 0, maybe: 0, no: 0, total: 0 }, ...o });

const browser = await engine.launch();

/**
 * data: { gifts: [] (unused), moments: [], invites: [], suggestions: [], q03: [] (candidates) }; give3: preset Give answers.
 * Returns the page + recorded calls (events, feedback, match3 params).
 */
async function open({ width, locale = 'nl', signedIn = true, data = {}, give3 = null }) {
  const ctx = await browser.newContext(ctxOptions(width, width >= 1024 ? 900 : 844));
  await ctx.addInitScript(({ l, s, key, point, g3 }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', 'light');
    localStorage.setItem('lg-consent', JSON.stringify({ v: 1, analytics: false, marketing: false, at: Date.now() }));
    sessionStorage.setItem('lg-discover-filters', JSON.stringify({ state: { referencePoint: point, defaultReferencePoint: point }, version: 4 }));
    if (g3) sessionStorage.setItem('lg-give3-answers', JSON.stringify({ state: g3, version: 0 }));
    if (s) localStorage.setItem(key, JSON.stringify(s)); else localStorage.removeItem(key);
  }, { l: locale, s: signedIn ? SESSION : null, key: AUTH_KEY, point: POINT, g3: give3 });
  const rec = { events: [], feedback: [], match3: [], suggestionParams: [] };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const q = Object.fromEntries(url.searchParams);
    const body = () => { try { return JSON.parse(req.postData() || '{}'); } catch { return {}; } };
    if (p === '/api/business/me') return signedIn ? json({ error: 'not_a_business' }, 403) : json({}, 401);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return signedIn ? json({ id: USER.id, email: USER.email, name: 'Sophie Jansen', locale, onboarding_completed_at: '2026-01-01T00:00:00Z' }) : json({}, 401);
    if (p === '/api/lg/me/gifts') {
      const items = q.tab === 'received' ? (data.gifts ?? []) : [];
      return json({ tab: q.tab, filter: 'active', items, total: items.length, page: 1, limit: 20 });
    }
    if (p === '/api/lg/calendar') return json({ moments: data.moments ?? [], progress: null, signed_in: signedIn });
    if (p === '/api/lg/me/invites') return json({ available: true, invites: data.invites ?? [] });
    if (p === '/api/lg/voor-jou/suggestions') { rec.suggestionParams.push(q); return json({ gifts: data.suggestions ?? [GIFT(1), GIFT(2), GIFT(3), GIFT(4)], total: 4, boosted: false }); }
    if (p === '/api/lg/me/voor-jou/question') {
      const picked = pickProactiveQuestion({ events: rec.events, sessionId: q.session_id, context: { occasion: q.known_occasion === '1', preference: q.known_preference === '1', recipient: q.known_recipient === '1' }, q03Candidates: (data.q03 ?? []).filter((c) => !rec.feedback.some((f) => f.gift_instance_id === c.gift_instance_id)) });
      if (!picked) return json({ question: null, available: true });
      const { repeat, ...question } = picked;  
      return json({ question, available: true });
    }
    if (p === '/api/lg/me/questions/events') {
      const b = body();
      rec.events.push({ id: `e${rec.events.length}`, created_at: new Date().toISOString(), proactive: b.proactive !== false, location_id: (data.q03 ?? []).find((c) => c.gift_instance_id === b.gift_instance_id)?.location_id ?? null, ...b });
      return json({ recorded: true });
    }
    if (p === '/api/lg/me/return-feedback') {
      const b = body();
      if (rec.feedback.some((f) => f.gift_instance_id === b.gift_instance_id)) return json({ error: 'already_answered' }, 409);
      rec.feedback.push(b);
      return json({ answer: b.options.includes('maybe') ? 'maybe' : 'positive' }, 201);
    }
    if (p === '/api/lg/give/taxonomy3') return json(TAX);
    if (p === '/api/lg/give/match3' || p === '/api/lg/give/counts3') {
      if (p === '/api/lg/give/match3') rec.match3.push(q);
      return json({ result_mode: 'personal', relevance_level: q.moment ? 2 : 0, overall_top3: [], top3_by_category: [], total_matches: 0, empty_state_code: 'no_matches', empty_state_actions: ['adjust_budget', 'discover'], explore_more: [], counts: {} });
    }
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/gifts') return json({ gifts: [GIFT(1), GIFT(2)], total: 2, page: 1, limit: 20 });
    if (p === '/api/lg/places') return json({ places: [], total: 0, page: 1, limit: 20 });
    if (p === '/api/lg/reference-location') return json(POINT);
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  return { ctx, page, errs, rec };
}
const go = async (page, path, testId) => {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  if (testId) await page.getByTestId(testId).first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
};
const txt = (page, id) => page.getByTestId(id).first().innerText().then((s) => s.replace(/\s+/g, ' ').trim());
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
const settle = (page) => page.waitForTimeout(400);
const waitUrl = (page, re) => page.waitForURL(re, { timeout: 30000 }).then(() => true).catch(() => false);

// ── 1. Navigation ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const T = L[locale];
  {
    const { ctx, page } = await open({ width: 390, locale, signedIn: false });
    await go(page, '/home', 'bottom-nav-signin');
    const tabs = await page.locator('a[data-testid^=bottom-nav-]').allInnerTexts();
    ok(JSON.stringify(tabs.map((s) => s.trim()).filter(Boolean)) === JSON.stringify(T.tabsOut), `guest nav ${locale}: ${tabs.join('|')}`);
    ok(await page.getByTestId('bottom-nav-voorjou').count() === 0, `guest nav ${locale}: no Voor jou tab`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ width: 390, locale });
    await go(page, '/home', 'bottom-nav-voorjou');
    ok((await txt(page, 'bottom-nav-voorjou')) === T.tab, `signed-in nav ${locale}: fifth tab "${T.tab}"`);
    ok(await page.getByTestId('bottom-nav-voorjou').getAttribute('href') === '/voor-jou', `signed-in nav ${locale}: -> /voor-jou`);
    ok(await page.getByTestId('bottom-nav-profile').count() === 0, `signed-in nav ${locale}: Profiel tab replaced`);
    await page.getByTestId('bottom-nav-voorjou').click();
    ok(await waitUrl(page, /\/voor-jou$/), `signed-in nav ${locale}: tab opens Voor jou`);
    await page.getByTestId('voor-jou').waitFor();
    ok(await page.getByTestId('bottom-nav-voorjou').getAttribute('aria-current') === 'page', `signed-in nav ${locale}: tab active`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ width: 1280, locale });
    await go(page, '/home', 'consumer-header');
    await page.waitForTimeout(800);
    const desk = await page.locator('header nav[aria-label=Primary] a').allInnerTexts();
    ok(desk.map((s) => s.trim()).includes(T.tab), `desktop header ${locale}: ${desk.join('|')}`);
    await ctx.close();
  }
}

// ── 2. Voor jou page ───────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const T = L[locale];
  for (const width of [320, 390, 1280]) {
    const tag = `cold start ${locale} ${width}`;
    const { ctx, page, errs } = await open({ width, locale });
    await go(page, '/voor-jou', 'vj-greeting');
    await page.getByTestId('vj-suggestion').first().waitFor();
    ok((await page.locator('h1').first().innerText()).trim() === T.title, `${tag}: title`);
    ok((await txt(page, 'vj-greeting')) === T.greeting, `${tag}: greeting`);
    ok(await page.getByTestId('vj-actions').count() === 0, `${tag}: no empty action section`);
    ok((await page.locator('#vj-suggest-title').innerText()).trim() === T.local, `${tag}: local inspiration`);
    ok(await page.getByTestId('vj-suggestion').count() === 4, `${tag}: 4 suggestions`);
    await page.getByTestId('vj-question-Q01').waitFor();
    ok((await page.getByTestId('vj-question-Q01').locator('h3').innerText()).trim() === T.q01, `${tag}: Q01 copy`);
    ok(await page.locator('[data-testid^=vj-question-Q]').count() === 1, `${tag}: one visible question`);
    ok(await page.getByTestId('vj-help-voor_jou').count() === 0, `${tag}: no second question next to it`);
    ok(await noHScroll(page), `${tag}: no horizontal scroll`);
    await shot(page, `cold-${locale}-${width}`);
    if (width === 390) {
      await page.getByTestId('vj-profile-link').click();
      ok(await waitUrl(page, /\/profile$/), `${tag}: profile icon -> /profile`);
      await page.getByTestId('bottom-nav-voorjou').waitFor();
      ok(await page.getByTestId('bottom-nav-voorjou').getAttribute('aria-current') === 'page', `${tag}: Voor jou stays active on the profile`);
    }
    ok(!errs.length, `${tag}: no page errors ${errs.join(' / ')}`);
    await ctx.close();
  }

  // real cards: unused Gifts, calendar (needed shown, sent hidden), invitations (share shown, past hidden)
  {
    const tag = `cards ${locale}`;
    const { ctx, page } = await open({
      width: 390, locale,
      data: {
        gifts: [{ id: 'mg-1', status: 'delivered', gift: { title_nl: 'Diner', title_en: 'Dinner' }, location: { name: 'Bistro Noor' } }, { id: 'mg-2', status: 'partially_redeemed', gift: {}, location: {} }],
        moments: [MOMENT(), MOMENT({ id: 'pd-2', person_name: 'Bas', status: 'sent' })],
        invites: [INVITE(), INVITE({ id: 'inv-2', title: 'Oud feest', lifecycle: 'past' })],
      },
    });
    await go(page, '/voor-jou', 'vj-actions');
    await page.getByTestId('vj-card-invite-share').waitFor();
    ok(await page.getByTestId('vj-card-gifts').count() === 1, `${tag}: unused Gifts card`);
    ok((await txt(page, 'vj-card-gifts')).includes('2'), `${tag}: shows 2 Gifts`);
    ok(await page.getByTestId('vj-card-gifts-cta').getAttribute('href') === '/my-gifts', `${tag}: -> My Gifts`);
    ok(await page.getByTestId('vj-card-gifts-extra').count() === 0, `${tag}: no usage link with several Gifts`);
    ok(await page.getByTestId('vj-card-calendar').count() === 1, `${tag}: only the moment that still needs a Gift`);
    ok((await page.getByTestId('vj-card-calendar-cta').getAttribute('href')).startsWith('/give/wish?moment=birthday&occasion=birthday&recipient=Emma'), `${tag}: calendar -> existing Give deep link`);
    ok(await page.locator('article[data-testid^=vj-card-invite]').count() === 1, `${tag}: past invitation hidden`);
    ok(await page.getByTestId('vj-card-invite-share-cta').getAttribute('href') === '/invites/inv-1', `${tag}: invitation deep link`);
    ok((await page.locator('#vj-suggest-title').innerText()).trim() === T.mine, `${tag}: suggestions title with actions`);
    const order = await page.evaluate(() => ['vj-actions', 'vj-suggestions'].map((id) => document.querySelector(`[data-testid=${id}]`).getBoundingClientRect().top));
    ok(order[0] < order[1], `${tag}: real actions first`);
    await shot(page, `cards-${locale}-390`);
    // opening a card completes nothing: back on Voor jou the card is still there
    await page.getByTestId('vj-card-gifts-cta').click();
    await waitUrl(page, /\/my-gifts/);
    await go(page, '/voor-jou', 'vj-card-gifts');
    ok(await page.getByTestId('vj-card-gifts').count() === 1, `${tag}: still there after opening`);
    await ctx.close();
  }

  // Gebruik & Contact V2.6: one unused Gift -> extra link to its "Zo gebruik je jouw Gift" block; several -> no extra link
  {
    const tag = `usage link ${locale}`;
    const { ctx, page } = await open({ width: 390, locale, data: { gifts: [{ id: 'mg-1', status: 'delivered', gift: { title_nl: 'Diner', title_en: 'Dinner' }, location: { name: 'Bistro Noor' } }] } });
    await go(page, '/voor-jou', 'vj-card-gifts');
    const extra = page.getByTestId('vj-card-gifts-extra');
    ok(await extra.getAttribute('href') === '/my-gifts/mg-1#mygift-usage-guide', `${tag}: link to the Gift's usage block`);
    ok((await extra.innerText()).includes(locale === 'en' ? 'How to use your Gift' : 'Zo gebruik je jouw Gift'), `${tag}: label`);
    await ctx.close();
  }

  // honest empty suggestions
  {
    const { ctx, page } = await open({ width: 390, locale, data: { suggestions: [] } });
    await go(page, '/voor-jou', 'vj-suggestions-empty');
    ok(await page.getByTestId('vj-suggestions-broaden').getAttribute('href') === '/discover/location', `empty ${locale}: broaden location`);
    ok(await page.getByTestId('vj-suggestion').count() === 0, `empty ${locale}: nothing fabricated`);
    await shot(page, `empty-${locale}-390`);
    await ctx.close();
  }
}

// ── 3. Q01 / Q02 click flow into Give ──────────────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page, rec } = await open({ width: 390, locale: 'nl' });
  await go(page, '/voor-jou', 'vj-question-Q01');
  await page.getByTestId('vj-opt-Q01-together').click();
  await page.getByTestId('vj-followup-budget').waitFor();
  ok(await page.getByTestId('vj-followup-recipient').count() === 0, 'Samen genieten, budget unknown: only the budget is asked');
  ok((await txt(page, 'vj-budget-any')) === L.nl.all, 'budget popup offers "Alle budgetten"');
  await shot(page, 'budget-popup-nl-390');
  await page.getByTestId('vj-followup-close').click();
  await settle(page);
  ok(page.url().endsWith('/voor-jou'), 'closing the popup stays on Voor jou');
  const g3 = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give3-answers') ?? '{"state":{}}').state);
  ok(!g3.preferenceKeys?.length && !g3.momentKey, 'closing applied nothing to Give');
  await page.getByTestId('vj-opt-Q01-together').click();
  await page.getByTestId('vj-budget-any').click();
  ok(await waitUrl(page, /\/give\/review$/), 'budget tap opens Give Step 3');
  await page.waitForTimeout(1500);
  const m = rec.match3.at(-1) ?? {};
  ok(m.preferences === 'together' && !m.moment && m.budget_min_cents === '1' && !m.budget_max_cents, `Step 3 match: together, neutral Zomaar not sent, all budgets (${JSON.stringify(m)})`);
  ok(rec.events.some((e) => e.question_id === 'Q01' && e.event === 'answered' && e.answer === 'together' && e.proactive === true), 'answered event recorded (proactive)');
  await shot(page, 'give-step3-nl-390');
  await ctx.close();
}
{
  const { ctx, page, rec } = await open({ width: 390, locale: 'en' });
  await go(page, '/voor-jou', 'vj-question-Q01');
  await page.getByTestId('vj-opt-Q01-experience').click();
  await page.getByTestId('vj-followup-recipient').waitFor();
  ok(true, 'Iets beleven with occasion + recipient unknown: the essential recipient question');
  await page.getByTestId('vj-recipient-myself').click();
  await page.getByTestId('vj-followup-budget').waitFor();
  await page.getByTestId('vj-budget-25_50').click();
  ok(await waitUrl(page, /\/give\/review$/), 'recipient + budget -> Step 3');
  await page.waitForTimeout(1500);
  const m = rec.match3.at(-1) ?? {};
  ok(m.moment === 'for_myself' && m.preferences === 'experience' && m.budget_min_cents === '2501' && m.budget_max_cents === '5000', `Step 3: Gifts for yourself, experience, €25-€50 (${JSON.stringify(m)})`);
  await ctx.close();
}
{
  // known budget + known birthday: Q01 is not asked (occasion known), Q02 is; "Voor iemand anders" opens Step 3 directly, birthday kept
  const give3 = { momentKey: 'birthday', momentNeutral: false, occasionKey: 'birthday', budget: { minCents: 2501, maxCents: 5000, bandKey: '25_50' }, preferenceKeys: [], step2: { offer: [], cuisine: [], diet: [], environment: [], accessibility: [], facility: [], service: [] }, taxonomyVersion: 'vj-test' };
  const { ctx, page, rec } = await open({ width: 390, locale: 'nl', give3 });
  await go(page, '/voor-jou', 'vj-question-Q02');
  ok((await page.getByTestId('vj-question-Q02').locator('h3').innerText()).trim() === L.nl.q02, 'known occasion: Q02 instead of Q01');
  await page.getByTestId('vj-opt-Q02-someone_else').click();
  ok(await waitUrl(page, /\/give\/review$/), 'known budget, nothing essential missing: Step 3 directly');
  await page.waitForTimeout(1500);
  const m = rec.match3.at(-1) ?? {};
  ok(m.moment === 'birthday' && m.occasion === 'birthday' && m.budget_min_cents === '2501' && !m.gift_type, `explicit birthday retained, no Surprise-type filter (${JSON.stringify(m)})`);
  await ctx.close();
}

// ── 4. Caps ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const { ctx, page, rec } = await open({ width: 390, locale: 'nl' });
  await go(page, '/voor-jou', 'vj-question-Q01');
  await page.getByTestId('vj-question-skip').click();
  await settle(page);
  ok(await page.locator('[data-testid^=vj-question-Q]').count() === 0, 'skip hides the question');
  ok(rec.events.some((e) => e.question_id === 'Q01' && e.event === 'skipped'), 'skip recorded');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('vj-suggestion').first().waitFor();
  await page.waitForTimeout(1200);
  ok(await page.locator('[data-testid^=vj-question-Q]').count() === 0, 'same session: no second proactive question (Q02 not offered instead)');
  ok(await page.getByTestId('vj-help-voor_jou').count() === 1, 'customer-initiated choice help still available');
  ok(rec.events.filter((e) => e.event === 'shown').length === 1, 'one "shown" in the session');
  await shot(page, 'after-skip-nl-390');
  await ctx.close();
}
{
  // guests: one question per browser session, kept in sessionStorage only
  const { ctx, page, rec } = await open({ width: 390, locale: 'nl', signedIn: false });
  await go(page, '/voor-jou', 'vj-question-Q01');
  ok(await page.getByTestId('vj-signin').count() === 1, 'guest: sign-in hint, no account cards');
  await page.getByTestId('vj-question-skip').click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('vj-suggestion').first().waitFor();
  await page.waitForTimeout(800);
  ok(await page.locator('[data-testid^=vj-question-Q]').count() === 0, 'guest: skipped question stays closed this session');
  ok(rec.events.length === 0, 'guest: nothing sent to the server');
  await ctx.close();
}

// ── 5. Q03 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const { ctx, page, rec } = await open({ width: 390, locale, data: { q03: [{ gift_instance_id: 'gi-1', location_id: 'loc-a', location_name: 'Soulfood Originals' }] } });
  await go(page, '/voor-jou', 'vj-question-Q03');
  ok((await page.locator('#vj-q03-title').innerText()).trim() === L[locale].q03, `Q03 ${locale}: title`);
  ok((await txt(page, 'vj-question-Q03')).includes('Soulfood Originals'), `Q03 ${locale}: business named`);
  ok(await page.getByTestId('vj-q03-confirm').isDisabled(), `Q03 ${locale}: no default answer`);
  await page.getByTestId('vj-opt-Q03-return').click();
  await page.getByTestId('vj-opt-Q03-give').click();
  const pressed = async () => page.evaluate(() => [...document.querySelectorAll('[data-testid^=vj-opt-Q03-][aria-pressed=true]')].map((b) => b.dataset.testid.replace('vj-opt-Q03-', '')).join(','));
  ok(await pressed() === 'return,give', `Q03 ${locale}: two positive answers combine`);
  await shot(page, `q03-${locale}-390`);
  await page.getByTestId('vj-opt-Q03-maybe').click();
  ok(await pressed() === 'maybe', `Q03 ${locale}: Maybe is exclusive`);
  await page.getByTestId('vj-opt-Q03-prefer_new').click();
  ok(await pressed() === 'prefer_new', `Q03 ${locale}: Prefer new is exclusive`);
  await page.getByTestId('vj-opt-Q03-give').click();
  ok(await pressed() === 'give', `Q03 ${locale}: a positive answer clears Prefer new`);
  await page.getByTestId('vj-q03-confirm').click();
  await page.getByTestId('vj-q03-thanks').waitFor();
  ok(rec.feedback.length === 1 && JSON.stringify(rec.feedback[0].options) === '["give"]' && rec.feedback[0].gift_instance_id === 'gi-1', `Q03 ${locale}: one answer posted ${JSON.stringify(rec.feedback)}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('vj-suggestion').first().waitFor();
  await page.waitForTimeout(1000);
  ok(await page.getByTestId('vj-question-Q03').count() === 0, `Q03 ${locale}: not asked again for the same Gift`);
  await ctx.close();
}

// ── 6. Customer-initiated entry on Home + Discover ─────────────────────────────────────────────────────────────────────────────
for (const [path, placement] of [['/home', 'home'], ['/discover', 'discover']]) {
  for (const locale of ['nl', 'en']) {
    const { ctx, page, rec } = await open({ width: 390, locale });
    await go(page, path, `vj-help-${placement}`);
    ok((await page.getByTestId(`vj-help-${placement}`).locator('h2').innerText()).trim() === L[locale].help, `${placement} ${locale}: "${L[locale].help}"`);
    await page.getByTestId(`vj-help-${placement}-open`).click();
    await page.getByTestId(`vj-help-${placement}-q01`).waitFor();
    ok((await page.getByTestId('vj-opt-Q01-together').first().innerText()).trim() === L[locale].together, `${placement} ${locale}: Q01 options`);
    await page.getByTestId(`vj-help-${placement}`).scrollIntoViewIfNeeded();
    await shot(page, `${placement}-entry-${locale}-390`);
    await page.getByTestId('vj-opt-Q01-together').first().click();
    await page.getByTestId('vj-followup-budget').waitFor();
    await page.getByTestId('vj-budget-up_to_25').click();
    ok(await waitUrl(page, /\/give\/review$/), `${placement} ${locale}: into Give Step 3`);
    ok(rec.events.some((e) => e.event === 'answered' && e.proactive === false && e.placement === placement), `${placement} ${locale}: recorded as customer-initiated`);
    ok(!rec.events.some((e) => e.event === 'shown'), `${placement} ${locale}: no proactive exposure counted`);
    await ctx.close();
  }
}

await browser.close();
console.log(`\nverify-voor-jou: ${pass} passed, ${fail} failed`);
if (fail) { console.log(fails.join('\n')); process.exit(1); }
