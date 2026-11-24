'use client';

/**
 * Small location preview (business Store Page preview and fallback map): one pin, no gestures. Google Maps since 19 Nov 2026
 * ("Google Maps everywhere"), via the shared GoogleMapView.
 */
import GoogleMapView from '@/components/shared/GoogleMapView';

export default function PlaceLocationMap({ lat, lng }) {
  return (
    <GoogleMapView
      center={{ lat, lng }}
      zoom={15}
      markers={[{ id: 'place', lat, lng }]}
      interactive={false}
      className="isolate z-0 h-40 w-full rounded-2xl border border-border lg:h-48"
      testId="place-location-map"
    />
  );
}
