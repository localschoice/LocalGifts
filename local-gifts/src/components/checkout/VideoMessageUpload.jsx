'use client';

import { useState, useRef } from 'react';
import { Video, Plus, Trash2, Play, Loader2, X } from 'lucide-react';
import { uploadVideo } from '@/lib/uploadVideo';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useLocalization } from '@/providers/LocalizationProvider';
import { VideoPlayerModal } from '@/components/reveal/VideoPlayerModal';
import { VideoNotAddedScreen } from '@/components/checkout/VideoNotAddedScreen';
import { cn } from '@/lib/utils';
import { useVideoPlayback } from '@/hooks/useWrapped';
import { formatEuro } from '@/lib/formatCustomer';
import { LG_VIDEO_FEE_CENTS } from '@/lib/constants/gifts';

const MAX_DURATION_SECONDS = 30.5; // 30s with 0.5s tolerance for precision
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB (the project's storage cap) (the server checks this again, and the type, decodability and duration)

export function VideoMessageUpload({ value, onChange, disabled = false, className, intentId = null }) {
  const { t } = useLocalization();
  const fileInputRef = useRef(null);
  const { session } = useCustomerAuth();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0); // 0-100, the real bytes sent
  const abortRef = useRef(null);
  // Uploading needs a signed-in customer or an open checkout (the server checks this too); a guest with no order started yet cannot.
  const canUpload = !!intentId || !!session;
  const [error, setError] = useState(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [videoDuration, setVideoDuration] = useState('00:28');
  // The stored `value` is the video's identity only (it is private); the buyer's own preview plays a short-lived signed link instead.
  // Right after an upload that link comes with the upload response; after a reload it is fetched for the intent.
  const [fresh, setFresh] = useState(null); // { stored, playback }
  const freshPlayback = fresh && fresh.stored === value ? fresh.playback : null;
  const { data: playbackData } = useVideoPlayback(intentId, !!value && !freshPlayback);
  const playUrl = freshPlayback || playbackData?.playback_url || null;

  // The SERVER decides whether a video is accepted (type, size, decodable, up to 30 s). Its machine-readable code becomes a clear message.
  function messageForCode(code) {
    switch (code) {
      case 'video_too_large': return t('checkout.personalise.video_too_large', 'Video file is too large. Maximum size is 50MB.');
      case 'video_too_long': return t('checkout.personalise.video_too_long_server', 'The video is longer than 30 seconds. Choose a shorter one.');
      case 'video_unsupported': return t('checkout.personalise.video_unsupported', 'Only MP4 and MOV videos are supported.');
      case 'video_codec_unsupported': return t('checkout.personalise.video_codec_unsupported', 'This video format will not play on every device. Choose a standard (H.264) MP4 or MOV video.');
      case 'video_upload_not_allowed': return t('checkout.personalise.video_not_allowed', 'Sign in or continue your order to add a video.');
      case 'video_too_many_uploads': return t('checkout.personalise.video_too_many', 'Too many video uploads. Please try again later.');
      case 'video_unreadable': return t('checkout.personalise.video_unreadable', 'This video could not be read. Try another file.');
      default: return t('checkout.personalise.video_upload_error', 'Could not upload video, please try again.');
    }
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input so same file can be re-selected if needed
    e.target.value = '';
    setError(null);

    if (!/\.(mp4|mov)$/i.test(file.name) && !['video/mp4', 'video/quicktime'].includes(file.type)) {
      setError(messageForCode('video_unsupported'));
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError(messageForCode('video_too_large'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.src = objectUrl;

    video.onloadedmetadata = async () => {
      URL.revokeObjectURL(objectUrl);
      const duration = video.duration;

      if (duration > MAX_DURATION_SECONDS) {
        setError(
          t('checkout.personalise.video_too_long', `Video is too long (${Math.round(duration)}s). Maximum allowed is 30 seconds.`)
            .replace('{duration}', Math.round(duration).toString())
        );
        return;
      }

      const durSeconds = Math.round(duration);
      const mins = Math.floor(durSeconds / 60);
      const secs = durSeconds % 60;
      setVideoDuration(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);

      setUploading(true);
      setProgress(0);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await uploadVideo({ file, intentId, onProgress: setProgress, signal: controller.signal });
        if (res.durationSeconds) {
          const total = Math.round(res.durationSeconds);
          setVideoDuration(`${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`);
        }
        setFresh({ stored: res.url, playback: res.playbackUrl });
        onChange(res.url);
      } catch (err) {
        if (err.code !== 'aborted') setError(messageForCode(err.code));
      } finally {
        abortRef.current = null;
        setUploading(false);
      }
    };

    video.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setError(messageForCode('video_unreadable'));
    };
  }

  function cancelUpload() {
    abortRef.current?.abort();
  }

  function handleRemove() {
    setError(null);
    onChange(null);
  }

  return (
    <div className={cn('space-y-2', className)}>
      <label htmlFor="video-message-input" className="sr-only">
        {t('checkout.personalise.video_title', 'Video message')} {t('checkout.personalise.optional', '(optional)')}
      </label>

      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,.mp4,.mov"
        onChange={handleFileChange}
        disabled={disabled || uploading || !canUpload}
        className="hidden"
        id="video-message-input"
      />

      {value && !uploading ? (
        /* Video already attached state — matches mockup with landscape thumbnail and square trash button */
        <div className="space-y-2">
        <div className="flex items-center gap-3">
          <div
            onClick={() => setShowPreviewModal(true)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && setShowPreviewModal(true)}
            className="group relative h-22 flex-1 cursor-pointer overflow-hidden rounded-2xl border border-border bg-black/90 shadow-xs transition-transform hover:scale-[1.01]"
            title={t('checkout.personalise.video_preview', 'Watch preview')}
          >
            <video
              src={playUrl || undefined}
              className="size-full object-cover opacity-90 transition-opacity group-hover:opacity-100"
              preload="metadata"
              muted
              playsInline
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
            <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-bold text-white shadow-xs backdrop-blur-xs">
              <Play className="size-2.5 fill-white text-white" aria-hidden="true" />
              <span>{videoDuration || '00:28'}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled || uploading}
            onClick={handleRemove}
            title={t('checkout.personalise.video_remove', 'Remove video')}
            className="flex size-22 shrink-0 items-center justify-center rounded-2xl border border-border bg-background text-navy/80 shadow-xs transition-colors hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
          >
            <Trash2 className="size-5" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          disabled={disabled || !canUpload}
          onClick={() => fileInputRef.current?.click()}
          data-testid="video-replace"
          className="px-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {t('checkout.personalise.video_replace', 'Replace video')}
        </button>
        </div>
      ) : (
        /* Empty state: the mock's soft "Video toevoegen  EUR 0,99 - optioneel  +" row */
        uploading ? (
          <div className="space-y-2 rounded-2xl bg-muted px-4 py-3" data-testid="video-progress">
            <div className="flex items-center gap-3">
              <Loader2 className="size-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1 text-sm font-semibold text-foreground" role="status" aria-live="polite">
                {progress >= 100
                  ? t('checkout.personalise.video_checking', 'Checking your video…')
                  : t('checkout.personalise.video_uploading_pct', 'Uploading video… {pct}%').replace('{pct}', String(progress))}
              </span>
              <button type="button" onClick={cancelUpload} aria-label={t('checkout.personalise.video_cancel', 'Cancel upload')} data-testid="video-cancel" className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-background" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
              <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${progress}%` }} data-testid="video-progress-bar" />
            </div>
          </div>
        ) : (
        <>
        <button
          type="button"
          disabled={disabled || !canUpload}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            'flex min-h-14 w-full items-center gap-3 rounded-2xl bg-muted px-4 py-3 text-left transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            !canUpload && 'cursor-not-allowed opacity-60'
          )}
        >
          <Video className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-navy">{t('checkout.personalise.video_add_short', 'Add video')}</span>
          </span>
          <span className="shrink-0 text-sm text-muted-foreground">{formatEuro(LG_VIDEO_FEE_CENTS)} · {t('checkout.personalise.optional_short', 'optional')}</span>
          <Plus className="size-5 shrink-0 text-primary" aria-hidden="true" />
        </button>
        {!canUpload && <p className="px-1 text-xs text-muted-foreground" data-testid="video-needs-login">{t('checkout.personalise.video_needs_login', 'Sign in to add a video message.')}</p>}
        <p className="px-1 text-xs text-muted-foreground">{t('checkout.personalise.video_specs', 'MP4 or MOV, up to 30 seconds and 50 MB.')}</p>
        </>
        )
      )}

      {error && (
        // mock page 42: a full-screen "this video was not added" view; the person can pick another file or carry on without one (no video, no charge)
        <div className="fixed inset-0 z-[60] overflow-y-auto bg-background">
          <p role="alert" data-testid="video-error" className="sr-only">{error}</p>
          <VideoNotAddedScreen
            message={error}
            feeCents={LG_VIDEO_FEE_CENTS}
            onPickAnother={() => { setError(null); fileInputRef.current?.click(); }}
            onContinueWithout={() => setError(null)}
          />
        </div>
      )}

      {showPreviewModal && playUrl && (
        <VideoPlayerModal
          videoUrl={playUrl}
          senderName={t('checkout.personalise.video_modal_title', 'Video preview')}
          onClose={() => setShowPreviewModal(false)}
        />
      )}
    </div>
  );
}
