'use client';

/**
 * Review #14 - "Privacy & terms": one place for the four legal pages the
 * old Settings page and the Home footer used to link to separately.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight, ShieldCheck, SlidersHorizontal, FileText, Cookie } from 'lucide-react';
import { PageHeader } from '@/components/customer/PageHeader';
import { useLocalization } from '@/providers/LocalizationProvider';

export function LegalScreen() {
  const router = useRouter();
  const { t } = useLocalization();

  const ROWS = [
    { href: '/profile/privacy-policy', icon: ShieldCheck, label: t('settings.privacy.policy', 'Privacy policy'), sub: t('settings.privacy.policy_updated_sub', 'How we handle your information') },
    { href: '/profile/privacy-choices', icon: SlidersHorizontal, label: t('settings.privacy.choices', 'Privacy choices'), sub: t('settings.privacy.choices_sub', 'Manage data and communication preferences') },
    { href: '/profile/terms', icon: FileText, label: t('profile.legal.terms', 'Terms & conditions'), sub: t('profile.legal.terms_sub', 'The rules for using LocalGifts') },
    { href: '/profile/cookies', icon: Cookie, label: t('profile.legal.cookies', 'Cookies'), sub: t('profile.legal.cookies_sub', 'What we store on your device') },
  ];

  return (
    <div className="mx-auto w-full max-w-lg pb-8">
      <PageHeader onBack={() => router.back()}>
        <h1 className="text-center text-sm font-medium">{t('profile.nav.legal', 'Privacy & terms')}</h1>
      </PageHeader>
      <div className="p-4">
        <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/60 bg-background shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
          {ROWS.map(({ href, icon: Icon, label, sub }) => (
            <li key={href}>
              <Link href={href} className="group flex items-center gap-3.5 px-3.5 py-3.5 transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                <Icon className="size-5 shrink-0 text-navy" strokeWidth={1.5} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium text-navy">{label}</span>
                  <span className="block text-xs text-muted-foreground">{sub}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
