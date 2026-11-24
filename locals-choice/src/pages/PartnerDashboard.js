import { useState, useMemo } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Euro, Users, Clock, CheckCircle2, XCircle, Link2, QrCode, Receipt, ChevronLeft, ChevronRight } from "lucide-react";
import "../styles/PartnerDashboard.css";
import {
  usePartnerDashboard,
  usePartnerReferrals,
} from "../hooks/usePartnerDashboard";
import { useCmsPage } from "../hooks/useCms";

// Bright text on a tinted-dark background — the old light-mode values
// (dark text on a near-transparent tint) read fine on a white card but had
// almost no contrast once the cards became dark.
const STATUS_COLOURS = {
  Pending: { bg: "rgba(251,146,60,0.14)", text: "#FB923C" },
  Approved: { bg: "rgba(96,165,250,0.14)", text: "#60A5FA" },
  Paid: { bg: "rgba(52,211,153,0.14)", text: "#34D399" },
  Invalid: { bg: "rgba(248,113,113,0.14)", text: "#F87171" },
};

const STATUS_ICONS = {
  Pending: Clock,
  Approved: CheckCircle2,
  Paid: CheckCircle2,
  Invalid: XCircle,
};

function getTokenFromPath() {
  const parts = window.location.pathname.split("/");
  return parts[parts.length - 1] || null;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatEuro(val) {
  return `€${(val ?? 0).toFixed(2)}`;
}

/* ── Card header (icon circle + title) ─────────────────── */
const CardHeader = ({ icon: Icon, title }) => (
  <div className="lc-pd-card-head">
    <span className="lc-pd-card-icon"><Icon size={16} strokeWidth={2} /></span>
    <p className="lc-pd-card-title">{title}</p>
  </div>
);

/* ── Stat card ───────────────────────────────────────── */
const StatCard = ({ icon: Icon, label, value, sub, accent }) => (
  <div className={`lc-pd-stat-card${accent ? " lc-pd-stat-card--accent" : ""}`}>
    <span className="lc-pd-stat-icon"><Icon size={18} strokeWidth={2} /></span>
    <p className="lc-pd-stat-label">{label}</p>
    <p className="lc-pd-stat-value">{value}</p>
    {sub && <p className="lc-pd-stat-sub">{sub}</p>}
  </div>
);

/* ── Status badge ────────────────────────────────────── */
const StatusBadge = ({ status }) => {
  const c = STATUS_COLOURS[status] || STATUS_COLOURS.Pending;
  return (
    <span
      className="lc-pd-status-badge"
      style={{ background: c.bg, color: c.text }}
    >
      {status}
    </span>
  );
};

/* ── Referral row — shown as a table row on tablet+, a stacked card on
   mobile (a horizontally-scrolling table is a poor fit for a phone). ── */
const ReferralCard = ({ row, passLabels }) => (
  <div className="lc-pd-ref-card">
    <div className="lc-pd-ref-card-top">
      <span className="lc-pd-td-code">{row.pass_code}</span>
      <StatusBadge status={row.status} />
    </div>
    <div className="lc-pd-ref-card-bottom">
      <span>{passLabels[row.pass_type] || row.pass_type} · {formatDate(row.created_at)}</span>
      <span className="lc-pd-td-amount">{formatEuro(row.reward_amount)}</span>
    </div>
  </div>
);

/* ── Loading skeleton ────────────────────────────────── */
const Skeleton = ({ h = 80, r = 16 }) => (
  <div className="lc-pd-skeleton" style={{ height: h, borderRadius: r }} />
);

/* ══════════════════════════════════════════════════════ */

const PartnerDashboard = () => {
  const t = useCmsPage("partner_dashboard");
  const PASS_LABELS = {
    "3days": t("pass_3days", "3 Days"),
    "3weeks": t("pass_3weeks", "3 Weeks"),
    "3months": t("pass_3months", "3 Months"),
    "1year": t("pass_1year", "1 Year"),
  };
  const token = useMemo(() => getTokenFromPath(), []);
  const [page, setPage] = useState(1);
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedClaimUrl, setCopiedClaimUrl] = useState(null);
  const LIMIT = 10;

  const { data, isLoading, error } = usePartnerDashboard(token);
  const { data: referralsData, isLoading: referralsLoading } =
    usePartnerReferrals(token, { page, limit: LIMIT });

  const totalPages = referralsData ? Math.ceil(referralsData.total / LIMIT) : 1;

  const shareUrl = data?.referral_code
    ? `${window.location.origin}/passes?partner=${data.referral_code}`
    : null;

  const handleCopy = () => {
    if (!data?.referral_code) return;
    navigator.clipboard.writeText(data.referral_code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyLink = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyClaimUrl = (url, locationId) => {
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiedClaimUrl(locationId);
    setTimeout(() => setCopiedClaimUrl(null), 2000);
  };

  /* ── Guard states ── */
  if (!token)
    return (
      <main className="lc-pd-page">
        <div className="lc-pd-inner">
          <div className="lc-pd-empty">
            <h2>{t("invalid_title", "Invalid dashboard link")}</h2>
            <p>{t("invalid_body", "No token found in this URL.")}</p>
          </div>
        </div>
      </main>
    );

  if (error)
    return (
      <main className="lc-pd-page">
        <div className="lc-pd-inner">
          <div className="lc-pd-empty">
            <h2>{t("not_found_title", "Dashboard not found")}</h2>
            <p>
              {t("not_found_body", "This link may be invalid or expired. Please contact your account manager.")}
            </p>
          </div>
        </div>
      </main>
    );

  return (
    <main className="lc-pd-page">
      <div className="lc-pd-inner">
        {/* ── Header ─────────────────────────────────── */}
        <div className="lc-pd-heading">
          {isLoading ? (
            <>
              <Skeleton h={44} r={8} />
              <Skeleton h={20} r={6} />
            </>
          ) : (
            <>
              <h1 className="lc-pd-title">{t("welcome_prefix", "Welcome back,")} {data.name} 👋</h1>
              <p className="lc-pd-subtitle-row">
                <span className="lc-pd-since-pill">{t("partner_since_label", "Partner since")} {formatDate(data.active_since)}</span>
                <span className="lc-pd-subtitle">
                  {data.total_referrals} {data.total_referrals !== 1 ? t("referral_word_plural", "referrals") : t("referral_word", "referral")} {t("total_suffix", "total")}
                </span>
              </p>
            </>
          )}
        </div>

        {/* ── Stat cards ─────────────────────────────── */}
        <div className="lc-pd-stats-grid">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} h={110} />
            ))
          ) : (
            <>
              <StatCard
                icon={Euro}
                label={t("stat_total_rewards_label", "Total Rewards Earned")}
                value={formatEuro(data.total_rewards)}
                sub={t("stat_total_rewards_sub", "All non-invalid rewards")}
                accent
              />
              <StatCard
                icon={Users}
                label={t("stat_total_referrals_label", "Total Referrals")}
                value={data.total_referrals}
                sub={t("stat_total_referrals_sub", "Passes sold via your code")}
              />
              <StatCard
                icon={Clock}
                label={t("stat_pending_label", "Pending")}
                value={formatEuro(data.rewards_by_status.Pending)}
                sub={t("stat_pending_sub", "Awaiting approval")}
              />
              <StatCard
                icon={CheckCircle2}
                label={t("stat_paid_label", "Paid Out")}
                value={formatEuro(data.rewards_by_status.Paid)}
                sub={t("stat_paid_sub", "Successfully paid")}
              />
            </>
          )}
        </div>

        {/* ── Earnings by Pass Type ──────────────────── */}
        <div className="lc-pd-card lc-pd-earnings-card">
          <CardHeader icon={Euro} title={t("earnings_title", "Earnings by Pass Type")} />
          {isLoading ? (
            <div className="lc-pd-earnings-list">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} h={32} r={8} />
              ))}
            </div>
          ) : (
            <div className="lc-pd-earnings-list">
              {Object.entries(data.earnings_by_pass_type).map(
                ([type, amount]) => (
                  <div key={type} className="lc-pd-earnings-row">
                    <span className="lc-pd-earnings-type">
                      {PASS_LABELS[type] || type}
                    </span>
                    <div className="lc-pd-earnings-bar-wrap">
                      <div
                        className="lc-pd-earnings-bar"
                        style={{
                          width:
                            data.total_rewards > 0
                              ? `${Math.min(100, (amount / data.total_rewards) * 100)}%`
                              : "0%",
                        }}
                      />
                    </div>
                    <span className="lc-pd-earnings-amount">
                      {formatEuro(amount)}
                    </span>
                  </div>
                ),
              )}
            </div>
          )}
        </div>

        {/* ── Rewards by Status ──────────────────────── */}
        <div className="lc-pd-card lc-pd-status-card">
          <CardHeader icon={CheckCircle2} title={t("status_title", "Rewards by Status")} />
          {isLoading ? (
            <div className="lc-pd-status-grid">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} h={64} r={12} />
              ))}
            </div>
          ) : (
            <div className="lc-pd-status-grid">
              {Object.entries(data.rewards_by_status).map(([status, amount]) => {
                const c = STATUS_COLOURS[status] || STATUS_COLOURS.Pending;
                const StatusIcon = STATUS_ICONS[status] || Clock;
                return (
                  <div key={status} className="lc-pd-status-tile">
                    <span className="lc-pd-status-tile-icon" style={{ background: c.bg, color: c.text }}>
                      <StatusIcon size={16} strokeWidth={2} />
                    </span>
                    <div>
                      <p className="lc-pd-status-tile-label">{status}</p>
                      <p className="lc-pd-status-amount">{formatEuro(amount)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Your Referral Link ─────────────────────── */}
        <div className="lc-pd-card lc-pd-link-card">
          <CardHeader icon={Link2} title={t("link_title", "Your Referral Link")} />
          <p className="lc-pd-link-hint">
            {t("link_hint", "Share this link — customers land directly on the passes section with your discount pre-applied.")}
          </p>
          {isLoading ? (
            <>
              <Skeleton h={44} r={10} />
              <Skeleton h={44} r={10} />
            </>
          ) : (
            <>
              <div className="lc-pd-link-row">
                <span className="lc-pd-link-text lc-pd-link-text--url">{shareUrl}</span>
                <button className="lc-pd-copy-btn" onClick={handleCopyLink}>
                  {copiedLink ? t("copied_label", "Copied!") : t("copy_link_cta", "Copy Link")}
                </button>
              </div>
              <div className="lc-pd-link-row lc-pd-link-row--secondary">
                <span className="lc-pd-link-label">{t("referral_code_label", "Referral code")}</span>
                <span className="lc-pd-link-text">{data.referral_code}</span>
                <button className="lc-pd-copy-btn lc-pd-copy-btn--ghost" onClick={handleCopy}>
                  {copied ? t("copied_label", "Copied!") : t("copy_code_cta", "Copy Code")}
                </button>
              </div>
            </>
          )}
        </div>

        {/* ── Locations & QR Codes ───────────────────── */}
        {(isLoading || (data?.locations && data.locations.length > 0)) && (
          <div className="lc-pd-card lc-pd-locations-card">
            <CardHeader icon={QrCode} title={t("qr_title", "Your Venue QR Codes")} />
            <p className="lc-pd-link-hint">
              {t("qr_hint", "Print and display these at each venue so customers can scan to claim benefits.")}
            </p>
            {isLoading ? (
              <>
                <Skeleton h={200} r={12} />
                <Skeleton h={200} r={12} />
              </>
            ) : (
              <div className="lc-pd-locations-grid">
                {data.locations.map((loc) => (
                  <div key={loc.id} className="lc-pd-location-item">
                    <div className="lc-pd-location-qr">
                      <QRCodeSVG value={loc.claim_url} size={140} />
                    </div>
                    <div className="lc-pd-location-meta">
                      <p className="lc-pd-location-name">{loc.name}</p>
                      <p className="lc-pd-location-city">{loc.city}</p>
                      <div className="lc-pd-link-row lc-pd-link-row--location">
                        <span className="lc-pd-link-text lc-pd-link-text--url lc-pd-link-text--sm">
                          {loc.claim_url}
                        </span>
                        <button
                          className="lc-pd-copy-btn lc-pd-copy-btn--ghost"
                          onClick={() => handleCopyClaimUrl(loc.claim_url, loc.id)}
                        >
                          {copiedClaimUrl === loc.id ? t("copied_label", "Copied!") : t("copy_cta", "Copy")}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Referral History ───────────────────────── */}
        <div className="lc-pd-card lc-pd-table-card">
          <CardHeader icon={Receipt} title={t("history_title", "Referral History")} />

          {/* Mobile — stacked cards, no horizontal-scroll table */}
          <div className="lc-pd-ref-cards">
            {referralsLoading ? (
              Array.from({ length: LIMIT }).map((_, i) => <Skeleton key={i} h={58} r={12} />)
            ) : referralsData?.data?.length > 0 ? (
              referralsData.data.map((row, i) => <ReferralCard key={i} row={row} passLabels={PASS_LABELS} />)
            ) : (
              <p className="lc-pd-table-empty">{t("table_empty", "No referrals yet.")}</p>
            )}
          </div>

          {/* Tablet+ — full table */}
          <div className="lc-pd-table-wrap">
            <table className="lc-pd-table">
              <thead>
                <tr>
                  <th>{t("th_pass_code", "Pass Code")}</th>
                  <th>{t("th_pass_type", "Pass Type")}</th>
                  <th>{t("th_reward", "Reward")}</th>
                  <th>{t("th_status", "Status")}</th>
                  <th>{t("th_date", "Date")}</th>
                </tr>
              </thead>
              <tbody>
                {referralsLoading ? (
                  Array.from({ length: LIMIT }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 5 }).map((_, j) => (
                        <td key={j}>
                          <Skeleton h={18} r={4} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : referralsData?.data?.length > 0 ? (
                  referralsData.data.map((row, i) => (
                    <tr key={i}>
                      <td className="lc-pd-td-code">{row.pass_code}</td>
                      <td>{PASS_LABELS[row.pass_type] || row.pass_type}</td>
                      <td className="lc-pd-td-amount">
                        {formatEuro(row.reward_amount)}
                      </td>
                      <td>
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="lc-pd-td-date">
                        {formatDate(row.created_at)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="lc-pd-table-empty">
                      {t("table_empty", "No referrals yet.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="lc-pd-pagination">
              <button
                className="lc-pd-page-btn"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                <ChevronLeft size={14} strokeWidth={2} /> {t("prev_cta", "Prev")}
              </button>
              <span className="lc-pd-page-info">
                {t("page_info_prefix", "Page")} {page} {t("page_info_of", "of")} {totalPages}
              </span>
              <button
                className="lc-pd-page-btn"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                {t("next_cta", "Next")} <ChevronRight size={14} strokeWidth={2} />
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
};

export default PartnerDashboard;
