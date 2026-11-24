'use client';

import { useState, useEffect } from 'react';
import { getOpeningStatus } from '@/lib/openingStatus';
import { useLocalization } from '@/providers/LocalizationProvider';
import { DAY_LABEL_KEYS } from './placeConstants';

// Same "Xh", "Xm", or "Xh Ym" shape the original implementation used — kept
// language-neutral (h/m) rather than invented Dutch abbreviations with no
// real design reference to confirm against.
function formatDuration(hours, minutes) {
  if (hours <= 0) return `${minutes}m`;
  if (hours < 5 && minutes > 0) return `${hours}h ${minutes}m`;
  return `${hours}h`;
}

// Always the location's own time and exceptions, see lib/openingStatus.js.
export function OpeningStatusBadge({ place }) {
  const { t } = useLocalization();
  // Starts `null` (not a `useState` initializer) deliberately — this page
  // renders through Next's SSR pass even though it's a client component,
  // and computing a time-of-day-dependent value at module/render time there
  // would diverge from the client's own clock on hydration. Set after mount
  // instead, matching this page's original pre-redesign implementation.
  const [status, setStatus] = useState(null);

  useEffect(() => {
    // Deliberate: computing a time-of-day-dependent value during render
    // would run during Next's SSR pass too and risk a hydration mismatch
    // against the client's own clock — same reasoning this project already
    // established for QrScanner.jsx's own post-mount setState.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStatus(getOpeningStatus(place));
    const interval = setInterval(() => setStatus(getOpeningStatus(place)), 60000);
    return () => clearInterval(interval);
  }, [place]);

  if (!status) return null;

  if (status.status === 'open') {
    const text = t('place.status.open_closes', 'Open now · Closes {time}').replace('{time}', status.closesAt);
    return <span className="font-semibold text-success">{text}</span>;
  }
  if (status.status === 'soon') {
    const text = t('place.status.opens_in', 'Opens in {duration}').replace('{duration}', formatDuration(status.hours, status.minutes));
    return <span className="font-semibold text-amber-700 dark:text-amber-400">{text}</span>;
  }
  const text = status.day
    ? t('place.status.opens_day', 'Opens {day}').replace('{day}', t(DAY_LABEL_KEYS[status.day], status.day))
    : t('place.status.closed', 'Closed');
  return <span className="font-semibold">{text}</span>;
}
