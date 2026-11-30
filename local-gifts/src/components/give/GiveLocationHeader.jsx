'use client';

/**
 * The location row (📍 label + "Change") shared by every Give screen.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { MapPin } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useGiveStore } from '@/stores/giveStore';
import { MarqueeText } from '@/components/shared/MarqueeText';
import { cn } from '@/lib/utils';
import { selectionDisplayLabel } from '@/lib/headerLocation';

export function GiveLocationHeader({ className }) {
  const { t } = useLocalization();
  const router = useRouter();
  const referencePoint = useGiveStore((s) => s.referencePoint);
  const locationError = useGiveStore((s) => s.locationError);
  const setLocationError = useGiveStore((s) => s.setLocationError);
  const [showSettingsHint, setShowSettingsHint] = useState(false);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-border/80 bg-card px-3.5 py-2 shadow-2xs transition-all hover:border-primary/40">
        <span className="flex min-w-0 items-center gap-1.5 text-xs sm:text-sm font-semibold text-foreground">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <MapPin className="size-3.5" aria-hidden="true" />
          </span>
          <MarqueeText text={selectionDisplayLabel(referencePoint, t) ?? t('give.basics.location_loading', 'Setting location…')} />
        </span>
        <button
          type="button"
          onClick={() => router.push('/give/location')}
          className="shrink-0 rounded-full border border-border/70 bg-background/80 px-3 py-1 text-xs font-bold text-primary transition-all hover:bg-primary/5 hover:border-primary/40 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {t('give.basics.location_change', 'Change')}
        </button>
      </div>

      {/* Persistent inline error banner */}
      <AnimatePresence>
        {locationError && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            role="alert"
            className="space-y-2.5 rounded-2xl bg-destructive/5 p-4 ring-1 ring-destructive/20"
          >
            <p className="flex items-start gap-2 text-sm font-semibold text-destructive">
              <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t('give.location.unavailable_title', 'Location unavailable')}
            </p>
            <p className="text-xs text-muted-foreground">{t('give.location.unavailable_body', 'Haarlem remains active. You can continue searching.')}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  setLocationError(null);
                  setShowSettingsHint(false);
                }}
                className="rounded-full bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition-opacity hover:opacity-90"
              >
                {t('give.location.continue_with_haarlem', 'Continue with Haarlem')}
              </button>
              <button
                type="button"
                onClick={() => setShowSettingsHint((v) => !v)}
                className="rounded-full bg-background px-3.5 py-2 text-xs font-semibold ring-1 ring-border transition-colors hover:bg-muted"
              >
                {t('give.location.open_settings', 'Open settings')}
              </button>
            </div>
            {showSettingsHint && (
              <p className="text-xs text-muted-foreground pt-1 border-t border-destructive/10">
                To update your location automatically, please enable location permissions in your browser or device settings.
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
