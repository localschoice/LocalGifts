'use client';

/**
 * profile.home - Review #14, "Profile redesign" (client mock "Profiel").
 *
 * Title + subtitle, a header card (avatar, name, email - tapping it opens
 * Account details), then four labelled groups of rows (3 Dec 2026 brief "Navigation & profile", labels word for word):
 *   ACCOUNT      Account details, My orders
 *   PERSONAL     Favourites, Wishlist, My invitations, Gift calendar, Preferences
 *   SUPPORT      Help & contact, Problem with a Gift
 *   OTHER        Privacy & terms, Log out
 * and the app version underneath.
 *
 * What moved where (nothing was dropped):
 *   - Language and dark mode are only in the header's hamburger menu (3 Dec 2026); the Language row is gone from here.
 *   - Sign out is the last row of OTHER (was a separate red button under the groups).
 *   - Notifications and Gift reminders moved to Preferences.
 *   - Privacy choices / privacy policy / terms / cookies are on "Privacy & terms".
 *   - "My orders" opens Given (everything you bought and sent); gifts you bought
 *     for yourself are in My Gifts.
 *   - "Problem with a Gift" opens Help & Support on its Refunds & orders topic.
 * The Gift calendar is a row here and stays on the header's calendar icon. No LocalGifts Card.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { User, ClipboardList, Heart, Gift, Mail, CalendarHeart, SlidersHorizontal, HelpCircle, MessageCircleMore, ShieldCheck, ChevronRight, LogOut, MailCheck, Users } from 'lucide-react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useMeQuery } from '@/hooks/useCustomerProfile';
import { Skeleton } from '@/components/ui/skeleton';
import { ListRowsSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useChildProfilesEnabled } from '@/components/family/useFamily';

const APP_VERSION = '1.0.0';

function initial(name, email) {
  const source = (name || email || '').trim();
  return source ? source[0].toUpperCase() : '';
}

const fadeUp = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.28, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
};

const ROW =
  'group flex w-full items-center gap-3.5 px-3.5 py-3.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary';

function RowBody({ icon: Icon, label, value }) {
  return (
    <>
      <Icon className="size-5 shrink-0 text-navy" strokeWidth={1.5} aria-hidden="true" />
      <span className="min-w-0 flex-1 text-[15px] font-medium text-navy">{label}</span>
      {value && <span className="shrink-0 text-sm text-muted-foreground">{value}</span>}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} aria-hidden="true" />
    </>
  );
}

export function ProfileScreen() {
  const router = useRouter();
  const { signOut } = useCustomerAuth();
  const { t } = useLocalization();
  const { data, isLoading, isError } = useMeQuery();
  // Kids phase 2 (P16): "Mijn gezin" only while Kids and child profiles are both switched on (GET /api/lg/kids/status child_profiles).
  const { enabled: familyOn } = useChildProfilesEnabled();

  async function handleSignOut() {
    await signOut();
    // A logged-out visitor lands on the real Home page.
    router.push('/home');
  }

  const GROUPS = [
    {
      key: 'account',
      title: t('np.section.account', 'Account'),
      rows: [
        { key: 'details', href: '/profile/details', icon: User, label: t('np.profile.details', 'Account details') },
        // "My orders" = Given: everything you bought and sent (Gifts bought for yourself are in My Gifts).
        { key: 'orders', href: '/given', icon: ClipboardList, label: t('np.profile.orders', 'My orders') },
      ],
    },
    {
      key: 'personal',
      title: t('np.section.personal', 'Personal'),
      rows: [
        ...(familyOn ? [{ key: 'family', href: '/profile/family', icon: Users, label: t('kids.family.title', 'My family') }] : []),
        { key: 'favorites', href: '/favorites', icon: Heart, label: t('np.profile.favorites', 'Favourites') },
        { key: 'wishlist', href: '/favorites/wishlist', icon: Gift, label: t('np.profile.wishlist', 'Wishlist') },
        { key: 'invites', href: '/invites', icon: Mail, label: t('np.profile.invites', 'My invitations') },
        { key: 'calendar', href: '/calendar', icon: CalendarHeart, label: t('np.profile.calendar', 'Gift calendar') },
        { key: 'preferences', href: '/profile/preferences', icon: SlidersHorizontal, label: t('np.profile.preferences', 'Preferences') },
        // Haarlem pilot Q04: email permissions per business (frequency / unsubscribe).
        { key: 'contact-preferences', href: '/profile/contact-preferences', icon: MailCheck, label: t('cc.profile.row', 'Contact preferences') },
      ],
    },
    {
      key: 'support',
      title: t('np.section.support', 'Support'),
      rows: [
        { key: 'help', href: '/contact', icon: HelpCircle, label: t('np.profile.help', 'Help & contact') },
        { key: 'gift-problem', href: '/support?topic=refunds', icon: MessageCircleMore, label: t('np.profile.gift_problem', 'Problem with a Gift') },
      ],
    },
    {
      key: 'other',
      title: t('np.section.other', 'Other'),
      rows: [
        { key: 'legal', href: '/profile/legal', icon: ShieldCheck, label: t('np.profile.legal', 'Privacy & terms') },
        { key: 'sign-out', onClick: handleSignOut, icon: LogOut, label: t('np.profile.sign_out', 'Log out') },
      ],
    },
  ];

  const signOutBlock = (
    <div className="flex flex-col items-center gap-1.5 pt-1">
      <button
        type="button"
        onClick={handleSignOut}
        className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <LogOut className="size-4" strokeWidth={1.75} aria-hidden="true" /> {t('np.profile.sign_out', 'Log out')}
      </button>
      <p className="text-[11px] text-muted-foreground">{t('profile.version', 'Version {v}').replace('{v}', APP_VERSION)}</p>
    </div>
  );

  if (isError) {
    return (
      <div className="mx-auto w-full max-w-lg p-4 pb-24">
        <h1 className="text-xl font-bold">{t('profile.title', 'Profile')}</h1>
        <ErrorState title={t('profile.error', 'Could not load profile')} />
        <div className="mt-4">{signOutBlock}</div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-lg p-4 pb-24 lg:max-w-4xl lg:p-8">
      <header className="mb-4 lg:mb-6">
        <h1 className="text-[28px] font-extrabold leading-tight text-navy">{t('profile.title', 'Profile')}</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">{t('profile.subtitle', 'Manage your account and settings.')}</p>
      </header>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-8">
        {/* Header card: avatar, name, email. Tapping it opens Account details. */}
        <div className="lg:sticky lg:top-8 lg:w-72 lg:shrink-0">
          {isLoading ? (
            <Skeleton className="h-20 w-full rounded-2xl" />
          ) : (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: 'easeOut' }}>
              <Link
                href="/profile/details"
                aria-label={t('profile.nav.details', 'Account details')}
                className="group flex items-center gap-3.5 rounded-2xl border border-border/60 bg-background p-4 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground">
                  {initial(data?.name, data?.email)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-navy">{data?.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{data?.email}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </motion.div>
          )}
          {/* Desktop: version under the header card. */}
          {!isLoading && <p className="mt-4 hidden text-center text-[11px] text-muted-foreground lg:block">{t('profile.version', 'Version {v}').replace('{v}', APP_VERSION)}</p>}
        </div>

        <div className="min-w-0 flex-1">
          {isLoading ? (
            <ListRowsSkeleton rows={4} />
          ) : (
            <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {GROUPS.map((group) => (
                <motion.section key={group.key} variants={fadeUp} aria-labelledby={`profile-group-${group.key}`}>
                  <h2 id={`profile-group-${group.key}`} className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {group.title}
                  </h2>
                  <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/60 bg-background shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
                    {group.rows.map((row) => (
                      <li key={row.key}>
                        {row.href ? (
                          <Link href={row.href} className={ROW} data-testid={`profile-row-${row.key}`}>
                            <RowBody icon={row.icon} label={row.label} value={row.value} />
                          </Link>
                        ) : (
                          <button type="button" onClick={row.onClick} className={ROW} data-testid={`profile-row-${row.key}`}>
                            <RowBody icon={row.icon} label={row.label} value={row.value} />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </motion.section>
              ))}
            </motion.div>
          )}
        </div>
      </div>

      {!isLoading && <p className="mt-5 text-center text-[11px] text-muted-foreground lg:hidden">{t('profile.version', 'Version {v}').replace('{v}', APP_VERSION)}</p>}
    </div>
  );
}
