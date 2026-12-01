'use client';

/**
 * #9 Gift video (client brief 1 Dec 2026): ONE optional short video per Gift, next to the Gift photos in the Gift Maker. MP4, max. 15 s,
 * max. 20 MB. The browser checks type, size and duration first (quick feedback); the server validates the stored file again before it can
 * be saved on the Gift. Preview, replace or remove. Uploads go straight to private storage with a signed link (lib/uploadVideo.js).
 *   value = { url, previewUrl } | null; onChange(next).
 */
import { useRef, useState } from 'react';
import { Film, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { lgGiftsApi } from '@/services/api';
import { putWithProgress } from '@/lib/uploadVideo';

export const GIFT_VIDEO_MAX_SECONDS = 15;
export const GIFT_VIDEO_MAX_BYTES = 20 * 1024 * 1024;

/** Duration of a local video file in seconds (null when the browser cannot read it). */
function readDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    const done = (d) => { URL.revokeObjectURL(url); resolve(d); };
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}

const ERROR_KEYS = {
  video_too_long: ['maker.video_too_long', 'The video is longer than 15 seconds.'],
  video_too_large: ['maker.video_too_large', 'The video is larger than 20 MB.'],
  video_unsupported: ['maker.video_type', 'Choose an MP4 video.'],
  video_codec: ['maker.video_codec', 'This video format does not play on every device. Choose a standard (H.264) MP4 video.'],
};

export function GiftVideoInput({ value, onChange, locationId, t, isLive = false }) {
  const fileRef = useRef(null);
  const [state, setState] = useState(null); // null | { phase: 'upload' | 'check', progress }
  const [error, setError] = useState('');
  const say = (code) => { const [k, f] = ERROR_KEYS[code] ?? ['maker.video_error', 'The video could not be uploaded. Please try again.']; setError(t(k, f)); };

  async function pick(file) {
    if (!file) return;
    setError('');
    if (file.type !== 'video/mp4') return say('video_unsupported');
    if (file.size > GIFT_VIDEO_MAX_BYTES) return say('video_too_large');
    const duration = await readDuration(file);
    if (duration != null && duration > GIFT_VIDEO_MAX_SECONDS + 0.5) return say('video_too_long');
    try {
      setState({ phase: 'upload', progress: 0 });
      const start = (await lgGiftsApi.startVideoUpload(locationId, file)).data;
      await putWithProgress(start.upload_url, file, (p) => setState({ phase: 'upload', progress: p }));
      setState({ phase: 'check', progress: 100 });
      const done = (await lgGiftsApi.completeVideoUpload(locationId, start.video_id)).data;
      onChange({ url: done.url, previewUrl: done.playback_url ?? null });
    } catch (err) {
      say(err?.response?.data?.error ?? err?.code);
    } finally {
      setState(null);
    }
  }

  const busy = !!state;
  return (
    <div className="space-y-2" data-testid="maker-video">
      {value?.url ? (
        <div className="flex items-start gap-3">
          <video src={value.previewUrl ?? undefined} controls muted playsInline preload="metadata" aria-label={t('maker.video_preview', 'Video preview')} className="h-28 w-20 shrink-0 rounded-xl bg-black object-cover" data-testid="maker-video-preview" />
          <div className="flex flex-col gap-1.5">
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy hover:underline disabled:opacity-60" data-testid="maker-video-replace">
              <RefreshCw className="size-4" aria-hidden="true" />{t('maker.video_replace', 'Replace')}
            </button>
            <button type="button" onClick={() => onChange(null)} disabled={busy} className="inline-flex items-center gap-1.5 text-sm font-semibold text-destructive hover:underline disabled:opacity-60" data-testid="maker-video-remove">
              <Trash2 className="size-4" aria-hidden="true" />{t('maker.video_remove', 'Remove video')}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-input bg-background text-sm font-semibold text-navy transition-colors hover:bg-muted/60 disabled:opacity-60" data-testid="maker-video-add">
          <Film className="size-4" aria-hidden="true" />{t('maker.video_add', 'Add a video')}
        </button>
      )}
      {busy && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status" data-testid="maker-video-busy">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          {state.phase === 'upload' ? `${t('maker.video_uploading', 'Uploading video…')} ${state.progress}%` : t('maker.video_checking', 'Checking video…')}
        </p>
      )}
      <input ref={fileRef} type="file" accept="video/mp4" className="sr-only" tabIndex={-1} aria-hidden="true" data-testid="maker-video-input" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      {error && <p className="text-xs text-destructive" role="alert" data-testid="maker-video-error">{error}</p>}
      <p className="text-xs text-muted-foreground">{t('maker.video_hint', 'One short MP4 video, max. 15 seconds and 20 MB. Customers see it in your Gift gallery.')}</p>
      {isLive && <p className="text-xs text-muted-foreground">{t('maker.video_review_note', 'On a live Gift, a new or removed video is checked by LocalGifts before customers see it.')}</p>}
    </div>
  );
}
