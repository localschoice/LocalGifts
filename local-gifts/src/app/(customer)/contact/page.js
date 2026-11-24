import { getWebsitePhase } from '@/lib/websitePhase';
import { SiteShell } from '@/components/website/SiteShell';
import { ContactPage } from '@/components/website/ContactPage';

export const metadata = { title: 'LocalGifts - Contact' };
export const dynamic = 'force-dynamic';

export default async function Page() {
  return <SiteShell phase={await getWebsitePhase()}><ContactPage /></SiteShell>;
}
