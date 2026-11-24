import React, { useEffect } from "react";
import { ArrowLeft, AlertCircle, Info } from "lucide-react";
import "../styles/PassDetails.css";
import { usePassByToken } from "../hooks/usePasses";
import { useMe, useCustomerPass } from "../hooks/useAuth";
import { useCmsPage } from "../hooks/useCms";
import { safeGet, safeSet } from "../lib/safeStorage";

/* ─── Static maps (mirrors MyPass.js) ────────────────────────────── */
const PASS_DISPLAY = {
  "3days":   { name: "3 Day Pass"   },
  "3weeks":  { name: "3 Week Pass"  },
  "3months": { name: "3 Month Pass" },
  "1year":   { name: "1 Year Pass"  },
};

/* ─── Helpers ─────────────────────────────────────────────────── */
const PASS_TOKEN_KEY = "lc_pass_token";

function getTokenFromUrl() {
  return new URLSearchParams(window.location.search).get("token");
}

function getDaysRemaining(expirationDate) {
  return Math.max(
    0,
    Math.ceil((new Date(expirationDate) - new Date()) / (1000 * 60 * 60 * 24)),
  );
}

function formatDate(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/* ─── Empty / Loading / Error state ──────────────────────────── */
const EmptyState = ({ title, sub }) => (
  <main className="mypd-page">
    <div className="mypd-wrap">
      <div className="mypd-empty">
        <div className="mypd-empty-icon"><img src="/logo-without-text-white-stripe.png" alt="LC" /></div>
        {title && <h2 className="mypd-empty-title">{title}</h2>}
        <p className="mypd-empty-sub">{sub}</p>
      </div>
    </div>
  </main>
);

const PassDetails = ({ onNavigate }) => {
  const t = useCmsPage("pass_details");
  const tPass = useCmsPage("pass");
  const { data: user, isLoading: userLoading } = useMe();
  const {
    data: customerPassData,
    isLoading: customerPassLoading,
    error: customerPassError,
  } = useCustomerPass({ enabled: !!user });

  useEffect(() => {
    const urlToken = getTokenFromUrl();
    if (urlToken) safeSet(PASS_TOKEN_KEY, urlToken);
  }, []);

  const token = (() => {
    if (user && customerPassData?.secure_token) return customerPassData.secure_token;
    return safeGet(PASS_TOKEN_KEY) || getTokenFromUrl() || null;
  })();

  const {
    data: pass,
    isLoading: passLoading,
    error: passError,
  } = usePassByToken(token);

  const isLoading =
    userLoading || (user && customerPassLoading) || (token && passLoading);
  const error =
    (user && customerPassError?.status !== 404 ? customerPassError : null) ||
    passError;

  if (isLoading) return <EmptyState title="" sub={t("empty.loading", "Loading your pass…")} />;

  if (!token) {
    return (
      <EmptyState
        title={t("empty.no_pass_title", "No pass found")}
        sub={t("empty.no_pass_body", "Check your confirmation email and click the link inside to view your pass.")}
      />
    );
  }

  if (error || !pass) {
    return (
      <EmptyState
        title={t("empty.error_title", "Couldn't load your pass")}
        sub={error?.message || t("empty.error_body", "The link may be invalid or expired. Please check your email.")}
      />
    );
  }

  /* ── Derived values ──────────────────────────────────────────── */
  const passTypeKey = PASS_DISPLAY[pass.pass_type] ? pass.pass_type : "3months";
  const passName     = tPass(`${passTypeKey}.name`, PASS_DISPLAY[passTypeKey].name);
  const daysLeft     = getDaysRemaining(pass.expiration_date);

  const statusLabel = t(`status_${pass.status.toLowerCase()}`, pass.status);
  const daysLabel =
    pass.status === "Active" ? `${daysLeft} day${daysLeft !== 1 ? "s" : ""} remaining` : statusLabel;

  const purchaseDate    = formatDate(pass.created_at);
  const activationDate  = formatDate(pass.activation_date);
  const expirationDate  = formatDate(pass.expiration_date);

  /* Not exposed by the pass API yet — hardcoded placeholders */
  const usedBenefitsCount = 12;
  const benefitsThisMonth = 4;

  return (
    <main className="mypd-page">
      <div className="mypd-wrap">

        {/* ── PAGE HEADER ───────────────────────────────────── */}
        <div className="mypd-page-head">
          <button
            type="button"
            className="mypd-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate("my-pass")}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="mypd-page-title">{t("page_title", "Pass details")}</h1>
        </div>

        {/* ── PASS CARD ─────────────────────────────────────── */}
        <div className="mypd-card">
          <div className="mypd-card-top">
            <div className="mypd-card-info">
              <div className="mypd-card-name">{passName}</div>
              <div className={`mypd-card-status mypd-card-status--${pass.status.toLowerCase()}`}>
                {statusLabel}
              </div>
              <div className="mypd-card-days">{daysLabel}</div>
            </div>
            <div className="mypd-card-visual">
              <span className="mypd-card-visual-dots">
                <span /><span /><span /><span />
              </span>
              <span className="mypd-card-visual-brand">LOCALS<br />CHOICE</span>
            </div>
          </div>

          <div className="mypd-dates">
            {purchaseDate && (
              <div className="mypd-date-row">
                <span className="mypd-date-label">{t("dates.purchase_label", "Purchase date")}</span>
                <span className="mypd-date-value">{purchaseDate}</span>
              </div>
            )}
            {activationDate && (
              <div className="mypd-date-row">
                <span className="mypd-date-label">{t("dates.activation_label", "Activation")}</span>
                <span className="mypd-date-value">{activationDate}</span>
              </div>
            )}
            {expirationDate && (
              <div className="mypd-date-row">
                <span className="mypd-date-label">{t("dates.expires_label", "Expires on")}</span>
                <span className="mypd-date-value">{expirationDate}</span>
              </div>
            )}
          </div>

          <div className="mypd-stats">
            <div className="mypd-stat">
              <span className="mypd-stat-label">{t("stats.used_label", "Benefits used")}</span>
              <span className="mypd-stat-num">{usedBenefitsCount}</span>
              <span className="mypd-stat-sub">{t("stats.sub", "confirmed uses")}</span>
            </div>
            <div className="mypd-stat">
              <span className="mypd-stat-label">{t("stats.month_label", "This month")}</span>
              <span className="mypd-stat-num">{benefitsThisMonth}</span>
              <span className="mypd-stat-sub">{t("stats.sub", "confirmed uses")}</span>
            </div>
          </div>

          <button type="button" className="mypd-btn">
            {t("cta_usage", "View usage overview")}
          </button>
        </div>

        {/* ── HOW YOUR PASS WORKS ────────────────────────────── */}
        <div className="mypd-info">
          <div className="mypd-info-head">
            <AlertCircle size={18} strokeWidth={2} />
            <span className="mypd-info-title">{t("info.title", "How your pass works")}</span>
          </div>
          <p className="mypd-info-line">
            {t("info.line_1", "Your pass validity starts at your first valid scan.")}
          </p>
          <p className="mypd-info-line">
            {t("info.line_2", "Only confirmed Benefits count as used.")}
          </p>
          <button type="button" className="mypd-info-more">
            {t("info.more_cta", "More info")} <Info size={13} strokeWidth={2} />
          </button>
        </div>

        {/* ── DON'T RENEW ────────────────────────────────────── */}
        <button type="button" className="mypd-no-renew-btn">
          {t("no_renew.cta", "Don't renew pass")}
        </button>
        {expirationDate && (
          <p className="mypd-no-renew-note">
            {t("no_renew.note_prefix", "Your pass expires on")} {expirationDate}.
          </p>
        )}

      </div>
    </main>
  );
};

export default PassDetails;
