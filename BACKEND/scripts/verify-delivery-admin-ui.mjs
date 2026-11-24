/**
 * scripts/verify-delivery-admin-ui.mjs - LocalGifts 1.0 section 14 (Delivery management) in a real browser: the LG Admin "Deliveries" tab and
 * the delivery status + schedule history in a gift's detail, against the real admin app (:3002), backend (:3001) and database.
 * Signs in with a real admin JWT in localStorage (`admin_token`). Read-only.
 *
 * Usage (from BACKEND/): node scripts/verify-delivery-admin-ui.mjs      Optional: DELIVERY_ADMIN_SHOTS_DIR=<dir> saves screenshots.
 */
import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { chromium } from '../../local-gifts/node_modules/playwright/index.mjs';
import supabaseAdmin from '../config/supabaseAdmin.js';

const BASE = 'http://localhost:3002';
const SHOTS = process.env.DELIVERY_ADMIN_SHOTS_DIR;
let pass = 0, fail = 0;
const check = (l, c, x) => { console.log(c ? '  PASS' : '  FAIL', l, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const shot = async (page, name, opts = {}) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png`, ...opts }); } };

const { data: admin } = await supabaseAdmin.from('admin_users').select('id, email').eq('email', 'admin@localgifts.com').single();
const token = jwt.sign({ sub: admin.id, email: admin.email, role: 'admin', scope: 'all' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1360, height: 950 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((t) => localStorage.setItem('admin_token', t), token);
  await page.goto(`${BASE}/admin/lg?tab=deliveries`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.locator('[data-testid="deliveries-tab"]').waitFor({ timeout: 60000 });

  console.log('\n== Deliveries tab ==');
  check('the Deliveries tab opens from ?tab=deliveries', (await page.locator('[data-testid="deliveries-tab"]').count()) === 1);
  for (const v of ['upcoming', 'overdue', 'failed', 'cancelled', 'recent']) check(`"${v}" view button is there`, (await page.locator(`[data-testid="deliveries-view-${v}"]`).count()) === 1);
  check('the buttons carry live counts', /·\s*\d+/.test(await page.locator('[data-testid="deliveries-view-upcoming"]').innerText()), await page.locator('[data-testid="deliveries-view-upcoming"]').innerText());

  await page.locator('[data-testid="deliveries-view-recent"]').click();
  await page.locator('[data-testid="delivery-row"]').first().waitFor({ timeout: 30000 });
  const rows = await page.locator('[data-testid="delivery-row"]').count();
  check('"Recent" lists real deliveries with a status badge each', rows > 0 && /Ready to share|Scheduled|Sending|Accepted|Delivery failed|Cancelled|Gift opened|Sent/.test(await page.locator('[data-testid="deliveries-tab"] table').innerText()), `rows=${rows}`);
  await shot(page, 'admin-deliveries', { fullPage: true });

  await page.locator('[data-testid="deliveries-view-cancelled"]').click();
  await page.locator('[data-testid="delivery-row"], [data-testid="deliveries-empty"]').first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  const cancelledRows = await page.locator('[data-testid="delivery-row"]').count();
  check('"Cancelled" lists cancelled deliveries (or says nothing is here)', cancelledRows > 0 || (await page.locator('[data-testid="deliveries-empty"]').count()) === 1);

  console.log('\n== Gift detail ==');
  await page.locator('[data-testid="deliveries-view-recent"]').click();
  await page.locator('[data-testid="delivery-row"]').first().waitFor({ timeout: 30000 });
  await page.locator('[data-testid="delivery-row"]').first().click();
  await page.locator('[data-testid="tab-delivery"], [role="tab"]').first().waitFor({ timeout: 30000 });
  const deliveryTab = page.getByRole('tab', { name: /Delivery/i }).first();
  await deliveryTab.click();
  await page.locator('[data-testid="tab-delivery"]').waitFor({ timeout: 20000 });
  const txt = await page.locator('[data-testid="tab-delivery"]').innerText();
  check('the delivery tab shows the Delivery status row', /Delivery status/.test(txt), txt.slice(0, 200));
  check('... and a "Schedule changes" history panel', /Schedule changes/.test(txt) && (await page.locator('[data-testid="schedule-history"]').count()) === 1);
  await shot(page, 'admin-delivery-detail');
  check('no uncaught page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  fail++;
  console.log('  ERROR', e.message.slice(0, 600));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
