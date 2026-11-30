'use client';

/**
 * Give 2.0 - Step 1 location card ("Exploring local offerings in <label> (within N km)" + "Change city").
 * Same data + navigation as GiveLocationHeader (giveStore.referencePoint, /give/location); radius is only shown when one is set.
 */
import { useRouter } from 'next/navigation';
import { Compass, MapPin } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { TAP, useGive3Enter, useGive3Appear } from '@/lib/give3Motion';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGiveStore } from '@/stores/giveStore';
import { selectionDisplayLabel } from '@/lib/headerLocation';

export function Give3WishLocationCard() {
  const { t } = useLocalization();
  const router = useRouter();
  const referencePoint = useGiveStore((s) => s.referencePoint);
  const radiusKm = useGiveStore((s) => s.radiusKm);
  const locationError = useGiveStore((s) => s.locationError);
  const setLocationError = useGiveStore((s) => s.setLocationError);
  const enter = useGive3Enter();
  const appear = useGive3Appear();
  const label = selectionDisplayLabel(referencePoint, t) ?? t('give.basics.location_loading', 'Setting location…');
  const radius = radiusKm ? ` (${t('give3.v2.within', 'within {n} km').replace('{n}', radiusKm)})` : '';

  return (
    <motion.div {...enter(0.08)} className="space-y-2" data-testid="give3-location-card">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-card px-4 py-3 shadow-sm ring-1 ring-black/5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Compass className="size-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] leading-tight text-muted-foreground sm:text-xs">{t('give3.v2.exploring', 'Exploring local offerings in')}</p>
            <p className="truncate text-sm font-bold leading-snug text-navy sm:text-base">
              {label}
              {radius}
            </p>
          </div>
        </div>
        <motion.button
          type="button"
          whileTap={TAP}
          onClick={() => router.push('/give/location')}
          className="min-h-11 shrink-0 rounded-full px-3 text-sm font-bold text-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {t('give3.v2.change_city', 'Change city')}
        </motion.button>
      </div>
      <AnimatePresence initial={false}>
      {locationError && (
        <motion.div key="err" {...appear} role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-destructive/5 p-3 text-sm ring-1 ring-destructive/20">
          <p className="flex items-center gap-2 font-semibold text-destructive">
            <MapPin className="size-4 shrink-0" aria-hidden="true" />
            {t('give.location.unavailable_title', 'Location unavailable')}
          </p>
          <button type="button" onClick={() => setLocationError(null)} className="min-h-11 shrink-0 px-2 font-bold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {t('give.location.continue_with_haarlem', 'Continue with Haarlem')}
          </button>
        </motion.div>
      )}
      </AnimatePresence>
    </motion.div>
  );
}
