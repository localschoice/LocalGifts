'use client';

/**
 * Direct user request (2026-09-22) — Home footer's "Cookies" link.
 * See CookiesPolicyScreen.jsx's own header comment for the content source.
 * Not session-gated — same reasoning as privacy-policy/page.js.
 */
import { CookiesPolicyScreen } from '@/components/profile/CookiesPolicyScreen';

export default function Page() {
  return <CookiesPolicyScreen />;
}
