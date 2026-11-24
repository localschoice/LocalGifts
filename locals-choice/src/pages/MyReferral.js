import { useMemo, useEffect } from "react";
import { ArrowLeft, ChevronRight, Receipt } from "lucide-react";
import "../styles/PartnerDashboard.css";
import "../styles/MyReferral.css";
import { usePassDashboard, usePassReferrals } from "../hooks/usePassDashboard";
import { useMe } from "../hooks/useAuth";
import { useAuthModal } from "../context/AuthContext";
import { useCmsPage } from "../hooks/useCms";
import InviteCreditsCard from "../components/InviteCreditsCard";
import Skeleton from "../components/Skeleton";
import { safeGet } from "../lib/safeStorage";

const PASS_TOKEN_KEY = "lc_pass_token";

function getToken() {
  return (
    new URLSearchParams(window.location.search).get("token") ||
    safeGet(PASS_TOKEN_KEY) ||
    null
  );
}

function extractPassId(referralLink) {
  if (!referralLink) return null;
  return referralLink.split("/").pop();
}

function formatEuroNl(val) {
  return `€${(val ?? 0).toFixed(2).replace(".", ",")}`;
}

function formatDateNl(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("nl-NL", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function getInitials(name) {
  return (
    (name || "")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "?"
  );
}

/* ══════════════════════════════════════════════════════ */

const MyReferral = ({ onNavigate }) => {
  const token = useMemo(() => getToken(), []);
  const t = useCmsPage("myreferral");

  const { data: user, isLoading: userLoading } = useMe();
  const { open: openAuthModal } = useAuthModal();

  useEffect(() => {
    if (!userLoading && !user) openAuthModal("login");
  }, [userLoading, user, openAuthModal]);

  const { data, isLoading, error } = usePassDashboard(token);
  const {
    data: referralsData,
    isLoading: referralsLoading,
    error: referralsError,
  } = usePassReferrals(token, { page: 1, limit: 5 });

  const passId = data?.referral_link ? extractPassId(data.referral_link) : null;

  const inviteCode    = passId ? passId.toUpperCase() : "—";
  const invitesUsed   = data?.total_referrals ?? 0;
  const creditsEarned = Number(data?.total_credit ?? 0).toFixed(2);

  /* ── Guard states ── */
  if (userLoading)
    return (
      <main className="lc-pd-page myref-page">
        <div className="lc-pd-inner">
          <Skeleton h={44} r={8} />
          <Skeleton h={20} r={6} />
        </div>
      </main>
    );

  if (!user)
    return (
      <main className="lc-pd-page myref-page">
        <div className="lc-pd-inner">
          <div className="lc-pd-empty">
            <h2>{t("guard.login_title", "Login required")}</h2>
            <p>{t("guard.login_body", "Please log in to view your referral dashboard.")}</p>
            <button
              className="lc-pd-copy-btn"
              style={{ marginTop: 8 }}
              onClick={() => openAuthModal("login")}
            >
              {t("guard.login_cta", "Log in")}
            </button>
          </div>
        </div>
      </main>
    );

  if (!token)
    return (
      <main className="lc-pd-page myref-page">
        <div className="lc-pd-inner">
          <div className="lc-pd-empty">
            <h2>{t("guard.invalid_title", "Invalid link")}</h2>
            <p>{t("guard.invalid_body", "No pass token found. Check the link from your confirmation email.")}</p>
          </div>
        </div>
      </main>
    );

  if (error)
    return (
      <main className="lc-pd-page myref-page">
        <div className="lc-pd-inner">
          <div className="lc-pd-empty">
            <h2>{t("guard.error_title", "Pass not found")}</h2>
            <p>{t("guard.error_body", "This link may be invalid or expired. Check your confirmation email for the correct link.")}</p>
          </div>
        </div>
      </main>
    );

  return (
    <main className="lc-pd-page myref-page">
      <div className="lc-pd-inner">

        {/* ── PAGE HEADER ───────────────────────────── */}
        <div className="myref-page-head">
          <button
            type="button"
            className="myref-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate("my-pass")}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="myref-page-title">{t("page.title", "Invite & credits")}</h1>
        </div>

        {/* ── INVITE & CREDITS ─────────────────────── */}
        <section className="myref-invite">
          {isLoading ? (
            <Skeleton h={180} r={16} />
          ) : (
            <InviteCreditsCard
              inviteCode={inviteCode}
              invitesUsed={invitesUsed}
              creditsEarned={creditsEarned}
              secondaryLabel={t("invite.how_it_works", "How it works")}
            />
          )}
        </section>

        {/* ── JOUW CREDITS ──────────────────────────── */}
        <section className="myref-credits">
          <h2 className="myref-credits-title">{t("credits.title", "Your credits")}</h2>
          {isLoading ? (
            <Skeleton h={140} r={16} />
          ) : (
            <div className="myref-credits-card">
              <div className="myref-credits-amount">{formatEuroNl(data.total_credit)}</div>
              <div className="myref-credits-sub">{t("credits.balance_label", "Available balance")}</div>
              <button type="button" className="myref-credits-row">
                <span className="myref-credits-row-ico"><Receipt size={16} strokeWidth={2} /></span>
                <span className="myref-credits-row-label">{t("credits.transactions_cta", "View transactions")}</span>
                <ChevronRight size={18} strokeWidth={2} />
              </button>
            </div>
          )}
        </section>

        {/* ── UITNODIGINGEN ─────────────────────────── */}
        <section className="myref-invites">
          <h2 className="myref-invites-title">{t("invites.title", "Invitations")}</h2>
          {referralsLoading ? (
            <div className="myref-invites-list">
              <Skeleton h={56} r={12} style={{ marginBottom: 10 }} />
              <Skeleton h={56} r={12} style={{ marginBottom: 10 }} />
              <Skeleton h={56} r={12} />
            </div>
          ) : (
            <>
            {referralsError ? (
              <p className="myref-invites-note">
                {t("invites.error", "Couldn't load invitations. Please try again later.")}
              </p>
            ) : referralsData?.data?.length > 0 ? (
              <div className="myref-invites-list">
                {referralsData.data.map((row, i) => {
                  const name = row.pass_code || "Referral";
                  return (
                    <div className="myref-invites-row" key={i}>
                      <span className="myref-invites-avatar">{getInitials(name)}</span>
                      <div className="myref-invites-body">
                        <span className="myref-invites-name">{name}</span>
                        <span className="myref-invites-meta">
                          {t("invites.used_label", "Used")} · {formatDateNl(row.created_at)}
                        </span>
                      </div>
                      <span className="myref-invites-amount">
                        {formatEuroNl(row.credit_amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="myref-invites-note">{t("invites.empty", "No invitations yet.")}</p>
            )}
            </>
          )}
        </section>

      </div>
    </main>
  );
};

export default MyReferral;
