"use client";

/**
 * The one Admin map component (Google Maps JavaScript API, 19 Nov 2026). Describes what to draw; keeps one map instance.
 *
 * @param center     { lat, lng }
 * @param zoom       number
 * @param markers    [{ id, lat, lng, style?: 'gold'|'sand'|'grey'|'eligible'|'center', draggable?, label?, labelOpen? }]
 *                   label = hover / click text (labelOpen: always shown, like the old permanent tooltip)
 * @param circles    [{ id, lat, lng, radiusM, color, dashed?, fillOpacity?, label? }]
 * @param onMapClick (lat, lng) => void
 * @param onMarkerDragEnd (id, lat, lng) => void
 * @param recenterKey change it to pan/zoom to `center`
 */
import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps, iconFor, GOOGLE_MAPS_KEY } from "@/lib/googleMaps";

export default function GoogleMapView({ center, zoom = 14, markers = [], circles = [], onMapClick, onMarkerDragEnd, recenterKey, className = "", testId = "google-map" }) {
  const el = useRef(null);
  const mapRef = useRef(null);
  const mapsRef = useRef(null);
  const infoRef = useRef(null);
  const objs = useRef({ markers: new Map(), circles: new Map(), openInfos: new Map() });
  const handlers = useRef({ onMapClick, onMarkerDragEnd });
  const [failed, setFailed] = useState(!GOOGLE_MAPS_KEY);
  useEffect(() => { handlers.current = { onMapClick, onMarkerDragEnd }; });
  // The map loads asynchronously: by then the caller may already have new pins / centre (e.g. an address picked before Google Maps
  // finished loading). The load callback uses these latest values, never the ones from the first render (19 Nov 2026 race fix).
  const latest = useRef(null);
  useEffect(() => { latest.current = { sync: sync, center, zoom }; });

  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps().then((maps) => {
      if (cancelled || !el.current || mapRef.current) return;
      mapsRef.current = maps;
      mapRef.current = new maps.Map(el.current, {
        center: latest.current?.center ?? center, zoom: latest.current?.zoom ?? zoom, streetViewControl: false, mapTypeControl: false, fullscreenControl: false, gestureHandling: "cooperative", clickableIcons: false,
      });
      infoRef.current = new maps.InfoWindow();
      mapRef.current.addListener("click", (e) => handlers.current.onMapClick?.(e.latLng.lat(), e.latLng.lng()));
      el.current.dataset.ready = "true";
      (latest.current?.sync ?? sync)();
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- created once; later prop changes are synced below
  }, []);

  function sync() {
    const maps = mapsRef.current; const map = mapRef.current;
    if (!maps || !map) return;
    const seenM = new Set();
    for (const m of markers) {
      if (m.lat == null || m.lng == null) continue;
      const id = String(m.id ?? "main");
      seenM.add(id);
      let o = objs.current.markers.get(id);
      if (!o) {
        o = new maps.Marker({ map, position: { lat: m.lat, lng: m.lng }, draggable: !!m.draggable, title: m.label ?? "", icon: iconFor(maps, m.style) });
        o.addListener("dragend", (e) => handlers.current.onMarkerDragEnd?.(id, e.latLng.lat(), e.latLng.lng()));
        if (m.label) o.addListener("click", () => { infoRef.current.setContent(m.label); infoRef.current.open({ map, anchor: o }); });
        objs.current.markers.set(id, o);
        if (m.label && m.labelOpen) {
          const iw = new maps.InfoWindow({ content: m.label, headerDisabled: true, disableAutoPan: true });
          iw.open({ map, anchor: o });
          objs.current.openInfos.set(id, iw);
        }
      } else {
        o.setPosition({ lat: m.lat, lng: m.lng });
        o.setDraggable(!!m.draggable);
      }
    }
    for (const [id, o] of objs.current.markers) if (!seenM.has(id)) { o.setMap(null); objs.current.markers.delete(id); objs.current.openInfos.get(id)?.close(); objs.current.openInfos.delete(id); }
    const seenC = new Set();
    for (const c of circles) {
      if (c.lat == null || c.lng == null || !(c.radiusM > 0)) continue;
      const id = String(c.id);
      seenC.add(id);
      let o = objs.current.circles.get(id);
      const opts = {
        center: { lat: c.lat, lng: c.lng }, radius: c.radiusM, strokeColor: c.color, strokeWeight: c.dashed ? 1 : 2,
        strokeOpacity: c.dashed ? 0.6 : 0.9, fillColor: c.color, fillOpacity: c.fillOpacity ?? 0.06,
      };
      if (!o) {
        o = new maps.Circle({ map, ...opts, clickable: !!c.label });
        if (c.label) o.addListener("click", (e) => { infoRef.current.setContent(c.label); infoRef.current.setPosition(e.latLng); infoRef.current.open({ map }); });
        objs.current.circles.set(id, o);
      } else {
        o.setOptions(opts);
      }
    }
    for (const [id, o] of objs.current.circles) if (!seenC.has(id)) { o.setMap(null); objs.current.circles.delete(id); }
    if (el.current) { el.current.dataset.markers = String(seenM.size); el.current.dataset.circles = String(seenC.size); }
  }

  useEffect(() => { sync(); });

  useEffect(() => {
    if (mapRef.current && center) { mapRef.current.panTo(center); mapRef.current.setZoom(zoom); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the caller asks for a recenter
  }, [recenterKey]);

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div ref={el} className="size-full" data-testid={testId} />
      {failed && <div className="absolute inset-0 flex items-center justify-center bg-surface-muted text-xs text-muted-fg" data-testid={`${testId}-unavailable`}>Map unavailable</div>}
    </div>
  );
}
