// Review #14 - Profile redesign. Signed-in customer, real browser + real API.
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) { const m = line.replace(/\r$/, '').match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] ??= m[2]; }
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const BASE = 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 160) : ''}`); };
const email = `smoke.profile.${Date.now()}@example.com`, pw = 'Profile!234';
const u = await db.auth.admin.createUser({ email, password: pw, email_confirm: true });
await db.from('profiles').upsert({ id: u.data.user.id, name: 'Bart', email, locale: 'nl' });
const b = await chromium.launch();
try {
  for (const [label, vp] of [['PHONE', { width: 390, height: 844 }], ['DESKTOP', { width: 1280, height: 900 }]]) {
    console.log(`\n=== ${label} (NL) ===`);
    const c = await b.newContext({ viewport: vp }); const p = await c.newPage();
    await p.goto(`${BASE}/sign-in`, { waitUntil: 'load', timeout: 150000 }); await p.waitForTimeout(2500);
    await p.locator('#email').fill(email); await p.locator('#password').fill(pw);
    await p.getByRole('button', { name: /sign in|inloggen/i }).click();
    await p.waitForURL((x) => !x.pathname.includes('/sign-in'), { timeout: 120000 });
    await p.goto(`${BASE}/profile`, { waitUntil: 'load', timeout: 150000 });
    await p.getByRole('heading', { name: 'Profiel', level: 1 }).waitFor({ timeout: 90000 });
    await p.waitForTimeout(1500);
    const text = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
    check('Title + subtitle', /Profiel/.test(text) && /Beheer je account en instellingen/.test(text));
    check('Header card shows name + email', /Bart/.test(text) && text.includes(email));
    const order = ['ACCOUNT', 'Accountgegevens', 'Mijn bestellingen', 'PERSOONLIJK', 'Favorieten', 'Voorkeuren', 'ONDERSTEUNING', 'Hulp & contact', 'Probleem met een Gift', 'OVERIG', 'Taal', 'Privacy & voorwaarden'].map((x) => text.toUpperCase().indexOf(x.toUpperCase()));
    if (label === 'PHONE') check('Groups and rows in the mock order', order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), order.join(','));
    else check('All groups and rows are present', order.every((v) => v >= 0), order.join(','));
    check('Language row shows the current language', /Taal\s*Nederlands/.test(text));
    check('No Settings / LG Card / Calendar entries', !/Instellingen|LocalGifts Card|Cadeaukalender/.test(text));
    check('Sign out + version shown', /Uitloggen/.test(text) && /Versie 1\.0\.0/.test(text));

    // Language sheet
    await p.getByRole('button', { name: /^Taal/ }).click();
    await p.waitForTimeout(1500);
    check('Language opens a sheet with both languages', (await p.getByRole('button', { name: 'English' }).count()) === 1 && (await p.getByRole('button', { name: 'Nederlands' }).count()) >= 1);
    await p.keyboard.press('Escape'); await p.waitForTimeout(600);

    // Navigation targets
    const hrefs = await p.locator('main a').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
    check('Rows link to the right routes', ['/profile/details', '/given', '/favorites', '/profile/preferences', '/support', '/support?topic=refunds', '/profile/legal'].every((h) => hrefs.includes(h)), hrefs.join(' '));

    if (label === 'PHONE') {
      await p.goto(`${BASE}/support?topic=refunds`, { waitUntil: 'load', timeout: 150000 }); await p.waitForTimeout(4000);
      const expanded = await p.locator('button[aria-expanded=true]').allInnerTexts();
      check('"Probleem met een Gift" opens Help with the Refunds & orders topic expanded', expanded.some((x) => /Terugbetalingen|Refunds/i.test(x)), expanded.join(' | ').replace(/\s+/g, ' '));
      await p.goto(`${BASE}/profile/legal`, { waitUntil: 'load', timeout: 150000 }); await p.waitForTimeout(3000);
      const leg = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
      check('Privacy & voorwaarden lists the four legal pages', /Privacybeleid|Privacy policy/i.test(leg) && /Privacykeuzes|Privacy choices|Privacy-keuzes/i.test(leg) && /voorwaarden|Terms/i.test(leg) && /Cookies/.test(leg));
      await p.goto(`${BASE}/profile/preferences`, { waitUntil: 'load', timeout: 150000 }); await p.waitForTimeout(5000);
      const pref = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
      check('Preferences now also holds notifications + reminders', /Meldingen|Notifications/i.test(pref) && /herinner|reminder/i.test(pref), pref.slice(0, 0));
      await p.goto(`${BASE}/profile/settings`, { waitUntil: 'load', timeout: 150000 }); await p.waitForTimeout(3000);
      check('Old /profile/settings redirects to Preferences', /\/profile\/preferences/.test(p.url()), p.url());
      await p.screenshot({ path: `${process.env.TEMP}/bug14-pref.png`, fullPage: true });
      await p.goto(`${BASE}/profile`, { waitUntil: 'load', timeout: 150000 }); await p.waitForTimeout(3500);
    }
    await p.screenshot({ path: `${process.env.TEMP}/bug14-${label}.png` });
    await p.getByRole('button', { name: /Uitloggen/ }).click(); await p.waitForURL(/\/home/, { timeout: 60000 });
    check('Sign out lands on Home', /\/home/.test(p.url()));
    await c.close();
  }
} finally { await db.from('profiles').delete().eq('id', u.data.user.id); await db.auth.admin.deleteUser(u.data.user.id); await b.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
