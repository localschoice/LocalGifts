'use client';

import { giftTitle } from '@/lib/giftTitle';
import { useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { Receipt, TrendingUp, ShoppingBag, ChevronRight, Tag, Banknote, CheckCircle2, Clock } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { SalesListSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { Badge } from '@/components/ui/badge';
import { useCurrentLocation } from '@/hooks/useLocations';
import { DeliveryInbox } from '@/components/business/DeliveryRequests';
import { useSalesList } from '@/hooks/useSales';
import { SALES_FILTER, SALES_FILTER_TABS, STATUS_LABEL, STATUS_BADGE_VARIANT, money, saleDateTime } from '@/lib/constants/sales';
import { GIFT_TYPE } from '@/lib/constants/gifts';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

/**
 * sales.list (spec §7.1, TASK 13) — 4 real filters (rule 32), Revenue/Orders
 * summary (rule 33). Location resolution matches the Gifts list pattern
 * (LocationSwitcher in the shell layout + useCurrentLocation's
 * auto-select-first) — no separate location gate here.
 */
export default function SalesPage() {
  const { t, locale } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const [filter, setFilter] = useState(SALES_FILTER.ALL);

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('sales.pageTitle', 'Sales')} />
      {locationId && <div className="px-4 pt-3"><DeliveryInbox locationId={locationId} /></div>}
      {!locationId ? <SalesListSkeleton /> : <SalesListBody locationId={locationId} filter={filter} setFilter={setFilter} />}
    </div>
  );
}

// SALES_FILTER_TABS/STATUS_LABEL (lib/constants/sales.js) carry the raw
// English label as a fallback/key source only — the real display label is
// resolved here via `t()` so both locales stay in one dictionary file
// (constants files can't call hooks).
const FILTER_LABEL_KEY = {
  all: 'sales.filter.all',
  paid: 'sales.filter.paid',
  pending: 'sales.filter.pending',
  refunded: 'sales.filter.refunded',
};

const REFUND_BADGE = {
  pending: { variant: 'warning', label: 'Refund pending' },
  failed: { variant: 'destructive', label: 'Refund failed' },
};

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
};

function SalesListBody({ locationId, filter, setFilter }) {
  const { t, locale } = useBusinessLocalization();
  const { data, isLoading, error } = useSalesList(locationId, { filter, limit: 50 });

  if (isLoading) return <SalesListSkeleton />;
  if (error) return <GateErrorNotice error={error} />;

  const sales = data?.sales ?? [];
  const summary = data?.summary ?? { revenue_cents: 0, orders: 0 };

  return (
    <>
      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="grid grid-cols-2 gap-2.5 p-4 pb-2">
        <motion.div variants={fadeUp} className="relative overflow-hidden rounded-2xl border border-border bg-card p-3.5 shadow-sm transition-shadow hover:shadow-md">
          <div className="absolute right-0 top-0 -mr-2 -mt-2 rounded-bl-3xl rounded-tr-xl bg-primary/10 p-3.5">
            <Banknote className="size-4.5 text-primary opacity-80" />
          </div>
          <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{t('sales.summary.paymentsReceived', 'Payments received')}</p>
          <p className="mt-1 text-xl font-bold tracking-tight text-navy">{money(summary.payments_received_cents ?? summary.revenue_cents)}</p>
          {summary.refunded_cents > 0 ? (
            <p className="mt-0.5 text-[10px] text-muted-foreground">− {money(summary.refunded_cents)} {t('sales.summary.refunded', 'refunded')}</p>
          ) : (
            <p className="mt-0.5 text-[10px] text-muted-foreground">{summary.orders ?? 0} {t('sales.summary.orders', 'orders')}</p>
          )}
        </motion.div>

        <motion.div variants={fadeUp} className="relative overflow-hidden rounded-2xl border border-border bg-card p-3.5 shadow-sm transition-shadow hover:shadow-md">
          <div className="absolute right-0 top-0 -mr-2 -mt-2 rounded-bl-3xl rounded-tr-xl bg-accent/50 p-3.5">
            <ShoppingBag className="size-4.5 text-navy opacity-60" />
          </div>
          <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{t('sales.summary.valueRedeemed', 'Value redeemed')}</p>
          <p className="mt-1 text-xl font-bold tracking-tight text-navy">{money(summary.value_redeemed_cents ?? 0)}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{t('sales.summary.consumedAtVenue', 'Consumed at venue')}</p>
        </motion.div>

        <motion.div variants={fadeUp} className="relative overflow-hidden rounded-2xl border border-border bg-card p-3.5 shadow-sm transition-shadow hover:shadow-md">
          <div className="absolute right-0 top-0 -mr-2 -mt-2 rounded-bl-3xl rounded-tr-xl bg-warning/10 p-3.5">
            <Clock className="size-4.5 text-warning opacity-80" />
          </div>
          <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{t('sales.summary.currentlyPayable', 'Currently payable')}</p>
          <p className="mt-1 text-xl font-bold tracking-tight text-navy">{money(summary.payable_cents ?? 0)}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{t('sales.summary.redeemedNotPaidOut', 'Redeemed, not yet paid out')}</p>
        </motion.div>

        <motion.div variants={fadeUp} className="relative overflow-hidden rounded-2xl border border-border bg-card p-3.5 shadow-sm transition-shadow hover:shadow-md">
          <div className="absolute right-0 top-0 -mr-2 -mt-2 rounded-bl-3xl rounded-tr-xl bg-success/10 p-3.5">
            <CheckCircle2 className="size-4.5 text-success opacity-80" />
          </div>
          <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{t('sales.summary.payoutsCompleted', 'Payouts completed')}</p>
          <p className="mt-1 text-xl font-bold tracking-tight text-navy">{money(summary.payouts_completed_cents ?? 0)}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{t('sales.summary.transferredToBank', 'Transferred to bank')}</p>
        </motion.div>
      </motion.div>

      {/* motion.dev — real sliding shared-element highlight (`layoutId`),
          safe here since `filter` is in-place state, this component never
          unmounts between clicks. */}
      <div className="sticky top-0 z-10 px-0 py-3 backdrop-blur-md bg-background/80 flex gap-2 overflow-x-auto no-scrollbar">
        {SALES_FILTER_TABS.map((tab) => (
          <motion.button
            key={tab.key}
            whileTap={{ scale: 0.96 }}
            type="button"
            title={tab.hint ? t('sales.filter.pendingHint', tab.hint) : undefined}
            onClick={() => setFilter(tab.key)}
            className={`relative shrink-0 rounded-full px-4 py-2 text-xs font-medium transition-colors ${
              filter === tab.key
                ? 'text-white'
                : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground border border-transparent'
            }`}
          >
            {filter === tab.key && (
              <motion.span
                layoutId="sales-filter-pill"
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                className="absolute inset-0 rounded-full bg-navy shadow-sm ring-1 ring-navy"
              />
            )}
            <span className="relative z-10">{t(FILTER_LABEL_KEY[tab.key] ?? '', tab.label)}</span>
          </motion.button>
        ))}
      </div>

      {sales.length === 0 ? (
        <motion.div
          key={`empty-${filter}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center"
        >
          <div className="flex size-16 items-center justify-center rounded-full bg-muted/50 border border-border shadow-sm">
            <Receipt className="size-8 text-muted-foreground/60" strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="text-base font-semibold text-navy">{t('sales.empty.title', 'No sales here')}</h2>
            <p className="mt-1 max-w-xs text-sm text-muted-foreground">{t('sales.empty.body', 'Nothing matches this filter yet.')}</p>
          </div>
        </motion.div>
      ) : (
        <motion.ul key={filter} variants={staggerContainer} initial="hidden" animate="visible" className="flex flex-col gap-3 p-4 pt-2">
          <AnimatePresence>
          {sales.map((sale) => (
            <motion.li key={sale.id} layout variants={fadeUp} exit={{ opacity: 0 }} className="group">
              <Link
                href={`/business/sales/${sale.id}`}
                className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm transition-all hover:border-border/80 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-navy/20"
              >
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted/50 border border-border/50 group-hover:bg-primary/5 transition-colors">
                  {sale.type === GIFT_TYPE.VALUE ? (
                    <TrendingUp className="size-4.5 text-muted-foreground group-hover:text-primary transition-colors" />
                  ) : (
                    <Tag className="size-4.5 text-muted-foreground group-hover:text-primary transition-colors" />
                  )}
                </div>
                
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-navy group-hover:text-primary transition-colors">
                    {giftTitle(sale.gift, locale) || sale.gift_id_public || t('sales.saleDetailTitle', 'Sale detail')}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground flex items-center gap-1.5">
                    <span className="font-medium text-muted-foreground/80">{sale.type === GIFT_TYPE.VALUE ? t('sales.row.typeValue', 'Value') : t('sales.row.typeOffer', 'Offer')}</span>
                    <span className="size-1 rounded-full bg-border"></span>
                    <span>{new Date(sale.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                  </p>
                  {/* Client answer 12 (30 Nov 2026): a paid Gift whose delivery is scheduled shows "Gepland" with the date and time. */}
                  {sale.status === 'scheduled' && sale.scheduled_at && !sale.schedule_cancelled_at && (
                    <p className="mt-0.5 text-xs font-medium text-navy" data-testid="sale-scheduled-at">
                      {t('sales.deliveryStatus.scheduledAt', 'Scheduled · {date}').replace('{date}', saleDateTime(sale.scheduled_at, locale))}
                    </p>
                  )}
                  {/* An open refund leaves `status` as it was, so it gets its own badge (KNOWN_ISSUES #57). Here and not next to the delivery badge:
                      the Dutch label is too long for that narrow column and squeezes the title. */}
                  {sale.refund && (
                    <Badge data-testid="sale-refund-badge" variant={REFUND_BADGE[sale.refund.state].variant} className="mt-1.5 max-w-full whitespace-normal text-[10px] uppercase tracking-wider px-1.5 py-0">
                      {t(`sales.giftStatus.refund_${sale.refund.state}`, REFUND_BADGE[sale.refund.state].label)}
                    </Badge>
                  )}
                </div>
                
                <div className="flex flex-col items-end gap-1.5">
                  <span className="text-sm font-bold text-navy">{money(sale.price_paid_cents)}</span>
                  {/* UXUI pack §5/§6 follow-up (direct user report) — a
                      Flexible Value gift's real credit, distinct from the
                      price paid (markup included); only shown when it
                      differs. */}
                  {sale.value_cents != null && sale.value_cents !== sale.price_paid_cents && (
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {money(sale.value_cents)} {t('sales.row.credit', 'credit')}
                    </span>
                  )}
                  <Badge variant={STATUS_BADGE_VARIANT[sale.status] ?? 'muted'} className="text-[10px] uppercase tracking-wider px-1.5 py-0">
                    {t(`sales.status.${sale.status}`, STATUS_LABEL[sale.status] ?? sale.status)}
                  </Badge>
                </div>

                <div className="flex items-center text-muted-foreground/30 group-hover:text-navy/50 transition-colors">
                  <ChevronRight className="size-5" />
                </div>
              </Link>
            </motion.li>
          ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </>
  );
}
