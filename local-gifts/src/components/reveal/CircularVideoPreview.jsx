'use client';

import { Play } from 'lucide-react';
import { cn } from '@/lib/utils';

export function CircularVideoPreview({
  videoUrl,
  onClick,
  onPlay,
  className,
  sizeClass = 'size-12',
  iconSizeClass = 'size-4',
  ringClass = 'ring-2 ring-primary/60 hover:ring-primary',
  title = 'Play video message',
}) {
  if (!videoUrl) return null;
  const handleAction = onClick || onPlay;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        handleAction?.(e);
      }}
      aria-label={title}
      title={title}
      className={cn(
        'group relative shrink-0 overflow-hidden rounded-full shadow-md transition-all duration-300 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
        sizeClass,
        ringClass,
        className
      )}
    >
      {/* Video preview: muted looping preview with metadata preload */}
      <video
        src={videoUrl}
        muted
        loop
        autoPlay
        playsInline
        preload="metadata"
        className="size-full object-cover transition-transform duration-300 group-hover:scale-110"
      />

      {/* Subtle dark backdrop and play button icon overlay */}
      <span className="absolute inset-0 flex items-center justify-center bg-black/30 transition-colors duration-200 group-hover:bg-black/45">
        <span className="flex size-6 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur-xs transition-transform duration-200 group-hover:scale-110">
          <Play className={cn('fill-primary text-primary ml-0.5', iconSizeClass)} aria-hidden="true" />
        </span>
      </span>

      {/* Glowing pulse ring around the preview */}
      <span className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-white/20 animate-pulse" />
    </button>
  );
}
