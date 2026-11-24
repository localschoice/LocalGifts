'use client';

/**
 * Direct user request (2026-09-21) — replaces the Settings screen's
 * "Coming soon" placeholder. See PrivacyPolicyScreen.jsx's own header
 * comment for the full research behind the content.
 *
 * NOT session-gated (real fix, same day) — a real gap surfaced by the
 * Home footer's "Privacy" link (HomeFooter.jsx, guest-accessible, same as
 * the rest of Home) pointing here: a privacy policy has to be readable by
 * a visitor who isn't signed in yet, same as everywhere else this kind of
 * page is conventionally public. `PrivacyPolicyScreen.jsx` itself never
 * reads any customer-specific data (confirmed — no `useMeQuery`/session
 * hook in it, purely static content), so dropping `RequireCustomerSession`
 * here is safe, not just convenient.
 */
import { PrivacyPolicyScreen } from '@/components/profile/PrivacyPolicyScreen';

export default function Page() {
  return <PrivacyPolicyScreen />;
}
