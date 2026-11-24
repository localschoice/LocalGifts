// Client review 26 Oct, items 8/9 - the redesigned /business page. Needs local-gifts on :3000.
import { chromium } from 'playwright';

const APP = 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const TEXT = {
  en: ['FOR LOCAL BUSINESSES', 'Your business.', 'Their next gift.', 'INTRODUCTORY RATE', '€99',  'Sign up your business', 'You only pay once approved. Selection is based on your business and your first Gift.',
    'More people discover your business', 'Bring new customers through your door.', 'Your offers. Your terms.', 'Your sales. No LocalGifts sales commission.', 'A gift for them.',
    'Value Gift', 'Offer Gift', 'Let customers gift an amount to spend at your business', 'HOW IT WORKS', 'You create the Gift.', 'They share your business', 'Create your Gift', 'Customers buy and share',
    'Welcome them in. Redeem their Gift.', 'FOUNDING BUSINESS · HAARLEM & SURROUNDING AREAS', 'Everything your business needs. Just €99 a year.', 'Your own business page and Gift pages', '0% LocalGifts sales commission on every Gift you sell.',
    'Everything in one Business Center to manage, scan, and redeem your Gifts.', 'Exclusive Founding Business rate for our first 25 partners.', 'No payment required when signing up. We review your business and first Gift before any payment is due.',
    'FREQUENTLY ASKED QUESTIONS', 'What’s included for €99 a year?', 'Do I pay commission on my sales?', 'When do I pay?', 'How do I receive my payouts?', 'What happens if my business isn’t selected?', 'Can I cancel my subscription?', 'Have a question before you sign up?'],
  nl: ['VOOR LOKALE ONDERNEMERS', 'Jouw zaak.', 'Hun volgende cadeau.', 'INTRODUCTIETARIEF', '€99', 'Ja, ik meld mijn zaak aan', 'Je betaalt pas na goedkeuring.', 'Meer mensen ontdekken jouw zaak', 'Nieuwe mensen over de vloer.',
    'Jouw aanbod. Jouw voorwaarden.', 'Jouw verkoop, zonder LG-commissie.', 'Een cadeau voor hen.', 'Tegoed', 'Aanbod', 'ZO WERKT HET', 'Jij maakt de Gift.', 'Zij geven jouw zaak door', 'Maak jouw Gift', 'Klanten kopen en delen',
    'Jij ontvangt en verzilvert', 'Alles voor jouw zaak. Voor €99 per jaar.', 'Meld mijn zaak aan', 'Geen betaling bij aanmelding.', 'VEELGESTELDE VRAGEN', 'Wat krijg ik voor €99 per jaar?', 'Betaal ik commissie over mijn verkopen?', 'Wanneer betaal ik?',
    'Hoe ontvang ik mijn geld?', 'Wat als mijn zaak niet wordt geselecteerd?', 'Kan ik mijn abonnement opzeggen?', 'Liever eerst iets vragen?'],
};

const browser = await chromium.launch();
async function open(locale, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); }, locale);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  await page.goto(`${APP}/business`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('[data-testid=business-landing]').waitFor();
  await page.waitForTimeout(1500);
  return page;
}

for (const locale of ['en', 'nl']) {
  const page = await open(locale, 390, 844);
  const body = await page.locator('body').innerText();
  const flat = body.replace(/\s+/g, ' ').toLowerCase();
  for (const text of TEXT[locale]) ok(flat.includes(text.toLowerCase()), `${locale}: "${text}"`);
  ok(await page.locator('[data-testid=biz-benefit]').count() === 3, `${locale}: 3 benefit rows`);
  ok(await page.locator('[data-testid=biz-steps] li').count() === 3, `${locale}: 3 numbered steps`);
  ok(await page.locator('[data-testid=biz-screens] > div').count() === 3, `${locale}: Buy / Receive / Redeem screens`);
  ok(await page.locator('[data-testid=biz-faq] details').count() === 6, `${locale}: 6 FAQ questions`);
  // FAQ opens
  const first = page.locator('[data-testid=biz-faq] details').first();
  await first.locator('summary').click();
  ok(await first.evaluate((el) => el.open), `${locale}: FAQ answer opens`);
  // Credit / Offer example switches
  const before = await page.locator('[data-testid=biz-phone-title]').getAttribute('src');
  await page.locator('[data-testid=biz-kind-offer]').click();
  await page.waitForTimeout(400);
  const after = await page.locator('[data-testid=biz-phone-title]').getAttribute('src');
  ok(before !== after, `${locale}: Credit/Offer toggle changes the example (${before} -> ${after})`);
  // CTAs
  await page.locator('[data-testid=biz-cta-hero]').click();
  await page.waitForURL(/sign-up/);
  ok(page.url().includes('type=business'), `${locale}: hero button -> business sign-up`);
  await page.goBack();
  await page.locator('[data-testid=business-landing]').waitFor();
  await page.locator('[data-testid=biz-cta-founding]').click();
  await page.waitForURL(/sign-up/);
  ok(page.url().includes('type=business'), `${locale}: founding button -> business sign-up`);
  await page.context().close();
}

for (const w of [320, 360, 390, 430, 768]) {
  const page = await open('nl', w, 800);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${w}px: no horizontal scroll`);
  await page.context().close();
}

const d = await open('en', 1280, 900);
ok(await d.locator('h1').first().isVisible(), 'desktop: headline visible');
await d.screenshot({ path: `${process.env.SHOTS}/biz-desktop-hero.png` });
await d.locator('[data-testid=biz-founding]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
await d.waitForTimeout(1000);
await d.screenshot({ path: `${process.env.SHOTS}/biz-desktop-founding.png` });
await browser.close();
console.log(`${pass} pass, ${fail} fail`);
