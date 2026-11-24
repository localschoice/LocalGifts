import { useState, useMemo, useEffect, useRef } from "react";
import "../styles/VendorClaims.css";
import { useVendorClaims } from "../hooks/useVendorClaims";
import { supabase } from "../lib/supabase";
import { Clock, CheckCircle2, XCircle, History } from "lucide-react";
import BenefitImage from "../components/BenefitImage";
import { useCmsPage } from "../hooks/useCms";

function getDashboardTokenFromPath() {
  const parts = window.location.pathname.split("/");
  return parts[3] || null;
}

function getLocationIdFromQuery() {
  return new URLSearchParams(window.location.search).get("location") || null;
}

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const Skeleton = ({ h = 60, r = 14 }) => (
  <div className="lc-vc-skeleton" style={{ height: h, borderRadius: r }} />
);

const STATUS_ICONS = {
  pending: Clock,
  accepted: CheckCircle2,
  rejected: XCircle,
};

const StatusBadge = ({ status }) => {
  const Icon = STATUS_ICONS[status];
  return (
    <span className={`lc-vc-badge lc-vc-badge--${status}`}>
      {Icon && <Icon size={11} />}
      {status}
    </span>
  );
};

const SectionHeader = ({ icon: Icon, label }) => (
  <div className="lc-vc-section-label-group">
    <span className="lc-vc-section-icon">
      <Icon size={15} />
    </span>
    <span className="lc-vc-section-label">{label}</span>
  </div>
);

const BrandBar = ({ t }) => (
  <div className="lc-vc-brand-bar">
    <div className="lc-vc-logo-mark">
      <img src="/logo-without-text-white-stripe.png" alt="LC" />
    </div>
    <div className="lc-vc-brand-text">
      <span className="lc-vc-brand-name">Locals Choice</span>
      <span className="lc-vc-brand-sub">{t("brand_sub", "Vendor Dashboard")}</span>
    </div>
  </div>
);

const VendorClaimsPage = () => {
  const t = useCmsPage("vendor_claims");
  const PASS_LABELS = {
    "3days": t("pass_3days", "3 Days"),
    "3weeks": t("pass_3weeks", "3 Weeks"),
    "3months": t("pass_3months", "3 Months"),
    "1year": t("pass_1year", "1 Year"),
  };
  const dashboardToken = useMemo(() => getDashboardTokenFromPath(), []);
  const [activeLocationId, setActiveLocationId] = useState(getLocationIdFromQuery); // null = "All"
  const [dateFilter, setDateFilter] = useState("");

  const locationId = activeLocationId ?? undefined;

  const { data, isLoading, error, refetch } = useVendorClaims(
    dashboardToken,
    locationId,
    dateFilter || undefined
  );

  const goToClaimDetail = (claimId) => {
    window.location.href = `/vendor/claims/${dashboardToken}/${claimId}`;
  };

  // Persist locations list so tabs don't vanish while re-fetching
  const [locations, setLocations] = useState([]);
  useEffect(() => {
    if (data?.locations?.length) setLocations(data.locations);
  }, [data?.locations]);

  // Keep a per-location pending count computed from the full (All) dataset
  const [pendingCounts, setPendingCounts] = useState({});
  useEffect(() => {
    if (activeLocationId !== null || !data?.pending) return;
    const counts = {};
    for (const claim of data.pending) {
      if (claim.location_id) {
        counts[claim.location_id] = (counts[claim.location_id] || 0) + 1;
      }
    }
    setPendingCounts(counts);
  }, [data?.pending, activeLocationId]);

  const allPendingCount = activeLocationId === null
    ? (data?.pending?.length ?? 0)
    : Object.values(pendingCounts).reduce((s, n) => s + n, 0);

  const channelRef = useRef(null);
  const partnerId = data?.partner?.id;

  useEffect(() => {
    if (!partnerId) return;

    channelRef.current = supabase
      .channel("vendor-claims-" + partnerId)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "claims",
          filter: `vendor_id=eq.${partnerId}`,
        },
        () => refetch()
      )
      .subscribe();

    return () => supabase.removeChannel(channelRef.current);
  }, [partnerId, refetch]);

  const showLocationName = activeLocationId === null;

  if (!dashboardToken) {
    return (
      <div className="lc-vc-page">
        <div className="lc-vc-inner">
          <BrandBar t={t} />
          <div className="lc-vc-empty">
            <h2>{t("invalid_link_title", "Invalid link")}</h2>
            <p>{t("invalid_link_body", "No dashboard token found in this URL.")}</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="lc-vc-page">
        <div className="lc-vc-inner">
          <BrandBar t={t} />
          <div className="lc-vc-empty">
            <h2>{t("not_found_title", "Dashboard not found")}</h2>
            <p>{t("not_found_body", "This link may be invalid or expired.")}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="lc-vc-page">
      <div className="lc-vc-inner">

        {/* ── Brand bar ── */}
        <BrandBar t={t} />

        {/* ── Header ── */}
        <div className="lc-vc-header">
          {isLoading && !data ? (
            <Skeleton h={40} r={8} />
          ) : (
            <>
              <h1 className="lc-vc-title">{data?.partner?.name}</h1>
              <div className="lc-vc-live-badge">
                <span className="lc-vc-live-dot" />
                {t("live_label", "Live")}
              </div>
            </>
          )}
        </div>

        {/* ── Location tabs ── */}
        {locations.length > 0 && (
          <div className="lc-vc-tabs">
            <button
              className={`lc-vc-tab${activeLocationId === null ? " lc-vc-tab--active" : ""}`}
              onClick={() => setActiveLocationId(null)}
            >
              {t("tab_all", "All")}
              {allPendingCount > 0 && (
                <span className="lc-vc-tab-badge">{allPendingCount}</span>
              )}
            </button>
            {locations.map((loc) => {
              const count = pendingCounts[loc.id] || 0;
              return (
                <button
                  key={loc.id}
                  className={`lc-vc-tab${activeLocationId === loc.id ? " lc-vc-tab--active" : ""}`}
                  onClick={() => setActiveLocationId(loc.id)}
                >
                  {loc.name}
                  {count > 0 && (
                    <span className="lc-vc-tab-badge">{count}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* ── Pending claims ── */}
        <section className="lc-vc-section">
          <SectionHeader icon={Clock} label={t("section_pending", "Pending Claims")} />
          {isLoading ? (
            Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} />)
          ) : data?.pending?.length === 0 ? (
            <p className="lc-vc-empty-text">{t("empty_pending", "No pending claims.")}</p>
          ) : (
            data?.pending?.map((claim) => (
              <div
                key={claim.id}
                className="lc-vc-claim-card lc-vc-claim-card--clickable"
                role="button"
                tabIndex={0}
                onClick={() => goToClaimDetail(claim.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") goToClaimDetail(claim.id);
                }}
              >
                <div className="lc-vc-claim-img-wrap">
                  <BenefitImage
                    src={claim.deal_image || claim.image || claim.image_url || null}
                    alt={claim.deal_title}
                    className="lc-vc-claim-img"
                    iconSize={20}
                  />
                </div>
                <div className="lc-vc-claim-body">
                  <div className="lc-vc-claim-info">
                    <span className="lc-vc-claim-title">{claim.deal_title}</span>
                    <StatusBadge status="pending" />
                    <span className="lc-vc-claim-type">{claim.deal_type}</span>
                  </div>
                  <div className="lc-vc-claim-meta">
                    {showLocationName && claim.location_name && (
                      <>
                        <span className="lc-vc-claim-location">{claim.location_name}</span>
                        <span>·</span>
                      </>
                    )}
                    <span>{claim.customer_name}</span>
                    <span>·</span>
                    <span>{PASS_LABELS[claim.pass_type] || claim.pass_type} {t("pass_suffix", "pass")}</span>
                    <span>·</span>
                    <span>{formatTime(claim.created_at)}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </section>

        {/* ── Today resolved ── */}
        <section className="lc-vc-section">
          <SectionHeader icon={CheckCircle2} label={t("section_today", "Today")} />
          {isLoading ? (
            Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} h={44} />)
          ) : data?.todayResolved?.length === 0 ? (
            <p className="lc-vc-empty-text">{t("empty_today", "No resolved claims today.")}</p>
          ) : (
            data?.todayResolved?.map((claim) => (
              <div
                key={claim.id}
                className="lc-vc-resolved-row lc-vc-resolved-row--clickable"
                role="button"
                tabIndex={0}
                onClick={() => goToClaimDetail(claim.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") goToClaimDetail(claim.id);
                }}
              >
                <div className="lc-vc-resolved-img-wrap">
                  <BenefitImage
                    src={claim.deal_image || claim.image || claim.image_url || null}
                    alt={claim.deal_title}
                    className="lc-vc-resolved-img"
                    iconSize={14}
                  />
                </div>
                {showLocationName && claim.location_name && (
                  <span className="lc-vc-claim-location">{claim.location_name}</span>
                )}
                <span className="lc-vc-claim-title">{claim.deal_title}</span>
                <StatusBadge status={claim.status} />
                <span className="lc-vc-resolved-time">{formatTime(claim.resolved_at)}</span>
              </div>
            ))
          )}
        </section>

        {/* ── History ── */}
        <section className="lc-vc-section">
          <div className="lc-vc-section-label-row">
            <SectionHeader icon={History} label={t("section_history", "History")} />
            <input
              type="date"
              className="lc-vc-date-input"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
            />
          </div>
          {isLoading ? (
            Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} h={44} />)
          ) : data?.history?.length === 0 ? (
            <p className="lc-vc-empty-text">
              {dateFilter ? t("empty_history_date", "No history for this date.") : t("empty_history", "No history.")}
            </p>
          ) : (
            data?.history?.map((claim) => (
              <div
                key={claim.id}
                className="lc-vc-resolved-row lc-vc-resolved-row--clickable"
                role="button"
                tabIndex={0}
                onClick={() => goToClaimDetail(claim.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") goToClaimDetail(claim.id);
                }}
              >
                <div className="lc-vc-resolved-img-wrap">
                  <BenefitImage
                    src={claim.deal_image || claim.image || claim.image_url || null}
                    alt={claim.deal_title}
                    className="lc-vc-resolved-img"
                    iconSize={14}
                  />
                </div>
                {showLocationName && claim.location_name && (
                  <span className="lc-vc-claim-location">{claim.location_name}</span>
                )}
                <span className="lc-vc-claim-title">{claim.deal_title}</span>
                <StatusBadge status={claim.status} />
                <span className="lc-vc-claim-meta-inline">{claim.customer_name}</span>
                <span className="lc-vc-resolved-time">{formatDate(claim.created_at)}</span>
              </div>
            ))
          )}
        </section>

      </div>
    </div>
  );
};

export default VendorClaimsPage;
