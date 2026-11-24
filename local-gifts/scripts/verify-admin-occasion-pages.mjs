// Give Home V15 Admin: occasion pages list / create / validation / edit (key fixed) / activate / reorder / link + order + unlink Gifts /
// hidden reasons / image upload. Admin production build; every API call is mocked inside the browser (stateful), nothing live.
//   ADMIN=http://localhost:3482 node scripts/verify-admin-occasion-pages.mjs     (ENGINE=firefox supported)
import { mkdirSync, writeFileSync } from 'node:fs';
import { engine, ENGINE } from './lib/deviceEnv.mjs';

const ADMIN = process.env.ADMIN || 'http://localhost:3482';
const SHOTS = process.env.SHOTS || `/tmp/admin-occasion-shots-${ENGINE}`;
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };
const PNG = '/tmp/occ-upload-test.png';
writeFileSync(PNG, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));

const row = (id, key, nl, en, order, extra = {}) => ({ id, key, title_nl: `${nl}cadeaus`, title_en: `${en} gifts`, tile_label_nl: nl, tile_label_en: en, banner_title_nl: nl, banner_title_en: en, banner_text_nl: null, banner_text_en: null, countdown_rule: null, tile_image_url: '/give-home/occ-christmas.jpg', banner_image_url: null, active: true, display_order: order, ...extra });
const GIFTS = {
  g1: { gift_id: 'g1', title_nl: 'Diner voor twee', business_name: 'Bistro Noor', type: 'offer', hidden_reason: null },
  g2: { gift_id: 'g2', title_nl: 'Bloemenboeket', business_name: 'Bloemist', type: 'offer', hidden_reason: 'draft' },
  g3: { gift_id: 'g3', title_nl: 'High tea', business_name: 'Theehuis', type: 'offer', hidden_reason: null },
};

function freshState() {
  return {
    rows: [row('o1', 'kerst', 'Kerst', 'Christmas', 10, { countdown_rule: 'annual:12-25' }), row('o2', 'verjaardag', 'Verjaardag', 'Birthday', 20), row('o3', 'bedankje', 'Bedankje', 'Thank you', 30)],
    links: { o1: [], o2: ['g2', 'g1'], o3: [] },
    writes: [],
  };
}

const browser = await engine.launch();
async function open(state, width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript(() => { localStorage.setItem('admin_token', 'test-token'); localStorage.setItem('lg_admin_locale', 'en'); });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    const cors = { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': req.headers()['access-control-request-headers'] || '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const p = url.pathname; const m = req.method();
    if (m !== 'GET') state.writes.push({ m, p, body: p.endsWith('upload-image') ? 'file' : req.postDataJSON?.() ?? null });
    if (p === '/api/admin/me') return json({ id: 'a1', email: 'admin@test.invalid', role: 'admin', permissions: 'all', scope: 'lg' });
    const detail = (id) => ({ ...state.rows.find((r) => r.id === id), gifts: (state.links[id] ?? []).map((g, i) => ({ ...GIFTS[g], sort_order: (i + 1) * 10 })) });
    if (p === '/api/admin/give/occasion-pages' && m === 'GET') return json({ available: true, occasions: [...state.rows].sort((a, b) => a.display_order - b.display_order).map((r) => ({ ...r, linked_gift_count: (state.links[r.id] ?? []).length, countdown_days: r.countdown_rule ? 37 : null })) });
    if (p === '/api/admin/give/occasion-pages' && m === 'POST') {
      const b = req.postDataJSON();
      if (state.rows.some((r) => r.key === b.key)) return json({ error: 'validation_failed', message: 'This key is already used.', fields: { key: 'duplicate_key' } }, 409);
      const r = { ...b, id: `o${state.rows.length + 1}`, display_order: 40 };
      state.rows.push(r); state.links[r.id] = [];
      await new Promise((res) => setTimeout(res, 300));
      return json(r, 201);
    }
    if (p === '/api/admin/give/occasion-pages/gift-search') return json({ gifts: [{ id: 'g3', title_nl: 'High tea', business_name: 'Theehuis', status: 'published', type: 'offer' }, { id: 'g1', title_nl: 'Diner voor twee', business_name: 'Bistro Noor', status: 'published', type: 'offer' }] });
    if (p === '/api/admin/give/occasion-pages/upload-image') return json({ url: 'https://example.supabase.co/storage/v1/object/public/location-images/categories/x.png' });
    let mm = p.match(/^\/api\/admin\/give\/occasion-pages\/(o\d+)\/gifts$/);
    if (mm && m === 'PUT') { state.links[mm[1]] = req.postDataJSON().gift_ids; return json(detail(mm[1])); }
    mm = p.match(/^\/api\/admin\/give\/occasion-pages\/(o\d+)$/);
    if (mm && m === 'GET') return json(detail(mm[1]));
    if (mm && m === 'PATCH') {
      const r = state.rows.find((x) => x.id === mm[1]); const b = req.postDataJSON();
      if (b.key !== undefined) return json({ error: 'validation_failed', fields: { key: 'key_immutable' } }, 400);
      Object.assign(r, b); return json(r);
    }
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}

for (const base of ['/lg-admin', '/admin']) {
  const state = freshState();
  const { ctx, page, errs } = await open(state);
  const tag = base;
  await page.goto(`${ADMIN}${base}/occasion-pages`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.getByTestId('occasion-list').waitFor({ timeout: 30000 }).catch(() => {});
  ok(await page.locator('[data-testid^=occasion-row-]').count() === 3, `${tag} lists 3 occasions`);
  ok((await page.getByTestId('occasion-row-kerst').innerText()).includes('annual:12-25'), `${tag} Christmas shows its countdown rule`);
  ok((await page.getByTestId('occasion-row-verjaardag').innerText()).includes('2 linked Gifts'), `${tag} linked Gift count`);
  if (base === '/lg-admin') ok(await page.locator('nav a[href="/lg-admin/occasion-pages"]').count() >= 1, `${tag} sidebar link "Occasion pages"`);
  await page.screenshot({ path: `${SHOTS}/list${base.replace('/', '-')}.png`, fullPage: true });

  // create: validation first
  await page.getByTestId('occasion-new').click();
  await page.getByTestId('occasion-form').waitFor();
  await page.getByTestId('occasion-field-key').fill('Moeder Dag');
  await page.getByTestId('occasion-save').click();
  ok(await page.getByTestId('occasion-error-key').count() === 1 && await page.getByTestId('occasion-error-title_nl').count() === 1 && await page.getByTestId('occasion-error-tile_image_url').count() === 1, `${tag} create blocks invalid key + missing required fields + missing tile image`);
  ok(state.writes.filter((w) => w.m === 'POST' && w.p.endsWith('/occasion-pages')).length === 0, `${tag} nothing sent while invalid`);
  // duplicate key -> server error inline
  await page.getByTestId('occasion-field-key').fill('kerst');
  for (const [f, v] of [['title_nl', 'Moederdagcadeaus'], ['title_en', "Mother's Day gifts"], ['tile_label_nl', 'Moederdag'], ['tile_label_en', "Mother's Day"]]) await page.getByTestId(`occasion-field-${f}`).fill(v);
  await page.getByTestId('occasion-tile-file').setInputFiles(PNG);
  await page.waitForFunction(() => document.querySelector('[data-testid=occasion-tile-url]')?.value.startsWith('https://'), null, { timeout: 5000 }).catch(() => {});
  ok((await page.getByTestId('occasion-tile-url').inputValue()).startsWith('https://'), `${tag} tile image upload fills the URL`);
  await page.getByTestId('occasion-save').click();
  await page.getByTestId('occasion-error-key').waitFor({ timeout: 5000 }).catch(() => {});
  ok((await page.getByTestId('occasion-error-key').innerText().catch(() => '')).includes('already used'), `${tag} duplicate key shown inline from the server`);
  await page.getByTestId('occasion-field-key').fill('moederdag');
  await page.getByTestId('occasion-save').click();
  await page.getByTestId('occasion-row-moederdag').waitFor({ timeout: 5000 }).catch(() => {});
  ok(await page.getByTestId('occasion-row-moederdag').count() === 1 && await page.getByTestId('occasion-form').count() === 0, `${tag} created after server confirmation`);
  const post = state.writes.find((w) => w.m === 'POST' && w.p.endsWith('/occasion-pages') && w.body.key === 'moederdag');
  ok(post?.body.active === false && post.body.countdown_rule === null && post.body.tile_image_url.startsWith('https://'), `${tag} create body ${JSON.stringify(post?.body)}`);
  ok((await page.getByTestId('occasion-row-moederdag').getByTestId('occasion-status').innerText()) === 'Inactive', `${tag} new occasion starts inactive`);

  // edit: key disabled, rule validation
  await page.getByTestId('occasion-row-verjaardag').getByTestId('occasion-edit').click();
  await page.getByTestId('occasion-form').waitFor();
  ok(await page.getByTestId('occasion-field-key').isDisabled(), `${tag} key is read-only when editing`);
  await page.getByTestId('occasion-field-countdown_rule').fill('12-25');
  await page.getByTestId('occasion-save').click();
  ok(await page.getByTestId('occasion-error-countdown_rule').count() === 1, `${tag} invalid countdown rule blocked`);
  await page.getByTestId('occasion-field-countdown_rule').fill('');
  await page.getByTestId('occasion-field-banner_text_nl').fill('Verras iemand met een cadeau dat echt past.');
  await page.getByTestId('occasion-save').click();
  await page.getByTestId('occasion-form').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  const patch = state.writes.filter((w) => w.m === 'PATCH' && w.p.endsWith('/o2')).at(-1);
  ok(patch && patch.body.key === undefined && patch.body.banner_text_nl === 'Verras iemand met een cadeau dat echt past.', `${tag} edit PATCH without key ${JSON.stringify(patch?.body)?.slice(0, 120)}`);

  // activate / deactivate + reorder
  await page.getByTestId('occasion-row-bedankje').getByTestId('occasion-toggle').click();
  await page.waitForTimeout(400);
  ok(state.writes.some((w) => w.m === 'PATCH' && w.p.endsWith('/o3') && w.body.active === false), `${tag} deactivate sends active=false`);
  ok((await page.getByTestId('occasion-row-bedankje').getByTestId('occasion-status').innerText()) === 'Inactive', `${tag} row shows Inactive after server confirm`);
  await page.getByTestId('occasion-row-verjaardag').getByTestId('occasion-up').click();
  await page.waitForTimeout(600);
  const order = await page.locator('[data-testid^=occasion-row-]').evaluateAll((els) => els.map((e) => e.dataset.testid.replace('occasion-row-', '')));
  ok(order[0] === 'verjaardag' && order[1] === 'kerst', `${tag} move up reorders ${order.join(',')}`);

  // Gifts: hidden reason, link, order, unlink, save
  await page.getByTestId('occasion-row-verjaardag').getByTestId('occasion-gifts-toggle').click();
  await page.getByTestId('occasion-gifts').waitFor({ timeout: 5000 }).catch(() => {});
  ok((await page.getByTestId('occasion-gift-hidden').innerText().catch(() => '')).includes('Draft'), `${tag} ineligible linked Gift shows its reason`);
  await page.getByTestId('occasion-gift-search').fill('tea');
  await page.getByTestId('occasion-gift-result').first().waitFor({ timeout: 5000 }).catch(() => {});
  ok(await page.getByTestId('occasion-gift-result').nth(1).isDisabled(), `${tag} already linked Gift cannot be linked twice`);
  await page.getByTestId('occasion-gift-result').first().click();
  ok(await page.getByTestId('occasion-gift-row').count() === 3, `${tag} linked a third Gift`);
  await page.getByTestId('occasion-gift-row').nth(2).getByRole('button', { name: 'Move up' }).click();
  await page.getByTestId('occasion-gift-row').first().getByTestId('occasion-gift-unlink').click();
  await page.getByTestId('occasion-gifts-save').click();
  await page.getByTestId('occasion-gifts-saved').waitFor({ timeout: 5000 }).catch(() => {});
  const put = state.writes.filter((w) => w.m === 'PUT').at(-1);
  ok(JSON.stringify(put?.body?.gift_ids) === JSON.stringify(['g3', 'g1']), `${tag} saved order ${JSON.stringify(put?.body?.gift_ids)}`);
  ok(await page.getByTestId('occasion-gifts-saved').count() === 1, `${tag} "Saved" only after server confirmation`);
  await page.screenshot({ path: `${SHOTS}/gifts${base.replace('/', '-')}.png`, fullPage: true });
  ok(errs.length === 0, `${tag} no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
// Migration 229 not applied yet
{
  const state = freshState();
  const { ctx, page } = await open(state);
  await ctx.route('**/api/admin/give/occasion-pages', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': r.request().headers().origin || '*', 'access-control-allow-credentials': 'true' }, body: JSON.stringify({ available: false, occasions: [] }) }));
  await page.goto(`${ADMIN}/lg-admin/occasion-pages`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.getByTestId('occasion-unavailable').waitFor({ timeout: 20000 }).catch(() => {});
  ok(await page.getByTestId('occasion-unavailable').count() === 1, 'migration not applied: clear notice, no crash');
  await ctx.close();
}
// NL admin language
{
  const state = freshState();
  const { ctx, page } = await open(state);
  await ctx.addInitScript(() => localStorage.setItem('lg_admin_locale', 'nl'));
  await page.goto(`${ADMIN}/lg-admin/occasion-pages`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.getByTestId('occasion-list').waitFor({ timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(500);
  const body = await page.locator('body').innerText();
  ok(body.includes("Gelegenheidspagina's") && body.includes('Nieuwe gelegenheid'), 'NL admin labels');
  await page.screenshot({ path: `${SHOTS}/list-nl.png` });
  await ctx.close();
}
await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
