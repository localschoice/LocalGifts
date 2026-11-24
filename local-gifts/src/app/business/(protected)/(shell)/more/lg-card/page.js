'use client';

/**
 * Review-doc item 6 ("LG Card") — "Accept LG Card: Yes/No" business
 * setting. Direct user decision: per-location (not per-business), since
 * redemption/payout are already resolved by location elsewhere in this
 * app. Defaults to true at the DB level (migration 165) — a business
 * participates automatically unless they turn it off here.
 */
import { useState } from 'react';
import { motion } from 'motion/react';
import { CreditCard } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { FormSkeleton } from '@/components/shared/Skeletons';
import { GateErrorNotice } from '@/components/shared/GateErrorNotice';
import { Switch } from '@/components/ui/switch';
import { useCurrentLocation } from '@/hooks/useLocations';
import { useSession } from '@/hooks/useSession';
import { useLgCardSettings, useUpdateLgCardSettings } from '@/hooks/useLgCardSettings';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};

export default function LgCardSettingsPage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: session } = useSession();
  const { data, isLoading, error } = useLgCardSettings(locationId);
  const update = useUpdateLgCardSettings(locationId);
  const [saved, setSaved] = useState(false);

  const isOwner = session?.role === 'owner';

  function toggle(value) {
    update.mutate({ accepts_lg_card: value }, {
      onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 1500); },
    });
  }

  if (!locationId || isLoading) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('settings.lgCard.title', 'LG Card')} backHref="/business/more" />
        <FormSkeleton fields={2} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-full flex-col">
        <PageHeader title={t('settings.lgCard.title', 'LG Card')} backHref="/business/more" />
        <GateErrorNotice error={error} />
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={t('settings.lgCard.title', 'LG Card')} backHref="/business/more" />

      <motion.div variants={fadeUp} initial="hidden" animate="visible" className="space-y-4 p-4">
        <div className="flex items-start gap-3 rounded-2xl bg-accent/40 p-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <CreditCard className="size-4" aria-hidden="true" />
          </span>
          <p className="text-sm text-muted-foreground">
            {t(
              'settings.lgCard.intro',
              'The LocalGifts Card is a platform-wide gift card customers can spend at any participating business. You get paid for exactly what’s redeemed at your counter.'
            )}
          </p>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="pr-4">
            <p className="text-sm font-semibold text-navy">{t('settings.lgCard.toggleLabel', 'Accept LG Card')}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t('settings.lgCard.toggleDescription', 'Let customers redeem the LocalGifts Card at this location.')}
            </p>
          </div>
          <Switch
            checked={data?.accepts_lg_card ?? true}
            onCheckedChange={toggle}
            disabled={!isOwner || update.isPending}
          />
        </div>

        {!isOwner && (
          <p className="text-xs text-muted-foreground">
            {t('settings.lgCard.ownerOnly', 'Only the business owner can change this setting.')}
          </p>
        )}

        {saved && (
          <p className="text-xs font-medium text-success">{t('settings.lgCard.saved', 'Saved')}</p>
        )}
      </motion.div>
    </div>
  );
}
