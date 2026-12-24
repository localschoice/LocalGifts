'use client';

/**
 * LocalGifts for Kids phase 2 - P04 My Gifts ("Mijn cadeautjes") in child mode. Only the Gifts an adult assigned to this child
 * (GET /api/lg/kids/child/gifts), never the adult wallet: a Gift still to unwrap first (hero), then the Gifts ready to use, then used /
 * expired ones under "Mijn herinneringen". The child projection has no QR, code, balance or download, and this screen shows none.
 * No Gifts -> Kids Discover.
 */
import Image from 'next/image';
import Link from 'next/link';
import { Gift, ChevronRight, ImageOff } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildGifts } from '@/hooks/useKidsChild';
import { Button, buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { ChildEmpty, childScreen } from './ChildShared';

export const childGiftHref = (g) => `/kids/my-gifts/${encodeURIComponent(g.instance_id)}`;

export function childGiftStatusLabel(t, status) {
  if (status === 'unopened') return t('kids.wallet.unopened', 'Still to unwrap');
  if (status === 'used') return t('kids.wallet.used', 'Already used');
  if (status === 'expired') return t('kids.wallet.expired', 'No longer available');
  return t('kids.wallet.ready', 'Ready to use');
}

function Row({ gift, muted = false }) {
  const { t } = useLocalization();
  const from = gift.sender_first_name ? t('kids.wallet.from', 'From {sender}').replace('{sender}', gift.sender_first_name) : gift.business_name;
  return (
    <li>
      <Link href={childGiftHref(gift)} className={cn('flex items-center gap-3 rounded-2xl bg-card p-2.5 shadow-sm ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', muted && 'opacity-75')} data-testid="kids-child-gift-row" data-status={gift.status}>
        <span className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted">
          {gift.image_url ? <Image src={gift.image_url} alt="" fill sizes="64px" className="object-cover" unoptimized /> : <span className="flex h-full w-full items-center justify-center text-muted-foreground/40"><ImageOff className="size-6" aria-hidden="true" /></span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold text-foreground">{gift.title}</span>
          {from && <span className="block truncate text-xs text-muted-foreground">{from}</span>}
          <span className="block text-xs font-semibold text-[var(--primary-text)]">{childGiftStatusLabel(t, gift.status)}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function ChildMyGiftsScreen() {
  const { t } = useLocalization();
  const gifts = useChildGifts();
  const items = gifts.data ?? [];
  const unopened = items.filter((g) => g.status === 'unopened');
  const hero = unopened[0] ?? null;
  const current = items.filter((g) => g !== hero && (g.status === 'available' || g.status === 'unopened'));
  const history = items.filter((g) => g.status === 'used' || g.status === 'expired');

  return (
    <div className={childScreen} data-testid="kids-child-mygifts">
      <div>
        <h1 className="flex items-center gap-2 text-[28px] font-extrabold leading-tight tracking-tight text-foreground lg:text-4xl">
          {t('kids.wallet.title', 'My gifts')} <Gift className="size-7 text-primary" aria-hidden="true" />
        </h1>
        <p className="text-[15px] text-muted-foreground">{t('kids.wallet.subtitle', 'Given especially to you.')}</p>
      </div>

      {gifts.isLoading && <div className="space-y-3"><Skeleton className="h-56 w-full rounded-3xl" /><Skeleton className="h-20 w-full rounded-2xl" /></div>}
      {gifts.isError && (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className="text-sm text-muted-foreground">{t('kids.common.error', 'Something went wrong. Let’s try again.')}</p>
          <Button variant="outline" className="rounded-full" onClick={() => gifts.refetch()}>{t('kids.common.retry', 'Try again')}</Button>
        </div>
      )}
      {gifts.isSuccess && !items.length && (
        <ChildEmpty icon={Gift} title={t('kids.wallet.empty', 'This is where your gifts will appear.')} body={t('kids.wallet.empty_body', 'When you receive a gift, you can unwrap it here.')} ctaHref="/kids/discover" ctaLabel={t('kids.wallet.empty_cta', 'Start exploring')} testId="kids-child-mygifts-empty" />
      )}

      {hero && (
        <section className="overflow-hidden rounded-3xl bg-gradient-to-b from-accent to-background p-5 text-center shadow-sm ring-1 ring-primary/15" data-testid="kids-child-gift-hero">
          <span className="mx-auto flex size-20 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md"><Gift className="size-10" aria-hidden="true" /></span>
          <h2 className="mt-4 text-2xl font-extrabold leading-tight text-foreground">{t('kids.wallet.new', 'A surprise is waiting for you!')}</h2>
          {hero.sender_first_name && <p className="mt-1 text-sm text-muted-foreground">{t('kids.wallet.from', 'From {sender}').replace('{sender}', hero.sender_first_name)}</p>}
          <Link href={childGiftHref(hero)} className={cn(buttonVariants({ size: 'lg' }), 'mt-4 h-12 w-full rounded-full px-6 font-bold sm:w-auto')} data-testid="kids-child-gift-unwrap">
            {t('kids.wallet.unwrap', 'Unwrap your gift')} <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      )}

      {current.length > 0 && (
        <section className="space-y-3" data-testid="kids-child-gifts-current">
          <h2 className="text-xl font-extrabold text-foreground">{t('kids.wallet.list', 'Your gifts')}</h2>
          <ul className="grid gap-2 lg:grid-cols-2">{current.map((g) => <Row key={g.instance_id} gift={g} />)}</ul>
        </section>
      )}

      {history.length > 0 && (
        <section className="space-y-3" data-testid="kids-child-gifts-history">
          <h2 className="text-xl font-extrabold text-foreground">{t('kids.wallet.memories', 'My memories')}</h2>
          <ul className="grid gap-2 lg:grid-cols-2">{history.map((g) => <Row key={g.instance_id} gift={g} muted />)}</ul>
        </section>
      )}
    </div>
  );
}
