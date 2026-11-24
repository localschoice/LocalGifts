import React, { useEffect, useState } from "react";
import { X, AlertCircle, Loader2, MapPin, Home, Briefcase, Dumbbell, Tag } from "lucide-react";
import "../styles/AddressConfirmSheet.css";
import { useCmsPage } from "../hooks/useCms";

// Editable draft fields, in display order — matches the PDF mockup's
// "Bevestig of bewerk adres" screen (street, house number, addition,
// postcode, city; country shown as a fixed code, not free text).
const FIELD_DEFS = [
  { key: "street", labelKey: "street_label", fallback: "Street" },
  { key: "houseNumber", labelKey: "house_number_label", fallback: "House number" },
  { key: "addition", labelKey: "addition_label", fallback: "Addition (optional)" },
  { key: "postalCode", labelKey: "postal_code_label", fallback: "Postcode" },
  { key: "city", labelKey: "city_label", fallback: "City" },
];

// Home/Work/Sport/Other/Custom per the spec — used only in mode="saved" (My LC
// address book entries), never for the plain active-address confirm flow.
const LABEL_OPTIONS = [
  { value: "home", Icon: Home, labelKey: "label_home", fallback: "Home" },
  { value: "work", Icon: Briefcase, labelKey: "label_work", fallback: "Work" },
  { value: "sport", Icon: Dumbbell, labelKey: "label_sport", fallback: "Sport" },
  { value: "other", Icon: Tag, labelKey: "label_other", fallback: "Other" },
  { value: "custom", Icon: Tag, labelKey: "label_custom", fallback: "Custom" },
];

// Reusable across every "use my location" / "add address" entry point in the
// app — self-fetches its own CMS copy (prefix "address") rather than relying
// on whatever page prefix happens to be mounted around it.
//
// mode="active" (default): plain confirm -> becomes the active address.
// mode="saved": also shows the Home/Work/Sport/Other/Custom label picker and
// an "isDefault" toggle — used from My LC's Address settings for creating or
// editing a permanently saved address. The caller decides what onConfirm's
// draft turns into (PUT /active-address vs POST/PATCH /addresses); this
// component only collects the fields.
const AddressConfirmSheet = ({
  open,
  loading,
  detected,
  geoError,
  confirming,
  confirmError,
  onConfirm,
  onClose,
  onRetryManual,
  mode = "active",
  // Delivery's "no exceptions" rule (brief §5) requires street + house number +
  // postcode/city before confirming — the default flow only soft-warns on a missing
  // house number, so callers opening this for a delivery address pass this to make
  // it a hard blocker instead.
  requireHouseNumber = false,
}) => {
  const t = useCmsPage("address");
  const [draft, setDraft] = useState(detected);

  // Re-seed the editable draft whenever a fresh detected/manual address
  // comes in — but never while the user is mid-edit of the same one.
  useEffect(() => {
    setDraft(detected);
  }, [detected]);

  if (!open) return null;

  const setField = (key, value) => setDraft((d) => ({ ...(d ?? {}), [key]: value }));

  const missingHouseNumber = !!draft && !draft.houseNumber?.trim();
  const isSavedMode = mode === "saved";
  const customLabelMissing = isSavedMode && draft?.labelType === "custom" && !draft?.customLabel?.trim();
  const canConfirm =
    !!draft &&
    draft.street?.trim() &&
    draft.postalCode?.trim() &&
    draft.city?.trim() &&
    !customLabelMissing &&
    !(requireHouseNumber && missingHouseNumber);

  return (
    <div className="lc-addr-overlay" onClick={onClose}>
      <div className="lc-addr-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="lc-addr-handle" />
        <div className="lc-addr-header">
          <p className="lc-addr-title">
            <MapPin size={16} strokeWidth={2} color="var(--lc-gold-bright)" />
            {isSavedMode ? t("save_title", "Save an address") : t("confirm_title", "Confirm your address")}
          </p>
          <button type="button" className="lc-addr-close" onClick={onClose} aria-label="Close">
            <X size={18} strokeWidth={2.2} />
          </button>
        </div>

        {loading ? (
          <div className="lc-addr-status">
            <Loader2 size={18} strokeWidth={2} className="lc-addr-spinner" />
            {t("locating_address_label", "Finding your address…")}
          </div>
        ) : geoError ? (
          <div className="lc-addr-status lc-addr-status--error">
            <AlertCircle size={16} strokeWidth={2} />
            <span>
              {t("geocode_failed_label", "Couldn't detect your address automatically.")}
              {onRetryManual && (
                <button type="button" className="lc-addr-inline-link" onClick={onRetryManual}>
                  {t("enter_manually_label", "Enter it manually")}
                </button>
              )}
            </span>
          </div>
        ) : (
          <>
            <p className="lc-addr-hint">
              {t(
                "confirm_hint",
                "We found the closest matching address — check and edit it before it's used.",
              )}
            </p>
            <div className="lc-addr-fields">
              {FIELD_DEFS.map(({ key, labelKey, fallback }) => (
                <label key={key} className="lc-addr-field">
                  <span>{t(labelKey, fallback)}</span>
                  <input
                    type="text"
                    value={draft?.[key] ?? ""}
                    onChange={(e) => setField(key, e.target.value)}
                    autoComplete="off"
                  />
                </label>
              ))}
              <label className="lc-addr-field">
                <span>{t("country_label", "Country")}</span>
                <input
                  type="text"
                  maxLength={2}
                  value={draft?.countryCode ?? ""}
                  onChange={(e) => setField("countryCode", e.target.value.toUpperCase())}
                  autoComplete="off"
                />
              </label>
            </div>
            {missingHouseNumber && (
              <p className="lc-addr-warning">
                {requireHouseNumber
                  ? t(
                      "missing_house_number_required_label",
                      "House number is required for delivery — add one to continue.",
                    )
                  : t(
                      "missing_house_number_label",
                      "No house number detected — add one before using this address for delivery.",
                    )}
              </p>
            )}

            {isSavedMode && (
              <div className="lc-addr-label-section">
                <span className="lc-addr-label-heading">{t("label_heading", "Label")}</span>
                <div className="lc-addr-label-chips">
                  {LABEL_OPTIONS.map(({ value, Icon, labelKey, fallback }) => (
                    <button
                      key={value}
                      type="button"
                      className={`lc-addr-label-chip${draft?.labelType === value ? " lc-addr-label-chip--active" : ""}`}
                      onClick={() => setField("labelType", value)}
                    >
                      <Icon size={14} strokeWidth={2} />
                      {t(labelKey, fallback)}
                    </button>
                  ))}
                </div>
                {draft?.labelType === "custom" && (
                  <input
                    type="text"
                    className="lc-addr-custom-label-input"
                    placeholder={t("custom_label_placeholder", "Name this address")}
                    value={draft?.customLabel ?? ""}
                    onChange={(e) => setField("customLabel", e.target.value)}
                    autoComplete="off"
                  />
                )}
                <label className="lc-addr-default-toggle">
                  <input
                    type="checkbox"
                    checked={!!draft?.isDefault}
                    onChange={(e) => setField("isDefault", e.target.checked)}
                  />
                  {t("set_default_label", "Set as default address")}
                </label>
              </div>
            )}

            {confirmError && (
              <p className="lc-addr-warning">
                {confirmError?.data?.message ?? confirmError.message}
              </p>
            )}
            <button
              type="button"
              className="lc-addr-confirm-btn"
              disabled={!canConfirm || confirming}
              onClick={() => onConfirm(draft)}
            >
              {confirming
                ? t("saving_label", "Saving…")
                : isSavedMode
                  ? t("save_cta", "Save address")
                  : t("confirm_cta", "Confirm address")}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default AddressConfirmSheet;
