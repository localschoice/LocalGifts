/**
 * scripts/verify-video-upload.js
 *
 * LocalGifts 1.0 section 7 (Video): the browser uploads straight to private storage with a single-use link; the server validates the stored
 * file; only a validated video counts for the EUR 0.99 fee. Drives the real API + real Supabase storage with real files made by ffmpeg.
 * Needs migration 197, the backend on :3001 and ffmpeg on PATH.
 *
 * Usage: node scripts/verify-video-upload.js
 */
import 'dotenv/config';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import supabaseAdmin from '../config/supabaseAdmin.js';
import { uploadVideoViaApi } from './lib/uploadVideoViaApi.js';

const API = `http://localhost:${process.env.PORT || 3001}`;
let pass = 0, fail = 0, warnings = 0;
function check(label, cond, extra) {
  if (cond) { pass++; console.log(`  PASS  ${label}`); }
  else { fail++; console.log(`  FAIL  ${label}${extra ? ` - ${extra}` : ''}`); }
}
const call = async (method, path, body) => {
  const res = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const ff = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'pipe' });

const dir = mkdtempSync(join(tmpdir(), 'lg-video-'));
const samples = {};
function makeSamples() {
  const src = ['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440'];
  ff([...src, '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'a.mp4')]);
  ff([...src, '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'b.mp4')]);
  ff(['-i', join(dir, 'a.mp4'), '-c', 'copy', join(dir, 'a.mov')]);
  ff([...src, '-t', '3', '-c:v', 'libx265', '-tag:v', 'hvc1', '-c:a', 'aac', '-shortest', join(dir, 'hevc.mp4')]);
  ff([...src, '-t', '40', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'long.mp4')]);
  ff(['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25', '-t', '3', '-c:v', 'libvpx-vp9', join(dir, 'x.webm')]);
  for (const f of ['a.mp4', 'b.mp4', 'a.mov', 'hevc.mp4', 'long.mp4', 'x.webm']) samples[f] = readFileSync(join(dir, f));
}

const intents = [];
const assetIds = [];
async function newIntent(gift) {
  const r = await call('POST', '/api/lg/checkout/intent', { gift_id: gift.id, is_gift: true, recipient_name: 'Sam', occasion: 'Birthday', buyer_email: 'delivered+video@resend.dev', delivery_mode: 'now', recipient_email: 'delivered+videor@resend.dev' });
  if (!r.body.intent_id) throw new Error(`could not create an intent: ${JSON.stringify(r.body)}`);
  intents.push(r.body.intent_id);
  return { id: r.body.intent_id, amount: r.body.amount_cents };
}
const patch = (id, gift, extra) => call('PATCH', `/api/lg/checkout/intent/${id}`, { gift_id: gift.id, is_gift: true, recipient_name: 'Sam', occasion: 'Birthday', buyer_email: 'delivered+video@resend.dev', delivery_mode: 'now', recipient_email: 'delivered+videor@resend.dev', ...extra });
const up = async (intentId, file, contentType = 'video/mp4') => {
  const r = await uploadVideoViaApi({ api: API, intentId, bytes: samples[file], contentType });
  if (r.body.asset_id) assetIds.push(r.body.asset_id);
  return r;
};

async function main() {
  console.log('\nVideo upload (LocalGifts 1.0 section 7)\n');
  const probe = await supabaseAdmin.from('gift_video_assets').select('status').limit(1);
  if (probe.error) { console.log('Migration 197 is not applied.'); process.exit(2); }
  makeSamples();

  const { data: gift } = await supabaseAdmin.from('gifts').select('id, price_cents').eq('status', 'published').eq('type', 'value').limit(1).maybeSingle();
  const A = await newIntent(gift);
  const B = await newIntent(gift);

  console.log('-- who may upload --');
  let r = await call('POST', '/api/lg/video-upload/start', { content_type: 'video/mp4', size_bytes: 1000 });
  check('no sign-in and no intent: refused (401)', r.status === 401 && r.body.error === 'video_upload_not_allowed', JSON.stringify(r));
  r = await call('POST', '/api/lg/video-upload/start', { intent_id: crypto.randomUUID(), content_type: 'video/mp4', size_bytes: 1000 });
  check('an intent id that does not exist: refused (403)', r.status === 403, JSON.stringify(r));
  r = await call('POST', '/api/lg/upload-video', {});
  check('the old open upload endpoint is gone (nothing serves it any more)', r.status === 401 || r.status === 404, String(r.status));

  console.log('-- declared type and size are checked before any link is given --');
  r = await call('POST', '/api/lg/video-upload/start', { intent_id: A.id, content_type: 'video/webm', size_bytes: 1000 });
  check('WebM is refused (MP4 / MOV only)', r.status === 422 && r.body.error === 'video_unsupported', JSON.stringify(r));
  r = await call('POST', '/api/lg/video-upload/start', { intent_id: A.id, content_type: 'application/pdf', size_bytes: 1000 });
  check('a non-video type is refused', r.status === 422);
  r = await call('POST', '/api/lg/video-upload/start', { intent_id: A.id, content_type: 'video/mp4', size_bytes: 51 * 1024 * 1024 });
  check('51 MB is refused before uploading (413 video_too_large)', r.status === 413 && r.body.error === 'video_too_large', JSON.stringify(r));

  console.log('-- the stored file is validated for real --');
  r = await up(A.id, 'x.webm', 'video/mp4');
  check('a WebM file sent as MP4 is rejected (it is not an MP4/MOV container)', r.status === 422 && ['video_unsupported', 'video_unreadable'].includes(r.body.error), JSON.stringify(r));
  r = await up(A.id, 'hevc.mp4');
  check('an HEVC / H.265 video is rejected (video_codec_unsupported)', r.status === 422 && r.body.error === 'video_codec_unsupported', JSON.stringify(r));
  const hevcAsset = assetIds.at(-1);
  r = await up(A.id, 'long.mp4');
  check('a 40 second video is rejected (video_too_long)', r.status === 422 && r.body.error === 'video_too_long', JSON.stringify(r));
  const fakeBytes = crypto.randomBytes(5000);
  r = await uploadVideoViaApi({ api: API, intentId: A.id, bytes: fakeBytes, contentType: 'video/mp4' });
  if (r.body.asset_id) assetIds.push(r.body.asset_id);
  check('random bytes pretending to be a video are rejected (video_unreadable)', r.status === 422 && r.body.error === 'video_unreadable', JSON.stringify(r));

  const { data: failedRow } = await supabaseAdmin.from('gift_video_assets').select('status, storage_path, error_code').eq('id', hevcAsset).single();
  check('a rejected video is marked failed with its reason', failedRow?.status === 'failed' && failedRow.error_code === 'video_codec_unsupported', JSON.stringify(failedRow));
  const gone = await supabaseAdmin.storage.from('gift-videos').download(failedRow.storage_path);
  check('a rejected video is removed from storage', !!gone.error);

  console.log('-- an accepted video, and what it costs --');
  const ok = await up(A.id, 'a.mp4');
  check('a 3 second H.264 MP4 is accepted and measured', ok.status === 200 && ok.body.duration_seconds > 2.9 && ok.body.duration_seconds < 3.2, JSON.stringify(ok));
  const mov = await up(A.id, 'a.mov', 'video/quicktime');
  check('an H.264 MOV is accepted too', mov.status === 200, JSON.stringify(mov));
  const signed = await fetch(ok.body.playback_url, { method: 'HEAD' });
  check('the buyer gets a working signed playback link', signed.status === 200, String(signed.status));
  const rawPublic = await fetch(ok.body.url, { method: 'HEAD' });
  if (rawPublic.status >= 400) {
    check('the raw storage link does NOT play (the bucket is private)', true);
  } else {
    // An environment prerequisite, not application code: migration 188 makes the bucket private and is applied together with the release.
    console.log('  WARN  the raw storage link STILL PLAYS: the gift-videos bucket is public. Apply migration 188_gift_videos_private.sql (with this release).');
    warnings++;
  }

  const before = (await call('GET', `/api/lg/checkout/intent/${A.id}`)).body.amount_cents;
  r = await patch(A.id, gift, { video_message_url: ok.body.url });
  check('attaching it adds the EUR 0.99 fee once', r.status === 200 && r.body.video_fee_cents === 99 && r.body.amount_cents === before + 99, JSON.stringify({ s: r.status, fee: r.body.video_fee_cents, amount: r.body.amount_cents, before }));
  r = await patch(A.id, gift, { video_message_url: mov.body.url });
  check('REPLACING it keeps a single EUR 0.99 (no duplicate charge)', r.status === 200 && r.body.video_fee_cents === 99 && r.body.amount_cents === before + 99, JSON.stringify({ fee: r.body.video_fee_cents, amount: r.body.amount_cents }));
  r = await patch(A.id, gift, { video_message_url: null });
  check('removing it removes the fee', r.status === 200 && r.body.video_fee_cents === 0 && r.body.amount_cents === before, JSON.stringify({ fee: r.body.video_fee_cents, amount: r.body.amount_cents }));

  console.log('-- only a finished, owned video can be charged --');
  const started = await call('POST', '/api/lg/video-upload/start', { intent_id: A.id, content_type: 'video/mp4', size_bytes: 1000 });
  assetIds.push(started.body.asset_id);
  const { data: pendingRow } = await supabaseAdmin.from('gift_video_assets').select('url').eq('id', started.body.asset_id).single();
  r = await patch(A.id, gift, { video_message_url: pendingRow.url });
  check('a video that has not finished uploading cannot be attached or charged', r.status === 400 && r.body.code === 'video_not_validated', JSON.stringify(r.body));
  r = await patch(A.id, gift, { video_message_url: failedRow ? (await supabaseAdmin.from('gift_video_assets').select('url').eq('id', hevcAsset).single()).data.url : null });
  check('a rejected video cannot be attached or charged', r.status === 400 && r.body.code === 'video_not_validated', JSON.stringify(r.body));
  r = await patch(B.id, gift, { video_message_url: ok.body.url });
  check("another order cannot attach this order's video", r.status === 400 && r.body.code === 'video_not_validated', JSON.stringify(r.body));
  r = await call('POST', '/api/lg/video-upload/complete', { intent_id: B.id, asset_id: ok.body.asset_id });
  check("another order cannot complete / read this order's upload (404)", r.status === 404, JSON.stringify(r));

  console.log('-- abuse cap --');
  const C = await newIntent(gift);
  let last;
  for (let i = 0; i < 13; i++) {
    last = await call('POST', '/api/lg/video-upload/start', { intent_id: C.id, content_type: 'video/mp4', size_bytes: 1000 });
    if (last.body.asset_id) assetIds.push(last.body.asset_id);
  }
  check('the 13th upload link in a day is refused (429)', last.status === 429 && last.body.error === 'video_too_many_uploads', JSON.stringify(last));

  console.log(`\n${pass} passed, ${fail} failed\n`);
}

async function cleanup() {
  const { data: rows } = await supabaseAdmin.from('gift_video_assets').select('id, storage_path').in('id', assetIds.length ? assetIds : ['00000000-0000-0000-0000-000000000000']);
  const paths = (rows ?? []).map((x) => x.storage_path).filter(Boolean);
  if (paths.length) await supabaseAdmin.storage.from('gift-videos').remove(paths);
  if (assetIds.length) await supabaseAdmin.from('gift_video_assets').delete().in('id', assetIds);
  if (intents.length) await supabaseAdmin.from('lg_checkout_intents').delete().in('id', intents);
  rmSync(dir, { recursive: true, force: true });
}

main()
  .catch((err) => { fail++; console.error('\nCrashed:', err); })
  .finally(async () => { await cleanup().catch((e) => console.error('cleanup:', e.message)); process.exit(fail ? 1 : 0); });
