// Mollie Connect payment copy (client brief 11 Dec 2026): the Coming Soon page, Business page, How it works and About must carry the
// approved NL/EN text and no "€0 transaction fees" / Monday-Friday payout promise. Checks phone + desktop, NL + EN, and saves screenshots.
// Run against a started app: APP=http://localhost:3150 node scripts/verify-mollie-copy.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const APP = process.env.APP || 'http://localhost:3150';
const SHOTS = process.env.SHOTS || '/tmp/mollie-copy-shots';
mkdirSync(SHOTS, { recursive: true });

const OLD = [/€\s?0 transact/i, /€0 transactiekosten/i, /maandag en vrijdag/i, /mondays and fridays/i, /op maandag/i, /on mondays/i];
const NEW = {
  nl: ['Rechtstreeks betaald via Mollie', 'Alleen de reguliere transactiekosten van Mollie zijn van toepassing'],
  en: ['Paid directly through Mollie', 'Only Mollie’s standard transaction fees apply'],
};
const PAGES = [
  { path: '/coming-soon', name: 'coming-soon', section: '[data-testid="cs-business"]', needs: [0, 1] },
  { path: '/', name: 'business-page', needs: [0, 1] },
  { path: '/how-it-works', name: 'how-it-works', needs: [1] },
  { path: '/about', name: 'about', needs: [0] },
];
const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } };

let pass = 0; let fail = 0;
const check = (name, ok, extra = '') => { if (ok) pass++; else { fail++; console.log('FAIL', name, extra); } };

const browser = await chromium.launch();
for (const locale of ['nl', 'en']) {
  for (const [vp, size] of Object.entries(VIEWPORTS)) {
    const ctx = await browser.newContext({ viewport: size });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lg_locale', l); } catch {} }, locale);
    const page = await ctx.newPage();
    for (const p of PAGES) {
      const label = `${p.name} ${locale} ${vp}`;
      await page.goto(`${APP}${p.path}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);
      const text = await page.evaluate(() => document.body.textContent || '');
      for (const re of OLD) check(`${label}: no ${re}`, !re.test(text));
      for (const i of p.needs) check(`${label}: has "${NEW[locale][i]}"`, text.includes(NEW[locale][i]));
      // nothing wider than the screen
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(`${label}: no horizontal overflow`, overflow <= 1, `overflow ${overflow}px`);
      if (p.section) {
        await page.locator(p.section).screenshot({ path: `${SHOTS}/${p.name}-${locale}-${vp}.png` });
      } else {
        const block = page.getByText(NEW[locale][0]).first();
        if (await block.count()) { await block.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); }
        await page.screenshot({ path: `${SHOTS}/${p.name}-${locale}-${vp}.png` });
      }
    }
    await ctx.close();
  }
}
await browser.close();
console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
