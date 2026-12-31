import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { APP_ORIGIN, normaliseHost, SITE_HOSTS } from '@/lib/siteHosts';
import { getWebsiteSettings, WEBSITE_PHASE } from '@/lib/websitePhase';
import { WebsitePhaseProvider } from '@/components/website/WebsitePhaseProvider';
import { ComingSoonPage } from '@/components/coming-soon/ComingSoonPage';
import { ComingSoonOneScreen } from '@/components/coming-soon/ComingSoonOneScreen';

export const metadata = {
  title: 'LocalGifts - Binnenkort in Haarlem en omgeving',
  description: 'Lokale restaurants, producten en ervaringen om cadeau te geven. Of om zelf van te genieten.',
};

export const dynamic = 'force-dynamic';

/**
 * Coming Soon two-phase rollout (client release instruction 12 Dec 2026). Phase 1, the one-screen page, is the default. Phase 2, the full
 * Coming Soon page, is kept ready and is shown only when the server environment variable COMING_SOON_FULL is set to 1 (on Vercel: add it
 * to the project's environment variables and redeploy; remove it to go back). Nothing switches automatically.
 */
const showFullComingSoon = () => process.env.COMING_SOON_FULL === '1';

// W04 addendum: public before launch; once the website is LIVE this address goes to the consumer homepage.
export default async function ComingSoonRoute() {
  const { phase, showBusinessButton, contact } = await getWebsiteSettings();
  if (phase === WEBSITE_PHASE.LIVE) {
    // On localgifts.nl "/" is this page (proxy rewrite), so going to "/" there would loop: open the app address instead.
    const host = normaliseHost((await headers()).get('host'));
    redirect(SITE_HOSTS.includes(host) ? `${APP_ORIGIN}/` : '/');
  }
  return <WebsitePhaseProvider phase={phase}>{showFullComingSoon() ? <ComingSoonPage /> : <ComingSoonOneScreen showBusinessButton={showBusinessButton} contact={contact} />}</WebsitePhaseProvider>;
}
