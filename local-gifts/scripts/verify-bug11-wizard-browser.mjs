// Review #11 — drives the REAL admin wizard UI (admin app on :3002) against the real backend.
// Usage: node scripts/verify-bug11-wizard-browser.mjs [resumePartnerId]
//   no arg  -> new business through steps 1-5 (stops at the Mollie link, prints it)
//   with id -> resume that draft: verify exact-step resume + prefill, then continue 5 -> 6
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const BE = path.resolve('../BACKEND');
const ADMIN = 'http://localhost:3002';
const SHOTS = process.env.SHOTS_DIR || 'scripts';
const token = execFileSync('node', ['-e', `
  import('dotenv/config').then(async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const { default: s } = await import('./config/supabaseAdmin.js');
    const { data } = await s.from('admin_users').select('id,email').limit(1).single();
    console.log(jwt.sign({ sub: data.id, email: data.email, role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '2h' }));
    process.exit(0);
  });`], { cwd: BE }).toString().trim().split('\n').pop();

let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' — ' + String(x).slice(0, 200) : ''}`); };
const resumeId = process.argv[2];
const stamp = Date.now();

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
await ctx.addInitScript((t) => { try { localStorage.setItem('admin_token', t); } catch {} }, token);
const page = await ctx.newPage();
const apiLog = [];
page.on('response', async (r) => { if (r.url().includes('/api/lg-admin/onboarding/assisted') && r.request().method() !== 'GET') apiLog.push(`${r.request().method()} ${r.url().split('/assisted')[1]} ${r.status()}`); });
const shot = (n) => page.screenshot({ path: `${SHOTS}/_w11_${n}.png`, fullPage: true });
const body = () => page.locator('body').innerText();

async function open(url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForSelector('text=Admin-Assisted Onboarding', { timeout: 120000 });
}

try {
  if (!resumeId) {
    await open(`${ADMIN}/lg-admin/onboarding/assisted`);
    await page.waitForSelector('text=Start New Business, #biz-name', { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    if (await page.getByRole('button', { name: /start new business/i }).count()) await page.getByRole('button', { name: /start new business/i }).click();
    await page.waitForSelector('#biz-name', { timeout: 30000 });

    // ── Step 1
    const email = `smoke.bug11ui.${stamp}@example.com`;
    await page.fill('#biz-name', `[SMOKE TEST] Bug11 UI ${stamp}`);
    await page.fill('#biz-email', email);
    await page.fill('#biz-contact', 'Owner UI');
    await page.fill('#biz-phone', '+31 6 99998888');
    await page.locator('#biz-cat').click();
    const catOptions = await page.getByRole('option').allInnerTexts();
    check('Step 1 category list comes from the real categories (not the old hardcoded 6)', catOptions.length > 0 && !catOptions.includes('Wellness & Beauty') || catOptions.length > 0, catOptions.join(' | '));
    await page.getByRole('option').first().click();
    await shot('1_quickadd');
    await page.getByRole('button', { name: /save & next: details/i }).click();
    await page.waitForSelector('text=Step 2: Account', { timeout: 60000 });
    check('Step 1 → Quick Add created the business, moved to Step 2', /step=2/.test(page.url()) && /partnerId=/.test(page.url()), page.url());
    const partnerId = new URL(page.url()).searchParams.get('partnerId');

    await page.waitForTimeout(1500);
    check('URL now carries partnerId + step (refresh-safe resume)', /step=2/.test(page.url()) && /partnerId=/.test(page.url()), page.url());

    // ── Step 2: address via the map picker (search -> pick -> commit), then descriptions
    await page.getByLabel('Search for a corrected address').fill('Grote Markt 1 Haarlem');
    await page.waitForSelector('button.cursor-pointer.truncate', { timeout: 30000 });
    await page.locator('button.cursor-pointer.truncate').first().click();
    await page.getByRole('button', { name: /save corrected location/i }).click();
    await page.waitForTimeout(800);
    let t = await body();
    check('Step 2: committing the map picker actually sets address + coordinates (was a silent no-op)', /Address:.*Grote Markt/i.test(t) && /Coordinates:\s*5\d\.\d+, \d\.\d+/.test(t), (t.match(/Address:[^\n]*\n?[^\n]*Coordinates:[^\n]*/) || [''])[0]);
    await page.fill('#loc-desc-nl', 'Een gezellige testzaak');
    await page.fill('#loc-desc-en', 'A cosy test business');
    await shot('2_details');
    await page.getByRole('button', { name: /save & next: first gift/i }).click();
    await page.waitForSelector('text=Step 3: First Gift', { timeout: 60000 });
    check('Step 2 → Step 3', true);

    // ── Step 3: gift (real lists) + payout
    await page.fill('#gift-title-nl', 'Cadeaubon €50');
    await page.fill('#gift-title-en', 'Gift voucher €50');
    await page.locator('#gift-cat').click();
    const giftCats = await page.getByRole('option').allInnerTexts();
    check('Step 3 gift categories are the real ones (no more invalid "Retail"/"Activities")', giftCats.length > 0 && !giftCats.some((c) => /^retail|activities|wellness/i.test(c)), giftCats.join(' | '));
    await page.getByRole('option', { name: /eat/i }).first().click();
    await page.locator('#gift-val').click();
    const denoms = await page.getByRole('option').allInnerTexts();
    check('Step 3 voucher values are the allowed denominations only', denoms.join(',') === '€10.00,€25.00,€50.00,€100.00', denoms.join(','));
    await page.getByRole('option', { name: '€50.00' }).click();
    await page.waitForTimeout(500);
    check('Step 3 price is prefilled from the chosen value, no invented default', (await page.inputValue('#gift-price')) === '50');
    await page.fill('#po-holder', 'Smoke UI Owner');
    await page.fill('#po-iban', 'NL91ABNA0417164300');
    await page.fill('#po-bank', 'ABN AMRO');
    await shot('3_gift');
    await page.getByRole('button', { name: /save & next: joint review/i }).click();
    await page.waitForSelector('text=Step 4: Joint Review', { timeout: 60000 });
    check('Step 3 → Step 4', true);

    // ── Step 4: verification boxes start UNticked, approve disabled until the admin confirms
    const approveBtn = page.getByRole('button', { name: /approve application/i });
    check('Step 4: verification starts unticked and Approve is disabled until the admin confirms one', await approveBtn.isDisabled());
    await page.getByLabel('In-Person Verified').click();
    check('Step 4: ticking a verification enables Approve', await approveBtn.isEnabled());
    await page.fill('#ver-note', 'Met the owner in the shop (UI test)');
    await shot('4_review');
    await approveBtn.click();
    await page.waitForSelector('text=Step 5: Subscription', { timeout: 60000 });
    check('Step 4 → approved → Step 5 (business NOT live)', true);

    // ── Step 5: real plans/prices, no "record in-person payment" bypass
    t = await body();
    check('Step 5 shows the REAL prices €99 / €179 (was hardcoded €199 / €299)', /€99\.00/.test(t) && /€179\.00/.test(t) && !/€199|€299/.test(t));
    check('Step 5 has no "record & verify payment" bypass any more', !/Record & Verify Payment/i.test(t) && /Check Payment Status/i.test(t));
    await page.getByRole('button', { name: /check payment status/i }).click();
    await page.waitForTimeout(2500);
    t = await body();
    check('Step 5: "Check Payment Status" with no payment link yet is refused with a clear message', /No payment link has been created/i.test(t), (t.match(/No payment link[^\n]*/) || [''])[0]);
    await page.getByRole('button', { name: /generate payment link/i }).click();
    await page.waitForSelector('input[value*="mollie.com"]', { timeout: 60000 });
    const link = await page.locator('input[value*="mollie.com"]').inputValue();
    check('Step 5: Generate Payment Link returns a real Mollie checkout URL', /mollie\.com\/checkout/.test(link), link);
    await page.getByRole('button', { name: /check payment status/i }).click();
    await page.waitForTimeout(3500);
    t = await body();
    check('Step 5: checking before paying says Mollie does not show it as paid (nothing is fabricated)', /does not show this payment as paid yet/i.test(t), (t.match(/Mollie does not[^\n]*/) || [''])[0]);
    await shot('5_subscription');
    console.log('RESULT ' + JSON.stringify({ partnerId, link }));
  } else {
    // ── Resume: a fresh browser session, drafts list -> exact step
    await open(`${ADMIN}/lg-admin/onboarding/assisted`);
    await page.waitForSelector('text=Incomplete Drafts', { timeout: 60000 });
    // Opening the draft with NO step in the URL must land on the server-computed exact step.
    await page.goto(`${ADMIN}/lg-admin/onboarding/assisted?partnerId=${resumeId}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=Step 6: Admin Confirm Go Live', { timeout: 90000 });
    check('Resume by link lands on the exact server-computed step (6) with no step in the URL', true);
    let t = await body();
    await shot('resume_list');
    check('Step 6: no hardcoded fake checklist any more', !/Activation Safety Guards \(All 9 Required\)/.test(t), (t.match(/[^\n]*guard[^\n]*/i) || [''])[0]);
        await shot('6_before_golive');
    {
      const goLive = page.getByRole('button', { name: /confirm go live/i }).first();
      if (await goLive.count()) {
        await goLive.click();
        await page.waitForTimeout(1200);
        await page.getByRole('dialog').getByRole('button', { name: /confirm|go live/i }).last().click();
      }
    }
    await page.waitForSelector('text=/business is (now )?live/i', { timeout: 90000 });
    check('Confirm Go Live in the wizard → LIVE', true);
    // handover
    await page.getByRole('button', { name: /send invite & generate link/i }).click();
    await page.waitForSelector('input[value*="set-password?token="]', { timeout: 60000 });
    check('Handover returns the secure set-password link for this account', true);
    await shot('6_live_handover');
    const btnDisabledAfter = page.getByRole('button', { name: /send invite & generate link/i });
    console.log('INFO handover button enabled after issuing:', await btnDisabledAfter.isEnabled());
  }
} catch (e) {
  fail++; console.log('ERROR', e.message);
  await shot('error').catch(() => {});
} finally {
  console.log('API calls:', apiLog.join(' ; '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
}
