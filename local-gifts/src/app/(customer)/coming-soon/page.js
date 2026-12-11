import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { APP_ORIGIN, normaliseHost, SITE_HOSTS } from '@/lib/siteHosts';
import { getWebsitePhase, WEBSITE_PHASE } from '@/lib/websitePhase';
import { WebsitePhaseProvider } from '@/components/website/WebsitePhaseProvider';
import { ComingSoonPage } from '@/components/coming-soon/ComingSoonPage';

export const metadata = {
  title: 'LocalGifts - Binnenkort in Haarlem en omgeving',
  description: 'Lokale restaurants, producten en ervaringen om cadeau te geven. Of om zelf van te genieten.',
};

export const dynamic = 'force-dynamic';

// W04 addendum: public before launch; once the website is LIVE this address goes to the consumer homepage.
export default async function ComingSoonRoute() {
  const phase = await getWebsitePhase();
  if (phase === WEBSITE_PHASE.LIVE) {
    // On localgifts.nl "/" is this page (proxy rewrite), so going to "/" there would loop: open the app address instead.
    const host = normaliseHost((await headers()).get('host'));
    redirect(SITE_HOSTS.includes(host) ? `${APP_ORIGIN}/` : '/');
  }
  return <WebsitePhaseProvider phase={phase}><ComingSoonPage /></WebsitePhaseProvider>;
}
