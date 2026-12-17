'use client';

/**
 * activation/payout-details — the one real "Payout details" step page.
 *
 * Critical Blocker #2 ("Bank/payout details are missing from Business
 * Onboarding") — RE-REVERTED, 2026-09-28: payout is asked for AFTER
 * Business + first Gift are already approved by admin (the client's own
 * confirmed required order), not before submission. This page is reached
 * from exactly one real gate now — `onboardingRoute.js`'s
 * `approved_awaiting_payment`/`paid_awaiting_activation` branch — whenever
 * payout is missing OR an admin has rejected it (a real "ask for changes"
 * feature, `PayoutDetailsSection` on the admin onboarding review page).
 *
 * The actual form (fields, IBAN validation, verification badge, the
 * rejection-note banner) lives in the shared `PayoutDetailsForm` component
 * (`components/business/`), reused as-is by the Settings page's own edit
 * modal — one real implementation, not two drifting copies.
 */
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { CalendarDays, CheckCircle2 } from 'lucide-react';
import { OnboardingGiftSummary, OnboardingSupportLine } from '@/components/business/OnboardingGiftSummary';
import { OnboardingHeader } from '@/components/business/OnboardingHeader';
import { StorePreviewCta } from '@/components/business/StorePreviewCta';
import { resolveOnboardingStep } from '@/components/business/OnboardingProgressTracker';
import { PayoutDetailsForm } from '@/components/business/PayoutDetailsForm';
import { usePayoutDetails } from '@/hooks/usePayouts';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' } },
};

export default function OnboardingPayoutDetailsPage() {
  const router = useRouter();
  const { data: businessSession } = useBusinessSession();
  const { data: payoutData } = usePayoutDetails();
  const { t } = useBusinessLocalization();

  const isComplete = Boolean(payoutData?.details?.account_holder_name && payoutData?.details?.iban);
  const status = businessSession?.onboarding_status;

  const { current, completed, variant } = resolveOnboardingStep({
    status: status ?? 'approved_awaiting_payment',
    businessComplete: true,
    giftComplete: true,
    // Client feedback (17 Dec 2026): the tracker shows the real stage, the same server flags every other onboarding screen uses.
    payoutComplete: businessSession?.onboarding_readiness?.payout_complete ?? isComplete,
    payoutRejected: (businessSession?.onboarding_readiness?.payout_verification_status ?? payoutData?.verification_status) === 'rejected',
  });

  // Real, direct user-found bug: this used to send EVERY non-draft status
  // straight to Plan payment, including `paid_awaiting_activation` — a
  // business whose payout gets rejected AFTER they've already paid (a real
  // case: admin can "Request changes" on payout from either status) got
  // sent right back to "choose a plan" and asked to pay AGAIN, even though
  // a real, active subscription already existed. Now routes each real
  // status to its own correct next screen: still-unpaid → Plan payment;
  // already-paid → straight back to the real "waiting to go live" screen,
  // no re-payment involved.
  const handleSuccess = () => {
    if (status === 'paid_awaiting_activation') {
      router.push('/business/onboarding/activate');
    } else {
      router.push('/business/activation/plan');
    }
  };

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col items-center bg-gradient-to-b from-accent/50 to-background pb-[max(3rem,calc(2rem+env(safe-area-inset-bottom)))] overflow-x-clip">
      <OnboardingHeader current={current} completed={completed} variant={variant} />

      <div className="w-full max-w-lg flex-1 px-4 py-6 sm:py-8">
        <motion.div
          initial="hidden"
          animate="visible"
          variants={fadeUp}
          className="w-full overflow-hidden rounded-3xl bg-background shadow-lg ring-1 ring-black/5"
        >
          <div className="flex w-full flex-col justify-center gap-6 px-4 py-6 sm:px-6 sm:py-7">
            {/* W05 S09. Account holder and bank name stay in the form below: they are what the actual verification flow (Admin payout
                check, readiness, Confirm Go Live guard 7) requires, even though the reference image shows only IBAN. */}
            <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              {t('w05.payout.approved', 'Your business and first Gift have been approved')}
            </p>
            <div className="space-y-2">
              <h1 className="text-2xl font-extrabold leading-tight text-navy">{t('w05.payout.title', 'Set up your payouts')}</h1>
              <p className="text-sm text-muted-foreground">{t('w05.payout.intro', 'Receive proceeds from sold Gifts in your business bank account.')}</p>
            </div>
            <OnboardingGiftSummary gift={businessSession?.onboarding_gift} status="approved" />
            {/* `overlay`: this page's form holds unsaved bank details that a route change would lose. */}
            <StorePreviewCta overlay />
            <div>
              <h2 className="text-lg font-bold text-navy">{t('w05.payout.details_title', 'Payout details')}</h2>
              <p className="text-sm text-muted-foreground">{t('w05.payout.details_help', 'Your sales proceeds will be paid into this account.')}</p>
            </div>
            <PayoutDetailsForm
              showHeading={false}
              onSuccess={handleSuccess}
              submitLabel={t('w05.payout.submit', 'Save and continue')}
              submittingLabel={t('w05.common.saving', 'Saving…')}
              beforeSubmit={(
                <div className="flex items-start gap-3 rounded-xl bg-muted/50 p-4">
                  <CalendarDays className="mt-0.5 size-5 shrink-0 text-navy" aria-hidden="true" />
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold text-navy">{t('w05.payout.after_sale', 'Get paid after the sale')}</p>
                    <p className="text-muted-foreground">{t('w05.payout.schedule', 'Paid directly through Mollie, according to the payout settings of your Mollie account.')}</p>
                    <p className="text-muted-foreground">{t('w05.payout.no_wait', 'No need to wait for redemption.')}</p>
                  </div>
                </div>
              )}
            />
            <OnboardingSupportLine />
          </div>
        </motion.div>
      </div>
    </div>
  );
}
