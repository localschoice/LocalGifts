import { getWebsitePhase } from '@/lib/websitePhase';
import { SiteShell } from '@/components/website/SiteShell';
import { HowItWorksPage } from '@/components/website/HowItWorksPage';

export const metadata = { title: 'LocalGifts - Hoe werkt het' };
export const dynamic = 'force-dynamic';

export default async function Page() {
  return <SiteShell phase={await getWebsitePhase()}><HowItWorksPage /></SiteShell>;
}
