// Discover theme circles Admin (client brief 04, 30 Nov 2026): theme list (create, publish / unpublish, delete) and the theme editor
// (LIVE Gift of the region -> every photo selectable -> "Add 3" / "3 toevoegen" = 3 posts; one photo of 4 businesses; reorder by arrows
// and drag; the saved order survives reopening; "Edit post" / "Post bewerken" with live preview: text position switches at once, a
// cleared short text collapses, saving changes only that post). Real browser against the admin `next start` build; the API is a
// stateful in-browser mock with the real response shapes. Nothing leaves localhost.
// Playwright lives in local-gifts: copy this file to local-gifts/scripts and run it there.
//   in admin: npx next start -p 3472;  then  A_ADMIN=http://localhost:3472 node scripts/verify-admin-discover-themes.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';

const ADMIN = process.env.A_ADMIN ?? 'http://localhost:3472';
const SHOTS = process.env.A_SHOTS ?? '/tmp/admin-themes-shots';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const check = (m, c, d = '') => { if (c) pass += 1; else fail += 1; if (!c) console.log(`FAIL ${m}${d ? ` (${d})` : ''}`); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const AREA = '00000000-0000-4000-8000-0000000000a1';
const IMG = (g, n) => `http://localhost:3001/img/${g}-${n}.png`;
const VIDEO_URL = 'http://localhost:3001/img/g1-video.mp4';
const GIFTS = [
  { id: 'g1', title_nl: 'Ontbijt op bed', title_en: 'Breakfast in bed', business_name: 'Café De Test', category: 'eat_drink', photos: [1, 2, 3, 4, 5].map((n) => IMG('g1', n)) },
  { id: 'g2', title_nl: 'Taart', title_en: 'Cake', business_name: 'Bakkerij Zand', category: 'eat_drink', photos: [IMG('g2', 1), IMG('g2', 2)] },
  { id: 'g3', title_nl: 'Massage', title_en: 'Massage', business_name: 'Spa Haarlem', category: 'services_care', photos: [IMG('g3', 1)] },
  { id: 'g4', title_nl: 'Workshop', title_en: 'Workshop', business_name: 'Atelier Noord', category: 'experiences', photos: [IMG('g4', 1)] },
];

function makeState() {
  return {
    themes: [{ id: 't1', area_id: AREA, name_nl: 'Ontbijt op bed', name_en: 'Breakfast in bed', thumbnail_url: null, category: null, published: true, sort_order: 10, slug: 'ontbijt-op-bed', description_nl: null, description_en: null, cover_post_id: null, content_version: 1, last_reset_at: null, last_reset_type: null }],
    posts: [], seq: 0, writes: [], collection: [],
  };
}
const detail = (st, id) => {
  const t = st.themes.find((x) => x.id === id);
  if (!t) return null;
  const posts = st.posts.filter((p) => p.theme_id === id).sort((a, b) => a.sort_order - b.sort_order).map((p) => {
    const g = GIFTS.find((x) => x.id === p.gift_id);
    return { ...p, media_type: p.media_type ?? 'photo', preview_url: p.photo_url, gift_title_nl: g.title_nl, gift_title_en: g.title_en, gift_category: g.category, business_name: g.business_name, business_logo_url: null, hidden_reason: null };
  });
  const photos = posts.filter((p) => p.media_type === 'photo');
  const cover = (t.cover_post_id && photos.find((p) => p.id === t.cover_post_id)?.photo_url) || t.thumbnail_url || photos[0]?.photo_url || null;
  const collection_gifts = st.collection.filter((c) => c.theme_id === id).map((c) => { const g = GIFTS.find((x) => x.id === c.gift_id); return { gift_id: g.id, title_nl: g.title_nl, title_en: g.title_en, business_name: g.business_name, image_url: g.photos[0], hidden_reason: null }; });
  return { ...t, stories_v2: true, area_name: 'Haarlem & Coast', area_label: { nl: 'Haarlem & Coast', en: 'Haarlem & Coast' }, effective_category: t.category ?? (posts[0] ? 'eat_drink' : null), cover_url: cover, public_path: `/collections/${t.slug}`, posts, collection_gifts };
};

const browser = await chromium.launch();
async function open(width, locale, st = makeState()) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((l) => { localStorage.setItem('admin_token', 'stub'); localStorage.setItem('lg_admin_locale', l); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const headers = { 'access-control-allow-origin': ADMIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,authorization', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (url.pathname.startsWith('/img/')) return route.fulfill({ status: 200, contentType: 'image/png', headers, body: PNG });
      if (req.method() === 'OPTIONS') return json({});
      const p = url.pathname; const m = req.method();
      const body = m === 'GET' || m === 'DELETE' ? null : req.postDataJSON();
      if (m !== 'GET') st.writes.push({ m, p, body });
      if (p === '/api/admin/me') return json({ id: 'admin-1', email: 'a@test.invalid', role: 'admin', scope: 'lg' });
      if (p === '/api/admin/discover-themes' && m === 'GET') {
        return json({ available: true, areas: [{ id: AREA, name: 'Haarlem & Coast', slug: 'haarlem-coast' }], themes: st.themes.map((t) => { const d = detail(st, t.id); return { ...t, area_name: d.area_name, post_count: d.posts.length, available_post_count: d.posts.length, effective_category: d.effective_category, preview_thumbnail_url: t.thumbnail_url || d.posts[0]?.photo_url || null, is_visible: t.published && d.posts.length > 0 }; }) });
      }
      if (p === '/api/admin/discover-themes' && m === 'POST') {
        const t = { id: `t${st.themes.length + 1}`, area_id: body.area_id, name_nl: body.name_nl, name_en: body.name_en, thumbnail_url: body.thumbnail_url, category: body.category, published: !!body.published, sort_order: 100 };
        st.themes.push(t); return json(t, 201);
      }
      const mt = p.match(/^\/api\/admin\/discover-themes\/(t\d+)(\/.*)?$/);
      if (mt) {
        const [, id, rest = ''] = mt;
        const t = st.themes.find((x) => x.id === id);
        if (!t) return json({ error: 'not_found' }, 404);
        if (!rest && m === 'GET') return json(detail(st, id));
        if (!rest && m === 'PATCH') { Object.assign(t, body); return json(t); }
        if (!rest && m === 'DELETE') { st.themes = st.themes.filter((x) => x.id !== id); st.posts = st.posts.filter((x) => x.theme_id !== id); return json({ deleted: true }); }
        if (rest === '/gift-search') {
          const q = (url.searchParams.get('q') ?? '').toLowerCase();
          const added = new Set(st.posts.filter((x) => x.theme_id === id).map((x) => `${x.gift_id}|${x.photo_url}`));
          return json({ gifts: GIFTS.filter((g) => !q || `${g.title_nl} ${g.business_name}`.toLowerCase().includes(q)).map((g) => ({ ...g, type: 'offer', price_cents: 2500, in_collection: st.collection.some((c) => c.theme_id === id && c.gift_id === g.id), photos: g.photos.map((u) => ({ url: u, added: added.has(`${g.id}|${u}`) })), video: g.id === 'g1' ? { url: VIDEO_URL, preview_url: VIDEO_URL, duration_seconds: 9, added: added.has(`g1|${VIDEO_URL}`) } : null })) });
        }
        if (rest === '/posts' && m === 'POST') {
          const g = GIFTS.find((x) => x.id === body.gift_id);
          const max = Math.max(0, ...st.posts.filter((x) => x.theme_id === id).map((x) => x.sort_order));
          const media = [...body.photo_urls.map((u) => ({ u, type: 'photo' })), ...(body.video_url ? [{ u: body.video_url, type: 'video' }] : [])];
          media.forEach((x, i) => st.posts.push({ id: `p${++st.seq}`, theme_id: id, gift_id: g.id, photo_url: x.u, media_type: x.type, headline_nl: g.title_nl, headline_en: g.title_en, description_nl: null, description_en: null, text_position: 'bottom_left', sort_order: max + (i + 1) * 10 }));
          if (!st.collection.some((c) => c.theme_id === id && c.gift_id === g.id)) st.collection.push({ theme_id: id, gift_id: g.id });
          t.content_version += 1; t.last_reset_at = new Date().toISOString(); t.last_reset_type = 'content_update';
          return json(detail(st, id), 201);
        }
        if (rest === '/reset' && m === 'POST') { t.content_version += 1; t.last_reset_at = '2026-12-01T10:30:00.000Z'; t.last_reset_type = 'manual'; return json(t); }
        if (rest === '/gifts' && m === 'PUT') { st.collection = [...st.collection.filter((c) => c.theme_id !== id), ...body.gift_ids.map((gift_id) => ({ theme_id: id, gift_id }))]; return json(detail(st, id)); }
        if (rest === '/posts/order' && m === 'PUT') { body.post_ids.forEach((pid, i) => { st.posts.find((x) => x.id === pid).sort_order = (i + 1) * 10; }); return json(detail(st, id)); }
        const mp = rest.match(/^\/posts\/(p\d+)$/);
        if (mp && m === 'PATCH') { const post = st.posts.find((x) => x.id === mp[1]); for (const [k, v] of Object.entries(body)) post[k] = typeof v === 'string' && !v && k !== 'text_position' ? null : v; return json(detail(st, id)); }
        if (mp && m === 'DELETE') { st.posts = st.posts.filter((x) => x.id !== mp[1]); return json(detail(st, id)); }
      }
      return json([]);
    }
    if (url.hostname !== 'localhost') return route.abort();
    return route.continue();
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, st, errs };
}
const rowIds = (page) => page.getByTestId('post-row').evaluateAll((els) => els.map((e) => e.dataset.postId));
const L = {
  nl: { add3: '3 toevoegen', add1: '1 toevoegen', edit: 'Post bewerken', head: 'Kop', short: 'Korte tekst (optioneel)', pos: 'Tekstpositie', bl: 'Linksonder', tl: 'Rechtsboven', save: 'Post opslaan', cta: 'Bekijk cadeau', title: 'Verhalen & collecties', reset: 'Nu resetten', manual: 'Handmatig' },
  en: { add3: 'Add 3', add1: 'Add 1', edit: 'Edit post', head: 'Headline', short: 'Short text (optional)', pos: 'Text position', bl: 'Bottom left', tl: 'Top right', save: 'Save post', cta: 'View gift', title: 'Stories & collections', reset: 'Reset now', manual: 'Manual' },
};

for (const width of [1280, 390]) {
  for (const locale of ['nl', 'en']) {
    const tag = `${width}px ${locale}`; const c = L[locale];
    const { ctx, page, st, errs } = await open(width, locale);
    try {
      // ── List ──
      await page.goto(`${ADMIN}/lg-admin/discover-themes`, { waitUntil: 'networkidle' });
      await page.getByTestId('theme-row').first().waitFor({ timeout: 30000 });
      check(`${tag} list page title`, (await page.locator('h1').first().innerText()).includes(c.title));
      check(`${tag} nav entry`, await page.locator('a[href="/lg-admin/discover-themes"]').count() >= 1);
      check(`${tag} empty theme is not on Discover`, /no available slide|geen beschikbare slide/i.test(await page.getByTestId('theme-visibility').first().innerText()));
      await page.getByTestId('theme-publish').first().click();
      await page.waitForTimeout(300);
      check(`${tag} unpublish sends published=false`, st.writes.some((w) => w.m === 'PATCH' && w.body?.published === false));
      await page.getByTestId('theme-publish').first().click();
      await page.waitForTimeout(300);
      check(`${tag} publish sends published=true`, st.writes.filter((w) => w.m === 'PATCH' && w.body?.published === true).length === 1);
      // create
      await page.getByTestId('theme-new').click();
      await page.getByTestId('theme-save').click();
      check(`${tag} new theme: names required`, await page.getByTestId('theme-error-name_nl').count() === 1);
      await page.getByTestId('theme-field-name_nl').fill('Lunchen');
      await page.getByTestId('theme-field-name_en').fill('Lunch');
      await page.getByTestId('theme-field-category').selectOption('eat_drink');
      await page.getByTestId('theme-save').click();
      await page.waitForTimeout(400);
      const created = st.writes.find((w) => w.m === 'POST' && w.p === '/api/admin/discover-themes');
      check(`${tag} create body`, created?.body?.name_nl === 'Lunchen' && created.body.area_id === AREA && created.body.category === 'eat_drink' && created.body.published === false, JSON.stringify(created?.body));
      check(`${tag} new row listed`, await page.getByTestId('theme-row').count() === 2);
      // delete with confirmation
      await page.getByTestId('theme-delete').nth(1).click();
      await page.getByTestId('theme-delete-confirm').click();
      await page.waitForTimeout(400);
      check(`${tag} delete theme`, st.writes.some((w) => w.m === 'DELETE' && w.p.endsWith('/t2')) && await page.getByTestId('theme-row').count() === 1);

      // ── Editor: 3 of 5 photos ──
      await page.getByTestId('theme-posts-link').first().click();
      await page.getByTestId('theme-gift-result').first().waitFor({ timeout: 30000 });
      check(`${tag} editor URL stays in the LG portal`, page.url().includes('/lg-admin/discover-themes/t1'));
      await page.locator('[data-testid="theme-gift-result"][data-gift-id="g1"]').click();
      check(`${tag} every photo of the Gift shown`, await page.getByTestId('theme-photo').count() === 5);
      check(`${tag} add disabled without a selection`, await page.getByTestId('theme-add-button').isDisabled());
      for (const i of [0, 2, 4]) await page.getByTestId('theme-photo').nth(i).click();
      check(`${tag} selected thumbnails marked`, (await page.getByTestId('theme-photo').evaluateAll((els) => els.map((e) => e.dataset.selected).join(''))) === '10101');
      check(`${tag} count on the add button "${c.add3}"`, (await page.getByTestId('theme-add-button').innerText()).trim() === c.add3, await page.getByTestId('theme-add-button').innerText());
      await page.getByTestId('theme-add-button').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="post-row"]').length === 3);
      const add = st.writes.find((w) => w.p.endsWith('/posts') && w.m === 'POST');
      check(`${tag} 3 photos -> 3 posts of the same Gift`, add?.body?.gift_id === 'g1' && JSON.stringify(add.body.photo_urls) === JSON.stringify([IMG('g1', 1), IMG('g1', 3), IMG('g1', 5)]) && st.posts.length === 3 && st.posts.every((p) => p.gift_id === 'g1'));
      // the photo grid's "added" marks come from the gift search refetched after the add: wait for it instead of reading at once
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="theme-photo"]')].filter((e) => e.disabled).length === 3, null, { timeout: 5000 }).catch(() => {});
      check(`${tag} added photos marked as added`, (await page.getByTestId('theme-photo').evaluateAll((els) => els.filter((e) => e.disabled).length)) === 3);
      // one photo from each other business
      for (const g of ['g2', 'g3', 'g4']) {
        await page.locator(`[data-testid="theme-gift-result"][data-gift-id="${g}"]`).click();
        await page.getByTestId('theme-photo').first().click();
        await page.getByTestId('theme-add-button').click();
        await page.waitForTimeout(300);
      }
      check(`${tag} six posts across four businesses`, (await rowIds(page)).length === 6);
      // reorder by arrows: move the last post (Atelier Noord) to the top, interleave
      let ids = await rowIds(page);
      for (let k = 0; k < 5; k += 1) await page.getByTestId('post-up').nth(5 - k).click();
      const afterArrows = await rowIds(page);
      check(`${tag} arrows move a post`, afterArrows[0] === ids[5]);
      // drag the second row onto the fourth
      await page.getByTestId('post-row').nth(1).dragTo(page.getByTestId('post-row').nth(3));
      const afterDrag = await rowIds(page);
      check(`${tag} drag reorders`, JSON.stringify(afterDrag) !== JSON.stringify(afterArrows) && afterDrag.length === 6, afterDrag.join());
      await page.getByTestId('posts-save-order').click();
      await page.getByTestId('posts-order-saved').waitFor({ timeout: 5000 }).catch(() => {});
      const orderWrite = st.writes.filter((w) => w.p.endsWith('/posts/order')).at(-1);
      check(`${tag} save order sends the exact order`, JSON.stringify(orderWrite?.body?.post_ids) === JSON.stringify(afterDrag));
      await page.reload({ waitUntil: 'networkidle' });
      await page.getByTestId('post-row').first().waitFor();
      check(`${tag} saved order survives reopening`, JSON.stringify(await rowIds(page)) === JSON.stringify(afterDrag));
      const bizOrder = await page.getByTestId('post-row').evaluateAll((els) => els.map((e) => e.innerText));
      check(`${tag} posts of different Gifts interleaved`, new Set(bizOrder.slice(0, 3).map((t) => (t.includes('Café De Test') ? 'cafe' : t))).size >= 2);

      // ── Post editor ──
      ids = await rowIds(page);
      const targetId = ids.find((id) => st.posts.find((p) => p.id === id).gift_id === 'g1');
      const idx = ids.indexOf(targetId);
      const before = JSON.parse(JSON.stringify(st.posts));
      await page.getByTestId('post-edit').nth(idx).click();
      await page.getByTestId('post-editor').waitFor();
      const dlg = page.getByRole('dialog');
      const dlgText = await dlg.innerText();
      check(`${tag} editor labels`, [c.edit, c.head, c.short, c.pos, c.bl, c.tl, c.save].every((s) => dlgText.includes(s)), dlgText.slice(0, 200));
      check(`${tag} editor subtitle Gift / business`, dlgText.includes('Ontbijt op bed / Café De Test'));
      const prev = page.getByTestId('post-preview');
      check(`${tag} preview: headline starts as the Gift name`, (await page.getByTestId('post-preview-headline').innerText()) === 'Ontbijt op bed');
      check(`${tag} preview button in NL`, (await prev.innerText()).includes('Bekijk cadeau') && (await prev.innerText()).includes('Bekijk alle cadeaus'));
      check(`${tag} default bottom left`, (await prev.getAttribute('data-position')) === 'bottom_left' && (await page.getByTestId('post-position-bottom_left').getAttribute('aria-pressed')) === 'true');
      await page.getByTestId('post-field-headline').fill('Nog even blijven liggen.');
      check(`${tag} preview follows the headline at once`, (await page.getByTestId('post-preview-headline').innerText()) === 'Nog even blijven liggen.');
      await page.getByTestId('post-position-top_right').click();
      check(`${tag} switching position updates the preview immediately`, (await prev.getAttribute('data-position')) === 'top_right');
      { const tb = await page.getByTestId('post-preview-text').boundingBox(); const pb = await prev.boundingBox(); check(`${tag} top right text is right-aligned`, tb.x + tb.width > pb.x + pb.width - 20); }
      const textBox = await page.getByTestId('post-preview-text').boundingBox(); const prevBox = await prev.boundingBox();
      check(`${tag} top left text sits in the upper part`, textBox.y - prevBox.y < prevBox.height * 0.35);
      await page.getByTestId('post-field-description').fill('Een ontbijtje voor twee, thuisbezorgd.');
      check(`${tag} preview shows the short text`, await page.getByTestId('post-preview-description').count() === 1);
      const h1 = (await page.getByTestId('post-preview-text').boundingBox()).height;
      await page.getByTestId('post-field-description').fill('');
      const h2 = (await page.getByTestId('post-preview-text').boundingBox()).height;
      check(`${tag} cleared short text collapses`, await page.getByTestId('post-preview-description').count() === 0 && h2 < h1 - 4, `${h1} -> ${h2}`);
      await page.getByTestId('post-field-description').fill('Een ontbijtje voor twee, thuisbezorgd.');
      await page.getByTestId('post-lang-en').click();
      check(`${tag} EN preview: EN button and EN headline`, (await prev.innerText()).includes('View gift') && (await page.getByTestId('post-preview-headline').innerText()) === 'Breakfast in bed');
      if (width === 1280) await page.screenshot({ path: `${SHOTS}/post-editor-${locale}.png` });
      await page.getByTestId('post-save').click();
      await page.getByTestId('post-editor').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      const patch = st.writes.filter((w) => w.m === 'PATCH' && w.p.includes('/posts/')).at(-1);
      check(`${tag} save post sends only this post`, patch?.p.endsWith(`/posts/${targetId}`) && patch.body.headline_nl === 'Nog even blijven liggen.' && patch.body.text_position === 'top_right' && patch.body.description_nl === 'Een ontbijtje voor twee, thuisbezorgd.');
      const changed = st.posts.filter((p) => JSON.stringify(p) !== JSON.stringify(before.find((b) => b.id === p.id))).map((p) => p.id);
      check(`${tag} only the edited post changed`, JSON.stringify(changed) === JSON.stringify([targetId]), changed.join());
      // reopen: values kept
      await page.getByTestId('post-edit').nth(idx).click();
      check(`${tag} reopened post keeps its text`, (await page.getByTestId('post-field-headline').inputValue()) === 'Nog even blijven liggen.' && (await page.getByTestId('post-position-top_right').getAttribute('aria-pressed')) === 'true');
      await page.keyboard.press('Escape');
      // delete one post
      await page.getByTestId('post-delete').first().click();
      await page.waitForTimeout(300);
      check(`${tag} delete post`, (await rowIds(page)).length === 5);
      // cover: the first photo by default, Admin picks another photo slide (circular preview), slide order unchanged
      const orderBeforeCover = await rowIds(page);
      check(`${tag} cover preview shows the first photo by default`, (await page.getByTestId('theme-cover-preview').locator('img').getAttribute('src')) === st.posts.find((p) => p.id === orderBeforeCover[0]).photo_url);
      await page.getByTestId('theme-cover-option').nth(1).click();
      await page.waitForTimeout(400);
      const coverPatch = st.writes.filter((w) => w.m === 'PATCH' && w.body?.cover_post_id).at(-1);
      check(`${tag} choose another photo as cover`, coverPatch && coverPatch.body.cover_post_id === orderBeforeCover[1] && (await page.getByTestId('theme-cover-preview').locator('img').getAttribute('src')) === st.posts.find((p) => p.id === orderBeforeCover[1]).photo_url);
      check(`${tag} cover choice keeps the slide order`, JSON.stringify(await rowIds(page)) === JSON.stringify(orderBeforeCover));
      // video slide: the Gift's video is selectable next to its photos
      await page.locator('[data-testid="theme-gift-result"][data-gift-id="g1"]').click();
      await page.getByTestId('theme-video').click();
      check(`${tag} video counts on the add button "${c.add1}"`, (await page.getByTestId('theme-add-button').innerText()).trim() === c.add1);
      await page.getByTestId('theme-add-button').click();
      await page.waitForTimeout(400);
      const vAdd = st.writes.filter((w) => w.p.endsWith('/posts') && w.m === 'POST').at(-1);
      check(`${tag} video becomes a slide`, vAdd?.body?.video_url === VIDEO_URL && await page.getByTestId('post-row-video').count() === 1);
      // collection Gifts: seeded with the slides' Gifts, Admin reorders and saves
      check(`${tag} collection seeded with the slide Gifts`, await page.getByTestId('collection-row').count() === 4);
      await page.getByTestId('collection-down').first().click();
      await page.getByTestId('collection-save').click();
      await page.waitForTimeout(400);
      const gPut = st.writes.filter((w) => w.p.endsWith('/gifts') && w.m === 'PUT').at(-1);
      check(`${tag} collection order saved`, gPut && gPut.body.gift_ids.length === 4 && gPut.body.gift_ids[0] === 'g2' && gPut.body.gift_ids[1] === 'g1', JSON.stringify(gPut?.body));
      // public URL + Reset now (manual, shows last reset and type)
      check(`${tag} public collection URL`, (await page.getByTestId('theme-public-url').innerText()).endsWith('/collections/ontbijt-op-bed'));
      check(`${tag} reset type after content updates`, /Content update|Inhoudsupdate/.test(await page.getByTestId('theme-reset-type').innerText()));
      await page.getByTestId('theme-reset').click();
      await page.getByTestId('theme-reset-confirm').click();
      await page.waitForTimeout(400);
      check(`${tag} Reset now`, st.writes.some((w) => w.m === 'POST' && w.p.endsWith('/reset')) && (await page.getByTestId('theme-reset-type').innerText()) === c.manual && !/Never|Nooit/.test(await page.getByTestId('theme-last-reset').innerText()));
      if (width === 1280) await page.screenshot({ path: `${SHOTS}/story-editor-${locale}.png`, fullPage: true });
      // unpublish + delete theme from the editor
      await page.getByTestId('theme-detail-publish').click();
      await page.waitForTimeout(300);
      check(`${tag} unpublish from the editor`, st.themes[0].published === false);
      await page.getByTestId('theme-detail-delete').click();
      await page.getByTestId('theme-detail-delete-confirm').click();
      await page.waitForURL('**/lg-admin/discover-themes', { timeout: 10000 }).catch(() => {});
      check(`${tag} delete theme returns to the list`, page.url().endsWith('/lg-admin/discover-themes') && st.themes.length === 0);
      check(`${tag} no horizontal scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      check(`${tag} no page errors`, errs.length === 0, errs.join(' | '));
    } catch (e) {
      check(`${tag} ${e.message.split('\n')[0]}`, false);
      await page.screenshot({ path: `${SHOTS}/error-${width}-${locale}.png`, fullPage: true }).catch(() => {});
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
