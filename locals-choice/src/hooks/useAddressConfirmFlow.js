import { useCallback, useEffect, useState } from "react";
import { reverseGeocodeStructured } from "../lib/geocoding";
import { useSetActiveAddress } from "./useAddress";

// Orchestrates "detect -> show for review -> explicit confirm -> becomes
// active" (05_LC_Address_Requirements_NL_EN.pdf, NL flow step 1). Reverse
// geocoding alone never counts as confirmation — PUT /active-address only
// fires from confirm(), once the user has reviewed/edited the draft and
// explicitly tapped Confirm.
//
// `onConfirmed(activeAddress)` — optional, called right after a successful
// confirm with the server's returned active address. Per the client's own
// spec for this flow ("This action also updates the area/city box
// immediately"), callers use it to sync any of their own derived UI (e.g.
// LocationDiscoveryFilters' Area/City picker) without this hook needing to
// know anything about areas/cities itself.
export function useAddressConfirmFlow({ onConfirmed } = {}) {
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [detected, setDetected] = useState(null); // structured Address draft | null
  const [source, setSource] = useState("manual"); // "current_location" | "manual"
  const [geoError, setGeoError] = useState(null);

  const setActiveAddress = useSetActiveAddress();

  // `coords` = { lat, lng } from useUserLocation() — this hook does no
  // geolocation of its own, it only reacts to coords a caller already has.
  const openWithCoords = useCallback((coords) => {
    setSource("current_location");
    setGeoError(null);
    setDetected(null);
    setIsOpen(true);
    setLoading(true);
    reverseGeocodeStructured(coords.lat, coords.lng).then((result) => {
      setLoading(false);
      if (!result) {
        setGeoError("geocode_failed");
        return;
      }
      setDetected({ ...result, latitude: coords.lat, longitude: coords.lng });
    });
  }, []);

  // Permission denied / no GPS — spec requires manual entry stay available as
  // an equal alternative, not a dead end.
  const openManual = useCallback(() => {
    setSource("manual");
    setGeoError(null);
    setLoading(false);
    setDetected({
      latitude: null,
      longitude: null,
      formattedAddress: "",
      street: "",
      houseNumber: "",
      addition: null,
      postalCode: "",
      city: "",
      countryCode: "",
    });
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    setDetected(null);
    setGeoError(null);
  }, []);

  // Mutation state (error/pending) is tied to the sheet's lifetime — reset it
  // whenever a fresh flow opens so a previous failed attempt's error message
  // doesn't linger into the next one.
  const { reset: resetSetActiveAddress } = setActiveAddress;
  useEffect(() => {
    if (isOpen) resetSetActiveAddress();
  }, [isOpen, resetSetActiveAddress]);

  const confirm = useCallback(
    (fields) => {
      // Rebuilt from the current fields, not the original geocoded string —
      // there's no formattedAddress input to edit directly, so if the user
      // edited street/city/etc. before confirming, keeping the stale
      // detected string here would show an address that no longer matches
      // what actually gets saved.
      const formattedAddress = [
        [fields.street, fields.houseNumber].filter(Boolean).join(" "),
        fields.addition,
        [fields.postalCode, fields.city].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join(", ");
      setActiveAddress.mutate(
        {
          source,
          latitude: fields.latitude,
          longitude: fields.longitude,
          formattedAddress,
          street: fields.street || "",
          houseNumber: fields.houseNumber || "",
          addition: fields.addition || null,
          postalCode: fields.postalCode || "",
          city: fields.city || "",
          countryCode: (fields.countryCode || "").toUpperCase(),
          confirmed: true,
          confirmedAt: new Date().toISOString(),
        },
        {
          onSuccess: (data) => {
            setIsOpen(false);
            setDetected(null);
            onConfirmed?.(data?.activeAddress ?? null);
          },
        }
      );
    },
    [source, setActiveAddress, onConfirmed]
  );

  return {
    isOpen,
    loading,
    detected,
    source,
    geoError,
    openWithCoords,
    openManual,
    close,
    confirm,
    confirming: setActiveAddress.isPending,
    confirmError: setActiveAddress.error,
  };
}
