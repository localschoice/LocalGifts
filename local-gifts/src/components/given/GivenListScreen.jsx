'use client';

/**
 * given.list / given.scheduled (spec §3, screens 012/013; mocks
 * 012_08_Given_Overview.png / 013_08A_Given_Scheduled.png) — TASK 28,
 * Part A. Backend (`GET /api/lg/me/given`, TASK 20) already implements the
 * right §20.5 ordering — this is frontend only.
 *
 * UXUI pack §13 ("My Gifts") — direct user request: this screen's list is
 * now reached via `/my-gifts/given` (+ `/my-gifts/given/scheduled`), folded
 * under the pack's own unified 4-tab My Gifts root (MyGiftsTabs.jsx)
 * instead of its own separate top-level `/given` destination. Detail/
 * cancel/reschedule/resend routes deliberately stay at `/given/[instanceId]`
 * — unchanged, out of this restructuring's scope (the pack only specifies
 * the list-tab structure, not where detail screens live, and moving them
 * would risk breaking real deep links for no required gain). The backend
 * query itself (`listGiven`) is ALSO now scoped to active/pending statuses
 * only — a terminal or cancelled-schedule row has moved to the new History
 * tab instead, so "All" here now means "all currently given," not every
 * status ever reached.
 *
 * A real, deliberate scope decision carried over from the original build:
 * mock 012 shows FIVE filter chips (All/Sent/Scheduled/Delivered-Opened/
 * Used), but only two are routed here (All, Scheduled). The other three
 * schema before deciding: "Opened" specifically has no backing data
 * anywhere (no viewed_at/opened_at/equivalent column exists on
 * gift_instances or anywhere else — confirmed by grep before writing this
 * component) — building a chip for a state nothing can ever set would be
 * fabricating structure the backend doesn't have, the same class of gap
 * `docs/KNOWN_ISSUES.md` #4 already flags for a different field. Only the
 * two routed tabs are built; each card's own badge still shows the real
 * status (Sent/Scheduled/Cancelled/Used/Expired/Refunded/Delivery issue)
 * pulled directly from `status`/`schedule_cancelled_at` — no fabricated
 * "Opened" state anywhere. Logged as a real, disclosed gap in
 * `docs/KNOWN_ISSUES.md`, not silently dropped.
 */
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import Link from 'next/link';
import Image from 'next/image';
import { Gift as GiftIcon, Calendar, Store, User } from 'lucide-react';
import { useGivenQuery } from '@/hooks/useGiven';
import { GivenListSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { formatEuro, formatShortDate } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { givenStatusBadge } from './givenStatus';
import { SendCountdown } from './SendCountdown';
import { closedKindOfInstance } from '@/lib/voucher/closedStatus';
import { useLocalization } from '@/providers/LocalizationProvider';

export function GivenListScreen({ tab }) {
  const { t } = useLocalization();
  const { data, isLoading, isError } = useGivenQuery();
  const allItems = data?.items ?? [];
  // "Scheduled" = still waiting to be sent (a cancelled schedule keeps status 'scheduled', so it is excluded here and shown under All).
  const items = tab === 'scheduled' ? allItems.filter((item) => item.status === 'scheduled' && !item.schedule_cancelled_at) : allItems;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-24 pt-4 sm:px-6">
      {/* Direct user bug fix ("repeated UI" complaint) — see
          MyGiftsListScreen.jsx's own comment on this exact same pattern:
          the redundant `<h1>Given</h1>` (MyGiftsTabs, rendered by the page
          above this component, already shows "Given" as the active tab)
          and a full-width underline tab row are gone, replaced by a
          compact secondary chip pair (All/Scheduled) folded into the
          result-count line. */}
      <div className="flex flex-col-reverse gap-2">
        {isLoading ? (
          <div className="h-4 w-24 animate-pulse rounded-full bg-muted" />
        ) : (
          <p className="text-sm font-bold text-navy" data-testid="mygifts-count">
            {t(items.length === 1 ? 'mygifts.count_one' : 'mygifts.count_other', items.length === 1 ? '{n} Gift' : '{n} Gifts').replace('{n}', items.length)}
          </p>
        )}
        <div className="flex shrink-0 gap-1 self-end rounded-full bg-muted p-1 text-sm font-semibold">
          <Link
            href="/my-gifts/given"
            className={`min-h-9 rounded-full px-4 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${tab !== 'scheduled' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            {t('given.tabs.all', 'All')}
          </Link>
          <Link
            href="/my-gifts/given/scheduled"
            className={`min-h-9 rounded-full px-4 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${tab === 'scheduled' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          >
            {t('given.tabs.scheduled', 'Scheduled')}
          </Link>
        </div>
      </div>

      {isLoading && <GivenListSkeleton />}

      {isError && (
        <ErrorState title={t('given.error', 'Could not load Given Gifts')} />
      )}

      {!isLoading && !isError && items.length === 0 && <EmptyGiven scheduled={tab === 'scheduled'} t={t} />}

      {!isLoading && !isError && items.length > 0 && (
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {items.map((item) => (
            <GivenListCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

function GivenListCard({ item }) {
  const { t, locale } = useLocalization();
  const isOffer = item.type === 'offer';
  // Client decision 11 Nov: the Value Gift is "Cadeautegoed" / "Gift Credit" in the reader's language (was always English here).
  const offerTitle = locale === 'nl' ? (item.gift?.title_nl || item.gift?.title_en) : (item.gift?.title_en || item.gift?.title_nl);
  const title = isOffer ? offerTitle : t('mygifts.value_title', '{amount} Gift Credit').replace('{amount}', formatEuro(item.value_cents ?? item.price_paid_cents));
  const badge = givenStatusBadge(item, t);
  const imageUrl = resolveGiftImageUrl({ type: item.type, value_cents: item.value_cents, image_url: item.gift?.image_url });
  const closed = closedKindOfInstance(item); // 27 Nov 2026: expired / cancelled / refunded vouchers in grey

  return (
    <Link
      href={`/given/${item.id}`}
      data-testid="given-card"
      data-voucher-closed={closed ?? undefined}
      className="relative flex gap-3 overflow-hidden rounded-2xl bg-background p-2.5 shadow-sm ring-1 ring-black/5 transition-all hover:-translate-y-0.5 hover:shadow-md"
    >
      {item.status === 'scheduled' && !item.schedule_cancelled_at && item.scheduled_at && (
        <SendCountdown scheduledAt={item.scheduled_at} className="absolute right-2.5 top-2.5 z-10 rounded-full bg-orange-100 px-2 py-0.5 tabular-nums" />
      )}
      <div className="relative min-h-24 w-24 shrink-0 self-stretch overflow-hidden rounded-xl bg-muted">
        {isVoucherGift(item) ? (
          <VoucherFill gift={item} businessName={item.location?.name} className={closed ? 'grayscale' : ''} />
        ) : imageUrl && <Image src={imageUrl} alt={title} fill sizes="96px" className={`object-cover ${closed ? 'grayscale' : ''}`} unoptimized />}
      </div>
      <div className="min-w-0 flex-1 space-y-0.5 py-0.5 pr-14">
        <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.className}`} data-testid="given-status">{badge.label}</span>
        <p className="text-sm font-extrabold leading-snug text-navy [overflow-wrap:anywhere]">{title}</p>
        {item.location?.name && <p className="flex items-center gap-1.5 text-xs text-navy/80"><Store className="size-3.5 shrink-0" aria-hidden="true" /><span className="min-w-0 [overflow-wrap:anywhere]">{item.location.name}</span></p>}
        {item.recipient_name && <p className="flex items-center gap-1.5 text-xs text-navy/80"><User className="size-3.5 shrink-0" aria-hidden="true" /><span className="min-w-0 [overflow-wrap:anywhere]">{t('given.to_name', 'To {name}').replace('{name}', item.recipient_name)}</span></p>}
        {item.status === 'scheduled' && item.scheduled_at && !item.schedule_cancelled_at ? (
          <p className="flex items-center gap-1.5 text-xs text-navy/80" data-testid="given-scheduled-at">
            <Calendar className="size-3.5 shrink-0" aria-hidden="true" /> {t('given.planned_for', 'Scheduled for {date}').replace('{date}', scheduledDateTime(item.scheduled_at, locale, item.scheduled_timezone))}
          </p>
        ) : (
          item.delivered_at && <p className="flex items-center gap-1.5 text-xs text-navy/80"><Calendar className="size-3.5 shrink-0" aria-hidden="true" /> {t('given.sent_on', 'Sent on {date}').replace('{date}', formatShortDate(item.delivered_at, locale))}</p>
        )}
      </div>
      <p className="absolute bottom-3 right-3 rounded-full bg-accent px-2.5 py-1 text-sm font-bold text-navy">{formatEuro(item.price_paid_cents)}</p>
    </Link>
  );
}

/** Client answer 12 (30 Nov 2026): a scheduled delivery shows its date AND time ("2 dec 2026, 10:00"), in the scheduling timezone. */
function scheduledDateTime(iso, locale, timeZone) {
  const time = new Date(iso).toLocaleTimeString(locale === 'nl' ? 'nl-NL' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: timeZone || 'Europe/Amsterdam' });
  return `${formatShortDate(iso, locale, timeZone)}, ${time}`;
}

function EmptyGiven({ scheduled, t }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <div className="flex size-16 items-center justify-center rounded-full bg-accent">
        <GiftIcon className="size-8 text-primary" aria-hidden="true" />
      </div>
      <div>
        <h2 className="text-base font-semibold">{scheduled ? t('given.empty.scheduled_title', "That's it for now") : t('given.empty.title', 'No Gifts given yet')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {scheduled ? t('given.empty.scheduled_subtitle', 'You have no other scheduled Gifts.') : t('given.empty.subtitle', 'Gifts you send to others will appear here.')}
        </p>
      </div>
      {!scheduled && (
        <Button className="w-full max-w-xs rounded-full" render={<Link href="/discover" />} nativeButton={false}>
          {t('given.empty.cta', 'Discover Gifts')}
        </Button>
      )}
    </div>
  );
}
