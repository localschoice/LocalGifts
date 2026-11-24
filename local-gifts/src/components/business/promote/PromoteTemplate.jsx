'use client';

/**
 * PromoteTemplate — the ONE reusable marketing template the Business
 * Promote & Sales Pack brief asks for, rendered in 3 sizes (A5 print
 * card, 1:1 social post, 9:16 story) rather than 3 separate generators.
 * Only `businessName` and the QR are ever dynamic (per the brief's own
 * "important rules") — everything else here is fixed layout/copy.
 *
 * Sizing approach: every position/size below is a PERCENTAGE of this
 * component's own box, so the exact same JSX renders correctly both as a
 * small on-screen preview (scaled down by whatever width the caller gives
 * it) AND as a full-resolution off-screen node at the format's real
 * native pixel size for PDF/image export (see PrintCardScreen.jsx /
 * SocialsScreen.jsx, which render a second, visually hidden instance at
 * native size purely to rasterize via html-to-image). Font sizes use CSS
 * container query units (`cqw`) via `containerType: 'inline-size'` on the
 * outer box specifically so text scales with the box too — a plain `%`
 * font-size doesn't track a container's width, only its parent's own
 * font-size.
 *
 * Background art (public/templates/*.png) is the client's own real
 * artwork — a fixed decorative frame (ribbon + gift box) with an
 * intentionally blank content area; this component only overlays the
 * dynamic content on top of it, never redraws the decoration itself.
 */
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// `label` values here are internal/dev-facing only (PROMOTE_FORMATS keys
// are never rendered to a user) — not translated.
export const PROMOTE_FORMATS = {
  a5: { background: '/templates/a5.png', width: 1055, height: 1491, label: 'A5 print card' },
  post: { background: '/templates/post.png', width: 1254, height: 1254, label: 'Social post (1:1)' },
  story: { background: '/templates/story.png', width: 940, height: 1672, label: 'Story (9:16)' },
};

export function PromoteTemplate({ format, businessName, qrCodeDataUrl, className = '' }) {
  const { t } = useBusinessLocalization();
  const { background, width, height } = PROMOTE_FORMATS[format];
  const headlineLead = t('promote.template.headline_lead', 'Give ');
  const headlineTrail = t('promote.template.headline_trail', 'as a gift');
  const tagline = t('promote.template.tagline', 'Scan and discover our Gifts');

  return (
    <div
      className={`relative w-full overflow-hidden ${className}`}
      style={{ aspectRatio: `${width} / ${height}`, containerType: 'inline-size' }}
    >
      <img src={background} alt="" className="absolute inset-0 size-full object-cover" />

      {/* LocalGifts mark — top-left, own aspect ratio preserved via h-auto. */}
      <img src="/brand/localgifts-logo.svg" alt="" className="absolute left-[6%] top-[5%] w-[24%] h-auto mix-blend-multiply" />

      {/* Content column — `justify-between` spreads headline/QR/tagline
          evenly across this band regardless of the format's own aspect
          ratio, so one shared set of percentages works for all 3 sizes
          without per-format tuning. */}
      <div className="absolute inset-x-[6%] top-[22%] bottom-[30%] flex flex-col items-center justify-between text-center">
        <p className="font-extrabold leading-tight text-[#1A1A2E]" style={{ fontSize: '6.4cqw' }}>
          {headlineLead}
          {businessName}
          <br />
          <span className="text-primary">{headlineTrail}</span>
        </p>

        <div className="flex w-[34%] shrink-0 items-center justify-center rounded-[6cqw] bg-white p-[4%] shadow-md" style={{ aspectRatio: '1 / 1' }}>
          {qrCodeDataUrl ? (
            <img src={qrCodeDataUrl} alt="" className="size-full object-contain" />
          ) : (
            <div className="size-full animate-pulse rounded-lg bg-muted" />
          )}
        </div>

        <p className="font-semibold text-[#6B6B7A]" style={{ fontSize: '3.4cqw' }}>{tagline}</p>
      </div>
    </div>
  );
}
