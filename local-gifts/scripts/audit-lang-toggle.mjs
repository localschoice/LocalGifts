import { chromium } from 'playwright';
const base = 'http://localhost:3000';
const G = '88d80e76-8818-4543-afae-54e265611855', P = '2e07e1b3-88f5-44b0-9892-25b8601c7ca3';
const urls = ['/', '/home', '/discover', '/discover/search', '/give', '/give/recipient', '/give/occasion', '/gift/' + G, '/place/' + P, '/place/' + P + '/menu',
  '/checkout/' + G + '/personalise/now', '/checkout/' + G + '/personalise/self', '/checkout/' + G + '/personalise/later', '/checkout/' + G + '/payment',
  '/sign-in', '/sign-up', '/forgot-password', '/support', '/profile/terms', '/profile/privacy-policy', '/state/not-found', '/gifts/reveal/abc', '/onboarding', '/favorites', '/my-gifts', '/profile',
  '/business', '/business/sign-in'];
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage();
for (const u of urls) {
  await p.goto(base + u, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
  await p.waitForTimeout(500);
  const els = await p.locator('[data-testid="lang-toggle-nl"]').all();
  let vis = false; for (const e of els) if (await e.isVisible()) vis = true;
  console.log(vis ? 'OK  ' : 'MISS', u, '->', new URL(p.url()).pathname);
}
await b.close();
