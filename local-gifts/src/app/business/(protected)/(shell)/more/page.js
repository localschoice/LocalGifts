'use client';

/**
 * more.index (spec §9, TASK 15) — a plain nav menu, same "no dashboard
 * summary" precedent rule 28 already established for the Gifts list (no
 * stats/aggregates above the list itself, just navigation).
 *
 * Business Center refinement (26 Nov 2026): "Mijn Storepagina" card on top (View = the business's own public Store Page, Manage =
 * scroll to Zaakbeheer), then the same destinations in three groups. Every href and label is the one this page had before.
 */
import { useEffect } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  Store, Users, Wallet, Bell, Star, CreditCard, LifeBuoy, ChevronRight, LogOut, Megaphone, Banknote, Clock, Images, Truck,
  UtensilsCrossed, SlidersHorizontal, Settings2, UserRound, ClipboardList, ExternalLink, Pencil, Euro, Contact,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { MenuListSkeleton } from '@/components/shared/Skeletons';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useSession } from '@/hooks/useSession';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { LG_CARD_ENABLED } from '@/lib/featureFlags';
import { useQuery } from '@tanstack/react-query';
import { useCurrentLocation } from '@/hooks/useLocations';
import { deliveryApi, profileApi } from '@/services/api';
import { useMollieStatus } from '@/hooks/useMollieConnect';

// Bestellingen (A4 Order Management) stays visible only to a business with Home Delivery switched on, as before.
const ORDERS_ITEM = { href: '/business/orders', labelKey: 'v2.more.orders', fallback: 'Orders', icon: ClipboardList };
const OPERATIONS = [
  { href: '/business/more/promote', labelKey: 'shell.more.items.promote', fallback: 'Promote', icon: Megaphone },
  { href: '/business/more/reviews', labelKey: 'shell.more.items.reviews', fallback: 'Reviews', icon: Star },
  // Haarlem pilot (10 Dec 2026): Klanten, owners and authorised managers only.
  { href: '/business/more/customers', labelKey: 'kl.menu', fallback: 'Customers', icon: Contact, roles: ['owner', 'manager'] },
];
const MANAGEMENT = [
  { href: '/business/more/profile', labelKey: 'v2.more.businessDetails', fallback: 'Business details', icon: Store },
  { href: '/business/more/gallery', labelKey: 'A4.gallery.manage', fallback: 'Manage photo gallery', icon: Images },
  { href: '/business/menu', labelKey: 'v2.more.menu', fallback: 'Menu & Prices', icon: UtensilsCrossed },
  { href: '/business/more/hours', labelKey: 'A4.hours.title', fallback: 'Opening hours', icon: Clock },
  // Gebruik & Contact V2.6: the former Zaakvoorkeuren page is now Kenmerken; Zaakvoorkeuren = usage + contact defaults for new Gifts.
  { href: '/business/more/business-preferences', labelKey: 'us.features.title', fallback: 'Features', icon: SlidersHorizontal },
  { href: '/business/more/usage-preferences', labelKey: 'us.prefs.title', fallback: 'Business preferences', icon: Settings2 },
  { href: '/business/more/delivery', labelKey: 'v2.more.delivery', fallback: 'Home delivery', icon: Truck },
];
// Kenmerken opens its own page (client answer 10); Meldingen opens "Notifications & language"; Account = email, password, privacy.
const ACCOUNT = [
  { href: '/business/more/preferences#notifications', labelKey: 'v2.more.notifications', fallback: 'Notifications', icon: Bell },
  { href: '/business/more/account', labelKey: 'v2.more.account', fallback: 'Account', icon: UserRound },
  { href: '/business/more/team', labelKey: 'shell.more.items.team', fallback: 'Team & security', icon: Users, ownerOnly: true },
  // Mollie Connect (8 Dec 2026): the business's own Mollie account; shows "Actie nodig" until it can receive payments.
  { href: '/business/more/payments', labelKey: 'mc.menu', fallback: 'Mollie', icon: Euro, status: 'mollie' },
  { href: '/business/more/payouts', labelKey: 'shell.more.items.payouts', fallback: 'Payments & payouts', icon: Wallet },
  // Not in the 26 Nov layout but an existing destination (behind a feature flag, off today): kept next to payments.
  ...(LG_CARD_ENABLED ? [{ href: '/business/more/lg-card', labelKey: 'shell.more.items.lgCard', fallback: 'LG Card', icon: Banknote }] : []),
  { href: '/business/more/billing', labelKey: 'shell.more.items.billing', fallback: 'Plan & billing', icon: CreditCard },
  { href: '/business/more/help', labelKey: 'v2.more.help', fallback: 'Help', icon: LifeBuoy },
];

// Hash targets for the Home shortcut (#store-page) and the card's Manage button (#zaakbeheer).
const SECTION_IDS = ['store-page', 'zaakbeheer'];

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.03 } },
};

const GROUP_CLASS = 'overflow-hidden rounded-2xl border border-border bg-card shadow-sm';
const ROW_CLASS = 'group flex min-h-12 items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-navy/20';

function scrollToSection(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function StorePageCard({ t, locationId, currentLocation }) {
  // The live photo customers see (images[0] is the cover). A team member without profile access gets the neutral placeholder.
  const { data: profile } = useQuery({
    queryKey: ['profile', locationId],
    queryFn: () => profileApi.get(locationId).then((res) => res.data),
    enabled: !!locationId,
    retry: false,
  });
  const photo = Array.isArray(profile?.images) ? profile.images.find((src) => typeof src === 'string' && src) : null;
  // The public Store Page only serves an active location; otherwise View would open a "not found" page.
  const isPublic = !!locationId && currentLocation?.active !== false;

  return (
    <motion.section
      variants={fadeUp}
      id="store-page"
      aria-labelledby="store-page-title"
      className="scroll-mt-20 flex gap-3 rounded-2xl border border-border bg-card p-3 shadow-sm"
      data-testid="more-store-card"
    >
      <div className="size-24 shrink-0 overflow-hidden rounded-xl border border-border/60 bg-muted sm:size-28">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- remote storage URL, same as the profile page's own gallery
          <img src={photo} alt="" className="size-full object-cover" data-testid="more-store-photo" />
        ) : (
          <div className="flex size-full items-center justify-center" data-testid="more-store-placeholder">
            <Store className="size-8 text-muted-foreground/60" aria-hidden="true" />
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
        <div>
          <h2 id="store-page-title" className="text-base font-bold leading-tight text-navy">{t('bc.store.title', 'My Store Page')}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('bc.store.subtitle', 'Your business as customers see it.')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isPublic ? (
            <Link
              href={`/place/${locationId}`}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              data-testid="more-store-view"
            >
              <ExternalLink className="size-4" aria-hidden="true" /> {t('bc.store.view', 'View')}
            </Link>
          ) : (
            <button
              type="button"
              disabled
              aria-describedby="store-page-hidden"
              className="inline-flex min-h-11 flex-1 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg bg-muted px-3 text-sm font-bold text-muted-foreground"
              data-testid="more-store-view"
            >
              <ExternalLink className="size-4" aria-hidden="true" /> {t('bc.store.view', 'View')}
            </button>
          )}
          <button
            type="button"
            onClick={() => scrollToSection('zaakbeheer')}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-primary/50 bg-card px-3 text-sm font-bold text-primary transition-colors hover:bg-primary/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            data-testid="more-store-manage"
          >
            <Pencil className="size-4" aria-hidden="true" /> {t('bc.store.manage', 'Manage')}
          </button>
        </div>
        {!isPublic && locationId && (
          <p id="store-page-hidden" className="text-xs text-muted-foreground" data-testid="more-store-hidden">{t('bc.store.notPublic', 'Your Store Page is not visible to customers right now.')}</p>
        )}
      </div>
    </motion.section>
  );
}

export default function MoreIndexPage() {
  const { signOut } = useAuth();
  const { data: session, isLoading: sessionLoading } = useSession();
  const { t } = useBusinessLocalization();

  const { locationId, currentLocation } = useCurrentLocation();
  const { data: delivery } = useQuery({
    queryKey: ['delivery-settings', locationId],
    queryFn: () => deliveryApi.getSettings(locationId).then((r) => r.data),
    enabled: !!locationId,
    retry: false,
  });
  const ordersVisible = !!delivery?.settings?.enabled;
  // Only a known, configured, not-ready connection shows the label; a failed status read shows nothing (never a false alarm).
  const { data: mollie } = useMollieStatus();
  const mollieNeedsAction = !!mollie?.configured && mollie.ready === false;
  const allowed = (item) => (!item.ownerOnly || session?.role === 'owner') && (!item.roles || item.roles.includes(session?.role));
  const operations = [...(ordersVisible ? [ORDERS_ITEM] : []), ...OPERATIONS].filter(allowed);
  const management = MANAGEMENT.filter(allowed);
  const account = ACCOUNT.filter(allowed);

  // Opened from the Home shortcut (/business/more#store-page) or with #zaakbeheer: scroll there once the menu has rendered.
  useEffect(() => {
    if (sessionLoading) return;
    const id = window.location.hash.slice(1);
    if (SECTION_IDS.includes(id)) requestAnimationFrame(() => scrollToSection(id));
  }, [sessionLoading]);

  const groupTitle = (id, key, fallback) => (
    <h2 id={id} className="mb-2 mt-5 text-sm font-bold text-navy/80">{t(key, fallback)}</h2>
  );

  const renderRows = (items, testId) => (
    <ul className="divide-y divide-border" data-testid={testId}>
      {items.map(({ href, labelKey, fallback, icon: Icon, status }) => (
        <li key={href}>
          <Link href={href} data-testid="more-item" className={ROW_CLASS}>
            <Icon className="size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
            <span className="flex-1 text-sm font-semibold text-navy transition-colors group-hover:text-primary">{t(labelKey, fallback)}</span>
            {status === 'mollie' && mollieNeedsAction && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive" data-testid="more-mollie-status">
                <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />{t('mc.menu.notReady', 'Action needed')}
              </span>
            )}
            <ChevronRight className="size-4 shrink-0 text-muted-foreground/50 transition-colors group-hover:text-navy/50" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );

  if (sessionLoading) {
    return (
      <div className="flex min-h-full flex-col bg-background">
        <PageHeader title={t('shell.more.title', 'More')} />
        <MenuListSkeleton />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('shell.more.title', 'More')} />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="p-4 pt-2 pb-8">
        <StorePageCard t={t} locationId={locationId} currentLocation={currentLocation} />

        <motion.section variants={fadeUp} aria-labelledby="more-operations">
          {groupTitle('more-operations', 'bc.group.operations', 'Business operations')}
          <ul className="grid gap-2" style={{ gridTemplateColumns: `repeat(${operations.length > 3 ? 2 : operations.length}, minmax(0, 1fr))` }} data-testid="more-operations">
            {operations.map(({ href, labelKey, fallback, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  data-testid="more-item"
                  className="group flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card p-2 text-center shadow-sm transition-all hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-navy/20"
                >
                  <Icon className="size-5 text-primary" aria-hidden="true" />
                  <span className="text-xs font-semibold leading-tight text-navy sm:text-sm">{t(labelKey, fallback)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </motion.section>

        <motion.section variants={fadeUp} id="zaakbeheer" aria-labelledby="more-management" className="scroll-mt-20">
          {groupTitle('more-management', 'bc.group.management', 'Business management')}
          <div className={GROUP_CLASS}>{renderRows(management, 'more-management')}</div>
        </motion.section>

        <motion.section variants={fadeUp} aria-labelledby="more-account">
          {groupTitle('more-account', 'bc.group.account', 'Account & settings')}
          <div className={`${GROUP_CLASS} divide-y divide-border`}>
            {renderRows(account, 'more-account')}
            <button
              type="button"
              onClick={signOut}
              data-testid="more-sign-out"
              className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm font-bold text-destructive transition-colors hover:bg-destructive/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-destructive/20"
            >
              <LogOut className="size-5 shrink-0" aria-hidden="true" /> {t('shell.more.signOut', 'Sign out')}
            </button>
          </div>
        </motion.section>
      </motion.div>
    </div>
  );
}
