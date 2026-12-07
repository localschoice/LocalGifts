'use client';

/**
 * Store Page Social & Website Links V1.1 (client 7 Dec 2026). One component, two variants, fed by the server-resolved `store_links`
 * (BACKEND/lib/storeLinks.js) so both placements always show the same links:
 *   compact   the quick-info tile that replaces the category tile: icons only, each its own 44 px tap target;
 *   labelled  "Meer over deze zaak" below Contact: icons with their label underneath.
 * Fixed order Instagram, Facebook, Website (or the one Google Maps fallback, globe icon, named "Google Maps"); the available links share
 * the width evenly, so they are centred without empty slots. External links open in a new tab, never replacing the LocalGifts page.
 * `readOnly` = the business's own Store Page preview: nothing is clickable there.
 */
import { useId } from 'react';
import { Globe } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

const LABEL_KEYS = {
  instagram: ['sp.links.instagram', 'Instagram'],
  facebook: ['sp.links.facebook', 'Facebook'],
  website: ['sp.links.website', 'Website'],
  maps: ['sp.links.maps', 'Google Maps'],
};

function InstagramIcon({ className }) {
  const id = useId();
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FEC053" />
          <stop offset="0.3" stopColor="#F2203E" />
          <stop offset="0.65" stopColor="#B729A8" />
          <stop offset="1" stopColor="#5342D6" />
        </linearGradient>
      </defs>
      <rect x="2.75" y="2.75" width="18.5" height="18.5" rx="5.4" fill="none" stroke={`url(#${id})`} strokeWidth="2.2" />
      <circle cx="12" cy="12" r="4.3" fill="none" stroke={`url(#${id})`} strokeWidth="2.2" />
      <circle cx="17.35" cy="6.65" r="1.3" fill={`url(#${id})`} />
    </svg>
  );
}

function FacebookIcon({ className }) {
  const id = useId();
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={id}><circle cx="12" cy="12" r="12" /></clipPath>
      </defs>
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path
        clipPath={`url(#${id})`}
        fill="#fff"
        d="M13.45 24.5v-8.9h2.95l.45-3.45h-3.4V9.97c0-1 .28-1.68 1.71-1.68h1.82V5.2a24 24 0 0 0-2.65-.14c-2.62 0-4.42 1.6-4.42 4.54v2.54H6.95v3.45h2.96v8.9z"
      />
    </svg>
  );
}

function LinkIcon({ kind, className }) {
  if (kind === 'instagram') return <InstagramIcon className={className} />;
  if (kind === 'facebook') return <FacebookIcon className={className} />;
  return <Globe className={`${className} text-navy/80`} strokeWidth={1.8} aria-hidden="true" />;
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const shownItems = (links) => (links?.items ?? []).filter((item) => LABEL_KEYS[item?.kind] && typeof item.url === 'string' && /^https:\/\//.test(item.url));

/** True when the business has at least one link to show (then the tile replaces the category tile and "Meer over deze zaak" shows). */
export const hasStoreLinks = (links) => shownItems(links).length > 0;

/** @param {{ links?: { items: Array<{ kind: string, url: string }> }, variant?: 'compact'|'labelled', name?: string, readOnly?: boolean }} props */
export function StoreLinks({ links, variant = 'compact', name, readOnly = false }) {
  const { t } = useLocalization();
  const headingId = useId();
  const items = shownItems(links);
  if (!items.length) return null;
  const label = (kind) => t(...LABEL_KEYS[kind]);

  if (variant === 'compact') {
    // No side padding and fixed-size targets: three 44 px tap targets plus dividers still fit the half-width tile on a 320 px screen.
    return (
      <ul
        aria-label={t('sp.links.group', 'Links of {name}').replace('{name}', name ?? '')}
        className="flex min-h-[52px] min-w-0 items-center divide-x divide-border rounded-xl bg-muted/60 py-1"
        data-testid="place-tile-links"
      >
        {items.map((item) => (
          <li key={item.kind} className="flex min-w-0 flex-1 justify-center">
            {readOnly ? (
              <span role="img" aria-label={label(item.kind)} className="flex size-11 shrink-0 items-center justify-center" data-testid={`place-link-${item.kind}`}>
                <LinkIcon kind={item.kind} className="size-6" />
              </span>
            ) : (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={label(item.kind)}
                className={`flex size-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-muted active:scale-95 ${focusRing}`}
                data-testid={`place-link-${item.kind}`}
              >
                <LinkIcon kind={item.kind} className="size-6" />
              </a>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby={headingId} className="rounded-2xl bg-accent/60 px-3 pb-3 pt-3.5 lg:px-5" data-testid="place-more-links">
      <h2 id={headingId} className="text-center text-[15px] font-extrabold text-navy">{t('sp.links.title', 'More about this business')}</h2>
      <ul className="mx-auto mt-2 flex max-w-md items-stretch divide-x divide-border">
        {items.map((item) => {
          const content = (
            <>
              <LinkIcon kind={item.kind} className="size-7" />
              <span className="text-[13px] font-bold leading-tight text-navy">{label(item.kind)}</span>
            </>
          );
          const box = 'flex min-h-11 min-w-11 flex-col items-center justify-center gap-1 rounded-xl px-3 py-1.5';
          return (
            <li key={item.kind} className="flex min-w-0 flex-1 justify-center">
              {readOnly ? (
                <span className={box} data-testid={`place-more-link-${item.kind}`}>{content}</span>
              ) : (
                <a href={item.url} target="_blank" rel="noopener noreferrer" className={`${box} transition-colors hover:bg-background/70 active:scale-95 ${focusRing}`} data-testid={`place-more-link-${item.kind}`}>
                  {content}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
