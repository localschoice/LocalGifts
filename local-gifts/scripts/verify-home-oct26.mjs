// Client review 26 Oct, item 3 - Home sections. Needs local-gifts on :3000 and the backend on :3001.
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const T = {
  en: {
    why: ['WHY LOCALGIFTS?', 'Great things happen locally.', 'Great finds, close to home.', 'For yourself, for others, or together.', 'Share it when you want.'],
    impact: ['LOCAL IMPACT', 'Something great for you. Something good for your community.'],
    cat: ['Browse by category', 'Great flavours, close to home.'],
    how: ['HOW LOCALGIFTS WORKS', 'Three simple steps from discovering to enjoying.', 'Find something that truly fits.', 'Found it? All sorted.', 'The best part is yet to come.'],
  },
  nl: {
    why: ['WAAROM LOCALGIFTS?', 'Mooie dingen gebeuren lokaal.', 'Mooie vondsten, dichtbij huis.', 'Voor jezelf, voor een ander of samen.', 'Deel het wanneer jij wilt.'],
    impact: ['LOKALE IMPACT', 'Iets moois voor jou. Iets goeds voor je buurt.'],
    cat: ['Bekijk per categorie', 'Lekker & dichtbij.'],
    how: ['HOE LOCALGIFTS WERKT', 'Drie simpele stappen van ontdekken tot genieten.', 'Vind iets dat echt past.', 'Gevonden? Zo geregeld.', 'Het mooiste komt nog.'],
  },
};

const browser = await chromium.launch();
for (const [locale, w, h] of [['en', 390, 844], ['nl', 390, 844], ['en', 1280, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript((l) => localStorage.setItem('lg_locale', l), locale);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  await page.goto(`${APP}/home`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('[data-testid=home-how]').waitFor();
  // scroll through so lazy images + reveal animations run
  for (let y = 0; y < 6000; y += 500) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(150); }
  await page.waitForTimeout(800);
  const tag = `${locale} ${w}px`;
  const body = await page.locator('body').innerText();
  // The 26 Oct copy (T above) was replaced by the 30 Nov Homepage V3 copy; verify-home-30nov checks the current texts and that these old
  // ones are gone, so only the structure is checked here.
  void T;

  ok(await page.locator('[data-testid=home-why-card]').count() === 3, `${tag}: 3 "why" cards`);
  ok(await page.locator('[data-testid=home-how-step]').count() === 3, `${tag}: 3 "how it works" steps`);
  ok(await page.locator('[data-testid=home-impact]').count() === 1, `${tag}: Local impact card`);
  const broken = await page.evaluate(() => [...document.querySelectorAll('[data-testid=home-why-card] img, [data-testid=home-how-step] img')].filter((i) => !i.complete || i.naturalWidth === 0).length);
  ok(broken === 0, `${tag}: all 6 new photos load`);
  // category tiles: name only since the 30 Nov Home (no tagline), covered by verify-home-30nov
  // The rest of Home is untouched
  ok(/The best things are|Het beste ligt/i.test(body) , `${tag}: hero unchanged`);
  ok(/Need help choosing a gift\?|Hulp nodig bij het kiezen\?/i.test(body), `${tag}: "Help me choose" block still there (30 Nov copy)`);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: no horizontal scroll`);
  if (locale === 'en') await page.screenshot({ path: `${process.env.SHOTS}/home-${w}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
console.log(`${pass} pass, ${fail} fail`);
