'use client';

/**
 * The one map component of the app (Google Maps JavaScript API). Props describe what to draw; the component keeps one map instance and
 * syncs markers on change.
 *
 * @param center        { lat, lng }
 * @param zoom          number
 * @param markers       [{ id, lat, lng, color?, draggable?, title? }]
 * @param interactive   false = a still preview (no gestures, no controls)
 * @param onMapClick    (lat, lng) => void
 * @param onMarkerDragEnd (id, lat, lng) => void
 * @param recenterKey   when this value changes the map pans/zooms to `center`
 */
import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps, pinIcon, GOOGLE_MAPS_KEY } from '@/lib/googleMaps';
import { useLocalization } from '@/providers/LocalizationProvider';

export default function GoogleMapView({ center, zoom = 15, markers = [], interactive = true, onMapClick, onMarkerDragEnd, recenterKey, className = '', title, testId = 'google-map' }) {
  const { locale } = useLocalization();
  const el = useRef(null);
  const mapRef = useRef(null);
  const mapsRef = useRef(null);
  const markerObjs = useRef(new Map());
  const handlers = useRef({ onMapClick, onMarkerDragEnd });
  const [failed, setFailed] = useState(!GOOGLE_MAPS_KEY);
  useEffect(() => { handlers.current = { onMapClick, onMarkerDragEnd }; });
  // The map loads asynchronously: by then the caller may already have new pins / centre (e.g. an address picked before Google Maps
  // finished loading). The load callback uses these latest values, never the ones from the first render (19 Nov 2026 race fix).
  const latest = useRef(null);
  useEffect(() => { latest.current = { sync: syncMarkers, center, zoom }; });

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps(locale).then((maps) => {
      if (cancelled || !el.current || mapRef.current) return;
      mapsRef.current = maps;
      mapRef.current = new maps.Map(el.current, {
        center: latest.current?.center ?? center,
        zoom: latest.current?.zoom ?? zoom,
        disableDefaultUI: !interactive,
        zoomControl: interactive,
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
        gestureHandling: interactive ? 'cooperative' : 'none',
        keyboardShortcuts: interactive,
        clickableIcons: false,
      });
      mapRef.current.addListener('click', (e) => handlers.current.onMapClick?.(e.latLng.lat(), e.latLng.lng()));
      el.current.dataset.ready = 'true';
      (latest.current?.sync ?? syncMarkers)();
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- created once; later changes are synced below
  }, []);

  function syncMarkers() {
    const maps = mapsRef.current; const map = mapRef.current;
    if (!maps || !map) return;
    const seen = new Set();
    for (const m of markers) {
      if (m.lat == null || m.lng == null) continue;
      const id = m.id ?? 'main';
      seen.add(id);
      let obj = markerObjs.current.get(id);
      if (!obj) {
        obj = new maps.Marker({ map, position: { lat: m.lat, lng: m.lng }, draggable: !!m.draggable, title: m.title ?? '', icon: pinIcon(maps, m.color, m.size ?? 32) });
        obj.addListener('dragend', (e) => handlers.current.onMarkerDragEnd?.(id, e.latLng.lat(), e.latLng.lng()));
        markerObjs.current.set(id, obj);
      } else {
        obj.setPosition({ lat: m.lat, lng: m.lng });
        obj.setDraggable(!!m.draggable);
      }
    }
    for (const [id, obj] of markerObjs.current) {
      if (!seen.has(id)) { obj.setMap(null); markerObjs.current.delete(id); }
    }
    if (el.current) el.current.dataset.markers = String(seen.size);
  }

  useEffect(() => { syncMarkers(); });

  useEffect(() => {
    if (mapRef.current && center) { mapRef.current.panTo(center); mapRef.current.setZoom(zoom); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the caller asks for a recenter
  }, [recenterKey]);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div ref={el} className="size-full" role="region" aria-label={title} data-testid={testId} />
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-muted text-xs text-muted-foreground" data-testid={`${testId}-unavailable`}>
          {locale === 'en' ? 'Map unavailable' : 'Kaart niet beschikbaar'}
        </div>
      )}
    </div>
  );
}
