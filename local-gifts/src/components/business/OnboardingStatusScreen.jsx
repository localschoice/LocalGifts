'use client';

/**
 * Onboarding Journey UX Refresh (2026-09-17) — the content rendered inside
 * the forced sequential onboarding wizard's own dedicated routes
 * (`/business/onboarding/review` for in_review/changes_required/rejected,
 * `/business/onboarding/activate` for approved_awaiting_payment/
 * paid_awaiting_activation — see AuthGuard.jsx for the real routing/gating
 * that gets a business here in the first place). By the time any of these
 * statuses is reached, Business details + First Gift are ALREADY known
 * complete (AuthGuard only ever lets a `draft`/`changes_required` business
 * reach this far once both are done — see `resolveOnboardingStep`), so the
 * tracker/checklist below always render both as done.
 *
 * Real correction, same day: this used to be a full-block OVERLAY rendered
 * by AuthGuard on top of whatever route the merchant happened to be on —
 * not a real navigable page, and `draft`/`changes_required` never reached
 * it at all (they got a dashboard + banner instead, per the 2026-09-07 fix
 * — see AuthGuard.jsx's OLD doc comment, now superseded). The project
 * owner's own review made clear this needed to be a real forced, linear
 * wizard instead — this component is now mounted from two real routes,
 * and `changes_required` is handled here directly (there is no more
 * separate banner-plus-dashboard state for it).
 */
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, CheckCircle2, Gift, AlertTriangle, Mail, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { resolveOnboardingStep } from './OnboardingProgressTracker';
import { OnboardingHeader } from './OnboardingHeader';
import { LaunchPartnerPayment } from './LaunchPartnerPayment';
import { OnboardingStepChecklist } from './OnboardingStepChecklist';
import { OnboardingGiftSummary, OnboardingSupportLine } from './OnboardingGiftSummary';
import { StorePreviewCta } from './StorePreviewCta';
import { MollieConnectCard } from './MollieConnectCard';
import { useSubmitOnboarding } from '@/hooks/useSubmitOnboarding';
import { resolveGiftStepTarget } from '@/lib/auth/onboardingRoute';
import { useSubscriptionQuery } from '@/hooks/useSubscription';
import { LG_SUBSCRIPTION_PLANS } from '@/lib/constants/subscription';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// Per-status copy — relocated to `onboarding.status.*` dictionary keys
// (`src/lib/i18n/business/onboarding.js`), exact same en/nl wording as the
// STATUS_COPY object this replaces. `valueProps` icons stay defined here
// (icons aren't translatable content) paired with their own dictionary key.
// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

export function OnboardingStatusScreen({ businessCheck }) {
  const { onboarding_status: status, changes_requested_note: note, onboarding_readiness: readiness, onboarding_gift: gift } = businessCheck;
  // Switched to the real `useBusinessLocalization()` hook (preferred per
  // this task's own instructions) instead of the `businessCheck.
  // notification_locale`-driven `copyFor`/`cl` ternary helpers this
  // component used to build its own copy with — `partners.locale` (the
  // same cached `['business-session']` query the hook already reads) is
  // the one authoritative locale source everywhere else in the dashboard.
  const { t } = useBusinessLocalization();
  // `draft`/`changes_required` only ever reach this component once
  // BOTH business + first-Gift are already complete (onboardingRoute.js's
  // own resolver only sends them here once both readiness flags are
  // true) — hardcoding true/true here is correct, not a guess.
  const { current, completed, variant } = resolveOnboardingStep({
    status,
    businessComplete: true,
    giftComplete: true,
    payoutComplete: readiness?.payout_complete ?? false,
    payoutRejected: readiness?.payout_verification_status === 'rejected',
  });
  // Where the "Update Gift details" button below goes — computed once
  // here so the `?cleanup=1` marker logic isn't duplicated inline in JSX.
  const giftTarget = resolveGiftStepTarget(readiness);
  // Direct user report ("I am not able to go to prev step") — only
  // `draft`/`changes_required` genuinely allow revisiting Business/First
  // Gift per `resolveOnboardingTarget`'s own back-navigation rule;
  // `in_review`/`rejected`/`approved_awaiting_payment`/
  // `paid_awaiting_activation` do NOT (those pages are fully locked once
  // submitted), so the tracker stays non-clickable there — a link that
  // just bounces back would be worse than no link at all.
  const canGoBack = status === 'draft' || status === 'changes_required';
  const stepHref = canGoBack
    ? (step) => (step === 'business' ? '/business/more/profile' : step === 'first_gift' ? giftTarget : null)
    : undefined;

  // Onboarding Journey UX Refresh (2026-09-17) — `submit`'s own
  // `location_incomplete`/`gift_incomplete`/etc. failures should be rare
  // here now (the forced wizard already only lets a business reach this
  // screen once the server-verified readiness flags are both true), but
  // not impossible — e.g. a race where the merchant edits their Gift back
  // into an incomplete state in another tab between the readiness check
  // and clicking Submit. Surfaced plainly rather than silently swallowed.
  const { submit, submitting, error: submitError } = useSubmitOnboarding();

  // Client decision (2026-11-06): €99 excl. VAT for all businesses, including
  // one resubscribing after a lapse. The row is still fetched for this status
  // because the offer screen needs to know whether one already exists.
  const { data: subscription } = useSubscriptionQuery({ enabled: status === 'approved_awaiting_payment' });
  const applicablePlan = status === 'approved_awaiting_payment'
    ? LG_SUBSCRIPTION_PLANS.day_one
    : null;
  // Review #44 - the approved-payment page is the full Launch Partner layout (no card around it); every other status keeps its card.
  const launchLayout = status === 'approved_awaiting_payment';

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col items-center bg-gradient-to-b from-accent/50 to-background overflow-x-clip">
      {/* Direct user reports: (1) "when i scroll the progress bar also
          scrolled it should always stick to the top" — this used to live
          INSIDE the `overflow-hidden` card below, which clips/breaks
          `position: sticky` for a descendant. (2) "all of the sudden i
          start seeing logo and the progress bar get smaller" — this used
          to be its OWN, differently-sized header (bigger logo, gradient
          background, `max-w-lg`) from AuthGuard's separate compact one
          used on the Business/Gift steps (`max-w-2xl`, no logo) — a real,
          jarring size jump moving between screens in the SAME journey,
          not a deliberate design choice. Both fixed together by using the
          one shared `OnboardingHeader` every onboarding screen now uses
          identically, sitting above (not inside) the card so it stays
          pinned regardless of how long the card's own content gets. */}
      <OnboardingHeader current={current} completed={completed} variant={variant} getStepHref={stepHref} />
      <div className={`w-full flex-1 px-4 py-6 sm:py-8 pb-[max(2rem,calc(1rem+env(safe-area-inset-bottom)))] ${launchLayout ? 'max-w-xl' : 'max-w-lg'}`}>
        {/* motion.dev, direct user request — the card itself now arrives
            with a real entrance instead of appearing cold. */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className={launchLayout ? 'w-full' : 'w-full overflow-hidden rounded-3xl bg-background shadow-lg ring-1 ring-black/5'}
        >
        {/* Direct user request ("reduce the container padding top and
            bottom its too much") — was `py-10`, shared by every status
            branch below (draft/in_review/changes_required/approved/
            rejected/paid_awaiting_activation all render inside this one
            wrapper), so this tightens the card for all of them, not just
            whichever one was on screen at the time. */}
        <div className={`flex w-full flex-col justify-center gap-6 ${launchLayout ? '' : 'px-4 py-6 sm:px-6 sm:py-7'}`}>
          {/* motion.dev, direct user request — a status change (e.g.
              changes_required → approved_awaiting_payment after resolving
              feedback, or draft → in_review after submitting) now
              crossfades between the two screens' content instead of
              snapping. Keyed by `status` so AnimatePresence treats each as
              a distinct view; only one branch below is ever actually true
              at once, so this wrapper always has exactly one real child. */}
          <AnimatePresence mode="wait">
          <motion.div
            key={status}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="flex w-full flex-col gap-6"
          >
          {status === 'draft' && (
            // Mockup screen 4 ("Submit for review") — both real
            // requirements are already met (see the comment above), just
            // waiting on the merchant's one deliberate action.
            <>
              <StatusMessage
                icon={<Gift className="size-8 text-primary" aria-hidden="true" />}
                title={t('onboarding.status.draft.title', 'Almost there!')}
                body={t('onboarding.status.draft.body', 'Review your business details and first Gift, then submit them together.')}
              />
              {/* Direct user request ("the main cta button should take
                  entire space so it look big and reduce the curve a bit
                  more" — then, on seeing the still-narrow default height,
                  "a bit tall too its too narrow") — was `mx-auto w-fit`
                  (a narrow, centered pill at the Button component's own
                  default `h-8`). Now full-width, `h-12` (the SAME height
                  the Business-details step's own big "Save and continue"
                  CTA already uses — an established convention for this
                  onboarding flow's primary action, not a new size
                  invented here), and the tighter `rounded-md` this
                  project already settled on for the Rejected screen's own
                  Contact Support button rather than the Button
                  component's default `rounded-lg`. */}
              <StorePreviewCta />
              <Button className="h-12 w-full rounded-md font-bold" disabled={submitting} onClick={submit}>
                {submitting ? t('w05.common.sending', 'Sending…') : t('w05.preview.submit', 'Submit for review')}
              </Button>
              <p className="text-center text-xs text-muted-foreground">{t('w05.preview.joint_submission', 'Your business and first Gift will be submitted together.')}</p>
              {submitError && <SubmitErrorNotice error={submitError} />}
            </>
          )}
          {status === 'in_review' && (
            // W05 S08. The summary's View Gift keeps the preview available after submission.
            <>
              <StageHeading title={t('w05.review.title', 'Your registration has been submitted')} body={t('w05.review.intro', 'We are reviewing your business and first Gift. We will let you know when the review is complete.')} />
              <OnboardingGiftSummary gift={gift} status="in_review" />
              <StorePreviewCta />
              <div>
                <h2 className="text-lg font-bold text-navy">{t('w05.review.next_title', 'What happens next?')}</h2>
                <ul className="mt-2 divide-y divide-border">
                  {[
                    [Search, t('w05.review.check_title', 'We check your registration'), t('w05.review.check_body', 'Your business details and your first Gift.')],
                    [Mail, t('w05.review.email_title', 'We will email you'), t('w05.review.email_body', 'As soon as the review is complete.')],
                    [CheckCircle2, t('w05.review.approved_title', 'Continue after approval'), t('w05.review.approved_body', 'Then set up your payouts.')],
                  ].map(([Icon, title, body]) => (
                    <li key={title} className="flex items-start gap-3 py-3">
                      <Icon className="mt-0.5 size-5 shrink-0 text-navy" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-navy">{title}</p>
                        <p className="text-xs text-muted-foreground">{body}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-xs text-muted-foreground">{t('w05.review.preview_note', 'Your Gift preview remains available.')}</p>
            </>
          )}

          {status === 'changes_required' && (
            // Direct user request ("refresh the look... it should be more
            // compact") — this state stacks the most content of any
            // screen here (message, the note itself, two action links, the
            // resubmit button), and reused the same spacious `gap-6`/
            // size-16 treatment every other, sparser screen uses. Given
            // its own tighter `gap-3` wrapper (overriding the parent's
            // gap-6 for just this block) and smaller icon/buttons — same
            // content, same real actions, less scrolling to see all of it.
            <div className="flex w-full flex-col items-center gap-3">
              <div className="flex flex-col items-center gap-2 text-center">
                <div className="flex size-11 items-center justify-center rounded-full bg-accent">
                  <AlertTriangle className="size-5 text-amber-500" aria-hidden="true" />
                </div>
                <h1 className="text-lg font-bold text-navy">{t('w05.review_changes.title', 'Update your registration')}</h1>
                <p className="text-sm text-muted-foreground">{t('w05.review_changes.body', 'Your business or first Gift needs a few changes. Review our feedback and resubmit your registration.')}</p>
              </div>
              {note && <p className="w-full text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('w05.review_changes.feedback_label', 'Our feedback')}</p>}
              {note && (
                <motion.ul variants={staggerContainer} initial="hidden" animate="visible" className="w-full space-y-1.5">
                  {note.split(/\n+/).filter(Boolean).map((line, i) => (
                    <motion.li key={i} variants={fadeUp} className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-left text-xs text-foreground">
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                      <span>{line.trim()}</span>
                    </motion.li>
                  ))}
                </motion.ul>
              )}
              {/* Direct user report ("the review should have button update
                  business details or update gift details so it can go
                  directly to that step") — the admin's note is free text
                  (no structured "which one" flag exists in this schema —
                  see this file's own `note.split` comment above), so both
                  links are shown; the merchant reads the note and picks
                  the relevant one rather than guessing from a single
                  generic "Update and resubmit." Gift target reuses the
                  SAME `resolveGiftStepTarget` AuthGuard's own routing
                  uses — the existing Gift's real "Edit" flow when exactly
                  one exists, the Gifts LIST when duplicates need cleanup
                  (real bug fix, found live: this used to only know "one
                  Gift" or "none," and defaulted a 2+-duplicates case to a
                  BLANK create form, creating yet another one), never a
                  blank form otherwise. Side-by-side (not stacked) now —
                  two equally-important shortcuts, not a primary/secondary
                  pair, and this halves the vertical space they take. */}
              <OnboardingGiftSummary gift={gift} status="changes_required" />
              <StorePreviewCta />
              <div className="grid w-full grid-cols-2 gap-2">
                <Button size="sm" variant="outline" render={<Link href="/business/more/profile" />} nativeButton={false}>
                  {t('onboarding.status.updateBusiness', 'Update business')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  render={
                    <Link
                      // `?cleanup=1` — the ONLY thing that marks this as a
                      // deliberate click, not a neutral pass-through
                      // landing (see `resolveOnboardingTarget`'s own doc
                      // comment on why pathname alone can't tell them
                      // apart). Only meaningful when the target IS the
                      // bare list (duplicates exist); harmless no-op query
                      // string otherwise.
                      href={
                        giftTarget === '/business/gifts' ? `${giftTarget}?cleanup=1` : giftTarget
                      }
                    />
                  }
                  nativeButton={false}
                >
                  {t('onboarding.status.updateGift', 'Update Gift')}
                </Button>
              </div>
              {/* Same full-width/h-12/rounded-md treatment as the `draft`
                  CTA above — same direct user request, same button. */}
              <Button className="h-12 w-full rounded-md font-bold" disabled={submitting} onClick={submit}>
                {submitting ? t('w05.common.sending', 'Sending…') : t('w05.review_changes.resubmit', 'Resubmit for review')}
              </Button>
              {submitError && <SubmitErrorNotice error={submitError} />}
            </div>
          )}

          {status === 'approved_awaiting_payment' && (
            <>
              <LaunchPartnerPayment
                priceCents={applicablePlan.priceCents}
                isLaunch={subscription == null}
                payoutComplete={!!readiness?.payout_complete}
                gift={gift}
              />
            </>
          )}

          {status === 'paid_awaiting_activation' && (
            // W05 S11. Reached only from the server's `paid_awaiting_activation`, which only the verified Mollie webhook sets, never a
            // redirect parameter. §9's locked rule: no payment CTA and no "You're live" in this state.
            <>
              <StatusBanner>{t('w05.activation.banner', 'Payment received')}</StatusBanner>
              <StageHeading title={t('w05.activation.title', 'Your payment has been received')} body={t('w05.activation.intro', 'We are completing your registration. We will let you know as soon as your business page is live.')} />
              <OnboardingGiftSummary gift={gift} status="approved" />
              <MollieConnectCard />
              <StorePreviewCta />
              <div className="rounded-2xl border border-border p-4">
                <h2 className="mb-3 text-lg font-bold text-navy">{t('w05.activation.status', 'Activation pending')}</h2>
                <OnboardingStepChecklist
                  items={[
                    { label: t('w05.activation.check_approved', 'Your business and first Gift have been approved'), state: 'done' },
                    { label: t('w05.activation.check_paid', 'Your annual subscription has been paid'), state: 'done' },
                    { label: t('w05.activation.check_pending', 'We will confirm when your page is live'), state: 'current' },
                  ]}
                />
              </div>
              <p className="text-sm text-muted-foreground">{t('w05.activation.not_live', 'Your page is not live yet.')}<br />{t('w05.activation.no_action', 'You do not need to do anything right now.')}</p>
              <OnboardingSupportLine />
            </>
          )}

          {status === 'rejected' && (
            // W05: the actual Admin reason, and the one supported next action. `rejected` has no resubmit edge, so nothing here pretends
            // otherwise. The address is the one the project owner gave directly, see docs/KNOWN_ISSUES.md #19.
            <>
              <StageHeading title={t('w05.review_rejected.title', 'Your registration was not approved')} body={t('w05.review_rejected.body', 'Read the reason below. If you have a question, get in touch.')} />
              {note && (
                <div className="flex w-full items-start gap-2 rounded-lg bg-destructive/10 p-3 text-left text-sm text-destructive">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <p className="min-w-0 break-words whitespace-pre-line">{note}</p>
                </div>
              )}
              <OnboardingGiftSummary gift={gift} status="rejected" />
              <StorePreviewCta />
              <Button variant="outline" className="w-full rounded-md" render={<a href="mailto:support@localgifts.nl" />} nativeButton={false}>
                <Mail className="size-4" aria-hidden="true" />
                {t('w05.common.contact', 'Get in touch')}
              </Button>
            </>
          )}
          </motion.div>
          </AnimatePresence>
        </div>
        </motion.div>
      </div>
    </div>
  );
}

function SubmitErrorNotice({ error }) {
  const { t } = useBusinessLocalization();
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      role="alert"
      className="mx-auto w-full max-w-xs space-y-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-center shadow-inner"
    >
      <p className="text-xs font-medium text-destructive">{error.message}</p>
      {error.href && (
        <Button size="sm" variant="outline" render={<Link href={error.href} />} nativeButton={false} className="w-full border-destructive/30 bg-background/50 text-destructive hover:bg-destructive/20">
          {t('onboarding.status.goFixIt', 'Go fix it')}
        </Button>
      )}
    </motion.div>
  );
}

function StageHeading({ title, body }) {
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-extrabold leading-tight text-navy">{title}</h1>
      <p className="text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

function StatusBanner({ children }) {
  return (
    <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800">
      <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  );
}

function StatusMessage({ icon, title, body, footnote }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 20 }}
        className="flex size-16 items-center justify-center rounded-full bg-accent"
      >
        {icon}
      </motion.div>
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="max-w-xs text-sm text-muted-foreground">{body}</p>
      {footnote && <p className="max-w-xs text-sm text-muted-foreground italic">{footnote}</p>}
    </div>
  );
}
