import React, { useState } from "react";
import "../styles/LocationContextBar.css";
import AddressConfirmSheet from "./AddressConfirmSheet";
import { formatDistance } from "../utils/distance";
import {
  MapPin,
  Landmark,
  Navigation,
  Bike,
  ChevronDown,
  ChevronRight,
  Check,
  AlertCircle,
  Loader2,
  Pencil,
  ArrowLeft,
  X,
} from "lucide-react";

// One summary pill with four mutually-exclusive states — Area / Place / Nearby /
// Delivery — per the brief's §1: "Never show Area and current position as two
// competing active locations." Only one of the four is ever the active mode.
//
// Tapping the pill opens a small chooser first (Location vs Delivery), matching the
// UI contract's mockup where the Location screen (Area/Place only) and the Delivery
// address screen are two entirely separate screens, not tabs of one sheet. Nearby is
// reached from inside the Location screen as a plain link, same as the mockup.
//
// Area/Place/Nearby are controlled by the caller — since Module A, that's always
// LocationContext (see src/context/LocationContext.js), shared app-wide rather than
// owned per-page. `delivery` is likewise a single shared useDeliveryFlow() instance
// from that same context (not created here) — this component is now a pure
// presentational consumer of both, which is what lets Delivery mode/Area/City
// selection persist across page navigation instead of resetting with whichever
// page happened to render the bar before.
const LocationContextBar = ({
  displayAreas,
  activeArea,
  onSelectArea,
  cities,
  activeCity,
  onSelectCity,
  useNearest,
  locatingUser,
  locationError,
  onToggleNearest,
  delivery,
  locale,
  t,
  allCitiesLabel,
  // Compact icon-only trigger for the mobile header bar — opens the exact same
  // sheet, just without the room for the full "<Area> · <selection>" text.
  compact = false,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  // "chooser" | "location" | "area-list" | "place-list" | "delivery"
  const [screen, setScreen] = useState("chooser");

  const deliveryActive = delivery.deliveryOn;

  // An address just became active (new confirm, or a saved one picked and it
  // passed the area check) — the picker sheet has nothing left to do, close it
  // instead of leaving it open on an already-selected address.
  React.useEffect(() => {
    if (deliveryActive) setSheetOpen(false);
  }, [deliveryActive]);

  // "Change" (or "Deliver to a new address") opens AddressConfirmSheet — close the
  // picker sheet first so the two full-screen overlays never stack (AddressConfirmSheet
  // sits at a lower z-index and would otherwise render invisibly behind this one).
  React.useEffect(() => {
    if (delivery.confirmFlow.isOpen) setSheetOpen(false);
  }, [delivery.confirmFlow.isOpen]);

  const mode = deliveryActive ? "delivery" : useNearest ? "nearby" : activeCity ? "place" : "area";

  // Area/Place/Nearby render as one line, "<Area name> · <sub-selection>" (mockup
  // image 1) — only Delivery breaks that pattern with its own "DELIVER TO" label
  // line above the address, since there's no meaningful Area prefix for it.
  const areaName = activeArea?.name ?? "—";
  const oneLineValue = {
    area: `${areaName} · ${t("context_bar.all_label", "All")}`,
    place: `${areaName} · ${activeCity?.name ?? allCitiesLabel}`,
    nearby: `${areaName} · ${t("context_bar.near_me_label", "Near me")}`,
  }[mode];

  const deliveryLine = delivery.deliveryAddress
    ? `${delivery.deliveryAddress.customLabel || delivery.deliveryAddress.labelType || t("context_bar.delivery_label", "Home")} · ${
        [delivery.deliveryAddress.street, delivery.deliveryAddress.houseNumber].filter(Boolean).join(" ") ||
        delivery.deliveryAddress.formattedAddress
      }`
    : "—";

  // Tapping the pill always opens the chooser first — Delivery already active is the
  // one exception, since re-opening should go straight back to reviewing/changing the
  // address that's already selected rather than asking "Location or Delivery?" again.
  const openSheet = () => {
    setScreen(deliveryActive ? "delivery" : "chooser");
    setSheetOpen(true);
  };
  const closeSheet = () => setSheetOpen(false);

  const handlePickArea = (area) => {
    onSelectArea(area);
    if (!area.comingSoon) setScreen("location");
  };
  const handlePickCity = (city) => {
    onSelectCity(city);
    setScreen("location");
  };

  const screenTitle = {
    chooser: t("context_bar.chooser_title", "How do you want to browse?"),
    location: t("context_bar.location_title", "Location"),
    "area-list": t("context_bar.area_picker_title", "Choose an area"),
    "place-list": t("context_bar.place_picker_title", "Choose a place"),
    delivery: t("context_bar.delivery_title", "Delivery address"),
  }[screen];

  // Back goes one level up (area-list/place-list -> location; location/delivery ->
  // chooser); X always closes the whole sheet outright.
  const handleBack = () => {
    if (screen === "area-list" || screen === "place-list") setScreen("location");
    else setScreen("chooser");
  };

  return (
    <>
      {compact ? (
        <button
          type="button"
          className="lc-ctx-pill lc-ctx-pill--compact"
          onClick={openSheet}
          aria-label={mode === "delivery" ? `${t("context_bar.delivery_label", "Deliver to")}: ${deliveryLine}` : oneLineValue}
        >
          {mode === "delivery" ? (
            <Bike size={18} strokeWidth={1.75} color="var(--lc-gold-bright)" />
          ) : mode === "nearby" ? (
            <Navigation size={18} strokeWidth={1.75} color="var(--lc-gold-bright)" />
          ) : (
            <MapPin size={18} strokeWidth={1.75} color="var(--lc-gold-bright)" />
          )}
        </button>
      ) : (
        <button type="button" className="lc-ctx-pill" onClick={openSheet}>
          <span className="lc-ctx-pill-icon">
            {mode === "delivery" ? (
              <Bike size={18} strokeWidth={1.75} color="var(--lc-gold-bright)" />
            ) : mode === "nearby" ? (
              <Navigation size={18} strokeWidth={1.75} color="var(--lc-gold-bright)" />
            ) : (
              <MapPin size={18} strokeWidth={1.75} color="var(--lc-gold-bright)" />
            )}
          </span>
          {mode === "delivery" ? (
            <span className="lc-ctx-pill-text">
              <span className="lc-ctx-pill-label">{t("context_bar.delivery_label", "Deliver to")}</span>
              <span className="lc-ctx-pill-value">{deliveryLine}</span>
            </span>
          ) : (
            <span className="lc-ctx-pill-value-row">
              <span className="lc-ctx-pill-value">{oneLineValue}</span>
            </span>
          )}
          <ChevronDown size={16} strokeWidth={1.75} className="lc-ctx-pill-chevron" />
        </button>
      )}

      {sheetOpen && (
        <div className="lc-ctx-overlay" onClick={closeSheet}>
          <div className="lc-ctx-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="lc-ctx-sheet-header lc-ctx-sheet-header--nav">
              <div className="lc-ctx-handle" />
              <div className="lc-ctx-nav-row">
                {screen !== "chooser" ? (
                  <button type="button" className="lc-ctx-nav-btn" aria-label="Back" onClick={handleBack}>
                    <ArrowLeft size={18} strokeWidth={2} />
                  </button>
                ) : (
                  <span className="lc-ctx-nav-spacer" />
                )}
                <p className="lc-ctx-nav-title">{screenTitle}</p>
                <button type="button" className="lc-ctx-nav-btn" aria-label="Close" onClick={closeSheet}>
                  <X size={18} strokeWidth={2} />
                </button>
              </div>
            </div>

            <div className="lc-ctx-sheet-body">
              {screen === "chooser" && (
                <div className="lc-ctx-list">
                  <button type="button" className="lc-ctx-chooser-item" onClick={() => setScreen("location")}>
                    <MapPin size={20} strokeWidth={1.75} color="var(--lc-gold-bright)" />
                    <span className="lc-ctx-chooser-item-text">
                      <span className="lc-ctx-chooser-item-title">{t("context_bar.chooser_location", "Location")}</span>
                      <span className="lc-ctx-chooser-item-desc">
                        {t("context_bar.chooser_location_desc", "Browse by area, place or nearby")}
                      </span>
                    </span>
                    <ChevronRight size={18} strokeWidth={1.75} />
                  </button>
                  <button type="button" className="lc-ctx-chooser-item" onClick={() => setScreen("delivery")}>
                    <Bike size={20} strokeWidth={1.75} color="var(--lc-gold-bright)" />
                    <span className="lc-ctx-chooser-item-text">
                      <span className="lc-ctx-chooser-item-title">{t("context_bar.chooser_delivery", "Delivery")}</span>
                      <span className="lc-ctx-chooser-item-desc">
                        {t("context_bar.chooser_delivery_desc", "Get it delivered to your address")}
                      </span>
                    </span>
                    <ChevronRight size={18} strokeWidth={1.75} />
                  </button>
                </div>
              )}

              {screen === "location" && (
                <div className="lc-ctx-location-screen">
                  <button type="button" className="lc-ctx-nearby-link" onClick={onToggleNearest} disabled={locatingUser}>
                    {locatingUser ? (
                      <Loader2 size={16} strokeWidth={2} className="lc-ctx-spinner" />
                    ) : useNearest ? (
                      <Check size={16} strokeWidth={2.5} color="var(--lc-gold-bright)" />
                    ) : (
                      <Navigation size={16} strokeWidth={1.75} color="var(--lc-gold-bright)" />
                    )}
                    <span>
                      {locatingUser
                        ? t("context_bar.locating", "Locating…")
                        : useNearest
                          ? t("context_bar.nearest_active", "Nearest to you")
                          : t("context_bar.use_nearby", "Use my current location")}
                    </span>
                  </button>
                  {locationError && (
                    <p className="lc-ctx-error">
                      <AlertCircle size={14} strokeWidth={2} />
                      {locationError === "denied"
                        ? t("context_bar.location_denied", "Location access was denied — enable it in your browser settings.")
                        : locationError === "insecure"
                          ? t("context_bar.location_insecure", "Location requires a secure (https) connection.")
                          : t("context_bar.location_unavailable", "Couldn't determine your location — try again.")}
                    </p>
                  )}

                  <div className="lc-ctx-divider">
                    <span>{t("context_bar.manual_divider", "or choose manually")}</span>
                  </div>

                  <button type="button" className="lc-ctx-expand-row" onClick={() => setScreen("area-list")}>
                    <span className="lc-ctx-expand-row-text">
                      <span className="lc-ctx-expand-row-label">{t("context_bar.area_label", "Area")}</span>
                      <span className="lc-ctx-expand-row-value">{areaName}</span>
                    </span>
                    <ChevronRight size={18} strokeWidth={1.75} />
                  </button>
                  <button type="button" className="lc-ctx-expand-row" onClick={() => setScreen("place-list")}>
                    <span className="lc-ctx-expand-row-text">
                      <span className="lc-ctx-expand-row-label">{t("context_bar.place_label", "Place")}</span>
                      <span className="lc-ctx-expand-row-value">{activeCity?.name ?? allCitiesLabel}</span>
                    </span>
                    <ChevronRight size={18} strokeWidth={1.75} />
                  </button>

                  <button type="button" className="lc-ctx-apply-btn" onClick={closeSheet}>
                    {t("context_bar.apply_label", "Apply")}
                  </button>
                </div>
              )}

              {screen === "area-list" && (
                <div className="lc-ctx-list">
                  {displayAreas.map((area) => (
                    <button
                      key={area.id}
                      type="button"
                      className={`lc-ctx-list-item${area.id === activeArea?.id ? " lc-ctx-list-item--active" : ""}${area.comingSoon ? " lc-ctx-list-item--coming-soon" : ""}`}
                      onClick={() => handlePickArea(area)}
                    >
                      <MapPin size={16} strokeWidth={1.75} />
                      <span>{area.name}</span>
                      {area.comingSoon && (
                        <span className="lc-ctx-coming-soon-badge">
                          {locale === "nl" ? "Binnenkort" : "Coming Soon"}
                        </span>
                      )}
                      {area.id === activeArea?.id && !area.comingSoon && <Check size={16} strokeWidth={2.5} color="var(--lc-gold-bright)" />}
                    </button>
                  ))}
                </div>
              )}

              {screen === "place-list" && (
                <div className="lc-ctx-list">
                  <button
                    type="button"
                    className={`lc-ctx-list-item${!activeCity ? " lc-ctx-list-item--active" : ""}`}
                    onClick={() => handlePickCity(null)}
                  >
                    <Landmark size={16} strokeWidth={1.75} />
                    <span>{allCitiesLabel}</span>
                    {!activeCity && <Check size={16} strokeWidth={2.5} color="var(--lc-gold-bright)" />}
                  </button>
                  {cities.map((city) => (
                    <button
                      key={city.id}
                      type="button"
                      className={`lc-ctx-list-item${city.id === activeCity?.id ? " lc-ctx-list-item--active" : ""}`}
                      onClick={() => handlePickCity(city)}
                    >
                      <Landmark size={16} strokeWidth={1.75} />
                      <span>{city.name}</span>
                      {useNearest && city.distanceKm != null && (
                        <span className="lc-ctx-list-item-distance">{formatDistance(city.distanceKm, locale)}</span>
                      )}
                      {city.id === activeCity?.id && <Check size={16} strokeWidth={2.5} color="var(--lc-gold-bright)" />}
                    </button>
                  ))}
                </div>
              )}

              {screen === "delivery" && (
                <div className="lc-ctx-delivery">
                  {!delivery.isLoggedIn ? (
                    <p className="lc-ctx-nearby-hint">
                      {t("context_bar.delivery_login_required", "Log in to deliver to your address.")}
                    </p>
                  ) : deliveryActive && delivery.deliveryAddress ? (
                    <div className="lc-ctx-delivery-active-card">
                      <div className="lc-ctx-delivery-active-text">
                        <span className="lc-ctx-delivery-active-label">
                          {t("context_bar.delivering_to", "Delivering to")}
                        </span>
                        <span className="lc-ctx-delivery-active-address">
                          {delivery.deliveryAddress.formattedAddress}
                        </span>
                      </div>
                      <button type="button" className="lc-ctx-delivery-change-btn" onClick={delivery.changeAddress}>
                        <Pencil size={14} strokeWidth={2} />
                        {t("context_bar.change_label", "Change")}
                      </button>
                      <button
                        type="button"
                        className="lc-ctx-delivery-off-btn"
                        onClick={() => {
                          delivery.deactivateDelivery();
                        }}
                      >
                        {t("context_bar.turn_off_delivery", "Turn off delivery")}
                      </button>
                    </div>
                  ) : (
                    <>
                      {delivery.savedAddresses.length > 0 && (
                        <div className="lc-ctx-saved-list">
                          <p className="lc-ctx-saved-heading">{t("context_bar.saved_addresses", "Saved addresses")}</p>
                          {delivery.savedAddresses.map((saved) => (
                            <button
                              key={saved.id}
                              type="button"
                              className="lc-ctx-saved-item"
                              disabled={delivery.activatingSaved}
                              onClick={() => delivery.useSavedAddress(saved)}
                            >
                              <MapPin size={15} strokeWidth={1.75} color="var(--lc-gold-bright)" />
                              <span>
                                {saved.customLabel || saved.labelType} — {saved.street} {saved.houseNumber}, {saved.city}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      <button type="button" className="lc-ctx-delivery-new-btn" onClick={delivery.activateDelivery}>
                        <Bike size={16} strokeWidth={1.75} />
                        {t("context_bar.add_delivery_address", "Deliver to a new address")}
                      </button>
                      {delivery.checkingArea && (
                        <p className="lc-ctx-nearby-hint">
                          <Loader2 size={14} strokeWidth={2} className="lc-ctx-spinner" />
                          {t("context_bar.checking_area", "Checking delivery availability…")}
                        </p>
                      )}
                      {delivery.areaError === "outside_area" && (
                        <p className="lc-ctx-error">
                          <AlertCircle size={14} strokeWidth={2} />
                          {t(
                            "context_bar.outside_delivery_area",
                            "Sorry, we don't deliver to this address yet.",
                          )}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <AddressConfirmSheet
        open={delivery.confirmFlow.isOpen}
        loading={delivery.confirmFlow.loading}
        detected={delivery.confirmFlow.detected}
        geoError={delivery.confirmFlow.geoError}
        // "Saving…" covers both phases — the forward-geocode a manual entry needs
        // first, then the actual PUT — the customer only needs to know it's busy.
        confirming={delivery.confirmFlow.confirming || delivery.geocoding}
        confirmError={
          delivery.geocodeErrorKind === "no_address_found"
            ? { message: t("context_bar.no_address_found", "No address found — check street, house number and postcode.") }
            : delivery.geocodeErrorKind === "check_failed"
              ? { message: t("context_bar.address_check_failed", "Address check failed — please try again.") }
              : delivery.confirmFlow.confirmError
        }
        onConfirm={delivery.confirmWithGeocode}
        onClose={delivery.confirmFlow.close}
        requireHouseNumber
      />
    </>
  );
};

export default LocationContextBar;
