'use client';

/**
 * Likes & Wishlist V3 (1 Dec 2026): one compact Wishlist tile (owner 3x3 grid, replace sheet, shared page). Photo, name, and
 * "Zelf kiezen" (Choice, never an amount) or "Verrassing · €75" (Surprise, live price). No heart or gift-box toggles on tiles.
 *   variant 'link'   - the whole tile opens the Gift page
 *   variant 'manage' - an × removes it (Beheren)
 *   variant 'select' - a radio choice (replace sheet)
 *   variant 'static' - not interactive (the incoming Gift in the replace sheet)
 */
import Link from 'next/link';
import Image from 'next/image';
import { ImageOff, X } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { formatEuro } from '@/lib/formatCustomer';

export function wishTitle(item, locale) {
  return (locale === 'nl' ? item.title_nl || item.title_en : item.title_en || item.title_nl) || item.title || item.business_name || '';
}

export function wishSubline(item, t) {
  if (item.kind === 'choice') return t('wl.choice', 'Choice');
  return item.price_cents != null ? `${t('wl.surprise', 'Surprise')} · ${formatEuro(item.price_cents)}` : t('wl.surprise', 'Surprise');
}

export function WishTile({ item, variant = 'link', onRemove, selected = false, onSelect, showUnavailable = true, imageSizes = '(min-width: 640px) 180px, 33vw' }) {
  const { t, locale } = useLocalization();
  const title = wishTitle(item, locale);
  const unavailable = showUnavailable && item.available === false;

  const body = (
    <>
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        {item.image_url ? (
          <Image src={item.image_url} alt="" fill sizes={imageSizes} unoptimized className={`object-cover ${unavailable ? 'grayscale' : ''}`} />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/40"><ImageOff className="size-6" aria-hidden="true" /></div>
        )}
        {unavailable && (
          <span className="absolute inset-x-1 bottom-1 truncate rounded-full bg-background/95 px-2 py-0.5 text-center text-[10px] font-semibold text-foreground" data-testid="wish-unavailable">
            {t('wl.unavailable', 'Unavailable')}
          </span>
        )}
      </div>
      <div className="min-w-0 px-2 pb-2 pt-1.5 text-left">
        <p className="truncate text-[12px] font-bold leading-tight text-foreground" data-testid="wish-title">{title}</p>
        <p className="truncate text-[11px] leading-tight text-muted-foreground" data-testid="wish-sub">{wishSubline(item, t)}</p>
      </div>
    </>
  );
  const frame = `relative flex h-full min-w-0 flex-col overflow-hidden rounded-xl bg-background shadow-sm ring-1 ${selected ? 'ring-2 ring-primary' : 'ring-black/10 dark:ring-white/15'}`;

  if (variant === 'select') {
    return (
      <button type="button" role="radio" aria-checked={selected} onClick={onSelect} aria-label={t('wl.full.select', 'Select {name}').replace('{name}', title)}
        className={`${frame} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`} data-testid="wish-select">
        {body}
        <span aria-hidden="true" className={`absolute bottom-2 right-1.5 flex size-4 items-center justify-center rounded-full border-2 ${selected ? 'border-primary bg-primary' : 'border-muted-foreground/60 bg-background'}`}>
          {selected && <span className="size-1.5 rounded-full bg-white" />}
        </span>
      </button>
    );
  }
  if (variant === 'manage') {
    return (
      <div className={frame} data-testid="wish-tile">
        {body}
        <button type="button" onClick={onRemove} aria-label={t('wl.remove_item', 'Remove {name}').replace('{name}', title)}
          className="absolute right-0 top-0 flex size-11 items-start justify-end p-1.5 focus-visible:outline-none" data-testid="wish-remove">
          <span className="flex size-6 items-center justify-center rounded-full bg-background text-primary shadow ring-1 ring-black/10"><X className="size-4" strokeWidth={2.5} aria-hidden="true" /></span>
        </button>
      </div>
    );
  }
  if (variant === 'static') return <div className={frame} data-testid="wish-incoming">{body}</div>;
  return (
    <Link href={`/gift/${item.gift_id}`} className={`${frame} transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`} data-testid="wish-tile">
      {body}
    </Link>
  );
}

/** "+ Gift ontdekken": an empty slot of the owner's grid, opens Discover. */
export function WishEmptySlot() {
  const { t } = useLocalization();
  return (
    <Link href="/discover" aria-label={t('wl.discover_slot', 'Discover a Gift')} data-testid="wish-empty-slot"
      className="flex min-h-[7.5rem] flex-col items-start justify-center rounded-xl border border-dashed border-border px-2.5 text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      <span className="text-[13px] font-bold text-foreground">{t('wl.discover_slot_plus', '+ Gift')}</span>
      <span className="text-[12px] text-muted-foreground">{t('wl.discover_slot_line', 'Discover')}</span>
    </Link>
  );
}
