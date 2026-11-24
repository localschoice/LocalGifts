import React, { useState } from "react";
import { ArrowLeft, MapPin, Home, Briefcase, Dumbbell, Tag, Pencil, Trash2 } from "lucide-react";
import "../styles/Settings.css";
import "../styles/AddressSettings.css";
import { useCmsPage } from "../hooks/useCms";
import { searchAddressStructured } from "../lib/geocoding";
import {
  useActiveAddress,
  useSetActiveAddress,
  useSavedAddresses,
  useCreateAddress,
  useUpdateAddress,
  useDeleteAddress,
  useSetActiveFromSaved,
} from "../hooks/useAddress";
import AddressConfirmSheet from "../components/AddressConfirmSheet";

const LABEL_META = {
  home: { Icon: Home, fallback: "Home" },
  work: { Icon: Briefcase, fallback: "Work" },
  sport: { Icon: Dumbbell, fallback: "Sport" },
  other: { Icon: Tag, fallback: "Other" },
  custom: { Icon: Tag, fallback: "Custom" },
};

const BLANK_DRAFT = {
  latitude: null,
  longitude: null,
  formattedAddress: "",
  street: "",
  houseNumber: "",
  addition: null,
  postalCode: "",
  city: "",
  countryCode: "",
  labelType: "home",
  customLabel: "",
  isDefault: false,
};

// My LC -> Address settings (05_LC_Address_Requirements_NL_EN.pdf "Adresinstellingen").
// Two independent things live here, per the spec's own "don't conflate" rule:
// the customer's one active address (editable in place, not a saved entry),
// and the My LC address book (multiple labeled saved addresses, CRUD'd here).
const AddressSettings = ({ onNavigate, backPage = "dashboard" }) => {
  const t = useCmsPage("address");

  const { activeAddress } = useActiveAddress();
  const setActiveAddress = useSetActiveAddress();

  const { data: savedData, isLoading } = useSavedAddresses();
  const addresses = savedData?.addresses ?? [];

  const createAddress = useCreateAddress();
  const updateAddress = useUpdateAddress();
  const deleteAddress = useDeleteAddress();
  const setActiveFromSaved = useSetActiveFromSaved();

  // null (closed) | { mode: "active" | "saved", detected, editingId, thenActivate? }
  const [sheet, setSheet] = useState(null);
  const closeSheet = () => setSheet(null);
  // The saved address the user just asked to activate, held while we check
  // whether switching to it would silently drop an unsaved active address.
  const [pendingSwitch, setPendingSwitch] = useState(null);
  // Manual entry (typed, not picked off a map/geolocation) has no lat/lng —
  // the backend requires numeric coordinates, so a manual save geocodes the
  // typed address first. Separate from the mutations' own error so it can
  // show inline in the sheet without a failed request ever going out.
  const [geocodeError, setGeocodeError] = useState(null);
  const [geocoding, setGeocoding] = useState(false);

  const openEditActive = () => {
    if (!activeAddress) return;
    setGeocodeError(null);
    setSheet({ mode: "active", detected: activeAddress, editingId: null });
  };

  const openAddNew = () => {
    setGeocodeError(null);
    setSheet({
      mode: "saved",
      detected: { ...BLANK_DRAFT, isDefault: addresses.length === 0 },
      editingId: null,
    });
  };

  const openEditSaved = (addr) => {
    setGeocodeError(null);
    setSheet({ mode: "saved", detected: addr, editingId: addr.id });
  };

  const savingSaved = createAddress.isPending || updateAddress.isPending;
  const savedError = createAddress.error || updateAddress.error;
  const isActiveMode = sheet?.mode === "active";

  const handleSheetConfirm = async (draft) => {
    setGeocodeError(null);
    let { latitude, longitude } = draft;

    if (latitude == null || longitude == null) {
      setGeocoding(true);
      const query = [draft.street, draft.houseNumber, draft.postalCode, draft.city]
        .filter(Boolean)
        .join(" ");
      const hits = query ? await searchAddressStructured(query) : [];
      setGeocoding(false);
      if (hits[0]?.latitude != null && hits[0]?.longitude != null) {
        latitude = hits[0].latitude;
        longitude = hits[0].longitude;
      } else {
        setGeocodeError({
          message: t(
            "geocode_required_error",
            "Couldn't locate this address on the map — check the spelling or add more detail.",
          ),
        });
        return;
      }
    }

    // Always rebuilt from the current field values, never the original
    // geocoded string — there's no formattedAddress input for the user to
    // edit directly, so if any edit (e.g. changing the city on an already-
    // saved address) instead kept a stale cached string, the card would show
    // an address that no longer matches what was actually saved.
    const formattedAddress = [
      [draft.street, draft.houseNumber].filter(Boolean).join(" "),
      draft.addition,
      [draft.postalCode, draft.city].filter(Boolean).join(" "),
    ]
      .filter(Boolean)
      .join(", ");

    const base = {
      source: draft.source || "manual",
      latitude,
      longitude,
      formattedAddress,
      street: draft.street || "",
      houseNumber: draft.houseNumber || "",
      addition: draft.addition || null,
      postalCode: draft.postalCode || "",
      city: draft.city || "",
      countryCode: (draft.countryCode || "").toUpperCase(),
      confirmed: true,
      confirmedAt: new Date().toISOString(),
    };

    if (isActiveMode) {
      setActiveAddress.mutate(base, { onSuccess: closeSheet });
      return;
    }

    const payload = {
      ...base,
      labelType: draft.labelType,
      customLabel: draft.labelType === "custom" ? draft.customLabel?.trim() || "" : null,
      isDefault: !!draft.isDefault,
    };
    if (sheet.editingId) {
      updateAddress.mutate({ id: sheet.editingId, patch: payload }, { onSuccess: closeSheet });
    } else {
      const thenActivate = sheet.thenActivate;
      createAddress.mutate(payload, {
        onSuccess: () => {
          closeSheet();
          if (thenActivate) setActiveFromSaved.activate(thenActivate);
        },
      });
    }
  };

  const isSameAddress = (a, b) =>
    !!a && !!b && a.latitude === b.latitude && a.longitude === b.longitude && a.formattedAddress === b.formattedAddress;

  const isAddressSaved = (addr) => !!addr && addresses.some((a) => isSameAddress(a, addr));

  // Per the spec, an address only ever becomes permanent through an explicit
  // "save" action — so this never auto-saves anything. It just makes sure the
  // user gets a chance to, since switching away from an unsaved active
  // address otherwise loses it with no way back.
  const requestSetActive = (addr) => {
    if (activeAddress && !isSameAddress(activeAddress, addr) && !isAddressSaved(activeAddress)) {
      setPendingSwitch(addr);
      return;
    }
    setActiveFromSaved.activate(addr);
  };

  const switchWithoutSaving = () => {
    if (pendingSwitch) setActiveFromSaved.activate(pendingSwitch);
    setPendingSwitch(null);
  };

  const switchAfterSaving = () => {
    const toActivate = pendingSwitch;
    setPendingSwitch(null);
    setGeocodeError(null);
    setSheet({
      mode: "saved",
      detected: { ...activeAddress, labelType: "other", customLabel: "", isDefault: false },
      editingId: null,
      thenActivate: toActivate,
    });
  };

  const cancelSwitch = () => setPendingSwitch(null);

  return (
    <main className="set-page">
      <div className="set-wrap">
        <div className="set-head">
          <button
            type="button"
            className="set-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate(backPage)}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="set-title">{t("settings_title", "Address settings")}</h1>
        </div>

        <section className="addr-set-section">
          <h2 className="addr-set-section-title">{t("active_section_title", "Active address")}</h2>
          {activeAddress ? (
            <div className="addr-set-card addr-set-card--active">
              <MapPin size={18} strokeWidth={2} color="var(--lc-gold-bright)" />
              <div className="addr-set-card-body">
                <p className="addr-set-card-address">{activeAddress.formattedAddress}</p>
                <span className="addr-set-card-meta">
                  {t("active_badge", "Used across the app & checkout")}
                </span>
              </div>
              <div className="addr-set-card-actions">
                <button type="button" className="addr-set-text-btn" onClick={openEditActive}>
                  {t("edit_label", "Edit")}
                </button>
              </div>
            </div>
          ) : (
            <p className="addr-set-empty">
              {t(
                "no_active_address",
                'No active address yet — use "Use my current location" on Home to set one.',
              )}
            </p>
          )}
        </section>

        <section className="addr-set-section">
          <div className="addr-set-section-head">
            <h2 className="addr-set-section-title">{t("saved_section_title", "Saved addresses")}</h2>
            <button type="button" className="addr-set-add-btn" onClick={openAddNew}>
              {t("add_new_label", "+ Add new address")}
            </button>
          </div>

          {isLoading ? (
            <p className="addr-set-empty">{t("loading_label", "Loading…")}</p>
          ) : addresses.length === 0 ? (
            <p className="addr-set-empty">{t("no_saved_addresses", "No saved addresses yet.")}</p>
          ) : (
            <div className="addr-set-list">
              {addresses.map((addr) => {
                const meta = LABEL_META[addr.labelType] || LABEL_META.other;
                const { Icon } = meta;
                const isActiveOne = isSameAddress(activeAddress, addr);
                return (
                  <div key={addr.id} className="addr-set-card">
                    <Icon size={18} strokeWidth={2} color="var(--lc-gold-bright)" />
                    <div className="addr-set-card-body">
                      <p className="addr-set-card-label">
                        {addr.labelType === "custom"
                          ? addr.customLabel
                          : t(`label_${addr.labelType}`, meta.fallback)}
                        {addr.isDefault && (
                          <span className="addr-set-default-badge">{t("default_badge", "Default")}</span>
                        )}
                        {isActiveOne && (
                          <span className="addr-set-active-badge">{t("active_now_badge", "Active")}</span>
                        )}
                      </p>
                      <p className="addr-set-card-address">{addr.formattedAddress}</p>
                    </div>
                    <div className="addr-set-card-actions">
                      {!isActiveOne && (
                        <button
                          type="button"
                          className="addr-set-text-btn"
                          disabled={setActiveFromSaved.isPending}
                          onClick={() => requestSetActive(addr)}
                        >
                          {t("set_active_label", "Set as active")}
                        </button>
                      )}
                      <button
                        type="button"
                        className="addr-set-icon-btn"
                        aria-label="Edit"
                        onClick={() => openEditSaved(addr)}
                      >
                        <Pencil size={16} strokeWidth={2} />
                      </button>
                      <button
                        type="button"
                        className="addr-set-icon-btn"
                        aria-label="Delete"
                        disabled={deleteAddress.isPending}
                        onClick={() => deleteAddress.mutate(addr.id)}
                      >
                        <Trash2 size={16} strokeWidth={2} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {pendingSwitch && (
        <div className="lc-addr-overlay" onClick={cancelSwitch}>
          <div className="addr-set-switch-confirm" onClick={(e) => e.stopPropagation()}>
            <p className="addr-set-switch-confirm-title">
              {t("switch_confirm_title", "Save your current address first?")}
            </p>
            <p className="addr-set-switch-confirm-body">
              {t(
                "switch_confirm_body",
                "Your current active address isn't saved anywhere — switching now will lose it for good.",
              )}
            </p>
            <div className="addr-set-switch-confirm-actions">
              <button
                type="button"
                className="addr-set-switch-btn addr-set-switch-btn--primary"
                onClick={switchAfterSaving}
              >
                {t("switch_save_first_label", "Save it first")}
              </button>
              <button type="button" className="addr-set-switch-btn" onClick={switchWithoutSaving}>
                {t("switch_anyway_label", "Switch without saving")}
              </button>
              <button
                type="button"
                className="addr-set-switch-btn addr-set-switch-btn--ghost"
                onClick={cancelSwitch}
              >
                {t("cancel_label", "Cancel")}
              </button>
            </div>
          </div>
        </div>
      )}

      <AddressConfirmSheet
        open={!!sheet}
        loading={false}
        detected={sheet?.detected ?? null}
        geoError={null}
        mode={sheet?.mode ?? "active"}
        confirming={geocoding || (isActiveMode ? setActiveAddress.isPending : savingSaved)}
        confirmError={geocodeError || (isActiveMode ? setActiveAddress.error : savedError)}
        onConfirm={handleSheetConfirm}
        onClose={closeSheet}
      />
    </main>
  );
};

export default AddressSettings;
