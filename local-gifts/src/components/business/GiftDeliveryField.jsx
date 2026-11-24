'use client';

/**
 * Home Delivery on an Offer / Verrassing in the existing Gift maker (16 Nov 2026 master pack, `business_gift.png`): one switch
 * "Thuisbezorging bij deze Gift", allergens (NL / EN) and the acknowledgement of the fixed meal + included delivery + 24-month validity.
 * The meal itself is the existing name, description, "what's included" and price (the price includes one delivery). Only shown for an
 * Offer; the switch is usable once the business switched delivery on in More > Home delivery.
 */
import Link from 'next/link';
import { useController } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { deliveryApi } from '@/services/api';

export function GiftDeliveryField({ control }) {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data } = useQuery({
    queryKey: ['delivery-settings', locationId],
    queryFn: () => deliveryApi.getSettings(locationId).then((r) => r.data),
    enabled: !!locationId,
  });
  const enabled = useController({ name: 'deliveryEnabled', control });
  const allergensNl = useController({ name: 'allergensNl', control });
  const allergensEn = useController({ name: 'allergensEn', control });
  const ack = useController({ name: 'deliveryAck', control });
  if (!data?.available) return null;
  const businessOn = !!data.settings?.enabled;
  const on = !!enabled.field.value;

  return (
    <div className="space-y-3 rounded-2xl bg-muted/70 p-4" data-testid="gift-delivery-field">
      <div className="flex items-start justify-between gap-3">
        <div className="flex gap-2.5">
          <Truck className="mt-0.5 size-5 shrink-0 text-navy" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-navy">{t('delivery.gift.toggle', 'Home delivery with this Gift')}</p>
            <p className="text-xs text-muted-foreground">{t('delivery.gift.toggleHint', '')}</p>
            {!businessOn && !on && (
              <Link href="/business/more/delivery" className="mt-1 inline-block text-xs font-semibold text-primary underline-offset-2 hover:underline">{t('delivery.gift.offSettings', '')}</Link>
            )}
          </div>
        </div>
        <Switch
          checked={on}
          onCheckedChange={(v) => enabled.field.onChange(v)}
          disabled={!businessOn && !on}
          aria-label={t('delivery.gift.toggle', 'Home delivery with this Gift')}
          data-testid="gift-delivery-toggle"
        />
      </div>
      {on && (
        <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-medium text-navy">
              {t('delivery.gift.allergensNl', 'Allergens (Dutch)')}
              <textarea value={allergensNl.field.value ?? ''} onChange={allergensNl.field.onChange} maxLength={500} rows={2} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal" data-testid="gift-allergens-nl" />
            </label>
            <label className="space-y-1 text-xs font-medium text-navy">
              {t('delivery.gift.allergensEn', 'Allergens (English)')}
              <textarea value={allergensEn.field.value ?? ''} onChange={allergensEn.field.onChange} maxLength={500} rows={2} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal" data-testid="gift-allergens-en" />
            </label>
          </div>
          <p className="text-xs text-muted-foreground">{t('delivery.gift.allergensHint', '')}</p>
          <label className="flex items-start gap-2 text-xs text-navy">
            <input type="checkbox" checked={!!ack.field.value} onChange={(e) => ack.field.onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 rounded border-border" data-testid="gift-delivery-ack" />
            <span>{t('delivery.gift.ack', '')}</span>
          </label>
          {ack.fieldState.error && <p className="text-xs text-destructive">{ack.fieldState.error.message}</p>}
        </div>
      )}
    </div>
  );
}
