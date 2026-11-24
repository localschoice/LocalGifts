// Admin cleanup (client review 2023-10-26, T1) - the unified Taxonomy page.
// Needs admin on :3002 and backend on :3001. It CREATES temporary taxonomy rows ([TEST] ...) through the real
// endpoints, checks them end to end (including the public customer-app taxonomy), then deletes them again.
import 'dotenv/config';
import bcrypt from 'bcrypt';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const API = 'http://localhost:3001';
const ADMIN = 'http://localhost:3002';
const RUN = Date.now().toString(36);
const email = `taxcheck+${RUN}@example.com`;
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

await supabaseAdmin.from('admin_users').insert({ email, password_hash: await bcrypt.hash('TestAdminPass123!', 10) });
let browser, token;
const created = { category: null, prefs: [], occasion: null };
const call = async (method, path) => (await fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}` } }));
try {
  ({ token } = await (await fetch(`${API}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'TestAdminPass123!' }) })).json());
  const getJson = async (p) => (await call('GET', p)).json();
  const publicTax = async () => (await fetch(`${API}/api/lg/give/taxonomy`)).json();

  const apiCats = await getJson('/api/admin/main-categories');
  const apiLabels = await getJson('/api/admin/category-labels');
  const apiGive = await getJson('/api/admin/give/taxonomy');
  const apiOcc = apiGive.filter((i) => i.group === 'occasion');

  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript((t) => { localStorage.setItem('admin_token', t); localStorage.setItem('lg_admin_locale', 'en'); }, token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);

  // Impact endpoint
  const imp = await getJson(`/api/admin/taxonomy/impact?kind=category&id=${apiCats[0].id}`);
  ok(typeof imp.gifts_live === 'number' && typeof imp.subcategories_total === 'number', `impact endpoint answers (${imp.gifts_live} live Gifts, ${imp.subcategories_total} subcategories)`);
  ok((await call('GET', '/api/admin/taxonomy/impact?kind=nope&id=1')).status === 400, 'impact endpoint rejects a bad kind');

  // Page + nav
  await page.goto(`${ADMIN}/lg-admin/taxonomy`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('[data-testid=tax-row]').first().waitFor();
  const navLinks = await page.locator('aside nav a').allInnerTexts();
  ok(navLinks.includes('Taxonomy') && !navLinks.includes('Categories'), 'sidebar has "Taxonomy" (and no separate "Categories")');
  ok((await page.locator('[data-testid=tax-tab-categories]').innerText()).includes(`· ${apiCats.length}`), `Categories tab count = ${apiCats.length}`);
  ok((await page.locator('[data-testid=tax-tab-preferences]').innerText()).includes(`· ${apiLabels.length}`), `Preferences tab count = ${apiLabels.length}`);
  ok((await page.locator('[data-testid=tax-tab-occasions]').innerText()).includes(`· ${apiOcc.length}`), `Occasions tab count = ${apiOcc.length}`);
  ok(await page.locator('[data-testid=tax-row]').count() === apiCats.length, 'every category is listed');

  // Search
  await page.locator('[data-testid=tax-search]').fill('zzzz-no-such-thing');
  await page.waitForTimeout(600);
  ok(await page.locator('[data-testid=tax-row]').count() === 0, 'search with no match -> empty list');
  await page.locator('[data-testid=tax-search]').fill(apiCats[0].name.slice(0, 4));
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=tax-row]').length >= 1);
  ok(true, 'search finds a category by name');
  await page.locator('[data-testid=tax-search]').fill('');

  // ---- Create a category through the wizard
  const catEn = `[TEST] Cat ${RUN}`;
  await page.locator('[data-testid=tax-new]').click();
  await page.locator('[data-testid=taxonomy-wizard]').waitFor();
  await page.locator('[data-testid=tax-next]').click();
  ok((await page.locator('[data-testid=tax-error]').innerText()).includes('required'), 'empty form -> clear error, no next step');
  await page.locator('[data-testid=tax-name-en]').fill(catEn);
  await page.locator('[data-testid=tax-next]').click();
  ok((await page.locator('[data-testid=tax-error]').innerText()).includes('Dutch'), 'NL label is required too (EN only is refused)');
  await page.locator('[data-testid=tax-name-nl]').fill(`[TEST] Cat NL ${RUN}`);
  await page.locator('[data-testid=tax-next]').click();
  await page.locator('text=no Gifts use it yet').waitFor();
  ok(true, 'step 2 previews the new item and its impact');
  const versionBefore = (await publicTax()).taxonomyVersion;
  await page.locator('[data-testid=tax-save]').click();
  await page.locator('[data-testid=tax-saved]').waitFor();
  const savedText = await page.locator('[data-testid=tax-saved]').innerText();
  ok(/Key:/.test(savedText), `step 3 shows the new stable key (${savedText.match(/Key:\s*(\S+)/)?.[1]})`);
  await page.locator('[data-testid=taxonomy-wizard] button:has-text("Done")').click();

  const cats2 = await getJson('/api/admin/main-categories');
  const newCat = cats2.find((c) => c.name === catEn);
  created.category = newCat?.id;
  ok(!!newCat && newCat.name_nl === `[TEST] Cat NL ${RUN}` && newCat.is_active, 'category saved with both labels and active');
  const pub1 = await publicTax();
  ok(pub1.categories.some((c) => c.label_en === catEn || c.name === catEn || JSON.stringify(c).includes(catEn)), 'it appears in the PUBLIC customer taxonomy with no app deploy');
  ok(pub1.taxonomyVersion > versionBefore, `taxonomyVersion went up (${versionBefore} -> ${pub1.taxonomyVersion})`);

  // ---- Edit: rename keeps the key
  const keyBefore = newCat.slug;
  await page.locator('[data-testid=tax-search]').fill(catEn);
  // Safety: wait until the list is filtered down to ONLY the temporary category before touching Edit
  // (an earlier version clicked Edit on a still-unfiltered list and renamed a real category).
  await page.waitForFunction((n) => { const rows = document.querySelectorAll('[data-testid=tax-row]'); return rows.length === 1 && rows[0].innerText.includes(n); }, catEn);
  await page.locator('[data-testid=tax-edit]').first().click();
  await page.locator('[data-testid=tax-name-en]').fill(`${catEn} renamed`);
  await page.locator('[data-testid=tax-next]').click();
  await page.locator('[data-testid=tax-impact]').first().waitFor().catch(() => {});
  await page.locator('text=Currently used by').waitFor();
  ok(true, 'editing shows what currently uses the item');
  await page.locator('[data-testid=tax-save]').click();
  await page.locator('[data-testid=tax-saved]').waitFor();
  await page.locator('[data-testid=taxonomy-wizard] button:has-text("Done")').click();
  const renamed = (await getJson('/api/admin/main-categories')).find((c) => c.id === created.category);
  ok(renamed.name === `${catEn} renamed` && renamed.slug === keyBefore, `renamed, key unchanged (${keyBefore})`);

  // ---- Preference: must pick exactly one category
  await page.locator('[data-testid=tax-tab-preferences]').click();
  await page.waitForURL(/tab=preferences/);
  await page.locator('[data-testid=tax-new]').click();
  await page.locator('[data-testid=tax-name-en]').fill(`[TEST] Pref A ${RUN}`);
  await page.locator('[data-testid=tax-name-nl]').fill(`[TEST] Voorkeur A ${RUN}`);
  await page.locator('[data-testid=tax-next]').click();
  ok((await page.locator('[data-testid=tax-error]').innerText()).includes('category'), 'a preference without a category is refused');
  await page.locator('[data-testid=tax-category]').click();
  await page.locator(`[role=option]:has-text("${catEn} renamed")`).click();
  await page.locator('[data-testid=tax-next]').click();
  await page.locator('[data-testid=tax-save]').click();
  await page.locator('[data-testid=tax-saved]').waitFor();
  await page.locator('[data-testid=taxonomy-wizard] button:has-text("Done")').click();
  // second preference for the reorder test
  await page.locator('[data-testid=tax-new]').click();
  await page.locator('[data-testid=tax-name-en]').fill(`[TEST] Pref B ${RUN}`);
  await page.locator('[data-testid=tax-name-nl]').fill(`[TEST] Voorkeur B ${RUN}`);
  await page.locator('[data-testid=tax-category]').click();
  await page.locator(`[role=option]:has-text("${catEn} renamed")`).click();
  await page.locator('[data-testid=tax-next]').click();
  await page.locator('[data-testid=tax-save]').click();
  await page.locator('[data-testid=tax-saved]').waitFor();
  await page.locator('[data-testid=taxonomy-wizard] button:has-text("Done")').click();
  const labels2 = (await getJson('/api/admin/category-labels')).filter((l) => l.main_category_id === created.category);
  created.prefs = labels2.map((l) => l.id);
  ok(labels2.length === 2, 'both preferences saved under exactly that category');

  // reorder within the category filter
  await page.locator('[data-testid=tax-search]').fill('');
  await page.locator('[data-testid=tax-category-filter]').click();
  await page.locator(`[role=option]:has-text("${catEn} renamed")`).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=tax-row]').length === 2);
  const firstBefore = await page.locator('[data-testid=tax-row]').first().innerText();
  await page.locator('[data-testid=tax-row]').nth(1).locator('button[aria-label="Move up"]').click();
  await page.waitForFunction((t) => !document.querySelector('[data-testid=tax-row]')?.innerText.startsWith(t.slice(0, 20)), firstBefore);
  ok(true, 'Move up changes the order');

  // ---- Deactivate with confirmation + impact
  await page.locator('[data-testid=tax-tab-categories]').click();
  await page.waitForURL((u) => u.searchParams.get('tab') === 'categories');
  await page.locator('[data-testid=tax-search]').fill(`${catEn} renamed`);
  await page.waitForFunction((n) => { const rows = document.querySelectorAll('[data-testid=tax-row]'); return rows.length === 1 && rows[0].innerText.includes(n); }, `${catEn} renamed`);
  await page.locator('[data-testid=tax-toggle]').first().click();
  await page.locator('[data-testid=tax-deactivate]').waitFor();
  await page.locator('[data-testid=tax-deactivate] >> text=Currently used by').waitFor();
  ok(true, 'deactivating asks for confirmation and shows the impact first');
  await page.locator('[data-testid=tax-deactivate-confirm]').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=tax-status]')?.innerText === 'Inactive');
  const pub2 = await publicTax();
  ok(!JSON.stringify(pub2.categories).includes(catEn), 'deactivated -> gone from the customer taxonomy');
  ok((await getJson('/api/admin/main-categories')).some((c) => c.id === created.category), 'but nothing is deleted (it can be activated again)');
  ok(pub2.taxonomyVersion >= pub1.taxonomyVersion, 'taxonomyVersion keeps moving forward on deactivation');
  await page.locator('[data-testid=tax-toggle]').first().click();
  await page.waitForFunction(() => document.querySelector('[data-testid=tax-status]')?.innerText === 'Active');
  ok(true, 'Activate works again in one click');

  // ---- Occasion
  await page.locator('[data-testid=tax-tab-occasions]').click();
  await page.waitForURL(/tab=occasions/);
  await page.locator('[data-testid=tax-search]').fill('');
  await page.locator('[data-testid=tax-new]').click();
  await page.locator('[data-testid=tax-name-en]').fill(`[TEST] Occasion ${RUN}`);
  await page.locator('[data-testid=tax-name-nl]').fill(`[TEST] Gelegenheid ${RUN}`);
  await page.locator('[data-testid=tax-next]').click();
  ok((await page.locator('[data-testid=tax-error]').innerText()).includes('icon'), 'an occasion needs an icon');
  await page.locator('[data-testid=tax-icon]').click();
  await page.locator('[role=option]:has-text("gift")').first().click();
  await page.locator('[data-testid=tax-next]').click();
  await page.locator('[data-testid=tax-save]').click();
  await page.locator('[data-testid=tax-saved]').waitFor();
  await page.locator('[data-testid=taxonomy-wizard] button:has-text("Done")').click();
  const occ2 = (await getJson('/api/admin/give/taxonomy')).find((i) => i.group === 'occasion' && i.label_en === `[TEST] Occasion ${RUN}`);
  created.occasion = occ2?.id;
  ok(!!occ2 && /^[a-z0-9_]+$/.test(occ2.system_key), `occasion created with a stable key (${occ2?.system_key})`);
  ok(JSON.stringify((await publicTax()).occasions).includes(`[TEST] Occasion ${RUN}`), 'new occasion appears in the customer taxonomy');
  await page.screenshot({ path: process.env.SHOTS + '/admin-taxonomy.png' });

  // ---- Phone
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone: no horizontal scroll');
  await page.screenshot({ path: process.env.SHOTS + '/admin-taxonomy-phone.png' });
} finally {
  await browser?.close();
  // Remove every temporary row again (nothing references them).
  for (const id of created.prefs) await call('DELETE', `/api/admin/category-labels/${id}`);
  if (created.category) await call('DELETE', `/api/admin/main-categories/${created.category}`);
  if (created.occasion) await call('DELETE', `/api/admin/give/taxonomy/${created.occasion}`);
  const { data: left1 } = await supabaseAdmin.from('main_categories').select('id').ilike('name', `%[TEST] Cat ${RUN}%`);
  const { data: left2 } = await supabaseAdmin.from('give_taxonomy_items').select('id').ilike('label_en', `%${RUN}%`);
  console.log(`cleanup: ${left1?.length ?? 0} test categories and ${left2?.length ?? 0} test taxonomy rows left`);
  await supabaseAdmin.from('admin_users').delete().eq('email', email);
}
console.log(`${pass} pass, ${fail} fail`);
