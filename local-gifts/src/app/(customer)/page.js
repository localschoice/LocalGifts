/**
 * "/" follows the website phase (W04 addendum, Admin > Website phase). PRE_LAUNCH: the Business Sales Page. LIVE: the existing
 * customer app entry. Both are the existing pages, reused. Rendered per request so a phase switch needs no redeploy.
 */
import { getWebsitePhase, WEBSITE_PHASE } from '@/lib/websitePhase';
import { WebsitePhaseProvider } from '@/components/website/WebsitePhaseProvider';
import { ConsumerEntry } from '@/components/website/ConsumerEntry';
import { SalesHomeEntry } from '@/components/website/SalesHomeEntry';

export const dynamic = 'force-dynamic';

export default async function RootPage() {
  const phase = await getWebsitePhase();
  if (phase === WEBSITE_PHASE.LIVE) return <ConsumerEntry />;
  return <WebsitePhaseProvider phase={phase}><SalesHomeEntry /></WebsitePhaseProvider>;
}
