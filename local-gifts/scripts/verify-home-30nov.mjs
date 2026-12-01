// Client 30 Nov 2026: Home brand cards + "How LocalGifts works" copy (08 Homepage 6 blocks V3), the "Help me choose" banner (Help me
// choose banner FINAL), Featured row removed in favour of the two #37 carousels (Additional tasks #1), and the copy updates on the three
// brand pages (09 / 10 / 11). NL + EN, 320 / 390 / 1280 px, light + dark. Every API call is mocked in the browser.
//   APP=http://localhost:3100 node scripts/verify-home-30nov.mjs
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

// The production CSS build writes colours as lab(); resolve any CSS colour to "rgb(r, g, b)" through a canvas before matching.
const toRgb = (page, c) => page.evaluate((c) => { if (!c || c.startsWith('rgb')) return c; const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return `rgb(${d[0]}, ${d[1]}, ${d[2]})`; }, c);

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/home-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } };
const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim();

const C = {
  nl: {
    why: [
      ['HET CONCEPT', 'Zoveel te beleven. Zo dichtbij.', 'Ontdek bijzondere Gifts en verborgen pareltjes. Rechtstreeks van lokale ondernemers, met het gemak van veilig online kopen.', 'Ontdek LocalGifts'],
      ['VOOR IEDER MOMENT', 'Elke dag is een reden om iets te geven.', 'Een heerlijke ervaring, een welverdiend verwenmoment of iets om samen naar uit te kijken. Voor een ander of jezelf.', 'Ontdek de mogelijkheden'],
      ['MAAK IEMANDS DAG', 'In enkele minuten gegeven. Voor altijd bewaard.', 'Verras met een unieke Gift Reveal. Maak het persoonlijk met een kaart of video en verstuur wanneer jij wilt.', 'Ervaar de verrassing'],
    ],
    howTitle: 'Zo simpel werkt LocalGifts.', howSub: 'Voor jezelf, voor een ander of om samen te genieten.',
    how: [
      ['01 / ONTDEK', 'Vind jouw ideale Gift.', 'Ontdek lokale winkels, horeca, ervaringen en diensten. Zoek zelf of laat LocalGifts je helpen kiezen.'],
      ['02 / KOOP & GEEF', 'Jouw cadeau, jouw manier.', 'Ontvang de Gift zelf of verstuur deze naar iemand anders. Voeg eventueel een kaart of video toe. Betaal veilig online. Verstuur direct of plan de verzending.'],
      ['03 / BELEEF', 'Van digitaal cadeau naar echt genieten.', 'Gebruik je digitale Gift eenvoudig bij de betreffende ondernemer. Geniet zelf, verras een ander of beleef het samen.'],
    ],
    howCta: 'Zo werkt LocalGifts',
    help: ['Hulp nodig bij het kiezen?', 'Kies een gelegenheid en vertel waar de ander van houdt. Wij zoeken er lokale cadeaus bij.', 'Help mij kiezen'],
    brand: {
      '/ons-verhaal': { pill: 'Het concept', h1: 'Zoveel te beleven. Zo dichtbij.', texts: ['Ontdek bijzondere adresjes, verrassende Gifts en de passie van lokale ondernemers. Het mooiste uit jouw omgeving, op één plek. Rechtstreeks van de ondernemer, veilig online gekocht en binnen enkele minuten geregeld.', 'Ontdek alle Gifts', 'Ontdek iets waar je écht blij van wordt.', 'Een ervaring die je altijd al wilde beleven. Een heerlijk verwenmoment voor jezelf. Of een bijzondere verrassing voor iemand die je dierbaar is. Er valt zoveel te ontdekken, beleven en geven.', 'Had je hier al aan gedacht?', 'Om de hoek zit meer dan je denkt.'] },
      '/om-te-geven-en-te-beleven': { pill: 'Voor ieder moment', h1: 'Elke dag is een reden om iets te geven.', texts: ['Een spontane verrassing, een welverdiend moment voor jezelf of een bijzondere ervaring samen. Maak van iedere dag iets bijzonders met Gifts van lokale ondernemers. Vandaag nog geregeld.', 'Ontdek waar jij zin in hebt', 'Die massage waar je al weken aan denkt. Die workshop die je altijd al wilde proberen. Gun jezelf iets om naar uit te kijken.', 'Een spontaan bedankje, een bijzondere verjaardag of zomaar een verrassing. Maak iemands dag met iets wat écht bij diegene past.', 'Van uitgebreid tafelen tot samen iets nieuws ontdekken. Maak van ‘dat moeten we echt eens doen’ een moment om naar uit te kijken.', 'Alle vrijheid om te geven op jouw manier.', 'Jij kiest de zaak en het bedrag. De ontvanger kiest zelf iets moois.', 'Kies een specifiek cadeau of een complete belevenis. Van een heerlijk ontbijt tot een uitgebreid wellnessarrangement.', 'Beide ontvang je digitaal en gebruik je eenvoudig met je smartphone.', 'Waar maak jij iemand blij mee?'] },
      '/geef-het-op-jouw-manier': { pill: 'Maak iemands dag', h1: 'In enkele minuten gegeven. Voor altijd bewaard.', texts: ['Verras iemand met een unieke cadeau-onthulling, jouw persoonlijke kaart en zelfs een eigen videoboodschap. Direct verstuurd of precies op het juiste moment. Een bijzondere herinnering om opnieuw te beleven.', 'Ervaar de Gift Reveal', 'Niemand geeft het zoals jij.', 'Een persoonlijke kaart, een paar woorden die alleen jij kunt schrijven of een videoboodschap die iemand laat glimlachen. Een persoonlijke herinnering die ook na het beleven van de Gift bewaard blijft.', 'Een digitale envelop, speciaal voor jou. Met een persoonlijke kaart als die is toegevoegd.', 'Persoonlijke woorden van iemand die aan je denkt.', 'Jij bepaalt hoe je geeft.'] },
    },
  },
  en: {
    why: [
      ['THE CONCEPT', 'So much to discover. So close to home.', 'Discover unique Gifts and hidden gems. Buy directly from local businesses, with the convenience of secure online shopping.', 'Discover LocalGifts'],
      ['FOR EVERY MOMENT', 'Every day is a reason to give.', 'A wonderful experience, a well-deserved treat or something to look forward to together. For someone else or yourself.', 'Explore the possibilities'],
      ['MAKE SOMEONE’S DAY', 'Given in minutes. Kept forever.', 'Surprise someone with a unique Gift Reveal. Personalise it with a card or video and send it whenever you like.', 'Experience the surprise'],
    ],
    howTitle: "It's that simple with LocalGifts.", howSub: 'For yourself, for someone else or to enjoy together.',
    how: [
      ['01 / DISCOVER', 'Find your perfect Gift.', 'Discover local shops, food & drink, experiences and services. Explore on your own or let LocalGifts help you find the perfect match.'],
      ['02 / BUY & GIVE', 'Your Gift, your way.', 'Receive the Gift yourself or send it to someone else. Add a personal card or video if you wish. Pay securely online. Send instantly or schedule delivery.'],
      ['03 / ENJOY', 'From digital Gift to real-life experiences.', 'Simply redeem your digital Gift at the participating business. Treat yourself, surprise someone else or enjoy it together.'],
    ],
    howCta: 'How LocalGifts works',
    help: ['Need help choosing a gift?', 'Pick an occasion and tell us what they like. We’ll suggest local gifts that fit.', 'Help me choose'],
    brand: {
      '/ons-verhaal': { pill: 'The concept', h1: 'So much to discover. So close to home.', texts: ['Discover hidden gems, surprising Gifts and passionate local businesses. The best of your local area, all in one place. Buy directly from local businesses, shop securely online and have it all arranged in minutes.', 'Discover all Gifts', 'Discover something that truly makes you happy.', 'An experience you’ve always wanted to try. A well-deserved treat for yourself. Or a special surprise for someone you care about. There’s so much to discover, enjoy and give.', 'Have you thought of these?'] },
      '/om-te-geven-en-te-beleven': { pill: 'For every moment', h1: 'Every day is a reason to give.', texts: ['A spontaneous surprise, a well-deserved treat for yourself or a special experience together. Make every day a little more special with Gifts from local businesses. Ready in minutes.', 'Discover what you’d love', 'That massage you’ve been thinking about for weeks. That workshop you’ve always wanted to try. Give yourself something to look forward to.', 'A spontaneous thank-you, a special birthday or a surprise just because. Make someone’s day with something they’ll truly love.', 'From a wonderful meal to discovering something new together. Turn ‘we really should do that sometime’ into something to look forward to.', 'Give it your way.', 'You choose the business and the amount. The recipient chooses something special.', 'Choose a specific Gift or a complete experience. From a delicious breakfast to an indulgent wellness package.', 'Both are delivered digitally and can easily be redeemed using a smartphone.', 'What would make someone smile?'] },
      '/geef-het-op-jouw-manier': { pill: 'Make someone’s day', h1: 'Given in minutes. Kept forever.', texts: ['Surprise someone with a unique Gift Reveal, a personal card and even your own video message. Send it instantly or at just the right moment. A special memory to relive again and again.', 'Experience the Gift Reveal', 'No one gives quite like you.', 'A personal card, a few words only you could write or a video message that makes someone smile. A personal memory to treasure long after the Gift has been enjoyed.', 'A digital envelope, just for you. With a personal card if added.', 'Personal words from someone thinking of you.', 'You decide how to give.'] },
    },
  },
};
const OLD = ['Mooie vondsten, dichtbij huis.', 'Lovely finds, close to home.', 'Drie simpele stappen', 'Three simple steps', 'Vind het perfecte cadeau', 'Find the perfect gift', 'HULP NODIG BIJ KIEZEN', 'NEED HELP CHOOSING', 'HOE LOCALGIFTS WERKT', 'HOW LOCALGIFTS WORKS', 'Uitgelichte Gifts', 'Featured Gifts'];

const gift = (id, title) => ({ id, type: 'offer', title_nl: title, title_en: title, price_cents: 5000, value_cents: null, image_url: null, images: [], location: { id: 'l1', name: 'Zaak', city: { name: 'Haarlem' } }, availability_state: 'live', is_available: true });
const SEASONAL = { key: 'kerst', kind: 'seasonal', title: { nl: 'Verras iemand met kerst', en: 'Surprise someone this Christmas' }, subtitle: { nl: 'Sub', en: 'Sub' }, see_all_href: '/give/occasions/kerst', background_image_url: null, gifts: [gift('s1', 'Kerstdiner'), gift('s2', 'Kerstpakket')] };
const EVERGREEN = { key: 'blij', kind: 'evergreen', title: { nl: 'Cadeaus om blij van te worden', en: 'Gifts to make someone happy' }, subtitle: { nl: 'Sub', en: 'Sub' }, see_all_href: '/discover', background_image_url: null, gifts: [gift('e1', 'Bloemen'), gift('e2', 'Wellness')] };
const CATS = [{ id: '3a62bb74-0808-4bdd-b94b-b4dd20bbe4dc', name: 'Shops', name_nl: 'Winkels', is_active: true, sort_order: 1, description_nl: 'x', description_en: 'x' }];

const browser = await chromium.launch();
async function open({ width, locale, theme = 'light', rows = { seasonal: null, evergreen: EVERGREEN } }) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  await ctx.addInitScript(({ l, th }) => { localStorage.setItem('lg_locale', l); localStorage.setItem('lg-theme', th); sessionStorage.setItem('lg-intro-seen', '1'); localStorage.setItem('lg-onboarding-seen', '1'); }, { l: locale, th: theme });
  const seen = { gifts: 0 };
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    if (url.port !== '3001') return url.hostname === 'localhost' ? route.continue() : route.abort();
    if (req.method() === 'OPTIONS') return json({});
    if (url.pathname === '/api/lg/home/carousels') return json(rows);
    if (url.pathname === '/api/categories') return json(CATS);
    if (url.pathname === '/api/lg/reference-location') return json({ label: 'Haarlem', lat: 52.38, lng: 4.64 });
    if (url.pathname === '/api/lg/gifts') { seen.gifts += 1; return json({ gifts: [gift('p1', 'Populair')] }); }
    if (url.pathname === '/api/business/me') return json({}, 401);
    if (url.pathname.startsWith('/api/lg/cms')) return json({});
    return json([]);
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  return { ctx, page, errs, seen };
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// ── Home ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (const locale of ['nl', 'en']) {
  const L = C[locale];
  for (const width of [320, 390, 1280]) {
    for (const theme of ['light', 'dark']) {
      const tag = `home ${locale} ${width}px ${theme}`;
      const { ctx, page, errs, seen } = await open({ width, locale, theme });
      await page.goto(`${APP}/home`, { waitUntil: 'networkidle', timeout: 120000 });
      await page.getByTestId('home-why').waitFor({ timeout: 30000 });
      await page.waitForFunction((l) => document.documentElement.lang === l, locale, { timeout: 10000 }).catch(() => {});
      if (theme === 'dark') ok(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${tag}: dark mode on`);

      // 01 brand cards: copy, CTA, destination, photos and order unchanged
      const why = await page.getByTestId('home-why-card').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('p, h3, a')].map((x) => x.innerText.replace(/\s+/g, ' ').trim())));
      ok(JSON.stringify(why) === JSON.stringify(L.why), `${tag}: brand cards copy (${JSON.stringify(why)})`);
      const whyHrefs = await page.getByTestId('home-why-link').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      ok(JSON.stringify(whyHrefs) === JSON.stringify(['/ons-verhaal', '/om-te-geven-en-te-beleven', '/geef-het-op-jouw-manier']), `${tag}: CTA 1/2/3 -> concept / every moment / make someone's day (${whyHrefs})`);
      const whyImgs = await page.getByTestId('home-why-card').evaluateAll((els) => els.map((e) => decodeURIComponent(e.querySelector('img')?.getAttribute('src') ?? '')));
      ok(['why-concept-shop-owner', 'why-moment-lunch', 'why-day-gift-reveal'].every((f, i) => whyImgs[i].includes(f)), `${tag}: brand card photos (client originals, 1 Dec #4), same order`);
      const ctaColor = await toRgb(page, await page.getByTestId('home-why-link').first().evaluate((e) => getComputedStyle(e).color));
      ok(/^rgb\((1[5-9]\d|2\d\d), \d{1,2}, \d{1,2}\)$/.test(ctaColor) || theme === 'dark', `${tag}: card CTA red (${ctaColor})`);

      // 02 how it works: title + sub, no label, three steps, photos, CTA
      const how = page.getByTestId('home-how');
      const sec = norm(await how.innerText());
      ok(sec.startsWith(L.howTitle) && sec.includes(L.howSub), `${tag}: how-it-works title first + subtitle (${sec.slice(0, 90)})`);
      const steps = await page.getByTestId('home-how-step').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('p, h3')].map((x) => x.innerText.replace(/\s+/g, ' ').trim())));
      ok(JSON.stringify(steps) === JSON.stringify(L.how), `${tag}: three steps copy (${JSON.stringify(steps)})`);
      const stepImgs = await page.getByTestId('home-how-step').evaluateAll((els) => els.map((e) => decodeURIComponent(e.querySelector('img')?.getAttribute('src') ?? '')));
      ok(['how-step-1-discover', 'how-step-2-buy-give', 'how-step-3-enjoy'].every((f, i) => stepImgs[i].includes(f)), `${tag}: step images (client originals, 1 Dec #5), same order`);
      const cta = page.getByTestId('home-how-cta');
      ok(norm(await cta.innerText()) === L.howCta && await cta.getAttribute('href') === '/hoe-localgifts-werkt', `${tag}: section CTA -> /hoe-localgifts-werkt`);

      // Help me choose banner
      const banner = page.getByTestId('home-assistant');
      await banner.scrollIntoViewIfNeeded(); await page.waitForTimeout(800);
      const b = await banner.evaluate((el) => {
        const r = (x) => x.getBoundingClientRect();
        const img = el.querySelector('[data-testid=home-assistant-image] img'); const box = r(el.querySelector('[data-testid=home-assistant-image]'));
        const btn = el.querySelector('[data-testid=home-assistant-cta]'); const card = r(el);
        return { bg: getComputedStyle(el).backgroundColor, upper: [...el.querySelectorAll('p, h2')].filter((p) => getComputedStyle(p).textTransform === 'uppercase').length,
          src: img?.getAttribute('src') ?? '', loaded: !!img && img.complete && img.naturalWidth > 0, fit: img ? getComputedStyle(img).objectFit : '',
          sq: Math.abs(box.width - box.height) <= 1, inside: box.left >= card.left - 0.5 && box.right <= card.right + 0.5 && box.top >= card.top - 0.5 && box.bottom <= card.bottom + 0.5,
          textLeft: r(btn).right <= box.left + 0.5 && r(el.querySelector('h2')).right <= box.left + 0.5, btnBg: getComputedStyle(btn).backgroundColor, w: Math.round(box.width), h: Math.round(card.height),
          headColor: getComputedStyle(el.querySelector('h2')).color };
      });
      ok(b.bg === 'rgb(253, 228, 227)', `${tag}: banner background = the photo's pale pink (${b.bg})`);
      ok(b.upper === 0, `${tag}: no uppercase label`);
      ok(norm(await banner.locator('h2').innerText()) === L.help[0] && norm(await banner.getByTestId('home-assistant-body').innerText()) === L.help[1] && norm(await banner.getByTestId('home-assistant-cta').innerText()) === L.help[2], `${tag}: banner copy`);
      ok(/help-choose-gift\.jpg/.test(decodeURIComponent(b.src)) && b.loaded && b.fit === 'contain', `${tag}: gift image loaded, shown whole (${b.fit})`);
      ok(b.sq && b.inside, `${tag}: image square and fully inside the banner (${b.w}px)`);
      ok(b.textLeft, `${tag}: heading + CTA left, image right`);
      b.btnBg = await toRgb(page, b.btnBg); b.bg = await toRgb(page, b.bg); b.headColor = await toRgb(page, b.headColor);
      ok(/^rgb\(2\d\d, \d{1,2}, \d{1,2}\)$/.test(b.btnBg), `${tag}: red CTA (${b.btnBg})`);
      ok(b.headColor !== 'rgb(255, 255, 255)' && !/^rgb\(2[3-5]\d, 2[3-5]\d, 2[3-5]\d\)$/.test(b.headColor), `${tag}: heading readable on the pink (${b.headColor})`);
      ok(b.h <= (width < 360 ? 260 : width < 640 ? 230 : 320), `${tag}: banner compact (${b.h}px tall)`);
      await banner.screenshot({ path: `${SHOTS}/banner-${locale}-${width}-${theme}.png` });

      // Featured row gone; evergreen only (no seasonal campaign)
      ok(await page.getByTestId('home-featured').count() === 0, `${tag}: no Featured row`);
      ok(await page.getByTestId('home-carousel-seasonal').count() === 0 && await page.getByTestId('home-carousel-evergreen').count() === 1, `${tag}: no active campaign -> evergreen only`);
      ok(seen.gifts === 0, `${tag}: no Featured Gifts request any more`);
      for (const o of OLD) ok(!(await page.locator('main').innerText()).includes(o), `${tag}: old copy "${o}" gone`);
      ok(await noHScroll(page), `${tag}: no horizontal scroll`);
      if (width !== 1280) await page.screenshot({ path: `${SHOTS}/home-${locale}-${width}-${theme}.png`, fullPage: true });
      else await page.screenshot({ path: `${SHOTS}/home-${locale}-desktop-${theme}.png`, fullPage: true });

      if (width === 390 && theme === 'light') {
        await banner.getByTestId('home-assistant-cta').click();
        await page.waitForURL('**/give/wish**', { timeout: 30000 }).catch(() => {});
        ok(new URL(page.url()).pathname === '/give/wish', `${tag}: banner CTA opens Give Step 1 (${page.url()})`);
        await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
        const card3 = page.getByTestId('home-why-card').nth(2); await card3.scrollIntoViewIfNeeded();
        const box = await card3.boundingBox(); await page.mouse.click(box.x + 20, box.y + box.height / 2);
        await page.waitForURL('**/geef-het-op-jouw-manier', { timeout: 30000 }).catch(() => {});
        ok(page.url().endsWith('/geef-het-op-jouw-manier'), `${tag}: tapping card 3 opens the make-someone's-day page (${page.url()})`);
      }
      ok(errs.length === 0, `${tag}: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}

// ── Carousels: seasonal only while its campaign is active (server returns it), evergreen always, nothing when both are empty ──
for (const [name, rows, want] of [
  ['campaign active', { seasonal: SEASONAL, evergreen: EVERGREEN }, ['home-carousel-seasonal', 'home-carousel-evergreen']],
  ['no campaign', { seasonal: null, evergreen: EVERGREEN }, ['home-carousel-evergreen']],
  ['both empty', { seasonal: null, evergreen: { ...EVERGREEN, gifts: [] } }, []],
]) {
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl', rows });
  await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
  await page.getByTestId('home-why').waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  const got = await page.locator('[data-testid=home-carousel-seasonal], [data-testid=home-carousel-evergreen]').evaluateAll((els) => els.map((e) => e.dataset.testid));
  ok(JSON.stringify(got) === JSON.stringify(want), `carousels ${name}: ${JSON.stringify(got)}`);
  ok(await page.getByTestId('home-featured').count() === 0, `carousels ${name}: no Featured row`);
  if (!want.length) ok(await page.getByTestId('home-carousels').count() === 0, `carousels ${name}: no empty section or placeholder`);
  ok(errs.length === 0, `carousels ${name}: no page errors`);
  await ctx.close();
}

// ── Brand pages (copy updates only) + demo Gift Reveal stays reachable ──
for (const locale of ['nl', 'en']) {
  for (const width of [320, 390, 1280]) {
    for (const path of ['/ons-verhaal', '/om-te-geven-en-te-beleven', '/geef-het-op-jouw-manier']) {
      const want = C[locale].brand[path]; const tag = `brand ${path} ${locale} ${width}px`;
      const { ctx, page, errs } = await open({ width, locale });
      await page.goto(`${APP}${path}`, { waitUntil: 'networkidle', timeout: 120000 });
      await page.getByTestId('brand-hero').waitFor({ timeout: 30000 });
      await page.waitForFunction((l) => document.documentElement.lang === l, locale, { timeout: 10000 }).catch(() => {});
      const hero = page.getByTestId('brand-hero');
      ok(norm(await page.locator('h1').innerText()) === want.h1, `${tag}: h1 (${norm(await page.locator('h1').innerText())})`);
      ok(norm(await hero.innerText()).startsWith(want.pill) || norm(await hero.innerText()).includes(want.pill), `${tag}: pill "${want.pill}"`);
      const all = norm(await page.getByTestId('brand-page').innerText());
      for (const x of want.texts) ok(all.includes(x), `${tag}: "${x.slice(0, 50)}"`);
      ok(await noHScroll(page), `${tag}: no horizontal scroll`);
      const TITLES = { '/ons-verhaal': 'Het concept', '/om-te-geven-en-te-beleven': 'Voor ieder moment', '/geef-het-op-jouw-manier': 'Maak iemands dag' };
      ok((await page.title()).includes(TITLES[path]), `${tag}: page title renamed (${await page.title()})`);
      if (path === '/geef-het-op-jouw-manier') {
        ok(await page.getByTestId('brand-hero-demo-cta').getAttribute('href') === '/demo-reveal' && await page.getByTestId('brand-demo-cta').getAttribute('href') === '/demo-reveal', `${tag}: Gift Reveal CTAs -> /demo-reveal`);
      }
      if (width === 390) await page.screenshot({ path: `${SHOTS}/brand${path.replace(/\//g, '-')}-${locale}.png`, fullPage: true });
      ok(errs.length === 0, `${tag}: no page errors ${errs.slice(0, 2).join(' | ')}`);
      await ctx.close();
    }
  }
}
{
  const { ctx, page, errs } = await open({ width: 390, locale: 'nl' });
  await page.goto(`${APP}/geef-het-op-jouw-manier`, { waitUntil: 'networkidle' });
  await page.getByTestId('brand-hero-demo-cta').click();
  await page.waitForURL('**/demo-reveal', { timeout: 30000 }).catch(() => {});
  await page.getByTestId('demo-reveal').waitFor({ timeout: 30000 }).catch(() => {});
  ok(new URL(page.url()).pathname === '/demo-reveal' && await page.getByTestId('demo-reveal').count() === 1, `demo Gift Reveal reachable from the brand page (${page.url()})`);
  ok(errs.length === 0, `demo reveal: no page errors ${errs.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

// Consumer menu: the three brand pages carry the new names, URLs unchanged
for (const locale of ['nl', 'en']) {
  const { ctx, page, errs } = await open({ width: 390, locale });
  await page.goto(`${APP}/home`, { waitUntil: 'networkidle' });
  await page.getByTestId('nav-menu').click();
  await page.getByTestId('menu-group-about').click();
  await page.getByTestId('menu-story').waitFor({ timeout: 10000 }).catch(() => {});
  const want = locale === 'nl' ? ['Het concept', 'Voor ieder moment', 'Maak iemands dag'] : ['The concept', 'For every moment', 'Make someone’s day'];
  const rows = [];
  for (const id of ['menu-story', 'menu-give-experience', 'menu-your-way']) {
    const el = page.getByTestId(id);
    rows.push([norm(await el.innerText().catch(() => '')), await el.getAttribute('href').catch(() => null)]);
  }
  ok(JSON.stringify(rows.map((r) => r[0])) === JSON.stringify(want), `menu ${locale}: brand page names renamed (${JSON.stringify(rows)})`);
  ok(JSON.stringify(rows.map((r) => r[1])) === JSON.stringify(['/ons-verhaal', '/om-te-geven-en-te-beleven', '/geef-het-op-jouw-manier']), `menu ${locale}: URLs unchanged`);
  ok(errs.length === 0, `menu ${locale}: no page errors`);
  await ctx.close();
}

await browser.close();
for (const f of fails) console.log(`FAIL  ${f}`);
console.log(`\n${pass} passed, ${fail} failed  (screenshots: ${SHOTS})`);
process.exit(fail ? 1 : 0);
