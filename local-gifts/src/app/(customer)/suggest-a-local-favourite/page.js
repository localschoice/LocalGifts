import { getWebsitePhase } from '@/lib/websitePhase';
import { SiteShell } from '@/components/website/SiteShell';
import { SuggestPage } from '@/components/website/SuggestPage';

export const metadata = { title: 'LocalGifts - Tip een lokale favoriet' };
export const dynamic = 'force-dynamic';

export default async function Page() {
  return <SiteShell phase={await getWebsitePhase()}><SuggestPage /></SiteShell>;
}
