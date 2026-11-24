// Client review 26 Oct, item 5 - the "gift confirmed" page. Needs local-gifts on :3000 and the backend on :3001.
import { chromium } from 'playwright';

const APP = 'http://localhost:3000';
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

// Real paid test purchases (read only): sent now / scheduled / share yourself / for myself
const CASES = [
  { name: 'now', id: '8ef324dd-427a-4c4d-9e69-d39d7082caf7', en: ['Payment successful', 'Your gift is on its way!', 'lg-testacc@outlook.com', 'For L'], nl: ['Betaling geslaagd', 'Je cadeau is onderweg!', 'Je cadeau wordt verstuurd naar', 'Voor L'], headsUp: true },
  { name: 'scheduled', id: '980d7484-74b4-48ae-be20-d52fade6c7bf', en: ['Payment successful', 'Gift scheduled', 'For H'], nl: ['Betaling geslaagd', 'Cadeau ingepland', 'Voor H'], headsUp: true },
  { name: 'share', id: 'ac3b4f83-6cad-414b-8e51-19e4d8263b70', en: ['Payment successful', 'Your gift is ready', 'For Nina'], nl: ['Betaling geslaagd', 'Je cadeau is klaar', 'Voor Nina'], headsUp: false },
  { name: 'self', id: 'e913453a-bf80-4759-98ad-8f4ce07e6f27', en: ['Payment successful', 'Your Gift is ready'], nl: ['Betaling geslaagd', 'Je Cadeau is klaar'], headsUp: false },
];

const browser = await chromium.launch();
for (const [locale, w, h] of [['en', 390, 844], ['nl', 390, 844], ['en', 1280, 900]]) {
  for (const c of CASES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addInitScript((l) => localStorage.setItem('lg_locale', l), locale);
    const page = await ctx.newPage();
    page.setDefaultTimeout(90000);
    await page.goto(`${APP}/checkout/thank-you?payment_id=${c.id}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.locator('[data-testid=thankyou-paid]').waitFor();
    await page.waitForTimeout(1200);
    const tag = `${locale} ${w}px ${c.name}`;
    const body = await page.locator('body').innerText();
    for (const text of c[locale]) ok(body.toLowerCase().includes(text.toLowerCase()), `${tag}: "${text}"`);
    ok(await page.locator('[data-testid=thankyou-pill]').count() === 1, `${tag}: green/red success pill`);
    ok(await page.locator('[data-testid=thankyou-give-another]').count() === 1, `${tag}: "Send another gift" button`);
    ok(await page.locator('[data-testid=thankyou-more]').count() === 1, `${tag}: "Make someone else happy" banner`);
    ok(await page.locator('[data-testid=share-heads-up]').count() === (c.headsUp ? 1 : 0), `${tag}: heads-up block ${c.headsUp ? 'shown' : 'not shown'}`);
    if (c.headsUp) {
      ok(await page.locator('[data-testid=share-whatsapp]').count() === 1 && await page.locator('[data-testid=share-sms]').count() === 1, `${tag}: WhatsApp + SMS buttons`);
      const t = await page.locator('[data-testid=share-heads-up]').innerText();
      ok(locale === 'en' ? t.includes('Want to let them know?') : t.includes('Wil je ze even laten weten?'), `${tag}: heads-up title as in the mock`);
    }
    if (c.name === 'share') ok(await page.locator('[data-testid=thankyou-share]').count() === 1, `${tag}: share buttons still there`);
    const broken = await page.evaluate(() => [...document.querySelectorAll('[data-testid=thankyou-paid] img')].filter((i) => i.complete && i.naturalWidth === 0).length);
    ok(broken === 0, `${tag}: images load`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag}: no horizontal scroll`);
    if (c.name === 'now' && w === 390 && locale === 'nl') await page.screenshot({ path: `${process.env.SHOTS}/thankyou-nl-now.png`, fullPage: true });
    if (c.name === 'scheduled' && w === 390 && locale === 'en') await page.screenshot({ path: `${process.env.SHOTS}/thankyou-en-scheduled.png`, fullPage: true });
    if (c.name === 'share' && w === 390 && locale === 'en') await page.screenshot({ path: `${process.env.SHOTS}/thankyou-en-share.png`, fullPage: true });
    if (c.name === 'now' && w === 1280) await page.screenshot({ path: `${process.env.SHOTS}/thankyou-desktop.png` });
    await ctx.close();
  }
}
await browser.close();
console.log(`${pass} pass, ${fail} fail`);
