import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { MapPin, Gift, ChevronDown, Search, SlidersHorizontal, Star, Heart, Navigation, Info, QrCode, Clock, Lock, X, Filter, Check } from "lucide-react";
import "../styles/Locations.css";
import "../styles/Home.css";
import { useLocations } from "../hooks/useLocations";
import { useBenefitsFeed } from "../hooks/useBenefits";
import { useCategories } from "../hooks/useCategories";
import { useLocale } from "../context/LocaleContext";
import { useCmsPage } from "../hooks/useCms";
import { useMe, useCustomerPass } from "../hooks/useAuth";
import { usePassByToken } from "../hooks/usePasses";
import { usePreferences } from "../hooks/usePreferences";
import { useAuthModal } from "../context/AuthContext";
import { useLikedIds, useToggleLike } from "../hooks/useLikes";
import BenefitImage from "../components/BenefitImage";
import FiltersModal from "../components/FiltersModal";
import { useLocationContext } from "../context/LocationContext";
import { getCategoryIcon } from "../constants/categoryIcons";
import { getDistanceKm, formatDistance } from "../utils/distance";
import { safeGet } from "../lib/safeStorage";
import {
  PLACE_TYPE_OPTIONS,
  MEAL_TIME_OPTIONS,
  DIETARY_TAG_OPTIONS,
  CUISINE_OPTIONS,
  STORE_TYPE_OPTIONS,
  PRODUCT_TAG_OPTIONS,
  FEATURES_OPTIONS,
  EXPERIENCE_TYPE_OPTIONS,
  SUITABLE_FOR_OPTIONS,
  INDOOR_OUTDOOR_OPTIONS,
  SERVICE_LOCATION_OPTIONS,
  DISTANCE_UNLIMITED_RADIUS_KM,
  resolveWhyMatchedLabel,
} from "../constants/discoverFilters";
import { canonicalCategorySlug } from "../constants/categorySlugs";

const PASS_TOKEN_KEY = "lc_pass_token";

/* Row 1 — main category (mobile Discover). Direct user bug report (2026-09-17) and
   follow-up correction: this used to be a fixed allow-list of specific slugs
   ("groceries", "services", …) — any category whose slug didn't exactly match was
   silently dropped from Row 1 entirely, which is exactly what happened when admin
   renamed "Groceries" → "Shops" and "Services" → "Services & Care" (a rename
   regenerates the slug too — admin.main-categories.service.js:update always does
   `slug: slugify(name)`). The user's own correction: Row 1 should show whatever
   admin actually has active, in admin's own order — not a second, hardcoded copy
   of "the 4 known categories" that can silently drift out of sync. Fixed below by
   showing every `is_active` category from GET /api/categories, ordered by its own
   admin-set `sort_order` — nothing here decides which categories exist or what
   order they're in anymore, admin's own data does.
   The one thing that's still special-cased is BEHAVIOR, not visibility: which
   category shows the delivery/pickup "fulfilment" step is real product logic this
   app applies (Groceries/Shops and Eat & Drink; Experiences and Services never do),
   not something a category's name alone can express — see canonicalCategorySlug's
   own comment in constants/categorySlugs.js for how that's matched by a stable
   database id instead of the live (renameable) slug/name, so it survives a rename
   too, not just this one. */
// "All" is the default landing category and a real, selectable chip — not just an
// absence of selection. It's not a GET /api/categories entry, so it's added as a
// synthetic entry in mainCategories below.
const DEFAULT_CATEGORY_KEY = "all";

/* Row 2 — fulfilment type, Eat & Drink only. Multi-select: matches a location/benefit if
   it supports ANY of the selected channels. "Order" was intentionally removed — it
   overlapped with Pickup/Delivery, which already describe the ordering method. Pickup/
   Delivery/On Location are independent per-Benefit fulfilment flags. */
const FULFILMENT_TYPES = [
  { key: "on_location", label: { en: "On Location", nl: "Op locatie" } },
  { key: "pickup", label: { en: "Pickup", nl: "Ophalen" } },
  { key: "delivery", label: { en: "Delivery", nl: "Bezorgen" } },
];

// Same three keys/flags as FULFILMENT_TYPES (on_location/pickup/delivery are generic,
// per-Benefit — see locationSupportsDineIn/Pickup/Delivery below), just relabeled for
// Groceries per the brief's "in store/pickup/delivery" wording.
const GROCERIES_FULFILMENT_TYPES = [
  { key: "on_location", label: { en: "In Store", nl: "In de winkel" } },
  { key: "pickup", label: { en: "Pickup", nl: "Ophalen" } },
  { key: "delivery", label: { en: "Delivery", nl: "Bezorgen" } },
];

// Stable "not loaded yet" fallback for react-query hooks below — `const { data = [] } = ...`
// would otherwise allocate a NEW empty array on every single render while the query is
// still loading (default values in a destructuring assignment are re-evaluated on every
// execution). That churns the reference identity every render, which cascades through
// every useMemo/useEffect keyed on it — see mainCategories/activeMainCategory below.
const EMPTY_ARRAY = [];

const localeText = (bilingual, locale) => bilingual[locale] ?? bilingual.en;
const pickLabel = (entry, locale) => localeText(entry.label, locale);

/* ── Helpers ─────────────────────────────────────── */

// Europe/Amsterdam calendar date, `days` ahead of today — used to match a `special_dates`
// entry (which is date-scoped) against a given offset from today.
function isoDateOffset(days) {
  const now = new Date();
  const d = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// The API now resolves "open right now" server-side — special_dates override wins over
// the recurring opening_hours, Europe/Amsterdam time — and returns it as is_open_now on
// every location; locationIsOpenNow() below prefers that. This is only the fallback for
// a location record that doesn't (yet) carry is_open_now — and it has to honor
// special_dates itself too, or a location closed today only via a special-date override
// (recurring opening_hours still say "open") would wrongly show as open.
const isLocationOpenNow = (opening_hours, special_dates) => {
  const now = new Date();
  const d = new Date(
    now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }),
  );
  const currentMins = d.getHours() * 60 + d.getMinutes();

  const todaySpecial = (special_dates ?? []).find((sd) => sd.date === isoDateOffset(0));
  if (todaySpecial) {
    if (todaySpecial.closed) return false;
    if (todaySpecial.open_time && todaySpecial.close_time) {
      const [sh, sm] = String(todaySpecial.open_time).split(":").map(Number);
      const [eh, em] = String(todaySpecial.close_time).split(":").map(Number);
      const startMins = sh * 60 + sm;
      let endMins = eh * 60 + em;
      if (endMins <= startMins) endMins += 24 * 60;
      return currentMins >= startMins && currentMins <= endMins;
    }
    // Special entry exists but isn't closed and has no explicit window — fall through
    // to the recurring schedule below.
  }

  if (!opening_hours || typeof opening_hours !== "object") return true;
  const days = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];
  const dayName = days[d.getDay()];
  const hoursStr = opening_hours[dayName];
  if (
    !hoursStr ||
    hoursStr.toLowerCase() === "closed" ||
    hoursStr.trim() === ""
  )
    return false;
  const match = hoursStr.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
  if (!match) return true; // unparseable → assume open
  const startMins = parseInt(match[1]) * 60 + parseInt(match[2]);
  let endMins = parseInt(match[3]) * 60 + parseInt(match[4]);
  if (endMins <= startMins) endMins += 24 * 60; // past-midnight close
  return currentMins >= startMins && currentMins <= endMins;
};

const locationIsOpenNow = (location) =>
  location?.is_open_now ?? isLocationOpenNow(location?.opening_hours, location?.special_dates);

/* Is today one of the deal's valid days? Day-only check, ignores the time window —
   this is what "usable today" / "available today" filtering means: it's this deal's
   day, whether or not its window has started yet. Missing valid_days = no day
   restriction, so it counts as valid today — UNLESS the only thing describing the
   window is a free-text `valid_when` (e.g. "Mon to Sun after 8:00 PM") that we can't
   parse. In that case we genuinely don't know, so it's uncertain, not valid. */
const isDealValidToday = (deal) => {
  if (!deal) return false;
  if (Array.isArray(deal.valid_days) && deal.valid_days.length > 0) {
    const now = new Date();
    const d = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
    const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const today = days[d.getDay()];
    return deal.valid_days.map((day) => String(day).toLowerCase()).includes(today);
  }
  // No structured days — only certain if there's also no unparsed free-text window.
  return !deal.valid_when;
};

/* Is the deal live RIGHT NOW — today's day AND inside its time window (if any)?
   Missing valid_time_start/end = no time restriction, so any time counts —
   UNLESS `valid_when` is the only source of that window (unparsed, so uncertain). */
const isDealLiveNow = (deal) => {
  if (!isDealValidToday(deal)) return false;
  if (deal.valid_time_start && deal.valid_time_end) {
    const now = new Date();
    const d = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
    const [sh, sm] = String(deal.valid_time_start).split(":").map(Number);
    const [eh, em] = String(deal.valid_time_end).split(":").map(Number);
    const currentMins = d.getHours() * 60 + d.getMinutes();
    const startMins = sh * 60 + sm;
    let endMins = eh * 60 + em;
    if (endMins <= startMins) endMins += 24 * 60; // past-midnight window
    const adjustedNow = currentMins < startMins ? currentMins + 24 * 60 : currentMins;
    return adjustedNow >= startMins && adjustedNow <= endMins;
  }
  return !deal.valid_when;
};

/* Today's closing time label, e.g. "23:00" — from a special_dates override for today if
   one exists (a closure or adjusted hours entry always wins), otherwise the recurring
   opening_hours field for today's weekday. */
const getClosingTimeLabel = (opening_hours, special_dates) => {
  const todaySpecial = (special_dates ?? []).find((sd) => sd.date === isoDateOffset(0));
  if (todaySpecial) {
    if (todaySpecial.closed) return null;
    if (todaySpecial.close_time) return String(todaySpecial.close_time).slice(0, 5);
  }
  if (!opening_hours || typeof opening_hours !== "object") return null;
  const now = new Date();
  const d = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const hoursStr = opening_hours[days[d.getDay()]];
  if (!hoursStr || hoursStr.toLowerCase() === "closed" || hoursStr.trim() === "") return null;
  const match = hoursStr.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
  return match ? `${match[3].padStart(2, "0")}:${match[4]}` : null;
};

const DAY_KEYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAY_NAMES_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_NAMES_NL = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];

/* When a location is closed, find the next day (starting today) with parseable hours
   and a start time still ahead of now, so the footer can say "Opens today/tomorrow/<day>
   at HH:MM" instead of just hiding. Each day checked against `special_dates` first — a
   closure override skips that day entirely, an adjusted-hours override supplies its own
   open_time — before falling back to the recurring opening_hours. Returns null if nothing
   parseable within a week. */
const getNextOpenLabel = (opening_hours, special_dates, locale) => {
  if (!opening_hours || typeof opening_hours !== "object") return null;
  const now = new Date();
  const d = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
  const currentMins = d.getHours() * 60 + d.getMinutes();
  const specialByDate = new Map((special_dates ?? []).map((sd) => [sd.date, sd]));

  for (let offset = 0; offset < 7; offset++) {
    const dayIdx = (d.getDay() + offset) % 7;
    const special = specialByDate.get(isoDateOffset(offset));
    if (special?.closed) continue;

    let startMins, time;
    if (special?.open_time) {
      const [sh, sm] = String(special.open_time).split(":").map(Number);
      startMins = sh * 60 + sm;
      time = `${String(sh).padStart(2, "0")}:${String(sm).padStart(2, "0")}`;
    } else {
      const hoursStr = opening_hours[DAY_KEYS[dayIdx]];
      if (!hoursStr || hoursStr.toLowerCase() === "closed" || hoursStr.trim() === "") continue;
      const match = hoursStr.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
      if (!match) continue;
      startMins = parseInt(match[1]) * 60 + parseInt(match[2]);
      time = `${match[1].padStart(2, "0")}:${match[2]}`;
    }
    if (offset === 0 && startMins <= currentMins) continue; // today's window already started/passed
    const dayLabel =
      offset === 0 ? "today" : offset === 1 ? "tomorrow" : (locale === "nl" ? DAY_NAMES_NL[dayIdx] : DAY_NAMES_EN[dayIdx]);
    return { dayLabel, time, offset };
  }
  return null;
};

const formatDealTime = (t) => {
  const m = String(t ?? "").match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
};

// Same helper as LocationCard.js — kept local since it's a two-line pure function.
function googleMapsUrl(location) {
  if (location.coordinates?.lat != null && location.coordinates?.lng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${location.coordinates.lat},${location.coordinates.lng}`;
  }
  if (location.address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.address)}`;
  }
  return null;
}

// Fulfilment is configured per Benefit/Deal, not inherited from the Location — a location
// "supports" a channel if at least one of its deals is flagged for it. The Location-level
// dine_in_available/pickup_available/delivery_available flags are informational only.
const locationSupportsDineIn = (location) => (location.deals ?? []).some((d) => d.dine_in_available === true);
const locationSupportsPickup = (location) => (location.deals ?? []).some((d) => d.pickup_available === true);
const locationSupportsDelivery = (location) => (location.deals ?? []).some((d) => d.delivery_available === true);

/* Row 2 filter logic (Eat & Drink only), multi-select: a location matches if it supports
   ANY of the selected fulfilment channels. Empty selection = no filter. */
const locationMatchesFulfilment = (location, types) => {
  if (!types.length) return true;
  return types.some((type) => {
    if (type === "on_location") return locationSupportsDineIn(location);
    if (type === "pickup") return locationSupportsPickup(location);
    if (type === "delivery") return locationSupportsDelivery(location);
    return false;
  });
};

// Same Row 2 logic as locationMatchesFulfilment, but evaluated against a single Benefit's
// own fulfilment flags (from GET /api/benefits) instead of "does the location have any
// matching deal" — used by the Benefits tab, which sources its cards from that endpoint
// directly rather than flattening location.deals.
const benefitMatchesFulfilment = (benefit, types) => {
  if (!types.length) return true;
  return types.some((type) => {
    if (type === "on_location") return benefit.dine_in_available === true;
    if (type === "pickup") return benefit.pickup_available === true;
    if (type === "delivery") return benefit.delivery_available === true;
    return false;
  });
};

// GET /api/benefits caps `limit` at 50 — the Benefits tab requests the max so it isn't
// artificially truncated below what the location list itself can already surface.
const BENEFITS_FEED_LIMIT = 50;

/* ── Icon components ─────────────────────────────── */

const SkeletonCard = () => (
  <div className="lc-location-card lc-loc-skeleton">
    <div className="lc-loc-skeleton-img" />
    <div className="lc-loc-skeleton-body">
      <div className="lc-loc-skeleton-line lc-loc-skeleton-line--title" />
      <div className="lc-loc-skeleton-line" />
      <div className="lc-loc-skeleton-line lc-loc-skeleton-line--short" />
    </div>
  </div>
);

/* ── Discover card (new dark/gold redesign, mobile-only for now) ──── */

const DiscoverCard = ({ location, onNavigate, distanceKm }) => {
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  // See LocationCard.js for why the pass lookup must be gated on isLoggedIn.
  const { data: customerPassData } = useCustomerPass({ enabled: isLoggedIn });
  const passToken = isLoggedIn ? (customerPassData?.secure_token || safeGet(PASS_TOKEN_KEY)) : null;
  const { data: passData } = usePassByToken(passToken);
  const hasActivePass = isLoggedIn && passData?.status === "Active";
  const { open: openAuthModal } = useAuthModal();
  const t = useCmsPage("locations");
  const { locale } = useLocale();
  const { locationIds } = useLikedIds();
  const { mutate: toggleLike } = useToggleLike();
  const isFav = locationIds.has(location.id);
  // GET /api/locations' `why_matched` — only populated when at least one filter was
  // actually active on the request; empty array shows no reasoning row at all.
  const whyMatched = location.why_matched ?? [];
  const [whyExpanded, setWhyExpanded] = useState(false);

  const isDealLocked = (d) => {
    const visibility = d.visibility || "public";
    if (visibility === "login_required" && !isLoggedIn) return true;
    if (visibility === "pass_required" && !hasActivePass) return true;
    return false;
  };

  const deals = location.deals ?? [];
  const benefitsCount = deals.length;
  const hasVisibleBenefitToday = deals.some((d) => !isDealLocked(d) && isDealValidToday(d));

  const img = location.images?.[0] || "/images/10.png";
  const isOpen = locationIsOpenNow(location);
  const closingLabel = getClosingTimeLabel(location.opening_hours, location.special_dates);
  const nextOpen = !isOpen ? getNextOpenLabel(location.opening_hours, location.special_dates, locale) : null;
  // If today's closed/adjusted specifically because of a special_dates entry (holiday,
  // maintenance, etc.), surface its note — that's more useful than a bare "Closed" pill.
  const todaySpecial = (location.special_dates ?? []).find((sd) => sd.date === isoDateOffset(0));
  const todaySpecialNote = !isOpen && todaySpecial?.note ? todaySpecial.note : null;
  const categoryTag = location.primary_label?.name ?? location.category;
  const mapsUrl = googleMapsUrl(location);

  // When closed, show the special-date note AND the next-open time — cycling between
  // them (same rotation pattern as the reward carousel below) rather than picking one.
  const closedMessages = [
    todaySpecialNote ? t("card.closed_today_note", "Closed today — {note}").replace("{note}", todaySpecialNote) : null,
    nextOpen
      ? (nextOpen.offset === 0
          ? t("card.opens_today", "Opens today at {time}")
          : nextOpen.offset === 1
            ? t("card.opens_tomorrow", "Opens tomorrow at {time}")
            : t("card.opens_on_day", "Opens {day} at {time}").replace("{day}", nextOpen.dayLabel)
        ).replace("{time}", nextOpen.time)
      : null,
  ].filter(Boolean);
  const [closedMsgIdx, setClosedMsgIdx] = useState(0);
  useEffect(() => {
    if (closedMessages.length <= 1) return;
    const timer = setInterval(() => setClosedMsgIdx((i) => (i + 1) % closedMessages.length), 3500);
    return () => clearInterval(timer);
  }, [closedMessages.length]);
  const hasVisiblePhysicalBenefit = deals.some((d) => (d.action_type || "scan") === "scan" && !isDealLocked(d));

  const handleCardClick = () => {
    if (!isLoggedIn) { openAuthModal("login"); return; }
    onNavigate("location-details", null, location);
  };

  const handleScanQr = (e) => {
    e.stopPropagation();
    if (!isLoggedIn) { openAuthModal("login"); return; }
    if (!hasActivePass) { onNavigate("passes"); return; }
    onNavigate("qr-scanner");
  };

  const handleInfo = (e) => {
    e.stopPropagation();
    if (!isLoggedIn) { openAuthModal("login"); return; }
    onNavigate("location-details", null, location);
  };

  const handleRoute = (e) => {
    if (!isLoggedIn) { e.preventDefault(); e.stopPropagation(); openAuthModal("login"); return; }
    e.stopPropagation();
  };

  return (
    <div
      className={`lc-disc-card${!isLoggedIn ? " lc-location-card--mystery" : ""}`}
      role="button"
      tabIndex={0}
      onClick={handleCardClick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleCardClick(); }}
    >
      <div className="lc-disc-card-img-wrap">
        <img
          src={img}
          alt={isLoggedIn ? location.name : ""}
          className={`lc-disc-card-img${!isLoggedIn ? " lc-location-card-img--blurred" : ""}`}
        />
        {!isLoggedIn && (
          <div className="lc-location-card-mystery-overlay">
            <span className="lc-location-card-mystery-lock">
              <Lock size={16} strokeWidth={2} color="#fff" />
            </span>
            <span>{t("card.login_to_view", "Log in to view")}</span>
          </div>
        )}
        <span
          className={`lc-disc-card-open-pill${isOpen ? "" : " lc-disc-card-open-pill--closed"}`}
          title={todaySpecialNote || undefined}
        >
          {isOpen ? t("card.open_label", "Open") : t("card.closed_label", "Closed")}
        </span>
        {hasVisibleBenefitToday && (
          <span className="lc-disc-card-benefit-badge">
            <Star size={11} strokeWidth={0} fill="#14110d" />
            {t("card.benefit_badge", "Benefit today")}
          </span>
        )}
      </div>

      <div className="lc-disc-card-body">
        <div className="lc-disc-card-top-row">
          <h3 className={`lc-disc-card-name${!isLoggedIn ? " lc-location-card-name--blurred" : ""}`}>{location.name}</h3>
          {isLoggedIn && (
            <button
              type="button"
              className={`lc-disc-card-fav-btn${isFav ? " lc-disc-card-fav-btn--active" : ""}`}
              aria-label="Toggle favorite"
              onClick={(e) => {
                e.stopPropagation();
                toggleLike({ entityType: "location", entityId: location.id, liked: isFav });
              }}
            >
              <Heart size={16} strokeWidth={2} fill={isFav ? "var(--lc-gold-bright)" : "none"} color={isFav ? "var(--lc-gold-bright)" : "#fff"} />
            </button>
          )}
        </div>

        <div className="lc-disc-card-meta-row">
          {location.rating != null && location.rating > 0 && (
            <span className="lc-disc-card-rating">
              <Star size={12} strokeWidth={0} fill="var(--lc-gold-bright)" />
              {Number(location.rating).toFixed(1)} ({location.rating_count ?? 0})
            </span>
          )}
          {categoryTag && <span className="lc-disc-card-tag">{categoryTag}</span>}
          {distanceKm != null && (
            <span className="lc-disc-card-distance">
              <Navigation size={11} strokeWidth={2} />
              {formatDistance(distanceKm, locale)}
            </span>
          )}
        </div>

        {benefitsCount > 0 && (
          <div className="lc-disc-card-deal-row">
            <span className="lc-disc-card-deal-icon">
              <Gift size={22} strokeWidth={2} color="var(--lc-gold-bright)" />
            </span>
            <div className="lc-disc-card-deal-info">
              <span className="lc-disc-card-deal-title">
                {benefitsCount === 1
                  ? t("card.benefits_count_one", "{count} Benefit available").replace("{count}", benefitsCount)
                  : t("card.benefits_count_other", "{count} Benefits available").replace("{count}", benefitsCount)}
              </span>
            </div>
          </div>
        )}

        {/* "Matches your choices" — only present when the request that returned this
            location had at least one active filter (see GET /api/locations' why_matched). */}
        {whyMatched.length > 0 && (
          <button
            type="button"
            className="lc-disc-card-why"
            onClick={(e) => {
              e.stopPropagation();
              setWhyExpanded((v) => !v);
            }}
          >
            {!whyExpanded ? (
              <span className="lc-disc-card-why-summary">
                {t("card.why_matched_prefix", "Matches your choices:")}{" "}
                {whyMatched.slice(0, 2).map((r) => resolveWhyMatchedLabel(r, locale)).join(" · ")}
              </span>
            ) : (
              <span className="lc-disc-card-why-summary">
                {t("card.why_matched_title", "Why this is a good match")}
              </span>
            )}
          </button>
        )}
        {whyExpanded && (
          <ul className="lc-disc-card-why-list">
            {whyMatched.map((r) => (
              <li key={r} className="lc-disc-card-why-item">
                <Check size={13} strokeWidth={2.5} color="var(--lc-gold-bright)" />
                {resolveWhyMatchedLabel(r, locale)}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="lc-disc-card-footer">
        {isOpen && closingLabel && (
          <span className="lc-disc-card-footer-open">
            {t("card.open_until", "Open until {time}").replace("{time}", closingLabel)}
          </span>
        )}
        {!isOpen && closedMessages.length > 0 && (
          <span key={closedMsgIdx} className="lc-disc-card-footer-closed lc-disc-card-footer-closed--note lc-disc-card-footer-closed--rotate">
            {closedMessages[closedMsgIdx % closedMessages.length]}
          </span>
        )}
        {location.scan_token && (!isLoggedIn || hasVisiblePhysicalBenefit) && (
          <button
            type="button"
            className="lc-disc-card-footer-btn"
            onClick={handleScanQr}
          >
            <QrCode size={14} strokeWidth={2} /> <span className="lc-disc-card-footer-btn-label">{t("card.scan_qr_label", "Scan QR")}</span>
          </button>
        )}
        <button
          type="button"
          className="lc-disc-card-footer-btn"
          onClick={handleInfo}
        >
          <Info size={14} strokeWidth={2} /> <span className="lc-disc-card-footer-btn-label">{t("card.info_label", "Info")}</span>
        </button>
        {mapsUrl && (
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="lc-disc-card-footer-btn"
            onClick={handleRoute}
          >
            <Navigation size={14} strokeWidth={2} /> <span className="lc-disc-card-footer-btn-label">{t("card.route_label", "Route")}</span>
          </a>
        )}
      </div>
    </div>
  );
};

/* ── Benefit card (Benefits tab — one row per location/deal pair) ── */

const BenefitCard = ({ location, deal, onNavigate }) => {
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  const { data: customerPassData } = useCustomerPass({ enabled: isLoggedIn });
  const passToken = isLoggedIn ? (customerPassData?.secure_token || safeGet(PASS_TOKEN_KEY)) : null;
  const { data: passData } = usePassByToken(passToken);
  const hasActivePass = isLoggedIn && passData?.status === "Active";
  const { open: openAuthModal } = useAuthModal();
  const t = useCmsPage("locations");
  const { dealIds } = useLikedIds();
  const { mutate: toggleLike } = useToggleLike();
  const isFav = dealIds.has(deal.id);

  const visibility = deal.visibility || "public";
  // Mirrors the Places tab's DiscoverCard mystery rule: any logged-out visitor is locked
  // out regardless of the benefit's own visibility flag, and a pass_required benefit stays
  // locked post-login until the member has an active pass.
  const locked = !isLoggedIn || (visibility === "pass_required" && !hasActivePass);

  const img = deal.image || deal.image_url || null;
  const isScan = (deal.action_type || "scan") === "scan";
  const lockedLabel = t(
    visibility === "pass_required" ? "card.locked_pass" : "card.locked_login",
    visibility === "pass_required" ? "Get pass to reveal" : "Log in to reveal",
  );
  const title = locked ? lockedLabel : deal.title;
  const hasStructuredWindow =
    (Array.isArray(deal.valid_days) && deal.valid_days.length > 0) ||
    !!(deal.valid_time_start && deal.valid_time_end);
  const uncertainWindow = !hasStructuredWindow && !!deal.valid_when;
  const validToday = isDealValidToday(deal);
  const liveNow = isDealLiveNow(deal);
  // Only trust a specific end time when the deal is actually confirmed valid today.
  const dealEnd = !locked && validToday ? formatDealTime(deal.valid_time_end) : null;
  const ctaLabel = !isLoggedIn
    ? t("card.login_to_view", "Log in to view")
    : locked
      ? t("card.get_pass", "Get Pass")
      : (isScan ? t("card.scan_qr_label", "Scan QR") : t("benefit_card.use_benefit_label", "Use Benefit"));

  const handleCardClick = () => {
    if (!isLoggedIn) { openAuthModal("login"); return; }
    onNavigate("benefit-details", null, { ...deal, locationSlug: location.slug });
  };

  const handleCta = (e) => {
    e.stopPropagation();
    if (!isLoggedIn) { openAuthModal("login"); return; }
    if (locked) { onNavigate("passes"); return; }
    isScan ? onNavigate("qr-scanner") : onNavigate("benefit-details", null, { ...deal, locationSlug: location.slug });
  };

  return (
    <div
      className={`lc-disc-benefit-card${!isLoggedIn ? " lc-location-card--mystery" : ""}`}
      role="button"
      tabIndex={0}
      onClick={handleCardClick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleCardClick(); }}
    >
      <div className="lc-disc-benefit-img-wrap">
        <BenefitImage
          src={locked ? null : img}
          alt={locked ? "" : deal.title}
          className={`lc-disc-benefit-img${locked ? " lc-location-card-img--blurred" : ""}`}
          iconSize={36}
        />
        {validToday && (
          <span className={`lc-disc-benefit-today-tag${liveNow ? " lc-disc-benefit-today-tag--live" : ""}`}>
            {liveNow ? t("benefit_card.live_now_tag", "Live now") : t("benefit_card.today_tag", "Today")}
          </span>
        )}
        {locked && (
          <div className="lc-location-card-mystery-overlay">
            <span className="lc-location-card-mystery-lock">
              <Lock size={16} strokeWidth={2} color="#fff" />
            </span>
            <span>{lockedLabel}</span>
          </div>
        )}
      </div>

      <div className="lc-disc-benefit-body">
        <div className="lc-disc-benefit-top-row">
          <h3 className={`lc-disc-benefit-title${locked ? " lc-location-card-name--blurred" : ""}`}>{title}</h3>
          {isLoggedIn && (
            <button
              type="button"
              className={`lc-disc-card-fav-btn${isFav ? " lc-disc-card-fav-btn--active" : ""}`}
              aria-label="Toggle favorite"
              onClick={(e) => {
                e.stopPropagation();
                toggleLike({ entityType: "deal", entityId: deal.id, liked: isFav });
              }}
            >
              <Heart size={16} strokeWidth={2} fill={isFav ? "var(--lc-gold-bright)" : "none"} color={isFav ? "var(--lc-gold-bright)" : "#fff"} />
            </button>
          )}
        </div>

        <div className="lc-disc-benefit-meta-row">
          <span className="lc-disc-benefit-location-name">{location.name}</span>
          {location.rating != null && location.rating > 0 && (
            <span className="lc-disc-benefit-rating">
              <Star size={12} strokeWidth={0} fill="var(--lc-gold-bright)" />
              {Number(location.rating).toFixed(1)} ({location.rating_count ?? 0})
            </span>
          )}
        </div>

        {!locked && deal.description && <p className="lc-disc-benefit-desc">{deal.description}</p>}

        {!locked && (uncertainWindow || dealEnd || validToday) && (
          <div className="lc-disc-benefit-validity">
            <Clock size={13} strokeWidth={2} />
            <span>
              {uncertainWindow
                ? deal.valid_when
                : dealEnd
                  ? t("card.valid_until", "Valid until {time}").replace("{time}", dealEnd)
                  : t("benefit_card.valid_today_fallback", "Valid today")}
            </span>
          </div>
        )}
      </div>

      <button
        type="button"
        className="lc-disc-benefit-cta"
        onClick={handleCta}
      >
        {locked ? <Lock size={16} strokeWidth={2} /> : (isScan ? <QrCode size={16} strokeWidth={2} /> : <Gift size={16} strokeWidth={2} />)}
        {ctaLabel}
      </button>
    </div>
  );
};

/* ── URL helpers ─────────────────────────────────── */

const getParam = (key) =>
  new URLSearchParams(window.location.search).get(key) || null;

// `chip` (from Home's action cards, e.g. "food") is also read as `category` — one main
// category is always active, defaulting to "all" when the param is missing/invalid.
// The categories list itself is only known once GET /api/categories resolves, so an
// invalid/stale chip value just falls back to the default at render time (see
// `activeMainCategory` in the component) rather than being validated here.

/* ── Page ────────────────────────────────────────── */

const Locations = ({ onNavigate }) => {
  const { locale } = useLocale();
  const t = useCmsPage("locations");

  // "view" URL param (?view=benefits|plekken) so links elsewhere in the app (e.g.
  // Dashboard's "Available now" card) can deep-link straight into the Benefits tab.
  // Declared first — usePerViewState (below) closes over this to resolve each
  // per-view field's "current" value, so it must exist before any of them do.
  const [activeView, setActiveView] = useState(() => (getParam("view") === "benefits" ? "benefits" : "plekken"));
  const initialViewRef = useRef(activeView);

  // Category + every Filters-sheet field gets its own copy per Discover tab (brief's
  // "Home ↔ Discover shares location; Benefits and Places keep separate filters") —
  // Location (activeCities, userCoords, delivery) stays shared, declared with plain
  // useState below as before. Only the URL-linked view (?view=...) seeds its initial
  // value from the URL; the other tab starts at `defaultValue` until touched — there's
  // no per-view URL encoding yet, so a page refresh only restores the active tab.
  const usePerViewState = (parseUrl, defaultValue) => {
    const [state, setState] = useState(() => {
      const urlValue = parseUrl();
      return initialViewRef.current === "benefits"
        ? { plekken: defaultValue, benefits: urlValue }
        : { plekken: urlValue, benefits: defaultValue };
    });
    const setValue = useCallback(
      (updater) =>
        setState((prev) => ({
          ...prev,
          [activeView]: typeof updater === "function" ? updater(prev[activeView]) : updater,
        })),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [activeView],
    );
    return [state[activeView], setValue];
  };

  const [mainCategory, setMainCategory] = usePerViewState(
    () => getParam("chip") || getParam("category") || DEFAULT_CATEGORY_KEY,
    DEFAULT_CATEGORY_KEY,
  );
  // Row 2 fulfilment type — Eat & Drink only, multi-select.
  const [activeFulfilment, setActiveFulfilment] = usePerViewState(() => getParam("fulfil")?.split(",").filter(Boolean) ?? [], []);
  const [activeCategories, setActiveCategories] = usePerViewState(() => getParam("categories")?.split(",").filter(Boolean) ?? [], []);
  // Location — Module A: Area/Place/Nearby/Delivery are owned by the shared
  // LocationContext now (Header's single, persistent bar), not page-local
  // state — this page just reads the current selection. `activeCities` stays
  // an array (single-city selection wrapped in one) for compatibility with
  // the city-membership filtering further down ("All cities" = empty array).
  const loc = useLocationContext();
  const { userCoords, requestUserLocation, locatingUser, locationError, delivery } = loc;
  const deliveryAddress = delivery.deliveryOn ? delivery.deliveryAddress : null;
  const deliveryActive = !!deliveryAddress;
  const activeCities = useMemo(
    () => (loc.activeCity?.name ? [loc.activeCity.name] : []),
    [loc.activeCity],
  );
  // A bookmarked/shared "?cities=Name" link still works — sync it into the
  // shared selection once on mount (only if nothing's selected there yet, so
  // it never clobbers what the customer already picked in the header).
  const citySyncedFromUrlRef = useRef(false);
  useEffect(() => {
    if (citySyncedFromUrlRef.current) return;
    citySyncedFromUrlRef.current = true;
    const urlCity = getParam("cities")?.split(",").filter(Boolean)[0];
    if (urlCity && !loc.activeCity) loc.selectCityByName(urlCity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [openNow, setOpenNow] = usePerViewState(() => getParam("open") === "1", false);
  // "nearest" only makes sense once we actually have the user's coords — a stale/shared
  // URL with sort=nearest but no permission granted yet falls back to the default order.
  const [sortBy, setSortBy] = usePerViewState(() => {
    const s = getParam("sort") || "recommended";
    return s === "nearest" && !userCoords ? "recommended" : s;
  }, "recommended");
  const [pendingNearest, setPendingNearest] = useState(false);
  // Distance filter (radius in km, or null = no filter) — like "nearest" sort, only
  // makes sense once we have the user's coords, requested lazily on first use. The
  // Filters modal's slider accepts an arbitrary value now (server-side radius_km),
  // not the old fixed 5/10/25 chip set.
  const [distanceKm, setDistanceKm] = usePerViewState(() => {
    const d = Number(getParam("distance"));
    return d > 0 ? d : null;
  }, null);
  const [pendingDistance, setPendingDistance] = useState(null);
  const [searchQuery, setSearchQuery] = useState(
    () => new URLSearchParams(window.location.search).get("q") || "",
  );
  // "LC Benefit" — only locations/benefits usable today.
  const [lcBenefit, setLcBenefit] = usePerViewState(() => getParam("benefit") === "1", false);
  // New Filters modal dimensions (see backend brief for GET /api/locations' cuisine/
  // place_type/meal_time/dietary/visit_date/visit_time params) — all server-filtered,
  // unlike the client-filtered dimensions above.
  const [activeCuisines, setActiveCuisines] = usePerViewState(() => getParam("cuisine")?.split(",").filter(Boolean) ?? [], []);
  const [activePlaceTypes, setActivePlaceTypes] = usePerViewState(() => getParam("place_type")?.split(",").filter(Boolean) ?? [], []);
  const [activeMealTimes, setActiveMealTimes] = usePerViewState(() => getParam("meal_time")?.split(",").filter(Boolean) ?? [], []);
  const [activeDietary, setActiveDietary] = usePerViewState(() => getParam("dietary")?.split(",").filter(Boolean) ?? [], []);
  const [visitDate, setVisitDate] = usePerViewState(() => getParam("visit_date"), null);
  const [visitTime, setVisitTime] = usePerViewState(() => getParam("visit_time"), null);
  // Groceries/Experiences/Services dimensions — migration 112, same server-filtered
  // pattern as the Eat & Drink ones above. Still per-view like every other
  // Filters-sheet field, even though `activeFeatures` is cross-*category* (not
  // reset on category switch within a view, see the reset effect below).
  const [activeStoreType, setActiveStoreType] = usePerViewState(() => getParam("store_type")?.split(",").filter(Boolean) ?? [], []);
  const [activeProductTags, setActiveProductTags] = usePerViewState(() => getParam("product_tags")?.split(",").filter(Boolean) ?? [], []);
  const [activeFeatures, setActiveFeatures] = usePerViewState(() => getParam("features")?.split(",").filter(Boolean) ?? [], []);
  const [activeExperienceType, setActiveExperienceType] = usePerViewState(() => getParam("experience_type")?.split(",").filter(Boolean) ?? [], []);
  const [activeSuitableFor, setActiveSuitableFor] = usePerViewState(() => getParam("suitable_for")?.split(",").filter(Boolean) ?? [], []);
  const [activeIndoorOutdoor, setActiveIndoorOutdoor] = usePerViewState(() => getParam("indoor_outdoor")?.split(",").filter(Boolean) ?? [], []);
  const [activeServiceLocation, setActiveServiceLocation] = usePerViewState(() => getParam("service_location")?.split(",").filter(Boolean) ?? [], []);
  // One-shot handoff from the Home header bar's sliders icon (brief §1 — "sliders
  // open Filters"), which has no FiltersModal of its own to open directly.
  const [filtersModalOpen, setFiltersModalOpen] = useState(() => getParam("openFilters") === "1");
  // Staged-draft discard for the Filters sheet (brief §4 — "X discards edits made
  // since opening the sheet"). Edits still apply live underneath (nothing else in
  // the app currently needs a fully decoupled preview), but a snapshot taken on open
  // lets Cancel/X roll every field back to what it was, while "Show X places" simply
  // leaves the already-applied values in place.
  const filtersSnapshotRef = useRef(null);
  const filtersSnapshotTakenRef = useRef(false);
  // Tracks the last mainCategory the reset-effect below actually reacted to, per
  // Discover tab — comparing values (not "is this the first render") so the reset
  // doesn't misfire under React Strict Mode's dev-only double-invoke of mount effects
  // (a stale-ref "first render" flag would otherwise look like a real change on the
  // second, simulated invocation). Keyed by view: mainCategory's *value* changes when
  // switching Benefits<->Places too (each tab has its own category), so a plain single
  // ref would misread a tab switch as a category change and wipe the other tab's
  // already-set filters.
  const lastMainCategoryRef = useRef({ plekken: mainCategory, benefits: mainCategory });

  /* Every category-specific filter dimension is cleared on category switch (brief
     §4 — "switching category clears the previous category-specific values; global
     filters, location and saved addresses remain"). `activeFeatures` is deliberately
     NOT cleared — features (terrace, parking, ...) are cross-category. Only fires
     when mainCategory actually changed value *within the current tab*, so a valid
     URL-provided selection survives mount (incl. Strict Mode's double-invoke) and a
     Benefits<->Places switch never clears the other tab's selections. */
  useEffect(() => {
    if (lastMainCategoryRef.current[activeView] === mainCategory) return;
    lastMainCategoryRef.current[activeView] = mainCategory;
    setActiveFulfilment([]);
    setActiveCategories([]);
    // Eat & Drink
    setActiveCuisines([]);
    setActivePlaceTypes([]);
    setActiveMealTimes([]);
    setActiveDietary([]);
    // Groceries
    setActiveStoreType([]);
    setActiveProductTags([]);
    // Experiences
    setActiveExperienceType([]);
    setActiveSuitableFor([]);
    setActiveIndoorOutdoor([]);
    // Services
    setActiveServiceLocation([]);
  }, [mainCategory, activeView]);

  /* requestUserLocation() is async — once it resolves, apply whichever of "nearest"
     sort / distance filter this click actually triggered (not just because coords
     happened to already exist from elsewhere on the page). */
  useEffect(() => {
    if (!userCoords) return;
    if (pendingNearest) { setSortBy("nearest"); setPendingNearest(false); }
    if (pendingDistance != null) { setDistanceKm(pendingDistance); setPendingDistance(null); }
  }, [userCoords, pendingNearest, pendingDistance]);

  // NOTE: the backend brief for this flow suggested initializing the distance slider
  // from the customer's saved distance_preference_km, but that auto-applied a filter
  // the customer never actively chose on this page (and raced with the URL-sync
  // effect on mount). Intentionally NOT doing that — distanceKm stays whatever the
  // URL says (usually nothing, i.e. no distance filter) until the customer explicitly
  // moves the slider themselves. `preferences` is still used below for the Dietary
  // section's separate "Use my preferences" toggle.
  const { data: preferences } = usePreferences();

  // Server-filtered dimensions (see backend brief) — cuisine/place_type/meal_time/
  // dietary/visit_date/visit_time filter in the API itself, and lat/lng (sent whenever
  // we have the user's coords) both scopes radius_km and unlocks each location's
  // distance_km + why_matched fields in the response.
  const apiParams = useMemo(() => {
    const params = { locale };
    if (activeCuisines.length) params.cuisine = activeCuisines.join(",");
    if (activePlaceTypes.length) params.place_type = activePlaceTypes.join(",");
    if (activeMealTimes.length) params.meal_time = activeMealTimes.join(",");
    if (activeDietary.length) params.dietary = activeDietary.join(",");
    if (activeStoreType.length) params.store_type = activeStoreType.join(",");
    if (activeProductTags.length) params.product_tags = activeProductTags.join(",");
    if (activeFeatures.length) params.features = activeFeatures.join(",");
    if (activeExperienceType.length) params.experience_type = activeExperienceType.join(",");
    if (activeSuitableFor.length) params.suitable_for = activeSuitableFor.join(",");
    if (activeIndoorOutdoor.length) params.indoor_outdoor = activeIndoorOutdoor.join(",");
    if (activeServiceLocation.length) params.service_location = activeServiceLocation.join(",");
    // While Delivery is active, evaluate against the exact delivery address instead
    // of the browser's current position (brief §5) — Delivery and Nearby never
    // compete for the lat/lng origin.
    const originCoords = deliveryActive && deliveryAddress?.latitude != null
      ? { lat: deliveryAddress.latitude, lng: deliveryAddress.longitude }
      : userCoords;
    if (originCoords) {
      params.lat = originCoords.lat;
      params.lng = originCoords.lng;
      // Always send radius_km explicitly once lat/lng are included — omitting it
      // doesn't mean "unlimited" server-side, it means "fall back to this customer's
      // saved distance_preference_km" (see the backend brief), which would silently
      // re-cap "No limit" results to whatever's saved in their profile.
      params.radius_km = distanceKm ?? DISTANCE_UNLIMITED_RADIUS_KM;
    }
    if (visitDate) params.visit_date = visitDate;
    if (visitTime) params.visit_time = visitTime;
    return params;
  }, [
    locale, activeCuisines, activePlaceTypes, activeMealTimes, activeDietary,
    activeStoreType, activeProductTags, activeFeatures, activeExperienceType,
    activeSuitableFor, activeIndoorOutdoor, activeServiceLocation,
    userCoords, distanceKm, visitDate, visitTime, deliveryActive, deliveryAddress,
  ]);

  const { data: locations = EMPTY_ARRAY, isLoading, error } = useLocations(apiParams);

  // Benefits tab — sourced from GET /api/benefits directly (its own per-Benefit
  // dine_in/pickup/delivery flags), joined back to `locations` below for fields that
  // endpoint doesn't return (opening hours, rating, category_group, order/book channel).
  const {
    data: benefitsFeed,
    isLoading: benefitsLoading,
    error: benefitsError,
  } = useBenefitsFeed({ limit: BENEFITS_FEED_LIMIT, locale });
  const locationById = useMemo(
    () => new Map(locations.map((l) => [l.id, l])),
    [locations],
  );

  const { data: apiCategories = EMPTY_ARRAY } = useCategories();
  // Row 1 shows every active category admin has, in admin's own `sort_order` — see
  // this section's header comment above for why there's no fixed allow-list/order
  // here anymore. `key` is the CANONICAL concept identity (id-matched for Groceries/
  // Services, survives a rename — see categorySlugs.js), used only where this app
  // has real special-cased behavior for a specific known category (isGroceriesCategory
  // etc., icon lookup, ?chip= links). `groupKey`/`label` stay the REAL live slug/name —
  // groupKey is compared against `location.category_group` in baseFiltered below
  // (must always be the actual current value), and label is always exactly what
  // admin named it, never a hardcoded override.
  const mainCategories = useMemo(() => [
    // Synthetic "All" — not a GET /api/categories entry. groupKey: null means no
    // category_group filter is applied, matching every category (see baseFiltered).
    {
      key: "all",
      icon: getCategoryIcon("all"),
      groupKey: null,
      label: { en: "All", nl: "Alle" },
      subcategories: EMPTY_ARRAY,
    },
    ...apiCategories
      .filter((c) => c.is_active !== false)
      .slice()
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((c) => ({
        key: canonicalCategorySlug(c),
        icon: getCategoryIcon(canonicalCategorySlug(c)),
        groupKey: c.slug,
        label: { en: c.name, nl: c.name_nl || c.name },
        subcategories: (c.subcategories ?? [])
          .filter((s) => s.is_active !== false)
          .map((s) => s.name),
      })),
  ], [apiCategories]);

  // Falls back to a bare placeholder (not a real category from mainCategories) while
  // GET /api/categories is still loading, so downstream memos below have something to
  // read `.groupKey`/`.subcategories` off without special-casing an empty list. Memoized
  // so that placeholder — and everything keyed off it below (baseFiltered,
  // availableSubcategories, benefitEntries) — stays referentially stable across renders
  // where mainCategories/mainCategory haven't actually changed; an inline fallback object
  // would otherwise be a fresh reference every render, which cascades into an infinite
  // render loop via the "drop stale subcategory" effect further down.
  const activeMainCategory = useMemo(
    () => mainCategories.find((c) => c.key === mainCategory) ?? mainCategories[0] ?? { key: mainCategory, groupKey: null, subcategories: EMPTY_ARRAY },
    [mainCategories, mainCategory],
  );
  // activeMainCategory.key is already canonicalized (see mainCategories above), so
  // this is just "eat-drink" — never "food" — regardless of which real slug is live.
  const isEatDrinkCategory = activeMainCategory.key === "eat-drink";
  const isGroceriesCategory = activeMainCategory.key === "groceries";
  const isExperiencesCategory = activeMainCategory.key === "experiences";
  const isServicesCategory = activeMainCategory.key === "services";

  /* Sync filters → URL */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set("category", mainCategory);
    params.delete("chip");
    params.delete("groups");
    params.delete("pickup"); // legacy sub-filter params — pickup/delivery are now Row 2 fulfilment types
    params.delete("delivery");
    params.delete("visit"); // legacy single-select visit-type param, replaced by "fulfil"
    if (activeView !== "plekken") params.set("view", activeView);
    else params.delete("view");
    if (activeFulfilment.length) params.set("fulfil", activeFulfilment.join(","));
    else params.delete("fulfil");
    if (activeCategories.length) params.set("categories", activeCategories.join(","));
    else params.delete("categories");
    if (activeCities.length) params.set("cities", activeCities.join(","));
    else params.delete("cities");
    if (openNow) params.set("open", "1");
    else params.delete("open");
    if (lcBenefit) params.set("benefit", "1");
    else params.delete("benefit");
    // No auto-applied default to guard against anymore (see the note above) —
    // null unambiguously means "no distance filter", whether that's because the
    // customer never touched it or explicitly cleared it back.
    if (distanceKm != null) params.set("distance", String(distanceKm));
    else params.delete("distance");
    if (activeCuisines.length) params.set("cuisine", activeCuisines.join(","));
    else params.delete("cuisine");
    if (activePlaceTypes.length) params.set("place_type", activePlaceTypes.join(","));
    else params.delete("place_type");
    if (activeMealTimes.length) params.set("meal_time", activeMealTimes.join(","));
    else params.delete("meal_time");
    if (activeDietary.length) params.set("dietary", activeDietary.join(","));
    else params.delete("dietary");
    if (activeStoreType.length) params.set("store_type", activeStoreType.join(","));
    else params.delete("store_type");
    if (activeProductTags.length) params.set("product_tags", activeProductTags.join(","));
    else params.delete("product_tags");
    if (activeFeatures.length) params.set("features", activeFeatures.join(","));
    else params.delete("features");
    if (activeExperienceType.length) params.set("experience_type", activeExperienceType.join(","));
    else params.delete("experience_type");
    if (activeSuitableFor.length) params.set("suitable_for", activeSuitableFor.join(","));
    else params.delete("suitable_for");
    if (activeIndoorOutdoor.length) params.set("indoor_outdoor", activeIndoorOutdoor.join(","));
    else params.delete("indoor_outdoor");
    if (activeServiceLocation.length) params.set("service_location", activeServiceLocation.join(","));
    else params.delete("service_location");
    if (visitDate) params.set("visit_date", visitDate);
    else params.delete("visit_date");
    if (visitTime) params.set("visit_time", visitTime);
    else params.delete("visit_time");
    if (sortBy !== "recommended") params.set("sort", sortBy);
    else params.delete("sort");
    if (searchQuery) params.set("q", searchQuery);
    else params.delete("q");
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  }, [
    mainCategory, activeFulfilment, activeCategories, activeCities, openNow, lcBenefit, distanceKm,
    activeCuisines, activePlaceTypes, activeMealTimes, activeDietary, visitDate, visitTime,
    activeStoreType, activeProductTags, activeFeatures, activeExperienceType, activeSuitableFor,
    activeIndoorOutdoor, activeServiceLocation,
    sortBy, searchQuery, activeView,
  ]);

  /* Derived lists */
  // Area/City are now owned by the shared LocationContext (see `loc` above) —
  // no local derivation or staleness pruning needed here, the context already
  // only ever selects a city that exists in its own loaded area data.

  /* Row 1 + Row 2 applied — the base set the Type row's subcategories and the
     distance/open-now/LC Benefit filters are computed against. */
  const baseFiltered = useMemo(() => {
    const fulfilmentApplies = isEatDrinkCategory || isGroceriesCategory;
    return locations
      .filter((l) => !activeMainCategory.groupKey || l.category_group === activeMainCategory.groupKey)
      .filter((l) => locationMatchesFulfilment(l, fulfilmentApplies ? activeFulfilment : []));
  }, [locations, activeMainCategory, isEatDrinkCategory, isGroceriesCategory, activeFulfilment]);

  /* Type row — only subcategories with at least one matching result in baseFiltered */
  const availableSubcategories = useMemo(() => {
    const options = activeMainCategory.subcategories ?? [];
    return options.filter((cat) =>
      baseFiltered.some((l) => l.category === cat || l.secondary_labels?.some((sl) => sl.name === cat)),
    );
  }, [baseFiltered, activeMainCategory]);

  /* Drop a selected subcategory once it's no longer among the available ones */
  useEffect(() => {
    setActiveCategories((prev) => prev.filter((c) => availableSubcategories.includes(c)));
  }, [availableSubcategories]);

  /* Filtered results */
  const filtered = useMemo(() => {
    let result = baseFiltered;
    if (activeCategories.length)
      result = result.filter((l) =>
        activeCategories.includes(l.category) ||
        l.secondary_labels?.some((sl) => activeCategories.includes(sl.name)),
      );
    // Delivery temporarily overrides Place (brief §5) — turning Delivery off restores
    // the previous city selection, which is why activeCities itself is never cleared.
    if (!deliveryActive && activeCities.length) result = result.filter((l) => activeCities.includes(l.city));
    // Delivery narrows results to what's actually deliverable to the confirmed address
    // — `delivery_eligible` is the real per-location zone check (only present once
    // lat/lng were sent, which they are whenever Delivery is active — see apiParams).
    if (deliveryActive) result = result.filter((l) => l.delivery_eligible === true);
    // Distance is now filtered server-side (radius_km, sent alongside lat/lng in
    // apiParams above) — `locations` here already only contains matches within it.
    if (openNow) result = result.filter((l) => locationIsOpenNow(l));
    if (lcBenefit) result = result.filter((l) => (l.deals ?? []).some((d) => isDealValidToday(d)));
    if (searchQuery.trim()) {
      // Flexible match: every word in the query must appear somewhere across
      // the combined searchable text, not just as one exact substring in a
      // single field — so "chai wala" matches a location named "Chai Wala"
      // regardless of field boundaries, extra whitespace or word order.
      const tokens = searchQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
      result = result.filter((l) => {
        const haystack = [
          l.name,
          l.city,
          l.address,
          l.category,
          l.description,
          l.primary_label?.name,
          ...(l.secondary_labels?.map((sl) => sl.name) ?? []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return tokens.every((tok) => haystack.includes(tok));
      });
    }
    return result;
  }, [baseFiltered, activeCategories, activeCities, deliveryActive, openNow, lcBenefit, searchQuery]);

  /* Sorted results — order per the spec: Recommended, Nearest, Open Now, Highest Rated,
     New, A–Z. */
  const sorted = useMemo(() => {
    const arr = [...filtered];
    switch (sortBy) {
      case "nearest":
        // No coords yet (e.g. stale URL, permission not granted) — fall back to default order.
        if (!userCoords) return arr;
        // Locations without coordinates sort to the end rather than being dropped.
        // Prefers the API's own distance_km (populated whenever lat/lng were sent —
        // see apiParams above) over a client recompute; falls back only if it's missing.
        return arr
          .map((l) => ({
            l,
            d: l.distance_km ?? (l.coordinates?.lat != null && l.coordinates?.lng != null
              ? getDistanceKm(userCoords, l.coordinates)
              : Infinity),
          }))
          .sort((a, b) => a.d - b.d)
          .map(({ l }) => l);
      case "open_now":
        // Open-now locations first, otherwise keep the existing relative order.
        return arr
          .map((l, i) => ({ l, i, open: locationIsOpenNow(l) }))
          .sort((a, b) => (b.open - a.open) || (a.i - b.i))
          .map(({ l }) => l);
      case "rating":
        return arr.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      case "new":
        // Locations without a created_at sort to the end rather than being dropped.
        return arr
          .map((l, i) => ({ l, i, t: l.created_at ? new Date(l.created_at).getTime() : -Infinity }))
          .sort((a, b) => (b.t - a.t) || (a.i - b.i))
          .map(({ l }) => l);
      case "az":
        return arr.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      case "recommended":
      default:
        // Preserve the API's order as-is. GET /api/locations already sorts by match
        // relevance for logged-in customers; re-sorting here would discard that.
        return arr;
    }
  }, [filtered, sortBy, userCoords]);

  /* Benefits tab — GET /api/benefits items joined back to their parent Location (for
     fields the endpoint doesn't return), then run through the same category/fulfilment +
     type + city + distance + open-now + LC Benefit + search filters as the Plekken tab,
     plus per-Benefit fulfilment matching (more precise than the old location.deals
     flatten — a location that merely has one pickup-capable deal no longer surfaces its
     unrelated deals when Pickup is selected). */
  const benefitEntries = useMemo(() => {
    const items = benefitsFeed?.items ?? [];
    let entries = items.map((benefit) => ({
      // Fall back to the benefit's own denormalized location_* fields if the parent
      // location isn't in the currently-loaded list (shouldn't normally happen).
      location: locationById.get(benefit.location_id) ?? {
        id: benefit.location_id,
        slug: benefit.location_slug,
        name: benefit.location_name,
        city: benefit.location_city,
      },
      deal: benefit,
    }));

    // Cuisine/place type/meal time/dietary/distance/visit date-time are filtered
    // server-side (see apiParams) — `locations`/`locationById` already only contains
    // matches. A benefit whose location got filtered out falls back to a synthetic
    // partial location (below) instead of disappearing entirely; when any of those
    // dimensions are active, require the real (server-approved) location instead, so
    // a non-matching location's benefits don't leak through via that fallback.
    const hasServerFilteredDims =
      activeCuisines.length > 0 || activePlaceTypes.length > 0 || activeMealTimes.length > 0 ||
      activeDietary.length > 0 || !!visitDate ||
      activeStoreType.length > 0 || activeProductTags.length > 0 || activeFeatures.length > 0 ||
      activeExperienceType.length > 0 || activeSuitableFor.length > 0 ||
      activeIndoorOutdoor.length > 0 || activeServiceLocation.length > 0 ||
      deliveryActive; // delivery_eligible only exists on the real (server-returned) location

    entries = entries.filter(({ location, deal }) => {
      if (hasServerFilteredDims && !locationById.has(location.id)) return false;
      if (activeMainCategory.groupKey && location.category_group !== activeMainCategory.groupKey) return false;
      if ((isEatDrinkCategory || isGroceriesCategory) && !benefitMatchesFulfilment(deal, activeFulfilment)) return false;
      if (
        activeCategories.length &&
        !(activeCategories.includes(location.category) || location.secondary_labels?.some((sl) => activeCategories.includes(sl.name)))
      )
        return false;
      if (!deliveryActive && activeCities.length && !activeCities.includes(location.city)) return false;
      if (deliveryActive && location.delivery_eligible !== true) return false;
      // Distance itself is already server-filtered (see `locations` above).
      if (openNow && !locationIsOpenNow(location)) return false;
      if (lcBenefit && !isDealValidToday(deal)) return false;
      return true;
    });

    if (searchQuery.trim()) {
      const tokens = searchQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
      entries = entries.filter(({ location, deal }) => {
        const haystack = [deal.title, location.name, location.city, location.address, location.category, location.description]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return tokens.every((tok) => haystack.includes(tok));
      });
    }

    // Same sort options as the Plekken tab's `sorted`, applied to each entry's location.
    switch (sortBy) {
      case "nearest":
        if (userCoords) {
          entries = entries
            .map((entry) => ({
              entry,
              d:
                entry.location.distance_km ??
                (entry.location.coordinates?.lat != null && entry.location.coordinates?.lng != null
                  ? getDistanceKm(userCoords, entry.location.coordinates)
                  : Infinity),
            }))
            .sort((a, b) => a.d - b.d)
            .map(({ entry }) => entry);
        }
        break;
      case "open_now":
        entries = entries
          .map((entry, i) => ({ entry, i, open: locationIsOpenNow(entry.location) }))
          .sort((a, b) => (b.open - a.open) || (a.i - b.i))
          .map(({ entry }) => entry);
        break;
      case "rating":
        entries = [...entries].sort((a, b) => (b.location.rating || 0) - (a.location.rating || 0));
        break;
      case "new":
        entries = entries
          .map((entry, i) => ({ entry, i, t: entry.location.created_at ? new Date(entry.location.created_at).getTime() : -Infinity }))
          .sort((a, b) => (b.t - a.t) || (a.i - b.i))
          .map(({ entry }) => entry);
        break;
      case "az":
        entries = [...entries].sort((a, b) => (a.location.name || "").localeCompare(b.location.name || ""));
        break;
      default:
        break; // "recommended" — keep the feed's own (relevance-ranked) order
    }

    return entries;
  }, [
    benefitsFeed,
    locationById,
    activeMainCategory,
    isEatDrinkCategory,
    isGroceriesCategory,
    activeFulfilment,
    activeCategories,
    activeCities,
    deliveryActive,
    activeCuisines,
    activePlaceTypes,
    activeMealTimes,
    activeDietary,
    activeStoreType,
    activeProductTags,
    activeFeatures,
    activeExperienceType,
    activeSuitableFor,
    activeIndoorOutdoor,
    activeServiceLocation,
    visitDate,
    openNow,
    lcBenefit,
    searchQuery,
    sortBy,
    userCoords,
  ]);

  /* Toggle helpers */
  const toggleCategory   = (v) => setActiveCategories((p) => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleFulfilment = (v) => setActiveFulfilment((p) => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleCuisine    = (v) => setActiveCuisines((p)   => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const togglePlaceType  = (v) => setActivePlaceTypes((p) => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleMealTime   = (v) => setActiveMealTimes((p)  => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleDietary    = (v) => setActiveDietary((p)    => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleStoreType       = (v) => setActiveStoreType((p)       => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleProductTag      = (v) => setActiveProductTags((p)     => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleFeature         = (v) => setActiveFeatures((p)        => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleExperienceType  = (v) => setActiveExperienceType((p)  => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleSuitableFor     = (v) => setActiveSuitableFor((p)     => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleIndoorOutdoor   = (v) => setActiveIndoorOutdoor((p)   => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);
  const toggleServiceLocation = (v) => setActiveServiceLocation((p) => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]);

  const handleSortChange = (key) => {
    setSortBy(key);
  };

  /* "Nearest" only requests browser geolocation permission on click (never on page load).
     useUserLocation caches granted coords in sessionStorage, so this won't re-prompt once
     granted elsewhere (e.g. this same flow on a prior visit, or LocationDetails). Same
     lazy-permission pattern for the Distance slider — see the pendingNearest/
     pendingDistance effect above, which applies whichever one resolves. */
  const handleNearestClick = () => {
    if (userCoords) { setSortBy("nearest"); return; }
    setPendingNearest(true);
    requestUserLocation();
  };

  const handleDistanceChange = (km) => {
    // "No limit" (km === null) doesn't need the user's location at all — only an
    // actual radius does, so skip the geolocation prompt entirely in that case.
    if (km == null) { setDistanceKm(null); return; }
    if (userCoords) { setDistanceKm(km); return; }
    setPendingDistance(km);
    requestUserLocation();
  };

  // "Use my preferences" toggle in the Filters modal's Dietary section — a saved tag
  // counts unless its mode is explicitly "do_not_apply" (both "always_apply" and
  // "apply_for_you" are meant to feed this Discover flow).
  const preferenceDietaryTags = useMemo(
    () => (preferences?.dietary_preferences ?? [])
      .filter((p) => p.mode !== "do_not_apply")
      .map((p) => p.tag),
    [preferences],
  );
  const applyPreferenceDietary = () =>
    setActiveDietary((prev) => [...new Set([...prev, ...preferenceDietaryTags])]);
  const clearPreferenceDietary = () =>
    setActiveDietary((prev) => prev.filter((tag) => !preferenceDietaryTags.includes(tag)));

  const hasActiveFilters =
    mainCategory !== DEFAULT_CATEGORY_KEY ||
    activeFulfilment.length > 0 ||
    activeCategories.length > 0 ||
    activeCities.length > 0 ||
    distanceKm != null ||
    activeCuisines.length > 0 ||
    activePlaceTypes.length > 0 ||
    activeMealTimes.length > 0 ||
    activeDietary.length > 0 ||
    activeStoreType.length > 0 ||
    activeProductTags.length > 0 ||
    activeFeatures.length > 0 ||
    activeExperienceType.length > 0 ||
    activeSuitableFor.length > 0 ||
    activeIndoorOutdoor.length > 0 ||
    activeServiceLocation.length > 0 ||
    !!visitDate ||
    openNow ||
    lcBenefit ||
    sortBy !== "recommended" ||
    searchQuery.trim().length > 0;

  // Filters governed by the new Filters modal — a subset of hasActiveFilters, used for
  // the modal's own active count and the active-filter chip bar (city/search/sort/main
  // category keep their own dedicated controls elsewhere in the UI).
  const modalActiveCount =
    activeFulfilment.length + activeCategories.length + activeCuisines.length +
    activePlaceTypes.length + activeMealTimes.length + activeDietary.length +
    activeStoreType.length + activeProductTags.length + activeFeatures.length +
    activeExperienceType.length + activeSuitableFor.length + activeIndoorOutdoor.length +
    activeServiceLocation.length +
    (distanceKm != null ? 1 : 0) + (openNow ? 1 : 0) + (lcBenefit ? 1 : 0) + (visitDate ? 1 : 0);

  const clearFilters = () => {
    setMainCategory(DEFAULT_CATEGORY_KEY);
    setActiveFulfilment([]);
    setActiveCategories([]);
    // City stays untouched — it's the shared header pill's selection now, not
    // a Filters-sheet field (see modalActiveCount above), same as sort/search.
    setDistanceKm(null);
    setActiveCuisines([]);
    setActivePlaceTypes([]);
    setActiveMealTimes([]);
    setActiveDietary([]);
    setActiveStoreType([]);
    setActiveProductTags([]);
    setActiveFeatures([]);
    setActiveExperienceType([]);
    setActiveSuitableFor([]);
    setActiveIndoorOutdoor([]);
    setActiveServiceLocation([]);
    setVisitDate(null);
    setVisitTime(null);
    setOpenNow(false);
    setLcBenefit(false);
    setSortBy("recommended");
    setSearchQuery("");
  };

  // Removable chip bar for everything the Filters modal governs — one chip per
  // atomic selection so each can be cleared individually. City/search/sort/main
  // category have their own dedicated controls elsewhere and aren't duplicated here.
  const activeFilterChips = useMemo(() => {
    const chips = [];
    activeCategories.forEach((v) => chips.push({ key: `cat-${v}`, label: v, onRemove: () => toggleCategory(v) }));
    activeCuisines.forEach((v) => {
      const opt = CUISINE_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `cui-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleCuisine(v) });
    });
    activePlaceTypes.forEach((v) => {
      const opt = PLACE_TYPE_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `pt-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => togglePlaceType(v) });
    });
    activeMealTimes.forEach((v) => {
      const opt = MEAL_TIME_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `mt-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleMealTime(v) });
    });
    activeDietary.forEach((v) => {
      const opt = DIETARY_TAG_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `di-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleDietary(v) });
    });
    activeFulfilment.forEach((v) => {
      const opt = FULFILMENT_TYPES.find((o) => o.key === v);
      chips.push({ key: `fu-${v}`, label: opt ? pickLabel(opt, locale) : v, onRemove: () => toggleFulfilment(v) });
    });
    activeStoreType.forEach((v) => {
      const opt = STORE_TYPE_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `st-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleStoreType(v) });
    });
    activeProductTags.forEach((v) => {
      const opt = PRODUCT_TAG_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `pr-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleProductTag(v) });
    });
    activeFeatures.forEach((v) => {
      const opt = FEATURES_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `ft-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleFeature(v) });
    });
    activeExperienceType.forEach((v) => {
      const opt = EXPERIENCE_TYPE_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `et-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleExperienceType(v) });
    });
    activeSuitableFor.forEach((v) => {
      const opt = SUITABLE_FOR_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `sf-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleSuitableFor(v) });
    });
    activeIndoorOutdoor.forEach((v) => {
      const opt = INDOOR_OUTDOOR_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `io-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleIndoorOutdoor(v) });
    });
    activeServiceLocation.forEach((v) => {
      const opt = SERVICE_LOCATION_OPTIONS.find((o) => o.key === v);
      chips.push({ key: `sl-${v}`, label: opt ? localeText(opt.label, locale) : v, onRemove: () => toggleServiceLocation(v) });
    });
    if (distanceKm != null) {
      chips.push({
        key: "distance",
        label: t("filters.distance_chip_label", "Within {km} km").replace("{km}", distanceKm),
        onRemove: () => setDistanceKm(null),
      });
    }
    if (openNow) {
      chips.push({ key: "open-now", label: t("filters.open_now_label", "Open now"), onRemove: () => setOpenNow(false) });
    }
    if (lcBenefit) {
      chips.push({ key: "lc-benefit", label: t("filters.lc_benefit_label", "LC Benefit"), onRemove: () => setLcBenefit(false) });
    }
    if (visitDate) {
      chips.push({
        key: "visit-date",
        label: visitTime ? `${visitDate} ${visitTime}` : visitDate,
        onRemove: () => { setVisitDate(null); setVisitTime(null); },
      });
    }
    return chips;
  }, [
    activeCategories, activeCuisines, activePlaceTypes, activeMealTimes, activeDietary,
    activeFulfilment, activeStoreType, activeProductTags, activeFeatures, activeExperienceType,
    activeSuitableFor, activeIndoorOutdoor, activeServiceLocation,
    distanceKm, openNow, lcBenefit, visitDate, visitTime, locale, t,
  ]);

  // Snapshot every Filters-sheet-governed field on open; X/backdrop restores it
  // (brief §4). Category/sort live outside the sheet's own "active count" but are
  // still edited from inside it now (see the sheet's new Category row), so they're
  // captured too.
  const snapshotFilters = () => ({
    mainCategory, activeFulfilment, activeCategories, distanceKm,
    activeCuisines, activePlaceTypes, activeMealTimes, activeDietary,
    activeStoreType, activeProductTags, activeFeatures, activeExperienceType,
    activeSuitableFor, activeIndoorOutdoor, activeServiceLocation,
    visitDate, visitTime, openNow, lcBenefit, sortBy,
  });
  const openFiltersModal = () => {
    filtersSnapshotRef.current = snapshotFilters();
    setFiltersModalOpen(true);
  };
  // Arrived here via the Home header bar's sliders icon (?openFilters=1) — the sheet
  // opens on mount, so it needs its own snapshot taken then, not on a click that
  // never happens.
  useEffect(() => {
    if (filtersModalOpen && !filtersSnapshotTakenRef.current) {
      filtersSnapshotRef.current = snapshotFilters();
    }
    filtersSnapshotTakenRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cancelFiltersModal = () => {
    const snap = filtersSnapshotRef.current;
    if (snap) {
      setMainCategory(snap.mainCategory);
      setActiveFulfilment(snap.activeFulfilment);
      setActiveCategories(snap.activeCategories);
      setDistanceKm(snap.distanceKm);
      setActiveCuisines(snap.activeCuisines);
      setActivePlaceTypes(snap.activePlaceTypes);
      setActiveMealTimes(snap.activeMealTimes);
      setActiveDietary(snap.activeDietary);
      setActiveStoreType(snap.activeStoreType);
      setActiveProductTags(snap.activeProductTags);
      setActiveFeatures(snap.activeFeatures);
      setActiveExperienceType(snap.activeExperienceType);
      setActiveSuitableFor(snap.activeSuitableFor);
      setActiveIndoorOutdoor(snap.activeIndoorOutdoor);
      setActiveServiceLocation(snap.activeServiceLocation);
      setVisitDate(snap.visitDate);
      setVisitTime(snap.visitTime);
      setOpenNow(snap.openNow);
      setLcBenefit(snap.lcBenefit);
      setSortBy(snap.sortBy);
    }
    setFiltersModalOpen(false);
  };

  return (
    <main className="lc-locations-page">
      {/* Mobile-only: new Discover hero (title, area, search, Benefits/Plekken toggle) */}
      <section className="lc-disc-hero-section">
        <h1 className="lc-disc-hero-title">
          {t("hero.title", "Discover selected places")}
        </h1>
        <p className="lc-disc-hero-subtitle">
          {t(
            "hero.subtitle",
            "Places with character, real Benefits and local value that stays local.",
          )}
        </p>

        {/* Module A — Area/Place/Nearby/Delivery picker moved to Header.js's
            persistent bar; this page just reads the shared selection (see
            `loc` above) instead of rendering its own copy of it. */}
        <div className="lc-disc-hero-row lc-disc-hero-row--stacked">
          <div className="lc-disc-search-bar">
            <Search size={16} color="var(--lc-dark-text-secondary)" strokeWidth={1.5} />
            <input
              type="text"
              className="lc-disc-search-input"
              placeholder={t("hero.search_placeholder", "Search place, Benefit or category")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="lc-disc-view-toggle">
          <button
            type="button"
            className={`lc-disc-view-btn${activeView === "benefits" ? " lc-disc-view-btn--active" : ""}`}
            onClick={() => setActiveView("benefits")}
          >
            <Gift size={16} strokeWidth={2} />
            <span>{t("view_toggle.benefits_label", "Benefits")}</span>
          </button>
          <button
            type="button"
            className={`lc-disc-view-btn${activeView === "plekken" ? " lc-disc-view-btn--active" : ""}`}
            onClick={() => setActiveView("plekken")}
          >
            <MapPin size={16} strokeWidth={2} />
            <span>{t("view_toggle.plekken_label", "Places")}</span>
          </button>
        </div>
      </section>

      {/* Mobile-only: new Discover filter row (main category, type/fulfilment, distance, sort chips) */}
      <section className="lc-disc-filters-section">
        {/* Row 1 — main category (fixed 4: Groceries, Eat & Drink, Experiences, Services) */}
        <div className="lc-disc-action-row">
          {mainCategories.map((cat) => (
            <button
              key={cat.key}
              type="button"
              className={`lc-disc-action-chip${mainCategory === cat.key ? " lc-disc-action-chip--active" : ""}`}
              onClick={() => setMainCategory(cat.key)}
            >
              <span className="lc-disc-action-chip-icon"><cat.icon size={22} strokeWidth={1.75} /></span>
              {/* Label is always the live admin-set category name — GET /api/categories is
                  the single source of truth for it, never routed through a CMS override that
                  can go stale after an admin rename (see categorySlugs.js's rename-bug comment). */}
              <span className="lc-disc-action-chip-label">{pickLabel(cat, locale)}</span>
            </button>
          ))}
        </div>

        {/* Quick chip row — "Filters" (opens the full modal) + the most-used toggles
            inline, per the LC Home review doc's Filtering mockup. Type/fulfilment/
            cuisine/meal time/dietary/distance/date-time now live inside the modal. */}
        <div className="lc-disc-quick-row">
          <button type="button" className="lc-disc-quick-filters-btn" onClick={openFiltersModal}>
            <Filter size={15} strokeWidth={2} />
            {t("filters.filters_label", "Filters")}
            {modalActiveCount > 0 && <span className="lc-disc-quick-filters-count">{modalActiveCount}</span>}
          </button>
          <button
            type="button"
            className={`lc-disc-tag-chip lc-disc-tag-chip--outline${openNow ? " lc-disc-tag-chip--active" : ""}`}
            onClick={() => setOpenNow((o) => !o)}
          >
            {t("filters.open_now_label", "Open now")}
          </button>
          <button
            type="button"
            className={`lc-disc-tag-chip lc-disc-tag-chip--outline${sortBy === "nearest" ? " lc-disc-tag-chip--active" : ""}`}
            onClick={handleNearestClick}
          >
            {locatingUser ? t("filters.sort_locating", "Locating…") : t("filters.nearby_label", "Nearby")}
          </button>
          <button
            type="button"
            className={`lc-disc-tag-chip${lcBenefit ? " lc-disc-tag-chip--active" : ""}`}
            onClick={() => setLcBenefit((a) => !a)}
          >
            {t("filters.lc_benefit_label", "LC Benefit")}
          </button>
        </div>

        {/* Active filter chips — one per selection made inside the Filters modal,
            each individually removable, per the mockup's "Filters·3 | Halal ✕ | ..." bar. */}
        {activeFilterChips.length > 0 && (
          <div className="lc-disc-active-chips-row">
            {activeFilterChips.map((chip) => (
              <button key={chip.key} type="button" className="lc-disc-active-chip" onClick={chip.onRemove}>
                {chip.label}
                <X size={12} strokeWidth={2.5} />
              </button>
            ))}
            <button type="button" className="lc-disc-active-chips-clear" onClick={clearFilters}>
              {t("filters.clear_label", "Clear all")}
            </button>
          </div>
        )}

        <div className="lc-disc-sort-row">
          <span className="lc-disc-sort-label">
            <SlidersHorizontal size={16} strokeWidth={2} />
            {t("filters.sort_label", "Sort by")}
          </span>
          <button
            type="button"
            className={`lc-disc-sort-chip${sortBy === "recommended" ? " lc-disc-sort-chip--active" : ""}`}
            onClick={() => handleSortChange("recommended")}
          >
            {t("filters.sort_recommended", "Recommended")}
            {sortBy === "recommended" && <ChevronDown size={14} strokeWidth={2} />}
          </button>
          <button
            type="button"
            className={`lc-disc-sort-chip${sortBy === "nearest" ? " lc-disc-sort-chip--active" : ""}`}
            onClick={handleNearestClick}
          >
            <Navigation size={14} strokeWidth={2} />
            {locatingUser
              ? t("filters.sort_locating", "Locating…")
              : t("filters.sort_nearest", "Nearest")}
          </button>
          <button
            type="button"
            className={`lc-disc-sort-chip${sortBy === "open_now" ? " lc-disc-sort-chip--active" : ""}`}
            onClick={() => handleSortChange("open_now")}
          >
            {t("filters.sort_open_now", "Open Now")}
          </button>
          <button
            type="button"
            className={`lc-disc-sort-chip${sortBy === "rating" ? " lc-disc-sort-chip--active" : ""}`}
            onClick={() => handleSortChange("rating")}
          >
            {t("filters.sort_rating", "Highest Rated")}
          </button>
          <button
            type="button"
            className={`lc-disc-sort-chip${sortBy === "new" ? " lc-disc-sort-chip--active" : ""}`}
            onClick={() => handleSortChange("new")}
          >
            {t("filters.sort_new", "New")}
          </button>
          <button
            type="button"
            className={`lc-disc-sort-chip${sortBy === "az" ? " lc-disc-sort-chip--active" : ""}`}
            onClick={() => handleSortChange("az")}
          >
            {t("filters.sort_az", "A–Z")}
          </button>
        </div>

        {locationError && (
          <p className="lc-disc-location-error">
            {locationError === "denied"
              ? t("filters.location_denied", "Location access was denied — enable it in your browser settings to sort by distance.")
              : locationError === "timeout"
                ? t("filters.location_timeout", "Location request timed out — try again.")
                : locationError === "insecure"
                  ? t("filters.location_insecure", "Location requires a secure (https) connection.")
                  : locationError === "unavailable"
                    ? t("filters.location_unavailable", "Couldn't determine your location — check your device's location settings and try again.")
                    : t("filters.location_unsupported", "Your browser doesn't support location services.")}
          </p>
        )}

        {/* Fallback clear button — only for the case where mainCategory/sort/search
            differ from default but nothing in activeFilterChips above is showing
            (that bar already has its own "Clear all"). */}
        {hasActiveFilters && activeFilterChips.length === 0 && (
          <button
            type="button"
            className="lc-disc-clear-filters-btn"
            onClick={clearFilters}
          >
            <X size={14} strokeWidth={2.5} />
            {t("filters.clear_label", "Clear filters")}
          </button>
        )}

        <FiltersModal
          open={filtersModalOpen}
          onClose={() => setFiltersModalOpen(false)}
          onCancel={cancelFiltersModal}
          locale={locale}
          t={t}
          resultCount={activeView === "benefits" ? benefitEntries.length : sorted.length}
          onReset={clearFilters}
          mainCategories={mainCategories}
          mainCategory={mainCategory}
          onSelectCategory={setMainCategory}
          locationSummary={
            deliveryActive
              ? `${t("context_bar.delivery_label", "Deliver to")} · ${deliveryAddress?.formattedAddress ?? ""}`
              : sortBy === "nearest"
                ? t("context_bar.nearby_value", "Nearby")
                : `${loc.activeArea?.name ?? "—"} · ${loc.activeCity?.name ?? t("hero.all_locations_label", "All locations")}`
          }
          onUseCurrentLocation={handleNearestClick}
          distanceOrigin={
            deliveryActive
              ? { label: t("filters_modal.distance_origin_delivery", "Deliver to"), value: deliveryAddress?.formattedAddress ?? "" }
              : sortBy === "nearest" && userCoords
                ? { label: t("filters_modal.distance_origin_current", "Current location"), value: t("filters_modal.distance_origin_current_value", "Current location") }
                : null
          }
          distanceSectionTitle={
            deliveryActive
              ? t("filters_modal.distance_from_delivery", "Distance from delivery address")
              : sortBy === "nearest" && userCoords
                ? t("filters_modal.distance_from_current", "Distance from current location")
                : t("filters_modal.distance_title", "Distance")
          }
          isEatDrinkCategory={isEatDrinkCategory}
          isGroceriesCategory={isGroceriesCategory}
          isExperiencesCategory={isExperiencesCategory}
          isServicesCategory={isServicesCategory}
          activeStoreType={activeStoreType}
          toggleStoreType={toggleStoreType}
          activeProductTags={activeProductTags}
          toggleProductTag={toggleProductTag}
          activeFeatures={activeFeatures}
          toggleFeature={toggleFeature}
          activeExperienceType={activeExperienceType}
          toggleExperienceType={toggleExperienceType}
          activeSuitableFor={activeSuitableFor}
          toggleSuitableFor={toggleSuitableFor}
          activeIndoorOutdoor={activeIndoorOutdoor}
          toggleIndoorOutdoor={toggleIndoorOutdoor}
          activeServiceLocation={activeServiceLocation}
          toggleServiceLocation={toggleServiceLocation}
          availableSubcategories={availableSubcategories}
          activeCategories={activeCategories}
          toggleCategory={toggleCategory}
          activeCuisines={activeCuisines}
          toggleCuisine={toggleCuisine}
          activePlaceTypes={activePlaceTypes}
          togglePlaceType={togglePlaceType}
          activeMealTimes={activeMealTimes}
          toggleMealTime={toggleMealTime}
          activeDietary={activeDietary}
          toggleDietary={toggleDietary}
          preferenceDietaryTags={preferenceDietaryTags}
          onApplyPreferenceDietary={applyPreferenceDietary}
          onClearPreferenceDietary={clearPreferenceDietary}
          activeFulfilment={activeFulfilment}
          toggleFulfilment={toggleFulfilment}
          fulfilmentTypes={isGroceriesCategory ? GROCERIES_FULFILMENT_TYPES : FULFILMENT_TYPES}
          showFulfilment={isEatDrinkCategory || isGroceriesCategory}
          openNow={openNow}
          setOpenNow={setOpenNow}
          visitDate={visitDate}
          setVisitDate={setVisitDate}
          visitTime={visitTime}
          setVisitTime={setVisitTime}
          sortBy={sortBy}
          setSortBy={setSortBy}
          lcBenefit={lcBenefit}
          setLcBenefit={setLcBenefit}
          distanceKm={distanceKm}
          onDistanceChange={handleDistanceChange}
          userCoords={userCoords}
          locatingUser={locatingUser}
        />
      </section>

      {/* Mobile-only: new Discover locations list (dark cards) — Plekken tab */}
      {activeView === "plekken" && (
        <section className="lc-disc-list-section">
          <div className="lc-disc-list-header">
            <div className="lc-disc-list-header-text">
              <h2 className="lc-disc-list-title">
                {t("list.title_template", "{count} selected {category}places found")
                  .replace("{count}", sorted.length)
                  .replace(
                    "{category}",
                    activeMainCategory.groupKey
                      ? `${t(`action_chips.${activeMainCategory.key}`, pickLabel(activeMainCategory, locale)).toLowerCase()} `
                      : "",
                  )}
              </h2>
              <p className="lc-disc-list-subtitle">
                {t(
                  "list.subtitle",
                  "Places where you can eat, enjoy and use Benefits locally today.",
                )}
              </p>
            </div>
          </div>

          <div className="lc-disc-cards-list">
            {isLoading ? (
              Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)
            ) : error ? (
              <p className="lc-loc-empty-msg">
                {t("list.load_error", "Could not load locations. Please try again later.")}
              </p>
            ) : sorted.length > 0 ? (
              sorted.map((loc) => (
                <DiscoverCard
                  key={loc.id}
                  location={loc}
                  onNavigate={onNavigate}
                  distanceKm={
                    loc.distance_km ??
                    (userCoords && loc.coordinates?.lat != null && loc.coordinates?.lng != null
                      ? getDistanceKm(userCoords, loc.coordinates)
                      : null)
                  }
                />
              ))
            ) : (
              <p className="lc-loc-empty-msg">
                {searchQuery
                  ? t("list.empty_search", 'No locations found for "{query}"').replace("{query}", searchQuery)
                  : t("list.empty_filtered", "No locations match the selected filters.")}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Mobile-only: new Discover benefits list — Benefits tab */}
      {activeView === "benefits" && (
        <section className="lc-disc-benefits-section">
          <div className="lc-disc-benefits-header">
            <h2 className="lc-disc-benefits-title">
              <Gift size={20} strokeWidth={2} color="var(--lc-gold-bright)" />
              {t("benefits.title_template", "{count} Benefits found").replace("{count}", benefitEntries.length)}
            </h2>
          </div>

          <div className="lc-disc-benefits-list">
            {benefitsLoading ? (
              Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)
            ) : benefitsError ? (
              <p className="lc-loc-empty-msg">
                {t("benefits.load_error", "Could not load benefits. Please try again later.")}
              </p>
            ) : benefitEntries.length > 0 ? (
              benefitEntries.map(({ location, deal }, i) => (
                <BenefitCard
                  key={`${location.id}-${deal.id ?? i}`}
                  location={location}
                  deal={deal}
                  onNavigate={onNavigate}
                />
              ))
            ) : (
              <p className="lc-loc-empty-msg">{t("benefits.empty_filtered", "No benefits match the selected filters.")}</p>
            )}
          </div>
        </section>
      )}

    </main>
  );
};

// Reused as-is by the Likes settings page — both own their like state internally now.
export { DiscoverCard, BenefitCard, SkeletonCard };

export default Locations;
