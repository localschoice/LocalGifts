// Live smoke check after the 24 Nov 2026 deploy, against the REAL production site (no mocks). Read-only except ONE unpaid checkout that
// stops on Mollie's payment page (no payment, no email). Gift ids are passed in: OFFER (a live Surprise), VALUE (a live Choice Gift),
// LOC (a live location).   APP=https://local-gifts.vercel.app OFFER=<id> VALUE=<id> LOC=<id> node scripts/verify-live-24nov.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'https://local-gifts.vercel.app';
const { OFFER, VALUE, LOC } = process.env;
const SHOTS = '/tmp/live-24nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0;
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; console.log(`FAIL  ${m}`); } };
const browser = await chromium.launch();
async function open(locale = 'nl', width = 390) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

// Home: category colours, why-cards -> brand pages, no carousels while empty
{
  const { ctx, page, errs } = await open();
  await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
  await page.getByTestId('home-category-card').first().waitFor({ timeout: 30000 }).catch(() => {});
  const bg = await page.getByTestId('home-category-card').evaluateAll((els) => els.map((e) => [e.dataset.category, getComputedStyle(e).backgroundColor]));
  ok(bg.length === 4 && bg.every(([, c]) => c !== 'rgba(0, 0, 0, 0)'), `home: 4 coloured category cards ${JSON.stringify(bg)}`);
  const links = await page.getByTestId('home-why-link').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  ok(links.join(',') === '/ons-verhaal,/om-te-geven-en-te-beleven,/geef-het-op-jouw-manier', `home: why cards link to brand pages (${links})`);
  ok(await page.getByTestId('home-carousels').count() === 0, 'home: carousels hidden while no Gifts are linked');
  await page.screenshot({ path: `${SHOTS}/home.png`, fullPage: true });
  ok(errs.length === 0, `home: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
// Brand pages
for (const [path, key] of [['/ons-verhaal', 'story'], ['/om-te-geven-en-te-beleven', 'give'], ['/geef-het-op-jouw-manier', 'your-way']]) {
  const { ctx, page, errs } = await open();
  const res = await page.goto(`${APP}${path}`, { waitUntil: 'networkidle' });
  ok(res?.status() === 200 && await page.getByTestId('brand-page').getAttribute('data-page').catch(() => null) === key, `${path}: renders`);
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length);
  ok(broken === 0, `${path}: no broken images (${broken})`);
  ok(errs.length === 0, `${path}: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
// Store Page: address format, no logo yet
{
  const { ctx, page, errs } = await open();
  await page.goto(`${APP}/place/${LOC}`, { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor({ timeout: 30000 }).catch(() => {});
  ok((await page.locator('h1').count()) >= 1, 'store page renders');
  ok(await page.getByTestId('place-logo').count() === 0, 'store page: no logo before one is approved');
  await page.screenshot({ path: `${SHOTS}/store.png` });
  ok(errs.length === 0, `store: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
// Give Home occasion link -> Step 2 with the occasion
{
  const { ctx, page, errs } = await open();
  await page.goto(`${APP}/give/wish?occasion=christmas&page=kerst`, { waitUntil: 'networkidle' });
  await page.waitForURL(/\/give\/personalise/, { timeout: 30000 }).catch(() => {});
  ok(page.url().includes('/give/personalise'), `give: occasion link skips Step 1 (${page.url().replace(APP, '')})`);
  const st = await page.evaluate(() => JSON.parse(sessionStorage.getItem('lg-give3-answers') ?? '{}').state ?? {});
  ok(st.occasionKey === 'christmas' && st.occasionPage === 'kerst', `give: occasion + page remembered (${st.occasionKey}/${st.occasionPage})`);
  ok(errs.length === 0, `give: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
// Choice Gift, Zelf ontvangen -> straight to checkout (no popup)
{
  const { ctx, page, errs } = await open();
  await page.goto(`${APP}/gift/${VALUE}`, { waitUntil: 'networkidle' });
  await page.locator('[data-testid=gift-cta] [data-testid=gift-cta-self]').click({ timeout: 30000 });
  await page.waitForURL(/\/checkout\//, { timeout: 30000 }).catch(() => {});
  ok(await page.getByTestId('pf-popup').count() === 0 && /flow=none|\/payment/.test(page.url()), `choice self: no popup, to checkout (${page.url().replace(APP, '')})`);
  ok(errs.length === 0, `choice self: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
// Surprise, Cadeau versturen: V7 pages up to Mollie
{
  const { ctx, page, errs } = await open();
  await page.goto(`${APP}/gift/${OFFER}`, { waitUntil: 'networkidle' });
  const st = await text(page, '[data-testid=gift-cta] [data-testid=gift-service-total]');
  ok(/Gift service/.test(st) && /1[,.]99/.test(st), `gift page: Gift service €1,99 (${st})`);
  await page.locator('[data-testid=gift-cta] [data-testid=gift-cta-give]').click({ timeout: 30000 });
  await page.locator('#recipientName').waitFor({ timeout: 30000 });
  ok(await page.getByTestId('pf-popup').count() === 0, 'send: no popup');
  ok((await text(page, '[data-testid=checkout-title]')) === 'Voor wie is het cadeau?', 'V7 page 1 title');
  const marks = await page.locator('[data-testid=checkout-stepper]:visible [data-step]').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  ok(marks.length === 3 && /Ontvanger/.test(marks[0]) && /Personaliseren/.test(marks[1]) && /Afronden/.test(marks[2]), `V7 three markers ${JSON.stringify(marks)}`);
  await page.fill('#recipientName', 'Live Test');
  await page.fill('#recipientEmail', 'live-test@example.invalid');
  await page.fill('#recipientEmailConfirm', 'live-test@example.invalid');
  await page.locator('[data-testid=checkout-continue]:visible').first().click();
  await page.getByTestId('card-editor').waitFor({ timeout: 30000 });
  ok((await text(page, '[data-testid=checkout-title]')) === 'Een bijzonder moment.', 'V7 page 2 title');
  ok((await text(page, '[data-testid=card-tab-opening]')) === 'Gelegenheid' && (await text(page, '[data-testid=card-tab-card]')) === 'Boodschap', 'tabs Gelegenheid / Boodschap');
  await page.screenshot({ path: `${SHOTS}/page2.png`, fullPage: true });
  await page.getByTestId('card-next').click();
  ok((await text(page, '[data-testid=checkout-title]')) === 'Maak het persoonlijk.', 'V7 page 3 title');
  ok((await text(page, '[data-testid=card-back-title]')) === 'Achterkant van je kaart', 'Achterkant van je kaart');
  await page.getByTestId('card-back-message').click();
  await page.getByTestId('card-edit-message').fill('Live check - niet betalen');
  await page.getByTestId('card-edit-save').click();
  await page.locator('[data-testid=card-editor] [data-testid=checkout-continue]').click();
  await page.waitForURL(/\/payment/, { timeout: 30000 }).catch(() => {});
  await page.getByTestId('pay-title').waitFor({ timeout: 30000 });
  ok((await text(page, '[data-testid=pay-title]')) === 'Bijna klaar om te verrassen.', 'V7 page 4 title');
  ok(await page.getByTestId('pay-eyebrow').count() === 0, 'no "Stap 3 van 3"');
  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  ok(/Gift service/.test(body) && !/Gift Service/.test(body), 'pay page: "Gift service"');
  ok((await text(page, '[data-testid=pay-reveal-preview]')).includes('Bekijk Gift Reveal'), 'pay page: Bekijk Gift Reveal');
  await page.getByTestId('pay-reveal-preview').click();
  await page.getByTestId('reveal-preview-overlay').waitFor({ timeout: 15000 }).catch(() => {});
  ok(await page.getByTestId('reveal-preview-overlay').count() === 1, 'full Reveal preview opens');
  await page.getByTestId('reveal-preview-close').click().catch(() => {});
  await page.screenshot({ path: `${SHOTS}/page4.png`, fullPage: true });
  // to Mollie (unpaid)
  const email = page.locator('input[type=email]').last();
  if (await email.count()) await email.fill('live-test@example.invalid');
  const terms = page.locator('input[type=checkbox]').last();
  if (await terms.count()) await terms.check().catch(() => {});
  await page.locator('[data-testid=pay-submit]:visible, button:has-text("Betaal"):visible').first().click();
  await page.waitForURL(/mollie\.com/, { timeout: 45000 }).catch(() => {});
  ok(/mollie\.com/.test(page.url()), `reaches Mollie (${page.url().slice(0, 60)})`);
  ok(errs.length === 0, `send: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
