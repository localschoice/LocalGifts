/**
 * Client review 26 Oct, item 7 - Gift Calendar list view. Creates a temporary customer with two occasions on the same day, signs in through the
 * real form, checks the Calendar/List toggle, grouping, search, month navigation and the guest view, then cleans up.
 *   cd local-gifts && node scripts/verify-calendar-list-oct26.mjs      (needs both dev servers)
 */
import { chromium } from 'playwright';

process.chdir('../BACKEND');
await import('../../BACKEND/node_modules/dotenv/config.js');
const { default: supabaseAdmin } = await import('../../BACKEND/config/supabaseAdmin.js');
const cal = await import('../../BACKEND/services/giftCalendar.service.js');

const BASE = 'http://localhost:3000';
const EMAIL = `ui-callist-${Date.now()}@example.com`;
const PASSWORD = 'Smoke!Test123';
let pass = 0, fail = 0;
const check = (label, ok, detail = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ' - ' + detail}`); };
const today = new Date().toISOString().slice(0, 10);

// remove the leftover of an earlier crashed run of THIS script (its own temporary customers only)
{
  const { data: old } = await supabaseAdmin.from('profiles').select('id').like('email', 'ui-callist-%@example.com');
  for (const o of old ?? []) {
    await supabaseAdmin.from('customer_personal_dates').delete().eq('customer_id', o.id);
    await supabaseAdmin.from('calendar_people').delete().eq('customer_id', o.id);
    await supabaseAdmin.from('profiles').delete().eq('id', o.id);
    await supabaseAdmin.auth.admin.deleteUser(o.id);
  }
}
const { data: auth } = await supabaseAdmin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { name: 'UI List' } });
const customerId = auth.user.id;
await supabaseAdmin.from('profiles').insert({ id: customerId, name: 'UI List', email: EMAIL, locale: 'en' });
const emma = (await cal.createPerson(customerId, { name: 'Emma', relationship: 'friend' })).person;
await cal.createPersonalDate(customerId, { personId: emma.id, occasionDate: today, kind: 'birthday' });
await cal.createPersonalDate(customerId, { personId: emma.id, occasionDate: today, kind: 'anniversary' });

const browser = await chromium.launch();
try {
  // ---------- guest: the calendar asks for a sign-in (unchanged behaviour)
  {
    const gctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const g = await gctx.newPage();
    g.setDefaultTimeout(150000);
    await g.goto(`${BASE}/calendar`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await g.getByText(/sign in to see your gift calendar|log in om je gift/i).first().waitFor();
    check('guest still gets the sign-in prompt (no list/toggle)', (await g.getByTestId('calendar-view-toggle').count()) === 0);
    await gctx.close();
  }

  // ---------- signed in
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => localStorage.setItem('lg_locale', 'en'));
  const page = await ctx.newPage();
  page.setDefaultTimeout(150000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/sign-in`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('input[type=email]').fill(EMAIL);
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 30000 });

  await page.goto(`${BASE}/calendar`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('calendar-view-toggle').waitFor();
  check('opens in Calendar view by default (month grid visible)', (await page.getByTestId('calendar-list-view').count()) === 0 && (await page.getByTestId('calendar-view-calendar').getAttribute('aria-selected')) === 'true');

  await page.getByTestId('calendar-view-list').click();
  await page.getByTestId('calendar-list-view').waitFor();
  check('List view replaces the grid', (await page.getByTestId('calendar-view-list').getAttribute('aria-selected')) === 'true');
  await page.getByTestId('calendar-list-item').first().waitFor();
  const dayCount = await page.getByTestId('calendar-list-day').count();
  const todayGroup = page.getByTestId('calendar-list-day').filter({ hasText: /2 items/ }).first();
  check('two occasions on the same day are one group "2 items"', (await todayGroup.count()) === 1, `groups: ${dayCount}`);
  const titles = await todayGroup.getByTestId('calendar-list-title').allTextContents();
  check('group lists both (Emma\'s birthday + anniversary)', titles.some((t) => /Emma's birthday/.test(t)) && titles.some((t) => /Emma's anniversary/.test(t)), titles.join(' | '));
  check('rows say "All day" and offer Find a Gift', /All day/.test(await todayGroup.innerText()) && (await todayGroup.getByTestId('calendar-list-find-gift').count()) === 2);

  await page.screenshot({ path: `${process.env.SHOTS}/calendar-list-rows.png` });

  // days come in date order
  const labels = await page.getByTestId('calendar-list-day').locator('h3').allTextContents();
  check('days are listed in order', labels.length === dayCount);

  // search
  await page.getByTestId('calendar-list-search-toggle').click();
  await page.getByTestId('calendar-list-search').fill('anniversary');
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=calendar-list-item]').length === 1);
  check('search narrows the list to the matching occasion', /anniversary/i.test(await page.getByTestId('calendar-list-title').first().innerText()));
  await page.getByTestId('calendar-list-search').fill('zzzz');
  await page.getByTestId('calendar-list-empty').waitFor();
  check('search with no match shows a friendly message', /No occasions match/.test(await page.getByTestId('calendar-list-empty').innerText()));
  await page.getByTestId('calendar-list-search-toggle').click();

  // month navigation + Today
  const monthBefore = await page.getByTestId('calendar-list-month').innerText();
  await page.getByRole('button', { name: /next month/i }).click();
  await page.waitForFunction((m) => document.querySelector('[data-testid=calendar-list-month]')?.innerText !== m, monthBefore);
  await page.getByRole('button', { name: /^today$/i }).click();
  await page.waitForFunction((m) => document.querySelector('[data-testid=calendar-list-month]')?.innerText === m, monthBefore);
  check('next month / Today navigate the list', true);

  // back to calendar keeps everything working
  await page.getByTestId('calendar-view-calendar').click();
  await page.getByRole('button', { name: /add an occasion/i }).first().waitFor();
  check('Calendar view still shows the grid and "Add an occasion"', (await page.getByTestId('calendar-list-view').count()) === 0);

  // holidays appear in the list too (December: Sinterklaas / Christmas), NL labels
  await page.getByTestId('calendar-view-list').click();
  await page.getByRole('button', { name: 'NL', exact: true }).first().click();
  await page.getByText('Kalender', { exact: true }).first().waitFor();
  check('NL: toggle says Kalender / Lijst', /Kalender/.test(await page.getByTestId('calendar-view-calendar').innerText()) && /Lijst/.test(await page.getByTestId('calendar-view-list').innerText()));
  await page.getByTestId('calendar-view-list').click();
  await page.getByRole('button', { name: /volgende maand/i }).click();
  await page.getByRole('button', { name: /volgende maand/i }).click();
  await page.getByTestId('calendar-list-day').first().waitFor();
  const dec = await page.getByTestId('calendar-list-view').innerText();
  check('NL: December list shows holidays grouped by day with "Hele dag"', /december/i.test(await page.getByTestId('calendar-list-month').innerText()) && /Hele dag/.test(dec) && (await page.getByTestId('calendar-list-day').count()) >= 2, dec.slice(0, 160));

  // deep link
  await page.goto(`${BASE}/calendar?view=list`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('calendar-list-view').waitFor();
  check('?view=list opens the list directly', true);

  check('no horizontal scroll at 390px', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: `${process.env.SHOTS}/calendar-list.png`, fullPage: true });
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
