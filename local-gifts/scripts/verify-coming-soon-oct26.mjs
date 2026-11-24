// Client review 26 Oct, item 10 - Coming Soon page updates. Needs local-gifts on :3000 and the backend on :3001.
import { chromium } from 'playwright';

const APP = 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const browser = await chromium.launch();
async function open(locale, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript((l) => localStorage.setItem('lg_locale', l), locale);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  await page.goto(`${APP}/coming-soon`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('[data-testid=business-cta]').waitFor();
  // the copy comes from the CMS; wait until the new text has arrived
  await page.waitForFunction((l) => document.body.innerText.includes(l === 'en' ? 'Be there from day one.' : 'Vanaf dag één erbij.'), locale, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(500);
  return page;
}

for (const [locale, w, h] of [['en', 1280, 900], ['nl', 1280, 900], ['en', 390, 844], ['nl', 390, 844]]) {
  const page = await open(locale, w, h);
  const tag = `${locale} ${w}px`;
  const body = await page.locator('body').innerText();
  const expected = locale === 'en'
    ? ['Be there from day one.', 'Give gifts that truly make an impression.', 'No spam. Just the best of local.', 'Turn Your Business Into a Gift.', 'Become a Launch Partner', 'Your business deserves to be discovered']
    : ['Vanaf dag één erbij.', 'Geef cadeaus die echt indruk maken.', 'Geen spam. Alleen het beste van lokaal.', 'Maak van jouw zaak een cadeau.', 'Word Launch Partner', 'Jouw zaak verdient het om ontdekt'];
  for (const text of expected) ok(body.includes(text), `${tag}: "${text}"`);
  ok(!/first 25|eerste 25/i.test(body), `${tag}: no "25" number in the business section`);
  ok(!/COMING SOON|BINNENKORT/.test(await page.locator('[data-testid=cs-card-location]').first().innerText().then((t) => t).catch(() => '')), `${tag}: cards no longer say Coming Soon`);
  const locs = await page.locator('[data-testid=cs-card-location]').allInnerTexts();
  ok(JSON.stringify(locs.map((s) => s.toLowerCase())) === JSON.stringify(['heemstede', 'zandvoort', 'haarlem', 'bloemendaal aan zee']), `${tag}: cards show ${locs.join(' / ')}`);
  ok(await page.locator('[data-testid=business-cta]').getAttribute('href') === '/sign-up?type=business', `${tag}: business section CTA -> onboarding`);
  const navHref = await page.locator(w > 600 ? '[data-testid=cs-nav-business]' : '[data-testid=cs-nav-business-mobile]').getAttribute('href');
  ok(navHref === '/sign-up?type=business', `${tag}: hero "For Businesses" -> onboarding (${navHref})`);
  const footerHref = await page.locator('footer a', { hasText: /For Businesses|Voor ondernemers|Voor Ondernemers/i }).first().getAttribute('href');
  ok(footerHref === '/sign-up?type=business', `${tag}: footer "For Businesses" -> onboarding`);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: no horizontal scroll`);
  if (locale === 'en') await page.screenshot({ path: `${process.env.SHOTS}/coming-soon-${w}.png`, fullPage: true });
  await page.context().close();
}

// The CTA really lands on the business sign-up
const page = await open('en', 1280, 900);
await page.locator('[data-testid=business-cta]').click();
await page.waitForURL(/sign-up/);
ok(page.url().includes('type=business'), `CTA lands on business sign-up (${page.url()})`);
await browser.close();
console.log(`${pass} pass, ${fail} fail`);
