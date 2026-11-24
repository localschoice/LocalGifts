import React, { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import "../styles/Profile.css";
import { usePassByToken } from "../hooks/usePasses";
import { useMe, useCustomerPass } from "../hooks/useAuth";
import { useCmsPage } from "../hooks/useCms";
import { safeGet, safeSet } from "../lib/safeStorage";
import Skeleton from "../components/Skeleton";

/* ─── Helpers (mirrors MyPass.js / PassDetails.js) ─────────────── */
const PASS_TOKEN_KEY = "lc_pass_token";

function getTokenFromUrl() {
  return new URLSearchParams(window.location.search).get("token");
}

function formatDate(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/* ─── Empty / Loading state ───────────────────────────────────── */
const EmptyState = ({ sub }) => (
  <main className="prof-page">
    <div className="prof-wrap">
      <div className="prof-empty">
        <div className="prof-empty-icon"><img src="/logo-without-text-white-stripe.png" alt="LC" /></div>
        <p className="prof-empty-sub">{sub}</p>
      </div>
    </div>
  </main>
);

const Profile = ({ onNavigate }) => {
  const t = useCmsPage("profile");
  const { data: user, isLoading: userLoading } = useMe();
  const {
    data: customerPassData,
    isLoading: customerPassLoading,
  } = useCustomerPass({ enabled: !!user });

  useEffect(() => {
    const urlToken = getTokenFromUrl();
    if (urlToken) safeSet(PASS_TOKEN_KEY, urlToken);
  }, []);

  const token = (() => {
    if (user && customerPassData?.secure_token) return customerPassData.secure_token;
    return safeGet(PASS_TOKEN_KEY) || getTokenFromUrl() || null;
  })();

  const { data: pass } = usePassByToken(token);

  const isLoading = userLoading || (user && customerPassLoading);

  if (isLoading) {
    return (
      <main className="prof-page">
        <div className="prof-wrap">
          <div className="prof-head">
            <button type="button" className="prof-back" aria-label="Back" onClick={() => onNavigate && onNavigate("settings")}>
              <ArrowLeft size={22} strokeWidth={2} />
            </button>
            <h1 className="prof-title">{t("page_title", "Profile")}</h1>
          </div>
          <div className="prof-card">
            <div className="prof-id-row">
              <Skeleton h={56} w={56} r={999} />
              <div className="prof-id-body">
                <Skeleton h={16} w={140} r={6} style={{ marginBottom: 8 }} />
                <Skeleton h={13} w={180} r={6} />
              </div>
            </div>
            <div className="prof-details">
              <Skeleton h={42} r={10} style={{ marginBottom: 10 }} />
              <Skeleton h={42} r={10} style={{ marginBottom: 10 }} />
              <Skeleton h={42} r={10} />
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!user) {
    return <EmptyState sub={t("empty.login_required", "Log in to view your profile.")} />;
  }

  const fullName = user.name || customerPassData?.customer_name || "";
  const initials = fullName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

  const purchaseDate   = formatDate(pass?.created_at);
  const activationDate = formatDate(pass?.activation_date);

  return (
    <main className="prof-page">
      <div className="prof-wrap">

        {/* ── PAGE HEADER ───────────────────────────────────── */}
        <div className="prof-head">
          <button
            type="button"
            className="prof-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate("settings")}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="prof-title">{t("page_title", "Profile")}</h1>
        </div>

        {/* ── PROFILE CARD ──────────────────────────────────── */}
        <div className="prof-card">
          <div className="prof-id-row">
            {user.profile_image_url ? (
              <img src={user.profile_image_url} alt={fullName} className="prof-avatar prof-avatar--img" />
            ) : (
              <span className="prof-avatar">{initials}</span>
            )}
            <div className="prof-id-body">
              <span className="prof-id-name">{fullName || "—"}</span>
              <span className="prof-id-email">{user.email}</span>
            </div>
          </div>

          <div className="prof-details">
            <div className="prof-detail-row">
              <span className="prof-detail-label">{t("field_full_name", "Full name")}</span>
              <span className="prof-detail-value">{fullName || "—"}</span>
            </div>
            <div className="prof-detail-row">
              <span className="prof-detail-label">{t("field_email", "Email")}</span>
              <span className="prof-detail-value">{user.email || "—"}</span>
            </div>
            {purchaseDate && (
              <div className="prof-detail-row">
                <span className="prof-detail-label">{t("field_member_since", "Member since")}</span>
                <span className="prof-detail-value">{purchaseDate}</span>
              </div>
            )}
            {activationDate && (
              <div className="prof-detail-row">
                <span className="prof-detail-label">{t("field_pass_activated", "Pass activated")}</span>
                <span className="prof-detail-value">{activationDate}</span>
              </div>
            )}
          </div>
        </div>

      </div>
    </main>
  );
};

export default Profile;
