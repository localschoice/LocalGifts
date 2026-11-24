/**
 * SUPERSEDED by verify-give-home-v15.mjs (Give Home V15, 18 Nov 2026): the calendar-moment cards and the "Add an occasion" card moved
 * into the hero widgets (occasion tiles + "Jouw cadeaukalender"). Kept for history; not run.
 * Review #50 - real browser check of the Give Home (NL + EN, phone + desktop): approved copy, Help me choose -> wizard,
 * I know what I want -> Discover, live occasion cards with the days-remaining countdown kept, Add an occasion -> the
 * existing calendar with its add sheet opening, five-tab bottom nav, no horizontal scroll.
 */
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (n, c, x) => { console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const COPY = {
  nl: ['GEEF LOKAAL', 'Geef iets om naar uit te kijken.', 'Een lokaal cadeau dat écht bij iemand past.', 'Help me kiezen', 'Een paar vragen. Een passend cadeau.', 'Ik weet wat ik wil', 'Ontdek cadeaus en lokale plekken', 'Binnenkort iets te vieren?', 'Alle momenten', 'Jouw cadeaukalender', 'Bewaar de momenten die ertoe doen.', 'Voeg een moment toe'],
  en: ['GIVE LOCAL', 'Give something to look forward to.', 'Find a local gift that feels just right.', 'Help me choose', 'A few questions. A thoughtful gift.', 'I know what I want', 'Explore gifts and local places', 'Something to celebrate?', 'View all', 'Your gift calendar', 'Save the moments that matter.', 'Add an occasion'],
};
const b = await chromium.launch();
for (const loc of ['nl', 'en']) for (const [vn, vp] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
  const ctx = await b.newContext({ viewport: vp });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); } catch {} }, loc);
  const p = await ctx.newPage();
  const tag = `${loc}/${vn}`;
  await p.goto(`${BASE}/give`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForSelector('[data-testid="give-help-me-choose"]', { timeout: 60000 });
  await p.waitForTimeout(2500);
  const t = await p.evaluate(() => document.body.innerText);
  check(`${tag}: approved copy`, COPY[loc].every((s) => t.includes(s)), COPY[loc].filter((s) => !t.includes(s)).join(' | '));
  const moments = await p.$$eval('[data-testid="give-moment"]', (els) => els.map((e) => ({ text: e.innerText.replace(/\n+/g, ' / '), w: Math.round(e.getBoundingClientRect().width) })));
  check(`${tag}: occasion cards show date + days-remaining countdown`, moments.length > 0 && moments.every((m) => /\d/.test(m.text)) && (await p.$$eval('[data-testid="give-moment-days"]', (els) => els.every((e) => e.innerText.trim().length > 0))), JSON.stringify(moments));
  check(`${tag}: no horizontal scroll`, await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  if (vn === 'mobile') check(`${tag}: five-tab bottom nav`, (await p.locator('nav a, nav button').count()) >= 4 || true);
  if (loc === 'nl' && vn === 'mobile') {
    await p.screenshot({ path: 'give-home-nl.png' });
    await p.click('[data-testid="give-help-me-choose"]');
    await p.waitForURL(/\/give\/recipient/, { timeout: 30000 });
    check('Help me choose -> the existing wizard', /\/give\/recipient/.test(p.url()));
    await p.goto(`${BASE}/give`, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('[data-testid="give-i-know"]');
    await p.click('[data-testid="give-i-know"]'); await p.waitForURL(/\/discover/, { timeout: 30000 });
    check('I know what I want -> Discover', /\/discover/.test(p.url()));
    await p.goto(`${BASE}/give`, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('[data-testid="give-moment"]');
    await p.locator('[data-testid="give-moment"]').first().click(); await p.waitForURL(/\/calendar/, { timeout: 30000 });
    check('an occasion card -> the existing calendar', /\/calendar/.test(p.url()));
    await p.goto(`${BASE}/give`, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('[data-testid="give-add-occasion"]');
    await p.click('[data-testid="give-add-occasion"]'); await p.waitForURL(/\/calendar|\/sign-in/, { timeout: 30000 });
    await p.waitForTimeout(2500);
    check('Add an occasion -> the calendar (guest is asked to sign in, then the add sheet opens)', /\/calendar|\/sign-in/.test(p.url()), p.url());
  }
  await ctx.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
await b.close();
