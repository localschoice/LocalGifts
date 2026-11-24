import { useState, useMemo, useEffect, useRef } from "react";
import {
  MapPin,
  ChevronDown,
  Clock,
  CalendarDays,
  ScanLine,
  Activity,
  CreditCard,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Check,
  Lock,
  Zap,
  ArrowLeft,
  RefreshCcw,
  HelpCircle,
} from "lucide-react";
import "../styles/VendorClaimDetail.css";
import { useVendorClaims, useAcceptClaim, useRejectClaim } from "../hooks/useVendorClaims";
import BenefitImage from "../components/BenefitImage";
import { useCmsPage } from "../hooks/useCms";

// Claims expire 1 hour after creation, mirrored here only as a fallback for
// claims fetched before the API started returning `expires_at`.
const CLAIM_EXPIRY_MS = 60 * 60 * 1000;

function getSecondsLeft(claim) {
  if (!claim?.created_at) return 0;
  const expiresAt = claim.expires_at
    ? new Date(claim.expires_at).getTime()
    : new Date(claim.created_at).getTime() + CLAIM_EXPIRY_MS;
  return Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
}

function getPathParts() {
  const parts = window.location.pathname.split("/");
  // /vendor/claims/:token/:claimId
  return { dashboardToken: parts[3] || null, claimId: parts[4] || null };
}

function getLocationFromQuery() {
  return new URLSearchParams(window.location.search).get("location") || "";
}

// "Active" = still pending and not past its API-provided expiry window.
function isClaimActive(claim) {
  return claim.status === "pending" && getSecondsLeft(claim) > 0;
}

// Most recently created ACTIVE claim, optionally scoped to one location ("" = all).
function pickLatestClaim(claims, locationId) {
  const pool = (locationId ? claims.filter((c) => c.location_id === locationId) : claims)
    .filter(isClaimActive);
  if (!pool.length) return null;
  return pool.reduce((latest, c) =>
    !latest || new Date(c.created_at) > new Date(latest.created_at) ? c : latest
  , null);
}

// Pass validity end date, taken straight from the API's pass_valid_until
// (the pass's own activation-time expiration_date, not derived from the claim).
function getPassValidUntil(claim) {
  return claim?.pass_valid_until ? new Date(claim.pass_valid_until) : null;
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function formatCountdown(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const STATUS_LABELS = { pending: "Pending", accepted: "Accepted", rejected: "Rejected" };

const USAGE_LIMIT_LABELS = {
  once: "1x per member",
  per_day: "1x per member per day",
  unlimited: "Unlimited",
};

function formatMinSpend(minSpend) {
  if (minSpend === null || minSpend === undefined || minSpend === "") return null;
  const amount = Number(minSpend);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(amount);
}

const StatusPill = ({ status }) => (
  <span className={`vcd-status-pill vcd-status-pill--${status}`}>
    {STATUS_LABELS[status] || status}
  </span>
);

const VendorClaimDetailPage = () => {
  const t = useCmsPage("vendor_claims");
  const PASS_LABELS = {
    "3days": t("pass_3days", "3 Days"),
    "3weeks": t("pass_3weeks", "3 Weeks"),
    "3months": t("pass_3months", "3 Months"),
    "1year": t("pass_1year", "1 Year"),
  };

  const { dashboardToken } = useMemo(() => getPathParts(), []);
  const { data, isLoading, error, refetch } = useVendorClaims(dashboardToken);
  const acceptClaim = useAcceptClaim(dashboardToken);
  const rejectClaim = useRejectClaim(dashboardToken);

  const [resolving, setResolving] = useState(null); // "accept" | "reject"
  const [actionError, setActionError] = useState(null);
  const [tableNumber, setTableNumber] = useState("");
  const [selectedClaimId, setSelectedClaimId] = useState(() => getPathParts().claimId);
  const [selectedLocationId, setSelectedLocationId] = useState(getLocationFromQuery);
  const [noClaimsForLocation, setNoClaimsForLocation] = useState(false);

  const allClaims = useMemo(() => {
    if (!data) return [];
    return [
      ...(data.pending || []),
      ...(data.todayResolved || []),
      ...(data.history || []),
    ];
  }, [data]);

  const claim = useMemo(
    () => allClaims.find((c) => String(c.id) === String(selectedClaimId)) || null,
    [allClaims, selectedClaimId]
  );

  const isPending = claim?.status === "pending";

  const [secondsLeft, setSecondsLeft] = useState(() => getSecondsLeft(claim));
  useEffect(() => {
    if (!isPending) return;
    setSecondsLeft(getSecondsLeft(claim));
    const interval = setInterval(() => {
      setSecondsLeft(getSecondsLeft(claim));
    }, 1000);
    return () => clearInterval(interval);
  }, [isPending, claim?.created_at, claim?.expires_at, selectedClaimId]);

  const isExpired = isPending && secondsLeft === 0;
  const passValidUntil = useMemo(() => getPassValidUntil(claim), [claim]);

  // First load: sync the location pill to the opened claim's own location,
  // unless the URL already pinned one (e.g. arrived here via the location dropdown).
  const didInitLocationRef = useRef(false);
  useEffect(() => {
    if (didInitLocationRef.current || !claim) return;
    didInitLocationRef.current = true;
    if (!getLocationFromQuery() && claim.location_id) {
      setSelectedLocationId(claim.location_id);
    }
  }, [claim]);

  const goBack = () => {
    if (dashboardToken) window.location.href = `/vendor/claims/${dashboardToken}`;
    else window.history.back();
  };

  // Switching location stays on this page — it jumps straight to that location's
  // most recent claim instead of bouncing back to the list.
  const handleSelectLocation = (locationId) => {
    setSelectedLocationId(locationId);
    const latest = pickLatestClaim(allClaims, locationId);
    const q = locationId ? `?location=${locationId}` : "";
    if (latest) {
      setNoClaimsForLocation(false);
      setSelectedClaimId(latest.id);
      window.history.replaceState(null, "", `/vendor/claims/${dashboardToken}/${latest.id}${q}`);
    } else {
      setNoClaimsForLocation(true);
      setSelectedClaimId(null);
      window.history.replaceState(null, "", `/vendor/claims/${dashboardToken}${q}`);
    }
  };

  const handleAction = async (action) => {
    if (!claim || isExpired) return;
    setActionError(null);
    setResolving(action);
    try {
      const payload = { claimId: claim.id, tableNumber: tableNumber.trim() };
      if (action === "accept") await acceptClaim.mutateAsync(payload);
      else await rejectClaim.mutateAsync(payload);
      setTableNumber("");
      await refetch();
    } catch (err) {
      if (err.status === 409) {
        setActionError(t("error_conflict", "This claim was already resolved — refreshing."));
        refetch();
      } else {
        setActionError(err.message || t("error_generic", "Something went wrong. Please try again."));
      }
    } finally {
      setResolving(null);
    }
  };

  const navbarProps = {
    locations: data?.locations || [],
    partnerName: data?.partner?.name,
    currentLocationId: selectedLocationId,
    onSelectLocation: handleSelectLocation,
    onBrandClick: goBack,
  };

  if (isLoading && !data) {
    return (
      <div className="vcd-page">
        <Navbar {...navbarProps} />
        <div className="vcd-body">
          <div className="vcd-loading">{t("loading", "Loading claim…")}</div>
        </div>
      </div>
    );
  }

  if (error || (!isLoading && !claim && !noClaimsForLocation)) {
    return (
      <div className="vcd-page">
        <Navbar {...navbarProps} />
        <div className="vcd-body">
          <button type="button" className="vcd-back-link" onClick={goBack}>
            <ArrowLeft size={16} />
            {t("back_to_claims", "Back to claims")}
          </button>
          <div className="vcd-not-found">
            {t("claim_not_found", "Claim not found. It may have been removed or the link is invalid.")}
          </div>
        </div>
      </div>
    );
  }

  if (noClaimsForLocation && !claim) {
    return (
      <div className="vcd-page">
        <Navbar {...navbarProps} />
        <div className="vcd-body">
          <button type="button" className="vcd-back-link" onClick={goBack}>
            <ArrowLeft size={16} />
            {t("back_to_claims", "Back to claims")}
          </button>
          <div className="vcd-not-found">
            {t("no_claims_for_location", "No active benefit claims for this location right now.")}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="vcd-page">
      <Navbar {...navbarProps} />

      <div className="vcd-body">
        <button type="button" className="vcd-back-link" onClick={goBack}>
          <ArrowLeft size={16} />
          {t("back_to_claims", "Back to claims")}
        </button>

        {actionError && (
          <div className="vcd-error-banner">
            <span>{actionError}</span>
            <button type="button" onClick={() => setActionError(null)} aria-label="Dismiss">×</button>
          </div>
        )}

        <div className="vcd-header-row">
          <div className="vcd-header-left">
            <h1 className="vcd-title">
              {isPending
                ? t("title_pending", "Pending Benefit Claim")
                : t("title_resolved", "Benefit Claim")}
            </h1>
            {isPending && (
              <span className={`vcd-expiry${secondsLeft === 0 ? " vcd-expiry--expired" : ""}`}>
                <Clock size={13} />
                {secondsLeft === 0
                  ? t("expired", "Expired")
                  : `${t("expires_in", "Expires in")} ${formatCountdown(secondsLeft)}`}
              </span>
            )}
          </div>
          <div className="vcd-claim-id-group">
            <span>{t("claim_id_label", "Claim ID")}</span>
            <span className="vcd-claim-id-value">#{String(claim.id).slice(0, 12)}</span>
          </div>
        </div>

        <div className="vcd-grid">
          <div className="vcd-col">
            {/* ── Member card ── */}
            <div className="vcd-card">
              <p className="vcd-card-label">{t("member_label", "Member")}</p>
              <div className="vcd-member-row">
                <div className="vcd-member-identity">
                  {claim.customer_avatar ? (
                    <img src={claim.customer_avatar} alt="" className="vcd-member-avatar" />
                  ) : (
                    <div className="vcd-member-avatar vcd-member-avatar--fallback">
                      <CreditCard size={18} />
                    </div>
                  )}
                  <div>
                    <p className="vcd-member-name">{claim.customer_name}</p>
                    <span className="vcd-pass-active-badge">
                      <CheckCircle2 size={13} />
                      {t("pass_active", "Pass active")}
                    </span>
                  </div>
                </div>
                <div className="vcd-pass-box">
                  <CreditCard size={18} className="vcd-pass-box-icon" />
                  <div>
                    <div className="vcd-pass-box-title">
                      {PASS_LABELS[claim.pass_type] || claim.pass_type} {t("pass_suffix", "pass")}
                    </div>
                    <div className="vcd-pass-box-sub">
                      {passValidUntil
                        ? `${t("pass_valid_until_label", "Valid until")} ${formatDate(passValidUntil)}`
                        : t("pass_valid_label", "Valid pass")}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Benefit card ── */}
            <div className="vcd-card">
              <div className="vcd-benefit-row">
                <div className="vcd-benefit-img-wrap">
                  <BenefitImage
                    src={claim.deal_image || claim.image || claim.image_url || null}
                    alt={claim.deal_title}
                    className="vcd-benefit-img"
                    iconSize={24}
                  />
                </div>
                <div className="vcd-benefit-body">
                  <h2 className="vcd-benefit-title">{claim.deal_title}</h2>
                  <span className="vcd-benefit-badge">
                    <Zap size={11} />
                    {claim.deal_type || t("instant_benefit", "Instant Benefit")}
                  </span>
                  <p className="vcd-benefit-desc">
                    {claim.deal_description || t("benefit_desc_fallback", "No description provided for this benefit.")}
                  </p>
                  <div className="vcd-benefit-details-grid">
                    <div className="vcd-benefit-detail">
                      <span className="vcd-benefit-detail-label"><Clock size={13} />{t("valid_label", "Valid")}</span>
                      <span className="vcd-benefit-detail-value">{claim.deal_valid_when || t("valid_value", "Every day")}</span>
                    </div>
                    <div className="vcd-benefit-detail">
                      <span className="vcd-benefit-detail-label"><CreditCard size={13} />{t("min_spend_label", "Min. spend")}</span>
                      <span className="vcd-benefit-detail-value">{formatMinSpend(claim.deal_min_spend) || t("min_spend_value", "None")}</span>
                    </div>
                    <div className="vcd-benefit-detail">
                      <span className="vcd-benefit-detail-label"><RefreshCcw size={13} />{t("usage_limit_label", "Usage limit")}</span>
                      <span className="vcd-benefit-detail-value">
                        {USAGE_LIMIT_LABELS[claim.deal_usage_limit_type] || t("usage_limit_value", "1x per member per visit")}
                      </span>
                    </div>
                    <div className="vcd-benefit-detail">
                      <span className="vcd-benefit-detail-label"><HelpCircle size={13} />{t("terms_label", "Terms")}</span>
                      <span className="vcd-benefit-detail-value">{claim.deal_terms || t("terms_value", "Not combinable with other offers")}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="vcd-col">
            {/* ── Claim details ── */}
            <div className="vcd-card">
              <p className="vcd-card-label">{t("claim_details_label", "Claim details")}</p>
              <div className="vcd-detail-grid">
                <div className="vcd-detail-row">
                  <span className="vcd-detail-label"><CalendarDays size={14} />{t("date_label", "Date")}</span>
                  <span className="vcd-detail-value">{formatDate(claim.created_at)}</span>
                </div>
                <div className="vcd-detail-row">
                  <span className="vcd-detail-label"><Clock size={14} />{t("time_label", "Time")}</span>
                  <span className="vcd-detail-value">{formatTime(claim.created_at)}</span>
                </div>
                <div className="vcd-detail-row">
                  <span className="vcd-detail-label"><ScanLine size={14} />{t("action_label", "Action")}</span>
                  <span className="vcd-detail-value">{t("action_value", "Scan")}</span>
                </div>
                <div className="vcd-detail-row">
                  <span className="vcd-detail-label"><Activity size={14} />{t("status_label", "Status")}</span>
                  <StatusPill status={claim.status} />
                </div>
              </div>
            </div>

            {/* ── Vendor input ── */}
            <div className="vcd-card">
              <p className="vcd-card-label">{t("vendor_input_label", "Vendor input (optional)")}</p>
              <label className="vcd-input-label" htmlFor="vcd-table-number">
                {t("table_number_label", "Table number (optional)")}
              </label>
              <input
                id="vcd-table-number"
                type="text"
                className="vcd-input"
                placeholder={t("table_number_placeholder", "E.g. 12")}
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
              />
            </div>
          </div>
        </div>

        {isPending ? (
          <div className="vcd-footer-row">
            <div className="vcd-footer-note">
              <Lock size={13} />
              {isExpired
                ? t("footer_note_expired", "This claim has expired and can no longer be actioned.")
                : t("footer_note", "Always check the pass and the member's identity")}
            </div>
            <div className="vcd-actions">
              <button
                type="button"
                className="vcd-action-btn vcd-action-btn--reject"
                onClick={() => handleAction("reject")}
                disabled={!!resolving || isExpired}
              >
                <span className="vcd-action-btn-text">
                  <span className="vcd-action-btn-title">
                    <XCircle size={15} style={{ marginRight: 6, verticalAlign: -2 }} />
                    {resolving === "reject" ? t("rejecting", "Rejecting…") : t("reject_cta", "Reject")}
                  </span>
                  <span className="vcd-action-btn-sub">
                    {isExpired ? t("expired", "Expired") : t("reject_sub", "Decline the claim")}
                  </span>
                </span>
                <ChevronRight size={16} />
              </button>
              <button
                type="button"
                className="vcd-action-btn vcd-action-btn--accept"
                onClick={() => handleAction("accept")}
                disabled={!!resolving || isExpired}
              >
                <span className="vcd-action-btn-text">
                  <span className="vcd-action-btn-title">
                    <CheckCircle2 size={15} style={{ marginRight: 6, verticalAlign: -2 }} />
                    {resolving === "accept" ? t("accepting", "Accepting…") : t("accept_cta", "Accept")}
                  </span>
                  <span className="vcd-action-btn-sub">
                    {isExpired ? t("expired", "Expired") : t("accept_sub", "Accept and mark the benefit as used")}
                  </span>
                </span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        ) : (
          <div className={`vcd-resolved-banner vcd-resolved-banner--${claim.status}`}>
            {claim.status === "accepted" ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
            {claim.status === "accepted"
              ? t("resolved_accepted", "This claim has been accepted.")
              : t("resolved_rejected", "This claim has been rejected.")}
          </div>
        )}
      </div>
    </div>
  );
};

const Navbar = ({ locations, partnerName, currentLocationId, onSelectLocation, onBrandClick }) => {
  const currentLocationName = currentLocationId
    ? locations.find((loc) => loc.id === currentLocationId)?.name || partnerName || "Location"
    : "All locations";

  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    const handleKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const goToLocation = (locationId) => {
    setOpen(false);
    onSelectLocation(locationId);
  };

  return (
    <div className="vcd-navbar">
      <div className="vcd-navbar-left">
        <button type="button" className="vcd-brand vcd-brand--clickable" onClick={onBrandClick}>
          <MapPin size={16} />
          LOCALS CHOICE
        </button>
        {locations.length > 0 ? (
          <div className="vcd-location-dropdown" ref={rootRef}>
            <button
              type="button"
              className="vcd-location-pill vcd-location-pill--button"
              onClick={() => setOpen((o) => !o)}
              aria-haspopup="listbox"
              aria-expanded={open}
            >
              {currentLocationName}
              <ChevronDown size={14} className={open ? "vcd-chevron--open" : ""} />
            </button>
            {open && (
              <div className="vcd-location-menu" role="listbox">
                <button
                  type="button"
                  className={`vcd-location-option${currentLocationId === "" ? " vcd-location-option--active" : ""}`}
                  role="option"
                  aria-selected={currentLocationId === ""}
                  onClick={() => goToLocation("")}
                >
                  All locations
                  {currentLocationId === "" && <Check size={14} />}
                </button>
                {locations.map((loc) => (
                  <button
                    type="button"
                    key={loc.id}
                    className={`vcd-location-option${currentLocationId === loc.id ? " vcd-location-option--active" : ""}`}
                    role="option"
                    aria-selected={currentLocationId === loc.id}
                    onClick={() => goToLocation(loc.id)}
                  >
                    {loc.name}
                    {currentLocationId === loc.id && <Check size={14} />}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="vcd-location-pill">
            {partnerName || "Location"}
          </div>
        )}
      </div>
    </div>
  );
};

export default VendorClaimDetailPage;
