'use client';

/**
 * Meer → Bestellingen (A4 · 01): all delivery orders of this location, with filters, opening the order detail. Built on the Home Delivery
 * requests (no second order store).
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { deliveryApi } from '@/services/api';
import { OrderSummaryCard } from '@/components/business/DeliveryRequests';
import { cn } from '@/lib/utils';

const FILTERS = ['open', 'history', 'all'];

export default function OrdersPage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const [filter, setFilter] = useState('open');
  const { data, isLoading, error } = useQuery({
    queryKey: ['delivery-requests', locationId, filter],
    queryFn: () => deliveryApi.listRequests(locationId, { filter }).then((r) => r.data),
    enabled: !!locationId,
    refetchInterval: 15000,
  });
  const orders = data?.requests ?? [];
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('orders.title', 'Bestellingen')} backHref="/business/more" />
      <div className="space-y-3 p-4">
        <div className="flex gap-2" role="tablist" aria-label={t('orders.title', 'Bestellingen')}>
          {FILTERS.map((f) => (
            <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={cn('min-h-10 rounded-full px-4 text-sm font-semibold', filter === f ? 'bg-navy text-white' : 'bg-muted text-navy')} data-testid={`orders-filter-${f}`}>
              {t(`orders.filter.${f}`, f)}
            </button>
          ))}
        </div>
        {(!locationId || isLoading) && <FormSkeleton fields={3} />}
        {error && <GateErrorNotice error={error} />}
        {!isLoading && !error && orders.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-12 text-center" data-testid="orders-empty">
            <Truck className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">{t('orders.empty', 'Geen bestellingen.')}</p>
          </div>
        )}
        <div className="space-y-2" data-testid="orders-list">
          {orders.map((r) => <OrderSummaryCard key={r.id} request={r} />)}
        </div>
      </div>
    </div>
  );
}
