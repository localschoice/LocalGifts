'use client';

/**
 * Store Page map (18 Nov 2026: "embedded Google Map in the Location tab"). Google Maps Embed API with the public browser key, pointed at
 * the business's linked Google listing (place_id) when Admin linked one, otherwise at its coordinates. Privacy: the Google iframe
 * (which can set Google cookies) only loads after the visitor taps "Show map"; the choice is remembered on this device. Without a key
 * the existing OpenStreetMap preview stays.
 */
import { useState, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import { MapPin } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';

const OsmMap = dynamic(() => import('@/components/discover/PlaceLocationMap'), {
  ssr: false,
  loading: () => <div className="h-40 w-full animate-pulse rounded-2xl bg-muted lg:h-48" />,
});

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
const PREF = 'lg-google-map-ok';

function readPref() {
  try { return localStorage.getItem(PREF) === '1'; } catch { return false; }
}
const noop = () => () => {};

export function GooglePlaceMap({ lat, lng, placeId, name }) {
  const { t, locale } = useLocalization();
  // The remembered choice is read on the client only (the server render always starts with the consent tile: no hydration mismatch).
  const remembered = useSyncExternalStore(noop, readPref, () => false);
  const [clicked, setClicked] = useState(false);
  const show = remembered || clicked;
  const setShow = setClicked;
  if (!KEY) return lat != null && lng != null ? <OsmMap lat={lat} lng={lng} /> : null;
  const q = placeId ? `place_id:${placeId}` : `${lat},${lng}`;
  const src = `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(KEY)}&q=${encodeURIComponent(q)}&zoom=15&language=${locale === 'en' ? 'en' : 'nl'}`;

  if (!show) {
    return (
      <div className="relative flex h-40 w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-border bg-muted/50 px-4 text-center lg:h-48" data-testid="place-map-consent">
        <MapPin className="size-6 text-primary" aria-hidden="true" />
        <button
          type="button"
          onClick={() => { try { localStorage.setItem(PREF, '1'); } catch { /* not remembered */ } setShow(true); }}
          className="min-h-11 rounded-full bg-background px-4 text-[13px] font-bold text-navy shadow-sm ring-1 ring-border hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          data-testid="place-map-show"
        >
          {t('place.map.show', 'Show map (Google Maps)')}
        </button>
        <p className="text-[11px] text-muted-foreground">{t('place.map.privacy', 'Loading the map shares your visit with Google.')}</p>
      </div>
    );
  }
  return (
    <div className="h-40 w-full overflow-hidden rounded-2xl border border-border lg:h-48" data-testid="place-map-google">
      <iframe
        title={t('place.map.title', 'Map of {name}').replace('{name}', name ?? '')}
        src={src}
        className="size-full border-0"
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    </div>
  );
}

/** Google Maps directions to the business (opens the Maps app on phones). */
export function directionsHref({ lat, lng, address, placeId }) {
  const dest = lat != null && lng != null ? `${lat},${lng}` : address;
  if (!dest) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}${placeId ? `&destination_place_id=${encodeURIComponent(placeId)}` : ''}`;
}
