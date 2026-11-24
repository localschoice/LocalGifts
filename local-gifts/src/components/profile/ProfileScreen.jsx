'use client';

/**
 * profile.home - Review #14, "Profile redesign" (client mock "Profiel").
 *
 * Title + subtitle, a header card (avatar, name, email - tapping it opens
 * Account details), then four labelled groups of rows:
 *   ACCOUNT      Account details, My orders
 *   PERSONAL     Favorites, Preferences
 *   SUPPORT      Help & contact, Problem with a Gift
 *   OTHER        Language (shows the current one, opens a sheet), Privacy & terms
 * and a quiet red "Sign out" with the app version underneath.
 *
 * What moved where (nothing was dropped):
 *   - Language is now the row above (it used to be on a separate Settings page).
 *   - Notifications and Gift reminders moved to Preferences.
 *   - Privacy choices / privacy policy / terms / cookies are on "Privacy & terms".
 *   - "My orders" opens Given (everything you bought and sent); gifts you bought
 *     for yourself are in My Gifts.
 *   - "Problem with a Gift" opens Help & Support on its Refunds & orders topic.
 * There is no Gift Calendar here (it lives under Give) and no LocalGifts Card.
 */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { User, ClipboardList, Heart, SlidersHorizontal, HelpCircle, MessageCircleMore, Globe, ShieldCheck, ChevronRight, LogOut } from 'lucide-react';
import { useCustomerAuth } from '@/lib/auth/CustomerAuthProvider';
import { useMeQuery } from '@/hooks/useCustomerProfile';
import { Skeleton } from '@/components/ui/skeleton';
import { ListRowsSkeleton } from '@/components/shared/Skeletons';
import { ErrorState } from '@/components/shared/ErrorState';
import { useLocalization } from '@/providers/LocalizationProvider';
import { LanguageSheet, languageLabel } from './SettingsScreen';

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
  const [languageOpen, setLanguageOpen] = useState(false);

  const GROUPS = [
    {
      key: 'account',
      title: t('profile.section.account', 'Account'),
      rows: [
        { href: '/profile/details', icon: User, label: t('profile.nav.details', 'Account details') },
        { href: '/given', icon: ClipboardList, label: t('profile.nav.orders', 'My orders') },
      ],
    },
    {
      key: 'personal',
      title: t('profile.section.personal', 'Personal'),
      rows: [
        { href: '/favorites', icon: Heart, label: t('profile.nav.favorites', 'Favorites') },
        { href: '/profile/preferences', icon: SlidersHorizontal, label: t('profile.nav.preferences', 'Preferences') },
      ],
    },
    {
      key: 'support',
      title: t('profile.section.support', 'Support'),
      rows: [
        { href: '/support', icon: HelpCircle, label: t('profile.nav.help', 'Help & contact') },
        { href: '/support?topic=refunds', icon: MessageCircleMore, label: t('profile.nav.gift_problem', 'Problem with a Gift') },
      ],
    },
    {
      key: 'other',
      title: t('profile.section.other', 'Other'),
      rows: [
        { onClick: () => setLanguageOpen(true), icon: Globe, label: t('profile.nav.language', 'Language'), value: languageLabel(data?.locale) },
        { href: '/profile/legal', icon: ShieldCheck, label: t('profile.nav.legal', 'Privacy & terms') },
      ],
    },
  ];

  async function handleSignOut() {
    await signOut();
    // A logged-out visitor lands on the real Home page.
    router.push('/home');
  }

  const signOutBlock = (
    <div className="flex flex-col items-center gap-1.5 pt-1">
      <button
        type="button"
        onClick={handleSignOut}
        className="flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <LogOut className="size-4" strokeWidth={1.75} aria-hidden="true" /> {t('profile.sign_out', 'Sign out')}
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
          {/* Desktop: Sign out + version under the header card. */}
          {!isLoading && <div className="mt-4 hidden lg:block">{signOutBlock}</div>}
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
                      <li key={row.label}>
                        {row.href ? (
                          <Link href={row.href} className={ROW}>
                            <RowBody icon={row.icon} label={row.label} value={row.value} />
                          </Link>
                        ) : (
                          <button type="button" onClick={row.onClick} aria-haspopup="dialog" className={ROW}>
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

      {/* Phone: Sign out stays a quiet, secondary action at the very bottom. */}
      {!isLoading && <div className="mt-5 lg:hidden">{signOutBlock}</div>}

      <LanguageSheet open={languageOpen} onOpenChange={setLanguageOpen} />
    </div>
  );
}
