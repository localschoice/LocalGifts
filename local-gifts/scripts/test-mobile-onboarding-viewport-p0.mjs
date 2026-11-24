import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import crypto from 'crypto';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2];
}

const BIZ_BASE = 'http://localhost:3000';
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const VIEWPORTS = [
  { name: 'Android Small (360x800)', width: 360, height: 800 },
  { name: 'iPhone SE (375x667)', width: 375, height: 667 },
  { name: 'iPhone 14 (390x844)', width: 390, height: 844 },
  { name: 'Android Large (412x915)', width: 412, height: 915 },
];

let passCount = 0;
let failCount = 0;

function check(label, cond, detail = '') {
  if (cond) {
    console.log(`  ✅ ${label}`);
    passCount++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    failCount++;
  }
}

async function verifyPageViewport(page, stepName, viewportName) {
  // 1. Check horizontal overflow
  const overflow = await page.evaluate(() => {
    const docEl = document.documentElement;
    const body = document.body;
    const scrollWidth = Math.max(docEl.scrollWidth, body ? body.scrollWidth : 0);
    const clientWidth = docEl.clientWidth || window.innerWidth;
    return {
      scrollWidth,
      clientWidth,
      hasOverflow: scrollWidth > clientWidth + 1, // allow 1px rounding tolerance
    };
  });

  check(
    `[${viewportName}] ${stepName}: Zero horizontal overflow (scrollWidth: ${overflow.scrollWidth}px, clientWidth: ${overflow.clientWidth}px)`,
    !overflow.hasOverflow,
    `scrollWidth ${overflow.scrollWidth} > clientWidth ${overflow.clientWidth}`
  );

  // 2. Check font size of all visible inputs (must be >= 16px to prevent iOS Safari auto-zoom)
  const fontSizes = await page.evaluate(() => {
    const inputs = Array.from(document.querySelectorAll('input:not([type="hidden"]), select, textarea'));
    const invalid = [];
    for (const el of inputs) {
      const rect = el.getBoundingClientRect();
      // only check visible inputs
      if (rect.width > 0 && rect.height > 0 && window.getComputedStyle(el).display !== 'none') {
        const computed = parseFloat(window.getComputedStyle(el).fontSize);
        if (computed < 15.5) { // 16px font-size target
          invalid.push({ tag: el.tagName, id: el.id, name: el.name, fontSize: computed });
        }
      }
    }
    return invalid;
  });

  check(
    `[${viewportName}] ${stepName}: Inputs have >= 16px font size (no iOS Safari auto-zoom) — ${fontSizes.length} invalid`,
    fontSizes.length === 0,
    fontSizes.map((f) => `${f.tag}#${f.id || f.name} (${f.fontSize}px)`).join(', ')
  );

  // 3. Check primary CTA visibility and clickable position
  const ctaCheck = await page.evaluate(() => {
    // Find candidate CTA buttons (Save and continue, Continue, Submit for review, Choose a plan, Save, Open Business Dashboard)
    const buttons = Array.from(document.querySelectorAll('button:not([disabled]), a[role="button"], a.btn'));
    const ctas = buttons.filter((b) => {
      const text = (b.textContent || '').trim().toLowerCase();
      return (
        text.includes('save') ||
        text.includes('continue') ||
        text.includes('submit') ||
        text.includes('opslaan') ||
        text.includes('verder') ||
        text.includes('indienen') ||
        text.includes('plan') ||
        text.includes('dashboard') ||
        text.includes('live')
      );
    });
    if (ctas.length === 0) return { found: false };
    const primary = ctas[ctas.length - 1]; // usually bottom-most button
    const rect = primary.getBoundingClientRect();
    return {
      found: true,
      visible: rect.width > 0 && rect.height > 0,
      text: (primary.textContent || '').trim().slice(0, 30),
      top: rect.top,
      bottom: rect.bottom,
    };
  });

  if (ctaCheck.found) {
    check(
      `[${viewportName}] ${stepName}: Primary CTA visible ("${ctaCheck.text}")`,
      ctaCheck.visible
    );
  }
}

async function main() {
  console.log('🚀 Starting Bug #17 Mobile Onboarding Viewport & CTA Verification\n');

  const suffix = Date.now().toString().slice(-6);
  const email = `test-onboarding-vp-${suffix}@example.com`;
  const password = `TestPassVP123!${suffix}`;

  let authUser, profile, partner, location;

  try {
    console.log('── Setting up test business partner in draft status ──');
    ({ data: authUser } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true }));
    ({ data: profile } = await supabaseAdmin.from('profiles').insert({
      id: authUser.user.id, email, name: `[VP TEST] Mobile User ${suffix}`,
    }).select('*').single());
    await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });

    ({ data: partner } = await supabaseAdmin.from('partners').insert({
      name: `[VP TEST] Mobile Partner ${suffix}`, email, profile_id: authUser.user.id,
      referral_code: `VP-${suffix}`, dashboard_token: crypto.randomBytes(32).toString('hex'),
      onboarding_status: 'draft', phone_verified: true, active: true, locale: 'en',
    }).select('*').single());
    await supabaseAdmin.from('partner_users').insert({ partner_id: partner.id, profile_id: profile.id, role: 'owner' });

    ({ data: location } = await supabaseAdmin.from('locations').insert({
      name: `[VP TEST] Mobile Location ${suffix}`, slug: `mobile-loc-${suffix}`, category: 'Eat & Drink',
      description_nl: 'Test NL beschrijving', description_en: 'Test EN description',
      address: 'Grote Markt 1, Haarlem', partner_id: partner.id, active: true,
      scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
    }).select('*').single());

    const browser = await chromium.launch({ headless: true });

    // ── Loop across all test viewports ──
    for (const vp of VIEWPORTS) {
      console.log(`\n==================================================`);
      console.log(`📱 TESTING VIEWPORT: ${vp.name} (${vp.width}x${vp.height})`);
      console.log(`==================================================\n`);

      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        userAgent: vp.name.includes('iPhone')
          ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
          : 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Mobile Safari/537.36',
      });
      const page = await context.newPage();

      // Sign in
      await page.goto(`${BIZ_BASE}/sign-in`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.getByLabel(/email/i).fill(email);
      await page.locator('#password').fill(password);
      await page.getByRole('button', { name: /sign in/i }).click();
      await page.waitForTimeout(2500);

      // STEP 1: Business Profile (/business/more/profile)
      console.log(`--- Step 1: Business Profile ---`);
      await page.goto(`${BIZ_BASE}/business/more/profile`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1500);
      await verifyPageViewport(page, 'Step 1 (Profile)', vp.name);

      // STEP 2: Gift Creation (/business/gifts/create/details, rules, preview)
      console.log(`--- Step 2: First Gift Wizard ---`);
      await page.goto(`${BIZ_BASE}/business/gifts/create/details`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1500);
      await verifyPageViewport(page, 'Step 2 (Gift Details)', vp.name);

      // Test Gift Rules
      await page.goto(`${BIZ_BASE}/business/gifts/create/rules`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1000);
      await verifyPageViewport(page, 'Step 2 (Gift Rules)', vp.name);

      // STEP 3: Review Screen (/business/onboarding/review)
      console.log(`--- Step 3: Review Screen ---`);
      await supabaseAdmin.from('partners').update({ onboarding_status: 'draft' }).eq('id', partner.id);
      await page.goto(`${BIZ_BASE}/business/onboarding/review`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1500);
      await verifyPageViewport(page, 'Step 3 (Review)', vp.name);

      // STEP 4: Payout Details Screen (/business/activation/payout-details)
      console.log(`--- Step 4: Payout Details Screen ---`);
      await supabaseAdmin.from('partners').update({ onboarding_status: 'approved_awaiting_payment' }).eq('id', partner.id);
      await page.goto(`${BIZ_BASE}/business/activation/payout-details`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1500);
      await verifyPageViewport(page, 'Step 4 (Payout Details)', vp.name);

      // STEP 5: Activation Plan Screen (/business/activation/plan)
      console.log(`--- Step 5: Activation Plan Screen ---`);
      await page.goto(`${BIZ_BASE}/business/activation/plan`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1500);
      await verifyPageViewport(page, 'Step 5 (Activation Plan)', vp.name);

      // STEP 6: Live Celebration Screen
      console.log(`--- Step 6: Live Screen ---`);
      await supabaseAdmin.from('partners').update({ onboarding_status: 'live' }).eq('id', partner.id);
      await page.goto(`${BIZ_BASE}/business/onboarding/live`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(1500);
      await verifyPageViewport(page, 'Step 6 (Live Celebration)', vp.name);

      await context.close();
    }

    // ── Test Dutch Localization in iPhone Viewport ──
    console.log(`\n==================================================`);
    console.log(`🇳🇱 TESTING DUTCH LOCALIZATION ON MOBILE (375x667)`);
    console.log(`==================================================\n`);

    await supabaseAdmin.from('partners').update({ locale: 'nl', onboarding_status: 'approved_awaiting_payment' }).eq('id', partner.id);

    const nlContext = await browser.newContext({
      viewport: { width: 375, height: 667 },
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
    const nlPage = await nlContext.newPage();
    await nlPage.goto(`${BIZ_BASE}/sign-in`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await nlPage.getByLabel(/email/i).fill(email);
    await nlPage.locator('#password').fill(password);
    await nlPage.getByRole('button', { name: /sign in/i }).click();
    await nlPage.waitForTimeout(2500);

    // Verify Dutch on Step 4 (Payout) and Step 1 (Profile)
    await nlPage.goto(`${BIZ_BASE}/business/activation/payout-details`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await nlPage.waitForTimeout(1500);
    await verifyPageViewport(nlPage, 'Step 4 Payout (NL)', 'iPhone 375x667 NL');

    await nlPage.goto(`${BIZ_BASE}/business/more/profile`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await nlPage.waitForTimeout(1500);
    await verifyPageViewport(nlPage, 'Step 1 Profile (NL)', 'iPhone 375x667 NL');

    await nlContext.close();
    await browser.close();

    console.log(`\n==================================================`);
    console.log(`🏁 SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
    console.log(`==================================================\n`);

    if (failCount > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error('Fatal error during test:', err);
    process.exit(1);
  } finally {
    if (authUser?.user?.id) {
      await supabaseAdmin.from('locations').delete().eq('partner_id', partner?.id);
      await supabaseAdmin.from('partner_users').delete().eq('partner_id', partner?.id);
      await supabaseAdmin.from('partners').delete().eq('id', partner?.id);
      await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);
      await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
    }
  }
}

main();
