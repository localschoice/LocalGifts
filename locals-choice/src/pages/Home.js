import React, { useState } from "react";
import "../styles/Home.css";
import { useLocations } from "../hooks/useLocations";
import { useBenefitsFeed } from "../hooks/useBenefits";
import { useLocale } from "../context/LocaleContext";
import { useCmsPage } from "../hooks/useCms";
import { useMe, useCustomerPass } from "../hooks/useAuth";
import { usePassByToken } from "../hooks/usePasses";
import { usePassDashboard } from "../hooks/usePassDashboard";
import { useAuthModal } from "../context/AuthContext";
import { formatValidDays } from "../components/LocationCard";
import { useLikedIds, useToggleLike } from "../hooks/useLikes";
import { safeGet } from "../lib/safeStorage";
import BenefitImage from "../components/BenefitImage";
import LocalDiscoverySection from "../components/LocalDiscoverySection";
import {
  ShieldCheck,
  ChevronRight,
  MapPin,
  ChevronDown,
  Clock,
  Heart,
  Star,
  BarChart3,
  Percent,
  Users,
  Map,
  Store,
  HelpCircle,
  Lock,
} from "lucide-react";

const CARD_UI = {
  en: { loginToView: "Log in to view", getPassToReveal: "Get pass to reveal" },
  nl: {
    loginToView: "Log in om te bekijken",
    getPassToReveal: "Koop pas om te onthullen",
  },
};

const PASS_TOKEN_KEY = "lc_pass_token";

// Same day-only check as Locations.js's isDealValidToday — is today one of the deal's
// valid days? Missing valid_days = no day restriction, so it counts as valid today,
// UNLESS the only thing describing the window is a free-text `valid_when` we can't parse.
const isDealValidToday = (deal) => {
  if (!deal) return false;
  if (Array.isArray(deal.valid_days) && deal.valid_days.length > 0) {
    const now = new Date();
    const d = new Date(
      now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }),
    );
    const days = [
      "sunday",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
    ];
    const today = days[d.getDay()];
    return deal.valid_days
      .map((day) => String(day).toLowerCase())
      .includes(today);
  }
  return !deal.valid_when;
};

// Same helper as Locations.js's formatDealTime — HH:MM from a "HH:MM:SS" or "HH:MM" string.
const formatDealTime = (t) => {
  const m = String(t ?? "").match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
};

// Desktop grid shows this many benefit cards before collapsing the rest behind
// a "Show all" toggle — mobile keeps its horizontal scroll and is unaffected.
const BENEFITS_VISIBLE_COUNT = 4;

// action_type -> tag color, reusing the two tag tokens the design already has
const BENEFIT_TAG_COLOR = { order: "purple" };
const benefitTagColor = (actionType) =>
  BENEFIT_TAG_COLOR[actionType] ?? "green";

const BENEFIT_CTA_LABELS = {
  en: {
    scan: "Scan QR",
    order: "Order Direct",
    book: "Book Direct",
    default: "Use Benefit",
  },
  nl: {
    scan: "Scan QR",
    order: "Bestel direct",
    book: "Boek direct",
    default: "Gebruik Benefit",
  },
};
const benefitCtaLabel = (actionType, locale) =>
  (BENEFIT_CTA_LABELS[locale] ?? BENEFIT_CTA_LABELS.en)[actionType] ??
  (BENEFIT_CTA_LABELS[locale] ?? BENEFIT_CTA_LABELS.en).default;

const DIFFERENTIATORS = [
  {
    key: "no_random_deals",
    icon: ShieldCheck,
    color: "gold",
    title: "Not a random deal platform",
    desc: "We select for character, quality and local appreciation.",
  },
  {
    key: "no_paid_ranking",
    icon: BarChart3,
    color: "gold",
    title: "No paid ranking noise",
    desc: "No places pay to rank higher. Purely on relevance and value.",
  },
  {
    key: "no_commission",
    icon: Percent,
    color: "gold",
    title: "No platform commission",
    desc: "On direct orders or bookings through their own channels. More local value for businesses.",
  },
  {
    key: "real_benefits",
    icon: Heart,
    color: "coral",
    title: "Real Benefits, though",
    desc: "Fair benefits for members at places we trust.",
  },
];

const Home = ({ onNavigate }) => {
  const { locale } = useLocale();
  const { data: allLocations = [] } = useLocations({ locale });
  const tHome = useCmsPage("homepage");
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  // See LocationCard.js / LocationDetails.js for why the pass lookup must be gated on isLoggedIn.
  const { data: customerPassData } = useCustomerPass({ enabled: isLoggedIn });
  const passToken = isLoggedIn
    ? customerPassData?.secure_token || safeGet(PASS_TOKEN_KEY)
    : null;
  const { data: passData } = usePassByToken(passToken);
  const hasActivePass = isLoggedIn && passData?.status === "Active";
  // Same referral dashboard MyReferral.js reads, keyed off the same pass token —
  // gives us the invite code to share from the Home referral card.
  const { data: referralDashboard } = usePassDashboard(
    isLoggedIn ? passToken : null,
  );
  const inviteCode = referralDashboard?.referral_link
    ? referralDashboard.referral_link.split("/").pop()?.toUpperCase()
    : null;
  const handleShareInvite = () => {
    if (!inviteCode) return;
    if (navigator.share) {
      navigator.share({ text: inviteCode }).catch(() => {});
    } else {
      navigator.clipboard.writeText(inviteCode).catch(() => {});
    }
  };
  const { open: openAuthModal } = useAuthModal();
  const ui = CARD_UI[locale] ?? CARD_UI.en;

  const { data: benefitsFeed } = useBenefitsFeed({ limit: 8, locale });
  // "Usable today" only makes sense for benefits actually valid today — the feed's
  // total_count includes everything regardless of day, so filter and recount here.
  const benefits = (benefitsFeed?.items ?? []).filter(isDealValidToday);
  const totalBenefits = benefits.length;

  const { data: featuredFeed } = useBenefitsFeed({
    featured: true,
    limit: 1,
    locale,
  });
  const spotlight = featuredFeed?.items?.[0] ?? null;

  const { locationIds, dealIds } = useLikedIds();
  const { mutate: toggleLike } = useToggleLike();
  const [showAllBenefits, setShowAllBenefits] = useState(false);

  return (
    <>
      <main className="lc-home-page">
        {/* ── HERO ───────────────────────────────────────── */}
        <section className="hhero">
          <div className="hhero-mobile">
            <div className="hhero-mobile-content">
              <h1 className="hhero-mobile-title">
                {tHome("hero.title", "Selected on character.")}
                <br />
                {tHome("hero.title_line2", "Loved by")}{" "}
                <span className="text-yellow">
                  {tHome("hero.title_highlight", "locals.")}
                </span>
              </h1>
              <p className="hhero-mobile-desc">
                {tHome(
                  "hero.subtitle",
                  "Discover local places selected for quality, character and appreciation. You get real Benefits. Businesses pay no commission on your order or booking.",
                )}
              </p>
              <div className="hhero-mobile-buttons">
                <button
                  className="hhero-mob-btn hhero-mob-btn-primary"
                  onClick={() => onNavigate("locations")}
                >
                  <span>{tHome("hero.cta_label", "Discover places")}</span>{" "}
                  <ChevronRight size={18} strokeWidth={2.5} />
                </button>
                <button
                  className="hhero-mob-btn hhero-mob-btn-outline"
                  onClick={() => onNavigate("passes")}
                >
                  {tHome("hero.secondary_cta_label", "View Membership Pass")}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ── MOBILE "TODAY'S BENEFITS" ───────────────────── */}
        {benefits.length > 0 && (
          <section className="lc-home-benefits-section">
            <div className="lc-home-benefits-header">
              <div className="lc-home-benefits-heading">
                <h2 className="lc-home-actions-title">
                  {tHome("todays_benefits.title", "Usable today")}
                </h2>
                <span className="lc-home-benefits-count">
                  {totalBenefits} Benefits
                </span>
              </div>
              <button
                className="lc-home-actions-viewall"
                type="button"
                onClick={() => onNavigate("locations")}
              >
                <span>
                  {tHome("todays_benefits.cta_label", "View all Benefits")}
                </span>
                <ChevronRight
                  size={16}
                  strokeWidth={2}
                  color="var(--lc-gold-bright)"
                />
              </button>
            </div>
            <div
              className={`lc-home-benefits-row${!showAllBenefits ? " lc-home-benefits-row--collapsed" : ""}`}
            >
              {benefits.map((b) => {
                const visibility = b.visibility || "public";
                // Mirrors the location cards' rule: any logged-out visitor gets the mystery
                // treatment regardless of the benefit's own visibility flag, and a pass_required
                // benefit stays locked even once logged in until the member has an active pass.
                const locked =
                  !isLoggedIn ||
                  (visibility === "pass_required" && !hasActivePass);
                const lockLabel = !isLoggedIn
                  ? ui.loginToView
                  : ui.getPassToReveal;
                const isDealFav = dealIds.has(b.id);
                // Only trust a specific end time when the benefit is unlocked and confirmed valid today.
                const dealEnd = !locked
                  ? formatDealTime(b.valid_time_end)
                  : null;
                const handleBenefitClick = () => {
                  if (!isLoggedIn) {
                    openAuthModal("login");
                    return;
                  }
                  if (visibility === "pass_required" && !hasActivePass) {
                    onNavigate("passes");
                    return;
                  }
                  onNavigate("benefit-details", null, {
                    ...b,
                    locationSlug: b.location_slug,
                  });
                };
                return (
                  <div
                    key={b.id}
                    className={`lc-home-benefit-card${locked ? " lc-location-card--mystery" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={handleBenefitClick}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ")
                        handleBenefitClick();
                    }}
                  >
                    <div className="lc-home-benefit-img-wrap">
                      <BenefitImage
                        src={b.image}
                        alt={locked ? "" : b.title}
                        className={`lc-home-benefit-img${locked ? " lc-location-card-img--blurred" : ""}`}
                        iconSize={24}
                      />
                      {locked && (
                        <div className="lc-location-card-mystery-overlay">
                          <span className="lc-location-card-mystery-lock">
                            <Lock size={16} strokeWidth={2} color="#fff" />
                          </span>
                          <span>{lockLabel}</span>
                        </div>
                      )}
                      <span
                        className={`lc-home-benefit-tag lc-home-benefit-tag--${benefitTagColor(b.action_type)}`}
                      >
                        {b.category}
                      </span>
                      {dealEnd && (
                        <span className="lc-home-benefit-until-badge">
                          <span className="lc-home-benefit-until-badge-label">
                            {tHome(
                              "todays_benefits.valid_until_prefix",
                              "Valid until",
                            )}
                          </span>
                          <span className="lc-home-benefit-until-badge-time">
                            {dealEnd}
                          </span>
                        </span>
                      )}
                      {isLoggedIn && (
                        <button
                          type="button"
                          className={`lc-home-benefit-fav-btn${isDealFav ? " lc-home-benefit-fav-btn--active" : ""}`}
                          aria-label="Toggle favorite"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLike({
                              entityType: "deal",
                              entityId: b.id,
                              liked: isDealFav,
                            });
                          }}
                        >
                          <Heart
                            size={14}
                            strokeWidth={2}
                            fill={isDealFav ? "var(--lc-gold-bright)" : "none"}
                            color={isDealFav ? "var(--lc-gold-bright)" : "#fff"}
                          />
                        </button>
                      )}
                    </div>
                    <div className="lc-home-benefit-body">
                      <p
                        className={`lc-home-benefit-title${locked ? " lc-location-card-name--blurred" : ""}`}
                      >
                        {b.title}
                      </p>
                      <p className="lc-home-benefit-subtitle">
                        {b.location_name}
                      </p>
                      {b.valid_days && (
                        <div className="lc-home-benefit-validity">
                          <Clock size={13} strokeWidth={2} />
                          <span>{formatValidDays(b.valid_days)}</span>
                        </div>
                      )}
                      <button
                        className="lc-home-benefit-cta"
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleBenefitClick();
                        }}
                      >
                        {locked
                          ? lockLabel
                          : benefitCtaLabel(b.action_type, locale)}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {benefits.length > BENEFITS_VISIBLE_COUNT && (
              <button
                type="button"
                className="lc-home-benefits-showall-btn"
                onClick={() => setShowAllBenefits((v) => !v)}
              >
                <span>
                  {showAllBenefits
                    ? tHome("todays_benefits.show_less_label", "Show less")
                    : tHome("todays_benefits.show_all_label", "Show all")}
                </span>
                <ChevronDown
                  size={16}
                  strokeWidth={2}
                  className={`lc-home-benefits-showall-icon${showAllBenefits ? " lc-home-benefits-showall-icon--up" : ""}`}
                />
              </button>
            )}
          </section>
        )}

        {/* ── LOCAL DISCOVERY (location filters + categories + fulfilment),
            shared with Dashboard.js's Home tab ── */}
        <LocalDiscoverySection onNavigate={onNavigate} />

        {/* ── MOBILE "FEATURED TODAY" SPOTLIGHT ───────────── */}
        {spotlight &&
          (() => {
            const spotlightVisibility = spotlight.visibility || "public";
            // Same rule as the regular benefit cards above: locked for any logged-out visitor,
            // and still locked post-login when the benefit is pass_required without an active pass.
            const spotlightLocked =
              !isLoggedIn ||
              (spotlightVisibility === "pass_required" && !hasActivePass);
            const spotlightLockLabel = !isLoggedIn
              ? ui.loginToView
              : ui.getPassToReveal;
            const handleSpotlightLockedAction = () => {
              if (!isLoggedIn) {
                openAuthModal("login");
                return;
              }
              onNavigate("passes");
            };
            return (
              <section className="lc-home-spotlight-section">
                <h2 className="lc-home-actions-title lc-home-spotlight-heading">
                  {tHome("spotlight.title", "Benefit of the Week")}
                </h2>
                <div className="lc-home-spotlight-card">
                  <div className="lc-home-spotlight-body">
                    <h3
                      className={`lc-home-spotlight-title${spotlightLocked ? " lc-location-card-name--blurred" : ""}`}
                    >
                      {spotlight.title}
                    </h3>
                    {spotlight.valid_days && (
                      <p className="lc-home-spotlight-desc">
                        {formatValidDays(spotlight.valid_days)}
                      </p>
                    )}
                    <div className="lc-home-spotlight-location">
                      <MapPin
                        size={14}
                        strokeWidth={2}
                        color="var(--lc-gold-bright)"
                      />
                      <span className="lc-home-spotlight-location-name">
                        {spotlight.location_name}
                      </span>
                      <span className="lc-home-spotlight-dot">·</span>
                      <span>{spotlight.location_city}</span>
                    </div>
                    <div className="lc-home-spotlight-actions">
                      <button
                        className="lc-home-spotlight-btn lc-home-spotlight-btn--primary"
                        type="button"
                        onClick={() => {
                          if (spotlightLocked) {
                            handleSpotlightLockedAction();
                            return;
                          }
                          onNavigate("qr-scanner");
                        }}
                      >
                        {spotlightLocked
                          ? spotlightLockLabel
                          : benefitCtaLabel(spotlight.action_type, locale)}
                      </button>
                      <button
                        className="lc-home-spotlight-btn lc-home-spotlight-btn--outline"
                        type="button"
                        onClick={() => {
                          if (spotlightLocked) {
                            handleSpotlightLockedAction();
                            return;
                          }
                          onNavigate("benefit-details", null, {
                            ...spotlight,
                            locationSlug: spotlight.location_slug,
                          });
                        }}
                      >
                        {locale === "nl" ? "Bekijk details" : "View details"}
                      </button>
                    </div>
                  </div>
                  <div
                    className={`lc-home-spotlight-img-wrap${spotlightLocked ? " lc-location-card--mystery" : ""}`}
                  >
                    <img
                      src={spotlight.image}
                      alt={spotlightLocked ? "" : spotlight.title}
                      className={`lc-home-spotlight-img${spotlightLocked ? " lc-location-card-img--blurred" : ""}`}
                    />
                    {spotlightLocked && (
                      <div className="lc-location-card-mystery-overlay">
                        <span className="lc-location-card-mystery-lock">
                          <Lock size={16} strokeWidth={2} color="#fff" />
                        </span>
                        <span>{spotlightLockLabel}</span>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })()}

        {/* ── MOBILE "GESELECTEERDE PLEKKEN" LOCATIONS ───── */}
        {allLocations.length > 0 && (
          <section className="lc-home-mob-locations-section">
            <div className="lc-home-mob-locations-header">
              <h2 className="lc-home-mob-locations-title">
                {tHome("locations.title", "Selected places")}
              </h2>
              <button
                className="lc-home-actions-viewall"
                type="button"
                onClick={() => onNavigate("locations")}
              >
                <span>{tHome("locations.cta_label", "View all places")}</span>
                <ChevronRight
                  size={16}
                  strokeWidth={2}
                  color="var(--lc-gold-bright)"
                />
              </button>
            </div>
            <div className="lc-home-mob-locations-row">
              {allLocations.slice(0, 8).map((loc) => {
                const img = loc.images?.[0] || null;
                const categoryLabel = loc.primary_label?.name ?? loc.category;
                const rating =
                  loc.rating != null ? Number(loc.rating).toFixed(1) : null;
                const isFav = locationIds.has(loc.id);
                const handleLocClick = () => {
                  if (!isLoggedIn) {
                    openAuthModal("login");
                    return;
                  }
                  onNavigate("location-details", null, loc);
                };
                return (
                  <div
                    key={loc.id}
                    className={`lc-home-mob-loc-card${!isLoggedIn ? " lc-location-card--mystery" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={handleLocClick}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") handleLocClick();
                    }}
                  >
                    <div className="lc-home-mob-loc-img-wrap">
                      <BenefitImage
                        src={img}
                        alt={isLoggedIn ? loc.name : ""}
                        className={`lc-home-mob-loc-img${!isLoggedIn ? " lc-location-card-img--blurred" : ""}`}
                        iconSize={28}
                      />
                      {!isLoggedIn && (
                        <div className="lc-location-card-mystery-overlay">
                          <span className="lc-location-card-mystery-lock">
                            <Lock size={16} strokeWidth={2} color="#fff" />
                          </span>
                          <span>{ui.loginToView}</span>
                        </div>
                      )}
                      {isLoggedIn && (
                        <button
                          type="button"
                          className={`lc-home-mob-loc-fav-btn${isFav ? " lc-home-mob-loc-fav-btn--active" : ""}`}
                          aria-label="Toggle favorite"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLike({
                              entityType: "location",
                              entityId: loc.id,
                              liked: isFav,
                            });
                          }}
                        >
                          <Heart
                            size={14}
                            strokeWidth={2}
                            fill={isFav ? "var(--lc-gold-bright)" : "none"}
                            color={isFav ? "var(--lc-gold-bright)" : "#fff"}
                          />
                        </button>
                      )}
                    </div>
                    <div className="lc-home-mob-loc-body">
                      <p
                        className={`lc-home-mob-loc-name${!isLoggedIn ? " lc-location-card-name--blurred" : ""}`}
                      >
                        {loc.name}
                      </p>
                      <div className="lc-home-mob-loc-meta-row">
                        <span className="lc-home-mob-loc-meta">
                          {[loc.city, categoryLabel]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {rating && (
                          <span className="lc-home-mob-loc-rating">
                            <Star
                              size={11}
                              strokeWidth={0}
                              fill="var(--lc-gold-bright)"
                            />
                            {rating}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ── MOBILE "WAAROM LOCALS CHOICE ANDERS IS" ────── */}
        <section className="lc-home-diff-section">
          <div className="lc-home-diff-list">
            {DIFFERENTIATORS.map(
              ({ key, icon: Icon, color, title, desc }, i) => (
                <div key={key} className="lc-home-diff-card">
                  <div
                    className={`lc-home-diff-icon lc-home-diff-icon--${color}`}
                  >
                    <Icon size={22} strokeWidth={1.8} />
                  </div>
                  <div className="lc-home-diff-body">
                    <p className="lc-home-diff-title">
                      {tHome(`differentiators.card_${i + 1}_title`, title)}
                    </p>
                    <p className="lc-home-diff-desc">
                      {tHome(`differentiators.card_${i + 1}_desc`, desc)}
                    </p>
                  </div>
                </div>
              ),
            )}
          </div>
          <button
            type="button"
            className="lc-home-diff-cta"
            onClick={() => onNavigate("about")}
          >
            <span>{tHome("differentiators.cta_label", "Why LC exists")}</span>
            <ChevronRight size={17} strokeWidth={2} />
          </button>
        </section>

        {/* ── MOBILE REFERRAL ──────────────────────────────── */}
        {isLoggedIn && (
          <section className="lc-home-referral-section">
            <div className="lc-home-referral-card">
              <div className="lc-home-referral-top">
                <div className="lc-home-referral-icon">
                  <Users size={24} strokeWidth={1.8} />
                </div>
                <div className="lc-home-referral-copy">
                  <h2 className="lc-home-referral-title">
                    {tHome(
                      "referral.title",
                      "Bring someone along to choose local better.",
                    )}
                  </h2>
                  <p className="lc-home-referral-desc">
                    {tHome(
                      "referral.desc",
                      "Give a discount. Earn credits. Help local value keep growing.",
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="lc-home-referral-cta"
                onClick={handleShareInvite}
                disabled={!inviteCode}
              >
                {tHome("referral.cta_label", "Share invite")}
              </button>
            </div>
          </section>
        )}

        {/* ── MOBILE "STARTED IN HAARLEM & COAST" ─────────── */}
        <section className="lc-home-expansion-section">
          <div className="lc-home-expansion-card">
            <div className="lc-home-expansion-top">
              <div className="lc-home-expansion-copy">
                <h2 className="lc-home-expansion-title">
                  {tHome(
                    "expansion.title",
                    "LOCALS CHOICE starts in Haarlem & Coast.",
                  )}
                </h2>
                <p className="lc-home-expansion-desc">
                  {tHome(
                    "expansion.desc",
                    "New areas follow step by step with selected local places.",
                  )}
                </p>
              </div>
              <div className="lc-home-expansion-map" aria-hidden="true">
                <div className="lc-home-expansion-map-dots" />
                <MapPin
                  size={22}
                  strokeWidth={2}
                  className="lc-home-expansion-map-pin"
                />
              </div>
            </div>
            <div className="lc-home-expansion-footer">
              <button
                type="button"
                className="lc-home-expansion-link"
                onClick={() => {
                  onNavigate("community");
                }}
              >
                <Map size={20} strokeWidth={1.7} />
                <span>{tHome("expansion.link_roadmap", "View roadmap")}</span>
              </button>
              <button
                type="button"
                className="lc-home-expansion-link"
                onClick={() => onNavigate("for-business")}
              >
                <Store size={20} strokeWidth={1.7} />
                <span>
                  {tHome("expansion.link_partners", "For businesses")}
                </span>
              </button>
              <button
                type="button"
                className="lc-home-expansion-link"
                onClick={() => onNavigate("faq")}
              >
                <HelpCircle size={20} strokeWidth={1.7} />
                <span>{tHome("expansion.link_faq", "FAQ")}</span>
              </button>
            </div>
          </div>
        </section>
      </main>
    </>
  );
};

export default Home;
