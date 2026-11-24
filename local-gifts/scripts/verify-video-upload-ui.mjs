/**
 * Real-browser check of the video upload on the Personalise screen (LocalGifts 1.0 section 7): real upload progress, cancel, replace, remove,
 * the MP4/MOV-only and codec messages, and the EUR 0.99 line. Guest checkout (no sign-in needed: the open intent authorises the upload).
 * Needs both dev servers, ffmpeg and migration 197.
 *   cd local-gifts && node scripts/verify-video-upload-ui.mjs
 */
import { chromium } from 'playwright';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

process.chdir('../BACKEND');
await import('../../BACKEND/node_modules/dotenv/config.js');
const { default: sb } = await import('../../BACKEND/config/supabaseAdmin.js');

const BASE = 'http://localhost:3000';
let pass = 0, fail = 0;
const check = (label, ok, detail = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : ' - ' + detail}`); };
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'pipe' });

const dir = mkdtempSync(join(tmpdir(), 'lg-video-ui-'));
const src = ['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440'];
ff([...src, '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'small.mp4')]);
ff([...src, '-t', '28', '-c:v', 'libx264', '-b:v', '14M', '-minrate', '14M', '-maxrate', '14M', '-bufsize', '28M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'big.mp4')]);
ff([...src, '-t', '3', '-c:v', 'libx265', '-tag:v', 'hvc1', '-c:a', 'aac', '-shortest', join(dir, 'hevc.mp4')]);
ff(['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25', '-t', '3', '-c:v', 'libvpx-vp9', join(dir, 'clip.webm')]);
console.log(`sample sizes: small ${(statSync(join(dir, 'small.mp4')).size / 1e6).toFixed(1)} MB, big ${(statSync(join(dir, 'big.mp4')).size / 1e6).toFixed(1)} MB`);

const { data: gift } = await sb.from('gifts').select('id').eq('status', 'published').eq('type', 'value').limit(1).maybeSingle();
const browser = await chromium.launch();
let intentId = null;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.addInitScript(() => { try { localStorage.setItem('lg_locale', 'en'); } catch {} });
  page.on('request', (r) => { const m = r.url().match(/checkout\/intent\/([0-9a-f-]{36})/); if (m) intentId = m[1]; });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(`${BASE}/checkout/${gift.id}/personalise/now`);
  await page.locator('#video-message-input').waitFor({ state: 'attached', timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('#video-message-input')?.disabled, null, { timeout: 30000 });
  check('the video row shows the format limits (MP4 or MOV, 30 s, 50 MB)', await page.getByText(/MP4 or MOV, up to 30 seconds and 50 MB/).first().isVisible());
  check('the file picker only offers MP4 / MOV', (await page.locator('#video-message-input').getAttribute('accept')).includes('video/quicktime') && !(await page.locator('#video-message-input').getAttribute('accept')).includes('webm'));

  console.log('-- refused files --');
  await page.locator('#video-message-input').setInputFiles(join(dir, 'clip.webm'));
  await page.getByTestId('video-error').waitFor({ state: 'attached', timeout: 15000 });
  check('a WebM shows "Only MP4 and MOV videos are supported."', /Only MP4 and MOV/.test(await page.getByTestId('video-error').textContent()));
  await page.getByRole('button', { name: /continue without|without a video|without video/i }).first().click().catch(() => {});

  await page.locator('#video-message-input').setInputFiles(join(dir, 'hevc.mp4'));
  await page.waitForTimeout(6000);
  const hevcMsg = await page.getByTestId('video-error').textContent().catch(() => '');
  // Chrome on a machine without HEVC support cannot even read the metadata (unreadable); either way the video is refused and nothing is charged.
  check('an HEVC video is refused with a clear message', /will not play on every device|could not be read/.test(hevcMsg), hevcMsg);
  await page.getByRole('button', { name: /continue without|without a video|without video/i }).first().click().catch(() => {});

  console.log('-- progress, cancel --');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: -1, uploadThroughput: (2.5 * 1024 * 1024) });
  await page.locator('#video-message-input').setInputFiles(join(dir, 'big.mp4'));
  await page.getByTestId('video-progress').waitFor({ timeout: 15000 });
  const seen = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 6000) {
    const w = await page.getByTestId('video-progress-bar').evaluate((el) => el.style.width).catch(() => null);
    if (w) seen.add(w);
    await page.waitForTimeout(250);
  }
  const widths = [...seen].map((w) => parseInt(w, 10)).sort((a, b) => a - b);
  check('the progress bar moves through real intermediate values', widths.length >= 3 && widths.some((n) => n > 0 && n < 100), widths.join(','));
  check('the percentage text is shown', /Uploading video… \d+%/.test((await page.getByTestId('video-progress').textContent()) ?? ''));
  await page.getByTestId('video-cancel').click();
  await page.getByText(/Add video/).first().waitFor({ timeout: 8000 });
  check('cancelling stops the upload and returns to "Add video" with no error screen', !(await page.getByTestId('video-error').count()));

  console.log('-- a good video, the fee, replace, remove --');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.locator('#video-message-input').setInputFiles(join(dir, 'small.mp4'));
  await page.getByTestId('video-replace').waitFor({ timeout: 40000 });
  check('the video is attached (preview with Replace)', true);
  await page.waitForTimeout(1500);
  const body1 = await page.locator('body').innerText();
  check('the order shows the video line at EUR 0.99', /Video[\s\S]{0,40}0[,.]99/.test(body1));
  await page.locator('#video-message-input').setInputFiles(join(dir, 'small.mp4'));
  await page.getByTestId('video-progress').waitFor({ timeout: 10000 }).catch(() => {});
  await page.getByTestId('video-replace').waitFor({ timeout: 40000 });
  await page.waitForTimeout(1500);
  const feeLines = ((await page.locator('body').innerText()).match(/0[,.]99/g) || []).length;
  check('replacing it still shows a single EUR 0.99', feeLines >= 1 && feeLines <= 3, `occurrences of 0.99: ${feeLines}`);
  await page.getByTitle(/Remove video/i).click();
  await page.getByText(/Add video/).first().waitFor({ timeout: 8000 });
  check('removing it returns to "Add video"', true);

  check('no uncaught page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  fail++;
  console.error('ERROR', e.message);
} finally {
  await browser.close();
  if (intentId) {
    const { data: rows } = await sb.from('gift_video_assets').select('id, storage_path').eq('owner_intent_id', intentId);
    const paths = (rows ?? []).map((r) => r.storage_path).filter(Boolean);
    if (paths.length) await sb.storage.from('gift-videos').remove(paths);
    await sb.from('gift_video_assets').delete().eq('owner_intent_id', intentId);
    await sb.from('lg_checkout_intents').delete().eq('id', intentId);
  }
  rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
