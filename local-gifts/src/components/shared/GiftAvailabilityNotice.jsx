'use client';

/**
 * Review #10 - the consumer-facing availability states for a Gift someone
 * already owns / has given:
 *   LIVE              -> nothing shown
 *   STOPPED_FOR_SALE  -> reassurance only: no new sales, this voucher still works
 *   NOT_REDEEMABLE    -> cannot be redeemed; points to support with the Gift id
 * Admin sets the state on the Gift and on the business; the worse one wins.
 */
import Link from 'next/link';
import { LifeBuoy, Info } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

const SUPPORT_EMAIL = 'support@localgifts.nl';
const RANK = { live: 0, stopped_for_sale: 1, not_redeemable: 2 };

export function worstAvailability(...states) {
  return states.filter(Boolean).reduce((worst, s) => ((RANK[s] ?? 0) > (RANK[worst] ?? 0) ? s : worst), 'live');
}

export function GiftAvailabilityNotice({ data }) {
  const { t } = useLocalization();
  const state = worstAvailability(data?.gift?.availability_state, data?.location?.availability_state);
  if (state === 'live') return null;

  const base = 'space-y-3 rounded-2xl p-4 text-sm';
  if (state === 'stopped_for_sale') {
    return (
      <div role="note" data-testid="availability-stopped" className={`${base} bg-amber-50 ring-1 ring-amber-200`}>
        <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{t('availability.badge_stopped', 'No longer for sale')}</span>
        <div className="flex gap-3">
          <Info className="mt-0.5 size-5 shrink-0 text-amber-700" aria-hidden="true" />
          <p>{t('availability.stopped_for_sale', 'This Gift is no longer sold, but your Gift stays valid and can be redeemed as normal.')}</p>
        </div>
      </div>
    );
  }

  return (
    <div role="alert" data-testid="availability-not-redeemable" className={`${base} bg-destructive/5 ring-1 ring-destructive/20`}>
      <span className="inline-flex rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-semibold text-destructive">{t('availability.badge_not_redeemable', 'No longer redeemable')}</span>
      <div className="flex gap-3">
        <LifeBuoy className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
        <p>{t('availability.not_redeemable', 'This Gift can no longer be redeemed at the original business. We will help you find a suitable solution.')}</p>
      </div>
      <Link href={`/my-gifts/${data?.id}/resolution`} data-testid="availability-view-solution" className="block rounded-full bg-primary py-2.5 text-center font-bold text-primary-foreground">
        {t('availability.view_solution', 'View solution')}
      </Link>
      <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Problem with Gift ${data?.gift_id_public || data?.id || ''}`)}`} className="block text-center text-xs font-medium text-primary">
        {t('availability.contact_support', 'Problem with this Gift? Contact support')}
      </a>
    </div>
  );
}
