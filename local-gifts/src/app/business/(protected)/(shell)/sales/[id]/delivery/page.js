'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

/**
 * Old "Fix delivery" page (spec §7.2, TASK 13), no longer linked since Refund & Resend (26 Nov 2026). Client answer 11 (30 Nov 2026):
 * a business may only resend to the original recipient through the original channel, and recipient details are corrected by LocalGifts
 * Admin. The server refuses a changed address from a business (BACKEND services/business.lg.sales.service.js), so this address form is gone:
 * an old bookmark lands on Sale Detail, where "Resend Gift" lives.
 */
export default function DeliveryCorrectionPage() {
  const { t } = useBusinessLocalization();
  const { id } = useParams();
  const router = useRouter();

  useEffect(() => {
    router.replace(`/business/sales/${id}`);
  }, [id, router]);

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('sales.delivery.title', 'Fix delivery')} backHref={`/business/sales/${id}`} />
      <FormSkeleton fields={2} />
    </div>
  );
}
