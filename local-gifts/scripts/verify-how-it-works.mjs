// "How LocalGifts works" (client pack How_It_Works_MASTER_V4, 26 Nov 2026): the dedicated page (hero, three step cards, Gift Reveal
// strip opening the demo Gift Reveal, four benefits, closing CTAs) and the homepage three-step section that links to it. NL + EN copy word
// for word, Discover / Give links, demo Reveal link, layout at 320 / 390 / 1280 px, no horizontal scroll, no page errors. API mocked.
//   APP=http://localhost:3100 node scripts/verify-how-it-works.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/how-it-works-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };

const T = {
  nl: {
    pill: 'Hoe LocalGifts werkt', title: 'Ontdekken. Kiezen. Genieten.', sub: 'Bijzondere cadeaus van lokale ondernemers.',
    body: 'Originele, smaakvolle en unieke cadeaus. Voor jezelf, voor iemand anders of om samen te genieten.', heroCta: 'Ontdek Gifts',
    steps: [['01', 'Ontdekken', 'Laat je inspireren door originele cadeaus, leuke ervaringen en lokale ondernemers. Zoek zelf of laat ons je helpen kiezen.'],
      ['02', 'Kiezen', 'Geef het op jouw manier. Kies voor jezelf of iemand anders, voeg desgewenst een kaart of video toe en betaal veilig online.'],
      ['03', 'Genieten', 'Ontvangen, uitpakken en genieten. Gebruik je Gift eenvoudig met de QR-code of cadeaucode.']],
    reveal: ['De LocalGifts Gift Reveal', 'Laat iemand jouw cadeau op een bijzondere manier uitpakken, met een persoonlijke kaart en eventueel een videoboodschap.', 'Bekijk de Gift Reveal'],
    benefits: [['Zelf kiezen', 'Een tegoed om zelf te besteden, ook in delen.'], ['Verrassing', 'Een specifiek cadeau of een bijzondere ervaring.'],
      ['Voor jezelf of een ander', 'Zelf ontvangen, samen genieten of cadeau versturen.'], ['Flexibel gebruiken', 'In de zaak, afhalen, bezorgen of aan huis, afhankelijk van de Gift.']],
    closing: ['Bijzondere cadeaus. Gewoon dichtbij.', 'Ontdek Gifts', 'Help mij kiezen'],
    // homepage section: client's Homepage 6 blocks V3 (30 Nov 2026), no uppercase label any more
    home: { title: 'Zo simpel werkt LocalGifts.', sub: 'Voor jezelf, voor een ander of om samen te genieten.',
      steps: [['01 / Ontdek', 'Vind jouw ideale Gift.', 'Ontdek lokale winkels, horeca, ervaringen en diensten. Zoek zelf of laat LocalGifts je helpen kiezen.'],
        ['02 / Koop & geef', 'Jouw cadeau, jouw manier.', 'Ontvang de Gift zelf of verstuur deze naar iemand anders. Voeg eventueel een kaart of video toe. Betaal veilig online. Verstuur direct of plan de verzending.'],
        ['03 / Beleef', 'Van digitaal cadeau naar echt genieten.', 'Gebruik je digitale Gift eenvoudig bij de betreffende ondernemer. Geniet zelf, verras een ander of beleef het samen.']],
      cta: 'Zo werkt LocalGifts', noLabel: 'HOE LOCALGIFTS WERKT' },
  },
  en: {
    pill: 'How LocalGifts works', title: 'Discover. Choose. Enjoy.', sub: 'Special gifts from local businesses.',
    body: 'Discover original gifts, delicious treats and memorable experiences. For yourself, someone else or a moment together.', heroCta: 'Explore Gifts',
    steps: [['01', 'Discover', 'Find inspiration in original gifts, memorable experiences and local businesses. Browse or let us help you choose.'],
      ['02', 'Choose', 'Make it your own. Choose for yourself or someone else, add a card or video if you like, and pay securely online.'],
      ['03', 'Enjoy', 'Receive, unwrap and enjoy. Simply use your Gift with its QR code or gift code.']],
    reveal: ['The LocalGifts Gift Reveal', 'Make unwrapping part of the surprise with a personal card and an optional video message.', 'Watch the Gift Reveal'],
    benefits: [['Choice', 'Credit to spend as you wish, even across multiple visits.'], ['Surprise', 'A specific gift or a memorable experience.'],
      ['For yourself or someone else', 'Receive it yourself, enjoy it together or send it as a gift.'], ['Flexible ways to enjoy', 'At the business, pickup, delivery or at your location, depending on the Gift.']],
    closing: ['Special gifts. Close to home.', 'Explore Gifts', 'Help me choose'],
    home: { title: "It's that simple with LocalGifts.", sub: 'For yourself, for someone else or to enjoy together.',
      steps: [['01 / Discover', 'Find your perfect Gift.', 'Discover local shops, food & drink, experiences and services. Explore on your own or let LocalGifts help you find the perfect match.'],
        ['02 / Buy & give', 'Your Gift, your way.', 'Receive the Gift yourself or send it to someone else. Add a personal card or video if you wish. Pay securely online. Send instantly or schedule delivery.'],
        ['03 / Enjoy', 'From digital Gift to real-life experiences.', 'Simply redeem your digital Gift at the participating business. Treat yourself, surprise someone else or enjoy it together.']],
      cta: 'How LocalGifts works', noLabel: 'HOW LOCALGIFTS WORKS' },
  },
};
const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

const browser = await chromium.launch();
async function open({ width, locale }) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await ctx.addInitScript((l) => { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, locale);
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/home/carousels') return json({ seasonal: null, evergreen: null });
    if (url.pathname === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs };
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

for (const locale of ['nl', 'en']) {
  const L = T[locale];
  for (const width of [320, 390, 1280]) {
    const tag = `${locale} ${width}px`;
    // dedicated page
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/hoe-localgifts-werkt`, { waitUntil: 'networkidle', timeout: 120000 });
      await page.getByTestId('hiw-hero').waitFor({ timeout: 30000 });
      await page.waitForFunction((l) => document.documentElement.lang === l, locale, { timeout: 10000 }).catch(() => {});
      const hero = norm(await page.getByTestId('hiw-hero').innerText());
      ok([L.pill, L.title, L.sub, L.body, L.heroCta].every((x) => hero.includes(x)), `${tag} hero copy (${hero.slice(0, 160)})`);
      ok(await page.locator('h1').count() === 1, `${tag} one h1`);
      ok((await page.getByTestId('hiw-hero-cta').getAttribute('href')) === '/discover', `${tag} hero CTA -> Discover`);
      const steps = page.getByTestId('hiw-step');
      ok(await steps.count() === 3, `${tag} three step cards`);
      for (let i = 0; i < 3; i += 1) {
        const txt = norm(await steps.nth(i).innerText());
        ok(L.steps[i].every((x) => txt.includes(x)), `${tag} step ${i + 1} copy (${txt.slice(0, 120)})`);
      }
      await steps.nth(2).scrollIntoViewIfNeeded(); await page.waitForTimeout(900); // let the fade-up finish
      const boxes = await steps.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y + window.scrollY), w: Math.round(r.width), h: Math.round(r.height) }; }));
      if (width >= 1024) ok(Math.abs(boxes[0].y - boxes[1].y) <= 1 && Math.abs(boxes[1].y - boxes[2].y) <= 1 && Math.abs(boxes[0].w - boxes[2].w) <= 1 && Math.abs(boxes[0].h - boxes[2].h) <= 1, `${tag} desktop: three equal cards in one row ${JSON.stringify(boxes)}`);
      else ok(boxes[0].y < boxes[1].y && boxes[1].y < boxes[2].y, `${tag} phone: cards stacked in order`);
      const reveal = norm(await page.getByTestId('hiw-reveal').innerText());
      ok(L.reveal.every((x) => reveal.includes(x)), `${tag} Reveal strip copy (${reveal})`);
      const benefits = page.getByTestId('hiw-benefit');
      ok(await benefits.count() === 4, `${tag} four benefits`);
      for (let i = 0; i < 4; i += 1) {
        const txt = norm(await benefits.nth(i).innerText());
        ok(L.benefits[i].every((x) => txt.includes(x)), `${tag} benefit ${i + 1} copy (${txt})`);
      }
      const bb = await benefits.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      if (width >= 1024) ok(new Set(bb).size === 1, `${tag} desktop: benefits in one row`);
      else ok(bb[0] === bb[1] && bb[2] === bb[3] && bb[2] > bb[0], `${tag} phone: benefits 2 x 2 (${bb})`);
      const closing = norm(await page.getByTestId('hiw-closing').innerText());
      ok(L.closing.every((x) => closing.includes(x)), `${tag} closing copy`);
      ok((await page.getByTestId('hiw-closing-explore').getAttribute('href')) === '/discover' && (await page.getByTestId('hiw-closing-help').getAttribute('href')) === '/give', `${tag} closing CTAs -> Discover / Give`);
      ok(await page.getByTestId('hiw-skyline').count() === 1, `${tag} skyline`);
      // order: hero, steps, reveal, benefits, closing
      const order = await page.evaluate(() => ['hiw-hero', 'hiw-steps', 'hiw-reveal', 'hiw-benefits', 'hiw-closing'].map((id) => document.querySelector(`[data-testid=${id}]`).getBoundingClientRect().top + window.scrollY));
      ok(order.every((v, i) => i === 0 || v > order[i - 1]), `${tag} section order`);
      // no clipped text: every heading / paragraph fits its box
      const clipped = await page.evaluate(() => [...document.querySelectorAll('[data-testid=brand-page] h1, [data-testid=brand-page] h2, [data-testid=brand-page] h3, [data-testid=brand-page] p, [data-brand-cta]')].filter((e) => !e.classList.contains('sr-only') && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.slice(0, 40)));
      ok(clipped.length === 0, `${tag} no clipped text ${JSON.stringify(clipped)}`);
      ok(await noHScroll(page), `${tag} no horizontal scroll`);
      await page.screenshot({ path: `${SHOTS}/page-${width}-${locale}.png`, fullPage: true });
      // Gift Reveal strip opens the interactive demo Reveal (27 Nov: the brand page's Reveal is the example)
      ok(await page.getByTestId('hiw-reveal-cta').getAttribute('href') === '/demo-reveal', `${tag} Watch the Gift Reveal links to /demo-reveal`);
      ok(await page.getByTestId('hiw-reveal-phone').getAttribute('href') === '/demo-reveal', `${tag} Reveal image links to /demo-reveal`);
      const imgOk = await page.getByTestId('hiw-reveal-phone').locator('img').evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false);
      ok(imgOk, `${tag} Reveal example image loads`);
      await page.getByTestId('hiw-reveal-cta').click();
      await page.waitForURL('**/demo-reveal', { timeout: 10000 }).catch(() => {});
      ok(new URL(page.url()).pathname === '/demo-reveal', `${tag} click opens the demo Reveal (${page.url()})`);
      ok(errs.length === 0, `${tag} page: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
    // homepage section
    {
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}/home`, { waitUntil: 'networkidle', timeout: 120000 });
      await page.getByTestId('home-how').waitFor({ timeout: 30000 });
      await page.waitForFunction((l) => document.documentElement.lang === l, locale, { timeout: 10000 }).catch(() => {});
      const sec = norm(await page.getByTestId('home-how').innerText());
      ok([L.home.title, L.home.sub, L.home.cta].every((x) => sec.toUpperCase().includes(x.toUpperCase())), `${tag} home section intro + CTA (${sec.slice(0, 160)})`);
      ok(!sec.startsWith(L.home.noLabel), `${tag} home section: no uppercase label above the title`);
      const cards = page.getByTestId('home-how-step');
      ok(await cards.count() === 3, `${tag} home: three steps`);
      for (let i = 0; i < 3; i += 1) {
        const txt = norm(await cards.nth(i).innerText());
        ok(L.home.steps[i].every((x) => txt.toUpperCase().includes(x.toUpperCase())), `${tag} home step ${i + 1} copy (${txt.slice(0, 140)})`);
      }
      const hrefs = await page.locator('[data-testid=home-how-link], [data-testid=home-how-cta]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      ok(hrefs.length === 4 && hrefs.every((h) => h === '/hoe-localgifts-werkt'), `${tag} every home card + CTA -> the page (${hrefs})`);
      ok(await page.locator('footer a[href="/hoe-localgifts-werkt"]').count() >= 1, `${tag} home footer link -> the page`);
      ok(await noHScroll(page), `${tag} home: no horizontal scroll`);
      await page.getByTestId('home-how').screenshot({ path: `${SHOTS}/home-${width}-${locale}.png` });
      if (width === 390) {
        // a tap anywhere on a card opens the page (stretched link)
        const box = await cards.nth(1).boundingBox();
        await page.mouse.click(box.x + 20, box.y + box.height / 2);
        await page.waitForURL('**/hoe-localgifts-werkt', { timeout: 30000 }).catch(() => {});
        ok(page.url().endsWith('/hoe-localgifts-werkt'), `${tag} tapping a home card opens the page (${page.url()})`);
        await page.getByTestId('hiw-hero').waitFor({ timeout: 30000 }).catch(() => {});
        await page.getByTestId('hiw-closing-help').click();
        await page.waitForURL('**/give**', { timeout: 30000 }).catch(() => {});
        ok(new URL(page.url()).pathname.startsWith('/give'), `${tag} Help me choose opens Give (${page.url()})`);
      }
      ok(errs.length === 0, `${tag} home: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
