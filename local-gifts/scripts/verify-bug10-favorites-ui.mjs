// Review #10 - Favorites heart sheet, person/occasion chips, unavailable favorites (real browser).
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 170) : ''}`); };
const stamp = Date.now();
const email = `smoke.fav.${stamp}@example.com`;
let userId = null;
let touchedGift = null;
const browser = await chromium.launch();

try {
  const created = await db.auth.admin.createUser({ email, password: 'Fav!23456', email_confirm: true });
  userId = created.data.user.id;
  await db.from('profiles').upsert({ id: userId, name: 'Fav Tester', email, locale: 'en' });
  await db.from('lg_customer_preferences').insert({ customer_id: userId, category_slugs: ['shops'] });

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lg_locale', 'en'); } catch {} });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 150000 });
  await p.getByLabel(/email/i).fill(email);
  await p.locator('#password').fill('Fav!23456');
  await p.getByRole('button', { name: /sign in/i }).click();
  await p.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 60000 });

  console.log('\n=== Heart on a Gift opens the sheet ===');
  await p.goto(`${BASE}/discover`, { waitUntil: 'load', timeout: 150000 });
  const hearts = p.getByRole('button', { name: 'Save to favorites' });
  await hearts.first().waitFor({ timeout: 90000 });
  await hearts.first().click();
  const forSomeone = p.getByTestId('fav-for-someone');
  await forSomeone.waitFor({ timeout: 20000 });
  check('Sheet shows the three choices', (await p.getByTestId('fav-for-occasion').count()) === 1 && (await p.getByTestId('fav-just-save').count()) === 1);
  check('Nothing is saved before choosing', ((await db.from('likes').select('id').eq('customer_id', userId)).data ?? []).length === 0);

  await forSomeone.click();
  check('Route A starts with choosing a person (Next disabled until one is chosen)', await p.getByTestId('fav-next').isDisabled());
  await p.getByTestId('fav-new-name').click();
  await p.getByPlaceholder('Type a name').fill('Anna');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByTestId('fav-next').click();
  const occChip = p.getByTestId('fav-occasion').first();
  const occLabel = (await occChip.innerText()).trim();
  check('Then an optional occasion (1 Dec #8: Save enabled without a choice, no Not now row)', !(await p.getByTestId('fav-save').isDisabled()));
  await p.screenshot({ path: 'scripts/_bug10-sheet-occasion.png' });
  await occChip.click();
  await p.getByTestId('fav-save').click();
  await p.getByTestId('fav-done').waitFor({ timeout: 20000 });
  check('Confirmation says what it was saved for', /Anna/.test(await p.getByTestId('fav-done').innerText()));
  await p.screenshot({ path: 'scripts/_bug10-sheet-done.png' });
  await p.getByTestId('fav-keep-browsing').click();
  await p.waitForTimeout(1500);
  let likes = (await db.from('likes').select('entity_id, person_name, occasion_key').eq('customer_id', userId)).data ?? [];
  check('Saved person-first with an occasion', likes.length === 1 && likes[0].person_name === 'Anna' && !!likes[0].occasion_key, JSON.stringify(likes));
  const firstGift = likes[0]?.entity_id;

  console.log('\n=== Just save + occasion-only ===');
  await hearts.first().click();
  await p.getByTestId('fav-just-save').waitFor({ timeout: 20000 });
  await p.getByTestId('fav-just-save').click();
  await p.getByTestId('fav-done').waitFor({ timeout: 20000 });
  await p.getByTestId('fav-keep-browsing').click();
  await p.waitForTimeout(1500);
  likes = (await db.from('likes').select('entity_id, person_name, occasion_key').eq('customer_id', userId)).data ?? [];
  check('Just save stores no link', likes.length === 2 && likes.some((l) => l.entity_id !== firstGift && !l.person_name && !l.occasion_key), JSON.stringify(likes));

  console.log('\n=== Favorites screen ===');
  await p.goto(`${BASE}/favorites`, { waitUntil: 'load', timeout: 150000 });
  await p.getByTestId('fav-chips').waitFor({ timeout: 60000 });
  const chipsText = await p.getByTestId('fav-chips').innerText();
  check('Person and occasion chips are generated', chipsText.includes('Anna') && chipsText.includes(occLabel), chipsText.replace(/\n/g, ' | '));
  check('Both saved Gifts are listed', (await p.getByTestId('fav-item').count()) === 2, await p.getByTestId('fav-item').count());
  await p.getByTestId('fav-chips').getByRole('button', { name: 'Anna' }).click();
  await p.waitForTimeout(300);
  check('Person chip filters the list', (await p.getByTestId('fav-item').count()) === 1);
  await p.screenshot({ path: 'scripts/_bug10-favorites.png' });

  console.log('\n=== Edit the link ===');
  await p.getByTestId('fav-chips').getByRole('button', { name: 'All' }).click();
  await p.getByRole('button', { name: 'Change who or what this is for' }).first().click();
  await p.getByTestId('fav-save').waitFor({ timeout: 20000 });
  await p.getByTestId('fav-new-name').click();
  await p.getByPlaceholder('Type a name').fill('Bram');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByTestId('fav-save').click();
  await p.getByTestId('fav-done').waitFor({ timeout: 20000 });
  await p.getByTestId('fav-keep-browsing').click();
  await p.waitForTimeout(1500);
  likes = (await db.from('likes').select('person_name').eq('customer_id', userId)).data ?? [];
  check('Link edited in place', likes.some((l) => l.person_name === 'Bram'), JSON.stringify(likes));

  console.log('\n=== A saved Gift stops being sold ===');
  touchedGift = firstGift;
  await db.from('gifts').update({ availability_state: 'stopped_for_sale', availability_reason: '[TEST] ui' }).eq('id', firstGift);
  await p.goto(`${BASE}/favorites`, { waitUntil: 'load', timeout: 150000 });
  await p.getByTestId('fav-unavailable').waitFor({ timeout: 60000 });
  const un = await p.getByTestId('fav-unavailable').innerText();
  check('Unavailable favorite stays, labeled', /Not for sale right now/.test(un), un.slice(0, 120));
  
  if (await p.getByTestId('fav-see-similar').count()) {
    await p.getByTestId('fav-see-similar').click();
    await p.getByTestId('fav-similar').waitFor({ timeout: 10000 });
    check('See similar opens the suggestions in a modal', true);
    await p.screenshot({ path: 'scripts/_bug10-similar.png' });
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);
  } else console.log('  (no similar options for this gift)');
  await p.screenshot({ path: 'scripts/_bug10-unavailable.png', fullPage: true });

  console.log('\n=== Gift page tells the customer ===');
  await p.goto(`${BASE}/gift/${firstGift}`, { waitUntil: 'load', timeout: 150000 });
  await p.waitForTimeout(3000);
  check('Gift page explains it is not for sale', /not for sale right now/i.test(await p.locator('body').innerText()));
  await p.getByTestId('saved-for-banner').waitFor({ timeout: 15000 }).catch(() => {});
  check('Gift page shows the Saved for banner', (await p.getByTestId('saved-for-banner').count()) === 1);
  await p.screenshot({ path: 'scripts/_bug10-giftpage.png' });

  await p.goto(`${BASE}/favorites`, { waitUntil: 'load', timeout: 150000 });
  await p.getByTestId('fav-unavailable').getByRole('button', { name: 'Remove from favorites' }).first().click();
  await p.waitForTimeout(2500);
  check('Remove deletes the favorite', ((await db.from('likes').select('id').eq('customer_id', userId).eq('entity_id', firstGift)).data ?? []).length === 0);
  const { data: sig } = await db.from('lg_customer_favorite_signals').select('weight').eq('customer_id', userId);
  check('Signals weakened, not negative', (sig ?? []).every((r) => r.weight >= 0));

  console.log('\n=== Support ===');
  await p.goto(`${BASE}/support`, { waitUntil: 'load', timeout: 150000 });
  const href = await p.getByRole('link', { name: /Contact support/ }).getAttribute('href');
  check('Contact support opens email to support@localgifts.nl', href === 'mailto:support@localgifts.nl', href);
} catch (e) {
  fail++;
  console.log('ERROR', e.message);
} finally {
  if (touchedGift) await db.from('gifts').update({ availability_state: 'live', availability_reason: null }).eq('id', touchedGift);
  if (userId) {
    await db.from('lg_customer_favorite_signals').delete().eq('customer_id', userId);
    await db.from('likes').delete().eq('customer_id', userId);
    await db.from('lg_customer_preferences').delete().eq('customer_id', userId);
    await db.from('profiles').delete().eq('id', userId);
    await db.auth.admin.deleteUser(userId);
  }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
