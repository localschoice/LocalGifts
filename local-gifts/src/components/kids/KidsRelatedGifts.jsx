'use client';

/**
 * LocalGifts for Kids, Gift page (brief P06, "Misschien vind je dit ook leuk"): other Kids-approved Gifts of the same category in the
 * selected region. Context only (the category of this Gift), never based on what the visitor did. The request is made from a /kids page,
 * so the server limits it to the Kids catalogue (world=kids). Hidden when there is nothing else.
 */
import { useQuery } from '@tanstack/react-query';
import { lgCustomerApi } from '@/services/customerApi';
import { useDiscoverStore } from '@/stores/discoverStore';
import { selectionParams } from '@/lib/regionSelection';
import { GiftCard } from '@/components/discover/GiftCard';
import { useLocalization } from '@/providers/LocalizationProvider';

export function KidsRelatedGifts({ gift }) {
  const { t } = useLocalization();
  const referencePoint = useDiscoverStore((s) => s.referencePoint);
  const params = {
    world: 'kids',
    sort: 'recommended',
    ...(gift?.category ? { category: gift.category } : {}),
    lat: referencePoint?.lat ?? undefined,
    lng: referencePoint?.lng ?? undefined,
    ...selectionParams(referencePoint),
    page: 1,
    limit: 7,
  };
  const { data } = useQuery({
    queryKey: ['kids-related', gift?.id, params],
    queryFn: ({ signal }) => lgCustomerApi.discoverGifts(params, { signal }).then((res) => res.data?.gifts ?? []),
    enabled: !!gift?.id,
    staleTime: 30_000,
  });
  const related = (data ?? []).filter((g) => g.id !== gift?.id).slice(0, 6);
  if (!related.length) return null;
  return (
    <section className="mt-8 border-t border-border px-4 pt-6 lg:px-0" data-testid="kids-related" aria-labelledby="kids-related-title">
      <h2 id="kids-related-title" className="mb-3 text-xl font-extrabold text-foreground">{t('kids.gift.related', 'You might like these too')}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {related.map((g) => <GiftCard key={g.id} gift={g} />)}
      </div>
    </section>
  );
}
