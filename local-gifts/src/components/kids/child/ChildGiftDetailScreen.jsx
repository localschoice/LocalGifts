'use client';

/**
 * LocalGifts for Kids phase 2 - P04 a received Gift in child mode: what it is, where, and the card message. Never a QR, code, balance
 * or voucher download (the child endpoint does not return them either). "Samen gebruiken" -> the parent gate (use_gift) -> the adult's
 * own My Gift page, where redeeming works as always. Used / expired Gifts have no use action.
 */
import Image from 'next/image';
import { useParams } from 'next/navigation';
import { MapPin, Users, MessageSquareHeart, ImageOff, CalendarClock } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildGift } from '@/hooks/useKidsChild';
import { useParentGate } from '@/components/kids/ParentGate';
import { Skeleton } from '@/components/ui/skeleton';
import { KidsNotFound } from '@/components/kids/KidsNotFound';
import { ChildPageTitle, childScreen } from './ChildShared';
import { childGiftStatusLabel } from './ChildMyGiftsScreen';

export function ChildGiftDetailScreen() {
  const { instanceId } = useParams();
  const { t, locale } = useLocalization();
  const gate = useParentGate();
  const { data: gift, isLoading, error } = useChildGift(instanceId);

  if (isLoading) return <div className={childScreen}><Skeleton className="aspect-[4/3] w-full rounded-3xl" /><Skeleton className="h-8 w-2/3" /></div>;
  if (error || !gift) return <KidsNotFound testId="kids-child-gift-not-found" />;

  const usable = gift.status === 'available' || gift.status === 'unopened';
  const where = [gift.business_name, gift.city].filter(Boolean).join(' · ');
  const expires = gift.expires_at ? new Date(gift.expires_at).toLocaleDateString(locale === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null;

  return (
    <main className={childScreen} data-testid="kids-child-gift-detail">
      <ChildPageTitle backHref="/kids/my-gifts" eyebrow={t('kids.wallet.title', 'My gifts')} title={gift.title} />
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-muted lg:max-w-xl">
        {gift.image_url ? <Image src={gift.image_url} alt="" fill sizes="(min-width: 1024px) 576px, 100vw" className="object-cover" unoptimized /> : <span className="flex h-full w-full items-center justify-center text-muted-foreground/40"><ImageOff className="size-12" aria-hidden="true" /></span>}
        <span className="absolute left-3 top-3 rounded-full bg-background/95 px-3 py-1 text-xs font-bold text-[var(--primary-text)]" data-testid="kids-child-gift-status">{childGiftStatusLabel(t, gift.status)}</span>
      </div>
      <dl className="space-y-3 lg:max-w-xl">
        {gift.sender_first_name && <p className="text-[15px] font-semibold text-foreground">{t('kids.wallet.from', 'From {sender}').replace('{sender}', gift.sender_first_name)}</p>}
        {where && (
          <div className="flex items-start gap-3 rounded-2xl bg-card p-4 ring-1 ring-black/5">
            <MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div><dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('kids.gift.where', 'Where to use it')}</dt><dd className="text-[15px] font-semibold text-foreground">{where}</dd></div>
          </div>
        )}
        {gift.card_message && (
          <div className="flex items-start gap-3 rounded-2xl bg-accent p-4" data-testid="kids-child-gift-message">
            <MessageSquareHeart className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div><dt className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('kids.reveal.message', 'A little message for you')}</dt><dd className="whitespace-pre-line text-[15px] text-foreground">{gift.card_message}</dd></div>
          </div>
        )}
        {expires && usable && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarClock className="size-4" aria-hidden="true" /> {t('kidsc.wallet.expires', 'Use by {date}').replace('{date}', expires)}</p>
        )}
      </dl>
      {usable && (
        <div className="space-y-2 lg:max-w-xl">
          <button
            type="button"
            onClick={() => gate.request({ action: 'use_gift', objectId: gift.instance_id })}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-[15px] font-bold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            data-testid="kids-child-gift-use"
          >
            <Users className="size-5" aria-hidden="true" /> {t('kids.wallet.use', 'Use it together')}
          </button>
          <p className="text-center text-xs text-muted-foreground">{gift.status === 'unopened' ? t('kidsc.wallet.unopened_hint', 'Unwrap it together with your parent.') : t('kidsc.wallet.use_hint', 'You use it together with your parent or carer.')}</p>
        </div>
      )}
    </main>
  );
}
