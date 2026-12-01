/**
 * Uploads a gift video straight to private storage (LocalGifts 1.0 section 7): the API server cannot take a 100 MB request body, so it only
 * hands out a single-use signed link (start) and validates the stored file afterwards (complete). In between, the browser sends the file
 * itself, which is what makes a real upload progress bar possible.
 *
 *   const { url, playbackUrl, durationSeconds } = await uploadVideo({ file, intentId, onProgress, signal });
 *
 * Throws an Error whose `.code` is the server's machine-readable reason (video_too_large, video_too_long, video_unsupported,
 * video_codec_unsupported, video_unreadable, video_upload_not_allowed, ...) or 'aborted' when `signal` fires.
 */
import { lgCustomerApi } from '@/services/customerApi';

const fail = (code, message) => Object.assign(new Error(message ?? code), { code });

export function putWithProgress(url, file, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(fail('upload_failed', `Storage answered ${xhr.status}`)));
    xhr.onerror = () => reject(fail('upload_failed', 'Network error during upload'));
    xhr.onabort = () => reject(fail('aborted'));
    if (signal) {
      if (signal.aborted) return reject(fail('aborted'));
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    const form = new FormData(); // the format Supabase's signed upload link expects: cache control + the file as the unnamed part
    form.append('cacheControl', '3600');
    form.append('', file);
    xhr.send(form);
  });
}

const codeOf = (err) => err?.code && !err.response ? err.code : (err?.response?.data?.error ?? 'upload_failed');

export async function uploadVideo({ file, intentId = null, onProgress, signal }) {
  let start;
  try {
    start = (await lgCustomerApi.videoUploadStart({
      intent_id: intentId ?? undefined,
      content_type: file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : 'video/mp4'),
      size_bytes: file.size,
    })).data;
  } catch (err) {
    throw fail(codeOf(err));
  }

  try {
    await putWithProgress(start.upload_url, file, onProgress, signal);
  } catch (err) {
    throw fail(codeOf(err));
  }
  onProgress?.(100);

  try {
    const done = (await lgCustomerApi.videoUploadComplete({ intent_id: intentId ?? undefined, asset_id: start.asset_id })).data;
    return { url: done.url, playbackUrl: done.playback_url ?? null, durationSeconds: done.duration_seconds ?? null };
  } catch (err) {
    throw fail(codeOf(err));
  }
}
