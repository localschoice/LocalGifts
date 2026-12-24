'use client';

/**
 * LocalGifts for Kids phase 2 - P08 My wishes ("Dit zou ik graag willen!") in child mode. A grid of the child's wishes: tap -> the Kids
 * Gift page; remove -> idempotent remove with Undo; a wish that is no longer available is marked (no purchase, only remove). Empty ->
 * Kids Discover. "Samen bekijken" -> the parent gate (manage_wishes), where the adult can buy, remove or (phase 3) share.
 */
import Image from 'next/image';
import Link from 'next/link';
import { Heart, X, Users, ImageOff } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildWishes, useChildListToggle } from '@/hooks/useKidsChild';
import { useParentGate } from '@/components/kids/ParentGate';
import { giftTitle } from '@/lib/giftTitle';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { Button } from '@/components/ui/button';
import { ChildPageTitle, ChildEmpty, ChildGridSkeleton, childScreen } from './ChildShared';

const removeBtn = 'absolute right-2 top-2 z-10 flex size-11 items-center justify-center rounded-full bg-background/95 text-foreground shadow-sm ring-1 ring-black/10 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';

export function ChildWishCard({ item, onRemove, pending }) {
  const { t, locale } = useLocalization();
  const available = item.available !== false;
  const title = available ? giftTitle(item, locale) : t('kidsc.wishes.unavailable_title', "This wish isn't available right now");
  const removeLabel = t('kidsc.wishes.remove', 'Remove {name}').replace('{name}', available ? title : t('kids.wish.title', "Things I'd love!"));
  const body = (
    <>
      <span className="relative block aspect-[4/3] w-full overflow-hidden bg-muted">
        {available
          ? <Image src={resolveGiftImageUrl(item)} alt="" fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" unoptimized />
          : <span className="flex h-full w-full items-center justify-center text-muted-foreground/40"><ImageOff className="size-10" aria-hidden="true" /></span>}
      </span>
      <span className="block space-y-0.5 p-3">
        <span className="line-clamp-2 block text-[14px] font-bold leading-tight text-foreground">{title}</span>
        {available && item.location?.name && <span className="block truncate text-xs text-muted-foreground">{item.location.name}</span>}
        {!available && <span className="block text-xs font-semibold text-[var(--primary-text)]" data-testid="kids-wish-unavailable">{t('kids.common.unavailable', "This isn't available right now.")}</span>}
      </span>
    </>
  );
  return (
    <li className="relative overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-black/5" data-testid="kids-wish-card" data-available={available ? 'true' : 'false'}>
      {available
        ? <Link href={`/kids/gift/${encodeURIComponent(item.id)}`} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="kids-wish-open">{body}</Link>
        : <div aria-disabled="true" className="opacity-80">{body}</div>}
      <button type="button" onClick={() => onRemove(item)} disabled={pending} aria-label={removeLabel} className={removeBtn} data-testid="kids-wish-remove">
        <X className="size-5" aria-hidden="true" />
      </button>
    </li>
  );
}

export function ChildWishesScreen() {
  const { t } = useLocalization();
  const wishes = useChildWishes();
  const { run, pendingIds } = useChildListToggle('wishes');
  const gate = useParentGate();
  const items = wishes.data ?? [];
  const remove = (item) => run(item.id, false, { item, removedText: t('kidsc.wishes.removed', 'Wish removed.') });

  return (
    <div className={childScreen} data-testid="kids-wishes">
      <ChildPageTitle
        eyebrow={t('kids.for_you.wishes', 'My wishes')}
        title={t('kids.wish.title', "Things I'd love!")}
        subtitle={t('kids.wish.subtitle', 'All your lovely ideas in one place.')}
      />
      {wishes.isLoading && <ChildGridSkeleton />}
      {wishes.isError && (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className="text-sm text-muted-foreground">{t('kids.common.error', 'Something went wrong. Let’s try again.')}</p>
          <Button variant="outline" className="rounded-full" onClick={() => wishes.refetch()}>{t('kids.common.retry', 'Try again')}</Button>
        </div>
      )}
      {wishes.isSuccess && !items.length && (
        <ChildEmpty icon={Heart} title={t('kids.wish.empty', 'What sounds fun to you?')} ctaHref="/kids/discover" ctaLabel={t('kids.wish.empty_cta', 'Find your first wish')} testId="kids-wishes-empty" />
      )}
      {items.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="kids-wishes-grid">
          {items.map((item) => <ChildWishCard key={item.id} item={item} onRemove={remove} pending={pendingIds.has(item.id)} />)}
        </ul>
      )}
      <button
        type="button"
        onClick={() => gate.request({ action: 'manage_wishes' })}
        className="inline-flex min-h-12 items-center justify-center gap-2 self-center rounded-full border-2 border-primary bg-background px-6 text-[15px] font-bold text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid="kids-wishes-together"
      >
        <Users className="size-5 text-primary" aria-hidden="true" /> {t('kids.wish.together', 'Look together')}
      </button>
    </div>
  );
}
