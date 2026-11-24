'use client';

/**
 * Business bottom navigation, Task 2 (Business Dashboard V2, 18 Nov 2026): exactly five tabs
 *   Home · Gifts · Scan (center, emphasized) · Verkopen · Meer
 * Scan opens the existing scanner screen (/business/redeem) directly. Menu & Prijzen moved to Meer (same /business/menu destination).
 * Safe-area aware; 44 px+ tap targets.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Gift, BarChart3, ScanLine, MoreHorizontal } from 'lucide-react';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const TABS = [
  { key: 'home',  labelKey: 'v2.nav.home',  fallback: 'Home',  href: '/business/home',   icon: Home },
  { key: 'gifts', labelKey: 'v2.nav.gifts', fallback: 'Gifts', href: '/business/gifts',  icon: Gift },
  { key: 'scan',  labelKey: 'v2.nav.scan',  fallback: 'Scan',  href: '/business/redeem', icon: ScanLine, center: true },
  { key: 'sales', labelKey: 'v2.nav.sales', fallback: 'Sales', href: '/business/sales',  icon: BarChart3 },
  { key: 'more',  labelKey: 'v2.nav.more',  fallback: 'More',  href: '/business/more',   icon: MoreHorizontal },
];

// Sub-screens that belong to a tab without sharing its URL prefix.
const EXTRA_PREFIXES = { more: ['/business/menu'] };

export function TabBar() {
  const pathname = usePathname();
  const { t } = useBusinessLocalization();

  return (
    <nav
      aria-label={t('shell.nav.primary', 'Primary')}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background pb-[env(safe-area-inset-bottom)]"
      data-testid="business-tabbar"
    >
      {/* max-w-md mx-auto: matches (shell)/layout.js's content column so the tab bar lines up with the page above it. */}
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map(({ key, labelKey, fallback, href, icon: Icon, center }) => {
          const prefixes = [href, ...(EXTRA_PREFIXES[key] ?? [])];
          const isActive = prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
          const label = t(labelKey, fallback);
          if (center) {
            return (
              <li key={key} className="flex justify-center">
                <Link
                  href={href}
                  aria-current={isActive ? 'page' : undefined}
                  className="flex min-h-14 flex-col items-center justify-end gap-0.5 pb-1.5 text-xs font-semibold text-navy focus-visible:outline-none"
                  data-testid={`tab-${key}`}
                >
                  <span className={`-mt-5 flex size-12 items-center justify-center rounded-full border-4 border-background bg-primary text-primary-foreground shadow-md transition-transform active:scale-95 ${isActive ? 'ring-2 ring-primary/30' : ''}`}>
                    <Icon className="size-6" strokeWidth={2.25} aria-hidden="true" />
                  </span>
                  <span className={isActive ? 'text-primary' : ''}>{label}</span>
                </Link>
              </li>
            );
          }
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${isActive ? 'text-primary' : 'text-navy'}`}
                data-testid={`tab-${key}`}
              >
                <Icon className="size-5" strokeWidth={isActive ? 2.5 : 2} aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
