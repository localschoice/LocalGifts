/**
 * #9 Gift video (brief 1 Dec 2026, migration 259): declared-file checks, real MP4 validation (15 s / 20 MB / MP4 only, H.264), the Gift
 * write guard (only a ready upload of the same location), signed playback, and the upload start / complete flow with storage stubbed.
 *   node --test --experimental-test-module-mocks __tests__/giftVideo.test.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';

// Gift video is off by default (hidden until Cloudflare); these tests cover the feature itself, so switch it on here.
process.env.GIFT_VIDEO_ENABLED = 'true';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mock } from 'node:test';
import { createDb } from './helpers/voucherHarness.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const db = createDb();
const stored = new Map(); const removed = [];
const storage = {
  from: () => ({
    createSignedUploadUrl: async (p) => ({ data: { signedUrl: `https://upload.test/${p}` }, error: null }),
    getPublicUrl: (p) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/gift-videos/${p}` } }),
    download: async (p) => (stored.has(p) ? { data: new Blob([stored.get(p)]), error: null } : { data: null, error: { message: 'not found' } }),
    remove: async (paths) => { removed.push(...paths); return { error: null }; },
    createSignedUrl: async (p) => ({ data: { signedUrl: `https://signed.test/${p}` }, error: null }),
  }),
};
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { ...db.client, storage } });
const svc = await import('../services/business.giftVideo.service.js');

// The repo's example Reveal video (H.264 MP4, 22.9 s). A copy with its movie header rewritten to 10 s stands in for a valid clip.
const LONG = readFileSync(path.resolve(here, '../../local-gifts/public/reveal/gift-reveal-example.mp4'));
function withDuration(buf, seconds) {
  const b = Buffer.from(buf);
  const i = b.indexOf('mvhd');
  const v = b[i + 4];
  const ts = v === 1 ? b.readUInt32BE(i + 4 + 4 + 16) : b.readUInt32BE(i + 4 + 4 + 8);
  if (v === 1) b.writeBigUInt64BE(BigInt(ts * seconds), i + 4 + 4 + 20); else b.writeUInt32BE(ts * seconds, i + 4 + 4 + 12);
  // track headers carry their own duration too
  for (let j = b.indexOf('tkhd'); j !== -1; j = b.indexOf('tkhd', j + 4)) {
    const tv = b[j + 4];
    if (tv === 1) b.writeBigUInt64BE(BigInt(ts * seconds), j + 4 + 4 + 24); else b.writeUInt32BE(ts * seconds, j + 4 + 4 + 16);
  }
  return b;
}
const SHORT = withDuration(LONG, 10);
const LOC = 'loc-a';

test('declared file: MP4 only, not empty, max 20 MB', () => {
  assert.equal(svc.checkDeclaredVideo({ mimeType: 'video/mp4', sizeBytes: 1000 }), null);
  assert.equal(svc.checkDeclaredVideo({ mimeType: 'video/quicktime', sizeBytes: 1000 }).code, 'video_unsupported');
  assert.equal(svc.checkDeclaredVideo({ mimeType: 'video/mp4', sizeBytes: 0 }).code, 'video_unreadable');
  assert.equal(svc.checkDeclaredVideo({ mimeType: 'video/mp4', sizeBytes: 20 * 1024 * 1024 + 1 }).status, 413);
});

test('real validation: a 10 s H.264 MP4 passes, the 22.9 s original is too long, garbage is unreadable, > 20 MB refused', async () => {
  const ok = await svc.validateGiftVideo(SHORT);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.ok(Math.abs(ok.durationSeconds - 10) < 0.6, `duration ${ok.durationSeconds}`);
  const long = await svc.validateGiftVideo(LONG);
  assert.equal(long.code, 'video_too_long');
  assert.match(long.message, /15 seconds/);
  assert.equal((await svc.validateGiftVideo(Buffer.from('not a video at all'))).ok, false);
  assert.equal((await svc.validateGiftVideo(Buffer.alloc(20 * 1024 * 1024 + 1))).code, 'video_too_large');
});

test('upload flow: start hands out a signed link, complete validates the stored file and keeps or deletes it', async () => {
  db.reset(); stored.clear(); removed.length = 0;
  const s1 = await svc.startGiftVideoUpload(LOC, { mimeType: 'video/mp4', sizeBytes: SHORT.length });
  assert.match(s1.upload_url, /^https:\/\/upload\.test\/gift-media\/loc-a\//);
  assert.equal(s1.max_seconds, 15);
  const row = db.rows('gift_media_videos')[0];
  assert.equal(row.status, 'uploading');
  stored.set(row.storage_path, SHORT);
  await assert.rejects(svc.completeGiftVideoUpload('other-loc', s1.video_id), { code: 'video_not_found' });
  const done = await svc.completeGiftVideoUpload(LOC, s1.video_id);
  assert.equal(done.url, row.url);
  assert.match(done.playback_url, /^https:\/\/signed\.test\//);
  assert.equal(db.rows('gift_media_videos')[0].status, 'ready');

  const s2 = await svc.startGiftVideoUpload(LOC, { mimeType: 'video/mp4', sizeBytes: LONG.length });
  const row2 = db.rows('gift_media_videos').find((r) => r.id === s2.video_id);
  stored.set(row2.storage_path, LONG);
  await assert.rejects(svc.completeGiftVideoUpload(LOC, s2.video_id), { code: 'video_too_long' });
  assert.equal(row2.status, 'failed');
  assert.deepEqual(removed, [row2.storage_path], 'a refused file is deleted from storage');
  await assert.rejects(svc.startGiftVideoUpload(LOC, { mimeType: 'video/webm', sizeBytes: 10 }), { code: 'video_unsupported' });
});

test('Gift write guard: only a ready video of the same location; empty clears; signed playback for reads', async () => {
  db.reset();
  db.seed('gift_media_videos', [
    { id: 'v1', location_id: LOC, url: 'https://x.supabase.co/storage/v1/object/public/gift-videos/gift-media/loc-a/ok.mp4', status: 'ready', duration_seconds: 12.3 },
    { id: 'v2', location_id: 'other', url: 'https://x.supabase.co/storage/v1/object/public/gift-videos/gift-media/other/a.mp4', status: 'ready' },
    { id: 'v3', location_id: LOC, url: 'https://x.supabase.co/storage/v1/object/public/gift-videos/gift-media/loc-a/up.mp4', status: 'uploading' },
  ]);
  const f = { video_url: db.rows('gift_media_videos')[0].url };
  await svc.applyGiftVideo(f, LOC);
  await assert.rejects(svc.applyGiftVideo({ video_url: db.rows('gift_media_videos')[1].url }, LOC), { code: 'video_invalid' });
  await assert.rejects(svc.applyGiftVideo({ video_url: db.rows('gift_media_videos')[2].url }, LOC), { code: 'video_invalid' });
  await assert.rejects(svc.applyGiftVideo({ video_url: 'https://evil.test/x.mp4' }, LOC), { code: 'video_invalid' });
  const cleared = { video_url: '' };
  await svc.applyGiftVideo(cleared, LOC);
  assert.equal(cleared.video_url, null);
  const g = await svc.withGiftVideo({ id: 'g', video_url: f.video_url });
  assert.equal(g.video.duration_seconds, 12.3);
  assert.match(g.video.url, /^https:\/\/signed\.test\/gift-media\/loc-a\/ok\.mp4/);
  assert.equal((await svc.withGiftVideo({ id: 'g', video_url: null })).video, null);
});
