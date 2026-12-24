// LocalGifts for Kids phase 2 (customer side, part B): the child-mode screens. Child mode = a child-session token in localStorage
// `lg-kids-child-session`; every backend call is mocked with page.route (contract shapes), nothing leaves localhost.
//   P05 For you: avatar + "Hoi Luna!", one module (unopened Gift > unfinished surprise > none), exactly four tiles, parent entry -> gate.
//   P01 Kids Home: the same personal module.
//   P08 Wishes: grid, open -> Kids Gift page, remove + Undo, unavailable wish marked (no link), empty -> Kids Discover, "Samen bekijken" -> gate.
//   P09 Places: grid, open -> Kids Store page, remove + Undo, empty -> Kids Discover Places.
//   P10 Creations: tabs, Cards / Invitations coming soon, surprise drafts (open in give context, "Samen verder" -> gate checkout_draft,
//        delete with confirmation), "Maak iets nieuws" sheet (Verrassing -> Kids Give, Kaart / Uitnodiging disabled).
//   P06 Gift page: "Dit wil ik graag!" toggles the child wish with Undo, price hidden, "Bewaar voor later" -> server draft, give context
//        updates the draft and "Ga verder met een volwassene" -> gate checkout_draft. Local drafts move to the server once, no duplicates.
//   P07 Store page heart -> child place.  P04 My Gifts: hero, list, history, detail without QR / code / balance, "Samen gebruiken" -> gate.
//   1.2: guest "Wil je dit bewaren?" panel -> sign-in back to the Kids Gift page; signed-in adult replays the wish once.
//   Every child-mode request carries X-LG-Child-Session and none goes to /api/lg/me/*. NL + EN, 390 + 1280 px.
//   APP=http://localhost:3202 node scripts/verify-kids-phase2-child.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3202';
const SHOTS = process.env.SHOTS || '/tmp/kids-phase2-child-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); console.log('FAIL', m); } };

const TOKEN = 'child-token-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const CHILD = { id: 'c-1', nickname: 'Luna', avatar_key: 'fox', age_band: '7-9', birthday_day: null, birthday_month: null };
const CHILD_SESSION = { token: TOKEN, expires_at: new Date(Date.now() + 6 * 3600e3).toISOString(), child: CHILD };
const AREA = '11111111-1111-4111-8111-111111111111';
const LOC = { id: '33333333-3333-4333-8333-333333333333', name: 'Atelier Klein', active: true, city: { name: 'Haarlem' } };
const gift = (id, nl, en, extra = {}) => ({
  id, type: 'offer', status: 'published', category: 'experiences', title_nl: nl, title_en: en, price_cents: 1450, value_cents: null,
  description_nl: 'Een vrolijke workshop.', description_en: 'A happy workshop.', location: LOC, location_id: LOC.id, images: [], validity_days: 730, ...extra,
});
const G1 = gift('22222222-2222-4222-8222-222222222221', 'Schilder je eigen mok', 'Paint your own mug', { kids: { min_age: 5, max_age: null, supervision: 'required' } });
const G2 = gift('22222222-2222-4222-8222-222222222222', 'Speelparadijs', 'Play paradise');
const G3 = gift('22222222-2222-4222-8222-222222222223', 'IJsje maken', 'Make an ice cream');
const PLACE = { id: LOC.id, name: LOC.name, city: { name: 'Haarlem' }, images: [], category: 'experiences' };
const LOCATION_KIDS = { id: LOC.id, name: LOC.name, city: { name: 'Haarlem' }, address: 'Grote Markt 1', coordinates: { lat: 52.38, lng: 4.64 }, description_nl: 'Creatief atelier.', description_en: 'Creative studio.', images: [], gifts: [G1, G2], world: 'kids' };
const REGIONS = [{ id: AREA, slug: 'haarlem', name: 'Regio Haarlem', name_nl: 'Regio Haarlem', name_en: 'Haarlem region', active: true, lat: 52.38, lng: 4.64, places: [] }];
const ASSIGNED = [
  { instance_id: 'inst-1', title: 'Schilder je eigen mok', image_url: null, business_name: 'Atelier Klein', city: 'Haarlem', status: 'unopened', card_message: 'Veel plezier, lieve Luna!', sender_first_name: 'Oma', expires_at: '2027-12-01T00:00:00Z' },
  { instance_id: 'inst-2', title: 'Speelparadijs', image_url: null, business_name: 'Speelhal', city: 'Haarlem', status: 'available', card_message: null, sender_first_name: 'Papa', expires_at: '2027-06-01T00:00:00Z' },
  { instance_id: 'inst-3', title: 'Oud ijsje', image_url: null, business_name: 'IJssalon', city: 'Haarlem', status: 'used', card_message: null, sender_first_name: null, expires_at: null },
];
const draftOf = (id, g, extra = {}) => ({ id, kind: 'surprise', gift_id: g.id, amount_cents: null, recipient_key: 'mum', occasion_key: null, card_text: null, status: 'draft', created_at: '2026-12-20T10:00:00Z', updated_at: '2026-12-20T10:00:00Z', gift: { ...g, available: true }, ...extra });

const L = {
  nl: { hello: 'Hoi Luna!', wishes: 'Mijn wensjes', places: 'Mijn plekjes', creations: 'Mijn creaties', days: 'Bijzondere dagen', module: 'Er wacht een verrassing op jou!', draftModule: 'Maak jouw verrassing af', wishTitle: 'Dit zou ik graag willen!', placesTitle: 'Hier wil ik graag naartoe!', creationsHero: 'Helemaal zelfgemaakt.', soon: 'Komt binnenkort!', wish: 'Dit wil ik graag!', saved: 'Op mijn verlanglijstje', undo: 'Ongedaan maken', wallet: 'Mijn cadeautjes', use: 'Samen gebruiken', memories: 'Mijn herinneringen', savePrompt: 'Wil je dit bewaren?', prepare: 'Maak jouw verrassing', forMum: 'Voor Mama', wishEmpty: 'Wat lijkt jou allemaal leuk?' },
  en: { hello: 'Hi Luna!', wishes: 'My wishes', places: 'My places', creations: 'My creations', days: 'Special days', module: 'A surprise is waiting for you!', draftModule: 'Finish your surprise', wishTitle: "Things I'd love!", placesTitle: "Places I'd love to go!", creationsHero: 'Made by me.', soon: 'Coming soon!', wish: "I'd love this!", saved: 'On my wish list', undo: 'Undo', wallet: 'My gifts', use: 'Use it together', memories: 'My memories', savePrompt: 'Would you like to save this?', prepare: 'Make your surprise', forMum: 'For Mum', wishEmpty: 'What sounds fun to you?' },
};

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'parent@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

const browser = await chromium.launch();

/**
 * mode: 'child' | 'guest' | 'adult'. `state` = the child's server lists (mutated by the mock like the real API would).
 * `localDrafts` = phase-1 drafts already on the device.
 */
async function open({ width, locale, mode = 'child', state, localDrafts = null, pendingWish = null }) {
  const ctx = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 } });
  await ctx.addInitScript(({ l, child, s, key, drafts, pending }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', 'light');
    localStorage.setItem('lg-consent', JSON.stringify({ v: 1, analytics: false, marketing: false, at: Date.now() }));
    const point = { label: 'Haarlem', lat: 52.38, lng: 4.64 };
    sessionStorage.setItem('lg-discover-filters', JSON.stringify({ state: { referencePoint: point, defaultReferencePoint: point }, version: 4 }));
    if (child) localStorage.setItem('lg-kids-child-session', JSON.stringify(child)); else localStorage.removeItem('lg-kids-child-session');
    if (s) localStorage.setItem(key, JSON.stringify(s)); else localStorage.removeItem(key);
    if (drafts) localStorage.setItem('lg-kids-surprise-drafts', JSON.stringify(drafts));
    if (pending) sessionStorage.setItem('lg-pending-wish', pending);
  }, { l: locale, child: mode === 'child' ? CHILD_SESSION : null, s: mode === 'adult' ? SESSION : null, key: AUTH_KEY, drafts: localDrafts, pending: pendingWish });
  const st = state ?? {};
  const reqs = []; // every backend request: { method, path, header, body }
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' && mode === 'adult' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    const p = url.pathname; const m = req.method();
    let body = null; try { body = req.postDataJSON(); } catch { body = null; }
    reqs.push({ method: m, path: p, header: req.headers()['x-lg-child-session'] ?? null, body });
    const kids = url.searchParams.get('world') === 'kids';
    // child endpoints
    if (p.startsWith('/api/lg/kids/child/')) {
      if (req.headers()['x-lg-child-session'] !== TOKEN) return json({ error: 'child_session_invalid' }, 401);
      const rest = p.slice('/api/lg/kids/child/'.length).split('/');
      if (rest[0] === 'me') return json({ child: CHILD, expires_at: CHILD_SESSION.expires_at });
      if (rest[0] === 'wishes') {
        if (m === 'GET') return json({ items: st.wishes });
        if (m === 'POST') { const g = [G1, G2, G3].find((x) => x.id === body.gift_id); if (!st.wishes.some((w) => w.id === body.gift_id)) st.wishes.unshift({ ...g, available: true }); return json({ ok: true }); }
        if (m === 'DELETE') { st.wishes = st.wishes.filter((w) => w.id !== decodeURIComponent(rest[1])); return json({ ok: true }); }
      }
      if (rest[0] === 'places') {
        if (m === 'GET') return json({ items: st.places });
        if (m === 'POST') { if (!st.places.some((x) => x.id === body.location_id)) st.places.unshift({ ...PLACE, available: true }); return json({ ok: true }); }
        if (m === 'DELETE') { st.places = st.places.filter((x) => x.id !== decodeURIComponent(rest[1])); return json({ ok: true }); }
      }
      if (rest[0] === 'drafts') {
        if (m === 'GET') return json({ items: st.drafts });
        if (m === 'POST') { const g = [G1, G2, G3].find((x) => x.id === body.gift_id); const d = draftOf(`d-new-${st.drafts.length + 1}`, g, { amount_cents: body.amount_cents ?? null, recipient_key: body.recipient_key ?? null }); st.drafts.unshift(d); return json({ draft: d }, 201); }
        if (m === 'PATCH') { const d = st.drafts.find((x) => x.id === decodeURIComponent(rest[1])); if (!d) return json({ error: 'not_found' }, 404); Object.assign(d, body); return json({ draft: d }); }
        if (m === 'DELETE') { st.drafts = st.drafts.filter((x) => x.id !== decodeURIComponent(rest[1])); return json({ ok: true }); }
      }
      if (rest[0] === 'gifts') {
        if (!rest[1]) return json({ items: st.gifts });
        const g = st.gifts.find((x) => x.instance_id === decodeURIComponent(rest[1]));
        return g ? json({ gift: g }) : json({ error: 'not_found' }, 404);
      }
      if (rest[0] === 'intents') { st.intents.push(body); return json({ intent_id: `intent-${st.intents.length}`, expires_at: new Date(Date.now() + 9e5).toISOString() }); }
      return json({ error: 'not_found' }, 404);
    }
    if (p.startsWith('/api/lg/me/')) {
      if (mode !== 'adult') return json({ error: 'unauthorized' }, 401);
      if (p === '/api/lg/me/wishlist/items' && m === 'POST') { st.adultWishes = (st.adultWishes ?? 0) + 1; return json({ ok: true }); }
      if (p === '/api/lg/me/profile' || p === '/api/lg/me') return json({ id: USER.id, email: USER.email, name: 'Sophie', locale, onboarding_completed_at: '2026-01-01T00:00:00Z' });
      return json({ items: [] });
    }
    if (p === '/api/lg/me') return mode === 'adult' ? json({ id: USER.id, email: USER.email, name: 'Sophie', locale, onboarding_completed_at: '2026-01-01T00:00:00Z' }) : json({}, 401);
    if (p === '/api/likes/ids') return mode === 'adult' ? json({ gift_ids: [], location_ids: [], wish_surprise_gift_ids: [], wish_choice_location_ids: [] }) : json({}, 401);
    if (p === '/api/lg/kids/status') return json({ enabled: true, region_live: true, live_area_ids: [AREA], child_profiles: true });
    if (p === '/api/lg/gifts') return json({ gifts: kids ? [G1, G2] : [G1], page: 1, limit: 20, total: 2 });
    const gm = p.match(/^\/api\/lg\/gifts\/([^/]+)$/);
    if (gm) { const g = [G1, G2, G3].find((x) => x.id === gm[1]); return g ? json(g) : json({ error: 'Gift not found' }, 404); }
    if (p === '/api/lg/places') return json({ places: [PLACE], page: 1, limit: 20, total: 1 });
    const lm = p.match(/^\/api\/lg\/locations\/([^/]+)$/);
    if (lm) return lm[1] === LOC.id ? json(LOCATION_KIDS) : json({ error: 'Location not found' }, 404);
    if (p === '/api/lg/discover/themes') return json({ area: null, themes: [] });
    if (p === '/api/lg/occasion-pages') return json({ occasions: [] });
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/regions') return json({ regions: REGIONS });
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (p === '/api/business/me') return json({}, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  return { ctx, page, errs, reqs, st };
}
const freshState = () => ({
  wishes: [{ ...G1, available: true }, { id: 'gone-1', title: null, available: false }],
  places: [{ ...PLACE, available: true }],
  drafts: [draftOf('d-1', G2)],
  gifts: ASSIGNED.map((g) => ({ ...g })),
  intents: [],
});
const emptyState = () => ({ wishes: [], places: [], drafts: [], gifts: [], intents: [] });
const go = async (page, path, testId) => {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  if (testId) await page.getByTestId(testId).first().waitFor({ timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
};
const pathOf = (page) => new URL(page.url()).pathname;
const txt = (page, id) => page.getByTestId(id).first().innerText().then((s) => s.replace(/\s+/g, ' ').trim()).catch(() => '');
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }).catch(() => {});
function checkChildRequests(reqs, tag) {
  const backend = reqs.filter((r) => r.path.startsWith('/api/'));
  ok(backend.length > 0 && backend.every((r) => r.header === TOKEN), `${tag}: every request carries X-LG-Child-Session (${backend.filter((r) => r.header !== TOKEN).map((r) => r.path).slice(0, 3).join(', ')})`);
  const adult = reqs.filter((r) => r.path.startsWith('/api/lg/me'));
  ok(adult.length === 0, `${tag}: no /api/lg/me request in child mode (${adult.map((r) => r.path).join(', ')})`);
}
const toastUndo = (page, label) => page.locator('[data-sonner-toast] button', { hasText: label }).first();

for (const locale of ['nl', 'en']) {
  const c = L[locale];
  for (const width of [390, 1280]) {
    const tag = `${locale} ${width}px`;
    const sfx = `${locale}-${width}`;

    // ── P05 For you + P01 Home module + P08 wishes + P09 places ──
    {
      const { ctx, page, errs, reqs, st } = await open({ width, locale, state: freshState() });
      await go(page, '/kids/voor-jou', 'kids-child-greeting');
      ok((await txt(page, 'kids-child-greeting')) === c.hello, `${tag} for you: greeting "${await txt(page, 'kids-child-greeting')}"`);
      ok(await page.getByTestId('kids-child-avatar').first().isVisible(), `${tag} for you: avatar`);
      const tiles = await page.getByTestId('kids-foryou-tiles').locator('[data-testid^="kids-foryou-"]').count();
      ok(tiles === 4, `${tag} for you: exactly four tiles (${tiles})`);
      // Special days: shown as "coming soon" (no link) until the Kids calendar (phase 3), so it never opens the exit gate
      ok((await page.getByTestId('kids-foryou-days').getAttribute('aria-disabled')) === 'true', `${tag} for you: special days marked coming soon`);
      for (const [k, label] of [['wishes', c.wishes], ['places', c.places], ['creations', c.creations], ['days', c.days]]) ok((await txt(page, `kids-foryou-${k}`)).includes(label), `${tag} for you: tile ${k}`);
      ok(await page.getByTestId('kids-foryou-wishes').getAttribute('href') === '/kids/voor-jou/wishes', `${tag} for you: wishes href`);
      ok(await page.getByTestId('kids-foryou-places').getAttribute('href') === '/kids/voor-jou/places', `${tag} for you: places href`);
      ok(await page.getByTestId('kids-foryou-creations').getAttribute('href') === '/kids/voor-jou/creations', `${tag} for you: creations href`);
      await page.getByTestId('kids-child-module').first().waitFor({ timeout: 10000 }).catch(() => {});
      ok(await page.getByTestId('kids-child-module').count() === 1, `${tag} for you: one module`);
      ok(await page.getByTestId('kids-child-module').getAttribute('data-module') === 'gift', `${tag} for you: unopened Gift wins`);
      ok((await txt(page, 'kids-child-module')).includes(c.module), `${tag} for you: module copy`);
      ok(await page.getByTestId('kids-child-module').getAttribute('href') === '/kids/my-gifts/inst-1', `${tag} for you: module -> exact Gift`);
      ok(await noHScroll(page), `${tag} for you: no horizontal scroll`);
      await shot(page, `foryou-${sfx}`);
      await page.getByTestId('kids-foryou-parent').click();
      ok(await until(() => st.intents.some((i) => i.action === 'manage_wishes')), `${tag} for you: parent entry -> intent manage_wishes`);
      ok(await page.getByTestId('parent-gate').isVisible().catch(() => false), `${tag} for you: parent gate shown`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);

      // Home module
      await go(page, '/kids', 'kids-hero');
      await page.getByTestId('kids-child-module').first().waitFor({ timeout: 10000 }).catch(() => {});
      ok(await page.getByTestId('kids-child-module').count() === 1 && (await page.getByTestId('kids-child-module').getAttribute('data-module')) === 'gift', `${tag} home: personal module (gift)`);
      await shot(page, `home-${sfx}`);

      // Wishes
      await go(page, '/kids/voor-jou/wishes', 'kids-wishes-grid');
      ok((await page.locator('h1').first().innerText()).includes(c.wishTitle), `${tag} wishes: title`);
      ok(await page.getByTestId('kids-wish-card').count() === 2, `${tag} wishes: two cards`);
      const gone = page.locator('[data-testid="kids-wish-card"][data-available="false"]');
      ok(await gone.count() === 1 && (await gone.getByTestId('kids-wish-unavailable').count()) === 1, `${tag} wishes: unavailable wish marked`);
      ok(await gone.locator('a').count() === 0, `${tag} wishes: unavailable wish has no link`);
      ok(await page.locator('[data-testid="kids-wish-card"][data-available="true"] a').first().getAttribute('href') === `/kids/gift/${G1.id}`, `${tag} wishes: card -> Kids Gift page`);
      ok(!(await page.getByTestId('kids-wishes-grid').innerText()).includes('14,50'), `${tag} wishes: no price shown`);
      await shot(page, `wishes-${sfx}`);
      await page.locator('[data-testid="kids-wish-card"][data-available="true"]').getByTestId('kids-wish-remove').click();
      ok(await until(() => reqs.some((r) => r.method === 'DELETE' && r.path === `/api/lg/kids/child/wishes/${G1.id}`)), `${tag} wishes: remove -> DELETE`);
      ok(await until(async () => (await page.getByTestId('kids-wish-card').count()) === 1), `${tag} wishes: removed from grid`);
      await toastUndo(page, c.undo).click().catch(() => {});
      ok(await until(() => reqs.some((r) => r.method === 'POST' && r.path === '/api/lg/kids/child/wishes' && r.body?.gift_id === G1.id)), `${tag} wishes: Undo -> POST again`);
      ok(await until(async () => (await page.getByTestId('kids-wish-card').count()) === 2), `${tag} wishes: back in grid after Undo`);
      await page.getByTestId('kids-wishes-together').click();
      ok(await until(() => st.intents.filter((i) => i.action === 'manage_wishes').length >= 2), `${tag} wishes: "Samen bekijken" -> gate manage_wishes`);
      await page.keyboard.press('Escape');

      // Places
      await go(page, '/kids/voor-jou/places', 'kids-places-grid');
      ok((await page.locator('h1').first().innerText()).includes(c.placesTitle), `${tag} places: title`);
      ok(await page.getByTestId('kids-place-open').first().getAttribute('href') === `/kids/place/${LOC.id}`, `${tag} places: card -> Kids Store page`);
      await shot(page, `places-${sfx}`);
      await page.getByTestId('kids-place-remove').first().click();
      ok(await until(() => reqs.some((r) => r.method === 'DELETE' && r.path === `/api/lg/kids/child/places/${LOC.id}`)), `${tag} places: remove -> DELETE`);
      await toastUndo(page, c.undo).click().catch(() => {});
      ok(await until(() => reqs.some((r) => r.method === 'POST' && r.path === '/api/lg/kids/child/places')), `${tag} places: Undo -> POST`);
      ok(await until(async () => (await page.getByTestId('kids-place-card').count()) === 1), `${tag} places: back after Undo`);

      // Store page heart (P07)
      await go(page, `/kids/place/${LOC.id}`, 'place-favorite');
      const heart = page.getByTestId('place-favorite').first();
      ok(await heart.getAttribute('data-child-mode') !== null, `${tag} store: child heart`);
      await until(async () => (await heart.getAttribute('aria-pressed')) === 'true');
      ok(await heart.getAttribute('aria-pressed') === 'true', `${tag} store: saved place shows pressed`);
      await heart.click();
      ok(await until(() => reqs.filter((r) => r.method === 'DELETE' && r.path === `/api/lg/kids/child/places/${LOC.id}`).length >= 2), `${tag} store: heart -> remove`);
      await until(async () => (await heart.getAttribute('aria-pressed')) === 'false' && !(await heart.isDisabled()));
      await heart.click();
      ok(await until(() => reqs.filter((r) => r.method === 'POST' && r.path === '/api/lg/kids/child/places').length >= 2), `${tag} store: heart -> add`);
      await shot(page, `store-${sfx}`);

      checkChildRequests(reqs, `${tag} screens A`);
      ok(errs.length === 0, `${tag} screens A: no page errors (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }

    // ── P10 creations + P06 Gift page + draft migration ──
    {
      const local = [{ gift_id: G3.id, amount_cents: null, saved_at: '2026-12-01T00:00:00Z' }, { gift_id: G2.id, amount_cents: null, saved_at: '2026-12-01T00:00:00Z' }];
      const { ctx, page, errs, reqs, st } = await open({ width, locale, state: freshState(), localDrafts: local });
      await go(page, '/kids/voor-jou/creations', 'kids-creations-surprises');
      ok(await until(() => page.evaluate(() => JSON.parse(localStorage.getItem('lg-kids-surprise-drafts') || '[]').length === 0)), `${tag} migration: local drafts cleared`);
      const posts = reqs.filter((r) => r.method === 'POST' && r.path === '/api/lg/kids/child/drafts');
      ok(posts.length === 1 && posts[0].body?.gift_id === G3.id, `${tag} migration: only the missing draft is created (${posts.map((x) => x.body?.gift_id).join(',')})`);
      ok(await until(async () => (await page.getByTestId('kids-draft-card').count()) === 2), `${tag} migration: both drafts listed`);
      ok((await page.locator('h1').first().innerText()).includes(c.creationsHero), `${tag} creations: title`);
      ok(await page.getByTestId('kids-creations-tab-surprises').getAttribute('aria-selected') === 'true', `${tag} creations: surprises tab`);
      const d1 = page.locator('[data-draft-id="d-1"]');
      ok((await d1.innerText()).includes(c.forMum), `${tag} creations: recipient shown`);
      ok(await d1.getByTestId('kids-draft-open').getAttribute('href') === `/kids/gift/${G2.id}?intent=give&draft=d-1`, `${tag} creations: open in give context`);
      await shot(page, `creations-${sfx}`);
      await d1.getByTestId('kids-draft-finish').click();
      ok(await until(() => st.intents.some((i) => i.action === 'checkout_draft' && i.object_id === 'd-1')), `${tag} creations: "Samen verder" -> gate checkout_draft d-1`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(300);
      await page.getByTestId('kids-creations-tab-cards').click();
      ok((await txt(page, 'kids-creations-cards-soon')).includes(c.soon), `${tag} creations: cards coming soon`);
      await page.getByTestId('kids-creations-tab-invites').click();
      ok((await txt(page, 'kids-creations-invites-soon')).includes(c.soon), `${tag} creations: invitations coming soon`);
      await page.getByTestId('kids-creations-tab-surprises').click();
      await page.getByTestId('kids-creations-new').click();
      await page.getByTestId('kids-creations-new-sheet').waitFor();
      ok(await page.getByTestId('kids-new-card').isDisabled() && await page.getByTestId('kids-new-invite').isDisabled(), `${tag} creations: card / invitation disabled`);
      await shot(page, `creations-new-${sfx}`);
      await page.getByTestId('kids-new-surprise').click();
      ok(await until(() => pathOf(page) === '/kids/give'), `${tag} creations: Verrassing -> Kids Give`);
      // delete with confirmation
      await go(page, '/kids/voor-jou/creations', 'kids-creations-surprises');
      await page.locator('[data-draft-id="d-1"]').getByTestId('kids-draft-delete').click();
      await page.getByTestId('kids-draft-delete-sheet').waitFor();
      ok(!reqs.some((r) => r.method === 'DELETE' && r.path.includes('/drafts/')), `${tag} creations: nothing deleted before confirming`);
      await page.getByTestId('kids-draft-delete-confirm').click();
      ok(await until(() => reqs.some((r) => r.method === 'DELETE' && r.path === '/api/lg/kids/child/drafts/d-1')), `${tag} creations: confirm -> DELETE`);
      ok(await until(async () => (await page.locator('[data-draft-id="d-1"]').count()) === 0), `${tag} creations: removed from list`);

      // Gift page, ordinary discovery: wish toggle + price hidden + save for later
      await go(page, `/kids/gift/${G2.id}`, 'kids-gift-actions');
      const bar = page.getByTestId(width >= 1024 ? 'gift-cta-desktop' : 'gift-cta');
      ok(await bar.getByTestId('kids-gift-actions').getAttribute('data-child-mode') !== null, `${tag} gift: child actions`);
      ok(await page.getByTestId('gift-price').count() === 0, `${tag} gift: price hidden in child mode`);
      // the Gift's own price / amounts are hidden; related Gift cards (shared GiftCard, also used by Kids Discover) keep theirs
      ok(!(await page.locator('main').evaluate((m) => { const c = m.cloneNode(true); c.querySelectorAll('[data-testid="kids-related"]').forEach((x) => x.remove()); return c.innerText; })).includes('14,50'), `${tag} gift: no amount text on the Gift itself`);
      const wish = bar.getByTestId('kids-gift-wish');
      await until(async () => !(await wish.isDisabled()));
      ok((await wish.innerText()).includes(c.wish), `${tag} gift: "Dit wil ik graag!"`);
      await wish.click();
      ok(await until(() => reqs.some((r) => r.method === 'POST' && r.path === '/api/lg/kids/child/wishes' && r.body?.gift_id === G2.id)), `${tag} gift: wish -> POST child wish`);
      ok(await until(async () => (await wish.innerText()).includes(c.saved)), `${tag} gift: saved state`);
      await toastUndo(page, c.undo).click().catch(() => {});
      ok(await until(() => reqs.some((r) => r.method === 'DELETE' && r.path === `/api/lg/kids/child/wishes/${G2.id}`)), `${tag} gift: Undo -> DELETE`);
      ok(await until(async () => (await wish.innerText()).includes(c.wish)), `${tag} gift: back to unsaved`);
      await shot(page, `gift-${sfx}`);
      await bar.getByTestId('kids-gift-surprise').click();
      await page.getByTestId('kids-surprise-sheet').waitFor();
      const before = reqs.filter((r) => r.method === 'POST' && r.path === '/api/lg/kids/child/drafts').length;
      await page.getByTestId('kids-surprise-later').click();
      ok(await until(() => reqs.filter((r) => r.method === 'POST' && r.path === '/api/lg/kids/child/drafts').length === before + 1), `${tag} gift: "Bewaar voor later" -> server draft`);
      ok(await page.evaluate(() => !localStorage.getItem('lg-kids-surprise-drafts') || JSON.parse(localStorage.getItem('lg-kids-surprise-drafts')).length === 0), `${tag} gift: nothing saved on the device in child mode`);

      // Gift page, give context from a draft: primary "Maak jouw verrassing", update draft, continue with adult -> gate
      const target = st.drafts[0];
      await go(page, `/kids/gift/${target.gift_id}?intent=give&draft=${target.id}`, 'kids-gift-actions');
      ok(await bar.getByTestId('kids-gift-actions').getAttribute('data-intent') === 'give', `${tag} gift give: give context`);
      ok((await bar.locator('button').first().innerText()).includes(c.prepare), `${tag} gift give: primary "Maak jouw verrassing"`);
      await bar.getByTestId('kids-gift-surprise').click();
      await page.getByTestId('kids-surprise-sheet').waitFor();
      await page.getByTestId('kids-surprise-adult').click();
      ok(await until(() => reqs.some((r) => r.method === 'PATCH' && r.path === `/api/lg/kids/child/drafts/${target.id}`)), `${tag} gift give: existing draft updated (no duplicate)`);
      ok(await until(() => st.intents.some((i) => i.action === 'checkout_draft' && i.object_id === target.id)), `${tag} gift give: continue with adult -> gate checkout_draft`);
      ok(await page.getByTestId('parent-gate').isVisible().catch(() => false), `${tag} gift give: gate shown`);
      ok(!pathOf(page).startsWith('/checkout'), `${tag} gift give: no checkout opened from child mode`);
      await shot(page, `gift-gate-${sfx}`);

      // reload: migration does not run again
      const postsBefore = reqs.filter((r) => r.method === 'POST' && r.path === '/api/lg/kids/child/drafts').length;
      await go(page, '/kids/voor-jou', 'kids-child-greeting');
      await page.waitForTimeout(800);
      ok(reqs.filter((r) => r.method === 'POST' && r.path === '/api/lg/kids/child/drafts').length === postsBefore, `${tag} migration: idempotent on reload`);

      checkChildRequests(reqs, `${tag} screens B`);
      ok(errs.length === 0, `${tag} screens B: no page errors (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }

    // ── P04 My Gifts in child mode ──
    {
      const { ctx, page, errs, reqs, st } = await open({ width, locale, state: freshState() });
      await go(page, '/kids/my-gifts', 'kids-child-gift-hero');
      ok((await page.locator('h1').first().innerText()).includes(c.wallet), `${tag} my gifts: title`);
      ok(await page.getByTestId('kids-child-gift-hero').isVisible(), `${tag} my gifts: unopened hero`);
      ok(await page.getByTestId('kids-child-gift-unwrap').getAttribute('href') === '/kids/my-gifts/inst-1', `${tag} my gifts: hero -> detail`);
      ok(await page.getByTestId('kids-child-gifts-current').getByTestId('kids-child-gift-row').count() === 1, `${tag} my gifts: available list`);
      ok((await txt(page, 'kids-child-gifts-history')).includes(c.memories), `${tag} my gifts: history`);
      ok(await page.getByTestId('mygifts-tabs').count() === 0 && !reqs.some((r) => r.path.startsWith('/api/lg/me')), `${tag} my gifts: regular screen never mounted`);
      await shot(page, `mygifts-${sfx}`);
      await go(page, '/kids/my-gifts/inst-1', 'kids-child-gift-detail');
      const body = await page.locator('body').innerText();
      ok(body.includes('Veel plezier, lieve Luna!'), `${tag} detail: card message`);
      ok(body.includes('Atelier Klein'), `${tag} detail: where`);
      ok(!/\bQR\b|verzilvercode|redemption code|saldo|balance|download/i.test(body), `${tag} detail: no QR / code / balance / download text`);
      ok(await page.locator('canvas, img[alt*="QR" i], svg[data-qr]').count() === 0, `${tag} detail: no QR element`);
      await shot(page, `mygift-detail-${sfx}`);
      await page.getByTestId('kids-child-gift-use').click();
      ok(await until(() => st.intents.some((i) => i.action === 'use_gift' && i.object_id === 'inst-1')), `${tag} detail: "Samen gebruiken" -> gate use_gift`);
      await page.keyboard.press('Escape');
      await go(page, '/kids/my-gifts/inst-3', 'kids-child-gift-detail');
      ok(await page.getByTestId('kids-child-gift-use').count() === 0, `${tag} detail: used Gift has no use action`);
      await go(page, '/kids/my-gifts/bought', null);
      ok(await until(() => pathOf(page) === '/kids/my-gifts'), `${tag} my gifts: adult sub-tab redirects in child mode`);
      checkChildRequests(reqs, `${tag} my gifts`);
      ok(errs.length === 0, `${tag} my gifts: no page errors (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }

    // ── empty states ──
    {
      const { ctx, page, errs, reqs } = await open({ width, locale, state: emptyState() });
      await go(page, '/kids/voor-jou', 'kids-child-greeting');
      await page.waitForTimeout(800);
      ok(await page.getByTestId('kids-child-module').count() === 0, `${tag} empty: no module`);
      await go(page, '/kids', 'kids-hero'); await page.waitForTimeout(600);
      ok(await page.getByTestId('kids-child-module').count() === 0, `${tag} empty: no Home module`);
      await go(page, '/kids/voor-jou/wishes', 'kids-wishes-empty');
      ok((await txt(page, 'kids-wishes-empty')).includes(c.wishEmpty) && (await page.getByTestId('kids-wishes-empty-cta').getAttribute('href')) === '/kids/discover', `${tag} empty: wishes -> Kids Discover`);
      await shot(page, `wishes-empty-${sfx}`);
      await go(page, '/kids/voor-jou/places', 'kids-places-empty');
      ok(await page.getByTestId('kids-places-empty-cta').getAttribute('href') === '/kids/discover/places', `${tag} empty: places -> Kids Discover Places`);
      await go(page, '/kids/voor-jou/creations', 'kids-creations-surprises-empty');
      ok(await page.getByTestId('kids-creations-surprises-empty-cta').getAttribute('href') === '/kids/give', `${tag} empty: creations -> Kids Give`);
      await go(page, '/kids/my-gifts', 'kids-child-mygifts-empty');
      ok(await page.getByTestId('kids-child-mygifts-empty-cta').getAttribute('href') === '/kids/discover', `${tag} empty: my gifts -> Kids Discover`);
      await shot(page, `mygifts-empty-${sfx}`);
      checkChildRequests(reqs, `${tag} empty`);
      ok(errs.length === 0, `${tag} empty: no page errors (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }

    // ── guest: "Wil je dit bewaren?" + phase-1 screens unchanged; child-only routes redirect ──
    {
      const { ctx, page, errs, reqs } = await open({ width, locale, mode: 'guest', state: emptyState() });
      await go(page, `/kids/gift/${G1.id}`, 'kids-gift-actions');
      const bar = page.getByTestId(width >= 1024 ? 'gift-cta-desktop' : 'gift-cta');
      ok(await bar.getByTestId('kids-gift-actions').getAttribute('data-child-mode') === null, `${tag} guest: phase-1 actions`);
      ok(await page.getByTestId('gift-price').count() === 1, `${tag} guest: price still shown`);
      await bar.getByTestId('kids-gift-wish').click();
      await page.getByTestId('kids-save-prompt').waitFor({ timeout: 10000 }).catch(() => {});
      ok((await txt(page, 'kids-save-prompt')).includes(c.savePrompt), `${tag} guest: "Wil je dit bewaren?" panel`);
      ok(pathOf(page) === `/kids/gift/${G1.id}`, `${tag} guest: still on the Gift page`);
      await shot(page, `guest-save-${sfx}`);
      await page.getByTestId('kids-save-sign-in').click();
      await page.waitForURL('**/sign-in**', { timeout: 20000 }).catch(() => {});
      ok(new URL(page.url()).searchParams.get('next') === `/kids/gift/${G1.id}`, `${tag} guest: sign-in back to the Kids Gift page`);
      ok(await page.evaluate(() => sessionStorage.getItem('lg-pending-wish')) === G1.id, `${tag} guest: one-time replay marker`);
      await go(page, '/kids/voor-jou/wishes', null);
      ok(await until(() => pathOf(page) === '/kids/voor-jou'), `${tag} guest: child-only route -> Kids Voor jou`);
      ok(await page.getByTestId('kids-foryou-guest').first().isVisible().catch(() => false), `${tag} guest: phase-1 guest intro`);
      ok(!reqs.some((r) => r.path.startsWith('/api/lg/kids/child/')), `${tag} guest: no child endpoint called`);
      ok(errs.length === 0, `${tag} guest: no page errors (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }

    // ── adult back from sign-in: the wish is saved once to the adult's Wishlist ──
    {
      const { ctx, page, errs, reqs, st } = await open({ width, locale, mode: 'adult', state: emptyState(), pendingWish: G1.id });
      await go(page, `/kids/gift/${G1.id}`, 'kids-gift-actions');
      ok(await until(() => (st.adultWishes ?? 0) === 1), `${tag} adult: replayed wish saved once`);
      await page.waitForTimeout(800);
      ok((st.adultWishes ?? 0) === 1, `${tag} adult: not saved twice`);
      ok(await page.evaluate(() => sessionStorage.getItem('lg-pending-wish')) === null, `${tag} adult: marker cleared`);
      ok(!reqs.some((r) => r.path.startsWith('/api/lg/kids/child/')), `${tag} adult: no child endpoint called`);
      ok(errs.length === 0, `${tag} adult: no page errors (${errs.slice(0, 2).join(' | ')})`);
      await ctx.close();
    }
    console.log(`done ${tag}: pass ${pass} fail ${fail}`);
  }
}

await browser.close();
console.log(`\nverify-kids-phase2-child: ${pass} passed, ${fail} failed`);
if (fails.length) { console.log(fails.join('\n')); process.exit(1); }
