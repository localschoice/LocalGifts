// Ontdek stories + collections (brief 1 Dec 2026, #6 / #9 / #10): one mocked API for the browser suites verify-stories-1dec.mjs and
// verify-collections-1dec.mjs. Real response shapes of GET /api/lg/discover/themes and GET /api/lg/collections/:slug. Nothing leaves
// localhost; photos are a 1x1 PNG. The video slide plays a 2-second WebM recorded in the browser itself (makeTestVideo): Playwright's
// Chromium has no H.264 decoder, so a real MP4 would only exercise the "broken media is skipped" path.
import { chromium } from 'playwright';

let VIDEO_BYTES = Buffer.alloc(0);
/** Records a 2 s VP8 WebM from a canvas (MediaRecorder) in a throwaway page; used as the video slide's file. */
export async function makeTestVideo(browser, seconds = 2) {
  const page = await browser.newPage();
  const b64 = await page.evaluate(async (ms) => {
    const c = document.createElement('canvas'); c.width = 180; c.height = 320; const g = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm;codecs=vp8' });
    const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start(); const t0 = performance.now();
    await new Promise((r) => { const draw = () => { const t = performance.now() - t0; g.fillStyle = `hsl(${t / 10 % 360} 70% 50%)`; g.fillRect(0, 0, 180, 320); if (t < ms) requestAnimationFrame(draw); else r(); }; draw(); });
    rec.stop(); await done;
    const buf = new Uint8Array(await new Blob(parts, { type: 'video/webm' }).arrayBuffer());
    let bin = ''; for (const x of buf) bin += String.fromCharCode(x); return btoa(bin);
  }, seconds * 1000);
  await page.close();
  VIDEO_BYTES = Buffer.from(b64, 'base64');
  return VIDEO_BYTES;
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
export const IMG = (n) => `http://localhost:3001/test-img/${n}.png`;
export const VIDEO = 'http://localhost:3001/test-video/clip.webm';
export const G = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const slide = (id, gift, business, extra = {}) => ({
  id, gift_id: G(gift), media_type: 'photo', photo_url: IMG(id), video_duration: null, text_position: 'bottom_left',
  headline: { nl: `Kop ${id}`, en: `Headline ${id}` }, description: { nl: `Korte tekst ${id}`, en: `Short text ${id}` },
  business_name: business, business: { name: business, logo_url: null, location_id: `loc-${gift}` }, ...extra,
});
const story = (id, slug, nl, en, category, slides, extra = {}) => ({
  id, slug, name: { nl, en }, description: { nl: `Omschrijving ${nl}`, en: `Description ${en}` }, cover_url: IMG(`cover-${id}`), thumbnail_url: IMG(`cover-${id}`),
  category, view_version: 1, posts: slides, ...extra,
});

export const STORIES = {
  area: { id: 'area-h', name: { nl: 'Regio Haarlem', en: 'Haarlem Area' } },
  themes: [
    story('s-ontbijt', 'ontbijt-op-bed', 'Ontbijt op bed', 'Breakfast in bed', 'eat_drink', [
      slide('p1', 1, 'Café De Test', { business: { name: 'Café De Test', logo_url: IMG('logo-cafe'), location_id: 'loc-1' }, headline: { nl: 'Nog even blijven liggen.', en: 'Stay in bed a little longer.' }, description: { nl: 'Een ontbijtje voor twee, thuisbezorgd.', en: 'Breakfast for two, delivered.' } }),
      slide('p2', 2, 'Bakkerij Zand', { text_position: 'top_right', description: { nl: null, en: null } }),
      slide('p3', 1, 'Café De Test', { media_type: 'video', photo_url: VIDEO, video_duration: 2, business: { name: 'Café De Test', logo_url: IMG('logo-cafe'), location_id: 'loc-1' } }),
    ]),
    story('s-workshops', 'workshops', 'Workshops', 'Workshops', 'experiences', [slide('p4', 4, 'Atelier Noord')]),
    story('s-wellness', 'wellness', 'Wellness', 'Wellness', 'services_care', [slide('p5', 5, 'Spa Haarlem'), slide('p6', 5, 'Spa Haarlem')]),
    story('s-winkels', 'winkels', 'Winkels', 'Shops', 'shops', [slide('p7', 7, 'Boekhandel')]),
    story('s-mix', 'cadeautips', 'Cadeautips', 'Gift tips', 'mixed', [slide('p8', 8, 'Bloemist'), slide('p9', 9, 'Bistro')]),
    story('s-lunch', 'lunchen', 'Lunchen', 'Lunch', 'eat_drink', [slide('p10', 10, 'Lunchplek')]),
  ],
};

export const RGB = { eat_drink: 'rgb(87, 206, 0)', experiences: 'rgb(255, 120, 0)', services_care: 'rgb(0, 168, 239)', shops: 'rgb(255, 23, 68)', mixed: 'rgb(168, 85, 247)' };
export const HEX = { eat_drink: '#57CE00', experiences: '#FF7800', services_care: '#00A8EF', shops: '#FF1744', mixed: '#A855F7' };

const CATS = [
  ['3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', 'Shops', 'Winkels'], ['9a3dae7b-2340-4373-bc39-fe41027f59f3', 'Eat & Drink', 'Eten & Drinken'],
  ['53c1bc93-bc29-4647-a3a1-3909dc375fdc', 'Experiences', 'Ervaringen'], ['7f391da4-2212-41c1-8d6e-eff1b83ebeb8', 'Services & Care', 'Diensten & Zorg'],
].map(([id, name, nameNl], i) => ({ id, name, name_nl: nameNl, name_en: name, is_active: true, sort_order: i + 1, subcategories: [] }));
export const card = (n, extra = {}) => ({ id: G(100 + n), type: n % 2 ? 'offer' : 'value', title_nl: `Gift ${n}`, title_en: `Gift ${n}`, price_cents: 1000 * n + 500, value_cents: n % 2 ? null : 1000 * n + 500, image_url: IMG(`g${n}`), images: [IMG(`g${n}`)], location: { id: `l${n}`, name: `Zaak ${n}`, city: { name: 'Haarlem' } }, availability_state: 'live', distance_m: n * 700, rating_average: 4.5, rating_count: n, ...extra });

export async function launch() { return chromium.launch(); }

/**
 * A browser context on the customer app with every API mocked.
 *   stories: the /api/lg/discover/themes body; collection(slug, query) -> { status, body } for /api/lg/collections/:slug.
 *   views: a localStorage value for 'lg-story-views-v1' (viewing status) set before the page loads.
 */
export async function openApp(browser, { width, locale, theme = 'light', stories = STORIES, collection = null, views = null, height = 820 }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(({ l, th, v }) => {
    localStorage.setItem('lg_locale', l); localStorage.setItem('lg-theme', th); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1');
    if (v && !sessionStorage.getItem('lg-test-views-set')) { localStorage.setItem('lg-story-views-v1', v); sessionStorage.setItem('lg-test-views-set', '1'); }
  }, { l: locale, th: theme, v: views });
  const calls = { stories: [], collection: [] };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (url.pathname.startsWith('/test-img/')) return route.fulfill({ status: 200, contentType: 'image/png', headers, body: PNG });
    if (url.pathname.startsWith('/test-video/')) return route.fulfill({ status: 200, contentType: 'video/webm', headers: { ...headers, 'accept-ranges': 'none' }, body: VIDEO_BYTES });
    if (req.method() === 'OPTIONS') return json({});
    if (req.method() !== 'GET') return json({});
    if (url.pathname === '/api/lg/discover/themes') { calls.stories.push(Object.fromEntries(url.searchParams)); return json(stories); }
    const m = url.pathname.match(/^\/api\/lg\/collections\/([^/]+)$/);
    if (m && collection) {
      const q = Object.fromEntries(url.searchParams);
      calls.collection.push({ slug: decodeURIComponent(m[1]), ...q });
      const r = collection(decodeURIComponent(m[1]), q);
      return json(r.body, r.status ?? 200);
    }
    if (url.pathname === '/api/categories') return json(CATS);
    if (url.pathname === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (url.pathname === '/api/lg/gifts') return json({ gifts: Array.from({ length: 8 }, (_, i) => card(i + 1)), total: 8, page: 1, limit: 20 });
    if (url.pathname.startsWith('/api/lg/gifts/')) return json({ ...card(1), id: url.pathname.split('/').pop(), description_nl: 'x', description_en: 'x', status: 'published', is_available: true });
    if (url.pathname === '/api/lg/places') return json({ places: [], total: 0 });
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.setDefaultTimeout(30000);
  return { ctx, page, errs, calls };
}

export const toRgb = (page, c) => page.evaluate((c) => { if (!c || c.startsWith('rgb')) return c; const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }, c);
export const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
