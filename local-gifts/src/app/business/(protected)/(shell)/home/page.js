'use client';

/**
 * Business Home, Task 2 (Business Dashboard V2, 18 Nov 2026). Operational order:
 *   1. "Nu te doen": genuine pending actions from existing data, deadlines first (Home Delivery requests with their 15-minute deadline,
 *      upcoming confirmed deliveries, Gifts / changes LocalGifts sent back, Gift emails that failed, drafts to finish). Calm empty state.
 *   2. Shortcuts to existing pages, four tiles (no Scan or Sales: both are tabs; client 30 Nov 2026: four tiles by default).
 *   3. Existing KPIs (GET .../lg/dashboard, the same canonical financial figures as Sales) and the latest sales.
 * Nothing here is new business logic: every number and task is read from an existing endpoint. A section whose endpoint the account may
 * not use (e.g. a Staff member without Gifts access, or an inactive subscription) is simply left out.
 */
import Link from 'next/link';
import { motion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronRight, Plus, UtensilsCrossed, Clock, Store } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatCardSkeleton, ListRowsSkeleton } from '@/components/shared/Skeletons';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useGiftsList } from '@/hooks/useGifts';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { apiClient, deliveryApi } from '@/services/api';
import { giftTitle } from '@/lib/giftTitle';
import { cn } from '@/lib/utils';
import { buildHomeTasks } from '@/lib/businessHomeTasks';
import { UsageHomeCard } from '@/components/business/usage/UsageHomeCard';

const fadeUp = { hidden: { opacity: 0, y: 10 }, visible: { opacity: 1, y: 0, transition: { duration: 0.25, ease: 'easeOut' } } };
const stagger = { hidden: {}, visible: { transition: { staggerChildren: 0.04 } } };
const euro = (cents, locale) => new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'nl-NL', { style: 'currency', currency: 'EUR' }).format((cents ?? 0) / 100);

const TONE = {
  urgent: 'border-warning/40 bg-warning/5 text-warning',
  warning: 'border-destructive/20 bg-destructive/5 text-destructive',
  info: 'border-border bg-card text-primary',
};

export default function BusinessHomePage() {
  const { t, locale } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const requestsQ = useQuery({
    queryKey: ['delivery-requests', locationId],
    queryFn: () => deliveryApi.listRequests(locationId).then((r) => r.data),
    enabled: !!locationId,
    refetchInterval: 15000,
    retry: false,
  });
  const giftsQ = useGiftsList(locationId);
  const dashQ = useQuery({
    queryKey: ['lg-dashboard', locationId],
    queryFn: () => apiClient.get(`/api/business/locations/${locationId}/lg/dashboard`).then((r) => r.data),
    enabled: !!locationId,
    retry: false,
  });

  const loadingTasks = !locationId || (requestsQ.isLoading && giftsQ.isLoading);
  const tasks = buildHomeTasks({ requests: requestsQ.data?.requests ?? [], gifts: giftsQ.data?.gifts ?? [], dashboard: dashQ.data ?? null }, t, locale);
  const dash = dashQ.data;
  // Client 30 Nov 2026 (LG.pdf point 3): one consistent layout of four tiles, like the Overview below. Sales is left out because it is a
  // tab in the bottom navigation (the same rule that removed Scan, 18 Nov brief); Promote stays one tap away in More.
  const shortcuts = [
    { href: '/business/gifts/create/details', icon: Plus, label: t('v2.home.short.newGift', 'New Gift') },
    // Business Center refinement (26 Nov 2026): opens More at the "Mijn Storepagina" card.
    { href: '/business/more#store-page', icon: Store, label: t('bc.home.storePage', 'My Store Page') },
    { href: '/business/menu', icon: UtensilsCrossed, label: t('v2.home.short.menu', 'Menu & Prices') },
    { href: '/business/more/hours', icon: Clock, label: t('v2.home.short.hours', 'Opening hours') },
  ];

  return (
    <div className="flex min-h-full flex-col bg-background" data-testid="business-home">
      <PageHeader title={t('v2.home.title', 'Home')} />
      <motion.div variants={stagger} initial="hidden" animate="visible" className="space-y-5 p-4">
        {/* Gebruik & Contact V2.6: one inline card after Go Live until the usage defaults are confirmed or deferred. */}
        {locationId && <UsageHomeCard locationId={locationId} locale={locale} />}
        <motion.section variants={fadeUp} aria-labelledby="home-urgent" className="space-y-2" data-testid="home-urgent">
          <h2 id="home-urgent" className="text-sm font-bold text-navy">{t('v2.home.urgent', 'To do now')}</h2>
          {loadingTasks ? (
            <ListRowsSkeleton rows={2} />
          ) : tasks.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4" data-testid="home-all-clear">
              <CheckCircle2 className="size-6 shrink-0 text-success" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-navy">{t('v2.home.allClear', 'Nothing urgent right now.')}</p>
                <p className="text-xs text-muted-foreground">{t('v2.home.allClearHint', '')}</p>
              </div>
            </div>
          ) : (
            <ul className="space-y-2">
              {tasks.map(({ id, tone, icon: Icon, href, text, detail, cta, deadline }) => (
                <li key={id}>
                  <Link href={href} className={cn('flex min-h-12 items-center gap-3 rounded-2xl border p-3 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', TONE[tone])} data-testid="home-task" data-task={id}>
                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-navy">{text}</span>
                      {detail && <span className="block truncate text-xs text-muted-foreground" data-testid="home-task-detail">{detail}</span>}
                      {deadline && <span className="block text-xs font-semibold">{deadline}</span>}
                    </span>
                    {cta ? (
                      <span className="shrink-0 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground" data-testid="home-task-cta">{cta}</span>
                    ) : (
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-label={t('v2.home.task.open', 'Open')} />
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </motion.section>

        <motion.section variants={fadeUp} aria-labelledby="home-shortcuts" className="space-y-2" data-testid="home-shortcuts">
          <h2 id="home-shortcuts" className="text-sm font-bold text-navy">{t('v2.home.shortcuts', 'Shortcuts')}</h2>
          <div className="grid grid-cols-2 gap-2" data-testid="home-shortcut-grid">
            {shortcuts.map(({ href, icon: Icon, label }) => (
              <Link key={href} href={href} className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card p-2 text-center shadow-sm transition-all hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="home-shortcut">
                <Icon className="size-5 text-primary" aria-hidden="true" />
                <span className="text-xs font-semibold leading-tight text-navy">{label}</span>
              </Link>
            ))}
          </div>
        </motion.section>

        {(dashQ.isLoading || dash) && (
          <motion.section variants={fadeUp} aria-labelledby="home-overview" className="space-y-2" data-testid="home-kpis">
            <h2 id="home-overview" className="text-sm font-bold text-navy">{t('v2.home.overview', 'Overview')}</h2>
            {dashQ.isLoading ? (
              <div className="grid grid-cols-2 gap-2"><StatCardSkeleton /><StatCardSkeleton /><StatCardSkeleton /><StatCardSkeleton /></div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2" data-testid="home-kpi-grid">
                  {[
                    ['received', dash.payments_received_cents],
                    ['redeemed', dash.value_redeemed_cents],
                    ['payable', dash.payable_cents],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-2xl border border-border bg-card p-3 shadow-sm" data-testid="home-kpi">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t(`v2.home.kpi.${k}`, k)}</p>
                      <p className="mt-1 text-lg font-bold text-navy">{euro(v, locale)}</p>
                    </div>
                  ))}
                  <div className="rounded-2xl border border-border bg-card p-3 shadow-sm" data-testid="home-kpi">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t('v2.home.kpi.activeGifts', 'Active Gifts')}</p>
                    <p className="mt-1 text-lg font-bold text-navy">{dash.active_gifts_count ?? 0}</p>
                  </div>
                </div>
                {(dash.recent_sales ?? []).length > 0 && (
                  <div className="rounded-2xl border border-border bg-card shadow-sm" data-testid="home-recent-sales">
                    <p className="px-3 pt-3 text-xs font-semibold text-muted-foreground">{t('v2.home.recentSales', 'Recent sales')}</p>
                    <ul className="divide-y divide-border">
                      {dash.recent_sales.slice(0, 3).map((s) => (
                        <li key={s.id}>
                          <Link href={`/business/sales/${s.id}`} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-muted/40">
                            <span className="truncate text-navy">{giftTitle(s.gift ?? {}, locale) || s.gift_id_public}</span>
                            <span className="shrink-0 font-semibold text-navy">{euro(s.price_paid_cents, locale)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link href="/business/sales" className="block border-t border-border px-3 py-2.5 text-center text-xs font-semibold text-primary">{t('v2.home.viewAllSales', 'View all sales')}</Link>
                  </div>
                )}
              </>
            )}
          </motion.section>
        )}
      </motion.div>
    </div>
  );
}
