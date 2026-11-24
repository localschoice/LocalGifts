'use client';

/** Header, footer and the persistent mobile sign-up button of the supporting pages (About, How it works, Contact). */
import { useLocalization } from '@/providers/LocalizationProvider';
import { WebsitePhaseProvider } from './WebsitePhaseProvider';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { SignUpButton } from './siteUi';

export function SiteShell({ phase, children }) {
  const { t } = useLocalization();
  return (
    <WebsitePhaseProvider phase={phase}>
      <div className="flex min-h-dvh flex-col bg-white text-neutral-900">
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
        <div className="h-[76px] bg-neutral-950 lg:hidden" aria-hidden="true" />
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-100 bg-white px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 lg:hidden" data-testid="site-sticky-signup">
          <SignUpButton label={t('website.navigation.024')} />
        </div>
      </div>
    </WebsitePhaseProvider>
  );
}
