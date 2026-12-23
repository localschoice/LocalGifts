// LocalGifts for Kids, Phase 1 (customer side, part B): P03 Give, P04 My Gifts, P05 Voor jou in the Kids world, and the regular /give,
// /my-gifts and /voor-jou unchanged. API mocked with page.route (nothing leaves localhost); signed-in = a stored Supabase session.
//   P03: Kids Give hero + six recipient tiles; a tile opens /kids/give/wish with "For Mum"; only the Kids occasions; budget + interests
//        (no adult specific preferences); results under /kids/give/review with world=kids + kids_use=display; result links to /kids/gift;
//        back and "change choices" stay in /kids; "not sure yet" sends no moment; retired steps redirect inside /kids.
//   P04: guest -> sign-in with next=/kids/my-gifts; signed in "Mijn cadeautjes", Kids tabs, unopened hero -> Reveal, card -> /kids/my-gifts/<id>
//        (detail renders), Kids empty state -> /kids/discover.
//   P05: guest intro + start (next=/kids/voor-jou); signed in greeting, one module, four tiles, parent entry.
//   NL + EN, 390 + 1280 px, no horizontal scroll, no page errors.
//   APP=http://localhost:3162 node scripts/verify-kids-phase1-b.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3162';
const SHOTS = process.env.SHOTS || '/tmp/kids-phase1-b-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); console.log('FAIL', m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'parent@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';
const POINT = { label: 'Haarlem', lat: 52.38, lng: 4.64 };
const AREA = '11111111-1111-4111-8111-111111111111';

const M = (key, nl, en) => ({ key, label_nl: nl, label_en: en, refinement_keys: [] });
const TAX = {
  taxonomyVersion: 'kids-b',
  moments: [M('birthday', 'Verjaardag', 'Birthday'), M('holidays', 'Feestdagen', 'Holidays'), M('celebrate', 'Iets te vieren', 'Something to Celebrate'), { ...M('love', 'Liefde', 'Love'), refinement_keys: ['valentines'] }, M('thank_you', 'Bedankt', 'Thank You'), M('support', 'Steuntje', 'Support'), M('new_beginning', 'Nieuw begin', 'New Beginnings'), M('just_because', 'Zomaar', 'Just Because'), M('for_myself', 'Voor mezelf', 'For Myself')],
  preferences: [{ key: 'all', is_all: true, label_nl: 'Alles', label_en: 'Everything' }, { key: 'together', label_nl: 'Samen genieten', label_en: 'Together' }, { key: 'creative', label_nl: 'Creatief', label_en: 'Creative' }],
  relationships: [], occasions: [{ key: 'valentines', label_nl: 'Valentijnsdag', label_en: "Valentine's Day" }], goals: [], wishes: [], refinement_groups: [], participant_options: [],
  // a minimal valid Step 2 block (the regular screen shows "Specifieke voorkeuren"; Kids must not)
  step2: { offer_groups: [{ key: 'A', label_nl: 'Eten & drinken', label_en: 'Food & Drink', offers: [{ key: 'dinner', label_nl: 'Diner', label_en: 'Dinner' }] }], cuisines: [], diets: [], environment: [{ key: 'beach', label_nl: 'Aan het strand', label_en: 'By the Beach' }], accessibility: [], facilities: [], services: [], interest_offer_groups: {} },
};
const RESULT = { gift_id: '44444444-4444-4444-8444-444444444444', type: 'offer', title_nl: 'Schilder je eigen mok', title_en: 'Paint your own mug', price_cents: 1450, category_id: 'cat-1', business: { id: 'loc-1', name: 'Atelier Klein' }, match: null };
const INSTANCE = (o = {}) => ({
  id: 'i-1', role: 'received', is_gift: true, status: 'active', revealed_at: null, reveal_path: '/gifts/reveal/tok-1', buyer_name: 'Oma Els', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z',
  value_cents: 1450, balance_cents: 1450, expires_at: '2027-12-01T00:00:00Z', type: 'offer', title_nl: 'Schilder je eigen mok', title_en: 'Paint your own mug',
  gift: { id: RESULT.gift_id, type: 'offer', title_nl: 'Schilder je eigen mok', title_en: 'Paint your own mug', images: [] }, location: { id: 'loc-1', name: 'Atelier Klein', address: 'Grote Markt 1', city: 'Haarlem' }, ...o,
});

const L = {
  nl: { title: 'Wie wil jij blij maken?', mum: 'Mama', step2: 'Waarom wil je iemand verrassen?', forMum: 'Voor Mama', birthday: 'Die is jarig', refine: 'Samen kiezen', budget: 'Kies samen een budget', step3: 'Kijk eens naar deze ideeën!', unknown: 'Dat weet ik nog niet', wallet: 'Mijn cadeautjes', walletSub: 'Speciaal voor jou gekregen.', unwrap: 'Pak jouw cadeau uit', empty: 'Hier komen jouw cadeautjes te staan.', guest: 'Maak deze wereld helemaal van jou.', start: 'Samen met een ouder beginnen', hello: 'Hoi!', wishes: 'Mijn wensjes', regularTitle: 'Geef iets' },
  en: { title: 'Who would you like to make smile?', mum: 'Mum', step2: 'Why would you like to surprise them?', forMum: 'For Mum', birthday: "It's their birthday", refine: 'Choose together', budget: 'Choose a budget together', step3: 'Look at these ideas!', unknown: "I'm not sure yet", wallet: 'My gifts', walletSub: 'Given especially to you.', unwrap: 'Unwrap your gift', empty: 'This is where your gifts will appear.', guest: 'Make this world your own.', start: 'Get started with a grown-up', hello: 'Hi there!', wishes: 'My wishes' },
};

const browser = await chromium.launch();
async function open({ width, locale, signedIn = false, gifts = [INSTANCE()] }) {
  const ctx = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 } });
  await ctx.addInitScript(({ l, s, key, point }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', 'light');
    localStorage.setItem('lg-consent', JSON.stringify({ v: 1, analytics: false, marketing: false, at: Date.now() }));
    sessionStorage.setItem('lg-discover-filters', JSON.stringify({ state: { referencePoint: point, defaultReferencePoint: point }, version: 4 }));
    if (s) localStorage.setItem(key, JSON.stringify(s)); else localStorage.removeItem(key);
  }, { l: locale, s: signedIn ? SESSION : null, key: AUTH_KEY, point: POINT });
  const rec = { match3: [], counts3: [] };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const q = Object.fromEntries(url.searchParams);
    if (p === '/api/lg/kids/status') return json({ enabled: true, region_live: true, live_area_ids: [AREA] });
    if (p === '/api/business/me') return signedIn ? json({ error: 'not_a_business' }, 403) : json({}, 401);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return signedIn ? json({ id: USER.id, email: USER.email, name: 'Sophie Jansen', locale, onboarding_completed_at: '2026-01-01T00:00:00Z' }) : json({}, 401);
    if (p === '/api/lg/me/gifts') {
      const items = q.tab === 'received' && (q.filter ?? 'active') === 'active' ? gifts : [];
      return json({ tab: q.tab, filter: q.filter, items, total: items.length, page: 1, limit: 20 });
    }
    if (p.startsWith('/api/lg/me/gifts/')) return json(INSTANCE());
    if (p === '/api/lg/me/cards') return json({ items: [] });
    if (p === '/api/lg/give/taxonomy3') return json(TAX);
    if (p === '/api/lg/give/counts3') { rec.counts3.push(q); return json({ current_total: 3, counts: {} }); }
    if (p === '/api/lg/give/match3') {
      rec.match3.push(q);
      return json({ result_mode: 'personal', relevance_level: 2, overall_top3: [RESULT], top3_by_category: [], total_matches: 1, best_match_gift_id: null, empty_state_code: null, empty_state_actions: [], explore_more: [], echo: {}, versions: {} });
    }
    if (p === '/api/lg/regions') return json({ regions: [{ id: AREA, slug: 'haarlem', name: 'Regio Haarlem', name_nl: 'Regio Haarlem', name_en: 'Haarlem region', active: true, lat: 52.38, lng: 4.64, places: [] }] });
    if (p === '/api/lg/reference-location') return json(POINT);
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/gifts') return json({ gifts: [], total: 0, page: 1, limit: 20 });
    if (p === '/api/lg/calendar') return json({ moments: [], progress: null, signed_in: signedIn });
    if (p === '/api/lg/me/invites') return json({ available: true, invites: [] });
    if (p === '/api/lg/voor-jou/suggestions') return json({ gifts: [], total: 0 });
    if (p === '/api/lg/me/voor-jou/question') return json({ question: null, available: true });
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; const urls = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) urls.push(new URL(f.url()).pathname); });
  page.setDefaultTimeout(30000);
  return { ctx, page, errs, rec, urls };
}
const go = async (page, path, testId) => {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  if (testId) await page.getByTestId(testId).first().waitFor({ timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(400);
};
const path = (page) => new URL(page.url()).pathname;
const waitPath = (page, p) => page.waitForURL((u) => u.pathname === p, { timeout: 30000 }).then(() => true).catch(() => false);
const txt = (page, id) => page.getByTestId(id).first().innerText().then((s) => s.replace(/\s+/g, ' ').trim()).catch(() => '');
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const isKidsWorld = (page) => page.evaluate(() => document.querySelector('[data-world]')?.dataset.world === 'kids');

for (const locale of ['nl', 'en']) {
  const c = L[locale];
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;

    // ── P03 Give: recipient -> occasion -> budget -> results, never leaving /kids ──
    {
      const { ctx, page, errs, rec, urls } = await open({ width, locale });
      await go(page, '/kids/give', 'kids-give');
      ok(await isKidsWorld(page), `${tag} give: Kids world (theme-kids)`);
      ok((await txt(page, 'kids-give-hero')).includes(c.title), `${tag} give: hero title`);
      ok((await page.locator('[data-testid^="kids-give-recipient-"]').count()) === 6, `${tag} give: six recipient tiles`);
      ok((await txt(page, 'kids-give-recipient-mum')) === c.mum, `${tag} give: Mum tile label`);
      ok(await noHScroll(page), `${tag} give: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/give-${locale}-${width}.png` });
      await page.getByTestId('kids-give-recipient-mum').click();
      ok(await waitPath(page, '/kids/give/wish'), `${tag} give: recipient opens /kids/give/wish (${path(page)})`);
      await page.getByTestId('kids-give-occasions').waitFor({ timeout: 30000 }).catch(() => {});
      const wishText = await page.locator('main, body').first().innerText();
      ok(wishText.includes(c.step2), `${tag} wish: Kids step title`);
      ok(wishText.includes(c.forMum), `${tag} wish: recipient shown (${c.forMum})`);
      ok((await page.locator('[data-testid^="kids-give-occasion-"]').count()) === 6, `${tag} wish: six Kids occasions`);
      ok(!(await page.getByTestId('give1-moment-for_myself').count()), `${tag} wish: no "For myself" in Kids`);
      ok(!(await page.locator('[data-testid^="give1-moment-"]').count()), `${tag} wish: regular moment tiles not shown`);
      ok((await page.getByTestId('kids-give-occasion-birthday').innerText()).includes(c.birthday), `${tag} wish: birthday label`);
      await page.screenshot({ path: `${SHOTS}/give-wish-${locale}-${width}.png` });
      await page.getByTestId('kids-give-occasion-birthday').click();
      ok(await waitPath(page, '/kids/give/personalise'), `${tag} wish: occasion opens /kids/give/personalise (${path(page)})`);
      await page.getByTestId('give3-budget').waitFor({ timeout: 30000 }).catch(() => {});
      const pText = await page.locator('body').innerText();
      ok(pText.includes(c.refine) && pText.includes(c.budget), `${tag} personalise: Kids headings`);
      await page.getByTestId('give3-budget-any').click();
      await page.waitForTimeout(400);
      ok(!(await page.getByTestId('give1-specific').count()) && (await page.getByTestId('give1-preferences').count()) === 1, `${tag} personalise: interests shown, adult specific preferences hidden`);
      await page.getByTestId('give3-show-results').last().click();
      ok(await waitPath(page, '/kids/give/review'), `${tag} personalise: results at /kids/give/review (${path(page)})`);
      await page.getByTestId('give3-top').waitFor({ timeout: 30000 }).catch(() => {});
      ok((await txt(page, 'give3-heading')).includes(c.step3), `${tag} results: Kids heading (${await txt(page, 'give3-heading')})`);
      const m3 = rec.match3.at(-1) ?? {};
      ok(m3.world === 'kids' && m3.kids_use === 'display' && m3.moment === 'birthday', `${tag} results: match3 world=kids kids_use=display moment=birthday (${JSON.stringify(m3)})`);
      const cardHref = await page.getByTestId('give3-top-card').first().locator('a[href*="/gift/"]').first().getAttribute('href').catch(() => null);
      ok(cardHref?.startsWith(`/kids/gift/${RESULT.gift_id}`), `${tag} results: result links to /kids/gift (${cardHref})`);
      const editHref = await page.locator('a[href$="/give/edit"]').first().getAttribute('href').catch(() => null);
      ok(editHref === '/kids/give/edit', `${tag} results: change choices stays in Kids (${editHref})`);
      await page.screenshot({ path: `${SHOTS}/give-results-${locale}-${width}.png` });
      // Edit choices: Kids moments only.
      await page.locator('a[href="/kids/give/edit"]:visible').first().click();
      ok(await waitPath(page, '/kids/give/edit'), `${tag} edit: opens /kids/give/edit`);
      await page.getByTestId('give-edit').waitFor({ timeout: 30000 }).catch(() => {});
      ok(!(await page.getByTestId('give1-moment-for_myself').count()) && (await page.getByTestId('give1-moment-birthday').count()) === 1, `${tag} edit: Kids moments only`);
      await page.getByTestId('give-edit-apply').last().click();
      ok(await waitPath(page, '/kids/give/review'), `${tag} edit: apply back to /kids/give/review`);
      // Back (header) goes to the previous step inside Kids.
      await page.getByTestId('give3-top').waitFor({ timeout: 30000 }).catch(() => {});
      await page.getByRole('button', { name: locale === 'nl' ? 'Terug' : 'Back', exact: true }).locator('visible=true').first().click();
      ok(await waitPath(page, '/kids/give/personalise'), `${tag} results: back to /kids/give/personalise (${path(page)})`);
      ok(urls.every((u) => u.startsWith('/kids')), `${tag} give: never left /kids (${[...new Set(urls)].join(' ')})`);
      ok(!errs.length, `${tag} give: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // ── P03: "Help me choose" + "not sure yet" (neutral, no moment sent); retired step redirect ──
    {
      const { ctx, page, errs, rec, urls } = await open({ width, locale });
      await go(page, '/kids/give', 'kids-give');
      await page.getByTestId('kids-give-help').click();
      ok(await waitPath(page, '/kids/give/wish'), `${tag} help: opens /kids/give/wish`);
      await page.getByTestId('kids-give-unknown').waitFor({ timeout: 30000 }).catch(() => {});
      ok(!(await page.locator('body').innerText()).includes(c.forMum), `${tag} help: no recipient label`);
      ok((await txt(page, 'kids-give-unknown')) === c.unknown, `${tag} help: "not sure yet" label`);
      await page.getByTestId('kids-give-unknown').click();
      ok(await waitPath(page, '/kids/give/personalise'), `${tag} unknown: to personalise`);
      await page.getByTestId('give3-budget-any').click();
      await page.getByTestId('give3-show-results').last().click();
      ok(await waitPath(page, '/kids/give/review'), `${tag} unknown: results`);
      await page.getByTestId('give3-top').waitFor({ timeout: 30000 }).catch(() => {});
      const m3 = rec.match3.at(-1) ?? {};
      ok(m3.world === 'kids' && !m3.moment, `${tag} unknown: neutral (no moment) (${JSON.stringify(m3)})`);
      await go(page, '/kids/give/results');
      ok(await waitPath(page, '/kids/give/wish'), `${tag} retired step redirects to /kids/give/wish (${path(page)})`);
      ok(urls.every((u) => u.startsWith('/kids')), `${tag} help: never left /kids`);
      ok(!errs.length, `${tag} help: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // ── P04 My Gifts ──
    {
      const { ctx, page, errs } = await open({ width, locale, signedIn: false });
      await go(page, '/kids/my-gifts');
      await page.locator('a[href^="/sign-in"]').first().waitFor({ timeout: 30000 }).catch(() => {});
      const signIn = await page.locator('main a[href^="/sign-in"], [data-world] a[href^="/sign-in?next"]').first().getAttribute('href').catch(() => null);
      ok(signIn === `/sign-in?next=${encodeURIComponent('/kids/my-gifts')}`, `${tag} wallet guest: sign-in returns to /kids/my-gifts (${signIn})`);
      ok(await isKidsWorld(page), `${tag} wallet guest: Kids world`);
      ok(!errs.length, `${tag} wallet guest: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
    {
      const { ctx, page, errs } = await open({ width, locale, signedIn: true });
      await go(page, '/kids/my-gifts', 'mygifts-title');
      ok((await txt(page, 'mygifts-title')) === c.wallet, `${tag} wallet: title ${c.wallet}`);
      ok((await page.locator('body').innerText()).includes(c.walletSub), `${tag} wallet: subtitle`);
      ok((await page.getByTestId('mygifts-tabs').locator('a').nth(1).getAttribute('href')) === '/kids/my-gifts/bought', `${tag} wallet: tabs stay in Kids`);
      await page.getByTestId('kids-wallet-unopened').waitFor({ timeout: 30000 }).catch(() => {});
      ok((await txt(page, 'kids-wallet-unopened')).includes(c.unwrap), `${tag} wallet: unopened hero`);
      ok((await txt(page, 'kids-wallet-unopened')).includes('Oma Els'), `${tag} wallet: sender on hero`);
      ok((await page.getByTestId('kids-wallet-unwrap').getAttribute('href')) === '/gifts/reveal/tok-1', `${tag} wallet: unwrap opens the Reveal`);
      ok((await page.getByTestId('mygift-card').first().getAttribute('href')) === '/kids/my-gifts/i-1', `${tag} wallet: card opens /kids/my-gifts/<id>`);
      ok(await noHScroll(page), `${tag} wallet: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/wallet-${locale}-${width}.png` });
      await page.getByTestId('mygift-card').first().click();
      ok(await waitPath(page, '/kids/my-gifts/i-1'), `${tag} wallet: detail under /kids (${path(page)})`);
      await page.waitForTimeout(1500);
      ok((await page.locator('body').innerText()).includes(locale === 'nl' ? 'Schilder je eigen mok' : 'Paint your own mug'), `${tag} wallet detail: renders the Gift`);
      ok(await isKidsWorld(page), `${tag} wallet detail: Kids theme`);
      ok(!errs.length, `${tag} wallet: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
    {
      const { ctx, page, errs } = await open({ width, locale, signedIn: true, gifts: [] });
      await go(page, '/kids/my-gifts', 'mygifts-empty-cta');
      ok((await page.locator('body').innerText()).includes(c.empty), `${tag} wallet empty: Kids copy`);
      ok((await page.getByTestId('mygifts-empty-cta').getAttribute('href')) === '/kids/discover', `${tag} wallet empty: CTA to Kids Discover`);
      ok(!(await page.getByTestId('kids-wallet-unopened').count()), `${tag} wallet empty: no hero`);
      ok(!errs.length, `${tag} wallet empty: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // ── P05 Voor jou ──
    {
      const { ctx, page, errs } = await open({ width, locale, signedIn: false });
      await go(page, '/kids/voor-jou', 'kids-foryou-guest');
      ok((await txt(page, 'kids-foryou-guest')).includes(c.guest), `${tag} for you guest: intro`);
      ok((await txt(page, 'kids-foryou-start')) === c.start, `${tag} for you guest: start label`);
      ok((await page.getByTestId('kids-foryou-start').getAttribute('href')) === `/sign-in?next=${encodeURIComponent('/kids/voor-jou')}`, `${tag} for you guest: start -> sign-in back to Kids`);
      ok(!(await page.getByTestId('kids-foryou-tiles').count()), `${tag} for you guest: no personal tiles`);
      await page.screenshot({ path: `${SHOTS}/foryou-guest-${locale}-${width}.png` });
      ok(!errs.length, `${tag} for you guest: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
    {
      const { ctx, page, errs } = await open({ width, locale, signedIn: true });
      await go(page, '/kids/voor-jou', 'kids-foryou-tiles');
      ok((await txt(page, 'kids-foryou-greeting')).includes(c.hello), `${tag} for you: greeting`);
      ok(!(await txt(page, 'kids-foryou-greeting')).includes('Sophie'), `${tag} for you: no personal name`);
      const tiles = await page.getByTestId('kids-foryou-tiles').locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      ok(JSON.stringify(tiles) === JSON.stringify(['/favorites/wishlist', '/favorites/places', '/invites', '/calendar']), `${tag} for you: four tiles (${tiles})`);
      ok((await txt(page, 'kids-foryou-wishes')).includes(c.wishes), `${tag} for you: wishes label`);
      await page.getByTestId('kids-foryou-module').waitFor({ timeout: 20000 }).catch(() => {});
      ok((await page.getByTestId('kids-foryou-module').getAttribute('href')) === '/kids/my-gifts', `${tag} for you: unopened module -> Kids My Gifts`);
      ok((await page.getByTestId('kids-foryou-parent').getAttribute('href')) === '/profile', `${tag} for you: parent entry`);
      ok(await noHScroll(page), `${tag} for you: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/foryou-${locale}-${width}.png` });
      ok(!errs.length, `${tag} for you: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // ── Regular world unchanged ──
    {
      const { ctx, page, errs, rec } = await open({ width, locale, signedIn: true });
      await go(page, '/give', 'give-hero');
      ok(await page.getByTestId('give-hero').isVisible(), `${tag} regular give: regular hero`);
      ok(!(await page.getByTestId('kids-give').count()), `${tag} regular give: no Kids screen`);
      ok((await page.getByTestId('give-help-me-choose').getAttribute('href')) === '/give/wish', `${tag} regular give: CTA /give/wish`);
      await go(page, '/give/wish', 'give1-moment-for_myself');
      ok((await page.locator('[data-testid^="give1-moment-"]').count()) === 9, `${tag} regular wish: nine Moments`);
      ok(!(await page.getByTestId('kids-give-occasions').count()), `${tag} regular wish: no Kids occasions`);
      await page.getByTestId('give1-moment-birthday').click();
      ok(await waitPath(page, '/give/personalise'), `${tag} regular wish: to /give/personalise`);
      await page.getByTestId('give3-budget-any').click();
      await page.getByTestId('give1-specific').waitFor({ timeout: 20000 }).catch(() => {});
      ok((await page.getByTestId('give1-specific').count()) === 1, `${tag} regular personalise: specific preferences still shown`);
      await page.getByTestId('give3-show-results').last().click();
      ok(await waitPath(page, '/give/review'), `${tag} regular: results /give/review`);
      await page.getByTestId('give3-top').waitFor({ timeout: 30000 }).catch(() => {});
      ok(!rec.match3.at(-1)?.world && !rec.match3.at(-1)?.kids_use, `${tag} regular: match3 without world=kids`);
      const href = await page.getByTestId('give3-top-card').first().locator('a[href*="/gift/"]').first().getAttribute('href').catch(() => null);
      ok(href === `/gift/${RESULT.gift_id}`, `${tag} regular: result links to /gift (${href})`);
      ok(!(await txt(page, 'give3-heading')).includes(c.step3), `${tag} regular: regular heading`);
      await go(page, '/my-gifts', 'mygifts-title');
      ok((await txt(page, 'mygifts-title')) !== c.wallet || locale === 'en', `${tag} regular my gifts: regular title (${await txt(page, 'mygifts-title')})`);
      ok((await page.getByTestId('mygifts-tabs').locator('a').nth(1).getAttribute('href')) === '/my-gifts/bought', `${tag} regular my gifts: regular tabs`);
      ok(!(await page.getByTestId('kids-wallet-unopened').count()), `${tag} regular my gifts: no Kids hero`);
      ok((await page.getByTestId('mygift-card').first().getAttribute('href')) === '/my-gifts/i-1', `${tag} regular my gifts: card /my-gifts/<id>`);
      ok(await page.evaluate(() => document.querySelector('[data-world]')?.dataset.world === 'regular'), `${tag} regular my gifts: regular world`);
      await go(page, '/voor-jou');
      await page.waitForTimeout(1000);
      ok(!(await page.getByTestId('kids-foryou').count()), `${tag} regular voor jou: no Kids screen`);
      ok(!errs.length, `${tag} regular: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}
await browser.close();
console.log(`${pass}/${pass + fail} passed`);
if (fail) { console.log(fails.join('\n')); process.exit(1); }
