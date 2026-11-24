'use client';

/** One delivery order (A4 · 03): timeline, details and the next valid action. Server truth refreshes every 10 s and after each action. */
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { deliveryApi } from '@/services/api';
import { OrderDetail } from '@/components/business/DeliveryRequests';

export default function OrderDetailPage() {
  const { id } = useParams();
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const qc = useQueryClient();
  const key = ['delivery-order', locationId, id];
  const { data, isLoading, error } = useQuery({
    queryKey: key,
    queryFn: () => deliveryApi.getRequest(locationId, id).then((r) => r.data),
    enabled: !!locationId && !!id,
    refetchInterval: 10000,
  });
  const request = data?.request;
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={request?.reference ? `${t('orders.order', 'Bestelling')} ${request.reference}` : t('orders.order', 'Bestelling')} backHref="/business/orders" />
      <div className="p-4">
        {(!locationId || isLoading) && <FormSkeleton fields={4} />}
        {error && <GateErrorNotice error={error} />}
        {request && (
          <OrderDetail
            request={request}
            locationId={locationId}
            onChanged={() => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['delivery-requests', locationId] }); }}
          />
        )}
      </div>
    </div>
  );
}
