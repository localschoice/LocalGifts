// SUPERSEDED 13 Nov 2026 by verify-a2-gift-detail.mjs (ONE MASTER §06 layout); kept for history, its old copy checks no longer apply.
// Client review 26 Oct, item 6 - Gift detail for Value and Offer. Needs local-gifts on :3000 and the backend on :3001.
import { chromium } from 'playwright';

const APP = 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const OFFER = 'a1ffd2fb-a7a0-4926-9291-6e634cdb9edc'; // Tofa-4 - offer
const VALUE = '34e5cafc-6aca-47bd-bbb1-fd274791ac5d'; // Loci Gifts - credit

const T = {
  en: {
    value: ['€50 credit at Loci Gifts', 'Choose your amount', 'You pay the amount you choose; that is also the credit value.', 'Use in parts', 'Use in store', 'WHAT YOU GET', '€50 to spend freely', 'Who is this Gift for?', 'As a gift', 'For myself', 'Choose this Gift', '€50 credit selected · other costs at checkout'],
    offer: ['Offer', 'One-time use', 'Redeem 1×', 'Redeem at Tofa-4', "WHAT YOU'RE BUYING", 'Who is this Gift for?', 'Choose this Gift', '€25 · redeem 1× at Tofa-4', "This Gift can't be used in parts"],
  },
  nl: {
    value: ['€50 tegoed bij Loci Gifts', 'Kies je bedrag', 'Je betaalt het gekozen bedrag; dit is ook de tegoedwaarde.', 'In delen te gebruiken', 'In de winkel te gebruiken', 'DIT KRIJG JE', '€50 vrij te besteden', 'Voor wie is deze Gift?', 'Als cadeau', 'Voor mezelf', 'Kies deze Gift', '€50 tegoed geselecteerd · overige kosten bij checkout'],
    offer: ['Aanbod', 'Eenmalig gebruik', '1× inwisselen', 'Bij Tofa-4 inwisselen', 'DIT KOOP JE', 'Voor wie is deze Gift?', 'Kies deze Gift', '€25 · 1× inwisselen bij Tofa-4', 'Deze Gift mag niet in delen worden gebruikt'],
  },
};

const browser = await chromium.launch();
async function open(id, locale, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript((l) => localStorage.setItem('lg_locale', l), locale);
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  await page.goto(`${APP}/gift/${id}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.locator('[data-testid=gift-title]').waitFor();
  await page.waitForTimeout(1800);
  return page;
}

for (const locale of ['en', 'nl']) {
  for (const [kind, id] of [['value', VALUE], ['offer', OFFER]]) {
    const page = await open(id, locale, 390, 844);
    const body = await page.locator('body').innerText();
    for (const text of T[locale][kind]) ok(body.includes(text), `${locale} ${kind}: "${text}"`);
    ok(await page.locator('[data-testid=gift-chips] > div').count() >= 2, `${locale} ${kind}: quick-fact chips`);
    ok(await page.locator('[data-testid=gift-what-you-get]').count() === 1, `${locale} ${kind}: "what you get / buy" card`);
    ok(await page.locator('[data-testid=gift-for-who]').count() === 1, `${locale} ${kind}: "Who is this Gift for?"`);
    ok(await page.locator('[data-testid=gift-one-time-note]').count() === (kind === 'offer' ? 1 : 0), `${locale} ${kind}: one-time-use notice only on an Offer`);
    ok(await page.locator('[data-testid=voucher-amounts]').count() === (kind === 'value' ? 1 : 0), `${locale} ${kind}: amount picker only on a Value Gift`);

    // The single bottom button follows "who is it for"
    const cta = page.locator('[data-testid=gift-cta]');
    ok((await cta.getAttribute('href')).endsWith('/personalise/now'), `${locale} ${kind}: As a gift -> checkout "now"`);
    await page.locator('[data-testid=gift-mode-self]').click();
    ok((await cta.getAttribute('href')).endsWith('/personalise/self'), `${locale} ${kind}: For myself -> checkout "self"`);
    ok(await page.locator('[data-testid=gift-mode-note]').count() === 1, `${locale} ${kind}: explanation under the choice`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${locale} ${kind}: no horizontal scroll at 390px`);
    if (locale === 'nl') await page.screenshot({ path: `${process.env.SHOTS}/gift-${kind}-final.png`, fullPage: true });
    await page.context().close();
  }
}

for (const w of [320, 360, 430]) {
  for (const id of [VALUE, OFFER]) {
    const page = await open(id, 'en', w, 800);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${w}px: no horizontal scroll (${id === VALUE ? 'value' : 'offer'})`);
    await page.context().close();
  }
}

// Desktop: one primary button, two columns
const d = await open(OFFER, 'en', 1280, 900);
ok(await d.locator('button:has-text("Choose this Gift"), a:has-text("Choose this Gift")').first().isVisible(), 'desktop: "Choose this Gift" button visible');
ok(await d.locator('[data-testid=gift-title]').first().isVisible(), 'desktop: title visible');
await d.screenshot({ path: `${process.env.SHOTS}/gift-desktop-final.png` });
await browser.close();
console.log(`${pass} pass, ${fail} fail`);
