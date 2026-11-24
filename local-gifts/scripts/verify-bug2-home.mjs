// Review #2 — Approved Home page. Real browser against the running dev servers.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x ? ' - ' + x : ''}`); };
const browser = await chromium.launch();
for (const [locale, vp] of [['nl', { width: 390, height: 844 }], ['en', { width: 1280, height: 900 }]]) {
  console.log(`\n=== ${locale.toUpperCase()} ${vp.width}px ===`);
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lg_locale', l); } catch {} }, locale);
  const p = await ctx.newPage();
  await p.goto(`${BASE}/home`, { waitUntil: 'load', timeout: 180000 });
  await p.waitForSelector('main', { timeout: 90000 });
  await p.waitForTimeout(6000);
  const text = await p.evaluate(() => document.body.innerText);
  const T = locale === 'nl'
    ? { hero: 'Wie wil je', a: /Help mij kiezen/, b: /Zelf ontdekken/, why: 'Geef iets dat écht bij ze past.', how: 'Zo werkt het', cat: 'Ontdek per categorie', pop: /Populaire Gifts in/, help: 'Geen idee wat je moet geven?', biz: 'Maak van jouw zaak een cadeau.' }
    : { hero: 'Who do you want to', a: /Help me choose/, b: /Discover on my own/, why: 'Give something that truly suits them.', how: 'How it works', cat: 'Discover by category', pop: /Popular Gifts in/, help: 'No idea what to give?', biz: 'Turn your business into a gift.' };

  check('No Home search field', (await p.locator('a[href="/discover/search"]').count()) === 0 && !/Search gifts|Zoek cadeaus/i.test(text));
  const order = [T.hero, T.why, T.cat, T.how].map((s) => text.indexOf(s));
  const popIdx = text.search(T.pop), helpIdx = text.indexOf(T.help), bizIdx = text.indexOf(T.biz);
  const seq = [...order, popIdx, helpIdx, bizIdx];
  check('Section order: hero > why > categories > how > popular > help > business', seq.every((v, i) => v >= 0 && (i === 0 || v > seq[i - 1])), seq.join(','));
  check('Hero has both CTAs', (await p.getByRole('button', { name: T.a }).count()) >= 1 && (await p.getByRole('button', { name: T.b }).count()) === 1);
  check('Three circular why photos', (await p.locator('img[src*="why-"]').count()) === 3);
  check('Three how-it-works photos', (await p.locator('img[src*="step-"]').count()) === 3);
  const tiles = await p.locator('section:has(h2:text-matches("categor", "i")) button').count();
  check('Four category tiles', tiles === 4, String(tiles));
  const cards = await p.locator('a[href^="/gift/"]').count();
  check('Popular Gifts are live Gift cards', cards >= 1, String(cards));
  check('Header location pill present', (await p.locator('header a[href="/discover/location"]').count()) === 1);
  const overflow = await p.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth > m.clientWidth + 1; });
  check('No horizontal overflow', !overflow);

  // location selector -> city list (database) -> popular title + discover follow
  await p.locator('header a[href="/discover/location"]').click();
  await p.waitForTimeout(3500);
  const dlg = p.locator('[role=dialog]:visible').first();
  check('Location sheet opens with city list + Near me', (await dlg.getByText(/Zandvoort/).count()) > 0 && (await dlg.getByText(/current location|huidige locatie/i).count()) > 0);
  await dlg.getByText(/Zandvoort/).first().click();
  await dlg.getByRole('button', { name: /apply|toepassen/i }).click().catch(() => {});
  await p.waitForTimeout(3500);
  const t2 = await p.evaluate(() => document.body.innerText);
  check('Popular Gifts heading follows selected city', /Zandvoort/.test(t2) && /Gifts in Zandvoort/.test(t2), (t2.match(/Gifts in \w+/) || [''])[0]);
  const lab = await p.locator('header a[href="/discover/location"]').innerText();
  check('Header pill shows the new city', /Zandvoort/.test(lab), lab.trim());

  // CTAs
  await p.getByRole('button', { name: T.b }).click(); await p.waitForURL(/\/discover/, { timeout: 60000 });
  check('"Discover on my own" -> /discover', /\/discover/.test(p.url()));
  await p.goto(`${BASE}/home`, { waitUntil: 'load', timeout: 120000 }); await p.waitForSelector('main'); await p.waitForTimeout(4000);
  await p.getByRole('button', { name: T.a }).first().click(); await p.waitForURL(/\/give/, { timeout: 60000 });
  check('"Help me choose" -> /give', /\/give/.test(p.url()));
  await p.goto(`${BASE}/home`, { waitUntil: 'load', timeout: 120000 }); await p.waitForSelector('main'); await p.waitForTimeout(4000);
  await p.locator('section:has(h2:text-matches("categor", "i")) button').nth(1).click(); await p.waitForURL(/\/discover/, { timeout: 60000 });
  await p.waitForTimeout(2500);
  check('Category tile -> Discover filtered by that category', /category=/.test(decodeURIComponent(p.url())), p.url());
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
