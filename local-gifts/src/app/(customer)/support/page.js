'use client';

/**
 * TASK 31 — Help & Support (screen 035). Real content, replacing the
 * auto-generated stub. Moved from `(shell)/support` to a bare
 * `(customer)/support` — mock 035 shows a back-chevron detail screen with
 * no bottom tab bar, matching this app's own detail-page convention
 * (Account Details/Settings both already live outside `(shell)` for the
 * same reason), not a shell tab. Guest-accessible (§8/customerRoutes.js's
 * own `guestAccessible: true`) — no RequireCustomerSession wrapper.
 */
import { Suspense } from 'react';
import { SupportScreen } from '@/components/profile/SupportScreen';

// SupportScreen reads ?topic= (useSearchParams), which needs a Suspense boundary.
export default function Page() {
  return (
    <Suspense fallback={null}>
      <SupportScreen />
    </Suspense>
  );
}
