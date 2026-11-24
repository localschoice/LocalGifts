'use client';

/**
 * more.index (spec §9, TASK 15) — a plain nav menu, same "no dashboard
 * summary" precedent rule 28 already established for the Gifts list (no
 * stats/aggregates above the list itself, just navigation).
 */
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  Store, Users, Wallet, Bell, Star, CreditCard, LifeBuoy, ChevronRight, LogOut, Megaphone, Banknote, Clock, Images, Truck,
  UtensilsCrossed, SlidersHorizontal, UserRound, ClipboardList,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { MenuListSkeleton } from '@/components/shared/Skeletons';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useSession } from '@/hooks/useSession';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { LG_CARD_ENABLED } from '@/lib/featureFlags';
import { useQuery } from '@tanstack/react-query';
import { useCurrentLocation } from '@/hooks/useLocations';
import { deliveryApi } from '@/services/api';

// Task 2 (Business Dashboard V2, 18 Nov 2026): the brief's Meer destinations first, in its order, then every other existing destination
// (nothing removed). "Bestellingen" (A4 Order Management, /business/orders) is shown only to a business with Home Delivery switched on.
// Zaakvoorkeuren opens its own page (client answer 10: the 19 business preferences); Meldingen opens "Notifications & language";
// Account opens the account settings (email, password, privacy request). Every href is a real page.
const ORDERS_ITEM = { href: '/business/orders', labelKey: 'v2.more.orders', fallback: 'Orders', icon: ClipboardList };
const ITEMS = [
  { href: '/business/menu', labelKey: 'v2.more.menu', fallback: 'Menu & Prices', icon: UtensilsCrossed },
  { href: '/business/more/profile', labelKey: 'v2.more.businessDetails', fallback: 'Business details', icon: Store },
  { href: '/business/more/business-preferences', labelKey: 'v2.more.businessPreferences', fallback: 'Business preferences', icon: SlidersHorizontal },
  { href: '/business/more/delivery', labelKey: 'v2.more.delivery', fallback: 'Home delivery', icon: Truck },
  { href: '/business/more/preferences#notifications', labelKey: 'v2.more.notifications', fallback: 'Notifications', icon: Bell },
  { href: '/business/more/account', labelKey: 'v2.more.account', fallback: 'Account', icon: UserRound },
  { href: '/business/more/help', labelKey: 'v2.more.help', fallback: 'Help', icon: LifeBuoy },
];
const OTHER_ITEMS = [
  { href: '/business/more/hours', labelKey: 'A4.hours.title', fallback: 'Opening hours', icon: Clock },
  { href: '/business/more/gallery', labelKey: 'A4.gallery.manage', fallback: 'Manage photo gallery', icon: Images },
  { href: '/business/more/promote', labelKey: 'shell.more.items.promote', fallback: 'Promote', icon: Megaphone },
  ...(LG_CARD_ENABLED ? [{ href: '/business/more/lg-card', labelKey: 'shell.more.items.lgCard', fallback: 'LG Card', icon: Banknote }] : []),
  { href: '/business/more/team', labelKey: 'shell.more.items.team', fallback: 'Team & security', icon: Users, ownerOnly: true },
  { href: '/business/more/payouts', labelKey: 'shell.more.items.payouts', fallback: 'Payments & payouts', icon: Wallet },
  { href: '/business/more/billing', labelKey: 'shell.more.items.billing', fallback: 'Plan & billing', icon: CreditCard },
  { href: '/business/more/reviews', labelKey: 'shell.more.items.reviews', fallback: 'Reviews', icon: Star },
];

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

export default function MoreIndexPage() {
  const { signOut } = useAuth();
  const { data: session, isLoading: sessionLoading } = useSession();
  const { t } = useBusinessLocalization();

  const { locationId } = useCurrentLocation();
  const { data: delivery } = useQuery({
    queryKey: ['delivery-settings', locationId],
    queryFn: () => deliveryApi.getSettings(locationId).then((r) => r.data),
    enabled: !!locationId,
    retry: false,
  });
  const ordersVisible = !!delivery?.settings?.enabled;
  const visibleItems = [...(ordersVisible ? [ORDERS_ITEM] : []), ...ITEMS].filter((item) => !item.ownerOnly || session?.role === 'owner');
  const otherItems = OTHER_ITEMS.filter((item) => !item.ownerOnly || session?.role === 'owner');

  const renderList = (items, testId) => (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid={testId}>
      {items.map(({ href, labelKey, fallback, icon: Icon }) => (
        <motion.li key={href} variants={fadeUp} className="group">
          <Link
            href={href}
            data-testid="more-item"
            className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-sm transition-all hover:border-border/80 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-navy/20"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted/50 border border-border/50 transition-colors group-hover:bg-primary/5">
              <Icon className="size-4 text-muted-foreground transition-colors group-hover:text-primary" />
            </div>
            <span className="flex-1 text-sm font-semibold text-navy transition-colors group-hover:text-primary">{t(labelKey, fallback)}</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground/30 transition-colors group-hover:text-navy/50" />
          </Link>
        </motion.li>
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

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="p-4 pt-2">
        {renderList(visibleItems, 'more-main')}
        <h2 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('v2.more.other', 'More settings')}</h2>
        {renderList(otherItems, 'more-other')}

        <motion.button
          variants={fadeUp}
          whileTap={{ scale: 0.98 }}
          type="button"
          onClick={signOut}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-destructive/20 bg-destructive/5 py-2.5 text-sm font-bold text-destructive shadow-sm transition-all hover:bg-destructive/10 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-destructive/20"
        >
          <LogOut className="size-4" /> {t('shell.more.signOut', 'Sign out')}
        </motion.button>
      </motion.div>
    </div>
  );
}
