/**
 * Gift video (#9) is switched off until it moves to Cloudflare (owner decision 1 Dec 2026). With GIFT_VIDEO_ENABLED unset:
 * uploads and new video links are refused, no video is shown publicly; removing a video stays allowed.
 */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from './helpers/voucherHarness.js';

delete process.env.GIFT_VIDEO_ENABLED;
const here = path.dirname(fileURLToPath(import.meta.url));
const db = createDb();
// Any storage call while the switch is off would be a bug: make it fail loudly.
const storage = { from: () => { throw new Error('storage must not be used while Gift video is off'); } };
mock.module(path.resolve(here, '../config/supabaseAdmin.js'), { defaultExport: { ...db.client, storage } });
const svc = await import('../services/business.giftVideo.service.js');

test('switch is off by default and only "true" switches it on', () => {
  delete process.env.GIFT_VIDEO_ENABLED;
  assert.equal(svc.giftVideoEnabled(), false);
  process.env.GIFT_VIDEO_ENABLED = 'false';
  assert.equal(svc.giftVideoEnabled(), false);
  process.env.GIFT_VIDEO_ENABLED = 'TRUE';
  assert.equal(svc.giftVideoEnabled(), true);
  delete process.env.GIFT_VIDEO_ENABLED;
});

test('while off: upload start/complete and saving a video are refused; clearing is allowed; nothing is shown', async () => {
  delete process.env.GIFT_VIDEO_ENABLED;
  await assert.rejects(() => svc.startGiftVideoUpload('loc', { mimeType: 'video/mp4', sizeBytes: 1000 }), (e) => e.code === 'video_disabled' && e.status === 403);
  await assert.rejects(() => svc.completeGiftVideoUpload('loc', 'vid'), (e) => e.code === 'video_disabled');
  await assert.rejects(() => svc.applyGiftVideo({ video_url: 'https://x/v.mp4' }, 'loc'), (e) => e.code === 'video_disabled');
  const cleared = { video_url: '' };
  await svc.applyGiftVideo(cleared, 'loc');
  assert.equal(cleared.video_url, null);
  assert.equal(await svc.publicGiftVideo('00000000-0000-0000-0000-000000000000'), null);
  assert.deepEqual(await svc.withGiftVideo({ id: 'g', video_url: 'https://x/v.mp4' }), { id: 'g', video_url: 'https://x/v.mp4', video: null });
});
