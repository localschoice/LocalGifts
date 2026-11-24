import React, { useEffect } from "react";
import { Settings as SettingsIcon, CreditCard } from "lucide-react";
import "../styles/MyPass.css";
import { usePassByToken } from "../hooks/usePasses";
import { usePassDashboard } from "../hooks/usePassDashboard";
import { useCmsPage } from "../hooks/useCms";
import { useMe, useCustomerPass } from "../hooks/useAuth";
import InviteCreditsCard from "../components/InviteCreditsCard";
import { safeGet, safeSet } from "../lib/safeStorage";

/* ─── Static maps ─────────────────────────────────────────────── */
const PASS_DISPLAY = {
  "3days":   { name: "3 Day Pass",   tier: "Day Pass"  },
  "3weeks":  { name: "3 Week Pass",  tier: "Standard"  },
  "3months": { name: "3 Month Pass", tier: "Premium"   },
  "1year":   { name: "1 Year Pass",  tier: "Annual"    },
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

function extractPassId(referralLink) {
  if (!referralLink) return null;
  return referralLink.split("/").pop();
}

/* ─── Empty / Loading / Error state ──────────────────────────── */
const EmptyState = ({ title, sub }) => (
  <main className="mp-page">
    <div className="mp-wrap">
      <div className="mp-empty">
        <div className="mp-empty-icon"><img src="/logo-without-text-white-stripe.png" alt="LC" /></div>
        {title && <h2 className="mp-empty-title">{title}</h2>}
        <p className="mp-empty-sub">{sub}</p>
      </div>
    </div>
  </main>
);

/* ─── No active pass / expired pass state ────────────────────── */
const NoActivePassState = ({ t, onNavigate }) => (
  <main className="mp-page">
    <div className="mp-wrap">
      <h1 className="mp-noactive-page-title">{t("empty.no_active_title", "No active pass")}</h1>
      <div className="mp-empty">
        <div className="mp-noactive-icon">
          <CreditCard size={44} strokeWidth={1.5} />
        </div>
        <h2 className="mp-empty-title">{t("empty.no_active_title", "No active pass")}</h2>
        <p className="mp-empty-sub">{t("empty.no_active_sub", "Get a pass to unlock member Choices.")}</p>
        <button type="button" className="mp-noactive-cta" onClick={() => onNavigate("passes")}>
          {t("empty.no_active_cta", "View passes")}
        </button>
      </div>
    </div>
  </main>
);

/* ─── SVG icon helpers ────────────────────────────────────────── */
const IconCrown = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
    <path d="M3 8l4 3 5-6 5 6 4-3-2 11H5L3 8Z" />
  </svg>
);
const IconCheck = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="m5 12 5 5 9-11" />
  </svg>
);
const IconClock = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const IconChevronRight = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <path d="m9 18 6-6-6-6" />
  </svg>
);
const IconBag = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
    <path d="M6 8h12l1 12.5a1.5 1.5 0 0 1-1.5 1.5H6.5A1.5 1.5 0 0 1 5 20.5L6 8Z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" strokeLinecap="round" />
  </svg>
);

/* ─── Dummy activity feed ─────────────────────────────────────── */
const ACTIVITY_ITEMS = [
  {
    key: "requested",
    Icon: IconClock,
    color: "orange",
    title: "Benefit aanvraag verstuurd",
    desc: "Gratis dessert bij Café Central",
    when: "Vandaag om 19:42",
  },
  {
    key: "confirmed",
    Icon: IconCheck,
    color: "green",
    title: "Benefit bevestigd",
    desc: "Gratis drankje bij Restaurant Vermeer",
    when: "Gisteren",
  },
  {
    key: "order_direct",
    Icon: IconBag,
    color: "purple",
    title: "Order Direct geopend",
    desc: "Lunch voordeel bij Burger District",
    when: "Maandag",
  },
];

/* ═══════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════ */
const MyPass = ({ onNavigate }) => {
  const t = useCmsPage("mypass");
  const tPass = useCmsPage("pass");

  const { data: user, isLoading: userLoading } = useMe();
  const {
    data: customerPassData,
    isLoading: customerPassLoading,
    error: customerPassError,
  } = useCustomerPass({ enabled: !!user });

  useEffect(() => {
    document.body.classList.add("mypass-mob-fullscreen");
    return () => document.body.classList.remove("mypass-mob-fullscreen");
  }, []);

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

  const { data: dashboard } = usePassDashboard(token);

  const isLoading =
    userLoading || (user && customerPassLoading) || (token && passLoading);
  const error =
    (user && customerPassError?.status !== 404 ? customerPassError : null) ||
    passError;

  if (userLoading) return <EmptyState title="" sub={t("empty.loading", "Loading…")} />;
  if (isLoading)   return <EmptyState title="" sub={t("empty.loading_pass", "Loading your pass…")} />;

  if (!token) {
    if (user) return <NoActivePassState t={t} onNavigate={onNavigate} />;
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

  if (pass.status !== "Active") {
    return <NoActivePassState t={t} onNavigate={onNavigate} />;
  }

  /* ── Derived values ──────────────────────────────────────────── */
  const passTypeKey       = PASS_DISPLAY[pass.pass_type] ? pass.pass_type : "3months";
  const passName           = tPass(`${passTypeKey}.name`, PASS_DISPLAY[passTypeKey].name);
  const passId            = extractPassId(pass.referral_link);
  const daysLeft          = getDaysRemaining(pass.expiration_date);
  const firstName         = (user?.name || customerPassData?.customer_name || "").split(" ")[0] || null;

  const statusLabel = t(`pass.status_${pass.status.toLowerCase()}`, pass.status);
  const daysPrefix  = t("pass.days_prefix", "");
  const daysSuffix  = t("pass.days_suffix", "days remaining");
  const daysLabel   =
    pass.status === "Active"
      ? [daysPrefix, `${daysLeft}`, daysSuffix].filter((s) => s !== "").join(" ")
      : statusLabel;

  /* Not exposed by the pass API yet — hardcoded placeholders */
  const usedBenefitsCount = 12;
  const benefitsThisMonth = 4;

  const inviteCode    = passId ? passId.toUpperCase() : "—";
  const invitesUsed   = dashboard?.total_referrals ?? 0;
  const creditsEarned = Number(dashboard?.total_credit ?? 0).toFixed(2);

  const fullName  = user?.name || customerPassData?.customer_name || "";
  const initials  = fullName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

  return (
    <main className="mp-page">
      <div className="mp-wrap">

        {/* ── ACCOUNT ───────────────────────────────────────── */}
        <section className="mp-mob-account">
          <div className="mp-mob-account-head">
            <h1 className="mp-mob-account-title">{t("account.title", "Account")}</h1>
            <button
              type="button"
              className="mp-mob-account-settings"
              aria-label="Settings"
              onClick={() => onNavigate("settings")}
            >
              <SettingsIcon size={20} strokeWidth={2} />
            </button>
          </div>
          <div className="mp-mob-account-row">
            <span className="mp-mob-account-avatar">{initials}</span>
            <div className="mp-mob-account-info">
              <p className="mp-mob-account-welcome">
                {t("account.welcome", "Welcome back,")} {firstName}.
              </p>
              <p className="mp-mob-account-email">{user?.email}</p>
            </div>
          </div>
        </section>

        {/* ── PASS (incl. QR) ───────────────────────────────── */}
        <section className="mp-mob-pass">
          <div className="mp-mob-pass-head">
            <h2 className="mp-mob-pass-title">{t("pass.title", "My Pass")}</h2>
            <span className={`mp-mob-pass-status mp-mob-pass-status--${pass.status.toLowerCase()}`}>
              {statusLabel}
            </span>
          </div>

          <div className="mp-mob-pass-card">
            <div className="mp-mob-pass-top">
              <div className="mp-mob-pass-card-info">
                <div className="mp-mob-pass-card-name">
                  <IconCrown /> {passName}
                </div>
                <div className="mp-mob-pass-card-days">{daysLabel}</div>
              </div>
              <div className="mp-mob-pass-card-qr">
                <img src={pass.qr_code_base64} alt="Your QR code" />
              </div>
            </div>

            <div className="mp-mob-pass-stats">
              <div className="mp-mob-pass-stat">
                <span className="mp-mob-pass-stat-label">{t("pass.stat_used_label", "Benefits used")}</span>
                <span className="mp-mob-pass-stat-num">{usedBenefitsCount}</span>
                <span className="mp-mob-pass-stat-sub">{t("pass.stat_sub", "confirmed uses")}</span>
              </div>
              <div className="mp-mob-pass-stat">
                <span className="mp-mob-pass-stat-label">{t("pass.stat_month_label", "This month")}</span>
                <span className="mp-mob-pass-stat-num">{benefitsThisMonth}</span>
                <span className="mp-mob-pass-stat-sub">{t("pass.stat_sub", "confirmed uses")}</span>
              </div>
            </div>

            <button
              type="button"
              className="mp-mob-pass-btn mp-mob-pass-btn--primary"
              onClick={() => onNavigate("locations")}
            >
              {t("pass.cta_use", "Use Benefits")}
            </button>
            <button
              type="button"
              className="mp-mob-pass-btn mp-mob-pass-btn--ghost"
              onClick={() => onNavigate("pass-details")}
            >
              {t("pass.cta_details", "View pass details")}
            </button>
          </div>
        </section>

        {/* ── INVITE & CREDITS + RECENT ACTIVITY ───────────── */}
        <div className="mp-mob-invite-activity-grid">

          <section className="mp-mob-invite">
            <h2 className="mp-mob-invite-title">{t("invite.title", "Invite and credits")}</h2>

            <InviteCreditsCard
              inviteCode={inviteCode}
              invitesUsed={invitesUsed}
              creditsEarned={creditsEarned}
              secondaryLabel={t("invite.cta_secondary", "View credits")}
              onSecondaryClick={() => onNavigate("my-referrals")}
            />
          </section>

          <section className="mp-mob-activity">
            <div className="mp-mob-activity-head">
              <h2 className="mp-mob-activity-title">{t("activity.title", "Recent activity")}</h2>
              <button
                type="button"
                className="mp-mob-activity-viewall"
                onClick={() => onNavigate("activity")}
              >
                {t("activity.viewall", "View all activity")} <IconChevronRight />
              </button>
            </div>

            <div className="mp-mob-activity-list">
              {ACTIVITY_ITEMS.map(({ key, Icon, color, title, desc, when }) => (
                <button type="button" className="mp-mob-activity-row" key={key}>
                  <span className={`mp-mob-activity-ico mp-mob-activity-ico--${color}`}>
                    <Icon />
                  </span>
                  <span className="mp-mob-activity-body">
                    <span className="mp-mob-activity-row-title">{title}</span>
                    <span className="mp-mob-activity-row-desc">{desc}</span>
                    <span className="mp-mob-activity-row-when">{when}</span>
                  </span>
                  <IconChevronRight />
                </button>
              ))}
            </div>
          </section>

        </div>

      </div>
    </main>
  );
};

export default MyPass;
