/**
 * scripts/verify-payouts-settings-iban.mjs
 *
 * Direct user report: "the IBAN force you did here [onboarding] please do
 * that in the settings page because there i can put random string." Real
 * browser check of /business/more/payouts (an already-LIVE business, not
 * onboarding) — a random string must now be rejected with a real client-
 * side message ("Please enter a valid IBAN."), via the SAME shared
 * `@/lib/iban.js` util the onboarding page uses, and a real valid IBAN
 * must still save successfully.
 *
 * Usage: node scripts/verify-payouts-settings-iban.mjs
 * Requires: backend :3001, business app :3000, both on the latest code.
 */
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

let pass = 0, fail = 0;
function check(label, cond, detail) {
  if (cond) { console.log(`  ✅ ${label}`); pass++; }
  else { console.log(`  ❌ ${label}${detail ? ` — ${detail}` : ''}`); fail++; }
}

async function main() {
  console.log('\n🧪 Settings page (/business/more/payouts) — real IBAN validation check\n');

  const suffix = Date.now().toString().slice(-6);
  const email = `settings-iban-${suffix}@example.com`;
  const password = `SettingsIban!${suffix}`;
  let authUser, profile, partner, location;

  try {
    ({ data: authUser } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true }));
    ({ data: profile } = await supabaseAdmin.from('profiles').insert({ id: authUser.user.id, email, name: '[SMOKE TEST] Settings IBAN Owner' }).select('*').single());
    await supabaseAdmin.from('profile_roles').insert({ profile_id: authUser.user.id, role: 'partner' });
    // A LIVE business — this is the Settings page, not onboarding.
    ({ data: partner } = await supabaseAdmin.from('partners').insert({
      name: `[SMOKE TEST] Settings IBAN Biz ${suffix}`, email, profile_id: authUser.user.id,
      referral_code: `REF-SI-${suffix}`, dashboard_token: crypto.randomBytes(32).toString('hex'),
      onboarding_status: 'live', phone_verified: true, active: true,
    }).select('*').single());
    await supabaseAdmin.from('partner_users').insert({ partner_id: partner.id, profile_id: profile.id, role: 'owner' });
    ({ data: location } = await supabaseAdmin.from('locations').insert({
      name: `[SMOKE TEST] Settings IBAN Loc ${suffix}`, slug: `smoke-settings-iban-${suffix}`, category: 'Eat & Drink',
      description_nl: 't', description_en: 't', address: '1 Settings St', partner_id: partner.id, active: true,
      scan_token: crypto.randomBytes(32).toString('hex'), order_active: false, book_active: false,
    }).select('*').single());

    const browser = await chromium.launch();
    const page = await (await browser.newContext()).newPage();
    page.on('console', (msg) => { if (msg.type() === 'error') console.log('  [console error]', msg.text()); });
    page.on('pageerror', (err) => console.log('  [page error]', err.message));

    await page.goto(`${BIZ_BASE}/sign-in`);
    await page.getByLabel(/email/i).fill(email);
    await page.locator('#password').fill(password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((url) => !url.pathname.includes('/sign-in'), { timeout: 20000 });

    await page.goto(`${BIZ_BASE}/business/more/payouts`);
    await page.waitForSelector('text=Payout account', { timeout: 15000 });

    // Real user report follow-up: the plain inline form is now the SAME
    // rich PayoutDetailsForm the onboarding step uses, opened in a real
    // modal (this app's own Sheet component) instead of an inline toggle.
    await page.getByRole('button', { name: /connect payout account/i }).click();
    await page.waitForSelector('#account_holder_name', { timeout: 10000 });
    const modalText = await page.locator('body').innerText();
    check('Modal shows the same rich form (security banner) as onboarding', /securely stored and verified/i.test(modalText), modalText.slice(0, 300));

    await page.locator('#account_holder_name').fill('Settings Test Owner');
    await page.locator('#iban').fill('this is definitely not an iban');
    await page.locator('#bank_name').fill('Test Bank');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: /^save$/i }).click();
    await page.waitForTimeout(800);

    const bodyText1 = await page.locator('body').innerText();
    check('A random string is rejected with a real IBAN error message', /please enter a valid iban/i.test(bodyText1), bodyText1.slice(0, 300));
    check('Modal is still open (no successful save)', await page.locator('#iban').isVisible());
    // Direct user report: the inline error banner alone was easy to miss —
    // a toast (sonner, mounted globally in layout.js) is the harder-to-miss
    // second signal for the same message.
    check('A toast notification with the same error also appears', await page.getByText('Please enter a valid IBAN.').count() >= 2);

    // Now a checksum-invalid but structurally IBAN-shaped value too.
    await page.locator('#iban').fill('NL91ABNA0417164301');
    await page.getByRole('button', { name: /^save$/i }).click();
    await page.waitForTimeout(800);
    const bodyText2 = await page.locator('body').innerText();
    check('A checksum-invalid (but IBAN-shaped) value is also rejected', /please enter a valid iban/i.test(bodyText2));

    // A real, valid IBAN must still work, and the modal should close.
    await page.locator('#iban').fill('NL91ABNA0417164300');
    await page.getByRole('button', { name: /^save$/i }).click();
    await page.waitForSelector('#account_holder_name', { state: 'hidden', timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(500);
    const bodyText3 = await page.locator('body').innerText();
    check('Modal closes and the view shows "Saved."', bodyText3.includes('Saved.'), bodyText3.slice(0, 300));
    check('The real IBAN now shows in the (view) account card', bodyText3.includes('NL91') || bodyText3.replace(/\s/g, '').includes('NL91ABNA0417164300'));

    const { data: detailsRow } = await supabaseAdmin.from('partner_payout_details').select('iban').eq('partner_id', partner.id).maybeSingle();
    check('DB: the valid IBAN was actually persisted', detailsRow?.iban === 'NL91ABNA0417164300', detailsRow?.iban);

    await browser.close();
  } finally {
    console.log('\n── Cleanup ──');
    if (partner) {
      await supabaseAdmin.from('partner_payout_agreements').delete().eq('partner_id', partner.id);
      await supabaseAdmin.from('partner_payout_details').delete().eq('partner_id', partner.id);
      // Real, pre-existing gap (already documented elsewhere in this
      // project): lg_notification_preferences.partner_id has an unguarded
      // FK with no cascade — left uncleaned, it silently blocks the
      // partners delete below with no error surfaced unless checked.
      await supabaseAdmin.from('lg_notification_preferences').delete().eq('partner_id', partner.id);
      await supabaseAdmin.from('partner_users').delete().eq('partner_id', partner.id);
    }
    if (location) await supabaseAdmin.from('locations').delete().eq('id', location.id);
    if (partner) await supabaseAdmin.from('partners').delete().eq('id', partner.id);
    if (authUser) {
      await supabaseAdmin.from('profile_roles').delete().eq('profile_id', authUser.user.id);
      await supabaseAdmin.from('profiles').delete().eq('id', authUser.user.id);
      await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
    }
    console.log('  ✓ Cleaned up (no in_review/approved status here, so a real full delete works this time)');
  }

  console.log(`\n── Summary ──\n  ${pass} passed, ${fail} failed\n`);
  if (fail > 0) process.exit(1);
}

main().catch((err) => {
  console.error('\n❌ Crashed:', err);
  process.exit(1);
});
