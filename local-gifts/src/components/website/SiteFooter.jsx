'use client';

import Image from 'next/image';
import { CONSUMER_LOGO } from '@/lib/brandAssets';
import Link from 'next/link';
import { useLocalization } from '@/providers/LocalizationProvider';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { BUSINESS_LOGIN_HREF } from './siteUi';
import { CookieSettingsButton } from '@/components/tracking/CookieSettingsButton';

const MAIN = [['/', 'website.navigation.014'], ['/about', 'website.navigation.015'], ['/how-it-works', 'website.navigation.016'], ['/contact', 'website.navigation.017']];
const SECONDARY = [[BUSINESS_LOGIN_HREF, 'website.navigation.018'], ['/profile/privacy-policy', 'website.navigation.019'], ['/profile/terms', 'website.navigation.020']];

export function SiteFooter() {
  const { t } = useLocalization();
  return (
    <footer className="bg-neutral-950 text-white" data-testid="site-footer">
      <div className="mx-auto max-w-5xl px-5 py-7 sm:px-8">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" aria-label="LocalGifts"><Image src={CONSUMER_LOGO.dark} alt="LocalGifts" width={1421} height={326} className="h-auto w-[122px]" /></Link>
          <CustomerLanguageToggle className="!bg-white/15 [&_button]:text-white/80 [&_button[aria-pressed=true]]:!bg-white [&_button[aria-pressed=true]]:!text-neutral-900" />
        </div>
        <nav aria-label="Footer" className="mt-5 text-sm">
          <div className="flex flex-wrap gap-x-7 gap-y-2 border-b border-white/25 pb-4">
            {MAIN.map(([href, key]) => <Link key={key} href={href} className="text-white/90 hover:text-white">{t(key)}</Link>)}
          </div>
          <div className="flex flex-wrap gap-x-7 gap-y-2 pt-4">
            {SECONDARY.map(([href, key]) => <Link key={key} href={href} className="text-white/90 hover:text-white">{t(key)}</Link>)}
            <CookieSettingsButton className="text-left text-white/90 hover:text-white" />
          </div>
        </nav>
      </div>
    </footer>
  );
}
