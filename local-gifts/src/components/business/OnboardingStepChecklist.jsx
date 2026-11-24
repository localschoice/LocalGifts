'use client';

/**
 * Onboarding Journey UX Refresh (2026-09-17) — the secondary vertical
 * checklist shown inside each onboarding screen (mockup screens 5, 6, 8, 9,
 * 10 — "Business submitted / First Gift submitted / Review in progress /
 * Activate (after approval) / Go live", "Business approved / First Gift
 * approved / Subscription paid / Activation in progress", etc.). Each
 * mockup screen phrases its own checklist slightly differently for its own
 * narrative moment (not one fixed reused list), so this is a plain,
 * reusable renderer — each onboarding step page supplies its own exact
 * `items` array rather than this component guessing generic wording.
 */
import { motion } from 'motion/react';
import { CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react';

// motion.dev, direct user request (2026-09-22) — items stagger in rather
// than appearing all at once, matching the same fadeUp+stagger shape used
// throughout the rest of the app.
const fadeUp = {
  hidden: { opacity: 0, x: -8 },
  visible: { opacity: 1, x: 0, transition: { duration: 0.25, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

export function OnboardingStepChecklist({ items }) {
  return (
    <motion.ul variants={staggerContainer} initial="hidden" animate="visible" className="space-y-2.5">
      {items.map(({ label, state }) => (
        <motion.li key={label} variants={fadeUp} className="flex items-center gap-2.5 text-sm">
          <ChecklistIcon state={state} />
          <span className={state === 'pending' ? 'text-muted-foreground' : 'font-medium text-foreground'}>{label}</span>
        </motion.li>
      ))}
    </motion.ul>
  );
}

function ChecklistIcon({ state }) {
  if (state === 'done') return <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />;
  if (state === 'current') return <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden="true" />;
  if (state === 'error') return <XCircle className="size-4 shrink-0 text-destructive" aria-hidden="true" />;
  return <Circle className="size-4 shrink-0 text-muted-foreground/40" aria-hidden="true" />;
}
