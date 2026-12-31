/**
 * W04 addendum "Website launch-phase logic". PRE_LAUNCH: "/" is the Business Sales Page and Coming Soon is public. LIVE: "/" is the
 * consumer platform and /coming-soon redirects to it. The value is switched in Admin (Website phase) and lives in the backend.
 *
 * Read on the server, per request, so the redirect is a real one and there is no flash of the wrong page. The answer may be up to
 * REVALIDATE_SECONDS old. If the backend cannot be reached and nothing is cached the site falls back to PRE_LAUNCH, the default the
 * client asked for.
 */
export const WEBSITE_PHASE = { PRE_LAUNCH: 'PRE_LAUNCH', LIVE: 'LIVE' };

import { DEFAULT_SITE_CONTACT, siteContactOrDefault } from './siteContact';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const REVALIDATE_SECONDS = 30;
const TIMEOUT_MS = 2500;

/**
 * Both public website settings from the one backend call. `showBusinessButton` is the Admin switch for the Coming Soon "For businesses"
 * button (client, 28 Dec 2026): hidden by default and whenever the backend cannot be reached. `contact`: the Admin contact details
 * (client brief 31 Dec 2026), the defaults when the backend cannot be reached.
 */
export async function getWebsiteSettings() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/lg/website-phase`, {
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { phase: WEBSITE_PHASE.PRE_LAUNCH, showBusinessButton: false, contact: { ...DEFAULT_SITE_CONTACT } };
    const body = await res.json();
    return {
      phase: body.phase === WEBSITE_PHASE.LIVE ? WEBSITE_PHASE.LIVE : WEBSITE_PHASE.PRE_LAUNCH,
      showBusinessButton: body.coming_soon_business_button === true,
      contact: siteContactOrDefault(body.contact),
    };
  } catch {
    return { phase: WEBSITE_PHASE.PRE_LAUNCH, showBusinessButton: false, contact: { ...DEFAULT_SITE_CONTACT } };
  }
}

export async function getWebsitePhase() {
  return (await getWebsiteSettings()).phase;
}
