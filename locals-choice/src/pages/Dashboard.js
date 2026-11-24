import React, { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CreditCard,
  Heart,
  ChevronRight,
  Activity as ActivityIcon,
  LayoutGrid,
  User as UserIcon,
  LogOut,
  Menu,
  X,
  Calendar,
  Hash,
  HelpCircle,
  Trash2,
  Home as HomeIcon,
  Bell,
  CheckCircle2,
  Ticket,
  Truck,
  ShoppingBag,
  Utensils,
  Settings as SettingsIcon,
  MapPin,
  ArrowLeft,
  Sparkles,
  Clock,
} from "lucide-react";
import "../styles/MyPass.css";
import "../styles/Dashboard.css";
import { useMe, useCustomerPass, useLogout } from "../hooks/useAuth";
import { usePassByToken } from "../hooks/usePasses";
import { usePassDashboard } from "../hooks/usePassDashboard";
import {
  useActivities,
  useUnreadActivityCount,
  useMarkActivityRead,
  useMarkAllActivitiesRead,
} from "../hooks/useActivities";
import { useOrders } from "../hooks/useOrders";
import { useCmsPage } from "../hooks/useCms";
import { useLocale } from "../context/LocaleContext";
import { useContactModal } from "../context/ContactModalContext";
import { safeGet } from "../lib/safeStorage";
import { setAccessToken } from "../lib/api";
import InviteCreditsCard from "../components/InviteCreditsCard";
import DeleteAccountModal from "../components/DeleteAccountModal";
import Skeleton from "../components/Skeleton";
import UnreadBadge from "../components/UnreadBadge";
import { ACTIVITY_ICONS, DEFAULT_ACTIVITY_ICON, activityToneClass } from "../lib/activityIcons";
import { resolveActivityTarget } from "../lib/activityTarget";
import { useCategories } from "../hooks/useCategories";
import { useBenefitsFeed } from "../hooks/useBenefits";
import { useCustomerPlaces } from "../hooks/useCustomerPlaces";
import { useForYouFeed } from "../hooks/useForYou";
import { useLikes, useToggleLike } from "../hooks/useLikes";
import { getCategoryIcon, getCategoryColor, compareCategoriesBySlug } from "../constants/categoryIcons";
import { formatPrice } from "../utils/formatPrice";
import LocalDiscoverySection from "../components/LocalDiscoverySection";
import Profile from "./Profile";
import Likes from "./Likes";
import Payments from "./Payments";
import MyReferral from "./MyReferral";
import Preferences from "./Preferences";
import AddressSettings from "./AddressSettings";

const PASS_TOKEN_KEY = "lc_pass_token";

const PASS_DISPLAY = {
  "3days": { name: "3 Day Pass" },
  "3weeks": { name: "3 Week Pass" },
  "3months": { name: "3 Month Pass" },
  "1year": { name: "1 Year Pass" },
};

// Same statuses TrackOrderPage.js walks through — mirrored here as short
// list-row labels instead of that page's full step-by-step copy.
const ORDER_STATUS_LABELS = {
  awaiting_payment: "Awaiting payment",
  placed: "Order received",
  accepted: "Order accepted",
  preparing: "Preparing",
  ready_for_pickup: "Ready for pickup",
  out_for_delivery: "Out for delivery",
  ready_for_dine_in: "Ready to serve",
  completed: "Completed",
  declined: "Declined",
  payment_failed: "Payment failed",
};

const IconCrown = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
    <path d="M3 8l4 3 5-6 5 6 4-3-2 11H5L3 8Z" />
  </svg>
);

function getDaysRemaining(expirationDate) {
  return Math.max(0, Math.ceil((new Date(expirationDate) - new Date()) / (1000 * 60 * 60 * 24)));
}

function extractPassId(referralLink) {
  if (!referralLink) return null;
  return referralLink.split("/").pop();
}

// Same day-bucketing + filter chips as the standalone Activity.js page — mirrored
// here so the dashboard's Activity tab reads the same way instead of a flat list.
function activityDayLabel(iso) {
  const date = new Date(iso);
  const now = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) return date.toLocaleDateString("en-GB", { weekday: "long" });
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function activityTimeOfDay(iso) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

const ACTIVITY_FILTERS = (t) => [
  { key: "all", label: t("activity.filter_all", "All") },
  { key: "passes", label: t("activity.filter_passes", "Passes") },
  { key: "benefits", label: t("activity.filter_benefits", "Benefits") },
  { key: "credits", label: t("activity.filter_credits", "Credits") },
  { key: "account", label: t("activity.filter_account", "Account") },
];

// Same day-only check as Home.js's isDealValidToday / Locations.js's isDealValidToday —
// is today one of the deal's valid days? Missing valid_days = no day restriction.
function isDealValidToday(deal) {
  if (!deal) return false;
  if (Array.isArray(deal.valid_days) && deal.valid_days.length > 0) {
    const now = new Date();
    const d = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
    const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const today = days[d.getDay()];
    return deal.valid_days.map((day) => String(day).toLowerCase()).includes(today);
  }
  return !deal.valid_when;
}

// GET /api/customer/for-you returns the machine key, not display copy (same
// as everywhere else) — for_you_tag is one of these three values.
const FOR_YOU_TAG_LABELS = (t) => ({
  new_benefit: t("home.for_you_tag_new", "New Benefit"),
  not_redeemed: t("home.for_you_tag_not_redeemed", "Not redeemed"),
  update: t("home.for_you_tag_update", "Update"),
});

// Sidebar sections — clicking one swaps the content on the right without leaving /dashboard.
const SECTIONS = (t) => [
  { key: "home", label: t("nav.home", "Home"), Icon: HomeIcon },
  { key: "overview", label: t("nav.overview", "Overview"), Icon: LayoutGrid },
  { key: "pass", label: t("nav.pass", "My Pass"), Icon: CreditCard },
  { key: "tracking", label: t("nav.tracking", "Tracking"), Icon: Truck },
  { key: "activity", label: t("nav.activity", "Activity"), Icon: ActivityIcon },
];

// Account pages — listed directly in the sidebar; each renders inside the
// Dashboard's own content area (SECTION_RENDERERS below) instead of leaving /dashboard.
const ACCOUNT_LINKS = (t) => [
  { key: "profile", Icon: UserIcon, label: t("account_links.profile", "Profile") },
  { key: "likes", Icon: Heart, label: t("account_links.likes", "Likes") },
  { key: "payments", Icon: CreditCard, label: t("account_links.payments", "Payments") },
  { key: "addresses", Icon: MapPin, label: t("account_links.addresses", "Addresses") },
  { key: "preferences", Icon: SettingsIcon, label: t("account_links.preferences", "Preferences") },
];

// Sections that render one of the imported page components wholesale — these
// already have their own page title/header, so the generic Dashboard content
// header is hidden for them to avoid a duplicate title.
const EMBEDDED_PAGE_SECTIONS = new Set(["profile", "likes", "payments", "referrals", "addresses", "preferences"]);

const SECTION_KEYS = ["home", "overview", "pass", "tracking", "activity", "profile", "likes", "payments", "referrals", "addresses", "preferences"];

// Section key -> ?tab= value shown in the URL. Keys not listed here use themselves
// (e.g. "activity" -> ?tab=activity); only "pass" reads differently in the URL.
const SECTION_TO_TAB_QUERY = { pass: "my-pass" };
const TAB_QUERY_TO_SECTION = Object.fromEntries(
  Object.entries(SECTION_TO_TAB_QUERY).map(([section, query]) => [query, section])
);

function getInitialSection() {
  const tab = new URLSearchParams(window.location.search).get("tab");
  if (!tab) return "home";
  const section = TAB_QUERY_TO_SECTION[tab] || tab;
  return SECTION_KEYS.includes(section) ? section : "home";
}

// My LC Home's category-detail drill-down (?category=<slug>) only makes sense
// while the Home tab itself is active — ignore a stale param left over from
// deep-linking into a different section.
function getInitialCategorySlug() {
  const params = new URLSearchParams(window.location.search);
  if (getInitialSection() !== "home") return null;
  return params.get("category") || null;
}

const Dashboard = ({ onNavigate }) => {
  const t = useCmsPage("dashboard");
  const tPass = useCmsPage("pass");
  const { locale } = useLocale();

  const [activeSection, setActiveSection] = useState(getInitialSection);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const qc = useQueryClient();
  const { open: openContactModal } = useContactModal();

  // Sticky tab headers need to sit flush below the site's own sticky Header —
  // measuring its real rendered height (instead of hardcoding a breakpoint's
  // assumed px value) keeps them flush even if that header's height changes.
  useEffect(() => {
    const header = document.querySelector(".lc-header");
    if (!header) return;
    const updateHeaderHeight = () => {
      // Guard against a transient 0 (e.g. mid-layout) clobbering the CSS
      // fallback with an invalid offset that pins the sticky bar to the very
      // top of the viewport, hiding content behind it instead of below it.
      if (header.offsetHeight > 0) {
        document.documentElement.style.setProperty("--dash-header-h", `${header.offsetHeight}px`);
      }
    };
    updateHeaderHeight();
    const resizeObserver = new ResizeObserver(updateHeaderHeight);
    resizeObserver.observe(header);
    window.addEventListener("resize", updateHeaderHeight);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateHeaderHeight);
    };
  }, []);

  const { data: user, isLoading: userLoading } = useMe();
  const { data: customerPassData } = useCustomerPass({ enabled: !!user });
  const { mutate: logout, isPending: isLoggingOut } = useLogout();

  const token = customerPassData?.secure_token || safeGet(PASS_TOKEN_KEY) || null;
  const { data: pass, isLoading: passLoading } = usePassByToken(token);
  const { data: passDashboard, isLoading: passDashboardLoading } = usePassDashboard(token);
  const { data: activityData, isLoading: activitiesLoading } = useActivities(1, 3);
  const { data: unreadCount = 0 } = useUnreadActivityCount();

  // Full Activity tab — filterable, paginated, grouped by day (mirrors Activity.js)
  // instead of reusing the 3-item Overview preview above.
  const [activityFilter, setActivityFilter] = useState("all");
  const [activityPage, setActivityPage] = useState(1);
  const [fullActivityItems, setFullActivityItems] = useState([]);
  const activityCategory = activityFilter === "all" ? undefined : activityFilter;
  const {
    data: fullActivityData,
    isLoading: fullActivityLoading,
    error: fullActivityError,
  } = useActivities(activityPage, 10, activityCategory);
  const { mutate: markActivityRead } = useMarkActivityRead();
  const { mutate: markAllActivitiesRead } = useMarkAllActivitiesRead();

  useEffect(() => {
    setActivityPage(1);
    setFullActivityItems([]);
  }, [activityFilter]);

  useEffect(() => {
    if (!fullActivityData?.data) return;
    setFullActivityItems((prev) => (activityPage === 1 ? fullActivityData.data : [...prev, ...fullActivityData.data]));
  }, [fullActivityData, activityPage]);

  // Clear the unread badge as soon as the member opens the Activity tab.
  useEffect(() => {
    if (activeSection === "activity") markAllActivitiesRead();
  }, [activeSection, markAllActivitiesRead]);

  const handleActivityItemClick = (item) => {
    if (!item.is_read) markActivityRead(item.id);
    const target = resolveActivityTarget(item);
    if (target) onNavigate(target.page, null, target.data);
  };
  const { data: ordersData, isLoading: ordersLoading, error: ordersError } = useOrders();
  const orders = ordersData ?? [];

  const fullName = user?.name || customerPassData?.customer_name || "";
  const firstName = fullName.split(" ")[0] || null;
  const initials =
    fullName.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";

  const hasActivePass = pass?.status === "Active";
  const passTypeKey = PASS_DISPLAY[pass?.pass_type] ? pass.pass_type : "3months";
  const passName = tPass(`${passTypeKey}.name`, PASS_DISPLAY[passTypeKey].name);
  const passId = extractPassId(pass?.referral_link);
  const daysLeft = pass ? getDaysRemaining(pass.expiration_date) : 0;
  const statusLabel = pass ? t(`pass_status.${pass.status.toLowerCase()}`, pass.status) : "";
  const validUntil = pass?.expiration_date
    ? new Date(pass.expiration_date).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

  const inviteCode = passId ? passId.toUpperCase() : null;
  const invitesUsed = passDashboard?.total_referrals ?? 0;
  const creditsEarned = Number(passDashboard?.total_credit ?? 0).toFixed(2);

  const activityItems = activityData?.data ?? [];

  /* ── Home tab — 4 category tiles (Groceries/Eat & Drink/Experiences/Services) ──
     GET /api/categories now returns location_count/benefit_count/has_new per
     category alongside taxonomy (backend brief #1) — no separate locations
     fetch needed just to compute tile counts. */
  const { data: apiCategories = [] } = useCategories();
  const categoryTiles = [...apiCategories]
    .filter((c) => c.is_active !== false)
    .sort((a, b) => compareCategoriesBySlug(a.slug, b.slug));
  const { mutate: toggleLike } = useToggleLike();

  // Category detail drill-down — tapping a tile swaps the rest of Home for
  // that category's "Relevant now" + "Your places" view, in place, without
  // leaving the Home tab (kept shareable via ?category=<slug>).
  const [activeCategorySlug, setActiveCategorySlug] = useState(getInitialCategorySlug);
  const activeCategory = categoryTiles.find((c) => c.slug === activeCategorySlug) || null;

  const openCategory = (slug) => {
    setActiveCategorySlug(slug);
    window.history.replaceState(null, "", `${window.location.pathname}?category=${slug}`);
  };
  const closeCategory = () => {
    setActiveCategorySlug(null);
    window.history.replaceState(null, "", window.location.pathname);
  };
  // "Browse this category" CTA from an empty "Your places" — same ?category=
  // deep-link Locations.js's main-category filter already reads.
  const goToLocationsForCategory = (slug) => {
    onNavigate("locations");
    window.history.replaceState(null, "", `/locations?category=${slug}`);
  };

  // Swapping between the tile grid and a category's (much shorter) detail view
  // doesn't change the page's scroll position on its own — left at whatever
  // offset the tile was clicked from, that offset can land past the new
  // content's end, reading as an unexplained jump to the footer. Reset to top
  // on every open/close instead of leaving that to chance.
  useEffect(() => {
    if (activeSection === "home") window.scrollTo({ top: 0 });
  }, [activeCategorySlug, activeSection]);

  const { data: categoryBenefitsFeed, isLoading: categoryBenefitsLoading } = useBenefitsFeed(
    { limit: 10, locale, category: activeCategorySlug },
    { enabled: !!activeCategorySlug },
  );
  const categoryRelevantNow = categoryBenefitsFeed?.items ?? [];

  const { data: categoryPlacesData, isLoading: categoryPlacesLoading } = useCustomerPlaces(activeCategorySlug);
  const categoryPlaces = categoryPlacesData?.items ?? [];

  /* ── Home tab — "For You" strip (new / not-redeemed / update) ── */
  const { data: forYouFeed } = useForYouFeed({ limit: 10, locale });
  const forYouItems = forYouFeed?.items ?? [];

  /* ── Home tab — "Available now" (single usable benefit) ──── */
  const { data: availableBenefitsFeed } = useBenefitsFeed({ limit: 5, locale });
  // Only benefits the member can actually use right now: valid today, and not
  // locked behind a pass they don't currently hold — same rule as Home.js's cards.
  const availableNowBenefit = (availableBenefitsFeed?.items ?? [])
    .filter(isDealValidToday)
    .find((b) => (b.visibility || "public") !== "pass_required" || hasActivePass) ?? null;
  const availableNowExpiry = availableNowBenefit?.end_date
    ? new Date(availableNowBenefit.end_date).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;
  const handleUseAvailableNow = () => {
    if (!availableNowBenefit) return;
    onNavigate("benefit-details", null, {
      ...availableNowBenefit,
      locationSlug: availableNowBenefit.location_slug,
    });
  };

  // Locations.js's Benefits tab is a client-side toggle (?view=benefits), not its own
  // route — same pushState-then-replaceState pattern Home.js uses to deep-link there.
  const goToLocationsBenefits = () => {
    onNavigate("locations");
    window.history.replaceState(null, "", "/locations?view=benefits");
  };

  /* ── Home tab — "Your favorites" ─────────────────────────── */
  const { data: likesData } = useLikes();
  const favoriteLocations = (likesData?.items ?? [])
    .filter((i) => i.entity_type === "location" && i.location)
    .map((i) => i.location)
    .slice(0, 8);

  const selectSection = (key) => {
    setActiveSection(key);
    setSidebarOpen(false);
    // Leaving Home (via sidebar nav) always drops any open category drill-down —
    // re-entering Home should land back on the tile grid, not a stale category.
    setActiveCategorySlug(null);
    // Keeps the tab in the URL so a back/forward nav (or remount) lands back
    // on the tab the user was on instead of resetting to Home.
    const tabQuery = SECTION_TO_TAB_QUERY[key] || key;
    const url = key === "home" ? window.location.pathname : `${window.location.pathname}?tab=${tabQuery}`;
    window.history.replaceState(null, "", url);
  };

  const handleLogout = () => {
    logout(undefined, { onSettled: () => onNavigate && onNavigate("home") });
  };

  // Account no longer exists server-side (404 from delete request) — treat as logged out
  const handleAccountNotFound = () => {
    setAccessToken(null);
    qc.clear();
    setShowDeleteModal(false);
    onNavigate && onNavigate("home");
  };

  /* ── Reusable pieces ─────────────────────────────────────── */
  const PassCard = ({ expanded }) => {
    if (passLoading) {
      return (
        <div className="mp-mob-pass-card">
          <div className="mp-mob-pass-top">
            <div className="mp-mob-pass-card-info">
              <Skeleton h={18} w={140} r={6} style={{ marginBottom: 10 }} />
              <Skeleton h={13} w={100} r={6} />
            </div>
            <Skeleton h={62} w={62} r={12} />
          </div>
          {expanded && (
            <div className="dash-pass-meta">
              <Skeleton h={15} w="70%" r={6} style={{ marginBottom: 10 }} />
              <Skeleton h={15} w="55%" r={6} />
            </div>
          )}
          <Skeleton h={44} r={12} style={{ marginTop: 12 }} />
          <Skeleton h={44} r={12} style={{ marginTop: 12 }} />
        </div>
      );
    }
    if (!hasActivePass) {
      return (
        <div className="dash-no-pass-card">
          <p className="dash-no-pass-text">{t("pass.no_pass", "You don't have an active pass yet.")}</p>
          <button type="button" className="mp-mob-pass-btn mp-mob-pass-btn--primary" onClick={() => onNavigate("passes")}>
            {t("pass.cta_get", "View passes")}
          </button>
        </div>
      );
    }
    return (
      <div className="mp-mob-pass-card">
        <div className="mp-mob-pass-top">
          <div className="mp-mob-pass-card-info">
            <div className="mp-mob-pass-card-name">
              <IconCrown /> {passName}
            </div>
            <div className="mp-mob-pass-card-days">
              {daysLeft} {t("pass.days_suffix", "days remaining")}
            </div>
          </div>
          {pass.qr_code_base64 && (
            <div className="mp-mob-pass-card-qr">
              <img src={pass.qr_code_base64} alt="Your QR code" />
            </div>
          )}
        </div>

        {expanded && (
          <div className="dash-pass-meta">
            {validUntil && (
              <div className="dash-pass-meta-row">
                <Calendar size={15} strokeWidth={2} />
                <span>{t("pass.valid_until", "Valid until")} <strong>{validUntil}</strong></span>
              </div>
            )}
            {inviteCode && (
              <div className="dash-pass-meta-row">
                <Hash size={15} strokeWidth={2} />
                <span>{t("pass.member_number", "Member number")} <strong>{inviteCode}</strong></span>
              </div>
            )}
          </div>
        )}

        <button type="button" className="mp-mob-pass-btn mp-mob-pass-btn--primary" onClick={() => onNavigate("locations")}>
          {t("pass.cta_use", "Use Benefits")}
        </button>
        <button type="button" className="mp-mob-pass-btn mp-mob-pass-btn--ghost" onClick={() => onNavigate("pass-details")}>
          {t("pass.cta_details", "View pass details")}
        </button>
      </div>
    );
  };

  const ActivityList = ({ limit }) => {
    if (activitiesLoading) {
      return (
        <div className="mp-mob-activity-list">
          {Array.from({ length: Math.min(limit, 3) }).map((_, i) => (
            <div className="mp-mob-activity-row" key={i}>
              <Skeleton h={44} w={44} r={999} />
              <span className="mp-mob-activity-body">
                <Skeleton h={14} w="60%" r={6} style={{ marginBottom: 8 }} />
                <Skeleton h={12} w="80%" r={6} />
              </span>
            </div>
          ))}
        </div>
      );
    }
    return (
    <>
      {activityItems.length === 0 && (
        <p className="dash-activity-empty">{t("activity.empty", "No activity yet.")}</p>
      )}
      <div className="mp-mob-activity-list">
        {activityItems.slice(0, limit).map((item) => {
          const Icon = ACTIVITY_ICONS[item.icon] || DEFAULT_ACTIVITY_ICON;
          const color = activityToneClass(item.color);
          const target = resolveActivityTarget(item);
          return (
            <button
              type="button"
              className="mp-mob-activity-row"
              key={item.id}
              onClick={() => target && onNavigate(target.page, null, target.data)}
            >
              <span className={`mp-mob-activity-ico mp-mob-activity-ico--${color}`}>
                <Icon size={20} strokeWidth={2} />
              </span>
              <span className="mp-mob-activity-body">
                <span className="mp-mob-activity-row-title">{item.title}</span>
                <span className="mp-mob-activity-row-desc">{item.description}</span>
              </span>
              <ChevronRight size={16} strokeWidth={2} />
            </button>
          );
        })}
      </div>
    </>
    );
  };

  /* ── Section content ─────────────────────────────────────── */
  const renderCategoryDetail = () => {
    if (!activeCategory) return null;
    const CatIcon = getCategoryIcon(activeCategory.slug);
    const catColor = getCategoryColor(activeCategory.slug);

    return (
      <section className="dash-cat-detail">
        <div className="dash-cat-detail-head">
          <button type="button" className="dash-cat-detail-back" aria-label="Back" onClick={closeCategory}>
            <ArrowLeft size={20} strokeWidth={2} />
          </button>
          <span className={`dash-cat-detail-icon dash-cat-detail-icon--${catColor}`}>
            <CatIcon size={18} strokeWidth={2} />
          </span>
          <h1 className="dash-cat-detail-title">{locale === "nl" ? activeCategory.name_nl || activeCategory.name : activeCategory.name}</h1>
        </div>

        <section className="dash-home-recommend-section dash-cat-detail-section">
          <div className="dash-home-recommend-head">
            <h2 className="dash-home-recommend-title">{t("category.relevant_now_title", "Relevant now")}</h2>
            <button type="button" className="dash-home-recommend-viewall" onClick={() => goToLocationsForCategory(activeCategory.slug)}>
              {t("home.recommended_viewall", "View all")} <ChevronRight size={14} strokeWidth={2} />
            </button>
          </div>

          {categoryBenefitsLoading ? (
            <div className="dash-home-recommend-row">
              {[0, 1, 2].map((i) => <Skeleton key={i} h={150} w={150} r={14} style={{ flexShrink: 0 }} />)}
            </div>
          ) : categoryRelevantNow.length > 0 ? (
            <div className="dash-home-recommend-row">
              {categoryRelevantNow.map((benefit) => (
                <div
                  className="dash-home-recommend-card"
                  key={benefit.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onNavigate("benefit-details", null, { ...benefit, locationSlug: benefit.location_slug })}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onNavigate("benefit-details", null, { ...benefit, locationSlug: benefit.location_slug }); }}
                >
                  <div className="dash-home-recommend-img-wrap">
                    <img src={benefit.image || "/images/10.png"} alt={benefit.title} className="dash-home-recommend-img" />
                  </div>
                  <div className="dash-home-recommend-body">
                    <p className="dash-home-recommend-name">{benefit.title}</p>
                    <p className="dash-home-recommend-meta">{benefit.location_name}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="dash-home-recommend-empty">{t("category.relevant_now_empty", "No relevant benefits here right now.")}</p>
          )}
        </section>

        <section className="dash-home-recommend-section dash-cat-detail-section">
          <div className="dash-home-recommend-head">
            <h2 className="dash-home-recommend-title">{t("category.your_places_title", "Your places")}</h2>
          </div>

          {!user ? (
            <div className="dash-cat-empty-card">
              <p className="dash-no-pass-text">{t("category.your_places_signin", "Sign in to see your places in this category.")}</p>
            </div>
          ) : categoryPlacesLoading ? (
            <div className="mp-mob-activity-list">
              {[0, 1].map((i) => (
                <div className="mp-mob-activity-row" key={i}>
                  <Skeleton h={44} w={44} r={999} />
                  <span className="mp-mob-activity-body">
                    <Skeleton h={14} w="60%" r={6} style={{ marginBottom: 8 }} />
                    <Skeleton h={12} w="80%" r={6} />
                  </span>
                </div>
              ))}
            </div>
          ) : categoryPlaces.length > 0 ? (
            <div className="mp-mob-activity-list">
              {categoryPlaces.map((place) => {
                const lastOrder = place.last_order_at
                  ? new Date(place.last_order_at).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", { day: "numeric", month: "short" })
                  : null;
                return (
                  <button
                    type="button"
                    className="mp-mob-activity-row"
                    key={place.id}
                    onClick={() => onNavigate("location-details", null, place)}
                  >
                    <span className="mp-mob-activity-ico mp-mob-activity-ico--gold">
                      {place.liked ? <Heart size={20} strokeWidth={2} /> : <Clock size={20} strokeWidth={2} />}
                    </span>
                    <span className="mp-mob-activity-body">
                      <span className="mp-mob-activity-row-title">{place.name}</span>
                      <span className="mp-mob-activity-row-desc">
                        {place.liked && lastOrder
                          ? `${t("category.tag_liked", "Liked")} · ${t("category.tag_last_order", "Last order")} ${lastOrder}`
                          : place.liked
                            ? t("category.tag_liked", "Liked")
                            : lastOrder
                              ? `${t("category.tag_last_order", "Last order")} ${lastOrder}`
                              : place.city}
                      </span>
                    </span>
                    <ChevronRight size={16} strokeWidth={2} />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="dash-cat-empty-card">
              <p className="dash-no-pass-text">{t("category.your_places_empty", "No places here yet.")}</p>
              <button type="button" className="mp-mob-pass-btn mp-mob-pass-btn--primary" onClick={() => goToLocationsForCategory(activeCategory.slug)}>
                {t("category.browse_cta", "Browse this category")}
              </button>
            </div>
          )}
        </section>
      </section>
    );
  };

  const renderHome = () => {
    if (activeCategorySlug) return renderCategoryDetail();
    const forYouTagLabels = FOR_YOU_TAG_LABELS(t);
    return (
    <>
    <section className="dash-home-summary-section">
      {passLoading ? (
        <Skeleton h={104} r={18} />
      ) : hasActivePass ? (
        <div className="dash-home-summary-card">
          <div className="dash-home-summary-top">
            <div className="dash-home-summary-visual">
              <span className="dash-home-summary-visual-crown">
                <IconCrown />
              </span>
              <span className="dash-home-summary-visual-text">{t("home.brand_line1", "LOCALS CHOICE")}</span>
              <span className="dash-home-summary-visual-pass">{t("home.brand_line2", "PASS")}</span>
            </div>

            <div className="dash-home-summary-info">
              <h2 className="dash-home-summary-title">{t("home.pass_title", "Locals Choice Pass")}</h2>
              <span className="dash-home-pass-badge">
                <CheckCircle2 size={13} strokeWidth={2.5} />
                {statusLabel}
              </span>
            </div>
          </div>

          <div className="dash-home-summary-meta">
            {validUntil && (
              <div className="dash-home-summary-meta-row">
                <Calendar size={15} strokeWidth={2} />
                <span className="dash-home-summary-meta-text">
                  <span className="dash-home-summary-meta-label">{t("pass.valid_until", "Valid until")}</span>
                  <strong className="dash-home-summary-meta-value">{validUntil}</strong>
                </span>
              </div>
            )}
            {inviteCode && (
              <div className="dash-home-summary-meta-row">
                <UserIcon size={15} strokeWidth={2} />
                <span className="dash-home-summary-meta-text">
                  <span className="dash-home-summary-meta-label">{t("pass.member_number", "Member number")}</span>
                  <strong className="dash-home-summary-meta-value">{inviteCode}</strong>
                </span>
              </div>
            )}
          </div>

          <button type="button" className="dash-home-summary-cta" onClick={() => selectSection("pass")}>
            <CreditCard size={16} strokeWidth={2} />
            {t("pass.cta_show", "Show My Pass")}
          </button>
        </div>
      ) : (
        <div className="dash-home-summary-card dash-home-summary-card--empty">
          <p className="dash-no-pass-text">{t("pass.no_pass", "You don't have an active pass yet.")}</p>
          <button type="button" className="mp-mob-pass-btn mp-mob-pass-btn--primary" onClick={() => onNavigate("passes")}>
            {t("pass.cta_get", "View passes")}
          </button>
        </div>
      )}
    </section>

    {/* Logged-in members never see Home.js, so this is their only way to the
        same location filters + category/fulfilment discover flow it offers. */}
    <div className="dash-home-discover-wrap">
      <LocalDiscoverySection onNavigate={onNavigate} />
    </div>

    {forYouItems.length > 0 && (
      <section className="dash-foryou-section">
        <div className="dash-home-recommend-head">
          <h2 className="dash-home-recommend-title">{t("home.for_you_title", "For You")}</h2>
        </div>
        <div className="dash-foryou-row">
          {forYouItems.map((item) => {
            const expiry = item.end_date
              ? new Date(item.end_date).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
                  day: "numeric",
                  month: "short",
                })
              : null;
            const meta = [item.location_name, expiry ? `${t("home.available_now_expires", "Expires")} ${expiry}` : null]
              .filter(Boolean)
              .join(" • ");
            return (
              <div
                className="dash-foryou-card"
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => onNavigate("benefit-details", null, { ...item, locationSlug: item.location_slug })}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onNavigate("benefit-details", null, { ...item, locationSlug: item.location_slug }); }}
              >
                <span className={`dash-foryou-tag dash-foryou-tag--${item.for_you_tag}`}>
                  {item.for_you_tag === "new_benefit" && <Sparkles size={11} strokeWidth={2.5} />}
                  {forYouTagLabels[item.for_you_tag] ?? item.for_you_tag}
                </span>
                <p className="dash-foryou-title">{item.title}</p>
                {meta && <p className="dash-foryou-meta">{meta}</p>}
              </div>
            );
          })}
        </div>
      </section>
    )}

    {categoryTiles.length > 0 && (
      <section className="dash-cat-tiles-section">
        <div className="dash-home-recommend-head">
          <h2 className="dash-home-recommend-title">{t("home.categories_title", "Your local categories")}</h2>
        </div>
        <div className="dash-cat-tiles-grid">
          {categoryTiles.map((cat) => {
            const CatIcon = getCategoryIcon(cat.slug);
            const catColor = getCategoryColor(cat.slug);
            return (
              <button
                type="button"
                className={`dash-cat-tile${cat.image_url ? " dash-cat-tile--has-image" : ""}`}
                key={cat.slug}
                style={cat.image_url ? { "--dash-cat-tile-bg-image": `url(${cat.image_url})` } : undefined}
                onClick={() => openCategory(cat.slug)}
              >
                {cat.has_new && (
                  <span className="dash-cat-tile-badge">{t("home.categories_new_badge", "New")}</span>
                )}
                <span className={`dash-cat-tile-icon dash-cat-tile-icon--${catColor}`}>
                  <CatIcon size={20} strokeWidth={2} />
                </span>
                <span className="dash-cat-tile-name">{locale === "nl" ? cat.name_nl || cat.name : cat.name}</span>
                <span className="dash-cat-tile-meta">
                  {cat.location_count ?? 0} {t("home.categories_places", "Places")}
                  {" · "}
                  {cat.benefit_count ?? 0} {t("home.categories_benefits", "Benefits")}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    )}

    {availableNowBenefit && (
      <section className="dash-home-available-section">
        <div className="dash-home-recommend-head">
          <h2 className="dash-home-recommend-title">{t("home.available_now_title", "Available now")}</h2>
          <button type="button" className="dash-home-recommend-viewall" onClick={goToLocationsBenefits}>
            {t("home.recommended_viewall", "View all")} <ChevronRight size={14} strokeWidth={2} />
          </button>
        </div>

        <div className="dash-home-available-card" onClick={handleUseAvailableNow} role="button" tabIndex={0}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleUseAvailableNow(); }}
        >
          <img
            src={availableNowBenefit.image || "/images/10.png"}
            alt={availableNowBenefit.title}
            className="dash-home-available-img"
          />
          <div className="dash-home-available-body">
            <span className="dash-home-pass-badge">
              <CheckCircle2 size={13} strokeWidth={2.5} />
              {t("home.available_now_accepted", "Accepted")}
            </span>
            <p className="dash-home-available-name">{availableNowBenefit.title}</p>
            <p className="dash-home-available-meta">
              {[availableNowBenefit.location_name, availableNowExpiry ? `${t("home.available_now_expires", "Expires")} ${availableNowExpiry}` : null]
                .filter(Boolean)
                .join(" • ")}
            </p>
          </div>
          <button
            type="button"
            className="dash-home-available-cta"
            onClick={(e) => { e.stopPropagation(); handleUseAvailableNow(); }}
          >
            <Ticket size={16} strokeWidth={2} />
            {t("home.available_now_cta", "Use Now")}
          </button>
        </div>
      </section>
    )}

    {favoriteLocations.length > 0 && (
      <section className="dash-home-recommend-section">
        <div className="dash-home-recommend-head">
          <h2 className="dash-home-recommend-title">{t("home.favorites_title", "Your favorites")}</h2>
          <button type="button" className="dash-home-recommend-viewall" onClick={() => selectSection("likes")}>
            {t("home.recommended_viewall", "View all")} <ChevronRight size={14} strokeWidth={2} />
          </button>
        </div>

        <div className="dash-home-recommend-row">
          {favoriteLocations.map((location) => {
            const ctaLabel = location.book_active
              ? t("home.favorites_cta_book", "Book Again")
              : location.order_active
                ? t("home.favorites_cta_order", "Order Again")
                : t("home.favorites_cta_visit", "Visit Again");
            return (
              <div
                className="dash-home-recommend-card"
                key={location.id}
                role="button"
                tabIndex={0}
                onClick={() => onNavigate("location-details", null, location)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onNavigate("location-details", null, location); }}
              >
                <div className="dash-home-recommend-img-wrap">
                  <img src={location.images?.[0] || "/images/10.png"} alt={location.name} className="dash-home-recommend-img" />
                  <button
                    type="button"
                    className="dash-home-recommend-fav-btn dash-home-recommend-fav-btn--active"
                    aria-label="Remove favorite"
                    onClick={(e) => { e.stopPropagation(); toggleLike({ entityType: "location", entityId: location.id, liked: true }); }}
                  >
                    <Heart size={14} strokeWidth={2} fill="var(--lc-gold-bright)" color="var(--lc-gold-bright)" />
                  </button>
                </div>
                <div className="dash-home-recommend-body">
                  <p className="dash-home-recommend-name">{location.name}</p>
                  <p className="dash-home-recommend-meta">
                    {[location.category, location.city].filter(Boolean).join(" • ")}
                  </p>
                  <button
                    type="button"
                    className="dash-home-recommend-cta"
                    onClick={(e) => { e.stopPropagation(); onNavigate("location-details", null, location); }}
                  >
                    {ctaLabel}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    )}
    </>
    );
  };

  const renderOverview = () => (
    <>
      <section className="mp-mob-pass">
        <div className="mp-mob-pass-head">
          <h2 className="mp-mob-pass-title">{t("pass.title", "My Pass")}</h2>
          {pass && (
            <span className={`mp-mob-pass-status mp-mob-pass-status--${pass.status.toLowerCase()}`}>{statusLabel}</span>
          )}
        </div>
        <PassCard />
      </section>

      <div className="mp-mob-invite-activity-grid">
        {(passLoading || passDashboardLoading) && (
          <section className="mp-mob-invite">
            <h2 className="mp-mob-invite-title">{t("invite.title", "Invite and credits")}</h2>
            <Skeleton h={200} r={16} />
          </section>
        )}

        {!passLoading && !passDashboardLoading && inviteCode && (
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
        )}

        <section className="mp-mob-activity">
          <div className="mp-mob-activity-head">
            <h2 className="mp-mob-activity-title">{t("activity.title", "Recent activity")}</h2>
            <button type="button" className="mp-mob-activity-viewall" onClick={() => selectSection("activity")}>
              {t("activity.viewall", "View all activity")} <ChevronRight size={14} strokeWidth={2} />
            </button>
          </div>
          <ActivityList limit={3} />
        </section>
      </div>
    </>
  );

  const renderPass = () => (
    <section className="dash-home-pass-section">
      <div className="dash-home-pass-topbar">
        <h1 className="dash-home-pass-title">{t("pass.page_title", "My Pass")}</h1>
        <button
          type="button"
          className="dash-home-pass-bell"
          aria-label="Activity"
          onClick={() => selectSection("activity")}
        >
          <Bell size={20} strokeWidth={2} />
          <UnreadBadge count={unreadCount} />
        </button>
      </div>

      {passLoading ? (
        <Skeleton h={280} r={20} />
      ) : hasActivePass ? (
        <div className="dash-home-pass-card">
          <div className="dash-home-pass-main">
            <div className="dash-home-pass-visual">
              <img src="/logo-without-text-white-stripe.png" alt="" className="dash-home-pass-logo" />
              <span className="dash-home-pass-brand-text">{t("home.brand_line1", "LOCALS CHOICE")}</span>
              <span className="dash-home-pass-brand-pass">{t("home.brand_line2", "PASS")}</span>
              {pass.qr_code_base64 && (
                <div className="dash-home-pass-qr dash-home-pass-qr--inline">
                  <img src={pass.qr_code_base64} alt="Your QR code" />
                </div>
              )}
            </div>

            <div className="dash-home-pass-info">
              <span className="dash-home-pass-badge">
                <CheckCircle2 size={13} strokeWidth={2.5} />
                {statusLabel}
              </span>

              {validUntil && (
                <div className="dash-home-pass-meta-row">
                  <Calendar size={16} strokeWidth={2} />
                  <span className="dash-home-pass-meta-text">
                    <span className="dash-home-pass-meta-label">{t("pass.valid_until", "Valid until")}</span>
                    <strong className="dash-home-pass-meta-value">{validUntil}</strong>
                  </span>
                </div>
              )}

              {inviteCode && (
                <div className="dash-home-pass-meta-row">
                  <Hash size={16} strokeWidth={2} />
                  <span className="dash-home-pass-meta-text">
                    <span className="dash-home-pass-meta-label">{t("pass.member_number", "Member number")}</span>
                    <strong className="dash-home-pass-meta-value">{inviteCode}</strong>
                  </span>
                </div>
              )}
            </div>

            {pass.qr_code_base64 && (
              <div className="dash-home-pass-qr dash-home-pass-qr--aside">
                <img src={pass.qr_code_base64} alt="Your QR code" />
              </div>
            )}
          </div>

          <div className="dash-home-pass-actions">
            <button type="button" className="dash-home-pass-details-btn" onClick={() => onNavigate("pass-details")}>
              <CreditCard size={16} strokeWidth={2} />
              {t("pass.cta_details", "Pass details")}
            </button>
          </div>
        </div>
      ) : (
        <div className="dash-home-pass-card dash-home-pass-card--empty">
          <p className="dash-no-pass-text">{t("pass.no_pass", "You don't have an active pass yet.")}</p>
          <button type="button" className="mp-mob-pass-btn mp-mob-pass-btn--primary" onClick={() => onNavigate("passes")}>
            {t("pass.cta_get", "View passes")}
          </button>
        </div>
      )}
    </section>
  );

  const renderActivity = () => {
    const days = [...new Set(fullActivityItems.map((i) => activityDayLabel(i.created_at)))];
    const hasMore = fullActivityData ? fullActivityItems.length < fullActivityData.total : false;
    const activityFilters = ACTIVITY_FILTERS(t);

    return (
      <section className="mp-mob-activity">
        <div className="dash-activity-filters">
          {activityFilters.map((f) => (
            <button
              type="button"
              key={f.key}
              className={`dash-activity-filter${activityFilter === f.key ? " dash-activity-filter--active" : ""}`}
              onClick={() => setActivityFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {fullActivityError && (
          <p className="dash-activity-empty">{t("activity.error", "Couldn't load activity. Please try again.")}</p>
        )}

        {!fullActivityError && !fullActivityLoading && days.length === 0 && (
          <p className="dash-activity-empty">{t("activity.empty", "No activity yet.")}</p>
        )}

        {fullActivityLoading && fullActivityItems.length === 0 && (
          <div className="mp-mob-activity-list">
            {Array.from({ length: 3 }).map((_, i) => (
              <div className="mp-mob-activity-row" key={i}>
                <Skeleton h={44} w={44} r={999} />
                <span className="mp-mob-activity-body">
                  <Skeleton h={14} w="60%" r={6} style={{ marginBottom: 8 }} />
                  <Skeleton h={12} w="80%" r={6} />
                </span>
              </div>
            ))}
          </div>
        )}

        {days.map((day) => (
          <div className="dash-activity-group" key={day}>
            <h3 className="dash-activity-group-title">{day}</h3>
            <div className="mp-mob-activity-list">
              {fullActivityItems.filter((i) => activityDayLabel(i.created_at) === day).map((item) => {
                const Icon = ACTIVITY_ICONS[item.icon] || DEFAULT_ACTIVITY_ICON;
                const color = activityToneClass(item.color);
                const statusTone = activityToneClass(item.status?.tone);
                const target = resolveActivityTarget(item);
                return (
                  <button
                    type="button"
                    className={`mp-mob-activity-row dash-activity-row${item.is_read ? "" : " dash-activity-row--unread"}`}
                    key={item.id}
                    onClick={() => handleActivityItemClick(item)}
                    disabled={!target}
                  >
                    <span className={`mp-mob-activity-ico mp-mob-activity-ico--${color}`}>
                      <Icon size={20} strokeWidth={2} />
                    </span>
                    <span className="mp-mob-activity-body">
                      <span className="mp-mob-activity-row-title">{item.title}</span>
                      <span className="mp-mob-activity-row-desc dash-activity-row-desc--wrap">{item.description}</span>
                      <span className="mp-mob-activity-row-when">{day} {t("activity.at", "at")} {activityTimeOfDay(item.created_at)}</span>
                      {item.status?.label && (
                        <span className={`dash-activity-row-status dash-activity-row-status--${statusTone}`}>
                          {item.status.label}
                        </span>
                      )}
                    </span>
                    {!item.is_read && <span className="dash-activity-row-dot" aria-hidden="true" />}
                    {target && <ChevronRight size={16} strokeWidth={2} />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {hasMore && (
          <button
            type="button"
            className="dash-activity-loadmore"
            disabled={fullActivityLoading}
            onClick={() => setActivityPage((p) => p + 1)}
          >
            {fullActivityLoading ? t("activity.loading", "Loading…") : t("activity.load_more", "Load more")}
          </button>
        )}
      </section>
    );
  };

  const renderTracking = () => (
    <section className="mp-mob-activity">
      {ordersLoading ? (
        <div className="mp-mob-activity-list">
          {[0, 1, 2].map((i) => (
            <div className="mp-mob-activity-row" key={i}>
              <Skeleton h={44} w={44} r={999} />
              <span className="mp-mob-activity-body">
                <Skeleton h={14} w="60%" r={6} style={{ marginBottom: 8 }} />
                <Skeleton h={12} w="80%" r={6} />
              </span>
            </div>
          ))}
        </div>
      ) : ordersError ? (
        <p className="dash-activity-empty">
          {t("tracking.error", "Couldn't load your orders.")} ({ordersError.message})
        </p>
      ) : orders.length === 0 ? (
        <p className="dash-activity-empty">{t("tracking.empty", "You haven't placed any orders yet.")}</p>
      ) : (
        <div className="mp-mob-activity-list">
          {orders.map((order) => {
            const tone = order.status === "completed" ? "green" : order.status === "declined" ? "orange" : "purple";
            const Icon = order.fulfilment?.method === "delivery" ? Truck : order.fulfilment?.method === "dine_in" ? Utensils : ShoppingBag;
            const when = order.created_at
              ? new Date(order.created_at).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })
              : null;
            return (
              <button
                type="button"
                className="mp-mob-activity-row"
                key={order.id}
                onClick={() => onNavigate("order-track", null, { id: order.id })}
              >
                <span className={`mp-mob-activity-ico mp-mob-activity-ico--${tone}`}>
                  <Icon size={20} strokeWidth={2} />
                </span>
                <span className="mp-mob-activity-body">
                  <span className="mp-mob-activity-row-title">
                    {order.location?.name || t("tracking.order_fallback", "Order")}
                  </span>
                  <span className="mp-mob-activity-row-desc">
                    {t(`tracking.status_${order.status}`, ORDER_STATUS_LABELS[order.status] || order.status)}
                    {order.totals?.total != null ? ` · ${formatPrice(order.totals.total)}` : ""}
                  </span>
                  {when && <span className="mp-mob-activity-row-when">{when}</span>}
                </span>
                <ChevronRight size={16} strokeWidth={2} />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );

  const SECTION_RENDERERS = {
    home: renderHome,
    overview: renderOverview,
    pass: renderPass,
    tracking: renderTracking,
    activity: renderActivity,
    profile: () => <Profile onNavigate={onNavigate} />,
    likes: () => <Likes onNavigate={onNavigate} />,
    payments: () => <Payments onNavigate={onNavigate} />,
    referrals: () => <MyReferral onNavigate={onNavigate} />,
    addresses: () => <AddressSettings onNavigate={onNavigate} backPage="dashboard" />,
    // backPage="dashboard" — the embedded sidebar entry shouldn't kick the member
    // out to the separate /settings page on back/save like the standalone route does.
    preferences: () => <Preferences onNavigate={onNavigate} backPage="dashboard" />,
  };

  const sections = SECTIONS(t);
  const accountLinks = ACCOUNT_LINKS(t);
  const activeLabel = [...sections, ...accountLinks].find((s) => s.key === activeSection)?.label;
  const isEmbeddedPage = EMBEDDED_PAGE_SECTIONS.has(activeSection);

  return (
    <main className="mp-page dash-page">
      {/* Backdrop is fixed and needs to sit above BottomNav (mobile drawer only)
          — .dash-page overrides .mp-page's overflow-x so fixed descendants aren't
          clipped to the page's content box instead of the real viewport. */}
      <button
        type="button"
        className="dash-sidebar-backdrop"
        aria-hidden={!sidebarOpen}
        style={{ display: sidebarOpen ? "block" : "none" }}
        onClick={() => setSidebarOpen(false)}
      />

      <div className="dash-shell">
        {/* ── SIDEBAR (desktop: sticky, in flow; mobile: fixed drawer) ── */}
        <aside className={`dash-sidebar${sidebarOpen ? " dash-sidebar--open" : ""}`}>
          <div className="dash-sidebar-head">
            {userLoading ? (
              <>
                <Skeleton h={40} w={40} r={999} />
                <div className="dash-sidebar-user">
                  <Skeleton h={13} w={80} r={6} style={{ marginBottom: 6 }} />
                  <Skeleton h={11} w={120} r={6} />
                </div>
              </>
            ) : (
              <>
                <span className="mp-mob-account-avatar">{initials}</span>
                <div className="dash-sidebar-user">
                  <p className="dash-sidebar-name">{firstName}</p>
                  <p className="dash-sidebar-email">{user?.email}</p>
                </div>
              </>
            )}
            <button type="button" className="dash-sidebar-close" aria-label="Close menu" onClick={() => setSidebarOpen(false)}>
              <X size={20} strokeWidth={2} />
            </button>
          </div>

          <nav className="dash-sidebar-nav">
            {sections.map(({ key, label, Icon }) => (
              <button
                type="button"
                key={key}
                className={`dash-sidebar-nav-item${activeSection === key ? " dash-sidebar-nav-item--active" : ""}`}
                onClick={() => selectSection(key)}
              >
                <Icon size={18} strokeWidth={2} />
                <span>{label}</span>
              </button>
            ))}

            {accountLinks.map(({ key, label, Icon }) => (
              <button
                type="button"
                key={key}
                className={`dash-sidebar-nav-item${activeSection === key ? " dash-sidebar-nav-item--active" : ""}`}
                onClick={() => selectSection(key)}
              >
                <Icon size={18} strokeWidth={2} />
                <span>{label}</span>
              </button>
            ))}

            <button
              type="button"
              className="dash-sidebar-nav-item"
              onClick={() => { setSidebarOpen(false); openContactModal(); }}
            >
              <HelpCircle size={18} strokeWidth={2} />
              <span>{t("account_links.support", "Support")}</span>
            </button>

            <button
              type="button"
              className="dash-sidebar-nav-item"
              onClick={() => { setSidebarOpen(false); setShowDeleteModal(true); }}
            >
              <Trash2 size={18} strokeWidth={2} />
              <span>{t("account_links.delete_account", "Delete account")}</span>
            </button>
          </nav>

          <button type="button" className="dash-sidebar-footer-btn" onClick={handleLogout} disabled={isLoggingOut}>
            <LogOut size={18} strokeWidth={2} />
            {isLoggingOut ? t("account.logout_loading", "Logging out…") : t("account.logout", "Log out")}
          </button>
        </aside>

        {/* ── CONTENT ───────────────────────────────────────── */}
        <div className="dash-content">
          <div className="dash-mobile-topbar dash-mobile-topbar--sticky">
            <button type="button" className="dash-menu-toggle" aria-label="Open menu" onClick={() => setSidebarOpen(true)}>
              <Menu size={22} strokeWidth={2} />
            </button>
            <h1 className="dash-mobile-topbar-title">{activeLabel}</h1>
          </div>

          {!isEmbeddedPage && activeSection !== "pass" && (
            <div
              className={`mp-mob-account dash-content-head dash-content-head--sticky${activeSection !== "overview" ? " dash-content-head--tight" : ""}`}
            >
              <h1 className="mp-mob-account-title dash-desktop-title">{activeLabel}</h1>
              {activeSection === "overview" && (
                <p className="mp-mob-account-welcome">
                  {t("welcome", "Welcome back,")} {firstName}.
                </p>
              )}
            </div>
          )}

          {SECTION_RENDERERS[activeSection]()}
        </div>
      </div>

      {showDeleteModal && (
        <DeleteAccountModal
          onClose={() => setShowDeleteModal(false)}
          onAccountNotFound={handleAccountNotFound}
        />
      )}
    </main>
  );
};

export default Dashboard;
