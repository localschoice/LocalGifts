'use client';

/**
 * The real Leaflet map + Nominatim search behind AddressMapPicker.jsx —
 * split into its own file and loaded via `next/dynamic({ ssr: false })`
 * from the wrapper, since Leaflet itself touches `window` at import time
 * and cannot be server-rendered.
 *
 * Direct user request (2026-09-07): the business self-registration
 * form's address field should be a real map picker, saving the full
 * address text AND coordinates, not a plain text input.
 */
import { useState, useRef, useEffect } from 'react';
import { Search } from 'lucide-react';
import { geocodeApi } from '@/services/api';
import { Input } from '@/components/ui/input';
import GoogleMapView from '@/components/shared/GoogleMapView';

// Haarlem — the same real reference coordinates spec §20.1/TASK 21 already
// use for Discover's own default location (cities.coordinates, confirmed
// live against that table), reused here as this map's default center
// rather than a second, disconnected constant.
const HAARLEM = { lat: 52.3885317, lng: 4.6388048 };

/** A Google autocomplete session token (called from event handlers only). */
function newSession() {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function AddressMapPickerMap({ value, onChange, labels = {} }) {
  const [query, setQuery] = useState(value?.address ?? '');
  const [results, setResults] = useState([]);
  const debounceRef = useRef(null);
  // Google autocomplete session (one per search-then-pick); a fresh one after every pick.
  const sessionRef = useRef(null);
  const [resolving, setResolving] = useState(false);
  const position = value?.lat != null && value?.lng != null ? { lat: value.lat, lng: value.lng } : null;

  function handleQueryChange(next) {
    setQuery(next);
    // Typing invalidates any previously-picked point — the coordinates on
    // file must always correspond to a real selection (a search result, a
    // map click, or a marker drag), never a stale point left over from
    // before the text was edited.
    onChange({ address: next, lat: null, lng: null });
    clearTimeout(debounceRef.current);
    if (next.trim().length < 3) {
      setResults([]);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      try {
        if (!sessionRef.current) sessionRef.current = newSession();
        const res = await geocodeApi.search(next.trim(), sessionRef.current);
        setResults(res.data ?? []);
      } catch {
        setResults([]);
      }
    }, 500);
  }

  async function pickResult(r) {
    setQuery(r.label);
    setResults([]);
    if (r.lat != null && r.lng != null) {
      onChange({ address: r.label, lat: r.lat, lng: r.lng, googlePlaceId: null });
      return;
    }
    // A Google suggestion: fetch its coordinates (ends the billed session), then fill the city the same way a map click does.
    const session = sessionRef.current;
    sessionRef.current = null;
    setResolving(true);
    try {
      const res = await geocodeApi.place(r.place_id, session);
      const p = res.data;
      setQuery(p.label || r.label);
      onChange({ address: p.label || r.label, lat: p.lat, lng: p.lng, googlePlaceId: p.is_business ? p.place_id : null });
      geocodeApi.nearestCity(p.lat, p.lng)
        .then((c) => onChange({ address: p.label || r.label, lat: p.lat, lng: p.lng, city: c.data ?? null, googlePlaceId: p.is_business ? p.place_id : null }))
        .catch(() => {});
    } catch {
      // Google could not resolve it: keep the text, the business can still place the pin on the map.
      onChange({ address: r.label, lat: null, lng: null });
    } finally {
      setResolving(false);
    }
  }

  async function pickPoint(lat, lng) {
    // Optimistic — the real reverse-geocoded address text fills in once
    // the lookup resolves, but the coordinates themselves are already
    // exactly what the user pointed at.
    onChange({ address: query, lat, lng });
    // Direct user request ("when i select location on map ... the city
    // should autofill right away") — fired in parallel with the address
    // reverse-geocode below, not chained after it, so the city doesn't
    // wait on the (unrelated) address-label lookup. Uses the SAME
    // nearest-active-city resolution `business.profile.service.js` will
    // actually use on Save (`resolveNearestCity`, exposed via `GET
    // /api/geocode/nearest-city`) — not Nominatim's own place name, which
    // can genuinely name a different area than this app's own `cities`
    // table would resolve to at a boundary (see that service's own doc
    // comment). Best-effort: a failed lookup just leaves `city` unset,
    // same as today's behavior before this fix — the real save-time
    // resolution is unaffected either way.
    geocodeApi
      .nearestCity(lat, lng)
      .then((res) => onChange({ address: query, lat, lng, city: res.data ?? null }))
      .catch(() => {});
    try {
      const res = await geocodeApi.reverse(lat, lng);
      setQuery(res.data.label);
      onChange({ address: res.data.label, lat, lng });
    } catch {
      // Keep the coordinates even if the reverse lookup fails — worst
      // case the address text just stays whatever was typed/shown before.
    }
  }

  const center = position ?? HAARLEM;

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 z-[1] size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          placeholder={labels.searchPlaceholder ?? 'Search for your address'}
          className="pl-9"
          aria-label={labels.searchAria ?? 'Search for your business address'}
          aria-busy={resolving || undefined}
          data-testid="address-search"
        />
        {results.length > 0 && (
          <div className="absolute z-[1000] mt-1 max-h-56 w-full overflow-auto rounded-lg border bg-popover shadow-md">
            {results.map((r, i) => (
              <button
                key={r.place_id ?? `${r.lat}-${r.lng}-${i}`}
                type="button"
                onClick={() => pickResult(r)}
                className="block w-full truncate px-3 py-2 text-left text-sm hover:bg-muted"
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Google Maps (19 Nov 2026): tap to place the pin, drag it to fine-tune; a picked search result recenters the map. */}
      <GoogleMapView
        center={center}
        zoom={position ? 16 : 12}
        recenterKey={position ? `${position.lat},${position.lng}` : 'none'}
        markers={position ? [{ id: 'pick', lat: position.lat, lng: position.lng, draggable: true }] : []}
        onMapClick={pickPoint}
        onMarkerDragEnd={(_id, lat, lng) => pickPoint(lat, lng)}
        className="isolate z-0 h-48 w-full rounded-lg border"
        title={labels.mapAria ?? 'Map'}
        testId="address-map"
      />
      <p className="text-xs text-muted-foreground">{labels.hint ?? 'Search above, or tap the map to set your exact location. Drag the marker to fine-tune.'}</p>
    </div>
  );
}
