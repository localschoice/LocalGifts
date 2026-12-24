// LocalGifts for Kids phase 2 (Frontend A): My family (P16), entering child mode, ChildModeGuard and the parent gate (P17).
// Every backend call is mocked with page.route (contract shapes, nothing leaves localhost); signed-in = a stored Supabase session,
// adult sign-in in the gate = a mocked /auth/v1/token?grant_type=password.
//   - Profile hides "Mijn gezin" when GET /api/lg/kids/status says child_profiles:false (and /profile/family says so too).
//   - Add child (validation: day without month refused; 29 Feb allowed) -> detail; link a Gift; delete confirmation lists what happens.
//   - Enter child mode: token stored in localStorage, Supabase session gone, URL /kids; /profile, /my-gifts, /business/home -> /kids.
//   - Kids header "Ouder" -> gate (intent POST carries X-LG-Child-Session) -> wrong password shows an error, right password -> resolve
//     with the adult bearer -> /profile/family, token cleared. Cancel keeps the child where they were.
//   - Expired child session: the gate still lets an adult sign in and lands on /profile/family.
//   NL + EN, 390 + 1280 px, no page errors.
//   APP=http://localhost:3201 node scripts/verify-kids-phase2-family.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3201';
const SHOTS = process.env.SHOTS || '/tmp/kids-phase2-family-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); console.log('FAIL', m); } };

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'parent@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`;
const SESSION = { access_token: TOKEN, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';
const CHILD_KEY = 'lg-kids-child-session';
const POINT = { label: 'Haarlem', lat: 52.38, lng: 4.64 };
const AREA = '11111111-1111-4111-8111-111111111111';
const PASSWORD = 'correct-horse';
const CHILD_TOKEN = 'child-token-abc';
const INSTANCE = { id: 'inst-1', role: 'received', type: 'offer', status: 'active', is_gift: true, value_cents: 1450, balance_cents: 1450, created_at: '2026-12-01T10:00:00Z', gift: { id: 'g-1', type: 'offer', title_nl: 'Schilder je eigen mok', title_en: 'Paint your own mug', images: [] }, location: { id: 'loc-1', name: 'Atelier Klein' } };

const L = {
  nl: { family: 'Mijn gezin', add: 'Kinderprofiel toevoegen', empty: 'Voeg een kinderprofiel toe', open: 'Open kids-wereld als Mila', parent: 'Ouder', wrong: 'Dat is niet gelukt', exitTitle: 'Terug naar het gewone LocalGifts?', bdayErr: 'Kies zowel een dag als een maand', off: 'Kinderprofielen zijn nog niet beschikbaar', del: 'Wat er gebeurt', age: '4–6 jaar' },
  en: { family: 'My family', add: 'Add child profile', empty: 'Add a child profile', open: 'Open kids world as Mila', parent: 'Parent', wrong: "That didn't work", exitTitle: 'Back to regular LocalGifts?', bdayErr: 'Choose both a day and a month', off: 'Child profiles are not available yet', del: 'What happens', age: 'Ages 4–6' },
};

const browser = await chromium.launch();

async function open({ width, locale, signedIn = true, childProfiles = true, childToken = null, childExpired = false }) {
  const ctx = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 } });
  await ctx.addInitScript(({ l, s, key, point, ck, ct }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', 'light');
    localStorage.setItem('lg-consent', JSON.stringify({ v: 1, analytics: false, marketing: false, at: Date.now() }));
    sessionStorage.setItem('lg-discover-filters', JSON.stringify({ state: { referencePoint: point, defaultReferencePoint: point }, version: 4 }));
    if (s) localStorage.setItem(key, JSON.stringify(s)); else localStorage.removeItem(key);
    if (ct) localStorage.setItem(ck, JSON.stringify(ct));
  }, { l: locale, s: signedIn ? SESSION : null, key: AUTH_KEY, point: POINT, ck: CHILD_KEY, ct: childToken });

  const state = { children: [], assignments: {}, nextId: 1, rec: { create: [], intents: [], resolve: [], session: [], assign: [], signin: 0, signinFail: 0, adultWhileChild: [] } };
  const childOf = (id) => state.children.find((c) => c.id === id);
  const withCounts = (c) => ({ ...c, counts: { wishes: 1, places: 0, drafts: 1, gifts: (state.assignments[c.id] ?? []).length } });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url()); const method = req.method();
    const headers = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) {
      if (method === 'OPTIONS') return json({});
      if (url.pathname === '/auth/v1/user') return json(USER);
      if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers, body: '' });
      if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'password') {
        const body = JSON.parse(req.postData() || '{}');
        if (body.password === PASSWORD) { state.rec.signin += 1; return json(SESSION); }
        state.rec.signinFail += 1;
        return json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      }
      return route.abort();
    }
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (method === 'OPTIONS') return json({});
    const p = url.pathname; const q = Object.fromEntries(url.searchParams);
    const auth = req.headers().authorization || '';
    const childHeader = req.headers()['x-lg-child-session'] || '';
    if (childHeader && auth && !p.startsWith('/api/lg/me/family/intents/')) state.rec.adultWhileChild.push(p);
    const body = () => JSON.parse(req.postData() || '{}');

    if (p === '/api/lg/kids/status') return json({ enabled: true, region_live: true, live_area_ids: [AREA], child_profiles: childProfiles });
    // child mode
    if (p === '/api/lg/kids/child/me') {
      if (childExpired || !childHeader) return json({ error: 'child_session_expired' }, 401);
      return json({ child: { id: 'c-1', nickname: 'Mila', avatar_key: 'owl', age_band: '4-6', birthday_day: 29, birthday_month: 2 }, expires_at: new Date(Date.now() + 3600e3).toISOString() });
    }
    if (p === '/api/lg/kids/child/intents' && method === 'POST') {
      state.rec.intents.push({ header: childHeader, body: body() });
      if (childExpired || !childHeader) return json({ error: 'child_session_expired' }, 401);
      return json({ intent_id: `intent-${state.rec.intents.length}`, expires_at: new Date(Date.now() + 900e3).toISOString() });
    }
    if (p.startsWith('/api/lg/kids/child/')) return json({ items: [] });
    // adult family
    if (p.startsWith('/api/lg/me/family/intents/') && method === 'POST') {
      state.rec.resolve.push({ id: p.split('/')[6], auth });
      return auth ? json({ path: '/profile/family' }) : json({ error: 'unauthorized' }, 401);
    }
    if (p.startsWith('/api/lg/me/family')) {
      if (!childProfiles) return json({ error: 'child_profiles_off' }, 404);
      if (!auth) return json({ error: 'unauthorized' }, 401);
      const parts = p.split('/').slice(5); // children, :id, ...
      if (parts[0] !== 'children') return json({ error: 'not_found' }, 404);
      if (parts.length === 1 && method === 'GET') return json({ children: state.children.map(withCounts) });
      if (parts.length === 1 && method === 'POST') {
        const b = body(); state.rec.create.push(b);
        const child = { id: `c-${state.nextId++}`, interests: [], birthday_day: null, birthday_month: null, ...b };
        state.children.push(child);
        return json({ child }, 201);
      }
      const c = childOf(parts[1]);
      if (!c) return json({ error: 'not_found' }, 404);
      if (parts.length === 2 && method === 'GET') {
        const gifts = (state.assignments[c.id] ?? []).map((id) => ({ instance_id: id, title: 'Paint your own mug', image_url: null, business_name: 'Atelier Klein', city: 'Haarlem', status: 'available', card_message: null, sender_first_name: 'Oma', expires_at: null }));
        return json({
          child: c,
          wishes: [{ id: 'g-9', title_nl: 'Knutselmiddag', title_en: 'Craft afternoon', location: { name: 'Atelier Klein' }, available: true }, { id: 'g-old', title: null, available: false }],
          places: [],
          drafts: [{ id: 'd-1', kind: 'surprise', gift_id: 'g-9', amount_cents: 2500, status: 'draft', gift: { id: 'g-9', title_nl: 'Knutselmiddag', title_en: 'Craft afternoon', available: true } }],
          gifts,
        });
      }
      if (parts.length === 2 && method === 'PATCH') { Object.assign(c, body()); return json({ child: c }); }
      if (parts.length === 2 && method === 'DELETE') { state.children = state.children.filter((x) => x.id !== c.id); return json({ ok: true }); }
      if (parts[2] === 'child-session' && method === 'POST') {
        state.rec.session.push(c.id);
        return json({ token: CHILD_TOKEN, expires_at: new Date(Date.now() + 12 * 3600e3).toISOString(), child: { id: c.id, nickname: c.nickname, avatar_key: c.avatar_key, age_band: c.age_band } });
      }
      if (parts[2] === 'assignments' && method === 'POST') {
        const b = body(); state.rec.assign.push(b);
        state.assignments[c.id] = [...(state.assignments[c.id] ?? []), b.instance_id];
        return json({ ok: true });
      }
      if (parts[2] === 'assignments' && method === 'DELETE') { state.assignments[c.id] = (state.assignments[c.id] ?? []).filter((x) => x !== parts[3]); return json({ ok: true }); }
      return json({ ok: true });
    }
    if (p === '/api/business/me') return auth ? json({ error: 'not_a_business' }, 403) : json({}, 401);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return auth ? json({ id: USER.id, email: USER.email, name: 'Sophie Jansen', locale, onboarding_completed_at: '2026-01-01T00:00:00Z' }) : json({}, 401);
    if (p === '/api/lg/me/onboarding') return auth ? json({ status: 'completed' }) : json({}, 401);
    if (p === '/api/lg/me/gifts') {
      if (!auth) return json({}, 401);
      const items = q.tab === 'received' && (q.filter ?? 'active') === 'active' ? [INSTANCE] : [];
      return json({ tab: q.tab, filter: q.filter, items, total: items.length, page: 1, limit: 20 });
    }
    if (p === '/api/lg/regions') return json({ regions: [{ id: AREA, slug: 'haarlem', name: 'Regio Haarlem', name_nl: 'Regio Haarlem', name_en: 'Haarlem region', active: true, lat: 52.38, lng: 4.64, places: [] }] });
    if (p === '/api/lg/reference-location') return json(POINT);
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/gifts') return json({ gifts: [], total: 0, page: 1, limit: 20 });
    if (p === '/api/lg/places') return json({ places: [], total: 0, page: 1, limit: 20 });
    if (p === '/api/lg/voor-jou/suggestions') return json({ gifts: [], total: 0 });
    if (p === '/api/lg/discover/themes') return json({ themes: [] });
    if (p === '/api/activities') return json({ activities: [], unread_count: 0 });
    if (p.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  return { ctx, page, errs, state };
}

const go = async (page, path, testId) => {
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  if (testId) await page.getByTestId(testId).first().waitFor({ timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(400);
};
const path = (page) => new URL(page.url()).pathname;
const waitPath = (page, p) => page.waitForURL((u) => (p instanceof RegExp ? p.test(u.pathname) : u.pathname === p), { timeout: 30000 }).then(() => true).catch(() => false);
const txt = (page, id) => page.getByTestId(id).first().innerText().then((s) => s.replace(/\s+/g, ' ').trim()).catch(() => '');
const ls = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);
const visible = (page, id) => page.getByTestId(id).first().isVisible().catch(() => false);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

for (const locale of (process.env.LOCALES || 'nl,en').split(',')) {
  const c = L[locale];
  for (const width of (process.env.WIDTHS || '390,1280').split(',').map(Number)) {
    const tag = `${locale} ${width}px`;

    // ── Switch off: no "Mijn gezin" ──
    {
      const { ctx, page, errs } = await open({ width, locale, childProfiles: false });
      await go(page, '/profile', 'profile-row-details');
      ok(await visible(page, 'profile-row-details'), `${tag} off: profile rendered`);
      ok(!(await page.getByTestId('profile-row-family').count()), `${tag} off: no My family row`);
      await go(page, '/profile/family', 'family-off');
      ok((await txt(page, 'family-off')).includes(c.off), `${tag} off: family page says not available`);
      ok(errs.length === 0, `${tag} off: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }

    // ── Full flow: family -> add -> detail -> child mode -> guard -> gate ──
    {
      const { ctx, page, errs, state } = await open({ width, locale });
      await go(page, '/profile', 'profile-row-family');
      ok((await txt(page, 'profile-row-family')) === c.family, `${tag} profile: My family row (${await txt(page, 'profile-row-family')})`);
      await page.getByTestId('profile-row-family').click();
      ok(await waitPath(page, '/profile/family'), `${tag} family: row opens /profile/family`);
      await page.getByTestId('family-empty').waitFor().catch(() => {});
      ok((await txt(page, 'family-empty')).includes(c.empty), `${tag} family: empty state`);
      ok(await noHScroll(page), `${tag} family: no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/family-empty-${locale}-${width}.png` });

      await page.getByTestId('family-add').click();
      await page.getByTestId('child-form').waitFor();
      await page.getByTestId('child-form-nickname').fill('Mila');
      await page.getByTestId('child-form-avatar-owl').click();
      await page.getByTestId('child-form-age-4-6').click();
      await page.getByTestId('child-form-day').selectOption('29');
      await page.getByTestId('child-form-submit').click();
      ok((await txt(page, 'child-form-error-birthday')).includes(c.bdayErr), `${tag} form: day without month refused`);
      ok(state.rec.create.length === 0, `${tag} form: nothing sent while invalid`);
      await page.getByTestId('child-form-month').selectOption('2');
      await page.screenshot({ path: `${SHOTS}/family-form-${locale}-${width}.png` });
      await page.getByTestId('child-form-submit').click();
      ok(await waitPath(page, /^\/profile\/family\/c-1$/), `${tag} form: save opens the child detail (${path(page)})`);
      const sent = state.rec.create[0] || {};
      ok(sent.nickname === 'Mila' && sent.avatar_key === 'owl' && sent.age_band === '4-6' && sent.birthday_day === 29 && sent.birthday_month === 2, `${tag} form: POST body ${JSON.stringify(sent)}`);
      ok(!('email' in sent) && !('photo' in sent) && !('birth_year' in sent), `${tag} form: no email / photo / year sent`);

      await page.getByTestId('family-child-detail').waitFor().catch(() => {});
      ok((await txt(page, 'family-title')) === 'Mila', `${tag} detail: nickname title`);
      const sub = await page.locator('[data-testid="family-child-detail"] header p').first().innerText().catch(() => '');
      ok(sub.includes(c.age) && sub.includes('29'), `${tag} detail: age band + birthday (${sub})`);
      ok(await visible(page, 'family-wish-g-9'), `${tag} detail: wish listed`);
      ok(await visible(page, 'family-draft-review-d-1'), `${tag} detail: draft "review and buy"`);
      ok((await txt(page, 'family-open-kids')).includes(c.open), `${tag} detail: open kids world button (${await txt(page, 'family-open-kids')})`);

      // link a Gift from the adult's own My Gifts
      await page.getByTestId('family-assign').click();
      await page.getByTestId('assign-gift-inst-1').waitFor().catch(() => {});
      await page.getByTestId('assign-gift-inst-1').click();
      await page.getByTestId('family-gift-inst-1').waitFor({ timeout: 15000 }).catch(() => {});
      ok(state.rec.assign[0]?.instance_id === 'inst-1', `${tag} assign: POST instance_id`);
      ok(await page.getByTestId('family-gift-inst-1').count() > 0, `${tag} assign: linked Gift shown on the detail`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);

      // delete confirmation (cancelled)
      await page.getByTestId('family-delete').click();
      await page.getByTestId('delete-child').waitFor();
      ok((await txt(page, 'delete-child')).includes(c.del) && (await page.locator('[data-testid="delete-child-list"] li').count()) === 3, `${tag} delete: confirmation lists what happens`);
      await page.screenshot({ path: `${SHOTS}/family-delete-${locale}-${width}.png` });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      ok(state.children.length === 1, `${tag} delete: cancel keeps the profile`);
      await page.screenshot({ path: `${SHOTS}/family-detail-${locale}-${width}.png`, fullPage: true });

      // enter child mode
      await page.getByTestId('family-open-kids').click();
      await page.getByTestId('enter-child-mode').waitFor();
      await page.getByTestId('enter-child-mode-confirm').click();
      ok(await waitPath(page, '/kids'), `${tag} child mode: lands on /kids (${path(page)})`);
      const stored = JSON.parse((await ls(page, CHILD_KEY)) || 'null');
      ok(stored?.token === CHILD_TOKEN, `${tag} child mode: token stored`);
      ok((await ls(page, AUTH_KEY)) === null, `${tag} child mode: Supabase session removed`);
      await page.getByTestId('nav-parent').waitFor({ timeout: 30000 }).catch(() => {});
      ok((await txt(page, 'nav-parent')) === c.parent, `${tag} child mode: "${c.parent}" button in the Kids header`);
      ok(!(await page.getByTestId('nav-calendar').count()), `${tag} child mode: no calendar link`);
      await page.screenshot({ path: `${SHOTS}/child-home-${locale}-${width}.png` });

      // guard: direct URLs never escape
      for (const target of ['/profile', '/my-gifts', '/profile/family', '/business/home', '/sign-in']) {
        await page.goto(`${APP}${target}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
        ok(await waitPath(page, '/kids'), `${tag} guard: ${target} -> /kids (${path(page)})`);
      }
      // back button
      await page.goBack().catch(() => {});
      await page.waitForTimeout(1500);
      ok(path(page).startsWith('/kids'), `${tag} guard: back button stays in /kids (${path(page)})`);
      await go(page, '/kids', 'nav-parent');

      // menu in child mode: adult rows gone, gate rows present
      if (width === 390) {
        await page.getByTestId('nav-menu').click();
        await page.getByTestId('consumer-menu').waitFor();
        ok(await visible(page, 'menu-child-parent') && !(await page.getByTestId('menu-business-center').count()), `${tag} menu: parent row, no business link`);
        await page.screenshot({ path: `${SHOTS}/child-menu-${locale}-${width}.png` });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
      }

      // gate: cancel keeps the child where they were
      await page.getByTestId('nav-parent').click();
      await page.getByTestId('parent-gate').waitFor();
      ok((await txt(page, 'parent-gate-title')) === c.exitTitle, `${tag} gate: exit copy (${await txt(page, 'parent-gate-title')})`);
      await page.screenshot({ path: `${SHOTS}/gate-intro-${locale}-${width}.png` });
      await page.getByTestId('parent-gate-cancel').first().click();
      await page.waitForTimeout(500);
      ok(path(page) === '/kids' && (await ls(page, CHILD_KEY)) !== null, `${tag} gate: cancel keeps child mode`);

      // gate: wrong then right password
      await page.getByTestId('nav-parent').click();
      await page.getByTestId('parent-gate-continue').click();
      await page.getByTestId('parent-gate-email').fill(USER.email);
      await page.getByTestId('parent-gate-password').fill('wrong');
      await page.getByTestId('parent-gate-submit').click();
      await page.getByTestId('parent-gate-error').waitFor({ timeout: 15000 }).catch(() => {});
      ok((await txt(page, 'parent-gate-error')).includes(c.wrong), `${tag} gate: wrong password error (${await txt(page, 'parent-gate-error')})`);
      ok(state.rec.resolve.length === 0 && (await ls(page, CHILD_KEY)) !== null, `${tag} gate: wrong password resolves nothing`);
      const intent = state.rec.intents.at(-1);
      ok(intent?.header === CHILD_TOKEN && intent?.body?.action === 'exit', `${tag} gate: intent POST with child header + action exit`);
      await page.screenshot({ path: `${SHOTS}/gate-error-${locale}-${width}.png` });
      await page.getByTestId('parent-gate-password').fill(PASSWORD);
      await page.getByTestId('parent-gate-submit').click();
      ok(await waitPath(page, '/profile/family'), `${tag} gate: lands on /profile/family (${path(page)})`);
      ok(state.rec.resolve.at(-1)?.auth === `Bearer ${TOKEN}`, `${tag} gate: resolve with the adult bearer`);
      ok((await ls(page, CHILD_KEY)) === null, `${tag} gate: child token cleared`);
      await page.getByTestId('family-list').waitFor({ timeout: 30000 }).catch(() => {});
      ok(await visible(page, 'family-child-c-1'), `${tag} gate: adult family page renders (${path(page)})`);
      ok(state.rec.adultWhileChild.length === 0, `${tag} no adult bearer sent alongside a child token (${state.rec.adultWhileChild.join(',')})`);
      if (process.env.DEBUG) console.log('DEBUG', await page.evaluate(() => [...document.querySelectorAll('[data-testid]')].map((e) => e.dataset.testid).join(',')), (await page.locator('body').innerText()).slice(0, 300));
      await page.screenshot({ path: `${SHOTS}/family-after-gate-${locale}-${width}.png` });
      ok(errs.length === 0, `${tag} flow: no page errors (${errs.join(' | ')})`);
      await ctx.close();
    }
  }
}

// ── Expired child session: the gate still lets an adult sign in -> /profile/family ──
{
  const { ctx, page, errs, state } = await open({ width: 390, locale: 'nl', signedIn: false, childToken: { token: 'expired-token', expires_at: new Date(Date.now() + 3600e3).toISOString(), child: { id: 'c-1', nickname: 'Mila' } } });
  state.children.push({ id: 'c-1', nickname: 'Mila', avatar_key: 'owl', age_band: '4-6' });
  // the server says the token is no longer valid only for intents (me answers ok), to exercise the gate path
  await ctx.route('**/api/lg/kids/child/intents', (route) => route.fulfill({ status: 401, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ error: 'child_session_expired' }) }));
  await go(page, '/kids', 'nav-parent');
  await page.getByTestId('nav-parent').click();
  await page.getByTestId('parent-gate-continue').click();
  await page.getByTestId('parent-gate-email').fill(USER.email);
  await page.getByTestId('parent-gate-password').fill(PASSWORD);
  await page.getByTestId('parent-gate-submit').click();
  ok(await waitPath(page, '/profile/family'), `expired: adult lands on /profile/family (${path(page)})`);
  ok((await ls(page, CHILD_KEY)) === null, 'expired: token cleared');
  ok(state.rec.resolve.length === 0, 'expired: no resolve call without an intent');
  ok(errs.length === 0, `expired: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

// ── Refused intent (410 intent_expired) after a real adult sign-in: message + /profile/family, token cleared ──
{
  const { ctx, page, errs, state } = await open({ width: 1280, locale: 'en', signedIn: false, childToken: { token: CHILD_TOKEN, expires_at: new Date(Date.now() + 3600e3).toISOString(), child: { id: 'c-1', nickname: 'Mila' } } });
  state.children.push({ id: 'c-1', nickname: 'Mila', avatar_key: 'owl', age_band: '4-6' });
  await ctx.route('**/api/lg/me/family/intents/**', (route) => (route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '' })
    : route.fulfill({ status: 410, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ error: 'intent_expired' }) })));
  await go(page, '/kids', 'nav-parent');
  await page.getByTestId('nav-parent').click();
  await page.getByTestId('parent-gate-continue').click();
  await page.getByTestId('parent-gate-email').fill(USER.email);
  await page.getByTestId('parent-gate-password').fill(PASSWORD);
  await page.getByTestId('parent-gate-submit').click();
  ok(await waitPath(page, '/profile/family'), `410: adult lands on /profile/family (${path(page)})`);
  ok(await page.getByText('This step has expired').first().isVisible({ timeout: 10000 }).catch(() => false), '410: clear message shown');
  ok((await ls(page, CHILD_KEY)) === null, '410: token cleared');
  await page.getByTestId('family-list').waitFor({ timeout: 30000 }).catch(() => {});
  ok(await visible(page, 'family-child-c-1'), '410: family page renders');
  ok(errs.length === 0, `410: no page errors (${errs.join(' | ')})`);
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log(fails.join('\n')); process.exit(1); }
