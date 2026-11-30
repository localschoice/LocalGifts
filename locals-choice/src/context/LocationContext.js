import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useAreas } from "../hooks/useAreas";
import { useUserLocation } from "../hooks/useUserLocation";
import { useActiveAddress } from "../hooks/useAddress";
import { useDeliveryFlow } from "../hooks/useDeliveryFlow";
import { getDistanceKm } from "../utils/distance";
import { LIVE_AREA_SLUG } from "../constants/areas";

// Module A (docs/PLAN_client_5_priorities.md) — single source of truth for the
// app's Area/Place/Nearby/Delivery selection, so the header's persistent
// LocationContextBar and every page that filters by location (Home, Dashboard,
// Locations/Discover) read and write the same state instead of each owning its
// own copy. Mounted once at the app root (see App.js) — Header renders the one
// LocationContextBar instance; other pages just read from here.

// Areas from the public expansion roadmap (see Community.js) that aren't live
// yet — shown in the picker for visibility but not selectable until LC
// actually launches there.
// 30 Nov 2026 (nationwide regions, shared `areas` table, migration 252): the 14 regions now all exist in GET /api/areas, so this list
// only fills in while the API is unreachable or not yet migrated; names match the migrated rows so nothing shows twice.
const FUTURE_AREAS = [
  "Regio Alkmaar",
  "Regio Amsterdam",
  "Regio Arnhem",
  "Regio Breda",
  "Regio Den Haag",
  "Regio Eindhoven",
  "Regio Groningen",
  "Regio Leiden",
  "Regio Maastricht",
  "Regio Nijmegen",
  "Regio Rotterdam",
  "Regio Utrecht",
  "Regio Zwolle",
].map((name, i) => ({ id: `future-${i}`, name, comingSoon: true }));

const LocationContext = createContext(null);

export const LocationProvider = ({ children }) => {
  const { data: apiAreas = [] } = useAreas();

  const areas = useMemo(
    () =>
      apiAreas.map((a) => ({
        id: a.id,
        name: a.name,
        // Migration 252: Admin switches a region on (areas.is_active). Before it, every area was is_active = true and only the
        // live slug counted, so the slug rule stays the fallback for rows without the new name_nl column.
        comingSoon: a.name_nl != null ? a.is_active !== true : a.slug !== LIVE_AREA_SLUG,
        cities: (a.cities ?? [])
          .filter((c) => c.is_active !== false)
          .map((c) => ({ id: c.id, name: c.name, coordinates: c.coordinates ?? null })),
      })),
    [apiAreas],
  );
  const displayAreas = useMemo(
    () => [...areas, ...FUTURE_AREAS.filter((future) => !areas.some((a) => a.name === future.name))],
    [areas],
  );
  const liveArea = useMemo(() => areas.find((a) => !a.comingSoon) ?? null, [areas]);

  const [selectedAreaId, setSelectedAreaId] = useState(null);
  const [selectedCityId, setSelectedCityId] = useState(null);
  const activeArea = areas.find((a) => a.id === selectedAreaId && !a.comingSoon) ?? liveArea;

  const {
    coords: userCoords,
    request: requestUserLocation,
    locating: locatingUser,
    error: locationError,
  } = useUserLocation();
  const [useNearest, setUseNearest] = useState(false);
  const [pendingNearestActivate, setPendingNearestActivate] = useState(false);

  const { activeAddress } = useActiveAddress();
  // Single shared instance — LocationContextBar (rendered once, in Header) is
  // now a presentational consumer of this, so Delivery mode genuinely persists
  // across page navigation instead of resetting with whichever page happened
  // to own the bar before.
  const delivery = useDeliveryFlow();

  const findAreaCityByName = useCallback(
    (cityName) => {
      const lower = cityName?.trim().toLowerCase();
      if (!lower) return null;
      for (const area of areas) {
        const match = area.cities.find((c) => c.name.trim().toLowerCase() === lower);
        if (match) return { area, city: match };
      }
      return null;
    },
    [areas],
  );

  // A returning customer who already has a confirmed active address gets the
  // Area/City selection pre-synced to it on first load.
  const activeAddressCitySyncedRef = useRef(false);
  useEffect(() => {
    if (activeAddressCitySyncedRef.current) return;
    if (areas.length === 0) return;
    if (!activeAddress?.city) return;
    if (selectedCityId) { activeAddressCitySyncedRef.current = true; return; }
    const found = findAreaCityByName(activeAddress.city);
    if (found) {
      setSelectedAreaId(found.area.id);
      setSelectedCityId(found.city.id);
    }
    activeAddressCitySyncedRef.current = true;
  }, [areas, activeAddress, selectedCityId, findAreaCityByName]);

  // Once "Use my current location" is on, sort the city list by distance from
  // the user instead of API order — cities without coordinates sort last.
  const sortedCities = useMemo(() => {
    const cities = activeArea?.cities ?? [];
    if (!useNearest || !userCoords) return cities;
    return cities
      .map((c) => ({
        ...c,
        distanceKm: c.coordinates ? getDistanceKm(userCoords, c.coordinates) : null,
      }))
      .sort((a, b) => {
        if (a.distanceKm == null) return 1;
        if (b.distanceKm == null) return -1;
        return a.distanceKm - b.distanceKm;
      });
  }, [activeArea, useNearest, userCoords]);

  const activeCity = sortedCities.find((c) => c.id === selectedCityId) ?? null;

  const toggleNearest = useCallback(() => {
    if (useNearest) {
      setUseNearest(false);
      return;
    }
    if (userCoords) {
      setUseNearest(true);
      return;
    }
    setPendingNearestActivate(true);
    requestUserLocation();
  }, [useNearest, userCoords, requestUserLocation]);

  useEffect(() => {
    if (userCoords && pendingNearestActivate) {
      setUseNearest(true);
      setPendingNearestActivate(false);
    }
  }, [userCoords, pendingNearestActivate]);

  useEffect(() => {
    if (locationError) setPendingNearestActivate(false);
  }, [locationError]);

  // Once Nearby is actually on with coords resolved, auto-select the nearest
  // city — a manual re-pick afterwards isn't touched (selectedCityId isn't a dep).
  useEffect(() => {
    if (!useNearest || !userCoords) return;
    const nearest = sortedCities.find((c) => c.distanceKm != null);
    if (nearest) setSelectedCityId(nearest.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useNearest, userCoords, activeArea?.id]);

  // `area` is a display-areas entry, which may be a comingSoon/future one —
  // callers decide what "picking" a comingSoon area does (e.g. navigate to a
  // waitlist page); a real, live area just becomes the active selection.
  const selectArea = useCallback((area) => {
    if (area.comingSoon) return;
    setSelectedAreaId(area.id);
    setSelectedCityId(null); // reset to that area's "All cities" default
  }, []);

  // `city` is null for "All cities" — clears back to the default.
  const selectCity = useCallback((city) => {
    setSelectedCityId(city?.id ?? null);
  }, []);

  // Lets a page (e.g. Locations.js, arriving from a bookmarked/shared URL) sync
  // a plain city name into the shared selection without needing area/city ids.
  const selectCityByName = useCallback(
    (cityName) => {
      if (!cityName) { setSelectedCityId(null); return; }
      const found = findAreaCityByName(cityName);
      if (!found) return;
      setSelectedAreaId(found.area.id);
      setSelectedCityId(found.city.id);
    },
    [findAreaCityByName],
  );

  const value = useMemo(
    () => ({
      displayAreas,
      liveArea,
      activeArea,
      selectArea,
      cities: sortedCities,
      activeCity,
      selectCity,
      selectCityByName,
      useNearest,
      locatingUser,
      locationError,
      toggleNearest,
      userCoords,
      requestUserLocation,
      delivery,
    }),
    [
      displayAreas, liveArea, activeArea, selectArea, sortedCities, activeCity,
      selectCity, selectCityByName, useNearest, locatingUser, locationError,
      toggleNearest, userCoords, requestUserLocation, delivery,
    ],
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
};

export const useLocationContext = () => {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error("useLocationContext must be used within a LocationProvider");
  return ctx;
};
