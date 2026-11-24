import React, { useState, useEffect } from "react";
import { ChevronRight, Lock, MapPin } from "lucide-react";
import { useMe, useCustomerPass } from "../hooks/useAuth";
import { usePassByToken } from "../hooks/usePasses";
import { useLocale } from "../context/LocaleContext";
import { useAuthModal } from "../context/AuthContext";
import { safeGet } from "../lib/safeStorage";

const PASS_TOKEN_KEY = "lc_pass_token";

const LOCKED_LABEL = {
  en: { login: "Log in to reveal", pass: "Get pass to reveal" },
  nl: { login: "Log in om te bekijken", pass: "Koop pass om te bekijken" },
};

const CARD_UI = {
  en: {
    mysteryHint: "Log in to reveal",
    loginToView: "Log in to view",
    getPass: "Get Pass",
    scanQr: "Scan QR",
    exploreLocation: "Explore Location",
    orderDirect: "Order Direct",
    bookDirect: "Book Direct",
    addressHidden: "Log in to see the exact address",
    route: "Route",
  },
  nl: {
    mysteryHint: "Log in om te bekijken",
    loginToView: "Log in om te bekijken",
    getPass: "Koop pass",
    scanQr: "Scan QR",
    exploreLocation: "Bekijk locatie",
    orderDirect: "Bestel direct",
    bookDirect: "Boek direct",
    addressHidden: "Log in om het adres te zien",
    route: "Route",
  },
};

// Same helper as LocationDetails.js — kept local since it's a two-line pure function.
function googleMapsUrl(location) {
  if (location.coordinates?.lat != null && location.coordinates?.lng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${location.coordinates.lat},${location.coordinates.lng}`;
  }
  if (location.address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.address)}`;
  }
  return null;
}

function truncate(text, max) {
  const s = String(text).trim();
  return s.length > max ? s.slice(0, max).trimEnd() + "…" : s;
}

const REWARD_ICONS = [
  "/images/currency.png",
  "/images/currency2.png",
  "/images/currency3.png",
];

const DAYS_ORDER = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"];

export const formatValidDays = (validDays) => {
  if (!validDays?.length) return "Every day";
  const sorted = [...validDays].sort((a, b) => DAYS_ORDER.indexOf(a) - DAYS_ORDER.indexOf(b));
  if (sorted.length === 7) return "Every day";
  if (sorted.length === 2 && sorted.includes("saturday") && sorted.includes("sunday")) return "Weekend";
  if (sorted.length === 5 && ["monday","tuesday","wednesday","thursday","friday"].every(d => sorted.includes(d))) return "Weekdays";
  if (sorted.length === 1) { const d = sorted[0]; return d.charAt(0).toUpperCase() + d.slice(1); }
  const indices = sorted.map(d => DAYS_ORDER.indexOf(d));
  const isConsecutive = indices.every((v, i) => i === 0 || v === indices[i - 1] + 1);
  const abbr = (d) => d.charAt(0).toUpperCase() + d.slice(1, 3);
  if (isConsecutive) return `${abbr(sorted[0])} – ${abbr(sorted[sorted.length - 1])}`;
  return sorted.map(abbr).join(", ");
};

const LABEL_ICON_PATHS = {
  "Restaurant":           "M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z",
  "Bar & Café":           "M20 3H4v10c0 2.21 1.79 4 4 4h6c2.21 0 4-1.79 4-4v-3h2c1.11 0 2-.89 2-2V5c0-1.11-.89-2-2-2zm0 5h-2V5h2v3zM4 19h16v2H4z",
  "Coffee":               "M20 3H4v10c0 2.21 1.79 4 4 4h6c2.21 0 4-1.79 4-4v-3h2c1.11 0 2-.89 2-2V5c0-1.11-.89-2-2-2zm0 5h-2V5h2v3zM4 19h16v2H4z",
  "Lunch":                "M18.06 22.99h1.66c.84 0 1.53-.64 1.63-1.46L23 5.05h-5V1h-1.97v4.05h-4.97l.3 2.34c1.71.47 3.31 1.32 4.27 2.26 1.44 1.42 2.43 2.89 2.43 5.29v8.05zM1 21.99V21h15.03v.99c0 .55-.45 1-1.01 1H2.01c-.56 0-1.01-.45-1.01-1zm15.03-7H1v-2h15.03v2zm0-4H1v-2h15.03v2z",
  "Brunch":               "M18.06 22.99h1.66c.84 0 1.53-.64 1.63-1.46L23 5.05h-5V1h-1.97v4.05h-4.97l.3 2.34c1.71.47 3.31 1.32 4.27 2.26 1.44 1.42 2.43 2.89 2.43 5.29v8.05zM1 21.99V21h15.03v.99c0 .55-.45 1-1.01 1H2.01c-.56 0-1.01-.45-1.01-1zm15.03-7H1v-2h15.03v2zm0-4H1v-2h15.03v2z",
  "Dinner":               "M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9 9-4.03 9-9c0-.46-.04-.92-.1-1.36-.98 1.37-2.58 2.26-4.4 2.26-2.98 0-5.4-2.42-5.4-5.4 0-1.81.89-3.42 2.26-4.4-.44-.06-.9-.1-1.36-.1z",
  "Breakfast":            "M6.76 4.84l-1.8-1.79-1.41 1.41 1.79 1.79 1.42-1.41zM4 10.5H1v2h3v-2zm9-9.95h-2V3.5h2V.55zm7.45 3.91l-1.41-1.41-1.79 1.79 1.41 1.41 1.79-1.79zm-3.21 13.7l1.79 1.8 1.41-1.41-1.8-1.79-1.4 1.4zM20 10.5v2h3v-2h-3zm-8-5c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm-1 16.95h2V19.5h-2v2.95zm-7.45-3.91l1.41 1.41 1.79-1.8-1.41-1.41-1.79 1.8z",
  "Terrace":              "M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z",
  "Cocktail Bar":         "M21 5V3H3v2l8 9v5H6v2h12v-2h-5v-5l8-9z",
  "Wine Bar":             "M21 5V3H3v2l8 9v5H6v2h12v-2h-5v-5l8-9z",
  "Craft Beer":           "M7.48 22h9.04c.8 0 1.48-.53 1.48-1.32V7H6v13.68C6 21.47 6.68 22 7.48 22zM4 5v2h16V5H4zm4-4v2h8V1h-8z",
  "Bakery":               "M18 4H6C3.24 4 1 6.24 1 9v6c0 2.76 2.24 5 5 5h12c2.76 0 5-2.24 5-5V9c0-2.76-2.24-5-5-5zm-1 9H7V9h10v4z",
  "Takeaway":             "M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96C5 16.1 6.1 17 7.5 17H19v-2H7.83c-.13 0-.25-.11-.25-.25l.03-.12.9-1.63H15c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1.003 1.003 0 0 0 19.5 4H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z",
  "Vegan & Vegetarian":   "M17 8C8 10 5.9 16.17 3.82 21L5.71 22l1-2.3A4.49 4.49 0 0 0 8 20c4 0 4-2 8-2s4 2 8 2v-2c-4 0-4-2-8-2-.68 0-1.29.08-1.87.21C14.5 12.55 16.2 10.5 17 8z",
  "Fine Dining":          "M21 14c0-3.87-3.13-7-7-7H10C6.13 7 3 10.13 3 14h18zm-9 4c-1.1 0-2-.9-2-2h4c0 1.1-.9 2-2 2zm9 2H3v2h18v-2z",
  "Wellness & Spa":       "M15.49 9.63c-.18-2.79-1.31-5.51-3.43-7.63-2.14 2.14-3.26 4.86-3.44 7.63C5.96 10.41 4 12.43 4 14.9c0 2.65 2.15 4.8 4.8 4.8 1.1 0 2.1-.37 2.9-.98.8.61 1.8.98 2.9.98 2.65 0 4.8-2.15 4.8-4.8 0-2.47-1.96-4.49-3.91-5.27z",
  "Fitness & Gym":        "M20.57 14.86L22 13.43 20.57 12 17 15.57 8.43 7 12 3.43 10.57 2 9.14 3.43 7.71 2 5.57 4.14 4.14 2.71 2.71 4.14l1.43 1.43L2 7.71l1.43 1.43L2 10.57 3.43 12 7 8.43 15.57 17 12 20.57 13.43 22l1.43-1.43L16.29 22l2.14-2.14 1.43 1.43 1.43-1.43-1.43-1.43L22 16.29z",
  "Yoga":                 "M13.49 5.48c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm-3.6 13.9l1-4.4 2.1 2v6h2v-7.5l-2.1-2 .6-3c1.3 1.5 3.3 2.5 5.5 2.5v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1l-5.2 2.2v4.7h2v-3.4l1.8-.7-1.6 8.1-4.9-1-.4 2 7 1.4z",
  "Nightlife":            "M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9 9-4.03 9-9c0-.46-.04-.92-.1-1.36-.98 1.37-2.58 2.26-4.4 2.26-2.98 0-5.4-2.42-5.4-5.4 0-1.81.89-3.42 2.26-4.4-.44-.06-.9-.1-1.36-.1z",
  "Art & Culture":        "M12 22C6.49 22 2 17.51 2 12S6.49 2 12 2s10 4.04 10 9c0 3.31-2.69 6-6 6h-1.77c-.28 0-.5.22-.5.5 0 .12.05.23.13.33.41.47.64 1.06.64 1.67A2.5 2.5 0 0 1 12 22zm0-18c-4.41 0-8 3.59-8 8s3.59 8 8 8c.28 0 .5-.22.5-.5a.54.54 0 0 0-.14-.35c-.41-.46-.63-1.05-.63-1.65A2.5 2.5 0 0 1 14.5 15H16c2.21 0 4-1.79 4-4 0-3.86-3.59-7-8-7z",
  "Entertainment":        "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
  "Music & Live Events":  "M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z",
  "Outdoor & Nature":     "M14 6l-1-2H5v17h2v-7h5l1 2h7V6h-6zm4 8h-4l-1-2H7V6h5l1 2h5v6z",
  "Tours & Activities":   "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z",
  "Sports":               "M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 17.52 22 22 12S17.52 2 11.99 2zm4.24 16L12 15.45 7.77 18l1.12-4.81-3.73-3.23 4.92-.42L12 5l1.92 4.53 4.92.42-3.73 3.23L16.23 18z",
  "Hair & Beauty":        "M15.49 9.63c-.18-2.79-1.31-5.51-3.43-7.63-2.14 2.14-3.26 4.86-3.44 7.63C5.96 10.41 4 12.43 4 14.9c0 2.65 2.15 4.8 4.8 4.8 1.1 0 2.1-.37 2.9-.98.8.61 1.8.98 2.9.98 2.65 0 4.8-2.15 4.8-4.8 0-2.47-1.96-4.49-3.91-5.27z",
  "Barbershop":           "M9.64 7.64c.23-.5.36-1.05.36-1.64 0-2.21-1.79-4-4-4S2 3.79 2 6s1.79 4 4 4c.59 0 1.14-.13 1.64-.36L10 12l-2.36 2.36C7.14 14.13 6.59 14 6 14c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4c0-.59-.13-1.14-.36-1.64L12 14l7 7h3v-1L9.64 7.64zM6 8c-1.1 0-2-.89-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm0 12c-1.1 0-2-.89-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm6-7.5c-.28 0-.5-.22-.5-.5s.22-.5.5-.5.5.22.5.5-.22.5-.5.5zM19 3l-6 6 2 2 7-7V3z",
  "Nail Studio":          "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
  "Massage":              "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z",
  "Retail & Shopping":    "M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96C5 16.1 6.1 17 7.5 17H19v-2H7.83c-.13 0-.25-.11-.25-.25l.03-.12.9-1.63H15c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1.003 1.003 0 0 0 19.5 4H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z",
  "Fashion":              "M11.5 2C10.12 2 9 3.12 9 4.5S10.12 7 11.5 7c.57 0 1.08-.19 1.5-.5V9H9v2h4v2H9v2h4v2H9v4h2v-2.17c.31.11.64.17 1 .17C18.08 19 21 16.09 21 12.5 21 8.36 16.96 2 11.5 2z",
  "Health & Pharmacy":    "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 10h-4v4h-2v-4H7v-2h4V7h2v4h4v2z",
  "Photography":          "M9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.65 0-3 1.35-3 3s1.35 3 3 3 3-1.35 3-3-1.35-3-3-3z",
  "Coworking":            "M20 6h-1V4c0-1.1-.9-2-2-2H3c-1.1 0-2 .9-2 2v11c0 1.1.9 2 2 2h1v2c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-9 11H3V4h14v2h-5c-1.1 0-2 .9-2 2v9zm9 2H7v-2h3c.55 0 1-.45 1-1V8h9v11z",
};

const LABEL_ICON_GENERIC = "M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z";

const SecondaryLabelIcon = ({ name }) => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="#C9A96A" aria-hidden="true" style={{ flexShrink: 0 }}>
    <path d={LABEL_ICON_PATHS[name] ?? LABEL_ICON_GENERIC} />
  </svg>
);

const LocationCard = ({ location, onNavigate }) => {
  const { locale } = useLocale();
  const { data: me } = useMe();
  const isLoggedIn = !!me;
  // useCustomerPass() only resolves a secure_token reference — the actual Active/Expired/
  // Invalid status has to be looked up via that token, same as MyPass.js does it.
  // The token itself stays valid on the backend independent of the session, so the lookup
  // must be gated on isLoggedIn — otherwise a leftover token keeps "active pass" true post-logout.
  const { data: customerPassData } = useCustomerPass({ enabled: isLoggedIn });
  const passToken = isLoggedIn ? (customerPassData?.secure_token || safeGet(PASS_TOKEN_KEY)) : null;
  const { data: passData } = usePassByToken(passToken);
  const hasActivePass = isLoggedIn && passData?.status === "Active";
  const { open: openAuthModal } = useAuthModal();
  const [activeIdx, setActiveIdx] = useState(0);

  const ui = CARD_UI[locale] ?? CARD_UI.en;

  // Benefit visibility: 'public' (default) | 'login_required' | 'pass_required'.
  // Admin can only ever tighten this per-benefit — it can't grant more than the user's
  // actual state (visitor / logged-in / active pass) already allows.
  const isDealLocked = (deal) => {
    const visibility = deal.visibility || "public";
    if (visibility === "login_required" && !isLoggedIn) return true;
    if (visibility === "pass_required" && !hasActivePass) return true;
    return false;
  };

  const deals = location.deals ?? [];
  const rewards =
    deals.length > 0
      ? deals.map((d, i) => {
          const locked = isDealLocked(d);
          const labels = LOCKED_LABEL[locale] ?? LOCKED_LABEL.en;
          return {
            reward: locked ? labels[(d.visibility === "pass_required") ? "pass" : "login"] : d.title,
            rewardIcon: REWARD_ICONS[i % REWARD_ICONS.length],
            locked,
          };
        })
      : [{ reward: "Member benefits available", rewardIcon: REWARD_ICONS[0], locked: false }];

  const img = location.images?.[0] || "/images/10.png";
  const fullAddress = [location.address, location.city].filter(Boolean).join(", ");
  const address = fullAddress.length > 30 ? fullAddress.slice(0, 30).trimEnd() + "…" : fullAddress;
  const mapsUrl = googleMapsUrl(location);

  // Order/Book direct channels: only ever considered "active" when the location + vendor
  // are live and admin has both toggled the channel on and configured a link for it.
  const channelActive = (channel) => {
    if (location.active === false || location.vendor_active === false) return false;
    if (channel === "order") return !!location.order_active && !!location.order_link;
    if (channel === "book") return !!location.book_active && !!location.book_link;
    return false;
  };
  const showDirectRow = isLoggedIn && (channelActive("order") || channelActive("book"));
  const hasVisiblePhysicalBenefit = deals.some((d) => (d.action_type || "scan") === "scan" && !isDealLocked(d));

  const openLink = (e, url) => {
    e.stopPropagation();
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleCardClick = () => {
    if (!isLoggedIn) { openAuthModal("login"); return; }
    onNavigate("location-details", null, location);
  };

  const handleMainCta = (e) => {
    e.stopPropagation();
    if (!isLoggedIn) { openAuthModal("login"); return; }
    if (hasActivePass) {
      if (hasVisiblePhysicalBenefit && location.scan_token) {
        onNavigate("qr-scanner");
        return;
      }
      onNavigate("location-details", null, location);
      return;
    }
    onNavigate("passes");
  };

  const mainCtaLabel = !isLoggedIn
    ? ui.loginToView
    : hasActivePass
      ? (hasVisiblePhysicalBenefit ? ui.scanQr : ui.exploreLocation)
      : ui.getPass;

  useEffect(() => {
    if (rewards.length <= 1) return;
    const timer = setInterval(() => setActiveIdx((i) => (i + 1) % rewards.length), 3000);
    return () => clearInterval(timer);
  }, [rewards.length]);

  return (
    <div
      className={`lc-location-card lc-location-card--clickable${!isLoggedIn ? " lc-location-card--mystery" : ""}`}
      onClick={handleCardClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleCardClick(); }}
    >
      <div className="lc-location-card-img-wrap">
        <img
          src={img}
          alt={isLoggedIn ? location.name : ""}
          className={`lc-location-card-img${!isLoggedIn ? " lc-location-card-img--blurred" : ""}`}
        />
        {!isLoggedIn && (
          <div className="lc-location-card-mystery-overlay">
            <span className="lc-location-card-mystery-lock">
              <Lock size={16} strokeWidth={2} color="#fff" />
            </span>
            <span>{ui.mysteryHint}</span>
          </div>
        )}
        <div className="lc-location-card-lc-badge">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
          </svg>
          SELECTED BY LOCALS CHOICE
        </div>
        <div className="lc-location-card-category">
          <span>{location.primary_label?.name ?? location.category}</span>
        </div>
      </div>
      <div className="lc-location-card-body">
        <div className="lc-location-card-name-row">
          <p className={`lc-location-card-name${!isLoggedIn ? " lc-location-card-name--blurred" : ""}`}>
            {location.name}
          </p>
          {isLoggedIn && location.rating != null && location.rating > 0 && (
            <div className="lc-location-card-rating">
              <span className="lc-location-card-rating-star">⭐</span>
              <span className="lc-location-card-rating-num">{Number(location.rating).toFixed(1)}</span>
              <span className="lc-location-card-rating-count">({location.rating_count ?? 0})</span>
            </div>
          )}
        </div>

        {location.city && (
          <div className="lc-location-card-area">
            <MapPin size={13} strokeWidth={2.2} />
            <span>{location.city}</span>
          </div>
        )}

        {location.description && (
          <p className="lc-location-card-teaser">{truncate(location.description, 90)}</p>
        )}

        {location.secondary_labels?.length > 0 && (
          <div className="lc-location-card-sec-labels">
            {location.secondary_labels.map((sl) => (
              <span key={sl.id} className="lc-location-card-sec-label">
                <SecondaryLabelIcon name={sl.name} />
                {sl.name}
              </span>
            ))}
          </div>
        )}

        {isLoggedIn ? (
          fullAddress && (
            <div className="lc-location-card-addr">
              <div className="lc-location-pin-icon">
                <img src="/images/location.png" alt="pin" />
              </div>
              <span title={fullAddress}>{address}</span>
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="lc-location-card-route-link"
                  onClick={(e) => e.stopPropagation()}
                >
                  {ui.route}
                </a>
              )}
            </div>
          )
        ) : (
          <div className="lc-location-card-addr-hidden">
            <div className="lc-location-pin-icon">
              <img src="/images/location.png" alt="pin" />
            </div>
            <span>{ui.addressHidden}</span>
          </div>
        )}

        {rewards.length > 0 && (
          <div className={`lc-location-deal-row${rewards[activeIdx].locked ? " lc-location-deal-row--locked" : ""}`} key={activeIdx}>
            <div className="lc-location-deal-icon-circle">
              {rewards[activeIdx].locked
                ? <Lock size={18} strokeWidth={2} color="#fff" />
                : <img src={rewards[activeIdx].rewardIcon} alt="reward" className="lc-location-deal-currency-icon" />}
            </div>
            <span className="lc-location-deal-title">{rewards[activeIdx].reward}</span>
            {!rewards[activeIdx].locked && deals[activeIdx]?.valid_days?.length > 0 && (
              <span className="lc-location-deal-days">{formatValidDays(deals[activeIdx].valid_days)}</span>
            )}
          </div>
        )}

        {showDirectRow && (
          <div className="lc-location-card-direct-row">
            {channelActive("order") && (
              <button type="button" className="lc-location-card-direct-btn" onClick={(e) => openLink(e, location.order_link)}>
                {ui.orderDirect}
              </button>
            )}
            {channelActive("book") && (
              <button type="button" className="lc-location-card-direct-btn" onClick={(e) => openLink(e, location.book_link)}>
                {ui.bookDirect}
              </button>
            )}
          </div>
        )}
      </div>
      <button className="lc-location-card-cta" onClick={handleMainCta}>
        {mainCtaLabel}
        <ChevronRight size={16} strokeWidth={2} />
      </button>
    </div>
  );
};

export default LocationCard;
