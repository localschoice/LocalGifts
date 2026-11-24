// #35 - recipient email must be typed twice and match before the buyer can continue to payment.
import { chromium } from 'playwright';
let pass = 0, fail = 0;
const check = (n, ok, x = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${x !== '' ? ' - ' + String(x).slice(0, 150) : ''}`); };
const GIFT = 'ef554beb-a2e6-4a2a-b17f-7135af902c9c';
const browser = await chromium.launch();
try {
  for (const [label, viewport] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
    console.log(`\n=== ${label} ===`);
    const p = await (await browser.newContext({ viewport })).newPage();
    await p.goto(`http://localhost:3000/checkout/${GIFT}/personalise/now`, { waitUntil: 'load', timeout: 150000 });
    await p.locator('#recipientEmailConfirm').waitFor({ timeout: 90000 });
    const confirm = p.locator('#recipientEmailConfirm');

    const attrs = await confirm.evaluate((e) => ({ ac: e.getAttribute('autocomplete'), acorr: e.getAttribute('autocorrect'), sc: e.getAttribute('spellcheck') }));
    check('Second field: autofill, autocorrect and spellcheck are off', attrs.ac === 'off' && attrs.acorr === 'off' && attrs.sc === 'false', JSON.stringify(attrs));

    await p.locator('#recipientName').fill('Noa Test').catch(() => {});
    await p.locator('#recipientEmail').fill('noa@example.com');

    // pasting into the confirmation field is blocked
    const pasteBlocked = await confirm.evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'noa@example.com');
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      return ev.defaultPrevented;
    });
    check('Pasting into the confirmation field is blocked', pasteBlocked);

    // mismatch -> inline error, cannot continue
    await confirm.fill('noa@exampel.com');
    const cta = p.getByRole('button', { name: /continue|payment|pay|doorgaan|betaling/i }).last();
    await p.locator('#detailsConfirmed').check().catch(() => {});
    await cta.click();
    await p.waitForTimeout(1200);
    const mismatchMsg = await p.getByText(/do not match|komen niet overeen/i).first().innerText().catch(() => '');
    check('Different addresses: clear inline error is shown', /do not match|niet overeen/i.test(mismatchMsg), mismatchMsg);
    check('...and the buyer stays on the Personalise step', /personalise/.test(p.url()), p.url());
    if (label === 'mobile') await p.screenshot({ path: 'scripts/_email-mismatch.png', fullPage: true });

    // empty confirmation -> blocked too
    await confirm.fill('');
    await cta.click();
    await p.waitForTimeout(800);
    check('Empty confirmation field is also blocked', /personalise/.test(p.url()));

    // matching + confirmed -> continues to payment
    await p.getByText(/^(Birthday|Verjaardag)$/).first().click().catch(() => {});
    await confirm.fill('noa@example.com');
    await p.locator('#detailsConfirmed').check().catch(() => {});
    await cta.click();
    await p.waitForURL(/payment/, { timeout: 30000 }).catch(() => {});
    if (!/payment/.test(p.url())) console.log('  visible errors:', JSON.stringify(await p.locator('.text-destructive').allInnerTexts()), '| name field:', await p.locator('#recipientName').count(), await p.locator('#recipientName').inputValue().catch(() => 'n/a'));
    check('Both addresses match: the buyer can continue to payment', /payment/.test(p.url()), p.url());
  }
} catch (e) { fail++; console.log('ERROR', e.message); } finally {
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
