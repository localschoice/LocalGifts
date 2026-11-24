/**
 * Google Maps JavaScript API loader (19 Nov 2026: "Google Maps everywhere"). One script for the whole app, loaded on first use with
 * the public browser key (NEXT_PUBLIC_GOOGLE_MAPS_API_KEY, restricted to our domains in Google Cloud). Every map goes through
 * components/shared/GoogleMapView.jsx; there is no second mapping library.
 */
export const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || '';

let loading = null;

export function loadGoogleMaps(language = 'nl') {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (!GOOGLE_MAPS_KEY) return Promise.reject(new Error('Google Maps key missing'));
  loading ??= new Promise((resolve, reject) => {
    window.__lgGoogleMapsReady = () => resolve(window.google.maps);
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_KEY)}&callback=__lgGoogleMapsReady&loading=async&v=weekly&region=NL&language=${language === 'en' ? 'en' : 'nl'}`;
    script.async = true;
    script.onerror = () => { loading = null; reject(new Error('Google Maps could not load')); };
    document.head.appendChild(script);
  });
  return loading;
}

/** A coloured map pin (same pin shape the app used before), as a Google Maps marker icon. */
export function pinIcon(maps, color = '#E92720', size = 32) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" stroke="#1f1f1f" stroke-width="1"><path d="M12 22s8-6.6 8-12a8 8 0 1 0-16 0c0 5.4 8 12 8 12Z"/><circle cx="12" cy="10" r="3" fill="#fff" stroke="none"/></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new maps.Size(size, size),
    anchor: new maps.Point(size / 2, size),
  };
}

/** Google Maps directions to a point / address / listing (opens the Maps app on phones). */
export function directionsUrl({ lat, lng, address, placeId }) {
  const dest = lat != null && lng != null ? `${lat},${lng}` : address;
  if (!dest) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}${placeId ? `&destination_place_id=${encodeURIComponent(placeId)}` : ''}`;
}
