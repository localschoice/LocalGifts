'use client';

/**
 * more.billing (spec §3) — Plan & billing. Shows the real subscription
 * (API_DOCS_LG.md §18) and invoice history; Cancel and "Choose a plan"
 * (activation.plan) both call the real endpoints.
 *
 * ⚠️ Owner-only for select-plan/cancel, added after a direct user report:
 * these actions had NO role check at all, backend or frontend — any team
 * member could cancel the business's paid subscription. Fixed on the
 * backend (`controllers/business.subscription.controller.js`, inline
 * `role !== 'owner'` check, same pattern `business.payouts.controller.js`
 * already used for editing bank details) and mirrored here: viewing stays
 * open to any authenticated role (matches the backend's own unrestricted
 * GET), but Cancel/Choose-a-plan/Resubscribe are hidden for a non-Owner,
 * replaced with an explanatory line — same "explain why, don't just fail
 * silently" posture as every other Owner-only action in this app.
 */
import { useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSession } from '@/hooks/useSession';
import { useSubscriptionQuery, useCancelSubscription, useInvoices } from '@/hooks/useSubscription';
import { LG_SUBSCRIPTION_PLANS, LG_SUBSCRIPTION_STATUS_LABEL } from '@/lib/constants/subscription';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

function money(cents) {
  return `€${(cents / 100).toFixed(2)}`;
}

const INVOICE_BADGE = { paid: 'success', pending: 'warning', failed: 'destructive' };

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

export default function BillingPage() {
  const { t } = useBusinessLocalization();
  const { data: session } = useSession();
  const { data: subscription, isLoading } = useSubscriptionQuery();
  const cancelSubscription = useCancelSubscription();
  const { data: invoicesData } = useInvoices({ page: 1, limit: 20 });
  const [error, setError] = useState(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const isOwner = session?.role === 'owner';

  async function cancel() {
    setError(null);
    try {
      await cancelSubscription.mutateAsync();
      setConfirmingCancel(false);
    } catch (err) {
      setError(err.response?.data?.message || t('settings.billing.cancelError', 'Could not cancel. Please try again.'));
    }
  }

  if (isLoading) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('settings.billing.title', 'Plan & billing')} backHref="/business/more" />
        <FormSkeleton fields={2} />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('settings.billing.title', 'Plan & billing')} backHref="/business/more" />

      <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-4 p-4">
        {!subscription ? (
          <motion.div variants={fadeUp} className="rounded-lg border border-border bg-card p-4 text-center">
            <p className="text-sm text-muted-foreground">{t('settings.billing.notSubscribed', "You haven't subscribed to Localgifts yet.")}</p>
            {isOwner ? (
              <Button render={<Link href="/business/activation/plan" />} nativeButton={false} className="mt-3">
                {t('settings.billing.choosePlan', 'Choose a plan')}
              </Button>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">{t('settings.billing.ownerOnlyChoosePlan', 'Only the business Owner can choose a plan.')}</p>
            )}
          </motion.div>
        ) : (
          <>
            <motion.div variants={fadeUp} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-navy">
                  {LG_SUBSCRIPTION_PLANS[subscription.plan_type]?.label ?? subscription.plan_type} {t('settings.billing.planSuffix', 'plan')}
                </p>
                <Badge variant={subscription.access_active ? 'success' : 'destructive'}>
                  {LG_SUBSCRIPTION_STATUS_LABEL[subscription.status] ?? subscription.status}
                </Badge>
              </div>
              <p className="mt-1 text-lg font-bold text-navy">{money(subscription.price_cents)}{t('settings.billing.perYear', '/yr')}</p>
              {subscription.current_period_end && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {subscription.status === 'cancelled' ? t('settings.billing.accessUntil', 'Access until') : t('settings.billing.renews', 'Renews')}{' '}
                  {new Date(subscription.current_period_end).toLocaleDateString()}
                </p>
              )}

              {subscription.access_active && subscription.status !== 'cancelled' && (
                <AnimatePresence mode="wait" initial={false}>
                  {!isOwner ? (
                    <motion.p key="owner-only" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-4 text-xs text-muted-foreground">
                      {t('settings.billing.ownerOnlyCancel', 'Only the business Owner can cancel the subscription.')}
                    </motion.p>
                  ) : confirmingCancel ? (
                    <motion.div
                      key="confirm"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                      className="mt-4 space-y-2"
                    >
                      <p className="text-xs text-muted-foreground">
                        {t('settings.billing.cancelNotice', "Billing stops immediately; you'll keep access until the period above ends.")}
                      </p>
                      <div className="flex gap-2">
                        <Button
                          variant="destructive"
                          disabled={cancelSubscription.isPending}
                          onClick={cancel}
                          className="flex-1"
                        >
                          {cancelSubscription.isPending ? t('settings.billing.cancelling', 'Cancelling…') : t('settings.billing.confirmCancel', 'Confirm cancel')}
                        </Button>
                        <Button variant="outline" onClick={() => setConfirmingCancel(false)} className="flex-1">
                          {t('settings.billing.keepPlan', 'Keep plan')}
                        </Button>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div key="cancel-btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                      <Button variant="outline" onClick={() => setConfirmingCancel(true)} className="mt-4 w-full">
                        {t('settings.billing.cancelSubscription', 'Cancel subscription')}
                      </Button>
                    </motion.div>
                  )}
                </AnimatePresence>
              )}

              {(subscription.status === 'cancelled' || subscription.status === 'expired') && (
                isOwner ? (
                  <Button render={<Link href="/business/activation/plan" />} nativeButton={false} className="mt-4 w-full">
                    {t('settings.billing.resubscribe', 'Resubscribe')}
                  </Button>
                ) : (
                  <p className="mt-4 text-xs text-muted-foreground">{t('settings.billing.ownerOnlyResubscribe', 'Only the business Owner can resubscribe.')}</p>
                )
              )}
            </motion.div>

            <AnimatePresence>
              {error && (
                <motion.p
                  role="alert"
                  initial={{ opacity: 0, y: -6, height: 0 }}
                  animate={{ opacity: 1, y: 0, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>
          </>
        )}

        {invoicesData?.invoices?.length > 0 && (
          <motion.div variants={fadeUp}>
            <p className="mb-2 text-sm font-semibold text-navy">{t('settings.billing.billingHistory', 'Billing history')}</p>
            <ul className="space-y-2">
              {invoicesData.invoices.map((inv) => (
                <li
                  key={inv.id}
                  className="flex items-center justify-between rounded-lg border border-border bg-card p-3"
                >
                  <div>
                    <p className="text-sm font-medium text-navy">{money(inv.amount_cents)}</p>
                    <p className="text-xs text-muted-foreground">
                      {inv.paid_at ? new Date(inv.paid_at).toLocaleDateString() : new Date(inv.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge variant={INVOICE_BADGE[inv.status] ?? 'muted'}>{inv.status}</Badge>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </motion.div>
    </div>
  );
}
