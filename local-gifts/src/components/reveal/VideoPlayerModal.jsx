'use client';

import { useEffect, useRef } from 'react';
import { X, Video } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

export function VideoPlayerModal({ videoUrl, senderName, onClose }) {
  const { t } = useLocalization();
  const videoRef = useRef(null);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onClose?.();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!videoUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('reveal.video.title', senderName ? `Video message from ${senderName}` : 'Video message')}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative flex w-full max-w-sm sm:max-w-md flex-col overflow-hidden rounded-3xl bg-card shadow-2xl ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header bar */}
        <div className="flex items-center justify-between border-b border-border/40 bg-background/80 px-4 py-3 backdrop-blur-sm">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-primary shrink-0">
              <Video className="size-3.5" aria-hidden="true" />
            </span>
            <p className="truncate text-xs font-semibold text-foreground">
              {senderName
                ? t('reveal.video.title', `Video message from ${senderName}`).replace('{sender}', senderName)
                : t('checkout.personalise.video_title', 'Video message')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Video Player */}
        <div className="relative aspect-[9/16] max-h-[70vh] w-full bg-black flex items-center justify-center">
          <video
            ref={videoRef}
            src={videoUrl}
            controls
            autoPlay
            playsInline
            className="size-full object-contain"
          />
        </div>
      </div>
    </div>
  );
}
