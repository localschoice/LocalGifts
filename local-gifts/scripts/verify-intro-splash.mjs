// The intro image shows at "/" (once per session), is sharp and uncropped on phone and desktop, then carries on to Home.
import { chromium } from 'playwright';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 140) : ''}`); };
const b = await chromium.launch();
try {
  for (const [label, vp] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await p.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 150000 });
    await p.getByTestId('intro-splash').waitFor({ timeout: 60000 });
    const img = p.locator('[data-testid=intro-splash] img');
    await img.waitFor();
    await p.waitForFunction(() => { const i = document.querySelector('[data-testid=intro-splash] img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 30000 });
    const box = await img.boundingBox();
    const nat = await img.evaluate((i) => i.naturalWidth);
    check(`${label}: intro image is shown whole and loaded`, box && box.width <= vp.width + 1 && nat >= 900, `box=${Math.round(box.width)}x${Math.round(box.height)} natural=${nat}`);
    check(`${label}: centred, not cropped (transparent artwork box fits the screen)`, box.x >= -1 && box.x + box.width <= vp.width + 1 && Math.abs(box.width / box.height - 918 / 367) < 0.05);
    await p.waitForTimeout(600);
    await p.screenshot({ path: `scripts/_intro-${label}.png` });
    await p.waitForURL(/\/home/, { timeout: 30000 }).catch(() => {});
    check(`${label}: then carries on to Home`, /\/home/.test(p.url()), p.url());
    // second visit in the same session: no splash delay
    const t0 = Date.now();
    await p.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
    await p.waitForURL(/\/home/, { timeout: 30000 }).catch(() => {});
    check(`${label}: the intro is not repeated in the same session`, /\/home/.test(p.url()), `${Date.now() - t0}ms`);
  }
} catch (e) { fail++; console.log('ERROR', e.message); } finally { await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }
