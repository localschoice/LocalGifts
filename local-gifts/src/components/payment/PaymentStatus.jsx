'use client';

/**
 * Client doc "LG - Review" point 5 ("Build one universal Payment Status
 * system for all LocalGifts payments"). Before this, every paid flow had
 * its OWN hand-rolled result UI:
 *   - Gift checkout (`ThankYouScreen.jsx`) — 3 rendered branches, with
 *     FAILED/EXPIRED/CANCELLED all collapsed into one generic
 *     "Payment wasn't completed" view, and no PROCESSING/PENDING
 *     distinction or ALREADY_PAID state at all.
 *   - Business subscription payment (`activation/plan/page.js`) — a
 *     completely separate, differently-coded success/waiting UI, with NO
 *     visual state at all for a failed/expired/cancelled payment (it just
 *     silently fell back to the plan-selection form).
 *
 * This is the ONE reusable component the brief asks for: the `status` prop
 * (one of the 7 required states) determines the visual treatment — icon,
 * color, card chrome — and every other prop is supplied by the CALLER,
 * which owns the purchase context (what was bought, the contextual
 * message, where the primary/secondary actions go). This component never
 * calls a localization hook itself — the customer app and business app
 * use two different i18n providers (`useLocalization`/
 * `useBusinessLocalization`), so every string arrives here already
 * resolved by the caller; that's what keeps this component reusable by
 * both today, and by any future paid feature, without dragging in either
 * provider as a dependency.
 *
 * Layout follows the client-supplied mockup structure (one card: icon →
 * heading → message → optional item-context row → optional reference row
 * → primary CTA → secondary CTA/help link), reusing the same rounded-3xl
 * floating-icon-badge card chrome `ThankYouScreen.jsx` already established
 * (kept, not reinvented) rather than a pixel-for-pixel mockup clone — the
 * mockup's own bottom tab-bar/browser-chrome framing is mockup-tool
 * decoration, not real in-app UI, per this app's own existing, documented
 * "checkout stays a focused, nav-free flow" convention (ThankYouScreen.jsx
 * and PaymentScreen.jsx already both a full-screen flow with no bottom
 * nav) — the written spec's own enumerated list (status, item context,
 * amount/reference, message, primary/secondary CTA, destination after
 * success) is what's followed exactly; that list makes no mention of nav
 * chrome.
 */
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { Loader2, CheckCircle2, Clock, XCircle, CalendarX2, Ban } from 'lucide-react';

export const PAYMENT_STATUS = {
  PROCESSING: 'PROCESSING',
  SUCCESS: 'SUCCESS',
  PENDING: 'PENDING',
  FAILED: 'FAILED',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
  ALREADY_PAID: 'ALREADY_PAID',
};

// Icon + color treatment per status — the ONLY thing the `status` prop
// itself controls. Message/heading/actions are always caller-supplied.
const STATUS_VISUAL = {
  [PAYMENT_STATUS.PROCESSING]: { Icon: Loader2, spin: true, gradient: 'from-accent to-accent/70', iconColor: 'text-primary', shadow: 'shadow-primary/5' },
  [PAYMENT_STATUS.SUCCESS]: { Icon: CheckCircle2, gradient: 'from-green-400 to-emerald-500', iconColor: 'text-white', shadow: 'shadow-green-900/5' },
  [PAYMENT_STATUS.PENDING]: { Icon: Clock, gradient: 'from-amber-400 to-orange-500', iconColor: 'text-white', shadow: 'shadow-amber-900/5' },
  [PAYMENT_STATUS.FAILED]: { Icon: XCircle, gradient: 'from-red-400 to-red-500', iconColor: 'text-white', shadow: 'shadow-red-900/5' },
  [PAYMENT_STATUS.EXPIRED]: { Icon: CalendarX2, gradient: 'from-orange-400 to-amber-600', iconColor: 'text-white', shadow: 'shadow-orange-900/5' },
  [PAYMENT_STATUS.CANCELLED]: { Icon: Ban, gradient: 'from-slate-400 to-slate-500', iconColor: 'text-white', shadow: 'shadow-slate-900/5' },
  [PAYMENT_STATUS.ALREADY_PAID]: { Icon: CheckCircle2, gradient: 'from-green-400 to-emerald-500', iconColor: 'text-white', shadow: 'shadow-green-900/5' },
};

/**
 * @param {object} props
 * @param {keyof PAYMENT_STATUS} props.status
 * @param {string} props.heading - main status heading (context-specific copy, caller-supplied)
 * @param {string} [props.message] - supporting message below the heading
 * @param {{icon?: React.ReactNode, title: string, subtitle?: string, amount?: string}} [props.item] - purchase/item context row
 * @param {{label: string, value: string}} [props.reference] - e.g. Mollie payment reference
 * @param {{label: string, href?: string, onClick?: () => void, disabled?: boolean}} [props.primaryAction]
 * @param {{label: string, href?: string, onClick?: () => void}} [props.secondaryAction]
 * @param {React.ReactNode} [props.children] - extra context-specific content (e.g. a scheduled-delivery block)
 * @param {boolean} [props.fullHeight=true] - centers within a full `min-h-dvh` (the default — for a page where this component IS the whole page, e.g. ThankYouScreen). Pass `false` when nesting under an existing header/chrome (e.g. activation/plan/page.js's own PageHeader) so this centers within the REMAINING space (`flex-1` on a flex-column parent) instead of forcing a second full-viewport height below that chrome.
 */
// motion.dev, direct user request ("the switch between cards should be
// super smooth and animated... currently it moves between loading, pending
// and then successful but the transition is not smooth") — real gap:
// PROCESSING → PENDING → SUCCESS (etc.) are each a completely different
// `<PaymentStatus>` render from the CALLER's own conditional branches
// (different heading/message/actions), which React was swapping instantly,
// with no transition at all. Centralized here (not per call site) so every
// caller — Gift checkout, business subscription, any future paid feature —
// gets the same smooth cross-fade automatically, matching this whole
// component's own "one universal system" reason for existing.
const cardVariants = {
  initial: { opacity: 0, y: 14, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.35, ease: 'easeOut' } },
  exit: { opacity: 0, y: -10, scale: 0.98, transition: { duration: 0.2, ease: 'easeIn' } },
};

const iconVariants = {
  initial: { opacity: 0, scale: 0.4 },
  animate: { opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 420, damping: 20, delay: 0.05 } },
};

export function PaymentStatus({ status, heading, message, item, reference, primaryAction, secondaryAction, children, fullHeight = true }) {
  const visual = STATUS_VISUAL[status] ?? STATUS_VISUAL[PAYMENT_STATUS.PROCESSING];
  const { Icon, spin, gradient, iconColor, shadow } = visual;

  return (
    <div className={`mx-auto flex w-full max-w-lg flex-col items-center justify-center p-6 ${fullHeight ? 'min-h-dvh' : 'flex-1'}`}>
      {/* Real fix, direct user report ("should be centered on the y-axis")
          — this inner wrapper used to carry its own `flex-1`, which made
          IT (not the content) stretch to fill the outer container; since
          it only centered horizontally (`items-center`, no vertical
          `justify-center` of its own), the card+actions group sat pinned
          near the top of the viewport instead of truly centered. Dropping
          `flex-1` here lets the OUTER container's `justify-center` center
          this now content-sized group directly. */}
      <div className="w-full flex flex-col items-center">
        {/* `mode="wait"` — the OLD status card finishes its exit animation
            before the NEW one starts entering, rather than both cross-
            fading simultaneously (which would visually overlap two
            differently-colored icon badges mid-transition — a genuinely
            worse look for a status change like this, not just a stylistic
            default). `key={status}` is what makes AnimatePresence treat
            each status change as a real enter/exit, not just a prop update
            on the same element. */}
        <AnimatePresence mode="wait">
          <motion.div
            key={status}
            variants={cardVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`relative w-full rounded-3xl bg-white p-8 text-center shadow-xl ${shadow} ring-1 ring-border mt-12 mb-8`}
          >
            <motion.div
              variants={iconVariants}
              initial="initial"
              animate="animate"
              className={`absolute -top-10 left-1/2 flex h-20 w-20 -translate-x-1/2 items-center justify-center rounded-full bg-gradient-to-br ${gradient} shadow-lg ring-4 ring-white`}
            >
              <Icon className={`h-10 w-10 ${iconColor} ${spin ? 'animate-spin' : ''}`} aria-hidden="true" />
            </motion.div>

            <div className="mt-8 space-y-2" aria-live="polite">
              <h1 className="text-2xl font-extrabold tracking-tight text-foreground">{heading}</h1>
              {message && <p className="text-sm font-medium text-muted-foreground">{message}</p>}
            </div>

            {children}

            {item && (
              <div className="mt-6 flex items-center gap-3 rounded-2xl border bg-muted/10 p-3.5 text-left">
                {item.icon && <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent">{item.icon}</div>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{item.title}</p>
                  {item.subtitle && <p className="truncate text-xs text-muted-foreground">{item.subtitle}</p>}
                </div>
                {item.amount && <p className="shrink-0 text-sm font-bold text-foreground">{item.amount}</p>}
              </div>
            )}

            {reference && (
              <div className="mt-3 flex items-center justify-between rounded-xl border bg-muted/10 px-3 py-2.5 text-xs">
                <span className="text-muted-foreground">{reference.label}</span>
                <span className="font-mono font-medium">{reference.value}</span>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <AnimatePresence mode="wait">
          <motion.div
            key={status}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut', delay: 0.1 } }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            className="w-full space-y-3 pb-8"
          >
            {primaryAction && (
              <ActionButton {...primaryAction} primary />
            )}
            {secondaryAction && (
              <ActionButton {...secondaryAction} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function ActionButton({ label, href, onClick, disabled, primary, loading }) {
  const className = primary
    ? 'flex w-full h-12 items-center justify-center rounded-xl bg-primary text-base font-semibold text-primary-foreground shadow-md transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2'
    : 'flex w-full h-12 items-center justify-center rounded-xl text-center text-sm font-semibold text-muted-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

  if (href && !disabled) {
    return <Link href={href} className={className}>{label}</Link>;
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled || loading} aria-busy={loading || undefined} className={className}>
      {loading && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
      {label}
    </button>
  );
}
