import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 900 } })).newPage();
const out = [];
for (const u of ['/sign-in', '/sign-up', '/sign-up?type=business', '/forgot-password']) {
  await p.goto('http://localhost:3000' + u, { waitUntil: 'networkidle' });
  if (u === '/sign-up') { await p.click('text=Aan de slag >> nth=0').catch(()=>{}); }
  await p.waitForTimeout(600);
  // trigger validation errors
  await p.locator('button[type=submit], button[form]').first().click().catch(()=>{});
  await p.waitForTimeout(500);
  console.log('=====', u); console.log((await p.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 900));
}
await b.close();
