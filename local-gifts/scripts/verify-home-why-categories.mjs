/**
 * Review #41 (#46 Why LocalGifts + #48 category backgrounds) - real browser check on Home, NL and EN, phone and desktop.
 */
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (n, c, x) => { console.log(c ? 'PASS' : 'FAIL', n, c ? '' : (x ?? '')); c ? pass++ : fail++; };
const COPY = {
  nl: { label: 'WAAROM LOCALGIFTS', h: 'Geef iets dat écht bij ze past.', sub: 'Van goede lokale zaken, gewoon bij jou in de buurt.',
    titles: ['Die ene plek.', 'Altijd iets dat past.', 'Meer dan een cadeau.', 'Verstuur wanneer je wilt.', 'Geef lokaal. Maak impact.'],
    bodies: ['Van je favoriete restaurant, die bijzondere winkel of dat verborgen pareltje. Geef het cadeau.', 'Weet je niet wat je moet geven? Wij helpen je iets vinden waar iemand écht blij van wordt.', 'Geef tegoed, een diner, behandeling of iets om te doen.', 'Verras iemand direct of plan je cadeau voor een bijzonder moment.', 'Met ieder cadeau steun je lokale ondernemers bij jou in de buurt.'], photo4: 'why-lg-4-nl' },
  en: { label: 'WHY LOCALGIFTS', h: 'Give something that truly fits.', sub: 'From great local businesses, right around you.',
    titles: ['That special place.', 'Always something that fits.', 'More than a gift.', 'Send it whenever you want.', 'Support local. Make an impact.'],
    bodies: ['From their favorite restaurant, that unique shop or a hidden gem. Give it as a gift.', 'Not sure what to give? We help you find something that truly suits them.', 'Give credit for a dinner, a treatment or something to do.', 'Surprise someone right away or plan your gift for a special moment.', 'With every gift you support local businesses in your neighborhood.'], photo4: 'why-lg-4-en' },
};
const b = await chromium.launch();
for (const loc of ['nl', 'en']) for (const [vn, vp] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
  const ctx = await b.newContext({ viewport: vp });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1'); } catch {} }, loc);
  const p = await ctx.newPage();
  await p.goto(`${BASE}/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForSelector('text=' + COPY[loc].label, { timeout: 60000 });
  await p.waitForTimeout(1500);
  const text = await p.evaluate(() => document.body.innerText);
  const C = COPY[loc];
  const tag = `${loc}/${vn}`;
  check(`${tag}: header copy`, text.includes(C.label) && text.includes(C.h) && text.includes(C.sub));
  check(`${tag}: five titles + approved bodies, in order`, C.titles.every((t) => text.includes(t)) && C.bodies.every((t) => text.replace(/\s+/g, ' ').includes(t)) && C.titles.map((t) => text.indexOf(t)).every((v, i, a) => i === 0 || v > a[i - 1]));
  const imgs = await p.$$eval('img[src*="why-lg-"]', (is) => is.map((i) => ({ src: i.getAttribute('src'), br: getComputedStyle(i).borderRadius, w: Math.round(i.getBoundingClientRect().width), h: Math.round(i.getBoundingClientRect().height) })));
  check(`${tag}: five circular photos`, imgs.length === 5 && imgs.every((i) => i.br.includes('9999') || parseFloat(i.br) >= i.w / 2 - 1) && imgs.every((i) => Math.abs(i.w - i.h) <= 1), JSON.stringify(imgs.map((i) => i.br)));
  check(`${tag}: photo 4 is the ${loc.toUpperCase()} one`, imgs.some((i) => decodeURIComponent(i.src).includes(C.photo4)) && !imgs.some((i) => decodeURIComponent(i.src).includes(loc === 'nl' ? 'why-lg-4-en' : 'why-lg-4-nl')), JSON.stringify(imgs.map((i) => i.src)));
  const tiles = await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /Winkels|Shops|Eten|Eat|Ervaringen|Experiences|Diensten|Services/.test(b.innerText) && b.className.includes('h-28')).map((b) => { const s = getComputedStyle(b); return { bg: s.backgroundColor, shadow: s.boxShadow, border: s.borderTopWidth }; }));
  check(`${tag}: four category cards, near-white red (#FFF8F8), no pink ring/border`, tiles.length === 4 && tiles.every((x) => x.bg === 'rgb(255, 248, 248)' && (x.shadow === 'none' || !/rgba?\(\d+, \d+, \d+, 0\.\d+\)\s+0px 0px 0px 1px/.test(x.shadow)) && x.border === '0px'), JSON.stringify(tiles));
  await ctx.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
await b.close();
