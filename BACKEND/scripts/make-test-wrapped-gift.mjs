/**
 * scripts/make-test-wrapped-gift.mjs
 *
 * Test helper for the Wrapped story work: creates a REAL paid Wrapped gift (the paid step is completed through the webhook handler, never
 * Mollie's UI) and prints a JSON line with the recipient link and ids, so a screen can be opened/screenshotted against real data.
 * Needs: backend on :3001 with LG_WRAPPED_ENABLED=true and WRAPPED_ALLOW_TEST_STORIES=true, the test stories (seed-wrapped-test-stories.js),
 * ffmpeg on the PATH only for --video. Writes "[SMOKE TEST]" rows (a business and a Gift per run).
 *
 * Usage (from BACKEND/):
 *   node scripts/make-test-wrapped-gift.mjs [--wish gw_birthday] [--vibe funny] [--locale nl|en] [--together] [--video]
 *        [--message "text"] [--sender Alex] [--recipient Sam] [--type offer|value]
 *   --together  verifies Together on the fixture Gift and uses a story that has Together text (e.g. --vibe cheeky for gw_birthday)
 *   --video     uploads a generated 4 s video through the real upload endpoint
 */
import 'dotenv/config';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import supabaseAdmin from '../config/supabaseAdmin.js';
import mollieClient from '../lib/mollie.js';
import { handleLgGiftWebhook } from '../controllers/lg.webhook.controller.js';
import { uploadVideoViaApi } from './lib/uploadVideoViaApi.js';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : d; };
const flag = (n) => args.includes(n);
const WISH = opt('--wish', 'gw_birthday'), VIBE = opt('--vibe', 'funny'), LOCALE = opt('--locale', 'en') === 'nl' ? 'nl' : 'en';
const TOGETHER = flag('--together'), VIDEO = flag('--video');
const MESSAGE = opt('--message', 'Happy birthday Sam! Dinner is on me.'), SENDER = opt('--sender', 'Alex'), RECIPIENT_NAME = opt('--recipient', 'Sam');
const TYPE = opt('--type', 'offer');
const API = `http://localhost:${process.env.PORT || 3001}`;
const RUN = Date.now();
const call = async (method, path, body, headers = {}) => {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};

const { data: location } = await supabaseAdmin.from('locations').insert({
  name: `[SMOKE TEST] Wrapped helper ${RUN}`, slug: `smoke-test-wrapped-helper-${RUN}`, category: 'Bar & Café', description_nl: 'Test', description_en: 'Test',
  address: 'Test Street 1', active: true, scan_token: crypto.randomBytes(32).toString('hex'),
}).select().single();
const { data: gift } = await supabaseAdmin.from('gifts').insert({
  location_id: location.id, type: TYPE, title_nl: '[SMOKE TEST] Diner voor twee', title_en: '[SMOKE TEST] Dinner for two', category: 'eat_drink', price_cents: TYPE === 'value' ? 5000 : 6900,
  ...(TYPE === 'value' ? { value_cents: 5000 } : {}), offer_conditions_nl: 'Voor 2 personen.', offer_conditions_en: 'For 2 people.', validity_days: 365, status: 'published',
  inclusions: ['Seven-course tasting menu', 'Wine pairing'], ...(TOGETHER ? { together_eligible: 'yes', together_terms_en: 'Both of you must be present.', together_terms_nl: 'Jullie moeten er allebei bij zijn.', together_verified_at: new Date().toISOString() } : {}),
}).select().single();

const BUYER = `delivered+lg-wrapped-helper-${RUN}@resend.dev`, RECIPIENT = `delivered+lg-wrapped-helper-r-${RUN}@resend.dev`;
const intentBody = { gift_id: gift.id, is_gift: true, recipient_name: RECIPIENT_NAME, occasion: 'Birthday', buyer_email: BUYER, buyer_name: SENDER, delivery_mode: 'now', recipient_email: RECIPIENT, card_style: 'wrapped', locale: LOCALE, personal_message: MESSAGE };
const created = await call('POST', '/api/lg/checkout/intent', intentBody);
const intentId = created.body.intent_id;
if (!intentId) { console.error('could not create the intent', JSON.stringify(created.body)); process.exit(1); }

let videoUrl = null;
if (VIDEO) {
  const dir = mkdtempSync(join(tmpdir(), 'wrapped-helper-'));
  const file = join(dir, 'v.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file]);
  const up = await uploadVideoViaApi({ api: API, intentId, bytes: readFileSync(file), contentType: 'video/mp4' });
  rmSync(dir, { recursive: true, force: true });
  if (up.status !== 200) { console.error('video upload failed', JSON.stringify(up.body)); process.exit(1); }
  videoUrl = up.body.url;
  const patched = await call('PATCH', `/api/lg/checkout/intent/${intentId}`, { ...intentBody, video_message_url: videoUrl });
  if (patched.status !== 200) { console.error('could not attach the video', JSON.stringify(patched.body)); process.exit(1); }
}

const saved = await call('PUT', `/api/lg/checkout/intent/${intentId}/wrapped`, { sender_name: SENDER, wish_key: WISH, vibe_key: VIBE, together: TOGETHER, together_terms_accepted: TOGETHER });
if (saved.status !== 200) { console.error('could not save the story', JSON.stringify(saved.body)); process.exit(1); }
const pay = await call('POST', `/api/lg/checkout/intent/${intentId}/pay`, { recipient_email_confirm: RECIPIENT }, { 'Idempotency-Key': crypto.randomUUID() });
if (pay.status !== 200) { console.error('payment did not start', JSON.stringify(pay.body)); process.exit(1); }
const { data: prow } = await supabaseAdmin.from('payments').select('mollie_payment_id').eq('id', pay.body.payment_id).single();
const mollie = await mollieClient.payments.get(prow.mollie_payment_id);
await handleLgGiftWebhook({ paymentRowId: pay.body.payment_id, status: 'paid', metadata: mollie.metadata });
const { data: inst } = await supabaseAdmin.from('gift_instances').select('id, secure_token').eq('payment_id', pay.body.payment_id).single();
console.log(JSON.stringify({
  reveal_url: `http://localhost:3000/gifts/reveal/${inst.secure_token}`, secure_token: inst.secure_token, instance_id: inst.id, intent_id: intentId, gift_id: gift.id,
  slides: saved.body.story.slides, story_number: saved.body.story.story.story_number, wish: WISH, vibe: VIBE, locale: LOCALE,
}));
process.exit(0);
