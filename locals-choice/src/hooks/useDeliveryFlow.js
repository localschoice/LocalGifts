import { useCallback, useState } from "react";
import { useActiveAddress, useSavedAddresses, useSetActiveFromSaved } from "./useAddress";
import { useAddressConfirmFlow } from "./useAddressConfirmFlow";
import { useMe } from "./useAuth";
import { locationService } from "../services/locationService";
import { searchAddressStructured } from "../lib/geocoding";

// Small radius used only to answer "is delivery even possible near this point" —
// a coarse first gate before turning Delivery on, not the final say (Discover
// results themselves filter on the exact per-location `delivery_eligible` field
// below once Delivery is active; FulfilmentPage re-checks the exact business at
// checkout too). See docs/BACKEND_BRIEF_adaptive_filters.md §5.
const AREA_CHECK_RADIUS_KM = 5;

// Drives the Discover header's Delivery state end-to-end, per the brief's "no
// exceptions" rules (§5):
//  - no confirmed address -> open the new-address sheet immediately, house number
//    required before confirming;
//  - a saved confirmed address -> one-tap reuse, plus Change;
//  - confirming validates a small radius around the point for any delivery-capable
//    location — no match -> explicit error, Delivery stays off;
//  - once active, the confirmed address is exposed via `deliveryAddress` for callers
//    to keep sticky through Filters -> Discover results.
export function useDeliveryFlow() {
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  const { activeAddress } = useActiveAddress();
  const { data: savedData } = useSavedAddresses();
  const savedAddresses = savedData?.addresses ?? [];
  const { activate: activateSaved, isPending: activatingSaved } = useSetActiveFromSaved();

  // Delivery is "on" once we have a confirmed address AND the customer explicitly
  // turned it on this session — a confirmed address left over from checkout
  // shouldn't silently switch the Discover header into Delivery mode on its own.
  const [deliveryOn, setDeliveryOn] = useState(false);
  const [areaError, setAreaError] = useState(null);
  const [checkingArea, setCheckingArea] = useState(false);
  // Distinct from AddressConfirmSheet's own confirming/confirmError (the PUT itself) —
  // this is the forward-geocode step a manual entry needs *before* that PUT can even
  // carry lat/lng. "no_address_found" (geocoded, no hits) vs "check_failed" (the
  // geocode call itself errored) are surfaced separately, matching the mockup's
  // "GEEN ADRES GEVONDEN" / "CONTROLE MISLUKT" states.
  const [geocoding, setGeocoding] = useState(false);
  const [geocodeErrorKind, setGeocodeErrorKind] = useState(null);

  const checkAreaAndActivate = useCallback(
    async (lat, lng) => {
      setCheckingArea(true);
      setAreaError(null);
      try {
        // `delivery_eligible` is only present when lat/lng were sent (matchDeliveryArea
        // run in bulk against each location's real delivery zone) — exact same signal
        // Discover results filter on below, not the coarser `delivery_available` flag.
        const results = await locationService.list({ lat, lng, radius_km: AREA_CHECK_RADIUS_KM });
        const deliverable = (results ?? []).some((l) => l.delivery_eligible === true);
        if (!deliverable) {
          setAreaError("outside_area");
          setDeliveryOn(false);
          return false;
        }
        setDeliveryOn(true);
        return true;
      } catch {
        // A failed check shouldn't silently block a customer with a valid address —
        // fall back to allowing it, same as leaving the precise check to checkout.
        setDeliveryOn(true);
        return true;
      } finally {
        setCheckingArea(false);
      }
    },
    [],
  );

  const confirmFlow = useAddressConfirmFlow({
    onConfirmed: (confirmed) => {
      if (confirmed?.latitude != null && confirmed?.longitude != null) {
        checkAreaAndActivate(confirmed.latitude, confirmed.longitude);
      } else {
        // No coordinates to check against — accept it; checkout still re-validates.
        setDeliveryOn(true);
      }
    },
  });

  // Turning Delivery on: no confirmed address yet -> open the sheet immediately
  // (brief §5). Already have one -> just re-run the area check and flip it on.
  const activateDelivery = useCallback(() => {
    if (!isLoggedIn) return; // active-address is a signed-in concept only
    setAreaError(null);
    if (!activeAddress?.confirmed) {
      confirmFlow.openManual();
      return;
    }
    if (activeAddress.latitude != null) {
      checkAreaAndActivate(activeAddress.latitude, activeAddress.longitude);
    } else {
      setDeliveryOn(true);
    }
  }, [isLoggedIn, activeAddress, confirmFlow, checkAreaAndActivate]);

  const deactivateDelivery = useCallback(() => {
    setDeliveryOn(false);
    setAreaError(null);
  }, []);

  // One-tap reuse of a saved address, then the same area check before activating.
  const useSavedAddress = useCallback(
    (saved) => {
      setAreaError(null);
      activateSaved(saved);
      if (saved.latitude != null) checkAreaAndActivate(saved.latitude, saved.longitude);
      else setDeliveryOn(true);
    },
    [activateSaved, checkAreaAndActivate],
  );

  const changeAddress = useCallback(() => {
    setGeocodeErrorKind(null);
    confirmFlow.openManual();
  }, [confirmFlow]);

  // Wraps confirmFlow.confirm — a manual entry has no lat/lng yet (see openManual()),
  // and confirmFlow.confirm() itself never geocodes (same gap AddressSettings.js's own
  // handleSheetConfirm works around). Without this, a manual delivery address would
  // save with null coordinates and skip the area check entirely.
  const confirmWithGeocode = useCallback(
    async (draft) => {
      setGeocodeErrorKind(null);
      let { latitude, longitude } = draft;
      if (latitude == null || longitude == null) {
        setGeocoding(true);
        try {
          const query = [draft.street, draft.houseNumber, draft.postalCode, draft.city]
            .filter(Boolean)
            .join(" ");
          const hits = query ? await searchAddressStructured(query) : [];
          if (hits[0]?.latitude != null && hits[0]?.longitude != null) {
            latitude = hits[0].latitude;
            longitude = hits[0].longitude;
          } else {
            setGeocodeErrorKind("no_address_found");
            return;
          }
        } catch {
          setGeocodeErrorKind("check_failed");
          return;
        } finally {
          setGeocoding(false);
        }
      }
      confirmFlow.confirm({ ...draft, latitude, longitude });
    },
    [confirmFlow],
  );

  return {
    isLoggedIn,
    activeAddress,
    savedAddresses,
    activatingSaved,
    deliveryOn,
    deliveryAddress: deliveryOn ? activeAddress : null,
    areaError,
    checkingArea,
    geocoding,
    geocodeErrorKind,
    activateDelivery,
    deactivateDelivery,
    useSavedAddress,
    changeAddress,
    confirmFlow,
    confirmWithGeocode,
  };
}
