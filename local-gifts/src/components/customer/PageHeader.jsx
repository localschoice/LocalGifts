'use client';

/**
 * Sticky in-page header — back button + center content (title or a step
 * indicator) + optional right-side actions. Used by every detail/checkout
 * screen that sits OUTSIDE the (shell) route group (no TopNav above it):
 * Gift Detail, Place Detail, Personalise, Payment. `sticky top-0` so it
 * stays reachable while scrolling a long page — these screens previously
 * had no sticky header at all (Personalise/Payment) or floated the back
 * button over the hero image instead (Gift/Place Detail), which scrolled
 * out of reach on a long page either way.
 */
import { ChevronLeft } from 'lucide-react';
import { CustomerLanguageToggle } from '@/components/shared/CustomerLanguageToggle';
import { useInShell } from '@/components/customer/ShellContext';

export function PageHeader({ onBack, children, right, className = 'flex' }) {
  const inShell = useInShell(); // inside the customer shell the TopNav already has the NL | EN switch
  // Pre-launch QA fix (point 47, accessibility) — was a plain <div>. This
  // component sits on every detail/checkout screen outside the (shell)
  // group (its own doc comment above), so making it a real <header>
  // landmark here fixes the same axe `region`/missing-header gap across
  // all of those screens at once, not just this one page.
  return (
    <header className={`sticky top-0 z-20 h-14 items-center gap-3 border-b bg-background px-4 ${className}`}>
      <button type="button" onClick={onBack} aria-label="Back" className="shrink-0">
        <ChevronLeft className="size-5" />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
      {/* Review #24 - NL | EN switch on every detail / checkout screen */}
      <div className="flex shrink-0 items-center gap-2">
        {right}
        {!inShell && <CustomerLanguageToggle />}
      </div>
    </header>
  );
}
