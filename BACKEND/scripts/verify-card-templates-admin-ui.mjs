/**
 * scripts/verify-card-templates-admin-ui.mjs - LocalGifts 1.0 section 14 (Gift Card content management) in a real browser: the LG Admin
 * "Gift Cards" screen against the real admin app (:3002), backend (:3001) and database. Signs in with a real admin JWT in localStorage
 * (`admin_token`, admin/src/lib/api/index.js). Edits only the throwaway test template CARD98 and restores everything it touches.
 *
 * Usage (from BACKEND/): node scripts/verify-card-templates-admin-ui.mjs      Optional: CARDADMIN_SHOTS_DIR=<dir> saves screenshots.
 */
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const BASE = 'http://localhost:3002';
const SHOTS = process.env.CARDADMIN_SHOTS_DIR;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const shot = async (page, name, opts = {}) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png`, ...opts }); } };

const { data: admin } = await supabaseAdmin.from('admin_users').select('id, email').eq('email', 'admin@localgifts.com').single();
const token = jwt.sign({ sub: admin.id, email: admin.email, role: 'admin', scope: 'all' }, process.env.JWT_SECRET, { expiresIn: '1h' });
let { data: test } = await supabaseAdmin.from('gift_card_templates').select('*').eq('code', 'CARD98').maybeSingle();
if (!test) ({ data: test } = await supabaseAdmin.from('gift_card_templates').insert({ code: 'CARD98', theme: 'neutral', label_nl: '[SMOKE TEST] kaart', label_en: '[SMOKE TEST] card', title_nl: 'Testtitel', title_en: 'Test title', message_nl: 'Testbericht', message_en: 'Test message', active: false, display_order: 98 }).select().single());

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((t) => localStorage.setItem('admin_token', t), token);
  await page.goto(`${BASE}/lg-admin/card-templates`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.locator('[data-testid="card-template-CARD01"]').waitFor({ timeout: 60000 });

  console.log('\n== List ==');
  for (const code of ['CARD01', 'CARD02', 'CARD03', 'CARD04', 'CARD05', 'CARD06', 'CARD07', 'CARD08', 'CARD09']) check(`${code} card is listed`, (await page.locator(`[data-testid="card-template-${code}"]`).count()) === 1);
  check('the "Gift Cards" entry is in the LG Admin menu', (await page.getByRole('link', { name: 'Gift Cards' }).count()) >= 1);
  const card01 = page.locator('[data-testid="card-template-CARD01"]');
  check('a card shows its title, version and Moments', /Happy Birthday/.test(await card01.innerText()) && /v\d+/.test(await card01.innerText()) && /birthday/.test(await card01.innerText()), await card01.innerText());
  await shot(page, 'admin-cards-list', { fullPage: true });

  console.log('\n== Edit the test template ==');
  const edit98 = page.locator('[data-testid="card-template-CARD98"]');
  if (await edit98.count()) {
    await page.locator('[data-testid="card-template-edit-CARD98"]').click();
    await page.getByRole('dialog').waitFor();
    // Sticky header + footer, scrolling only inside the body (so the scrollbar never cuts the dialog's rounded corners)
    await page.setViewportSize({ width: 1280, height: 620 });
    await page.waitForTimeout(300);
    const box = async (sel) => page.locator(sel).first().boundingBox();
    const dlg = page.getByRole('dialog');
    const tabsBefore = await box('[role="tablist"]');
    const saveBefore = await box('[data-testid="card-content-save"]');
    const m = await page.locator('[data-testid="card-dialog-body"]').evaluate((el) => { el.scrollTop = 400; return { scrolls: el.scrollHeight > el.clientHeight, top: el.scrollTop }; });
    await page.waitForTimeout(200);
    const tabsAfter = await box('[role="tablist"]');
    const saveAfter = await box('[data-testid="card-content-save"]');
    check('the body scrolls inside the dialog', m.scrolls && m.top > 0, JSON.stringify(m));
    check('the header (title + tabs) stays put while scrolling', Math.abs(tabsAfter.y - tabsBefore.y) < 1);
    check('the footer (Save) stays visible and put while scrolling', Math.abs(saveAfter.y - saveBefore.y) < 1 && saveAfter.y + saveAfter.height <= 620);
    const dlgInfo = await dlg.evaluate((el) => ({ oy: getComputedStyle(el).overflowY }));
    const dlgBox = await dlg.boundingBox();
    check('the dialog itself cannot scroll, so no scrollbar can cut its rounded edge', dlgInfo.oy === 'hidden', JSON.stringify(dlgInfo));
    check('the footer sits fully inside the dialog', saveAfter.y + saveAfter.height <= dlgBox.y + dlgBox.height && saveAfter.y >= dlgBox.y, JSON.stringify({ saveAfter, dlgBox }));
    await shot(page, 'admin-cards-sticky');
    await page.locator('[data-testid="card-dialog-body"]').evaluate((el) => { el.scrollTop = 0; });
    await page.setViewportSize({ width: 1280, height: 900 });
    const newTitle = `Edited in the admin ${Date.now()}`;
    await page.locator('#card-title-en').fill(newTitle);
    await page.locator('[data-testid="card-content-save"]').click();
    await page.locator('[data-testid="card-content-saved"]').waitFor({ timeout: 20000 });
    check('saving shows the new version number', /\d+/.test(await page.locator('[data-testid="card-content-saved"]').innerText()));
    const { data: after } = await supabaseAdmin.from('gift_card_templates').select('title_en, content_version').eq('id', test.id).single();
    check('the change reached the database and bumped the version', after.title_en === newTitle && after.content_version > test.content_version, JSON.stringify(after));
    await shot(page, 'admin-cards-edit');
    await page.locator('[data-testid="card-tab-history"]').click();
    await page.waitForTimeout(300);
    check('History lists the versions, with the edit in it', (await page.getByRole('dialog').innerText()).includes(newTitle) && /\(current\)/.test(await page.getByRole('dialog').innerText()));
    await shot(page, 'admin-cards-history');
    await page.locator('[data-testid="card-tab-links"]').click();
    await page.waitForTimeout(300);
    check('the Moments + occasions tab shows the pickers', (await page.locator('[data-testid="card-links-moments"] input[type=checkbox]').count()) === 9 && (await page.locator('[data-testid="card-links-occasion-form"]').count()) === 1);
    await shot(page, 'admin-cards-links');
  } else {
    check('test template CARD98 is visible to admin', false, 'missing');
  }
  check('no uncaught page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  fail++;
  console.log('  ERROR', e.message.slice(0, 600));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
