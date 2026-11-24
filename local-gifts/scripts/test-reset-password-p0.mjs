import { chromium } from 'playwright';
import supabaseAdmin from '../../BACKEND/config/supabaseAdmin.js';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const email = 'spoedservicehaarlem@gmail.com';

  console.log('--- TEST 1: Full end-to-end with email link shape (?token_hash=...) ---');
  const { data: link1 } = await supabaseAdmin.auth.admin.generateLink({ type: 'recovery', email });
  const hash1 = link1.properties.hashed_token;

  const page1 = await browser.newPage();
  await page1.goto(`http://localhost:3000/reset-password?token_hash=${hash1}&type=recovery`, { waitUntil: 'domcontentloaded' });
  await page1.waitForSelector('text=Create a new password', { timeout: 30000 });
  console.log('✓ Page loaded with form successfully (did not burn token on load)');

  const newPass = `PlaywrightReset123!${Date.now()}`;
  await page1.fill('#password', newPass);
  await page1.fill('#confirmPassword', newPass);
  await page1.click('button[type="submit"]');
  await page1.waitForSelector('text=Password updated', { timeout: 30000 });
  console.log('✓ Password reset successfully via form submission!');

  console.log('--- TEST 2: Re-using the same link (used/expired) ---');
  const page2 = await browser.newPage();
  await page2.goto(`http://localhost:3000/reset-password?token_hash=${hash1}&type=recovery`, { waitUntil: 'domcontentloaded' });
  await page2.waitForSelector('text=Create a new password', { timeout: 30000 });
  await page2.fill('#password', 'AnotherPass123!');
  await page2.fill('#confirmPassword', 'AnotherPass123!');
  await page2.click('button[type="submit"]');
  await page2.waitForSelector('text=This reset link has expired', { timeout: 30000 });
  console.log('✓ Expired/used link showed distinct expired error correctly!');

  console.log('--- TEST 3: Direct visit with no token ---');
  const page3 = await browser.newPage();
  await page3.goto('http://localhost:3000/reset-password', { waitUntil: 'domcontentloaded' });
  await page3.waitForSelector("text=This reset link isn't valid", { timeout: 30000 });
  console.log('✓ Direct visit correctly shows invalid link notice!');

  console.log('--- TEST 4: Hash fragment #access_token=... ---');
  const { data: link4 } = await supabaseAdmin.auth.admin.generateLink({ type: 'recovery', email });
  const hop = await fetch(link4.properties.action_link, { redirect: 'manual' });
  const loc = hop.headers.get('location');
  const token = new URLSearchParams(loc.split('#')[1]).get('access_token');

  const page4 = await browser.newPage();
  await page4.goto(`http://localhost:3000/reset-password#access_token=${token}&type=recovery`, { waitUntil: 'domcontentloaded' });
  await page4.waitForSelector('text=Create a new password', { timeout: 30000 });
  const hashPass = `HashResetPass123!${Date.now()}`;
  await page4.fill('#password', hashPass);
  await page4.fill('#confirmPassword', hashPass);
  await page4.click('button[type="submit"]');
  await page4.waitForSelector('text=Password updated', { timeout: 30000 });
  console.log('✓ Hash fragment access_token successfully reset password!');

  console.log('--- TEST 5: Dutch localization ---');
  const { data: link5 } = await supabaseAdmin.auth.admin.generateLink({ type: 'recovery', email });
  const hash5 = link5.properties.hashed_token;
  const page5 = await browser.newPage();
  await page5.addInitScript(() => {
    localStorage.setItem('lg_locale', 'nl');
  });
  await page5.goto(`http://localhost:3000/reset-password?token_hash=${hash5}&type=recovery&locale=nl`, { waitUntil: 'domcontentloaded' });
  await page5.waitForSelector('text=Nieuw wachtwoord aanmaken', { timeout: 30000 });
  console.log('✓ Dutch title verified: "Nieuw wachtwoord aanmaken"');
  await page5.fill('#password', 'NieuwWachtwoord123!');
  await page5.fill('#confirmPassword', 'NieuwWachtwoord123!');
  await page5.click('button[type="submit"]');
  await page5.waitForSelector('text=Wachtwoord bijgewerkt', { timeout: 30000 });
  console.log('✓ Dutch success verified: "Wachtwoord bijgewerkt"');

  await browser.close();
  console.log('\n🎉 ALL 5 PLAYWRIGHT TESTS PASSED!\n');
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});
