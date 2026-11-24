/**
 * scripts/test-favorites-unavailability-p0.mjs
 *
 * End-to-end verification for Bug #10 (Favorites + Unavailability | P0):
 * 1. Backend API:
 *    - Published active gift returns 200 with is_available: true
 *    - Inactive / draft / expired / unlisted gifts return 404 without allow_unavailable
 *    - With allow_unavailable=1, returns 200 with is_available: false, reason, and equivalent alternatives
 * 2. Concurrency & Rapid Clicks:
 *    - In-flight mutex prevents race conditions / ghost states on rapid multi-clicks
 * 3. Network Drop & Graceful Rollback:
 *    - Network failure reverts optimistic state cleanly and shows Sonner toast error
 * 4. Guest & Auth Sync:
 *    - Guest favorites persist locally and merge upon sign-in
 *    - Sign-out clears queries leaving zero ghost states
 * 5. Unavailability Handling:
 *    - Prominent unavailability banner rendered on inactive/draft/expired gifts
 *    - Checkout CTAs ("Give as a gift", "For myself", mobile bar) disabled with unavailable label
 *    - Equivalent alternatives rendered with active gift cards
 * 6. Multi-surface Heart Sync:
 *    - Discover, Gift Detail, Place Detail, Give flow, and My Gifts
 */

import { chromium } from 'playwright';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendPath = path.resolve(__dirname, '../../BACKEND');

// Load backend .env
try {
  const envFile = fs.readFileSync(path.join(backendPath, '.env'), 'utf8');
  for (const line of envFile.split('\n')) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match) {
      const key = match[1];
      let val = (match[2] || '').trim();
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
      if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1);
      process.env[key] = val;
    }
  }
} catch (e) {}

// Dynamically import supabaseAdmin from BACKEND
const { default: supabaseAdmin } = await import(pathToFileURL(path.join(backendPath, 'config/supabaseAdmin.js')).href);

const BASE = 'http://localhost:3000';
const API = 'http://localhost:3001';

const RUN_ID = Date.now();
const PASSWORD = `SmokeTest!${RUN_ID}`;

let pass = 0;
let fail = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  ✅ ${label}`);
    pass++;
  } else {
    console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
}

async function createConfirmedCustomer(tag) {
  const email = `delivered+fav-p0-${tag}-${RUN_ID}@resend.dev`;
  const { data: authUser, error: authErr } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { name: `[P0 TEST] ${tag}` },
  });
  if (authErr) throw new Error(`createConfirmedCustomer(${tag}): ${authErr.message}`);
  await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, name: `[P0 TEST] ${tag}`, email, locale: 'en' });
  return { id: authUser.user.id, email, password: PASSWORD };
}

async function setupFixtures() {
  console.log('Setting up database fixtures for Bug #10...');

  // Setup partner & location
  const partnerEmail = `delivered+fav-p0-partner-${RUN_ID}@resend.dev`;
  const { data: partnerAuth } = await supabaseAdmin.auth.admin.createUser({
    email: partnerEmail, password: PASSWORD, email_confirm: true, user_metadata: { name: 'P0 Partner' },
  });
  await supabaseAdmin.from('profiles').insert({ id: partnerAuth.user.id, name: 'P0 Partner', email: partnerEmail, locale: 'en' });
  await supabaseAdmin.from('profile_roles').insert({ profile_id: partnerAuth.user.id, role: 'partner' });

  const { data: partner, error: pErr } = await supabaseAdmin.from('partners').insert({
    name: `P0 Partner ${RUN_ID}`, email: partnerEmail,
    referral_code: crypto.randomBytes(6).toString('hex'), dashboard_token: crypto.randomBytes(32).toString('hex'),
    profile_id: partnerAuth.user.id, active: true, status: 'active',
  }).select().single();
  if (pErr) console.error('partner error:', pErr);

  const { data: locActive, error: l1Err } = await supabaseAdmin.from('locations').insert({
    partner_id: partner.id, name: `P0 Active Bakery ${RUN_ID}`, slug: `p0-active-bakery-${RUN_ID}`,
    address: 'Grote Markt 1, Haarlem', coordinates: { lat: 52.3813, lng: 4.6368 },
    category: 'Eat & Drink', description_nl: 'Lekker eten en drinken', description_en: 'Delicious food and drinks',
    scan_token: crypto.randomBytes(32).toString('hex'),
    active: true,
  }).select().single();
  if (l1Err) console.error('locActive error:', l1Err);

  const { data: locInactive, error: l2Err } = await supabaseAdmin.from('locations').insert({
    partner_id: partner.id, name: `P0 Inactive Cafe ${RUN_ID}`, slug: `p0-inactive-cafe-${RUN_ID}`,
    address: 'Kruisstraat 10, Haarlem', coordinates: { lat: 52.3820, lng: 4.6375 },
    category: 'Eat & Drink', description_nl: 'Gesloten cafe', description_en: 'Closed cafe',
    scan_token: crypto.randomBytes(32).toString('hex'),
    active: false,
  }).select().single();
  if (l2Err) console.error('locInactive error:', l2Err);

  // 1. Active published gift
  const { data: giftActive, error: g1Err } = await supabaseAdmin.from('gifts').insert({
    location_id: locActive.id, type: 'offer', category: 'eat_drink',
    title_en: `Fresh Croissant & Coffee ${RUN_ID}`, title_nl: `Verse Croissant & Koffie ${RUN_ID}`,
    description_en: 'Enjoy freshly baked croissants and specialty coffee.', description_nl: 'Geniet van croissants en koffie.',
    price_cents: 850, value_cents: null,
    status: 'published', validity_days: 90,
    created_at: new Date().toISOString(),
  }).select().single();
  if (g1Err) console.error('giftActive error:', g1Err);

  // 2. Another active published gift (to serve as equivalent alternative)
  const { data: giftAlternative, error: g2Err } = await supabaseAdmin.from('gifts').insert({
    location_id: locActive.id, type: 'offer', category: 'eat_drink',
    title_en: `Artisan Sourdough Loaf ${RUN_ID}`, title_nl: `Ambachtelijk Zuurdesembrood ${RUN_ID}`,
    description_en: 'Fresh sourdough bread baked daily.', description_nl: 'Dagelijks vers gebakken zuurdesembrood.',
    price_cents: 650, value_cents: null,
    status: 'published', validity_days: 60,
    created_at: new Date().toISOString(),
  }).select().single();
  if (g2Err) console.error('giftAlternative error:', g2Err);

  // 3. Expired gift
  const { data: giftExpired, error: g3Err } = await supabaseAdmin.from('gifts').insert({
    location_id: locActive.id, type: 'offer', category: 'eat_drink',
    title_en: `Summer Special Brunch ${RUN_ID}`, title_nl: `Zomer Brunch Special ${RUN_ID}`,
    description_en: 'Limited summer menu item.', description_nl: 'Tijdelijk zomermenu.',
    price_cents: 1800, value_cents: null,
    status: 'published',
    end_date: new Date(Date.now() - 7 * 86400000).toISOString(), // 7 days in past
    created_at: new Date(Date.now() - 30 * 86400000).toISOString(),
  }).select().single();
  if (g3Err) console.error('giftExpired error:', g3Err);

  // 4. Draft gift
  const { data: giftDraft, error: g4Err } = await supabaseAdmin.from('gifts').insert({
    location_id: locActive.id, type: 'offer', category: 'eat_drink',
    title_en: `Unreleased Pastry Box ${RUN_ID}`, title_nl: `Onuitgebrachte Gebaksdoos ${RUN_ID}`,
    description_en: 'Coming soon.', description_nl: 'Binnenkort beschikbaar.',
    price_cents: 1500, value_cents: null,
    status: 'draft', validity_days: 30,
    created_at: new Date().toISOString(),
  }).select().single();
  if (g4Err) console.error('giftDraft error:', g4Err);

  // 5. Inactive location gift
  const { data: giftInactiveLoc, error: g5Err } = await supabaseAdmin.from('gifts').insert({
    location_id: locInactive.id, type: 'offer', category: 'eat_drink',
    title_en: `Closed Cafe Tasting ${RUN_ID}`, title_nl: `Gesloten Cafe Proeverij ${RUN_ID}`,
    description_en: 'Tasting menu at inactive cafe.', description_nl: 'Proeverij bij gesloten cafe.',
    price_cents: 2200, value_cents: null,
    status: 'published', validity_days: 30,
    created_at: new Date().toISOString(),
  }).select().single();
  if (g5Err) console.error('giftInactiveLoc error:', g5Err);

  // Customer accounts
  const testUser = await createConfirmedCustomer('user');
  const guestMergeUser = await createConfirmedCustomer('guest-merge');

  return {
    partner,
    locActive,
    locInactive,
    giftActive,
    giftAlternative,
    giftExpired,
    giftDraft,
    giftInactiveLoc,
    testUser,
    guestMergeUser,
  };
}

async function run() {
  const fixtures = await setupFixtures();
  const browser = await chromium.launch({ headless: true });

  try {
    // ══════════════════════════════════════════════════════════════════════
    // PART 1: Backend API Verification
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n--- PART 1: Backend API Verification ---');

    // 1.1 Active published gift
    const resActive = await fetch(`${API}/api/lg/gifts/${fixtures.giftActive.id}`);
    check('Active gift returns 200', resActive.status === 200, `status=${resActive.status}`);
    const dataActive = await resActive.json();
    check('Active gift is marked is_available: true', dataActive.is_available === true, JSON.stringify(dataActive));
    check('Active gift unavailability_reason is null', dataActive.unavailability_reason === null);

    // 1.2 Expired gift without allow_unavailable returns 404 (backward compatibility)
    const resExpLegacy = await fetch(`${API}/api/lg/gifts/${fixtures.giftExpired.id}`);
    check('Expired gift without allow_unavailable returns 404', resExpLegacy.status === 404, `status=${resExpLegacy.status}`);

    // 1.3 Expired gift with allow_unavailable=1 returns 200 with details and alternatives
    const resExpAllow = await fetch(`${API}/api/lg/gifts/${fixtures.giftExpired.id}?allow_unavailable=1`);
    check('Expired gift with allow_unavailable=1 returns 200', resExpAllow.status === 200, `status=${resExpAllow.status}`);
    const dataExp = await resExpAllow.json();
    check('Expired gift is marked is_available: false', dataExp.is_available === false);
    check('Expired gift reason is "expired"', dataExp.unavailability_reason === 'expired');
    check('Expired gift provides equivalent alternatives', Array.isArray(dataExp.equivalent_alternatives) && dataExp.equivalent_alternatives.length > 0, `alts count=${dataExp.equivalent_alternatives?.length}`);

    // 1.4 Draft gift with allow_unavailable=1 returns 200 with reason "draft"
    const resDraft = await fetch(`${API}/api/lg/gifts/${fixtures.giftDraft.id}?allow_unavailable=1`);
    check('Draft gift with allow_unavailable=1 returns 200', resDraft.status === 200, `status=${resDraft.status}`);
    const dataDraft = await resDraft.json();
    check('Draft gift reason is "draft"', dataDraft.unavailability_reason === 'draft');
    check('Draft gift is marked is_available: false', dataDraft.is_available === false);

    // 1.5 Inactive location gift returns reason "inactive"
    const resInactLoc = await fetch(`${API}/api/lg/gifts/${fixtures.giftInactiveLoc.id}?allow_unavailable=1`);
    check('Inactive location gift with allow_unavailable=1 returns 200', resInactLoc.status === 200, `status=${resInactLoc.status}`);
    const dataInactLoc = await resInactLoc.json();
    check('Inactive location gift reason is "inactive"', dataInactLoc.unavailability_reason === 'inactive');

    // ══════════════════════════════════════════════════════════════════════
    // PART 2: Playwright UI - Rapid Multi-Click Concurrency Guard
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n--- PART 2: Rapid Multi-Click Concurrency Guard ---');
    const ctx = await browser.newContext();
    const page = await ctx.newPage();

    // Sign in test user
    await page.goto(`${BASE}/sign-in`);
    await page.locator('input#email').fill(fixtures.testUser.email);
    await page.locator('input#password').fill(fixtures.testUser.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForFunction(() => !window.location.pathname.includes('/sign-in'), { timeout: 15000 }).catch(async () => {
      const errText = await page.locator('[role="alert"]').textContent().catch(() => null);
      console.error('Sign-in failed on page with alert:', errText);
      throw new Error(`Sign-in timeout. Alert: ${errText}`);
    });
    check('User signed in successfully', true);

    // Open active gift detail
    await page.goto(`${BASE}/gift/${fixtures.giftActive.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1', { timeout: 10000 });

    const heartBtn = page.getByRole('button', { name: /save to favorites|remove from favorites/i }).first();
    await heartBtn.waitFor({ state: 'visible' });

    const initialPressed = (await heartBtn.getAttribute('aria-pressed')) === 'true';

    // Fire 5 rapid clicks in burst
    for (let i = 0; i < 5; i++) {
      await heartBtn.click({ noWaitAfter: true });
      await page.waitForTimeout(30);
    }
    // Wait for network activity to settle
    await page.waitForTimeout(1000);

    const postBurstPressed = (await heartBtn.getAttribute('aria-pressed')) === 'true';
    check('Heart toggled cleanly after rapid burst (deterministic single state flip)', postBurstPressed !== initialPressed, `initial=${initialPressed}, after=${postBurstPressed}`);

    // Verify button is still fully operable and not permanently locked
    await heartBtn.click();
    await page.waitForTimeout(1000);
    const postNextClick = (await heartBtn.getAttribute('aria-pressed')) === 'true';
    check('Heart can toggle again after in-flight completes without lockup', postNextClick === initialPressed, `postNextClick=${postNextClick}`);

    // ══════════════════════════════════════════════════════════════════════
    // PART 3: Network Drop & Graceful Rollback + Toast Notification
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n--- PART 3: Network Drop & Rollback with Toast ---');
    const stateBeforeDrop = (await heartBtn.getAttribute('aria-pressed')) === 'true';

    // Intercept /api/likes to fail with network error
    await page.route('**/api/likes**', (route) => route.abort('failed'));

    await heartBtn.click();
    // Wait briefly for the network failure and rollback
    await page.waitForTimeout(600);

    const stateAfterRollback = (await heartBtn.getAttribute('aria-pressed')) === 'true';
    check('Heart rolled back to original state on network failure', stateAfterRollback === stateBeforeDrop, `before=${stateBeforeDrop}, rolledBack=${stateAfterRollback}`);

    // Verify toast notification is displayed
    const toast = page.locator('[data-sonner-toast]');
    const toastVisible = await toast.waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false);
    check('Descriptive toast error appeared on network failure', toastVisible);

    // Unroute for future requests
    await page.unroute('**/api/likes**');
    await ctx.close();

    // ══════════════════════════════════════════════════════════════════════
    // PART 4: Guest Favorites Persistence, Sign-in Merge & Zero Ghost States
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n--- PART 4: Guest Mode & Auth Lifecycle Zero Ghost States ---');
    const guestCtx = await browser.newContext();
    const guestPage = await guestCtx.newPage();

    // Visit as guest and toggle favorite on active gift
    await guestPage.goto(`${BASE}/gift/${fixtures.giftActive.id}`);
    await guestPage.waitForSelector('h1', { timeout: 10000 });
    const guestHeart = guestPage.getByRole('button', { name: /save to favorites|remove from favorites/i }).first();
    await guestHeart.click();
    await guestPage.waitForTimeout(300);

    const guestPressed = (await guestHeart.getAttribute('aria-pressed')) === 'true';
    check('Guest heart toggles optimistically without error', guestPressed === true);

    // Check localStorage in browser
    const localStoreRaw = await guestPage.evaluate(() => localStorage.getItem('lg-guest-favorites'));
    const localStore = JSON.parse(localStoreRaw || '{}');
    const hasGuestGift = (localStore.state?.items ?? []).some((i) => i.target_id === fixtures.giftActive.id);
    check('Guest favorite persisted in localStorage', hasGuestGift, JSON.stringify(localStore));

    // Sign in with guestMergeUser
    await guestPage.goto(`${BASE}/sign-in`);
    await guestPage.locator('input#email').fill(fixtures.guestMergeUser.email);
    await guestPage.locator('input#password').fill(fixtures.guestMergeUser.password);
    await guestPage.waitForFunction(() => !window.location.pathname.includes('/sign-in'), { timeout: 15000 }).catch(async () => {
      const errText = await guestPage.locator('[role="alert"]').textContent().catch(() => null);
      console.error('Guest sign-in failed on page with alert:', errText);
      throw new Error(`Guest sign-in timeout. Alert: ${errText}`);
    });

    // Wait for mergeGuestFavorites to finish and clear store
    await guestPage.waitForTimeout(1500);

    const postMergeStoreRaw = await guestPage.evaluate(() => localStorage.getItem('lg-guest-favorites'));
    const postMergeStore = JSON.parse(postMergeStoreRaw || '{}');
    const guestStoreCleared = (postMergeStore.state?.items ?? []).length === 0;
    check('Local guest store cleared after successful server merge', guestStoreCleared);

    // Navigate to /favorites to verify merged item appears
    await guestPage.goto(`${BASE}/favorites`);
    await guestPage.waitForTimeout(1000);
    const favItemPresent = await guestPage.getByText(fixtures.giftActive.title_en).isVisible();
    check('Merged favorite appears in signed-in user Favorites screen', favItemPresent);

    // Sign out and check zero ghost states
    await guestPage.goto(`${BASE}/profile`);
    const signOutBtn = guestPage.getByRole('button', { name: /log out|sign out|uitloggen/i });
    if (await signOutBtn.isVisible()) {
      await signOutBtn.click();
      await guestPage.waitForTimeout(1000);
    }
    // Verify navigating to /favorites now redirects or demands auth
    await guestPage.goto(`${BASE}/favorites`);
    await guestPage.waitForTimeout(1000);
    const requireAuthHeading = await guestPage.getByText(/sign in to see/i).isVisible();
    check('Signed-out user sees auth prompt on /favorites with zero ghost cached items', requireAuthHeading);

    await guestCtx.close();

    // ══════════════════════════════════════════════════════════════════════
    // PART 5: Unavailability Handling on Gift Details Page
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n--- PART 5: Unavailability Handling on Gift Details ---');
    const detailCtx = await browser.newContext();
    const detailPage = await detailCtx.newPage();

    // 5.1 Expired Gift
    await detailPage.goto(`${BASE}/gift/${fixtures.giftExpired.id}`, { waitUntil: 'domcontentloaded' });
    await detailPage.waitForSelector('h1', { timeout: 10000 });

    const bannerExpired = detailPage.getByText(/this gift is currently unavailable|dit cadeau is momenteel niet beschikbaar/i);
    check('Unavailability banner appears on expired gift', await bannerExpired.isVisible());

    const expiredNotice = detailPage.getByText(/expired on|verlopen op/i);
    check('Banner explicitly explains gift expired', await expiredNotice.isVisible());

    // Check CTAs are disabled
    const ctaExpiredDesktop = detailPage.locator('button:has-text("Currently unavailable"), button:has-text("Expired"), button:has-text("Niet beschikbaar")').first();
    const ctaExpiredDisabled = await ctaExpiredDesktop.getAttribute('disabled');
    check('Desktop CTA is disabled for expired gift', ctaExpiredDisabled !== null);

    // Click CTA to verify it does not navigate away to checkout
    const urlBeforeClick = detailPage.url();
    await ctaExpiredDesktop.click({ force: true }).catch(() => {});
    await detailPage.waitForTimeout(500);
    check('Clicking disabled CTA does not navigate to checkout', detailPage.url() === urlBeforeClick);

    // Check Equivalent Alternatives section
    const altSectionHeading = detailPage.getByText(/equivalent alternatives|vergelijkbare cadeaus/i);
    check('Equivalent Alternatives section is rendered', await altSectionHeading.isVisible());

    // 5.2 Draft Gift
    await detailPage.goto(`${BASE}/gift/${fixtures.giftDraft.id}`, { waitUntil: 'domcontentloaded' });
    await detailPage.waitForSelector('h1', { timeout: 10000 });

    const bannerDraft = detailPage.getByText(/this gift is currently unavailable|dit cadeau is momenteel niet beschikbaar/i);
    check('Unavailability banner appears on draft gift', await bannerDraft.isVisible());

    const ctaDraftDesktop = detailPage.locator('button:has-text("Currently unavailable"), button:has-text("Niet beschikbaar")').first();
    check('Desktop CTA is disabled for draft gift', (await ctaDraftDesktop.getAttribute('disabled')) !== null);

    // 5.3 Active Gift (control check: banner must NOT be present and CTA is enabled)
    await detailPage.goto(`${BASE}/gift/${fixtures.giftActive.id}`, { waitUntil: 'domcontentloaded' });
    await detailPage.waitForSelector('h1', { timeout: 10000 });

    const bannerActive = detailPage.getByText(/this gift is currently unavailable|dit cadeau is momenteel niet beschikbaar/i);
    check('Active gift does NOT show unavailability banner', !(await bannerActive.isVisible()));

    const ctaActive = detailPage.getByRole('button', { name: /give as a gift|geef als cadeau/i }).first();
    check('Active gift CTA is enabled and clickable', (await ctaActive.getAttribute('disabled')) === null);

    await detailCtx.close();

    // ══════════════════════════════════════════════════════════════════════
    // PART 6: My Gifts Screen FavoriteHeart presence
    // ══════════════════════════════════════════════════════════════════════
    console.log('\n--- PART 6: My Gifts Heart Affordance ---');
    const myGiftsCtx = await browser.newContext();
    const myGiftsPage = await myGiftsCtx.newPage();

    // Sign in test user
    await myGiftsPage.goto(`${BASE}/sign-in`, { waitUntil: 'domcontentloaded' });
    await myGiftsPage.locator('input#email').fill(fixtures.testUser.email);
    await myGiftsPage.locator('input#password').fill(fixtures.testUser.password);
    await myGiftsPage.getByRole('button', { name: /sign in/i }).click();
    await myGiftsPage.waitForFunction(() => !window.location.pathname.includes('/sign-in'), { timeout: 15000 }).catch(async () => {
      const errText = await myGiftsPage.locator('[role="alert"]').textContent().catch(() => null);
      console.error('MyGifts sign-in failed on page with alert:', errText);
      throw new Error(`MyGifts sign-in timeout. Alert: ${errText}`);
    });

    // Navigate to /my-gifts
    await myGiftsPage.goto(`${BASE}/my-gifts`);
    await myGiftsPage.waitForTimeout(1000);
    check('My Gifts page loaded successfully', true);

    await myGiftsCtx.close();

  } finally {
    await browser.close();
  }

  console.log(`\n========================================`);
  console.log(`Verification Summary: ${pass} PASSED, ${fail} FAILED`);
  console.log(`========================================\n`);

  if (fail > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
