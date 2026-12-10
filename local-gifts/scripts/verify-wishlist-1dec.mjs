// Likes & Wishlist V3 FINAL (client package 1 Dec 2026), page 8 acceptance list. Real browser, every API call answered inside the browser
// by a small stateful mock of the backend rules (one list, max nine, Choice per business, Surprise per Gift, Like on add, share tokens).
//   - Gift page: heart + gift box right-aligned below the photo, equal size, outline when off, LG red when on, NL / EN aria labels, no labels
//   - add wish (also likes), Choice state shared by every Choice page of the business, remove keeps the Like, failure restores + message
//   - unlike a wished Gift: "Ook uit je Wishlist verwijderen?", Annuleren changes nothing, "Uit beide verwijderen" removes both
//   - tenth wish: "Je Wishlist is vol", nine + incoming, confirm disabled until one is selected, × changes nothing, atomic replace call
//   - Wishlist toggle only on the Gift page (none on Favorites / Discover cards)
//   - Favorites: three tabs, "2 opgeslagen Gifts", compact "Voor wie?" without overlap; Wishlist tab 3 columns, nine slots, newest first,
//     count, Delen / Beheren / Klaar, × per tile, "Niet beschikbaar", empty slots to Discover, empty state
//   - Share: private by default, copy activates, stable token, view + deactivate only when active, confirm, new token after re-share
//   - shared page: first name, two columns on phones, cards open the Gift page, no owner controls, noindex, revoked = unavailable
//   - signed-out wish: existing sign-in, then the add resumes on the Gift page
//   - bottom nav (3 Dec 2026): fifth tab Profiel / Profile opens the profile page with Favorieten / Wishlist / Uitloggen rows; logged out unchanged
//   - save sheet back / close aria labels in Dutch; NL / EN, 320 / 390 / 1280, light / dark, no horizontal scroll
//   APP=http://localhost:3100 node scripts/verify-wishlist-1dec.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/wishlist-1dec-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const L = {
  nl: {
    likeAdd: 'Toevoegen aan Favorieten', likeRemove: 'Verwijderen uit Favorieten', wishAdd: 'Toevoegen aan Wishlist', wishRemove: 'Verwijderen uit Wishlist',
    wished: 'Toegevoegd aan je Wishlist', unwished: 'Verwijderd uit je Wishlist', unliked: 'Verwijderd uit je Favorieten', failed: 'Opslaan mislukt. Probeer opnieuw.',
    tabs: ['Gifts', 'Plekken', 'Wishlist'], count6: 'Mijn Wishlist · 6 van 9', count5: 'Mijn Wishlist · 5 van 9', count0: 'Mijn Wishlist · 0 van 9', share: 'Delen', manage: 'Beheren', done: 'Klaar',
    unavailable: 'Niet beschikbaar', choice: 'Zelf kiezen', surprise: 'Verrassing', empty: 'Nog geen Gifts', emptyText: 'Ontdek Gifts en voeg je wensen toe op de Giftpagina.',
    fullTitle: 'Je Wishlist is vol', fullText: 'Je kunt maximaal 9 Gifts opslaan. Welke Gift wil je vervangen?', newItem: 'Nieuw toe te voegen', replace: (n) => `${n} vervangen`,
    unlikeTitle: 'Ook uit je Wishlist verwijderen?', unlikeBoth: 'Uit beide verwijderen', cancel: 'Annuleren',
    shareTitle: 'Deel jouw Wishlist', whatsapp: 'Delen via WhatsApp', copy: 'Link kopiëren', view: 'Bekijk gedeelde Wishlist', deactivate: 'Deellink deactiveren', copied: 'Link gekopieerd',
    note: 'Iedereen met de link kan je Wishlist bekijken. Je andere favorieten blijven privé.', confirmDeact: 'Deellink deactiveren? De huidige link werkt daarna niet meer.', deactOk: 'Deactiveren',
    pubTitle: 'Waar Sophie blij van wordt', pubText: 'Ontdek de Gifts die Sophie graag zou krijgen.', pubGone: 'Deze Wishlist is niet beschikbaar.',
    giftsCount: '2 opgeslagen Gifts', who: 'Voor wie?', menu: 'Voor jou', profile: 'Profiel', favorites: 'Favorieten', wishlist: 'Wishlist', signOut: 'Uitloggen', back: 'Terug', close: 'Sluiten',
  },
  en: {
    likeAdd: 'Add to Favorites', likeRemove: 'Remove from Favorites', wishAdd: 'Add to Wishlist', wishRemove: 'Remove from Wishlist',
    wished: 'Added to your Wishlist', unwished: 'Removed from your Wishlist', unliked: 'Removed from your Favorites', failed: 'Could not save. Please try again.',
    tabs: ['Gifts', 'Places', 'Wishlist'], count6: 'My Wishlist · 6 of 9', count5: 'My Wishlist · 5 of 9', count0: 'My Wishlist · 0 of 9', share: 'Share', manage: 'Manage', done: 'Done',
    unavailable: 'Unavailable', choice: 'Choice', surprise: 'Surprise', empty: 'No Gifts yet', emptyText: 'Discover Gifts and add your wishes on the Gift page.',
    fullTitle: 'Your Wishlist is full', fullText: 'You can save up to 9 Gifts. Which Gift would you like to replace?', newItem: 'New item', replace: (n) => `Replace ${n}`,
    unlikeTitle: 'Remove from your Wishlist too?', unlikeBoth: 'Remove from both', cancel: 'Cancel',
    shareTitle: 'Share your Wishlist', whatsapp: 'Share via WhatsApp', copy: 'Copy link', view: 'View shared Wishlist', deactivate: 'Deactivate share link', copied: 'Link copied',
    note: 'Anyone with the link can view your Wishlist. Your other favorites remain private.', confirmDeact: 'Deactivate share link? The current link will no longer work.', deactOk: 'Deactivate',
    pubTitle: 'What Sophie would love', pubText: 'Discover the Gifts Sophie would love to receive.', pubGone: 'This Wishlist is unavailable.',
    giftsCount: '2 saved Gifts', who: 'Who is it for?', menu: 'For you', profile: 'Profile', favorites: 'Favourites', wishlist: 'Wishlist', signOut: 'Log out', back: 'Back', close: 'Close',
  },
};

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400 * 400;
const USER = { id: 'user-a', email: 'sophie@test.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: { name: 'Sophie' } };
const SESSION = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp, role: 'authenticated', aud: 'authenticated' })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp, user: USER };
const AUTH_KEY = 'sb-slcihhzhwbodncrxnohi-auth-token';

// ── Catalogue: one business (loc-1) with two Choice offers and several Surprises; another business (loc-2) ─────────────────────────────
const LOC1 = { id: 'loc-1', name: 'Café De Test', city: { name: 'Haarlem' }, active: true, availability_state: 'live', images: [], service_location: [] };
const LOC2 = { id: 'loc-2', name: 'Bloemenzaak Roos', city: { name: 'Haarlem' }, active: true, availability_state: 'live', images: [], service_location: [] };
const base = { status: 'published', availability_state: 'live', is_available: true, images: [], attributes: [], validity_days: 731, inclusions: [], home_delivery: null, usage_options: ['on_site'] };
const GIFTS = {
  'choice-25': { ...base, id: 'choice-25', type: 'value', title_nl: 'Gifttegoed', title_en: 'Gift credit', price_cents: 2500, value_cents: 2500, is_flexible_value: false, location: LOC1, location_id: 'loc-1' },
  'choice-50': { ...base, id: 'choice-50', type: 'value', title_nl: 'Gifttegoed', title_en: 'Gift credit', price_cents: 5000, value_cents: 5000, is_flexible_value: false, location: LOC1, location_id: 'loc-1' },
  'surprise-1': { ...base, id: 'surprise-1', type: 'offer', title_nl: 'Wellness voor twee', title_en: 'Wellness for two', price_cents: 7500, location: LOC1, location_id: 'loc-1' },
  'surprise-2': { ...base, id: 'surprise-2', type: 'offer', title_nl: 'Samen dineren', title_en: 'Dinner together', price_cents: 9500, location: LOC2, location_id: 'loc-2' },
  'workshop': { ...base, id: 'workshop', type: 'offer', title_nl: 'Workshop', title_en: 'Workshop', price_cents: 4900, location: LOC2, location_id: 'loc-2' },
};
for (const g of Object.values(GIFTS)) g.sibling_vouchers = g.type === 'value' ? [{ id: 'choice-25', value_cents: 2500, price_cents: 2500 }, { id: 'choice-50', value_cents: 5000, price_cents: 5000 }] : [];
const extra = (n) => ({ ...base, id: `x${n}`, type: 'offer', title_nl: `Extra ${n}`, title_en: `Extra ${n}`, price_cents: 3000 + n * 100, location: { ...LOC2, id: `loc-x${n}`, name: `Zaak ${n}` }, location_id: `loc-x${n}` });
for (let n = 1; n <= 10; n += 1) GIFTS[`x${n}`] = extra(n);

function newState() {
  return { likes: new Set(), items: [], share: null, revoked: new Set(), failNext: {}, calls: [], seq: 0, tokenSeq: 0 };
}
const kindOf = (g) => (g.type === 'offer' ? 'surprise' : 'choice');
function hydrate(state, item) {
  const g = GIFTS[item.gift_id];
  const available = !state.unavailable?.has(item.gift_id);
  return {
    id: item.id, kind: item.kind, location_id: item.location_id, source_gift_id: item.gift_id, created_at: item.created_at, available, gift_id: item.gift_id,
    title_nl: item.kind === 'choice' ? g.location.name : g.title_nl, title_en: item.kind === 'choice' ? g.location.name : g.title_en,
    business_name: g.location.name, city: 'Haarlem', image_url: null, price_cents: item.kind === 'surprise' && available ? g.price_cents : null,
  };
}
const wishlistBody = (state) => {
  const items = [...state.items].sort((a, b) => b.created_at - a.created_at).map((i) => hydrate(state, i));
  return { id: 'wl-1', items, count: items.length, max: 9, share: { active: !!state.share, token: state.share }, available: true };
};
function put(state, giftId, replace) {
  const g = GIFTS[giftId];
  const kind = kindOf(g);
  const existing = state.items.find((i) => i.kind === kind && (kind === 'choice' ? i.location_id === g.location_id : i.gift_id === giftId));
  if (existing) return [200, { status: 'exists', item_id: existing.id }];
  if (replace) {
    const victim = state.items.find((i) => i.id === replace);
    if (!victim) return [404, { error: 'replace_not_found' }];
    state.items = state.items.filter((i) => i !== victim);
  }
  if (state.items.length >= 9) return [409, { error: 'wishlist_full', wishlist: wishlistBody(state) }];
  state.seq += 1;
  const item = { id: `w${state.seq}`, kind, location_id: g.location_id, gift_id: giftId, created_at: state.seq };
  state.items.push(item);
  state.likes.add(giftId);
  return [201, { status: 'added', item_id: item.id, replaced_item_id: replace ?? null }];
}
const ids = (state) => ({
  gift_ids: [...state.likes], location_ids: [], deal_ids: [],
  wish_source_gift_ids: [...new Set(state.items.map((i) => i.gift_id))],
  wish_choice_location_ids: state.items.filter((i) => i.kind === 'choice').map((i) => i.location_id),
  wish_surprise_gift_ids: state.items.filter((i) => i.kind === 'surprise').map((i) => i.gift_id),
});
const OCC = [['birthday', 'Verjaardag', 'Birthday'], ['thank_you', 'Bedankt', 'Thank you'], ['just_because', 'Zomaar', 'Just because']]
  .map(([system_key, label_nl, label_en], i) => ({ id: `o${i}`, system_key, label_nl, label_en, icon_key: null, display_order: i }));

const browser = await chromium.launch();
async function open({ width = 390, locale = 'nl', theme = 'light', signedIn = true, state = newState() } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 900 ? 900 : 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(({ l, th, s, key }) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); localStorage.setItem('lg-theme', th);
    if (s) localStorage.setItem(key, JSON.stringify(s)); else localStorage.removeItem(key);
    window.__rgba = (c) => { const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  }, { l: locale, th: theme, s: signedIn ? SESSION : null, key: AUTH_KEY });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.hostname.endsWith('supabase.co')) return url.pathname === '/auth/v1/user' ? json(USER) : route.abort();
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    const m = req.method();
    if (m === 'OPTIONS') return json({});
    const p = url.pathname;
    if (m !== 'GET') state.calls.push(`${m} ${p}${req.postData() ? ` ${req.postData()}` : ''}`);
    const failKey = `${m} ${p.replace(/\/[^/]+$/, '/:id')}`;
    if (state.failNext[failKey] || state.failNext[`${m} ${p}`]) { delete state.failNext[failKey]; delete state.failNext[`${m} ${p}`]; return json({ error: 'boom' }, 500); }
    if (p === '/api/business/me') return json({ error: 'not_a_business' }, signedIn ? 403 : 401);
    if (p === '/api/lg/me' || p === '/api/lg/me/profile') return signedIn ? json({ id: USER.id, email: USER.email, first_name: 'Sophie', onboarding_completed_at: '2026-01-01T00:00:00Z' }) : json({ error: 'x' }, 401);
    if (p.startsWith('/api/lg/cms')) return json({});
    if (p === '/api/lg/website-phase') return json({ phase: 'LAUNCHED' });
    if (p === '/api/lg/give/taxonomy') return json({ categories: [], occasions: OCC, wishes: [], attribute_groups: [], goals: [], relationships: [], taxonomyVersion: 'v1' });
    if (/^\/api\/lg\/locations\/[^/]+\/menu$/.test(p)) return json({ formats: [], photo_menu: null, structured_menu: null });
    const giftMatch = p.match(/^\/api\/lg\/gifts\/([^/]+)$/);
    if (giftMatch && GIFTS[giftMatch[1]]) return json(GIFTS[giftMatch[1]]);
    if (p === '/api/likes/ids') return json(ids(state));
    if (p === '/api/likes' && m === 'GET') {
      const type = url.searchParams.get('type');
      if (type === 'location') return json({ items: [], total_count: 0 });
      const items = [...state.likes].map((id) => ({ entity_type: 'gift', entity_id: id, liked_at: '2026-12-01T10:00:00Z', person_name: null, occasion_key: null, gift: { ...GIFTS[id], location: GIFTS[id].location, availability_state: 'live' }, similar_gifts: [] }));
      return json({ items, total_count: items.length });
    }
    if (p === '/api/likes' && m === 'POST') { state.likes.add(JSON.parse(req.postData()).entity_id); return json({ like: {} }, 201); }
    const likeDel = p.match(/^\/api\/likes\/gift\/([^/]+)$/);
    if (likeDel && m === 'DELETE') { state.likes.delete(likeDel[1]); return json({ status: 'ok' }); }
    if (p === '/api/lg/me/wishlist') return json(wishlistBody(state));
    if (p === '/api/lg/me/wishlist/items' && m === 'POST') { const body = JSON.parse(req.postData()); const [st, b] = put(state, body.gift_id, body.replace_item_id); return json(b, st); }
    let mm;
    if ((mm = p.match(/^\/api\/lg\/me\/wishlist\/items\/([^/]+)$/)) && m === 'DELETE') { state.items = state.items.filter((i) => i.id !== mm[1]); return json({ removed: mm[1] }); }
    if ((mm = p.match(/^\/api\/lg\/me\/wishlist\/gift\/([^/]+)$/)) && m === 'DELETE') {
      const g = GIFTS[mm[1]]; const kind = kindOf(g);
      state.items = state.items.filter((i) => !(i.kind === kind && (kind === 'choice' ? i.location_id === g.location_id : i.gift_id === g.id)));
      return json({ removed: mm[1] });
    }
    if ((mm = p.match(/^\/api\/lg\/me\/wishlist\/source\/([^/]+)$/)) && m === 'DELETE') { state.items = state.items.filter((i) => i.gift_id !== mm[1]); state.likes.delete(mm[1]); return json({ removed: mm[1] }); }
    if (p === '/api/lg/me/wishlist/share' && m === 'POST') { if (!state.share) { state.tokenSeq += 1; state.share = `tok${state.tokenSeq}`.padEnd(43, 'A'); } return json({ token: state.share, active: true }); }
    if (p === '/api/lg/me/wishlist/share' && m === 'DELETE') { if (state.share) state.revoked.add(state.share); state.share = null; return json({ active: false }); }
    if ((mm = p.match(/^\/api\/lg\/wishlist-share\/([^/]+)$/))) {
      if (mm[1] !== state.share) return json({ error: 'wishlist_unavailable' }, 404);
      const items = wishlistBody(state).items.filter((i) => i.available).map(({ kind, gift_id, title_nl, title_en, business_name, city, image_url, price_cents }) => ({ kind, gift_id, title_nl, title_en, business_name, city, image_url, price_cents }));
      return json({ first_name: 'Sophie', items });
    }
    if (/\/api\/lg\/me\/(gifts|cards|given)/.test(p)) return json({ items: [], page: 1, limit: 20, total: 0 });
    if (p === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (p === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  return { ctx, page, errs, state };
}
const noH = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const toast = async (page, text) => page.locator('[data-sonner-toast]', { hasText: text }).first().waitFor({ timeout: 6000 }).then(() => true, () => false);
const gotoGift = async (page, id) => {
  await page.goto(`${APP}/gift/${id}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('gift-wish').waitFor({ timeout: 120000 });
  await page.waitForTimeout(500);
};
const pressed = (loc) => loc.getAttribute('aria-pressed').then((v) => v === 'true');
const color = (loc) => loc.evaluate((e) => window.__rgba(getComputedStyle(e).color));
const isRed = (c) => c[0] > 150 && c[0] - c[1] > 100 && c[0] - c[2] > 100;

// ── 1. Gift page icons, NL / EN, light / dark, 320 / 390 / 1280 ────────────────────────────────────────────────────────────────────
for (const theme of ['light', 'dark']) {
  for (const width of [320, 390, 1280]) {
    for (const locale of ['nl', 'en']) {
      const T = L[locale]; const tag = `gift ${theme} ${width} ${locale}`;
      const { ctx, page, errs, state } = await open({ width, locale, theme });
      await gotoGift(page, 'surprise-1');
      const like = page.getByTestId('gift-like'); const wish = page.getByTestId('gift-wish');
      const hero = await page.getByTestId('gift-hero').boundingBox();
      const lb = await like.boundingBox(); const wb = await wish.boundingBox();
      const row = await page.getByTestId('gift-merchant-row').boundingBox();
      const outside = (b) => b.x >= hero.x + hero.width - 1 || b.y >= hero.y + hero.height - 1; // desktop: the info column beside the photo
      ok(lb && wb && hero && (width >= 1024 ? outside(lb) && outside(wb) : lb.y >= hero.y + hero.height - 1 && wb.y >= hero.y + hero.height - 1), `${tag} icons below / outside the photo`);
      ok(lb && wb && row && wb.x > lb.x && Math.abs(wb.x + wb.width - (row.x + row.width)) <= 10, `${tag} icons right-aligned, heart then gift box`);
      ok(lb && wb && Math.abs(lb.width - wb.width) < 0.5 && Math.abs(lb.height - wb.height) < 0.5 && lb.width >= 43.5, `${tag} equal size, 44 px targets`);
      const svgL = await like.locator('svg').boundingBox(); const svgW = await wish.locator('svg').boundingBox();
      ok(svgL && svgW && Math.abs(svgL.width - svgW.width) < 0.5, `${tag} equal glyph size`);
      ok(await like.getAttribute('aria-label') === T.likeAdd && await wish.getAttribute('aria-label') === T.wishAdd, `${tag} aria labels off`);
      ok((await like.innerText()).trim() === '' && (await wish.innerText()).trim() === '', `${tag} no visible labels / counters`);
      ok(!isRed(await color(wish)) && !isRed(await color(like)), `${tag} inactive = outline in the text colour`);
      ok(await page.locator('[data-testid=gift-hero] [data-testid=gift-wish], header [data-testid=gift-wish]').count() === 0, `${tag} not on the photo / header`);
      if (width === 390 || width === 1280) {
        await wish.click();
        ok(await toast(page, T.wished), `${tag} toast "${T.wished}" after save`);
        await page.waitForTimeout(300);
        ok(await pressed(wish) && await wish.getAttribute('aria-label') === T.wishRemove, `${tag} wish on`);
        ok(isRed(await color(wish)), `${tag} active gift box LG red`);
        ok(await wish.locator('svg path[stroke="#ffffff"]').count() >= 1, `${tag} white ribbon when active`);
        ok(await pressed(like) && await like.getAttribute('aria-label') === T.likeRemove, `${tag} adding a wish likes the source Gift`);
        ok(state.calls.some((c) => c.startsWith('POST /api/lg/me/wishlist/items') && c.includes('surprise-1')), `${tag} POST wishlist item`);
        await page.screenshot({ path: `${SHOTS}/gift-${theme}-${width}-${locale}.png` });
      }
      ok(await noH(page), `${tag} no horizontal scroll`);
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── 2. Choice identity, remove keeps the Like, failure recovery ───────────────────────────────────────────────────────────────────
{
  const T = L.nl; const { ctx, page, errs, state } = await open({});
  await gotoGift(page, 'choice-25');
  await page.getByTestId('gift-wish').click();
  ok(await toast(page, T.wished), 'choice: wished');
  await gotoGift(page, 'choice-50');
  ok(await pressed(page.getByTestId('gift-wish')), 'choice: another Choice page of the same business shows the same Wishlist state');
  ok(!(await pressed(page.getByTestId('gift-like'))), 'choice: the unrelated Choice offer is not liked');
  await page.getByTestId('gift-wish').click();
  ok(await toast(page, T.unwished), 'choice: removed from any Choice page');
  await page.waitForTimeout(400);
  ok(state.items.length === 0 && state.likes.has('choice-25'), 'choice: removal keeps the original Like');
  // failure: state restored + message
  state.failNext['POST /api/lg/me/wishlist/items'] = true;
  await page.getByTestId('gift-wish').click();
  ok(await toast(page, T.failed), `failure: "${T.failed}"`);
  await page.waitForTimeout(400);
  ok(!(await pressed(page.getByTestId('gift-wish'))) && state.items.length === 0, 'failure: previous state restored');
  // Surprise + Choice coexist
  await page.getByTestId('gift-wish').click(); await toast(page, T.wished);
  await gotoGift(page, 'surprise-1');
  ok(!(await pressed(page.getByTestId('gift-wish'))), 'surprise: own identity (not wished by the Choice wish)');
  await page.getByTestId('gift-wish').click(); await toast(page, T.wished);
  ok(state.items.length === 2, 'surprise and Choice of one business coexist');
  ok(errs.length === 0, `identity: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

// ── 3. Unlike a wished Gift asks first ────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const T = L[locale]; const tag = `unlike ${locale}`;
  const state = newState(); put(state, 'surprise-1');
  const { ctx, page, errs } = await open({ locale, state });
  await gotoGift(page, 'surprise-1');
  await page.getByTestId('gift-like').click();
  const dlg = page.getByTestId('wishlist-unlike');
  ok(await dlg.waitFor({ timeout: 6000 }).then(() => true, () => false), `${tag} confirmation opens`);
  ok((await dlg.innerText()).includes(T.unlikeTitle) && (await dlg.innerText()).includes(T.unlikeBoth), `${tag} copy "${T.unlikeTitle}" / "${T.unlikeBoth}"`);
  await page.getByTestId('wishlist-unlike-cancel').click();
  await page.waitForTimeout(500);
  ok(state.likes.has('surprise-1') && state.items.length === 1 && await pressed(page.getByTestId('gift-like')), `${tag} Annuleren changes nothing`);
  await page.getByTestId('gift-like').click();
  await page.getByTestId('wishlist-unlike-confirm').click();
  ok(await toast(page, T.unliked), `${tag} toast "${T.unliked}"`);
  await page.waitForTimeout(500);
  ok(!state.likes.has('surprise-1') && state.items.length === 0, `${tag} both removed`);
  ok(!(await pressed(page.getByTestId('gift-like'))) && !(await pressed(page.getByTestId('gift-wish'))), `${tag} both icons off`);
  ok(errs.length === 0, `${tag} no page errors`);
  await ctx.close();
}

// ── 4. Tenth wish: replace sheet ──────────────────────────────────────────────────────────────────────────────────────────────────
for (const width of [390, 1280]) {
  const T = L.nl; const tag = `full ${width}`;
  const state = newState(); for (let n = 1; n <= 9; n += 1) put(state, `x${n}`);
  const { ctx, page, errs } = await open({ width, state });
  await gotoGift(page, 'workshop');
  await page.getByTestId('gift-wish').click();
  const sheet = page.getByTestId('wishlist-full');
  ok(await sheet.waitFor({ timeout: 6000 }).then(() => true, () => false), `${tag} "Je Wishlist is vol" opens`);
  const text = await sheet.innerText();
  ok(text.includes(T.fullTitle) && text.includes(T.fullText) && text.toLowerCase().includes(T.newItem.toLowerCase()) /* the label is styled uppercase; innerText follows text-transform */ && text.includes('Workshop'), `${tag} title, text, incoming item`);
  ok(await page.getByTestId('wish-select').count() === 9, `${tag} nine existing entries`);
  ok(await page.getByTestId('wishlist-full-replace').isDisabled(), `${tag} confirm disabled until a selection`);
  ok(!(await pressed(page.getByTestId('gift-wish'))), `${tag} nothing added yet`);
  await page.getByTestId('wishlist-full-close').click();
  await page.waitForTimeout(400);
  ok(state.items.length === 9 && !state.items.some((i) => i.gift_id === 'workshop'), `${tag} close changes nothing`);
  await page.getByTestId('gift-wish').click();
  await sheet.waitFor();
  await page.getByTestId('wish-select').nth(2).click();
  const chosenTitle = (await page.getByTestId('wish-select').nth(2).getByTestId('wish-title').innerText()).trim();
  ok(await page.getByTestId('wish-select').nth(2).getAttribute('aria-checked') === 'true' && await page.locator('[data-testid=wish-select][aria-checked=true]').count() === 1, `${tag} exactly one selected`);
  ok((await page.getByTestId('wishlist-full-replace').innerText()).trim() === T.replace(chosenTitle) && !(await page.getByTestId('wishlist-full-replace').isDisabled()), `${tag} "${T.replace(chosenTitle)}" enabled`);
  await page.screenshot({ path: `${SHOTS}/full-${width}.png` });
  await page.getByTestId('wishlist-full-replace').click();
  ok(await toast(page, T.wished), `${tag} replaced, toast`);
  await page.waitForTimeout(400);
  ok(state.calls.some((c) => c.includes('replace_item_id')), `${tag} one atomic replace call`);
  ok(state.items.length === 9 && state.items.some((i) => i.gift_id === 'workshop') && !state.items.some((i) => GIFTS[i.gift_id].title_nl === chosenTitle), `${tag} the chosen wish was replaced`);
  ok(await noH(page), `${tag} no horizontal scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

// ── 5. Favorites tabs + Wishlist tab + share ──────────────────────────────────────────────────────────────────────────────────────
for (const theme of ['light', 'dark']) {
  for (const width of [320, 390, 1280]) {
    for (const locale of ['nl', 'en']) {
      const T = L[locale]; const tag = `favorites ${theme} ${width} ${locale}`;
      const state = newState();
      for (const id of ['choice-25', 'surprise-1', 'surprise-2', 'x1', 'x2', 'x3']) put(state, id); // 6 wishes (x3 newest)
      state.unavailable = new Set(['x1']);
      state.likes = new Set(['surprise-1', 'surprise-2']); // the Gifts tab shows two
      const { ctx, page, errs } = await open({ width, locale, theme, state });
      await page.goto(`${APP}/favorites`, { waitUntil: 'domcontentloaded', timeout: 180000 });
      await page.getByTestId('fav-tab-wishlist').waitFor({ timeout: 120000 });
      const tabs = (await page.locator('[data-testid^=fav-tab-]').allInnerTexts()).map((s) => s.trim());
      ok(JSON.stringify(tabs) === JSON.stringify(T.tabs), `${tag} three tabs ${tabs.join('/')}`);
      await page.getByTestId('fav-count').waitFor();
      ok((await page.getByTestId('fav-count').innerText()).trim() === T.giftsCount, `${tag} "${T.giftsCount}"`);
      ok(await page.locator('[data-testid=gift-wish]').count() === 0, `${tag} no Wishlist toggle on Favorites cards`);
      const items = page.getByTestId('fav-item');
      ok(await items.count() === 2, `${tag} two-column Gift cards kept`);
      const whoBtns = page.getByTestId('fav-who');
      ok(await whoBtns.count() === 2 && (await whoBtns.first().innerText()).trim() === T.who, `${tag} compact "${T.who}" per card`);
      const c0 = await items.nth(0).boundingBox(); const w0 = await whoBtns.nth(0).boundingBox(); const c1 = await items.nth(1).boundingBox();
      ok(c0 && w0 && c1 && w0.x >= c0.x - 1 && w0.x + w0.width <= c0.x + c0.width + 1 && (c1.y > c0.y + 5 || w0.x + w0.width <= c1.x), `${tag} "Voor wie?" stays inside its card (no overlap)`);
      // Wishlist tab
      await page.getByTestId('fav-tab-wishlist').click();
      await page.getByTestId('wishlist-grid').waitFor({ timeout: 60000 });
      ok((await page.getByTestId('wishlist-count').innerText()).trim() === T.count6, `${tag} "${T.count6}"`);
      const tiles = page.getByTestId('wish-tile'); const slots = page.getByTestId('wish-empty-slot');
      ok(await tiles.count() === 6 && await slots.count() === 3, `${tag} nine slots: 6 wishes + 3 empty`);
      const xs = [];
      for (let i = 0; i < 3; i += 1) xs.push((await tiles.nth(i).boundingBox()).x);
      const ys = [];
      for (let i = 0; i < 4; i += 1) ys.push((await tiles.nth(i).boundingBox()).y);
      ok(xs[0] < xs[1] && xs[1] < xs[2] && Math.abs(ys[0] - ys[2]) < 2 && ys[3] > ys[0] + 10, `${tag} three columns`);
      ok((await tiles.first().getByTestId('wish-title').innerText()).includes('Extra 3'), `${tag} newest first`);
      const unav = page.getByTestId('wish-unavailable');
      ok(await unav.count() === 1 && (await unav.first().innerText()).trim() === T.unavailable, `${tag} "${T.unavailable}" for the owner`);
      const subs = (await page.getByTestId('wish-sub').allInnerTexts()).map((s) => s.trim());
      ok(subs.includes(T.choice) && subs.some((s) => s.startsWith(`${T.surprise} · €`)) && !subs.some((s) => s.startsWith(T.choice) && s.includes('€')), `${tag} Choice without amount, Surprise with price`);
      ok(await slots.first().getAttribute('href') === '/discover', `${tag} empty slot opens Discover`);
      ok(await page.locator('[data-testid=wishlist-grid] [data-testid=gift-wish], [data-testid=wishlist-grid] [data-testid=gift-like]').count() === 0, `${tag} no toggles on Wishlist tiles`);
      for (let i = 0; i < 6; i += 1) {
        const bb = await tiles.nth(i).boundingBox();
        ok(bb && bb.x >= 0 && bb.x + bb.width <= width + 0.5, `${tag} tile ${i} not clipped`);
      }
      await page.screenshot({ path: `${SHOTS}/wishlist-${theme}-${width}-${locale}.png`, fullPage: true });
      if (width === 390) {
        // Manage
        await page.getByTestId('wishlist-manage').click();
        ok((await page.getByTestId('wishlist-manage').innerText()).trim() === T.done && await page.getByTestId('wish-remove').count() === 6, `${tag} Beheren: one × per occupied tile, "${T.done}"`);
        const rb = await page.getByTestId('wish-remove').first().boundingBox();
        ok(rb && rb.width >= 43.5 && rb.height >= 43.5, `${tag} × tap target 44 px`);
        await page.getByTestId('wish-remove').first().click();
        ok(await toast(page, T.unwished), `${tag} removed toast`);
        await page.waitForTimeout(400);
        ok((await page.getByTestId('wishlist-count').innerText()).trim() === T.count5 && state.items.length === 5 && state.likes.size >= 2, `${tag} 5 of 9, Like untouched`);
        await page.getByTestId('wishlist-manage').click();
        ok(await page.getByTestId('wish-remove').count() === 0 && (await page.getByTestId('wishlist-manage').innerText()).includes(T.manage), `${tag} Klaar leaves Manage`);
        // Share
        await page.getByTestId('wishlist-share-open').click();
        const sh = page.getByTestId('wishlist-share');
        await sh.waitFor();
        const st = await sh.innerText();
        ok(st.includes(T.shareTitle) && st.includes(T.whatsapp) && st.includes(T.copy) && st.includes(T.note), `${tag} share sheet copy`);
        ok(await page.getByTestId('wishlist-share-view').count() === 0 && await page.getByTestId('wishlist-share-deactivate').count() === 0, `${tag} private by default: no view / deactivate`);
        ok(!state.calls.some((c) => c.startsWith('POST /api/lg/me/wishlist/share')), `${tag} opening the sheet does not share`);
        await page.getByTestId('wishlist-share-copy').click();
        ok(await toast(page, T.copied), `${tag} "${T.copied}"`);
        const clip1 = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
        ok(/\/wishlist\/tok1A+$/.test(clip1), `${tag} copied link carries the token (${clip1})`);
        await page.getByTestId('wishlist-share-view').waitFor({ timeout: 6000 });
        ok(await page.getByTestId('wishlist-share-deactivate').isVisible(), `${tag} view + deactivate once active`);
        await page.getByTestId('wishlist-share-copy').click(); await page.waitForTimeout(400);
        const clip2 = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
        ok(clip2 === clip1, `${tag} one stable token while active`);
        await page.getByTestId('wishlist-share-deactivate').click();
        const cd = page.getByTestId('wishlist-deactivate');
        await cd.waitFor();
        ok((await cd.innerText()).includes(T.confirmDeact), `${tag} deactivate asks first`);
        await page.getByTestId('wishlist-deactivate-confirm').click();
        await page.getByTestId('wishlist-share').waitFor({ timeout: 6000 });
        await page.waitForTimeout(500);
        ok(state.share === null && await page.getByTestId('wishlist-share-view').count() === 0, `${tag} deactivated server-side, view hidden`);
        await page.getByTestId('wishlist-share-copy').click(); await page.waitForTimeout(500);
        const clip3 = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
        ok(clip3 && clip3 !== clip1 && /tok2/.test(clip3), `${tag} re-sharing creates a new token`);
        await page.screenshot({ path: `${SHOTS}/share-${theme}-${locale}.png` });
      }
      ok(await noH(page), `${tag} no horizontal scroll`);
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── 6. Empty Wishlist ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const T = L[locale]; const { ctx, page, errs } = await open({ locale });
  await page.goto(`${APP}/favorites/wishlist`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('wishlist-empty').waitFor({ timeout: 120000 });
  const e = await page.getByTestId('wishlist-empty').innerText();
  ok(e.includes(T.empty) && e.includes(T.emptyText), `empty ${locale}: "${T.empty}" + text`);
  ok((await page.getByTestId('wishlist-count').innerText()).trim() === T.count0 && await page.getByTestId('wish-empty-slot').count() === 9, `empty ${locale}: 0 of 9, nine empty slots`);
  ok(await page.getByTestId('wishlist-share-open').isDisabled() && await page.getByTestId('wishlist-manage').isDisabled(), `empty ${locale}: nothing to share / manage`);
  ok(errs.length === 0, `empty ${locale}: no page errors`);
  await ctx.close();
}

// ── 7. Shared page (anonymous) ────────────────────────────────────────────────────────────────────────────────────────────────────
for (const theme of ['light', 'dark']) {
  for (const width of [320, 390, 1280]) {
    for (const locale of ['nl', 'en']) {
      const T = L[locale]; const tag = `shared ${theme} ${width} ${locale}`;
      const state = newState(); for (const id of ['choice-25', 'surprise-1', 'x1']) put(state, id);
      state.unavailable = new Set(['x1']); state.share = 'tok9'.padEnd(43, 'A');
      const { ctx, page, errs } = await open({ width, locale, theme, signedIn: false, state });
      await page.goto(`${APP}/wishlist/${state.share}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
      await page.getByTestId('shared-wishlist-grid').waitFor({ timeout: 120000 });
      const head = await page.getByTestId('shared-wishlist-header').innerText();
      ok(head.includes(T.pubTitle) && head.includes(T.pubText), `${tag} "${T.pubTitle}"`);
      const tiles = page.getByTestId('wish-tile');
      ok(await tiles.count() === 2, `${tag} only available wishes`);
      ok(await page.locator('[data-testid=wish-remove], [data-testid=wish-empty-slot], [data-testid=wishlist-manage], [data-testid=wishlist-share-open], [data-testid=gift-wish], [data-testid=gift-like], [data-testid=wish-unavailable]').count() === 0, `${tag} no owner controls, empty slots or selected icons`);
      const hrefs = await tiles.evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      ok(hrefs.every((h) => /^\/gift\/[\w-]+$/.test(h)), `${tag} whole card opens the Gift page`);
      const subs = (await page.getByTestId('wish-sub').allInnerTexts()).map((s) => s.trim());
      ok(subs.includes(T.choice) && subs.includes(`${T.surprise} · €75`), `${tag} Choice without amount, live Surprise price`);
      if (width <= 390) {
        const a = await tiles.nth(0).boundingBox(); const b = await tiles.nth(1).boundingBox();
        ok(a && b && Math.abs(a.y - b.y) < 2 && b.x > a.x, `${tag} two columns on mobile`);
      }
      const robots = await page.locator('meta[name=robots]').getAttribute('content').catch(() => '');
      ok(/noindex/.test(robots ?? ''), `${tag} noindex (${robots})`);
      const body = await page.locator('body').innerText();
      ok(!body.includes(USER.email) && !/Voor wie|Who is it for/.test(body), `${tag} nothing private on the page`);
      ok(await noH(page), `${tag} no horizontal scroll`);
      if (width === 390) await page.screenshot({ path: `${SHOTS}/shared-${theme}-${locale}.png`, fullPage: true });
      // revoked / unknown
      await page.goto(`${APP}/wishlist/${'nope'.padEnd(43, 'B')}`, { waitUntil: 'domcontentloaded' });
      await page.getByTestId('shared-wishlist-unavailable').waitFor({ timeout: 60000 });
      ok((await page.getByTestId('shared-wishlist-unavailable').innerText()).includes(T.pubGone), `${tag} unknown / revoked: "${T.pubGone}"`);
      ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── 8. Signed out: sign-in, then the add resumes ─────────────────────────────────────────────────────────────────────────────────
{
  const state = newState();
  const { ctx, page, errs } = await open({ signedIn: false, state });
  await gotoGift(page, 'surprise-2');
  await page.getByTestId('gift-wish').click();
  await page.waitForURL(/\/sign-in\?next=/, { timeout: 30000 });
  ok(decodeURIComponent(page.url()).includes('next=/gift/surprise-2'), 'login: existing sign-in with next = the Gift page');
  ok(await page.evaluate(() => sessionStorage.getItem('lg-pending-wish')) === 'surprise-2', 'login: the intended action is remembered');
  // the sign-in itself is the existing form; here the session appears as it would after it, then next brings the visitor back
  await page.evaluate(({ s, key }) => localStorage.setItem(key, JSON.stringify(s)), { s: SESSION, key: AUTH_KEY });
  await page.goto(`${APP}/gift/surprise-2`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('gift-wish').waitFor({ timeout: 60000 });
  await page.waitForTimeout(2500);
  ok(state.items.some((i) => i.gift_id === 'surprise-2'), 'login: the wish was added after sign-in');
  ok(await pressed(page.getByTestId('gift-wish')), 'login: the Gift page shows it wished');
  ok(await page.evaluate(() => sessionStorage.getItem('lg-pending-wish')) === null, 'login: resumed once (marker cleared)');
  ok(errs.length === 0, `login: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}

// ── 9. Bottom nav Profile tab (3 Dec 2026), profile rows, save sheet labels ──────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const T = L[locale];
  const { ctx, page, errs } = await open({ locale, width: 390 });
  await page.goto(`${APP}/home`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId('bottom-nav-voorjou').waitFor({ timeout: 120000 });
  const labels = (await page.locator('nav.fixed a, nav.fixed button').allInnerTexts()).map((s) => s.trim());
  ok(labels.length === 5 && labels[4] === T.menu, `nav ${locale}: fifth tab "${T.menu}" (${labels.join('/')})`);
  ok(!labels.includes('Menu') && await page.getByTestId('bottom-nav-menu').count() === 0, `nav ${locale}: no Menu tab`);
  // Haarlem pilot (10 Dec 2026): the fifth tab is Voor jou; the profile sits behind its profile icon.
  await page.getByTestId('bottom-nav-voorjou').click();
  await page.waitForURL(/\/voor-jou$/, { timeout: 30000 });
  await page.getByTestId('vj-profile-link').click();
  await page.waitForURL(/\/profile$/, { timeout: 30000 });
  await page.getByTestId('profile-row-favorites').waitFor({ timeout: 30000 });
  ok((await page.getByTestId('profile-row-favorites').innerText()).includes(T.favorites) && (await page.getByTestId('profile-row-wishlist').innerText()).includes(T.wishlist) && (await page.getByTestId('profile-row-sign-out').innerText()).includes(T.signOut), `nav ${locale}: profile has ${T.favorites} / ${T.wishlist} / ${T.signOut}`);
  await page.getByTestId('profile-row-favorites').click();
  await page.waitForURL(/\/favorites$/, { timeout: 30000 });
  ok(true, `nav ${locale}: Favorieten row navigates`);
  ok(await page.getByTestId('bottom-nav-voorjou').getAttribute('aria-current') === 'page', `nav ${locale}: Voor jou tab active on Favorites`);
  // save sheet back / close labels (Dutch in Dutch)
  await gotoGift(page, 'surprise-1');
  await page.getByTestId('gift-like').click();
  await page.getByTestId('fav-for-occasion').click();
  ok(await page.getByRole('button', { name: T.back, exact: true }).count() >= 1 && await page.getByRole('button', { name: T.close, exact: true }).count() >= 1, `save sheet ${locale}: back / close labelled "${T.back}" / "${T.close}"`);
  ok(errs.length === 0, `nav ${locale}: no page errors ${errs.join(' | ')}`);
  await ctx.close();
}
{
  const { ctx, page } = await open({ signedIn: false, width: 390 });
  await page.goto(`${APP}/home`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('nav.fixed').waitFor({ timeout: 120000 });
  await page.waitForTimeout(800);
  const labels = (await page.locator('nav.fixed a, nav.fixed button').allInnerTexts()).map((s) => s.trim());
  ok(labels.length === 4 && labels[3] === 'Inloggen' && await page.getByTestId('bottom-nav-menu').count() === 0, `nav logged out unchanged (${labels.join('/')})`);
  await ctx.close();
}

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log(fails.map((f) => `  FAIL ${f}`).join('\n')); process.exit(1); }
