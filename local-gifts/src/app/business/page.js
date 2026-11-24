/**
 * The permanent public address of the Business Sales Page, in both website phases. Everything under /business/* (the app itself and
 * /business/onboarding/*) is separate and unaffected.
 */
import { getWebsitePhase } from '@/lib/websitePhase';
import { WebsitePhaseProvider } from '@/components/website/WebsitePhaseProvider';
import { BusinessRootEntry } from '@/components/website/BusinessRootEntry';

export const dynamic = 'force-dynamic';

export default async function BusinessRootPage() {
  return <WebsitePhaseProvider phase={await getWebsitePhase()}><BusinessRootEntry /></WebsitePhaseProvider>;
}
