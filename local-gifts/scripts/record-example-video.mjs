// Records the example MP4 for the purchase popup ("Bekijk voorbeeld"): our own four-part Gift Reveal, played on the Reveal-only share page
// with example data. Frames come from Chrome's screencast and are encoded by Chrome itself (canvas + MediaRecorder, H.264 MP4), so no
// ffmpeg is needed. Needs the production build on :3100 (APP) and Google Chrome (channel 'chrome'). Local stub backend on :3001.
//   APP=http://localhost:3100 node scripts/record-example-video.mjs   (replace the file with a client-supplied MP4 at any time)
import http from 'node:http';
import { writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const APP = process.env.APP || 'http://localhost:3100';
const OUT = process.env.OUT || new URL('../public/reveal/gift-reveal-example.mp4', import.meta.url).pathname;
const V11 = JSON.parse(readFileSync(new URL('../../../../CLient /Nov 13/LocalGifts_Gift_Reveal_V11_TEKSTEN_EN_PREVIEW/04_DATA/occasions_nl_en.json', import.meta.url), 'utf8'));
const thanks = V11.occasions.find((o) => /bedank/i.test(o.i18n.nl.name)) ?? V11.occasions[0];
const occ = { key: thanks.key, copy: { nl: { overline: thanks.i18n.nl.overline, headline_black: thanks.i18n.nl.headlineBlack, headline_accent: thanks.i18n.nl.headlineAccent, preview_label: thanks.i18n.nl.previewLabel, preview_text: thanks.i18n.nl.previewText, icon_alt: thanks.i18n.nl.name }, en: { overline: thanks.i18n.en.overline, headline_black: thanks.i18n.en.headlineBlack, headline_accent: thanks.i18n.en.headlineAccent, preview_label: thanks.i18n.en.previewLabel, preview_text: thanks.i18n.en.previewText, icon_alt: thanks.i18n.en.name } }, name: { nl: thanks.i18n.nl.name, en: thanks.i18n.en.name }, icon_asset: thanks.iconAsset.split('/').pop(), icon_background: '#FFF3F2' };
let release; const released = new Promise((r) => { release = r; });
const api = http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Headers': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const send = (c, j) => { res.writeHead(c, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(j)); };
  const p = new URL(req.url, 'http://x').pathname;
  if (p.startsWith('/api/lg/reveal-share/')) {
    await released;
    return send(200, { status: 'ok', shared: true, sender_name: 'Clement', recipient_name: null, personal_message: 'Zondag ontbijten we samen! Ik heb alles geregeld bij Cafe Flow. Jullie hoeven alleen maar te komen.', video_message_url: null, card_enabled: true, card_copy: null, card_emoji: null, card_display_name: 'Mam en pap', occasion: 'Thank you', occasion_reveal: occ, gift: { type: 'offer', title_nl: 'Ontbijt voor twee', title_en: 'Breakfast for two', value_cents: null, business_name: 'Cafe Flow', city: 'Haarlem' }, locale: 'nl' });
  }
  return send(200, p.startsWith('/api/lg/cms') ? {} : []);
});
await new Promise((r) => api.listen(3001, r));
const browser = await chromium.launch({ channel: 'chrome', args: ['--auto-accept-this-tab-capture', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { localStorage.setItem('lg_locale', 'nl'); });
await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === 'localhost' ? r.continue() : r.abort()));
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
await page.goto(`${APP}/reveal-share/Abcdefghijklmnopqrstuvwxyz012345`, { waitUntil: 'domcontentloaded' });
await page.addStyleTag({ content: 'nextjs-portal{display:none!important} .fixed.right-3.top-3{display:none!important}' });
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', (f) => { frames.push({ data: f.data, t: f.metadata.timestamp }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 860, maxHeight: 1864, everyNthFrame: 1 });
const started = 'ok';
console.log('recording', started);
await page.waitForTimeout(400);
release();
const slide = () => page.getByTestId('share-reveal').getAttribute('data-slide').catch(() => null);
await page.getByTestId('share-reveal').waitFor({ timeout: 20000 });
await page.waitForFunction(() => document.querySelector('[data-testid=share-reveal]')?.dataset.slide === '2', null, { timeout: 15000 });
// let the front type, the card turn by itself and the message type, then open the box like a recipient would
await page.getByTestId('reveal-unwrap').first().waitFor({ timeout: 30000 });
await page.waitForTimeout(2200);
await page.getByTestId('reveal-unwrap').first().click();
await page.waitForFunction(() => document.querySelector('[data-testid=share-reveal]')?.dataset.slide === '4', null, { timeout: 30000 });
await page.waitForTimeout(3500);
console.log('final slide', await slide());
await cdp.send('Page.stopScreencast');
console.log('frames', frames.length, 'seconds', (frames.at(-1).t - frames[0].t).toFixed(1));
// encode: replay the frames on a canvas at their real timing; Chrome's MediaRecorder writes H.264 MP4
const enc = await (await browser.newContext()).newPage();
await enc.goto('about:blank');
await enc.evaluate(() => { window.__bitmaps = []; });
for (let i = 0; i < frames.length; i += 15) {
  const batch = frames.slice(i, i + 15).map((f) => ({ d: f.data, t: f.t - frames[0].t }));
  await enc.evaluate(async (b) => {
    for (const f of b) {
      const blob = await (await fetch(`data:image/jpeg;base64,${f.d}`)).blob();
      window.__bitmaps.push({ bmp: await createImageBitmap(blob), t: f.t });
    }
  }, batch);
}
const dataUrl = await enc.evaluate(async () => {
  const list = window.__bitmaps;
  const W = list[0].bmp.width; const H = list[0].bmp.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H; document.body.appendChild(c);
  const g = c.getContext('2d');
  g.drawImage(list[0].bmp, 0, 0);
  const stream = c.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: 'video/mp4;codecs=avc1.640028', videoBitsPerSecond: 10_000_000 });
  const chunks = []; rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.start(500);
  const t0 = performance.now();
  let i = 0;
  await new Promise((done) => {
    const tick = () => {
      const now = (performance.now() - t0) / 1000;
      while (i + 1 < list.length && list[i + 1].t <= now) i += 1;
      g.drawImage(list[i].bmp, 0, 0);
      if (now > list.at(-1).t + 0.6) return done();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  const blob = new Blob(chunks, { type: 'video/mp4' });
  return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
});
const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
writeFileSync(OUT, buf);
console.log('bytes', buf.length);
await browser.close(); api.close();
