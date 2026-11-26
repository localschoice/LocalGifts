/**
 * Real-browser check of the upgraded Gift Calendar (people, occasions, progress, reminders bell). Creates a temporary customer, signs in through
 * the real /sign-in form, drives /calendar, then cleans up. Needs both dev servers running.
 *   cd local-gifts && node scripts/verify-gift-calendar-ui.mjs
 */
import { chromium } from 'playwright';

process.chdir('../BACKEND');
await import('../../BACKEND/node_modules/dotenv/config.js');
const { default: supabaseAdmin } = await import('../../BACKEND/config/supabaseAdmin.js');
const cal = await import('../../BACKEND/services/giftCalendar.service.js');
const { sendRemindersForCustomer } = await import('../../BACKEND/jobs/lgCalendarReminders.js');

const BASE = 'http://localhost:3000';
const EMAIL = `ui-cal-${Date.now()}@example.com`;
const PASSWORD = 'Smoke!Test123';
let pass = 0, fail = 0;
const check = (label, ok, detail = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ' - ' + detail}`); };
const iso = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const { data: auth } = await supabaseAdmin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { name: 'UI Cal' } });
const customerId = auth.user.id;
await supabaseAdmin.from('profiles').insert({ id: customerId, name: 'UI Cal', email: EMAIL, locale: 'en' });
await cal.updateReminderSettings(customerId, { remindersEnabled: true, channelEmail: false, channelInApp: true });

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.addInitScript(() => { try { localStorage.setItem('lg_locale', 'en'); } catch {} });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(`${BASE}/sign-in`);
  await page.locator('input[type=email]').fill(EMAIL);
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 20000 });
  await page.goto(`${BASE}/calendar`);
  await page.getByTestId('people-button').waitFor({ timeout: 20000 });
  check('calendar loads with People button and reminders bell', await page.getByTestId('reminders-bell').isVisible());

  // People
  await page.getByTestId('people-button').click();
  await page.getByTestId('new-person-name').fill('Emma');
  await page.getByRole('button', { name: 'Friend' }).first().click();
  await page.getByTestId('new-person-add').click();
  await page.getByTestId('person-row').first().waitFor({ timeout: 10000 });
  check('person added and listed', (await page.getByTestId('person-name').first().textContent()) === 'Emma');
  await page.keyboard.press('Escape');

  // Occasion: birthday in 7 days for the existing person (26 Nov sheet: occasion first, then who; reminders = the default 7 days)
  await page.getByRole('button', { name: /add (an )?occasion/i }).last().click();
  await page.getByTestId('occ-suggestion-kind-birthday').click();
  await page.locator('[data-testid^="occ-person-"]:not([data-testid="occ-person-new"])').first().click();
  await page.locator('#occ-date').fill(iso(7));
  await page.getByTestId('occ-save').click();
  await page.getByText(/Emma's birthday/).first().waitFor({ timeout: 15000 });
  check('birthday shows as "Emma\'s birthday" with Find a Gift', /Emma's birthday/.test(await page.getByTestId('moment-title').first().textContent()));

  // One-time custom occasion ("Enter your own", personal)
  await page.getByRole('button', { name: /add (an )?occasion/i }).last().click();
  await page.getByTestId('occ-more').click();
  await page.getByTestId('occ-custom').click();
  await page.getByTestId('occ-custom-name').fill('Housewarming');
  await page.locator('[data-testid^="occ-person-"]:not([data-testid="occ-person-new"])').first().click();
  await page.locator('#occ-date').fill(iso(20));
  await page.getByTestId('occ-repeat').click();
  await page.getByTestId('occ-save').click();
  await page.getByText(/Emma: Housewarming/).first().waitFor({ timeout: 15000 }).catch(() => {});
  const titles = await page.getByTestId('moment-title').allTextContents();
  console.log('   debug progress:', await page.getByTestId('calendar-progress-text').allTextContents(), 'occ-error:', await page.getByTestId('occ-error').allTextContents(), 'sheet open:', await page.getByTestId('occ-save').isVisible());
  check('one-time occasion listed', titles.some((t) => /Emma: Housewarming/.test(t)), titles.join(' | '));
  check('progress bar shows "0 of 2"', /0 of 2 gifts arranged/.test((await page.getByTestId('calendar-progress-text').textContent()) ?? ''));

  // Save without a label is rejected
  await page.getByRole('button', { name: /add (an )?occasion/i }).last().click();
  await page.getByTestId('occ-more').click();
  await page.getByTestId('occ-custom').click();
  await page.getByTestId('occ-save').click();
  check('"Enter your own" without a name shows an error', await page.getByTestId('occ-error').isVisible());
  await page.keyboard.press('Escape');

  // Find a Gift -> Give with context
  await page.getByTestId('moment-find-gift').first().click();
  await page.waitForURL(/\/give\//, { timeout: 15000 });
  const url = new URL(page.url());
  check('Find a Gift opens Give with the person and calendar entry', url.searchParams.get('recipient') === 'Emma' && !!url.searchParams.get('cal_id'), page.url());

  // Reminders bell
  await sendRemindersForCustomer(customerId);
  await page.goto(`${BASE}/calendar`);
  await page.getByTestId('reminders-unread').waitFor({ timeout: 20000 });
  check('bell shows 1 unread reminder', (await page.getByTestId('reminders-unread').textContent()) === '1');
  await page.getByTestId('reminders-bell').click();
  await page.getByTestId('reminder-item').first().waitFor();
  check('reminder text is "Emma\'s birthday is in 7 days"', /Emma's birthday is in 7 days/.test(await page.getByTestId('reminder-item').first().textContent()));

  check('no uncaught page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  fail++;
  console.error('ERROR', e.message);
} finally {
  await browser.close();
  await supabaseAdmin.from('activities').delete().eq('customer_id', customerId);
  await supabaseAdmin.from('customer_personal_dates').delete().eq('customer_id', customerId);
  await supabaseAdmin.from('calendar_people').delete().eq('customer_id', customerId);
  await supabaseAdmin.from('customer_gift_reminder_settings').delete().eq('customer_id', customerId);
  await supabaseAdmin.from('profiles').delete().eq('id', customerId);
  await supabaseAdmin.auth.admin.deleteUser(customerId);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
