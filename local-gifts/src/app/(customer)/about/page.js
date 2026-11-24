import { getWebsitePhase } from '@/lib/websitePhase';
import { SiteShell } from '@/components/website/SiteShell';
import { AboutPage } from '@/components/website/AboutPage';

export const metadata = { title: 'LocalGifts - Over LocalGifts' };
export const dynamic = 'force-dynamic';

export default async function Page() {
  return <SiteShell phase={await getWebsitePhase()}><AboutPage /></SiteShell>;
}
