'use client';

/**
 * Checkout refinements 30 Nov 2026 (brief 02, 4.3): the card back as a digital postcard, the same on the sender's editor (Step 2 Message),
 * the sender preview and the recipient's Gift Reveal. Cream paper, a red edge on the left, red / navy air-mail stripes on the right, a
 * subtle heading with a short divider, handwritten message and sender. A video appears as a postage stamp top-right with postal
 * markings, and only when a real video was added. The card front shares the paper and the red edge, plus the subtle red ribbon.
 *
 * Presentation only: every text comes from the caller (editable in the editor, typed in the Reveal).
 */
import { useState } from 'react';
import { Gift, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import './v10/reveal-v10.css';

export const POSTCARD_PAPER = 'bg-[#fbf6ec]';
const STRIPES = {
  backgroundImage: 'repeating-linear-gradient(-45deg, #d71920 0 9px, transparent 9px 14px, #1f2b4d 14px 23px, transparent 23px 28px)',
};

/** The red left edge: one strong line and a fine second line, like the mock-up. */
export function PostcardEdge() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-[9px]">
      <span className="absolute inset-y-0 left-0 w-[4px] bg-[#d71920]" />
      <span className="absolute inset-y-2 left-[7px] w-px bg-[#d71920]/70" />
    </span>
  );
}

/** The subtle red ribbon over the top-right corner of the card front. */
export function PostcardRibbon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 120 90" className="pointer-events-none absolute -right-px -top-px h-[64px] w-[86px]" data-testid="card-ribbon">
      <path d="M38 0h22L120 52v22z" fill="#d71920" opacity="0.88" />
      <path d="M44 0h6l70 64v6z" fill="#fff" opacity="0.28" />
      <path d="M78 28c-10-12-24-16-28-8s8 12 26 10c-6 12-4 26 4 26s8-14-2-28z" fill="#e2353b" opacity="0.92" />
      <circle cx="79" cy="29" r="4" fill="#b5121b" />
    </svg>
  );
}

/** A frame with the postcard paper, edge and (for the back) the air-mail stripes. */
export function PostcardFrame({ side = 'back', className, children, ...rest }) {
  return (
    <div
      className={cn('theme-light relative overflow-hidden rounded-[8px] border border-[#eadfcd] text-navy shadow-[0_12px_28px_-14px_rgba(0,0,0,0.25)]', POSTCARD_PAPER, className)}
      data-postcard={side}
      {...rest}
    >
      <PostcardEdge />
      {side === 'back' && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-[9px]" style={STRIPES} data-testid="postcard-stripes" />}
      {side === 'front' && <PostcardRibbon />}
      {children}
    </div>
  );
}

/** Small red capitals + a short gold divider. */
export function PostcardHeading({ children, className, labelClassName, ...rest }) {
  return (
    <div className={className}>
      <p className={cn('text-[10px] font-bold uppercase tracking-[0.22em] text-[#d71920]', labelClassName)} {...rest}>{children}</p>
      <span aria-hidden="true" className="mt-1.5 block h-px w-24 bg-[#d8c39b]" />
    </div>
  );
}

/** Wavy cancellation lines and a round postmark with a gift. */
function PostalMarks() {
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 44 22" className="absolute -left-[36px] top-[44px] h-[22px] w-[44px] text-[#d71920]/70">
        <path d="M0 4c5 0 5-3 11-3s5 3 11 3 5-3 11-3 6 3 11 3M0 11c5 0 5-3 11-3s5 3 11 3 5-3 11-3 6 3 11 3M0 18c5 0 5-3 11-3s5 3 11 3 5-3 11-3 6 3 11 3" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
      <span aria-hidden="true" className="absolute -bottom-[14px] -right-[8px] flex size-[34px] items-center justify-center rounded-full border-[1.5px] border-[#d71920]/80 bg-[#fbf6ec]/60 text-[#d71920]">
        <Gift className="size-4" strokeWidth={1.6} />
      </span>
    </>
  );
}

/**
 * The video as a perforated postage stamp (only rendered by the caller when a real video exists). A broken video removes itself.
 * The space it takes is reserved by <PostageStampSpace/> so the message wraps around it.
 */
export function PostageStamp({ url, label, onPlay, testId = 'postcard-stamp', className }) {
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(null);
  if (!url || failed) return null;
  const mm = duration != null ? `${Math.floor(duration / 60)}:${String(Math.round(duration % 60)).padStart(2, '0')}` : null;
  return (
    <div className={cn('absolute right-[18px] top-3 z-[2]', className)}>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onPlay?.(url); }}
        aria-label={label}
        className="relative block h-[76px] w-[64px] border-[3px] border-dotted border-[#fbf6ec] bg-white p-[3px] shadow-[0_2px_6px_rgba(0,0,0,0.18)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid={testId}
      >
        <span className="relative block size-full overflow-hidden bg-[#2b2b2b]">
          <video
            src={url.includes('#') ? url : `${url}#t=0.5`}
            muted
            playsInline
            preload="metadata"
            className="absolute inset-0 size-full object-cover"
            onError={() => setFailed(true)}
            onLoadedMetadata={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
            aria-hidden="true"
            tabIndex={-1}
          />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-7 items-center justify-center rounded-full border border-white/80 bg-black/45 text-white"><Play className="size-3 translate-x-px fill-current" aria-hidden="true" /></span>
          </span>
          {mm && <span className="absolute bottom-0 left-0 bg-black/60 px-0.5 text-[8px] font-semibold leading-tight text-white">{mm}</span>}
        </span>
      </button>
      <PostalMarks />
    </div>
  );
}

/** Floats top-right inside the text flow, so the heading and message wrap around the stamp and its markings. */
export function PostageStampSpace() {
  return <span aria-hidden="true" className="float-right -mr-1 ml-2 block h-[92px] w-[104px]" />;
}
