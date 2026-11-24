'use client';

/**
 * Direct user request (2026-09-22) — Home footer's "Terms" link.
 * See TermsScreen.jsx's own header comment for what's grounded in real
 * app behavior vs. explicitly flagged as pending legal review.
 * Not session-gated — same reasoning as privacy-policy/page.js.
 */
import { TermsScreen } from '@/components/profile/TermsScreen';

export default function Page() {
  return <TermsScreen />;
}
