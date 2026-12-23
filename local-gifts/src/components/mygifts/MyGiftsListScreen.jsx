'use client';

/**
 * mygifts.received / mygifts.bought / mygifts.history (UXUI pack §13,
 * direct user request) — ONE shared component for three of the pack's four
 * My Gifts tabs (Given reuses GivenListScreen.jsx, which already has its
 * own distinct sender-side fields/actions). Previously this was
 * mygifts.active/mygifts.used — TASK 27's original 2-tab shape, which
 * conflated "received from someone else" and "bought for myself" into one
 * list; now split into real, separate tabs (`listReceivedGifts`/
 * `listBoughtGifts`/`listGiftHistory`, lg.customer.service.js) + the empty
 * state (041_K05_No_My_Gifts.png).
 *
 * The top-level 4-way tab header (Received/Bought/Given/History) now lives
 * in MyGiftsTabs.jsx, rendered once by each page.js above this component —
 * this no longer renders its own internal sub-tab row (that was the OLD
 * Active/Used split; each of the 4 pack tabs is now a real top-level route,
 * not a sub-tab of two merged destinations).
 *
 * Auth: wrapped in RequireCustomerSession by the page.js files (TASK 22),
 * not rebuilt here.
 */
import { isVoucherGift, VoucherFill } from '@/components/shared/ValueVoucherVisual';
import Link from 'next/link';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import { Wallet, ChevronRight, CreditCard, Check, CheckCircle2, Clock, RotateCcw, PieChart, XCircle, Gift as GiftIcon } from 'lucide-react';
import { FavoriteHeart } from '@/components/discover/FavoriteHeart';
import { useMyGiftsQuery } from '@/hooks/useMyGifts';
import { useMyCardsQuery } from '@/hooks/useLgCard';
import { MyGiftsListSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { formatEuro, formatLongDate, formatShortDate } from '@/lib/formatCustomer';
import { resolveGiftImageUrl } from '@/lib/giftVoucherImages';
import { useLocalization } from '@/providers/LocalizationProvider';
import { closedKindOfInstance } from '@/lib/voucher/closedStatus';
import { giftSenderLine, giftSenderName } from '@/lib/giftSender';
import { useWorld } from '@/hooks/useWorld';
import { useMyGiftsFilter, MyGiftsFilterChips } from '@/components/mygifts/MyGiftsFilter';
import { useMyGiftsSort, MyGiftsSortSelect, sortMyGifts } from '@/components/mygifts/MyGiftsSort';

// A past record (fully used, expired, refunded, cancelled, or a cancelled schedule) is shown with its real status, greyed out.
const PAST_STATUSES = ['redeemed', 'expired', 'refunded', 'cancelled'];
// 27 Nov 2026 (client item 2): a Gift whose validity date passed counts as expired even before the nightly expiry job ran.
const isPastItem = (item) => !item.__isCard && (PAST_STATUSES.includes(item.status) || !!item.schedule_cancelled_at || closedKindOfInstance(item) != null);

// Review-doc item 6 ("LG Card") — normalizes a card row into the same
// shape MyGiftListCard already renders, tagged `__isCard` so that
// component can branch where a card genuinely differs (title, image,
// link target) without a second, duplicated card component.
function normalizeCardItem(card) {
  return {
    ...card,
    __isCard: true,
    type: 'card',
  };
}

export function MyGiftsListScreen({ tab }) {
  const { t, locale } = useLocalization();
  // My Gifts brief 10 Nov: Received and Purchased share Actief / Gebruikt / Alles; no separate History tab.
  const [filter, setFilter] = useMyGiftsFilter(tab);
  const [sort, setSort] = useMyGiftsSort(tab); // #68
  const { data, isLoading, isError } = useMyGiftsQuery(tab, filter);
  const { data: cardsData, isLoading: cardsLoading, isError: cardsError } = useMyCardsQuery(tab);

  const isHistory = tab === 'history' || filter !== 'active';
  const giftItems = data?.items ?? [];
  // LG Cards keep their own lifecycle; they are listed under Active and All, not under Used (a Gift Credit concept).
  const cardItems = filter === 'used' ? [] : (cardsData?.items ?? []).map(normalizeCardItem);
  // Merged, then re-sorted by the one timestamp both shapes share — each
  // source already arrives individually sorted, this just interleaves them.
  const merged = [...giftItems, ...cardItems].sort((a, b) => {
    const aAt = isHistory ? a.updated_at : a.created_at;
    const bAt = isHistory ? b.updated_at : b.created_at;
    return new Date(bAt) - new Date(aAt);
  });
  // #68: the "Sorteren" choice orders the list already shown (this tab + filter); data and filters stay the same.
  const items = tab === 'history' ? merged : sortMyGifts(merged, sort, tab);
  const combinedLoading = isLoading || cardsLoading;
  // A real card-list failure shouldn't blank out an otherwise-working gift
  // list — only treat it as a hard error if BOTH sources failed.
  const combinedError = isError && cardsError;
  // LocalGifts for Kids: the received tab leads with the first Gift still to unwrap (brief P04 "unopened gift hero" -> its Reveal).
  const { kids } = useWorld();
  const unopened = kids && tab === 'received' && filter === 'active'
    ? giftItems.find((i) => i.role === 'received' && !i.revealed_at && i.reveal_path) ?? null
    : null;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-24 pt-4 sm:px-6">
      {/* ONE MASTER 13 Nov §10: filter right, the real live count of this tab + filter visible underneath ("4 Cadeaus"). */}
      {tab !== 'history' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MyGiftsSortSelect value={sort} onChange={setSort} />
          <MyGiftsFilterChips value={filter} onChange={setFilter} />
        </div>
      )}
      {combinedLoading ? (
        <div className="mb-3 h-4 w-24 animate-pulse rounded-full bg-muted" />
      ) : (
        <p className="mb-3 text-sm font-bold text-navy" aria-live="polite" data-testid="mygifts-count">
          {t(items.length === 1 ? 'mygifts.count_one' : 'mygifts.count_other', items.length === 1 ? '{n} Gift' : '{n} Gifts').replace('{n}', items.length)}
        </p>
      )}

      {combinedLoading && <MyGiftsListSkeleton />}

      {unopened && <KidsUnopenedHero item={unopened} t={t} />}

      {combinedError && (
        <ErrorState title="Could not load My Gifts" />
      )}

      {!combinedLoading && !combinedError && items.length === 0 && <EmptyMyGifts tab={filter === 'used' ? 'history' : tab} t={t} kids={kids} />}

      {/* motion.dev, direct user request — same entrance treatment
          DiscoverShell.jsx's own result grid uses: cards stagger in, and
          `popLayout` lets the grid reflow smoothly if the list changes
          (e.g. a refetch) without waiting on an exit animation first. */}
      {!combinedLoading && !combinedError && items.length > 0 && (
        <div className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
          <AnimatePresence mode="popLayout">
            {items.map((item, i) => (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.25, ease: 'easeOut', delay: Math.min(i, 10) * 0.03 }}
              >
                <MyGiftListCard item={item} tab={tab} t={t} locale={locale} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

// History spans several different terminal reasons (not just "used") —
// `redeemed`/`expired`/`refunded`/admin-`cancelled` are real distinct
// statuses, plus a Given-origin row whose schedule was cancelled by its
// sender (still `status: 'scheduled'` — see lg.customer.service.js's own
// `terminalOrCancelledFilter` doc comment for why). The real status, not a
// single hardcoded "Used" label, is what the pack's own History tab shows.
function historyStatusLabel(item, t) {
  if (item.refund_pending) return t('mygifts.badge.refund_pending', 'Refund pending');
  if (item.schedule_cancelled_at) return t('mygifts.badge.cancelled', 'Cancelled');
  switch (closedKindOfInstance(item) ?? item.status) {
    case 'expired': return t('mygifts.badge.expired', 'Expired');
    case 'refunded': return t('mygifts.badge.refunded', 'Refunded');
    case 'cancelled': return t('mygifts.badge.cancelled', 'Cancelled');
    default: return t('mygifts.badge.used', 'Used');
  }
}

// Mock #52 p.33 — photo-top card: wide image, then a soft `bg-muted` footer with the title,
// one muted sub line and a trailing chevron. All status badges/heart/progress stay as before.
const CARD_SHELL = 'group block overflow-hidden rounded-2xl bg-muted transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

function MyGiftListCard({ item, tab, t, locale }) {
  const { href: worldHref } = useWorld();
  const isHistory = tab === 'history' || isPastItem(item);
  const statusLabel = isHistory ? historyStatusLabel(item, t) : null;

  // Review-doc item 6 ("LG Card") — a card has no gift template/offer
  // concept at all (no `item.gift`, no `type: 'offer'|'value'` in the
  // original sense), so it gets its own title/image/link branch rather
  // than trying to force it through the offer/value logic below.
  if (item.__isCard) {
    const usedPct = item.value_cents ? Math.round(((item.value_cents - item.balance_cents) / item.value_cents) * 100) : null;
    return (
      <motion.div whileTap={{ scale: 0.98 }}>
        <Link href={worldHref(`/my-gifts/cards/${item.id}`)} className={CARD_SHELL}>
          <div className={`relative flex h-36 items-center justify-center overflow-hidden bg-gradient-to-br from-primary to-primary/70 ${isHistory ? 'grayscale' : ''}`}>
            <CreditCard className="size-10 text-primary-foreground" aria-hidden="true" />
            <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-foreground shadow-sm">
              {isHistory ? statusLabel : t('mygifts.badge.lgCard', 'LG Card')}
            </span>
          </div>
          <div className="flex items-center gap-3 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xl font-extrabold leading-tight text-navy">{t('mygifts.lgCardTitle', 'LocalGifts Card')}</p>
              <p className="mt-1 truncate text-sm text-muted-foreground">
                {isHistory
                  ? `${t('mygifts.balance', 'Balance')} ${formatEuro(item.balance_cents ?? 0)} · ${formatLongDate(item.updated_at, locale)}`
                  : `${formatEuro(item.balance_cents)} ${t('mygifts.remaining', 'remaining')} · ${formatEuro(item.value_cents)} ${t('mygifts.gift_credit', 'Gift · Choice')}`}
              </p>
              {!isHistory && usedPct != null && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-background">
                  <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${usedPct}%` }} />
                </div>
              )}
            </div>
            <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
          </div>
        </Link>
      </motion.div>
    );
  }

  const isOffer = item.type === 'offer';
  const senderLine = giftSenderLine(item, t); // "From Alex" on a Gift somebody sent to this customer
  const offerTitle = locale === 'nl' ? (item.gift?.title_nl || item.gift?.title_en) : (item.gift?.title_en || item.gift?.title_nl);
  const title = isOffer ? offerTitle : t('mygifts.value_title', '{amount} Gift Credit').replace('{amount}', formatEuro(item.value_cents));
  const usedPct = !isOffer && item.value_cents ? Math.round(((item.value_cents - item.balance_cents) / item.value_cents) * 100) : null;
  const imageUrl = resolveGiftImageUrl({ type: item.type, value_cents: item.value_cents, image_url: item.gift?.image_url });
  const status = lifecycleStatus(item, t);
  const d = (iso) => formatShortDate(iso, locale);

  // ONE MASTER 13 Nov §10: every card is readable without opening it - the real lifecycle line, remaining balance and the FULL
  // "Geldig t/m [date]" (never cut off; the line wraps instead of truncating).
  const facts = [];
  if (status.key === 'used') { if (item.last_redeemed_at) facts.push(t('mygifts.used_on', 'Used on {date}').replace('{date}', d(item.last_redeemed_at))); }
  else if (status.key === 'expired') { if (item.expires_at) facts.push(t('mygifts.expired_on', 'Expired on {date}').replace('{date}', d(item.expires_at))); }
  else if (status.key === 'refunded') { if (item.refunded_at) facts.push(t('mygifts.refunded_on', 'Refunded on {date}').replace('{date}', d(item.refunded_at))); }
  else if (status.key !== 'cancelled') {
    if (!isOffer && item.balance_cents != null) {
      facts.push(item.balance_cents < item.value_cents
        ? t('mygifts.available_of', '{amount} of {total} available').replace('{amount}', formatEuro(item.balance_cents)).replace('{total}', formatEuro(item.value_cents))
        : t('mygifts.available', '{amount} available').replace('{amount}', formatEuro(item.balance_cents)));
    } else if (status.key === 'opened' && item.revealed_at) {
      facts.push(t('mygifts.opened_on', 'Opened on {date}').replace('{date}', d(item.revealed_at)));
    }
    if (status.key === 'partial' && item.last_redeemed_at) facts.push(t('mygifts.used_on', 'Used on {date}').replace('{date}', d(item.last_redeemed_at)));
    if (item.expires_at) facts.push(t('mygifts.valid_through', 'Valid until {date}').replace('{date}', d(item.expires_at)));
  }

  return (
    <motion.div whileTap={{ scale: 0.98 }}>
      <Link
        // Review #6 — a Gift this customer SENT (History/Given) opens the
        // sender's own detail screen; /my-gifts/:id is recipient/self only
        // and would 404 for it.
        href={item.role === 'given' ? `/given/${item.id}` : worldHref(`/my-gifts/${item.id}`)}
        className={CARD_SHELL}
        data-testid="mygift-card"
        data-voucher-closed={closedKindOfInstance(item) ?? undefined}
      >
        <div className="relative h-36 w-full overflow-hidden bg-accent">
          {isVoucherGift(item) ? (
            <VoucherFill gift={item} businessName={item.location?.name} className={isHistory ? 'grayscale' : ''} />
          ) : imageUrl && (
            <Image src={imageUrl} alt={title} fill sizes="(min-width: 1024px) 480px, 100vw" className={`object-cover ${isHistory ? 'grayscale' : ''}`} unoptimized />
          )}
          {/* a voucher prints the business name top-left, so its status badge sits bottom-left (same rule as the Gift page badge) */}
          <span className={`absolute left-3 ${isVoucherGift(item) ? 'bottom-3' : 'top-3'} flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm ${status.className}`} data-testid="mygift-status">
            <status.icon className="size-3.5" aria-hidden="true" />
            {status.label}
          </span>
          {(item.gift?.id || item.gift_id) && (
            <FavoriteHeart targetType="gift" targetId={item.gift?.id || item.gift_id} className="absolute right-2 top-2 size-8" />
          )}
        </div>
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-extrabold leading-snug text-navy [overflow-wrap:anywhere]">{title}</p>
            {item.location?.name && <p className="text-[13px] leading-snug text-navy/80">{item.location.name}</p>}
            {senderLine && <p className="text-[13px] font-semibold leading-snug text-navy" data-testid="gift-sender">{senderLine}</p>}
            {facts.length > 0 && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground" data-testid="mygift-facts">{facts.join(' · ')}</p>}
            {!isHistory && !isOffer && usedPct != null && usedPct > 0 && (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-background">
                <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${usedPct}%` }} />
              </div>
            )}
          </div>
          <ChevronRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
        </div>
      </Link>
    </motion.div>
  );
}

/**
 * The real lifecycle state of a Received / Purchased Gift (ONE MASTER §10). Opened is not accepted and not used; a partly spent Value
 * Gift is not "Used". "Accepted" is never shown: no acceptance event exists.
 */
function lifecycleStatus(item, t) {
  const S = (key, label, className, icon) => ({ key, label, className, icon });
  // Client answer 6 (30 Nov 2026): "Refunded" only after the payment provider confirmed it; until then "Refund pending".
  if (item.refund_pending) return S('refund_pending', t('mygifts.badge.refund_pending', 'Refund pending'), 'bg-amber-100 text-amber-900', RotateCcw);
  if (item.schedule_cancelled_at || item.status === 'cancelled') return S('cancelled', t('mygifts.badge.cancelled', 'Cancelled'), 'bg-white/90 text-muted-foreground', XCircle);
  switch (closedKindOfInstance(item) ?? item.status) {
    case 'redeemed': return S('used', t('mygifts.status.used', 'Used'), 'bg-white/90 text-navy', Check);
    case 'expired': return S('expired', t('mygifts.badge.expired', 'Expired'), 'bg-white/90 text-muted-foreground', Clock);
    case 'refunded': return S('refunded', t('mygifts.badge.refunded', 'Refunded'), 'bg-rose-100 text-rose-800', RotateCcw);
    case 'partially_redeemed': return S('partial', t('mygifts.status.partial', 'Partly used'), 'bg-amber-100 text-amber-900', PieChart);
    default:
      if (item.role === 'received' && item.revealed_at) return S('opened', t('mygifts.status.opened', 'Gift opened'), 'bg-violet-100 text-violet-800', GiftIcon);
      return S('active', t('mygifts.status.active', 'Active'), 'bg-emerald-100 text-emerald-800', CheckCircle2);
  }
}

// ─── Empty state (041) ───────────────────────────────────────────────────

const EMPTY_COPY = {
  received: { title: 'mygifts.empty.received.title', titleFallback: 'No Gifts received yet', subtitle: 'mygifts.empty.received.subtitle', subtitleFallback: 'Gifts someone sends you will appear here.' },
  bought: { title: 'mygifts.empty.bought.title', titleFallback: 'No Gifts bought yet', subtitle: 'mygifts.empty.bought.subtitle', subtitleFallback: 'Gifts you buy for yourself will appear here.' },
  history: { title: 'mygifts.empty.history.title', titleFallback: 'Nothing here yet', subtitle: 'mygifts.empty.history.subtitle', subtitleFallback: 'Used, expired or cancelled Gifts will appear here.' },
};

// LocalGifts for Kids: the received tab's empty state in the client's Kids copy, its CTA to Kids Discover.
const KIDS_EMPTY_COPY = { title: 'kids.wallet.empty', titleFallback: 'This is where your gifts will appear.', subtitle: 'kids.wallet.empty_body', subtitleFallback: 'When you receive a gift, you can unwrap it here.' };

function KidsUnopenedHero({ item, t }) {
  const name = giftSenderName(item);
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-4 overflow-hidden rounded-3xl bg-gradient-to-br from-accent to-background p-5 text-center shadow-sm ring-1 ring-primary/15"
      data-testid="kids-wallet-unopened"
    >
      <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
        <GiftIcon className="size-8" aria-hidden="true" />
      </span>
      <h2 className="mt-3 text-xl font-extrabold leading-tight text-navy">{t('kids.wallet.new', 'A surprise is waiting for you!')}</h2>
      {name && <p className="mt-1 text-sm text-muted-foreground">{t('kids.wallet.from', 'From {sender}').replace('{sender}', name)}</p>}
      <Link
        href={item.reveal_path}
        className="mt-4 inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-primary px-6 text-base font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        data-testid="kids-wallet-unwrap"
      >
        {t('kids.wallet.unwrap', 'Unwrap your gift')} <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </motion.section>
  );
}

function EmptyMyGifts({ tab, t, kids = false }) {
  const copy = kids && tab === 'received' ? KIDS_EMPTY_COPY : EMPTY_COPY[tab] ?? EMPTY_COPY.received;
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="flex flex-col items-center gap-3 px-6 py-16 text-center"
    >
      <div className="flex size-16 items-center justify-center rounded-full bg-accent">
        <Wallet className="size-8 text-primary" aria-hidden="true" />
      </div>
      <div>
        <h2 className="text-base font-semibold">{t(copy.title, copy.titleFallback)}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t(copy.subtitle, copy.subtitleFallback)}</p>
      </div>
      {tab !== 'history' && (
        <Button className="w-full max-w-xs rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" render={<Link href={kids ? '/kids/discover' : '/discover'} />} nativeButton={false} data-testid="mygifts-empty-cta">
          {kids && tab === 'received' ? t('kids.wallet.empty_cta', 'Start exploring') : t('mygifts.empty.cta', 'Discover Gifts')}
        </Button>
      )}
    </motion.div>
  );
}
