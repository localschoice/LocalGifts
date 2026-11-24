/**
 * TASK 28 UX fix — the `@modal` parallel-route slot for Given Detail's own
 * action confirmations (Resend/Reschedule/Cancel), same documented Next.js
 * intercepting-routes pattern `(shell)/@modal` already established for
 * Discover Filters/Location (see that layout's own header comment). Direct
 * user feedback: navigating to /given/[id]/resend etc. was a full page
 * navigation away from Given Detail (blank flash, lost scroll position) —
 * these must open as a true overlay on top of the already-mounted Detail
 * page instead. Scoped to just this one dynamic segment (not the whole
 * (customer) tree) since only Given Detail's own sub-actions need it.
 */
export default function GivenInstanceLayout({ children, modal }) {
  return (
    <>
      {children}
      {modal}
    </>
  );
}
