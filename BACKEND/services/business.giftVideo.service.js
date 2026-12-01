/**
 * #9 Gift video (client brief 1 Dec 2026, migration 259): one optional short video per Gift, in the existing Gift gallery.
 *
 * Rules the SERVER enforces (the browser only checks the duration as a courtesy): MP4 only, at most 15 seconds, at most 20 MB, a readable
 * H.264 video track (plays in every mobile / desktop browser). Same direct-to-storage flow as the Gift Reveal video (the API runs as a
 * serverless function with a small request cap): start = a single-use signed upload link into the existing private `gift-videos` bucket,
 * complete = the server downloads the stored file, validates it for real and keeps it (ready) or deletes it (failed). Only a ready video of
 * the business's own location can be set as `gifts.video_url`; that field is reviewed like the photos once the Gift is live
 * (REVIEWED_GIFT_FIELDS). Playback always goes through short-lived signed links (getPlaybackUrl).
 */
import supabaseAdmin from '../config/supabaseAdmin.js';
import { getPlaybackUrl, validateVideoFile } from './wrapped.video.service.js';

/**
 * Gift video is switched OFF until it moves to Cloudflare (owner decision 1 Dec 2026). Set GIFT_VIDEO_ENABLED=true to switch it on:
 * then businesses can upload again and existing videos show on the Gift page and in stories. While off: uploads and new video links
 * are refused, and no video is shown anywhere (the data stays untouched).
 */
export const giftVideoEnabled = () => String(process.env.GIFT_VIDEO_ENABLED ?? '').toLowerCase() === 'true';
const DISABLED_MESSAGE = 'Gift video is not available yet.';

export const GIFT_VIDEO_MAX_SECONDS = 15;
export const GIFT_VIDEO_MAX_BYTES = 20 * 1024 * 1024;
export const GIFT_VIDEO_MIME = 'video/mp4';
const BUCKET = 'gift-videos';
const MAX_UPLOADS_PER_DAY = 30;
const err = (status, code, message) => Object.assign(new Error(message), { status, code });
const missingTable = (e) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /gift_media_videos/.test(e.message ?? ''));
const UNAVAILABLE = 'Gift videos are available once database migration 259 is applied.';

/** Pure check of what the browser says it will upload. Returns null or { status, code, message }. */
export function checkDeclaredVideo({ mimeType, sizeBytes }) {
  if (mimeType !== GIFT_VIDEO_MIME) return { status: 422, code: 'video_unsupported', message: 'Only MP4 videos are supported.' };
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) return { status: 422, code: 'video_unreadable', message: 'The video file is empty.' };
  if (sizeBytes > GIFT_VIDEO_MAX_BYTES) return { status: 413, code: 'video_too_large', message: 'The video is larger than 20 MB.' };
  return null;
}

/** Validates a stored file: the shared MP4 checks, then the Gift limits (15 s, 20 MB, MP4 container only). */
export async function validateGiftVideo(buffer) {
  if (!buffer?.length) return { ok: false, code: 'video_unreadable', message: 'The video file is empty.' };
  if (buffer.length > GIFT_VIDEO_MAX_BYTES) return { ok: false, code: 'video_too_large', message: 'The video is larger than 20 MB.' };
  const check = await validateVideoFile({ buffer, mimetype: GIFT_VIDEO_MIME });
  if (!check.ok) {
    if (check.code === 'video_too_long') return { ok: false, code: 'video_too_long', message: 'The video is longer than 15 seconds.' };
    return { ok: false, code: check.code === 'video_codec_unsupported' ? 'video_codec' : check.code, message: check.message };
  }
  if (check.container === 'qt') return { ok: false, code: 'video_unsupported', message: 'Only MP4 videos are supported.' };
  if (check.durationSeconds > GIFT_VIDEO_MAX_SECONDS + 0.5) return { ok: false, code: 'video_too_long', message: 'The video is longer than 15 seconds.' };
  return check;
}

/** Step 1: a signed upload link for the business's own location. */
export async function startGiftVideoUpload(locationId, { mimeType, sizeBytes }) {
  if (!giftVideoEnabled()) throw err(403, 'video_disabled', DISABLED_MESSAGE);
  const bad = checkDeclaredVideo({ mimeType, sizeBytes });
  if (bad) throw err(bad.status, bad.code, bad.message);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error: cErr } = await supabaseAdmin.from('gift_media_videos').select('id', { count: 'exact', head: true }).eq('location_id', locationId).gte('created_at', since);
  if (missingTable(cErr)) throw err(503, 'video_unavailable', UNAVAILABLE);
  if (cErr) throw cErr;
  if ((count ?? 0) >= MAX_UPLOADS_PER_DAY) throw err(429, 'video_too_many', 'Too many video uploads today. Please try again tomorrow.');

  const path = `gift-media/${locationId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.mp4`;
  const { data: signed, error: sErr } = await supabaseAdmin.storage.from(BUCKET).createSignedUploadUrl(path);
  if (sErr || !signed?.signedUrl) throw sErr ?? new Error('Could not create an upload link');
  const url = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl; // the video's identity; playback is signed
  const { data: row, error } = await supabaseAdmin.from('gift_media_videos')
    .insert({ location_id: locationId, url, storage_path: path, mime_type: mimeType, size_bytes: sizeBytes, status: 'uploading' })
    .select('id').single();
  if (error) throw error;
  return { video_id: row.id, upload_url: signed.signedUrl, max_bytes: GIFT_VIDEO_MAX_BYTES, max_seconds: GIFT_VIDEO_MAX_SECONDS };
}

/** Step 2: download, validate for real, keep (ready) or delete (failed). */
export async function completeGiftVideoUpload(locationId, videoId) {
  if (!giftVideoEnabled()) throw err(403, 'video_disabled', DISABLED_MESSAGE);
  const { data: v, error } = await supabaseAdmin.from('gift_media_videos').select('id, location_id, url, storage_path, status, duration_seconds, size_bytes').eq('id', videoId).maybeSingle();
  if (missingTable(error)) throw err(503, 'video_unavailable', UNAVAILABLE);
  if (error) throw error;
  if (!v || v.location_id !== locationId) throw err(404, 'video_not_found', 'Upload not found.');
  if (v.status === 'ready') return { url: v.url, duration_seconds: Number(v.duration_seconds), size_bytes: Number(v.size_bytes), playback_url: await getPlaybackUrl(v.url) };
  if (v.status === 'failed') throw err(422, 'video_unreadable', 'This upload was rejected. Choose the video again.');
  const reject = async (code, message, status = 422) => {
    await supabaseAdmin.storage.from(BUCKET).remove([v.storage_path]).catch(() => {});
    await supabaseAdmin.from('gift_media_videos').update({ status: 'failed', error_code: code }).eq('id', v.id);
    throw err(status, code, message);
  };
  const { data: blob, error: dErr } = await supabaseAdmin.storage.from(BUCKET).download(v.storage_path);
  if (dErr || !blob) return reject('video_unreadable', 'The video did not finish uploading. Try again.');
  const check = await validateGiftVideo(Buffer.from(await blob.arrayBuffer()));
  if (!check.ok) return reject(check.code, check.message, check.code === 'video_too_large' ? 413 : 422);
  const { error: uErr } = await supabaseAdmin.from('gift_media_videos')
    .update({ status: 'ready', size_bytes: check.sizeBytes, duration_seconds: check.durationSeconds, validated_at: new Date().toISOString(), error_code: null })
    .eq('id', v.id);
  if (uErr) throw uErr;
  return { url: v.url, duration_seconds: check.durationSeconds, size_bytes: check.sizeBytes, playback_url: await getPlaybackUrl(v.url) };
}

/** Gift write guard: `video_url` must be empty or a ready video uploaded for this same location. Mutates `fields`. */
export async function applyGiftVideo(fields, locationId) {
  if (fields.video_url === undefined) return;
  const url = fields.video_url || null;
  fields.video_url = url;
  if (!url) return; // removing a video is always allowed
  if (!giftVideoEnabled()) throw err(403, 'video_disabled', DISABLED_MESSAGE);
  const { data, error } = await supabaseAdmin.from('gift_media_videos').select('location_id, status').eq('url', url).maybeSingle();
  if (missingTable(error)) throw err(503, 'video_unavailable', UNAVAILABLE);
  if (error) throw error;
  if (!data || data.location_id !== locationId || data.status !== 'ready') throw err(400, 'video_invalid', 'Upload the video again.');
}

/** A Gift object with `video` = { url (signed playback), duration_seconds } or null; `video_url` (identity) kept as is. */
export async function withGiftVideo(gift) {
  if (!gift?.video_url || !giftVideoEnabled()) return gift ? { ...gift, video: null } : gift;
  let duration = null;
  const { data } = await supabaseAdmin.from('gift_media_videos').select('duration_seconds, status').eq('url', gift.video_url).maybeSingle();
  if (data?.status === 'ready') duration = Number(data.duration_seconds) || null;
  return { ...gift, video: { url: await getPlaybackUrl(gift.video_url), duration_seconds: duration } };
}

/** Public Gift page: the Gift's video, read separately so the page keeps working before migration 259. */
export async function publicGiftVideo(giftId) {
  if (!giftVideoEnabled()) return null;
  const { data, error } = await supabaseAdmin.from('gifts').select('video_url').eq('id', giftId).maybeSingle();
  if (error || !data?.video_url) return null;
  return (await withGiftVideo({ video_url: data.video_url })).video;
}
