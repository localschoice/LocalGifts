'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { Input } from '@/components/ui/input';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useSaleDetail, useCorrectDelivery } from '@/hooks/useSales';
import { describeSalesActionError } from '@/lib/errors';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

/**
 * sales.delivery (spec §7.2, TASK 13). Per rule 38, only the recipient
 * EMAIL is correctable here — nothing else on the sale is editable from
 * this screen. Leaving the field blank submits a plain resend to the
 * existing address (backend: `salesApi.correctDelivery(locationId, id,
 * undefined)` -> body `{}`), matching BACKEND/services/
 * lg.delivery.service.js:correctDelivery's own omitted-vs-provided
 * distinction.
 */
export default function DeliveryCorrectionPage() {
  const { t } = useBusinessLocalization();
  const { id } = useParams();
  const router = useRouter();
  const { locationId } = useCurrentLocation();
  const { data: sale, isLoading, error } = useSaleDetail(locationId, id);
  const correctDelivery = useCorrectDelivery(locationId);
  const [email, setEmail] = useState('');
  const [actionError, setActionError] = useState(null);

  if (isLoading || !locationId) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('sales.delivery.title', 'Fix delivery')} backHref={`/business/sales/${id}`} />
        <FormSkeleton fields={2} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('sales.delivery.title', 'Fix delivery')} backHref={`/business/sales/${id}`} />
        <GateErrorNotice error={error} />
      </div>
    );
  }

  // W02: reached by URL for a Gift that cannot be sent again: say so instead of offering a form that only fails.
  if (sale && !sale.actions?.can_resend) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('sales.delivery.title', 'Fix delivery')} backHref={`/business/sales/${id}`} />
        <div className="flex flex-col items-center gap-3 p-6 text-center">
          <p className="text-sm text-muted-foreground">{t('sales.detail.actionUnavailable', 'This action is not available for this Gift.')}</p>
          <Button variant="outline" render={<Link href={`/business/sales/${id}`} />} nativeButton={false}>{t('sales.detail.backToSale', 'Back to this sale')}</Button>
        </div>
      </div>
    );
  }

  async function submit(e) {
    e.preventDefault();
    setActionError(null);
    const trimmed = email.trim();
    try {
      await correctDelivery.mutateAsync({ instanceId: id, recipientEmail: trimmed || undefined });
      router.push(`/business/sales/${id}`);
    } catch (err) {
      setActionError(describeSalesActionError(err, t));
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('sales.delivery.title', 'Fix delivery')} backHref={`/business/sales/${id}`} />

      <motion.form
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        onSubmit={submit}
        className="flex flex-1 flex-col p-4"
      >
        <p className="text-sm text-muted-foreground">
          {t('sales.delivery.currentlySentTo', 'Currently sent to')} <span className="break-words font-medium text-navy">{sale?.recipient_email}</span>. {t('sales.delivery.instructions', 'Leave blank to resend to the same address, or enter a new one to correct it.')}
        </p>

        <div className="mt-4 space-y-1.5">
          <label htmlFor="recipientEmail" className="text-xs font-medium text-navy">
            {t('sales.delivery.newEmailLabel', 'New recipient email (optional)')}
          </label>
          <Input
            id="recipientEmail"
            type="email"
            placeholder={sale?.recipient_email}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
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
          <Button type="submit" disabled={correctDelivery.isPending} className="h-auto min-h-10 w-full whitespace-normal py-2">
            {correctDelivery.isPending
              ? t('sales.delivery.sending', 'Sending…')
              : email.trim()
                ? t('sales.delivery.correctAndResend', 'Correct & resend')
                : t('sales.delivery.resend', 'Resend delivery')}
          </Button>
        </div>
      </motion.form>
    </div>
  );
}
