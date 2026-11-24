import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';

/**
 * 23 Nov 2026 - the Reveal-only share link (same as the Gift Reveal / review-link screens) are full-screen experiences with no header of their own, so the
 * NL | EN switch floats at the top right (recipients are often not signed in and may not read the sender's language).
 */
export default function RevealShareLayout({ children }) {
  return (
    <>
      <div className="fixed right-3 top-3 z-50">
        <CustomerLanguageToggle className="shadow-sm ring-1 ring-black/5" />
      </div>
      {children}
    </>
  );
}
