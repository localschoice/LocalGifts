// Coming Soon two-phase rollout (client release instruction 12 Dec 2026).
//
// PHASE=1 (default): the one-screen page at /coming-soon. Checks the approved NL/EN copy, one screen on a 390x844 phone, no horizontal
// overflow (390, 375, 1280), the sign-up (consent required, invalid email, success message) and that "Voor ondernemers" sits directly
// below "Houd mij op de hoogte" and opens the Business page. The sign-up request is answered by a stub (page.route), so nothing is written
// to any early-access list.
// PHASE=full: run against a server started with COMING_SOON_FULL=1; checks that the full Coming Soon page renders instead.
//
// Contact rows (client brief 31 Dec 2026): line, alignment, links and sizes; API=<backend> reads the Admin values to compare with.
//
// Usage: APP=http://localhost:3181 [API=http://127.0.0.1:3998] [PHASE=1|full] [SHOTS=/tmp/cs1-shots] node scripts/verify-coming-soon-phase1.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const APP = process.env.APP || 'http://localhost:3000';
const PHASE = process.env.PHASE || '1';
const SHOTS = process.env.SHOTS || '/tmp/cs1-shots';
// BUSINESS_BUTTON=on|off: the Admin switch "Show the business button" (client, 28 Dec 2026) as the backend reports it. Default off.
const BUSINESS_ON = process.env.BUSINESS_BUTTON === 'on';
// API: the backend the app server reads (for the Admin contact details, client brief 31 Dec 2026). Without it the brief defaults apply.
const API = process.env.API;
const CONTACT = API ? (await (await fetch(`${API}/api/lg/website-phase`)).json()).contact
  : { email: 'info@localgifts.nl', phone: '085 333 2115', address: 'Herengracht 449a, 1017 BR Amsterdam', website: 'www.localgifts.nl' };
const TEL = 'tel:' + CONTACT.phone.replace(/[^\d+]/g, '').replace(/^00/, '+').replace(/^0/, '+31');
mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const COPY = {
  nl: {
    tagline: 'LOKAAL · PERSOONLIJK · BIJZONDER', location: 'BINNENKORT IN HAARLEM & OMSTREKEN',
    headline: 'De mooiste cadeaus vind je dichterbij dan je denkt.',
    description: 'Ontdek lokale diners, producten, ervaringen en diensten om cadeau te geven. Of om zelf van te genieten.',
    email: 'Je e-mailadres', name: 'Voornaam (optioneel)', consent: 'Houd mij op de hoogte van LocalGifts. Uitschrijven kan altijd. Privacy.',
    cta: 'Houd mij op de hoogte', business: 'Voor ondernemers', supporting: 'Ontdek als een van de eersten wanneer LocalGifts live gaat.',
    benefits: ['Bijzondere lokale cadeaus', 'Persoonlijk met jouw boodschap', 'Steun lokale ondernemers'],
    success: 'Je staat op de lijst! Je hoort als een van de eersten wanneer LocalGifts live gaat.',
  },
  en: {
    tagline: 'LOCAL · PERSONAL · SPECIAL', location: 'COMING SOON IN HAARLEM & SURROUNDINGS',
    headline: 'The best gifts are closer than you think.',
    description: 'Discover exceptional dining, unique products, memorable experiences and local services. Give something special or treat yourself.',
    email: 'Your email address', name: 'First name (optional)', consent: 'Keep me updated about LocalGifts. Unsubscribe at any time. Privacy Policy.',
    cta: 'Keep me updated', business: 'For businesses', supporting: 'Be the first to know when LocalGifts launches.',
    benefits: ['Unique local gifts', 'Personalised with your message', 'Support local businesses'],
    success: 'You’re on the list! You’ll be among the first to know when LocalGifts goes live.',
  },
};
const norm = (s) => s.replace(/\s+/g, ' ').trim();

const browser = await chromium.launch();

async function open(locale, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await ctx.addInitScript((l) => localStorage.setItem('lg_locale', l), locale);
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  const signups = [];
  // Stub the sign-up endpoint: never reach a real early-access list.
  await page.route('**/api/lg/early-access', async (route) => {
    signups.push(route.request().postDataJSON());
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ status: 'subscribed', email_sent: false }) });
  });
  await page.goto(`${APP}/coming-soon`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return { ctx, page, signups };
}

try {
  if (PHASE === 'full') {
    for (const locale of ['nl', 'en']) {
      const { ctx, page } = await open(locale, 390, 844);
      ok(await page.getByTestId('coming-soon-page').isVisible(), `${locale}: full Coming Soon page renders (phase 2 switch on)`);
      ok((await page.getByTestId('coming-soon-one-screen').count()) === 0, `${locale}: one-screen page not shown`);
      ok(await page.getByTestId('cs-cards').isVisible(), `${locale}: Gift collection cards present`);
      await page.screenshot({ path: `${SHOTS}/phase2-${locale}-390.png`, fullPage: true });
      await ctx.close();
    }
  } else {
    for (const locale of ['nl', 'en']) {
      const want = COPY[locale];
      for (const [w, h] of [[390, 844], [375, 667], [1280, 900]]) {
        const { ctx, page } = await open(locale, w, h);
        const tag = `${locale} ${w}x${h}`;
        ok(await page.getByTestId('coming-soon-one-screen').isVisible(), `${tag}: one-screen page renders`);
        ok((await page.getByTestId('coming-soon-page').count()) === 0, `${tag}: full page not shown`);
        const dims = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight }));
        ok(dims.sw <= dims.iw, `${tag}: no horizontal overflow (${dims.sw} <= ${dims.iw})`);
        if (w === 390) ok(dims.sh <= dims.ih, `${tag}: fits one screen without scrolling (${dims.sh} <= ${dims.ih})`);
        if (w === 375) console.log(`INFO  ${tag}: page height ${dims.sh} for a ${dims.ih} px screen`);

        if (w === 390) {
          const text = norm(await page.locator('body').innerText());
          for (const [k, v] of Object.entries(want)) {
            if (k === 'email' || k === 'name' || k === 'success') continue;
            if (k === 'business' && !BUSINESS_ON) { ok(!text.includes(norm(v)), `${tag}: no "${v}" text (switch off)`); continue; }
            for (const s of [v].flat()) ok(text.includes(norm(s)), `${tag}: copy ${k} "${s}"`);
          }
          ok(await page.getByPlaceholder(want.email).isVisible(), `${tag}: email field "${want.email}"`);
          ok(await page.getByPlaceholder(want.name).isVisible(), `${tag}: first name field "${want.name}"`);
          ok((await page.locator('html').getAttribute('lang')) === locale, `${tag}: <html lang> follows the language`);
          const logo = await page.getByTestId('cs1-logo').boundingBox();
          const natural = await page.getByTestId('cs1-logo').evaluate((img) => img.naturalHeight / img.naturalWidth);
          ok(logo && logo.width >= 100 && logo.width <= 160 && Math.abs(logo.height / logo.width - natural) < 0.02, `${tag}: logo drawn at its own proportions (${Math.round(logo?.width)}x${Math.round(logo?.height)})`);
          const privacy = page.getByTestId('cs1-privacy');
          ok((await privacy.getAttribute('href')) === '/profile/privacy-policy', `${tag}: privacy link`);
        }

        const submit = await page.getByTestId('cs1-submit').boundingBox();
        // Contact rows: thin line below the benefits, aligned with the form edges, email/phone/website linked.
        const contact = page.getByTestId('cs1-contact');
        const cbox = await contact.boundingBox();
        const ben = await page.getByTestId('cs1-benefits').boundingBox();
        ok(cbox && cbox.y >= ben.y + ben.height, `${tag}: contact rows below the benefits`);
        ok(cbox && Math.abs(cbox.x - submit.x) < 1 && Math.abs(cbox.x + cbox.width - (submit.x + submit.width)) < 1, `${tag}: contact rows aligned with the form edges`);
        ok((await contact.evaluate((el) => getComputedStyle(el).borderTopWidth)) === '1px', `${tag}: thin line above the contact rows`);
        ok((await page.getByTestId('cs1-contact-email').getAttribute('href')) === `mailto:${CONTACT.email}` && (await page.getByTestId('cs1-contact-email').innerText()).trim() === CONTACT.email, `${tag}: email linked (${CONTACT.email})`);
        ok((await page.getByTestId('cs1-contact-phone').getAttribute('href')) === TEL && (await page.getByTestId('cs1-contact-phone').innerText()).trim() === CONTACT.phone, `${tag}: phone linked (${TEL})`);
        ok((await page.getByTestId('cs1-contact-address').innerText()).trim() === CONTACT.address, `${tag}: address "${CONTACT.address}"`);
        const site = page.getByTestId('cs1-contact-website');
        ok((await site.getAttribute('href')).replace(/\/$/, '') === ('https://' + CONTACT.website.replace(/^https?:\/\//, '')).replace(/\/$/, '') , `${tag}: website linked`);
        const fs = async (id) => parseFloat(await page.getByTestId(id).evaluate((el) => getComputedStyle(el).fontSize));
        ok((await fs('cs1-contact-address')) < (await fs('cs1-contact-email')), `${tag}: address and website in smaller text`);
        const e = await page.getByTestId('cs1-contact-email').boundingBox(); const ph = await page.getByTestId('cs1-contact-phone').boundingBox();
        if (w >= 375) ok(Math.abs(e.y - ph.y) < 2, `${tag}: email and phone on one row`);
        if (BUSINESS_ON) {
          // "Voor ondernemers" directly below the primary button.
          const biz = await page.getByTestId('cs1-business').boundingBox();
          ok(biz.y > submit.y + submit.height && biz.y - (submit.y + submit.height) < 16 && Math.abs(biz.x - submit.x) < 1, `${tag}: business button directly below the sign-up button`);
          ok((await page.getByTestId('cs1-business').getAttribute('href')) === '/business', `${tag}: business button goes to /business (Business page)`);
        } else {
          // Switch off: no business button and no empty gap, the supporting line follows the sign-up button directly.
          ok((await page.getByTestId('cs1-business').count()) === 0, `${tag}: business button hidden (switch off)`);
          const sup = await page.getByTestId('cs1-supporting').boundingBox();
          ok(sup && sup.y > submit.y + submit.height && sup.y - (submit.y + submit.height) < 16, `${tag}: no gap below the sign-up button (${Math.round(sup ? sup.y - submit.y - submit.height : -1)} px)`);
        }
        await page.screenshot({ path: `${SHOTS}/phase1-${locale}-${w}x${h}.png` });
        if (h < 844) await page.screenshot({ path: `${SHOTS}/phase1-${locale}-${w}x${h}-full.png`, fullPage: true });
        await ctx.close();
      }

      // Sign-up flow (stubbed endpoint).
      const { ctx, page, signups } = await open(locale, 390, 844);
      const form = page.getByTestId('early-access-form');
      await form.locator('input[type=email]').fill('not-an-email');
      await page.getByTestId('cs1-submit').click();
      ok((await page.getByTestId('early-access-error').innerText()).length > 0 && signups.length === 0, `${locale}: invalid email refused before sending`);
      await form.locator('input[type=email]').fill(`test-${locale}@example.com`);
      await form.locator('input[autocomplete=given-name]').fill('Noa');
      await page.getByTestId('cs1-submit').click();
      ok(signups.length === 0 && (await page.getByTestId('early-access-error').isVisible()), `${locale}: consent required (nothing sent without it)`);
      await page.screenshot({ path: `${SHOTS}/phase1-${locale}-consent-error.png` });
      await page.getByTestId('early-access-consent').check();
      await page.getByTestId('cs1-submit').click();
      await page.getByTestId('early-access-success').waitFor();
      const s = signups[0] || {};
      ok(signups.length === 1 && s.email === `test-${locale}@example.com` && s.first_name === 'Noa' && s.consent === true && s.locale === locale, `${locale}: one sign-up request with email, first name, consent and language`);
      ok(norm(await page.getByTestId('early-access-success').innerText()).includes(norm(COPY[locale].success)), `${locale}: success message "${COPY[locale].success}"`);
      ok(BUSINESS_ON ? await page.getByTestId('cs1-business').isVisible() : (await page.getByTestId('cs1-business').count()) === 0, `${locale}: business button ${BUSINESS_ON ? 'still shown' : 'still hidden'} after sign-up`);
      ok((await page.getByTestId('cs1-supporting').count()) === 0, `${locale}: supporting line hidden after sign-up (no repeat of the message)`);
      await page.screenshot({ path: `${SHOTS}/phase1-${locale}-success.png` });

      if (BUSINESS_ON) {
        // Business button opens the Business page.
        await page.getByTestId('cs1-business').click();
        await page.waitForURL('**/business', { timeout: 60000 });
        ok(new URL(page.url()).pathname === '/business', `${locale}: "${COPY[locale].business}" opens /business`);
      } else {
        // The Business page stays reachable directly while the button is hidden.
        const r = await page.goto(`${APP}/business`, { waitUntil: 'domcontentloaded', timeout: 60000 });
        ok(r && r.status() === 200 && new URL(page.url()).pathname === '/business', `${locale}: /business still reachable with the button hidden`);
      }
      await ctx.close();
    }
  }
} catch (e) {
  fail++;
  console.log('FAIL  unexpected error:', e.message);
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed. Screenshots: ${SHOTS}`);
process.exit(fail ? 1 : 0);
