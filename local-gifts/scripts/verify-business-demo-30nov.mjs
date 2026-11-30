// Business page demo visual update (client brief 03_Business_Demo_Update, 30 Nov 2026). API mocked, nothing leaves localhost.
//   - "Dit kan jouw zaak zijn" phone: Zelf kiezen / Choice = golden EUR 50 voucher, Verrassing / Surprise = green "Lunch voor 2" voucher
//     (photo loaded, no t.w.v.), both Lunchplek, Haarlem; the tab switches the visual; the real voucher front keeps 1600:1009
//   - three-step demo on /business (biz-screens) and on /how-it-works#buy-and-redeem (where "Bekijk een voorbeeld" goes; step texts
//     Kies een Gift / Laat de code zien / Verzilverd):
//     Select (same Surprise voucher + "Kies deze Gift") -> Redeem (title, QR card, staff instruction, "Of gebruik je cadeaucode", code pill)
//     -> Confirmation ("Gift verzilverd!" + the same Gift); demo QR decodes to the "example, not a valid Gift" text, code DEMO-0000
//   - NL + EN, 320 / 360 / 390 / 430 / 768 / 1280 px without horizontal scroll, phones stay light when the saved theme is dark
//   APP=http://localhost:3100 node scripts/verify-business-demo-30nov.mjs
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const APP = process.env.APP || 'http://localhost:3100';
const SHOTS = process.env.SHOTS || '/tmp/business-demo-30nov-shots';
mkdirSync(SHOTS, { recursive: true });
const ZXING = fileURLToPath(new URL('../node_modules/html5-qrcode/third_party/zxing-js.umd.js', import.meta.url));
let pass = 0; let fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass += 1; else { fail += 1; fails.push(m); } console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };

const L = {
  nl: { choice: 'Zelf kiezen', surprise: 'Verrassing', valueLabel: 'ZELF KIEZEN', offerLabel: 'VERRASSING', title: 'Lunch voor 2', cta: 'Kies deze Gift',
    steps: ['Kies een Gift', 'Laat de code zien', 'Verzilverd'], show: 'Laat dit zien bij de zaak.', staff: 'Toon deze QR-code of code aan het personeel', orCode: 'Of gebruik je cadeaucode', done: 'Gift verzilverd!', back: 'Naar overzicht', ref: 't.w.v.' },
  en: { choice: 'Choice', surprise: 'Surprise', valueLabel: 'CHOICE', offerLabel: 'SURPRISE', title: 'Lunch for 2', cta: 'Choose this Gift',
    steps: ['Choose a Gift', 'Show the code', 'Redeemed'], show: 'Show this at the shop.', staff: 'Show this QR or code to staff', orCode: 'Or use your gift code', done: 'Gift redeemed!', back: 'Back to overview', ref: 'worth' },
};
const QR_TEXT = 'LOCALGIFTS VOORBEELD / EXAMPLE - GEEN GELDIGE GIFT / NOT A VALID GIFT';

const browser = await chromium.launch();
async function open(path, { locale = 'nl', width = 390, height = 844, theme } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(({ l, th }) => {
    localStorage.setItem('lg_locale', l); sessionStorage.setItem('lg-intro-seen', '1');
    if (th) localStorage.setItem('lg-theme', th);
  }, { l: locale, th: theme });
  await ctx.route('**/*', async (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': req.headers().origin || '*', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
    if (url.port === '3001') {
      if (req.method() === 'OPTIONS') return json({});
      if (url.pathname === '/api/lg/website-phase') return json({ phase: 'PRE_LAUNCH' });
      if (url.pathname.startsWith('/api/lg/cms')) return json({});
      return json({});
    }
    return url.hostname === 'localhost' ? route.continue() : route.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  await page.goto(`${APP}${path}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  return page;
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const settleImages = (page, sel) => page.evaluate(async (s) => {
  const imgs = [...document.querySelectorAll(s)];
  await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; }))));
  return imgs.map((i) => i.naturalWidth);
}, sel);

async function decodeQr(page, locator) {
  await page.addScriptTag({ path: ZXING });
  return locator.evaluate(async (img) => {
    const c = document.createElement('canvas'); const W = 600; const H = 600; c.width = W; c.height = H;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const fresh = new Image(); fresh.src = img.currentSrc || img.src; await fresh.decode();
    g.drawImage(fresh, 40, 40, W - 80, H - 80);
    const d = g.getImageData(0, 0, W, H).data; const lum = new Uint8ClampedArray(W * H);
    for (let i = 0, j = 0; i < d.length; i += 4, j += 1) lum[j] = (d[i] + 2 * d[i + 1] + d[i + 2]) >> 2;
    const Z = window.ZXING || window.ZXing;
    try { return new Z.QRCodeReader().decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(lum, W, H))), new Map([[Z.DecodeHintType.TRY_HARDER, true]])).getText(); } catch (e) { return `ERR ${e?.name || e}`; }
  });
}

async function checkSteps(page, root, l, label) {
  const phones = root.locator('[data-testid=demo-phone]');
  ok(await phones.count() === 3, `${label}: three demo phones`);
  ok(JSON.stringify(await phones.evaluateAll((els) => els.map((e) => e.dataset.screen))) === '["surprise","redeem","redeemed"]', `${label}: Select -> Redeem -> Confirmation`);
  const [s1, s2, s3] = [phones.nth(0), phones.nth(1), phones.nth(2)];
  const t1 = flat(await s1.innerText());
  ok(await s1.locator('[data-testid=demo-voucher][data-kind=offer]').count() === 1, `${label}: step 1 shows the Surprise voucher`);
  ok(t1.includes(l.title) && t1.includes('Lunchplek') && t1.includes(l.cta), `${label}: step 1 Lunch voor 2 / Lunchplek / CTA ("${t1}")`);
  ok(await s1.locator('[data-testid=voucher-front-reference]').count() === 0 && !t1.toLowerCase().includes(l.ref), `${label}: step 1 no t.w.v.`);
  const t2 = flat(await s2.innerText());
  ok(t2.includes(l.show) && t2.includes('Lunchplek · Haarlem'), `${label}: step 2 title + place`);
  ok(t2.toLowerCase().includes(l.staff.toLowerCase()) && t2.includes(l.orCode), `${label}: step 2 staff instruction + "or use your code"`);
  ok((await s2.locator('[data-testid=demo-code]').innerText()).trim() === 'DEMO-0000', `${label}: step 2 demo code`);
  const qrW = (await settleImages(page, '[data-testid=demo-qr]'))[0];
  ok(qrW > 0, `${label}: step 2 QR image loads`);
  const t3 = flat(await s3.innerText());
  ok(t3.includes(l.done) && t3.includes(l.title) && t3.includes('Lunchplek · Haarlem') && t3.includes(l.back), `${label}: step 3 confirmation for the same Gift ("${t3}")`);
}

for (const locale of ['nl', 'en']) {
  const l = L[locale];
  for (const width of [390, 1280]) {
    const page = await open('/business', { locale, width, height: width > 500 ? 900 : 844 });
    await page.locator('[data-testid=business-landing]').waitFor();
    const tag = `${locale} ${width}`;
    const phone = page.locator('[data-testid=biz-phone]');
    await phone.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    ok((await page.locator('[data-testid=biz-kind-value]').innerText()).trim() === l.choice && (await page.locator('[data-testid=biz-kind-offer]').innerText()).trim() === l.surprise, `${tag}: tabs read ${l.choice} / ${l.surprise}`);
    // Choice (default)
    let txt = flat(await phone.innerText());
    ok(await phone.locator('[data-testid=demo-phone]').getAttribute('data-screen') === 'choice', `${tag}: Choice tab -> choice screen`);
    ok(await phone.locator('[data-testid=demo-voucher][data-kind=value]').count() === 1, `${tag}: golden value voucher shown`);
    ok(txt.includes('€50') && txt.includes(l.valueLabel) && txt.includes('Lunchplek') && txt.includes('HAARLEM') && txt.includes(l.cta), `${tag}: Choice phone EUR 50 / label / Lunchplek, Haarlem ("${txt}")`);
    const ratio = await phone.locator('.lg-card').evaluate((el) => { const r = el.getBoundingClientRect(); return r.width / r.height; });
    ok(Math.abs(ratio - 1600 / 1009) < 0.02, `${tag}: voucher keeps 1600:1009 (${ratio.toFixed(3)})`);
    const goldBg = await phone.locator('.lg-card-surface').evaluate((el) => getComputedStyle(el).backgroundColor);
    ok(goldBg === 'rgb(253, 238, 201)', `${tag}: Choice voucher uses the golden theme (${goldBg})`);
    await phone.screenshot({ path: `${SHOTS}/${locale}-${width}-choice.png` });
    // Surprise
    await page.locator('[data-testid=biz-kind-offer]').click();
    await page.waitForTimeout(300);
    txt = flat(await phone.innerText());
    ok(await phone.locator('[data-testid=demo-phone]').getAttribute('data-screen') === 'surprise', `${tag}: Surprise tab -> surprise screen`);
    ok(txt.includes(l.offerLabel) && txt.includes(l.title) && txt.includes('Lunchplek') && txt.includes(l.cta), `${tag}: Surprise phone label / title / Lunchplek ("${txt}")`);
    ok(await phone.locator('[data-testid=voucher-front-reference]').count() === 0 && !txt.toLowerCase().includes(l.ref), `${tag}: Surprise has no reference value`);
    ok(!txt.includes('€'), `${tag}: no price on the Surprise voucher`);
    const greenBg = await phone.locator('.lg-card-surface').evaluate((el) => getComputedStyle(el).backgroundColor);
    ok(greenBg === 'rgb(211, 232, 213)', `${tag}: Surprise voucher uses the green theme (${greenBg})`);
    const photo = await settleImages(page, '[data-testid=biz-phone] .lg-card img');
    ok(photo.length === 1 && photo[0] > 0, `${tag}: lunch photo loads`);
    await phone.screenshot({ path: `${SHOTS}/${locale}-${width}-surprise.png` });
    await page.locator('[data-testid=biz-kind-value]').click();
    await page.waitForTimeout(200);
    ok(await phone.locator('[data-testid=demo-voucher]').getAttribute('data-kind') === 'value', `${tag}: switching back shows Choice again`);
    // Three-step demo on the page
    const screens = page.locator('[data-testid=biz-screens]');
    await screens.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await checkSteps(page, screens, l, `${tag} /business`);
    if (width === 390 && locale === 'nl') {
      const qr = await decodeQr(page, screens.locator('[data-testid=demo-qr]'));
      ok(qr === QR_TEXT, `demo QR decodes to the example text only (${qr})`);
    }
    await screens.screenshot({ path: `${SHOTS}/${locale}-${width}-steps.png` });
    await page.context().close();
  }

  const how = await open('/how-it-works#buy-and-redeem', { locale, width: 390 });
  await how.locator('[data-testid=how-page]').waitFor();
  const section = how.locator('#buy-and-redeem');
  await section.scrollIntoViewIfNeeded();
  await how.waitForTimeout(800);
  await checkSteps(how, section, l, `${locale} /how-it-works`);
  const stepTitles = await section.locator('ol > li > div > p:first-of-type').allInnerTexts();
  ok(JSON.stringify(stepTitles.map((x) => x.trim())) === JSON.stringify(l.steps), `${locale} /how-it-works: step texts Select / Redeem / Confirmation (${stepTitles.join(' | ')})`);
  await section.screenshot({ path: `${SHOTS}/${locale}-how-steps.png` });
  await how.context().close();
}

// "Bekijk een voorbeeld" leads to the same demo
{
  const page = await open('/business', { locale: 'nl' });
  await page.locator('[data-testid=business-landing]').waitFor();
  const link = page.getByRole('link', { name: 'Bekijk een voorbeeld' });
  ok((await link.getAttribute('href')) === '/how-it-works#buy-and-redeem', '"Bekijk een voorbeeld" goes to the three-step demo');
  await page.context().close();
}

// widths
for (const width of [320, 360, 430, 768]) {
  for (const path of ['/business', '/how-it-works']) {
    const page = await open(path, { locale: width === 320 ? 'en' : 'nl', width, height: 800 });
    await page.locator(path === '/business' ? '[data-testid=business-landing]' : '[data-testid=how-page]').waitFor();
    await page.waitForTimeout(500);
    ok(await noOverflow(page), `${path} ${width}px: no horizontal scroll`);
    if (path === '/business') {
      const overflow = await page.locator('[data-testid=demo-phone]').evaluateAll((els) => els.map((e) => {
        const inner = e.firstElementChild;
        const box = e.firstElementChild.getBoundingClientRect();
        const kids = [...inner.querySelectorAll('*')].filter((k) => k.getBoundingClientRect().height > 0);
        return kids.some((k) => k.getBoundingClientRect().bottom > box.bottom + 1 || k.getBoundingClientRect().right > box.right + 1);
      }));
      ok(!overflow.some(Boolean), `/business ${width}px: phone content stays inside every phone`);
      if (width === 320) await page.locator('[data-testid=biz-screens]').screenshot({ path: `${SHOTS}/en-320-steps.png` });
    }
    await page.context().close();
  }
}

// a saved dark theme: phones keep the designed light screen
for (const path of ['/business', '/how-it-works']) {
  const page = await open(path, { locale: 'nl', theme: 'dark', width: 390 });
  await page.locator(path === '/business' ? '[data-testid=business-landing]' : '[data-testid=how-page]').waitFor();
  await page.waitForTimeout(500);
  const bgs = await page.locator('[data-testid=demo-phone]').evaluateAll((els) => els.map((e) => getComputedStyle(e.firstElementChild).backgroundColor));
  ok(bgs.length > 0 && bgs.every((b) => b === 'rgb(255, 255, 255)'), `${path} dark theme: phone screens stay white (${bgs.join(', ')})`);
  await page.context().close();
}

await browser.close();
console.log(`\n${pass} pass, ${fail} fail`);
if (fails.length) console.log(fails.map((f) => ` - ${f}`).join('\n'));
process.exit(fail ? 1 : 0);
