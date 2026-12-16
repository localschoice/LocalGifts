import { TopNav } from "@/components/customer/TopNav";
import { BottomNav } from "@/components/customer/BottomNav";
import { BusinessAccountGuard } from "@/components/customer/BusinessAccountGuard";
import { OnboardingGate } from "@/components/customer/OnboardingGate";
import { InShellProvider } from "@/components/customer/ShellContext";
import { WorldFrame } from "@/components/customer/WorldFrame";

/**
 * TASK 22, Part 2 — the 5-tab shell (spec §2). Wraps only the routes
 * SHELL_URLS in scripts/generate-customer-stubs.mjs designates as
 * shell-shaped (Discover/My Gifts/Given/Favorites/Profile and their own
 * sub-tabs) — detail/checkout/reveal/use/auth/state screens sit outside
 * this group and never show the bottom nav, same split the merchant app's
 * own (shell)/(wizard) groups already established. TopNav added alongside
 * BottomNav per direct user instruction — same scoping, same reasoning.
 *
 * `modal` — the @modal parallel-route slot (Next's own documented modal
 * pattern), added per direct user instruction: Filters/Location must open
 * as a true overlay from anywhere in the shell, on top of whatever page is
 * already mounted, not a full-page navigation. Rendered as a sibling of
 * `children`, inside this SAME layout instance, so shell chrome
 * (TopNav/BottomNav) is never duplicated between the two — see
 * @modal/(.)discover/filters/page.js and .../location/page.js for the
 * intercepted routes themselves.
 *
 * Pre-launch QA fix — wrapped in BusinessAccountGuard (see that file's own
 * doc comment for the full reasoning/scope decision): this exact group is
 * the customer tab shell a signed-in business account has no legitimate
 * reason to be browsing, mirroring how AuthGuard.jsx blocks the reverse
 * case for the whole /business/(protected) tree.
 */
export default function CustomerShellLayout({ children, modal }) {
  // Direct user bug fix — this was `min-h-dvh` on the outer wrapper with no
  // `min-h-0` on the scrollable middle div. `min-height` doesn't cap a flex
  // item's growth, so long page content just grew the WHOLE wrapper (and
  // therefore the actual document/body) taller than the viewport instead of
  // scrolling only inside the middle div — producing a second, unwanted
  // page-level y-scroll on top of the intended contained one, and breaking
  // BottomNav's `sticky bottom-0` (which only pins correctly against a
  // bounded scroll container). `h-dvh overflow-hidden` on the wrapper + a
  // real fixed height for the middle flex item (`min-h-0` lets `flex-1`
  // actually constrain it, the standard fix for this exact flexbox
  // scroll-container gotcha) makes the middle div the ONE scroll region;
  // TopNav/BottomNav now stay genuinely pinned, and the page itself never
  // scrolls.
  return (
    <InShellProvider>
    <BusinessAccountGuard>
      {/* Review #19 - a customer still in onboarding is sent to /onboarding until they finish or skip. */}
      <OnboardingGate>
      {/* LocalGifts for Kids: WorldFrame adds the orange Kids theme on /kids (same frame classes as before). */}
      <WorldFrame>
        <TopNav />
        {/*
         * `overflow-x-hidden` is a real safety net, not decoration — a
         * direct user bug report traced to exactly this: a child row using a
         * `-mx-4` bleed-to-edge trick with no ancestor padding to cancel it
         * out pushed content past the true page bounds and forced a
         * horizontal scrollbar on this whole shell (see
         * DiscoverShell.jsx:SCROLL_RAIL for the actual fix). This container
         * should never scroll sideways regardless of what a future child row
         * does.
         *
         * The scrollbar-styling classes give this ONE genuinely-scrolling
         * region a slim, app-like scrollbar instead of Chrome-on-Windows'
         * default heavy reserved-space bar (visible track + arrow buttons) —
         * a direct user complaint ("y-axis scroll on the whole page") that
         * was really about how intrusive that default bar looked filling
         * nearly the full viewport height, not a second scroll region (fixed
         * separately, above).
         */}
        {/* Pre-launch QA fix (point 47, accessibility) — this was a plain
            <div>, so axe-core flagged every shell page ("Discover", "Give",
            etc.) for both `landmark-one-main` (no <main> landmark at all)
            and `region` (page content not contained by any landmark) —
            real gaps for screen-reader users, who rely on landmark
            navigation to jump straight to content, skipping TopNav/
            BottomNav. TopNav is already a real <header>, BottomNav a real
            <nav> (both already correct) — this was the one missing piece. */}
        <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-track]:bg-transparent">
          {children}
        </main>
        <BottomNav />
        {modal}
      </WorldFrame>
      </OnboardingGate>
    </BusinessAccountGuard>
    </InShellProvider>
  );
}
