/**
 * services/wrapped.video.service.js
 *
 * Gift Wrapped 2.0 (#52 part B), §4.1 - the optional personal video. The SERVER decides whether a video is acceptable, never the
 * browser: actual media type (not just the file extension / declared MIME), decodability, a video track, at most 30 seconds and
 * 50 MB, MP4 / MOV only, H.264 video. Only a video that passed is recorded in `gift_video_assets`; the EUR 0.99 video fee is charged only
 * for a URL found there (`isValidatedVideoUrl`), so a failed or tampered video never costs money.
 *
 * Duration/container are read with `music-metadata` (pure JS, no ffmpeg needed on the server).
 */
import { parseBuffer } from 'music-metadata';
import supabaseAdmin from '../config/supabaseAdmin.js';
import {
  WRAPPED_VIDEO_MAX_SECONDS, WRAPPED_VIDEO_MAX_BYTES, WRAPPED_VIDEO_MIME_TYPES, WRAPPED_VIDEO_ERROR, WRAPPED_VIDEO_MAX_UPLOADS_PER_DAY,
} from '../constants/wrapped.js';

// Container names music-metadata reports for the allowed formats (MP4 brands, QuickTime).
const MP4_BRAND = /^(isom|iso2|avc1|mp41|mp42|mp4|m4v|dash|msdh|3gp|3g2)/i;
const isAllowedContainer = (container = '') => MP4_BRAND.test(container) || container === 'qt';
// The video codec must be H.264 (AVC): it plays in every mobile and desktop browser. HEVC / H.265 (the default of some phone cameras) does not
// play in Chrome / Firefox on most computers, so a recipient could not watch it and the buyer must not be charged for it.
const isPlayableCodec = (codec = '') => /avc|h\.?264/i.test(codec);

const fail = (code, message) => ({ ok: false, code, message });

/**
 * @param {{ buffer: Buffer, mimetype: string }} file
 * @returns {Promise<{ ok: true, durationSeconds: number, sizeBytes: number, container: string } | { ok: false, code: string, message: string }>}
 */
export async function validateVideoFile({ buffer, mimetype }) {
  if (!buffer?.length) return fail(WRAPPED_VIDEO_ERROR.UNREADABLE, 'The video file is empty.');
  if (buffer.length > WRAPPED_VIDEO_MAX_BYTES) return fail(WRAPPED_VIDEO_ERROR.TOO_LARGE, 'The video is larger than 50 MB.');
  if (!WRAPPED_VIDEO_MIME_TYPES.includes(mimetype)) return fail(WRAPPED_VIDEO_ERROR.UNSUPPORTED, 'Only MP4 and MOV videos are supported.');

  let meta;
  try {
    meta = await parseBuffer(buffer, { mimeType: mimetype }, { duration: true });
  } catch {
    return fail(WRAPPED_VIDEO_ERROR.UNREADABLE, 'This video could not be read. Try another file.');
  }

  const container = meta.format?.container ?? '';
  if (!isAllowedContainer(container)) return fail(WRAPPED_VIDEO_ERROR.UNSUPPORTED, 'Only MP4 and MOV videos are supported.');

  const videoTrack = (meta.format?.trackInfo ?? []).find((t) => t.video);
  const hasVideoTrack = !!videoTrack;
  const duration = meta.format?.duration;
  if (!hasVideoTrack || typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
    return fail(WRAPPED_VIDEO_ERROR.UNREADABLE, 'This video could not be read. Try another file.');
  }
  if (duration > WRAPPED_VIDEO_MAX_SECONDS + 0.5) { // half a second of container rounding is not a reason to refuse
    return fail(WRAPPED_VIDEO_ERROR.TOO_LONG, 'The video is longer than 30 seconds.');
  }
  if (!isPlayableCodec(videoTrack.codecName)) {
    return fail(WRAPPED_VIDEO_ERROR.CODEC, 'This video format will not play on every device. Choose a standard (H.264) MP4 or MOV video.');
  }
  return { ok: true, durationSeconds: Math.round(duration * 100) / 100, sizeBytes: buffer.length, container };
}

/** Records a validated, stored video so the checkout can trust it. */
export async function recordValidatedVideo({ url, mimeType, sizeBytes, durationSeconds }) {
  const { error } = await supabaseAdmin.from('gift_video_assets').upsert(
    { url, mime_type: mimeType, size_bytes: sizeBytes, duration_seconds: durationSeconds, validated_at: new Date().toISOString() },
    { onConflict: 'url' },
  );
  if (error) throw error;
}

/**
 * True when `url` may be attached to the given intent: it is a validated, kept video AND it was uploaded by that same intent (or an older
 * video from before uploads were tied to an owner). Stops one buyer from attaching a link to someone else's private video.
 * Pass `intentId = null` while the intent does not exist yet: then only an unowned (older) video qualifies.
 */
export async function canAttachVideo(url, intentId = null) {
  if (!url) return false;
  const { data, error } = await supabaseAdmin.from('gift_video_assets').select('owner_intent_id').eq('url', url).eq('status', 'ready').maybeSingle();
  if (error) throw error;
  if (!data) return false;
  return data.owner_intent_id == null || data.owner_intent_id === intentId;
}

/** True only for a video this server validated (found in gift_video_assets). */
export async function isValidatedVideoUrl(url) {
  if (!url) return false;
  const { data, error } = await supabaseAdmin.from('gift_video_assets').select('id').eq('url', url).eq('status', 'ready').maybeSingle();
  if (error) throw error;
  return !!data;
}

export async function getVideoAsset(url) {
  if (!url) return null;
  const { data, error } = await supabaseAdmin.from('gift_video_assets').select('url, mime_type, size_bytes, duration_seconds').eq('url', url).eq('status', 'ready').maybeSingle();
  if (error) throw error;
  return data;
}

// ---- Direct-to-storage upload sessions -------------------------------------------------------------------------------------------------
// The browser uploads straight to private storage (the API server cannot take a large body) with a single-use signed link, then asks the
// server to validate. Until that succeeds the asset is 'uploading' and counts for nothing (no fee, not attachable to an order).
const UPLOAD_BUCKET = 'gift-videos';
const EXT_BY_MIME = { 'video/mp4': 'mp4', 'video/quicktime': 'mov' };
const err = (status, code, message) => Object.assign(new Error(message), { status, code });

/**
 * Who may upload: a signed-in customer, or the holder of an open checkout intent (the intent id is the capability guest checkout runs on).
 * Returns the owner to record on the asset, or throws 401 / 403.
 */
export async function resolveUploadActor({ customerId = null, intentId = null }) {
  if (intentId) {
    const { data, error } = await supabaseAdmin.from('lg_checkout_intents').select('id, status').eq('id', intentId).maybeSingle();
    if (error) throw error;
    if (!data || data.status === 'paid') throw err(403, WRAPPED_VIDEO_ERROR.NOT_ALLOWED, 'This order can no longer take a video.');
    return { intentId: data.id, customerId };
  }
  if (customerId) return { intentId: null, customerId };
  throw err(401, WRAPPED_VIDEO_ERROR.NOT_ALLOWED, 'Sign in to add a video.');
}

/** Step 1: validates what the browser says it will send, then hands out a single-use signed upload link. */
export async function startVideoUpload({ actor, mimeType, sizeBytes }) {
  if (!WRAPPED_VIDEO_MIME_TYPES.includes(mimeType)) throw err(422, WRAPPED_VIDEO_ERROR.UNSUPPORTED, 'Only MP4 and MOV videos are supported.');
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) throw err(422, WRAPPED_VIDEO_ERROR.UNREADABLE, 'The video file is empty.');
  if (sizeBytes > WRAPPED_VIDEO_MAX_BYTES) throw err(413, WRAPPED_VIDEO_ERROR.TOO_LARGE, 'The video is larger than 50 MB.');

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  let count = supabaseAdmin.from('gift_video_assets').select('id', { count: 'exact', head: true }).gte('created_at', since);
  count = actor.intentId ? count.eq('owner_intent_id', actor.intentId) : count.eq('owner_customer_id', actor.customerId);
  const { count: recent, error: countError } = await count;
  if (countError) throw countError;
  if ((recent ?? 0) >= WRAPPED_VIDEO_MAX_UPLOADS_PER_DAY) throw err(429, WRAPPED_VIDEO_ERROR.TOO_MANY, 'Too many video uploads. Please try again later.');

  const path = `video-messages/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${EXT_BY_MIME[mimeType]}`;
  const { data: signed, error: signError } = await supabaseAdmin.storage.from(UPLOAD_BUCKET).createSignedUploadUrl(path);
  if (signError || !signed?.signedUrl) throw signError ?? new Error('Could not create an upload link');

  const url = supabaseAdmin.storage.from(UPLOAD_BUCKET).getPublicUrl(path).data.publicUrl; // the video's identity (the bucket itself is private)
  const { data: asset, error } = await supabaseAdmin
    .from('gift_video_assets')
    .insert({ url, status: 'uploading', storage_path: path, mime_type: mimeType, size_bytes: sizeBytes, owner_intent_id: actor.intentId, owner_customer_id: actor.customerId })
    .select('id')
    .single();
  if (error) throw error;
  return { asset_id: asset.id, upload_url: signed.signedUrl, max_bytes: WRAPPED_VIDEO_MAX_BYTES };
}

/** Step 2, after the browser finished uploading: download the stored file, validate it for real, then keep it (ready) or remove it (failed). */
export async function completeVideoUpload({ actor, assetId }) {
  const { data: asset, error } = await supabaseAdmin
    .from('gift_video_assets').select('id, url, status, storage_path, mime_type, owner_intent_id, owner_customer_id, duration_seconds, size_bytes').eq('id', assetId).maybeSingle();
  if (error) throw error;
  const owned = asset && ((actor.intentId && asset.owner_intent_id === actor.intentId) || (actor.customerId && asset.owner_customer_id === actor.customerId));
  if (!owned) throw err(404, WRAPPED_VIDEO_ERROR.NOT_ALLOWED, 'Upload not found.');
  if (asset.status === 'ready') return { url: asset.url, duration_seconds: Number(asset.duration_seconds), playback_url: await getPlaybackUrl(asset.url) };
  if (asset.status === 'failed') throw err(422, WRAPPED_VIDEO_ERROR.UNREADABLE, 'This upload was rejected. Choose the video again.');

  const reject = async (code, message, status = 422) => {
    await supabaseAdmin.storage.from(UPLOAD_BUCKET).remove([asset.storage_path]).catch(() => {});
    await supabaseAdmin.from('gift_video_assets').update({ status: 'failed', error_code: code }).eq('id', asset.id);
    throw err(status, code, message);
  };

  const { data: blob, error: downloadError } = await supabaseAdmin.storage.from(UPLOAD_BUCKET).download(asset.storage_path);
  if (downloadError || !blob) return reject(WRAPPED_VIDEO_ERROR.UNREADABLE, 'The video did not finish uploading. Try again.');
  const buffer = Buffer.from(await blob.arrayBuffer());

  const check = await validateVideoFile({ buffer, mimetype: asset.mime_type });
  if (!check.ok) return reject(check.code, check.message, check.code === WRAPPED_VIDEO_ERROR.TOO_LARGE ? 413 : 422);

  const { error: updateError } = await supabaseAdmin
    .from('gift_video_assets')
    .update({ status: 'ready', size_bytes: check.sizeBytes, duration_seconds: check.durationSeconds, validated_at: new Date().toISOString(), error_code: null })
    .eq('id', asset.id);
  if (updateError) throw updateError;
  return { url: asset.url, duration_seconds: check.durationSeconds, playback_url: await getPlaybackUrl(asset.url) };
}

// ---- Private storage: playback through short-lived signed links ---------------------------------------------------------------------
// Videos live in the private `gift-videos` bucket (migration 188) and are NEVER deleted automatically (not after redemption, not after the
// Gift expires): they are a personal memory. The stored URL (in gift_video_assets / the story snapshot) is only the video's identity; what a
// browser actually plays is a signed link made fresh each time the story is served. Signing also works while the bucket is still public.
const VIDEO_BUCKET = 'gift-videos';
const VIDEO_PATH = /\/storage\/v1\/object\/(?:public|sign|authenticated)\/gift-videos\/([^?]+)/;
const PLAYBACK_SECONDS = 6 * 60 * 60;

/** A signed, time-limited link for a stored video URL (or the original URL if it is not one of ours / signing fails). */
export async function getPlaybackUrl(url, expiresIn = PLAYBACK_SECONDS) {
  const m = typeof url === 'string' ? url.match(VIDEO_PATH) : null;
  if (!m) return url;
  try {
    const { data, error } = await supabaseAdmin.storage.from(VIDEO_BUCKET).createSignedUrl(decodeURIComponent(m[1]), expiresIn);
    if (error || !data?.signedUrl) return url;
    return data.signedUrl;
  } catch {
    return url;
  }
}

/** A story object whose video (if any) carries a fresh signed playback link. Never mutates its input. */
export async function withPlayableVideo(story) {
  if (!story?.video?.url) return story;
  return { ...story, video: { ...story.video, url: await getPlaybackUrl(story.video.url) } };
}
