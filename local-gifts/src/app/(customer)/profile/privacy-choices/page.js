'use client';

/**
 * Direct user request (2026-09-21) — replaces the Settings screen's
 * "Coming soon" placeholder. See PrivacyChoicesScreen.jsx's own header
 * comment for what's real vs. disclosed as not-yet-built.
 */
import { RequireCustomerSession } from '@/components/customer/RequireCustomerSession';
import { PrivacyChoicesScreen } from '@/components/profile/PrivacyChoicesScreen';

export default function Page() {
  return (
    <RequireCustomerSession title="your privacy choices">
      <PrivacyChoicesScreen />
    </RequireCustomerSession>
  );
}
