'use client';

import { useLocalization } from '@/providers/LocalizationProvider';
import { TRACKING_ENABLED } from '@/lib/tracking/config';
import { openCookieSettings } from '@/lib/tracking/consent';

/** Reopens the cookie choice. Renders nothing when no tracking is configured (there is nothing to choose). */
export function CookieSettingsButton({ className = '' }) {
  const { t } = useLocalization();
  if (!TRACKING_ENABLED) return null;
  return (
    <button type="button" onClick={openCookieSettings} className={className} data-testid="cookie-settings">
      {t('tracking.footer.settings', 'Cookie settings')}
    </button>
  );
}
