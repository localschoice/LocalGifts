import { useState, useMemo } from "react";
import "../styles/ClaimPage.css";
import { useClaimLocation, useSubmitClaim } from "../hooks/useClaim";
import { useMe, useCustomerPass } from "../hooks/useAuth";
import { usePassByToken } from "../hooks/usePasses";
import { useAuthModal } from "../context/AuthContext";
import AuthModal from "../components/AuthModal";
import BenefitImage from "../components/BenefitImage";
import { useCmsPage } from "../hooks/useCms";
import { safeGet } from "../lib/safeStorage";

const PASS_TOKEN_KEY = "lc_pass_token";

function getScanTokenFromPath() {
  const parts = window.location.pathname.split("/");
  return parts[2] || null;
}

// A benefit only ever needs an active pass when it's explicitly marked pass_required —
// 'public'/'login_required' benefits are claimable by any logged-in user, pass or not.
function dealNeedsPass(deal) {
  return (deal?.visibility || "public") === "pass_required";
}

// Present only for Entry A (user already picked a benefit on the location card before
// "scanning" — see LocationDetails.js handleScanToUse). Entry B (scan QR cold) has none,
// so the full benefit picker below still applies to it.
function getDealIdFromQuery() {
  return new URLSearchParams(window.location.search).get("deal_id") || null;
}

const ClaimPage = () => {
  const t = useCmsPage("claim");
  const scanToken = useMemo(() => getScanTokenFromPath(), []);
  const dealId = useMemo(() => getDealIdFromQuery(), []);
  const { open: openAuthModal } = useAuthModal();

  const {
    data: locationData,
    isLoading: locationLoading,
    error: locationError,
  } = useClaimLocation(scanToken, dealId);

  const { data: me, isLoading: meLoading } = useMe();
  const isLoggedIn = !!me;
  // customerPass() only resolves a secure_token reference — the actual Active/Expired/Invalid
  // status has to be looked up via that token, same as MyPass.js / LocationDetails.js do it.
  const { data: customerPassData, isLoading: customerPassLoading } = useCustomerPass({ enabled: isLoggedIn });
  const passToken = isLoggedIn ? (customerPassData?.secure_token || safeGet(PASS_TOKEN_KEY)) : null;
  const { data: passData, isLoading: passStatusLoading } = usePassByToken(passToken);
  const hasActivePass = isLoggedIn && passData?.status === "Active";
  const passLoading = isLoggedIn && (customerPassLoading || (!!passToken && passStatusLoading));

  const submitClaim = useSubmitClaim();
  const [claimedDealId, setClaimedDealId] = useState(null);
  const [claimingDealId, setClaimingDealId] = useState(null);
  const [claimError, setClaimError] = useState(null);

  const location = locationData?.location;
  const deals = location?.deals ?? [];
  // Entry A (dealId in the query) targets one specific benefit — only that deal's own
  // visibility decides whether a pass is needed. Entry B (cold scan) has no target yet,
  // so the picker below locks pass_required deals individually instead of gating the page.
  const targetDeal = dealId ? deals.find((d) => d.id === dealId) : null;
  const pageNeedsPass = dealId ? dealNeedsPass(targetDeal) : deals.length > 0 && deals.every(dealNeedsPass);

  const handleClaim = async (dealId) => {
    setClaimError(null);
    setClaimingDealId(dealId);
    try {
      await submitClaim.mutateAsync({ scan_token: scanToken, deal_id: dealId });
      setClaimedDealId(dealId);
    } catch (err) {
      if (err.data?.error === "no_active_pass") {
        setClaimError("no_active_pass");
      } else {
        setClaimError(err.message || "Something went wrong. Please try again.");
      }
    } finally {
      setClaimingDealId(null);
    }
  };

  // ── Success screen ──────────────────────────────
  if (claimedDealId) {
    const deal = location?.deals?.find((d) => d.id === claimedDealId);
    return (
      <div className="lc-claim-page">
        <AuthModal />
        <div className="lc-claim-brand">
          <div className="lc-claim-logo">
            <div className="lc-claim-logo-mark">
              <img src="/logo-without-text-white-stripe.png" alt="LC" />
            </div>
            <span className="lc-claim-logo-name">{t("brand_name", "Locals Choice")}</span>
          </div>
        </div>
        <div className="lc-claim-inner">
          <div className="lc-claim-success-wrap">
            <div className="lc-claim-success">
              <span className="lc-claim-success-tag">{t("success_tag", "Claim Submitted")}</span>
              <div className="lc-claim-success-icon">✓</div>
              <h2>{t("success_title", "You're all set!")}</h2>
              <p>
                {t("success_body_prefix", "The venue will confirm your")}{" "}
                <strong>{deal?.title || t("default_benefit_label", "benefit")}</strong>{" "}
                {t("success_body_suffix", "shortly.")}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="lc-claim-page">
      <AuthModal />

      {/* ── Brand bar ── */}
      <div className="lc-claim-brand">
        <div className="lc-claim-logo">
          <div className="lc-claim-logo-mark">
            <img src="/logo-without-text-white-stripe.png" alt="LC" />
          </div>
          <span className="lc-claim-logo-name">{t("brand_name", "Locals Choice")}</span>
        </div>
      </div>

      <div className="lc-claim-inner">

        {/* ── Location header ── */}
        {locationLoading ? (
          <div className="lc-claim-skeleton lc-claim-skeleton--title" />
        ) : locationError ? (
          locationError.data?.error === "invalid_deal" ? (
            <div className="lc-claim-error-state">
              <h2>{t("error_invalid_deal_title", "Benefit unavailable")}</h2>
              <p>{t("error_invalid_deal_body", "This benefit is no longer available at this location.")}</p>
              <button
                className="lc-claim-btn lc-claim-btn--primary"
                onClick={() => { window.location.href = `/claim/${scanToken}`; }}
              >
                {t("error_invalid_deal_cta", "View available benefits")}
              </button>
            </div>
          ) : (
            <div className="lc-claim-error-state">
              <h2>{t("error_not_found_title", "Location not found")}</h2>
              <p>{t("error_not_found_body", "This QR code may be invalid or expired.")}</p>
            </div>
          )
        ) : (
          <div className="lc-claim-header">
            <div className="lc-claim-location-tag">{t("location_tag", "Participating Location")}</div>
            <h1 className="lc-claim-location-name">{location?.name}</h1>
            <p className="lc-claim-location-city">{location?.city}</p>
          </div>
        )}

        {/* ── Auth / pass / deals states ── */}
        {!locationLoading && !locationError && (
          <>
            {meLoading ? (
              <div className="lc-claim-skeleton lc-claim-skeleton--card" />
            ) : !me ? (
              <div className="lc-claim-cta-card">
                <div className="lc-claim-cta-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </div>
                <h3>{t("login_title", "Log in to claim")}</h3>
                <p>{t("login_body", "Sign in to your Locals Choice account to claim a benefit at this location.")}</p>
                <button
                  className="lc-claim-btn lc-claim-btn--primary"
                  onClick={() => openAuthModal("login")}
                >
                  {t("login_cta", "Log in to claim")}
                </button>
              </div>
            ) : passLoading ? (
              <div className="lc-claim-skeleton lc-claim-skeleton--card" />
            ) : pageNeedsPass && !hasActivePass ? (
              <div className="lc-claim-cta-card">
                <div className="lc-claim-cta-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
                    <line x1="1" y1="10" x2="23" y2="10" />
                  </svg>
                </div>
                <h3>{t("pass_required_title", "Pass required")}</h3>
                <p>{t("pass_required_body", "You need an active Locals Choice pass to claim this benefit at this location.")}</p>
                <button
                  className="lc-claim-btn lc-claim-btn--primary"
                  onClick={() => { window.location.href = "/passes"; }}
                >
                  {t("pass_required_cta", "Get a pass")}
                </button>
              </div>
            ) : (
              <>
                {/* Backend returns only the requested deal in location.deals when dealId is set
                    (Entry A), so this list naturally renders as a single confirm card, not a picker. */}
                <p className="lc-claim-hint">
                  {dealId ? t("hint_confirm", "Confirm benefit to claim") : t("hint_select", "Select a benefit to claim")}
                </p>

                {claimError === "no_active_pass" && (
                  <div className="lc-claim-error-banner">
                    {t("error_no_pass_prefix", "An active Locals Choice pass is required to claim this benefit.")}{" "}
                    <a href="/passes">{t("error_no_pass_cta", "Get a pass →")}</a>
                  </div>
                )}
                {claimError && claimError !== "no_active_pass" && (
                  <div className="lc-claim-error-banner">{claimError}</div>
                )}

                <div className="lc-claim-deals">
                  {deals.map((deal) => {
                    const locked = dealNeedsPass(deal) && !hasActivePass;
                    // claim_status ('pending' | 'accepted' | null) reflects this deal's own
                    // usage_limit_type ('once' | 'per_day' | 'unlimited') — the backend only
                    // sets it when the current window's claim is still active, so a 'per_day'
                    // deal claimed yesterday reads as claimable again today.
                    const alreadyClaimed = deal.claim_status === "pending" || deal.claim_status === "accepted";
                    const usedLabel = deal.usage_limit_type === "per_day" ? t("cta_used_today", "Used today") : t("cta_used", "Already used");
                    return (
                      <button
                        key={deal.id}
                        className={`lc-claim-deal-card${locked ? " lc-claim-deal-card--locked" : ""}${alreadyClaimed ? " lc-claim-deal-card--used" : ""}`}
                        onClick={() => (locked ? (window.location.href = "/passes") : handleClaim(deal.id))}
                        disabled={alreadyClaimed || (!locked && claimingDealId !== null)}
                      >
                        <div className="lc-claim-deal-img-wrap">
                          <BenefitImage
                            src={deal.image || deal.image_url || null}
                            alt={deal.title}
                            className="lc-claim-deal-img"
                            iconSize={22}
                          />
                        </div>
                        <div className="lc-claim-deal-body">
                          <div className="lc-claim-deal-top">
                            <span className="lc-claim-deal-title">{deal.title}</span>
                            <span className="lc-claim-deal-type-badge">
                              {deal.deal_type}
                            </span>
                          </div>
                          <p className="lc-claim-deal-benefit">{deal.benefit}</p>
                          <span className="lc-claim-deal-cta">
                            {locked
                              ? t("cta_locked", "Get a pass to claim →")
                              : deal.claim_status === "pending"
                                ? t("cta_pending", "Pending confirmation")
                                : deal.claim_status === "accepted"
                                  ? usedLabel
                                  : claimingDealId === deal.id ? t("cta_claiming", "Claiming…") : t("cta_claim", "Claim benefit →")}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ClaimPage;
