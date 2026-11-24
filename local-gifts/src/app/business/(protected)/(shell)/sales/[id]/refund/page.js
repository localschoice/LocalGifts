'use client';

import { giftTitle } from '@/lib/giftTitle';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { Textarea } from '@/components/ui/textarea';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useSaleDetail, useRefundSale } from '@/hooks/useSales';
import { describeSalesActionError } from '@/lib/errors';
import { money } from '@/lib/constants/sales';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

/**
 * sales.refund (TASK 13, calling TASK 7's real endpoint — API_DOCS_LG.md
 * §22). `reason` is mandatory there (a self-service refund needs a stated
 * justification), so this is a real confirmation form, not a one-click
 * button — matches the brief's explicit instruction.
 */
export default function RefundPage() {
  const { t, locale } = useBusinessLocalization();
  const { id } = useParams();
  const router = useRouter();
  const { locationId } = useCurrentLocation();
  const { data: sale, isLoading, error } = useSaleDetail(locationId, id);
  const refundSale = useRefundSale(locationId);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState(null);

  if (isLoading || !locationId) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('sales.refund.title', 'Refund sale')} backHref={`/business/sales/${id}`} />
        <FormSkeleton fields={2} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('sales.refund.title', 'Refund sale')} backHref={`/business/sales/${id}`} />
        <GateErrorNotice error={error} />
      </div>
    );
  }

  // W02: reached by URL for a Gift that cannot be refunded: say so instead of offering a form that only fails.
  if (sale && !sale.actions?.can_refund) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('sales.refund.title', 'Refund sale')} backHref={`/business/sales/${id}`} />
        <div className="flex flex-col items-center gap-3 p-6 text-center">
          <p className="text-sm text-muted-foreground">{t('sales.detail.actionUnavailable', 'This action is not available for this Gift.')}</p>
          <Button variant="outline" render={<Link href={`/business/sales/${id}`} />} nativeButton={false}>{t('sales.detail.backToSale', 'Back to this sale')}</Button>
        </div>
      </div>
    );
  }

  const trimmedReason = reason.trim();

  async function submit(e) {
    e.preventDefault();
    setActionError(null);
    if (!trimmedReason) {
      setActionError(t('sales.refund.reasonRequired', 'Please enter a reason for this refund.'));
      return;
    }
    try {
      await refundSale.mutateAsync({ instanceId: id, reason: trimmedReason });
      router.push(`/business/sales/${id}`);
    } catch (err) {
      setActionError(describeSalesActionError(err, t));
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('sales.refund.title', 'Refund sale')} backHref={`/business/sales/${id}`} />

      <motion.form
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        onSubmit={submit}
        className="flex flex-1 flex-col p-4"
      >
        <div className="rounded-lg border border-border bg-card p-3">
          <p className="text-sm font-semibold text-navy">{giftTitle(sale?.gift, locale)}</p>
          <p className="mt-0.5 text-lg font-bold text-navy">{money(sale?.price_paid_cents, locale)}</p>
        </div>

        <p className="mt-4 text-xs text-muted-foreground">{t('sales.refund.notice', 'This refunds the full amount via the original payment method. This cannot be undone.')}</p>

        <div className="mt-4 space-y-1.5">
          <label htmlFor="reason" className="text-xs font-medium text-navy">
            {t('sales.refund.reasonLabel', 'Reason for refund')}
          </label>
          <Textarea
            id="reason"
            placeholder={t('sales.refund.reasonPlaceholder', 'e.g. Customer requested cancellation')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        <AnimatePresence>
          {actionError && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, y: -6, height: 0 }}
              animate={{ opacity: 1, y: 0, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {actionError}
            </motion.p>
          )}
        </AnimatePresence>

        <div className="mt-auto pt-6">
          <Button type="submit" variant="destructive" disabled={refundSale.isPending || !trimmedReason} className="h-auto min-h-10 w-full whitespace-normal py-2">
            {refundSale.isPending ? t('sales.refund.processing', 'Processing refund…') : t('sales.refund.confirm', 'Confirm refund')}
          </Button>
        </div>
      </motion.form>
    </div>
  );
}
