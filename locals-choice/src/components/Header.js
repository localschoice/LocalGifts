import React, { useEffect, useRef } from "react";
import { Activity, ShoppingCart, Sun, Moon, Menu } from "lucide-react";
import "../styles/Header.css";
import { useLocale } from "../context/LocaleContext";
import { useTheme } from "../context/ThemeContext";
import { useAuthModal } from "../context/AuthContext";
import { useLocationContext } from "../context/LocationContext";
import { useMe, useLogout } from "../hooks/useAuth";
import { useUnreadActivityCount } from "../hooks/useActivities";
import { useAllCarts } from "../hooks/useCart";
import { useCmsPage } from "../hooks/useCms";
import { NAV } from "../constants/nav";
import { PROTECTED_PAGES } from "../constants/protectedPages";
import UnreadBadge from "./UnreadBadge";
import ComingSoonMenuSheet from "./ComingSoonMenuSheet";
import MobileNavSheet from "./MobileNavSheet";
import LocationContextBar from "./LocationContextBar";

// Module A (docs/PLAN_client_5_priorities.md) — pages where the location
// selector is actually meaningful (browsing/discovery surfaces). Everywhere
// else (account/settings pages, checkout flow, location/benefit detail,
// legal/standalone pages, etc.) it's hidden rather than shown read-only —
// those pages either have their own, more specific location context already
// (e.g. a single location's own address on location-details) or no use for
// one at all. Allowlist rather than a "hide on these" denylist so a newly
// added page defaults to hidden until deliberately opted in.
const LOCATION_BAR_PAGES = ["home", "dashboard", "locations", "area-haarlem-coast"];

const ThemeToggle = ({ className }) => {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      className={`lc-theme-toggle${className ? ` ${className}` : ""}`}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggleTheme}
    >
      {theme === "dark" ? <Sun size={18} strokeWidth={2} /> : <Moon size={18} strokeWidth={2} />}
    </button>
  );
};

// Sits beside the theme toggle for every logged-in customer — badge is the total
// item count across every open cart (any location), same as the Foodpanda-style
// "your open carts" list this opens into. Reads the same query key that list and
// every add/remove/qty mutation write to, so it stays live without extra plumbing.
const CartButton = ({ isLoggedIn, onNavigate, className, iconSize = 18, iconColor }) => {
  const { locale } = useLocale();
  const { data } = useAllCarts(locale, isLoggedIn);
  if (!isLoggedIn) return null;
  return (
    <button
      type="button"
      className={`lc-header-cart-btn${className ? ` ${className}` : ""}`}
      aria-label="Cart"
      onClick={() => onNavigate("all-carts")}
    >
      <ShoppingCart size={iconSize} strokeWidth={1.8} color={iconColor} />
      <UnreadBadge count={data?.total_item_count ?? 0} className="lc-header-cart-badge" />
    </button>
  );
};

const Header = ({ currentPage, onNavigate }) => {
  const { locale, setLocale } = useLocale();
  const { open: openAuthModal } = useAuthModal();
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [mobMenuOpen, setMobMenuOpen] = React.useState(false);
  const [navSheetOpen, setNavSheetOpen] = React.useState(false);
  const isComingSoon = currentPage === "coming-soon";
  const profileRef = useRef(null);
  const moreRef = useRef(null);
  const moreCloseTimer = useRef(null);

  const loc = useLocationContext();
  const showLocationBar = !isComingSoon && LOCATION_BAR_PAGES.includes(currentPage);
  // Selecting the (only) live Area just confirms the selection in place — the
  // bar is now a single, persistent instance shared across every page rather
  // than one Home used to navigate away with, so it shouldn't force a page
  // change. A comingSoon Area still routes to the waitlist page, same as
  // before.
  const handleSelectArea = (area) => {
    if (area.comingSoon) { onNavigate("coming-soon"); return; }
    loc.selectArea(area);
  };
  const tCtx = useCmsPage("homepage");

  const openMore = () => {
    clearTimeout(moreCloseTimer.current);
    setMoreOpen(true);
  };
  const closeMoreDelayed = () => {
    clearTimeout(moreCloseTimer.current);
    moreCloseTimer.current = setTimeout(() => setMoreOpen(false), 180);
  };

  const t = useCmsPage("global");
  const nav = NAV[locale] ?? NAV.en;
  const { data: user } = useMe();
  const { mutate: logout, isPending: isLoggingOut } = useLogout();
  const { data: unreadCount = 0 } = useUnreadActivityCount();

  useEffect(() => {
    if (!profileOpen) return;
    const handler = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target))
        setProfileOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [profileOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    const handler = (e) => {
      if (moreRef.current && !moreRef.current.contains(e.target))
        setMoreOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [moreOpen]);

  useEffect(() => () => clearTimeout(moreCloseTimer.current), []);

  const handleLogout = () => {
    setProfileOpen(false);
    logout(undefined, {
      onSettled: () => {
        if (PROTECTED_PAGES.includes(currentPage)) onNavigate('home');
      },
    });
  };
  const initial = user?.name?.charAt(0).toUpperCase() || null;

  return (
    <header
      className={`lc-header${(currentPage === "membership" || currentPage === "location-details") ? " lc-header--hide-mob" : ""}`}
    >
      <div className="lc-header-inner">
        {/* ── Mobile-only bar — minimal everywhere, full menu lives in BottomNav's "More" tab ── */}
        <div className="lc-header-mob">
          <div className="lc-header-mob-home-layout">
            <div
              className="lc-header-mob-brand"
              onClick={() => onNavigate("home")}
            >
              <img src="/logo-without-text-white-stripe.png" alt="LC" className="lc-header-mob-logo-img" />
              <div className="lc-header-mob-brand-text">
                <span>LOCALS</span>
                <span>CHOICE</span>
              </div>
            </div>
            <div className="lc-header-mob-actions">
              {isComingSoon ? (
                <button
                  className="lc-header-mob-menu-btn"
                  aria-label="Menu"
                  onClick={() => setMobMenuOpen(true)}
                >
                  <Menu size={22} strokeWidth={1.75} />
                </button>
              ) : (
                <>
                  {showLocationBar && (
                    <LocationContextBar
                      compact
                      displayAreas={loc.displayAreas}
                      activeArea={loc.activeArea}
                      onSelectArea={handleSelectArea}
                      cities={loc.cities}
                      activeCity={loc.activeCity}
                      onSelectCity={loc.selectCity}
                      useNearest={loc.useNearest}
                      locatingUser={loc.locatingUser}
                      locationError={loc.locationError}
                      onToggleNearest={loc.toggleNearest}
                      delivery={loc.delivery}
                      locale={locale}
                      t={tCtx}
                      allCitiesLabel={tCtx("search.all_cities_label", "All cities")}
                    />
                  )}
                  <ThemeToggle className="lc-header-mob-theme-toggle" />
                  <CartButton
                    isLoggedIn={!!user}
                    onNavigate={onNavigate}
                    className="lc-header-mob-cart-btn"
                    iconSize={20}
                    iconColor="var(--lc-dark-text-primary)"
                  />
                  {user && (
                    <button
                      className="lc-header-mob-bell"
                      aria-label="Activity"
                      onClick={() => onNavigate("activity")}
                    >
                      <Activity size={22} strokeWidth={1.5} color="var(--lc-dark-text-primary)" />
                      <UnreadBadge count={unreadCount} />
                    </button>
                  )}
                  {user ? (
                    <button
                      className="lc-header-mob-profile"
                      onClick={() => onNavigate("dashboard")}
                      aria-label="Dashboard"
                    >
                      {user.profile_image_url ? (
                        <img src={user.profile_image_url} alt="Profile" />
                      ) : (
                        <span className="lc-header-mob-profile-initial">{initial}</span>
                      )}
                    </button>
                  ) : (
                    <button
                      className="lc-header-mob-login-btn"
                      onClick={() => openAuthModal("login")}
                    >
                      Login
                    </button>
                  )}
                  <button
                    className="lc-header-mob-menu-btn"
                    aria-label="Menu"
                    onClick={() => setNavSheetOpen(true)}
                  >
                    <Menu size={22} strokeWidth={1.75} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        {isComingSoon && mobMenuOpen && (
          <ComingSoonMenuSheet
            onNavigate={onNavigate}
            onClose={() => setMobMenuOpen(false)}
          />
        )}
        {!isComingSoon && navSheetOpen && (
          <MobileNavSheet
            currentPage={currentPage}
            onNavigate={onNavigate}
            onClose={() => setNavSheetOpen(false)}
          />
        )}
        {/* Logo + primary nav grouped together on the left — kept as one flex
            item so .lc-header-inner's space-between only splits two groups
            (this one and .lc-header-actions), instead of spreading three
            items apart with a dead gap in the middle. */}
        <div className="lc-header-left">
          <div
            className="lc-header-logo"
            onClick={() => onNavigate("home")}
            style={{ cursor: "pointer" }}
          >
            <img
              src="/logo-without-text-white-stripe.png"
              alt={t("nav.logo_alt", "Locals Choice")}
            />
          </div>

          <nav className="lc-header-nav">
            <a
              href="/locations"
              onClick={(e) => { e.preventDefault(); onNavigate("locations"); }}
            >
              {nav.discover}
            </a>
            <a
              href="/how-it-works"
              onClick={(e) => { e.preventDefault(); onNavigate("how-it-works"); }}
            >
              {nav.howItWorks}
            </a>
            {!user && (
              <a
                href="/passes"
                onClick={(e) => { e.preventDefault(); onNavigate("passes"); }}
              >
                {nav.membership}
              </a>
            )}
            <div
              className="lc-nav-dropdown-wrap"
              ref={moreRef}
              onMouseEnter={openMore}
              onMouseLeave={closeMoreDelayed}
            >
              <button
                type="button"
                className="lc-nav-dropdown-trigger"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((o) => !o)}
              >
                {nav.more}
                <img
                  src="/images/chevron-down.png"
                  alt=""
                  aria-hidden="true"
                  className={`lc-nav-more-chevron${moreOpen ? " lc-nav-more-chevron--open" : ""}`}
                />
              </button>
              <div className={`lc-nav-dropdown${moreOpen ? " lc-nav-dropdown--open" : ""}`}>
                <button
                  type="button"
                  className="lc-nav-dropdown-item"
                  onClick={() => { setMoreOpen(false); onNavigate("for-business"); }}
                >
                  {nav.forPartners}
                </button>
                <button
                  type="button"
                  className="lc-nav-dropdown-item"
                  onClick={() => { setMoreOpen(false); onNavigate("about"); }}
                >
                  {nav.about}
                </button>
                <button
                  type="button"
                  className="lc-nav-dropdown-item"
                  onClick={() => { setMoreOpen(false); onNavigate("faq"); }}
                >
                  {nav.helpSupport}
                </button>
              </div>
            </div>
          </nav>
        </div>

        <div className="lc-header-actions">
          {/* Grouped with the rest of the right-hand actions (not a separate
              space-between slot) so it reads as one cluster instead of sitting
              alone in the middle of the bar. */}
          {showLocationBar && (
            <div className="lc-header-location-slot">
              <LocationContextBar
                displayAreas={loc.displayAreas}
                activeArea={loc.activeArea}
                onSelectArea={handleSelectArea}
                cities={loc.cities}
                activeCity={loc.activeCity}
                onSelectCity={loc.selectCity}
                useNearest={loc.useNearest}
                locatingUser={loc.locatingUser}
                locationError={loc.locationError}
                onToggleNearest={loc.toggleNearest}
                delivery={loc.delivery}
                locale={locale}
                t={tCtx}
                allCitiesLabel={tCtx("search.all_cities_label", "All cities")}
              />
            </div>
          )}

          {/* Single compact control instead of the old two-box EN/NL pill — shows the
              CURRENT language and switches to the other one on click, same toggle
              behavior with half the width. */}
          <button
            type="button"
            className="lc-lang-toggle-compact"
            onClick={() => setLocale(locale === "en" ? "nl" : "en")}
            aria-label={locale === "en" ? "Switch language to Dutch" : "Switch language to English"}
          >
            {locale.toUpperCase()}
          </button>

          {!isComingSoon && <ThemeToggle />}
          {!isComingSoon && <CartButton isLoggedIn={!!user} onNavigate={onNavigate} />}

          <button
            className="lc-header-cta"
            onClick={() => onNavigate("passes")}
          >
            {t("nav.cta_label", "Get Your Pass")}
          </button>

          {user ? (
            <div className="lc-header-profile" ref={profileRef}>
              <button
                className="lc-header-avatar-btn"
                onClick={() => onNavigate("dashboard")}
                aria-label="Dashboard"
              >
                <span className="lc-header-avatar-wrap">
                  {initial ? (
                    <div className="lc-header-avatar-initial">{initial}</div>
                  ) : (
                    <img
                      src="/images/profile-avatar.png"
                      alt="profile"
                      className="lc-header-avatar"
                    />
                  )}
                  <UnreadBadge count={unreadCount} />
                </span>
              </button>
              <button
                className="lc-header-profile-btn"
                onClick={() => setProfileOpen((o) => !o)}
                aria-label="Profile menu"
                aria-expanded={profileOpen}
              >
                <img
                  src="/images/chevron-down.png"
                  alt=""
                  className="lc-header-chevron"
                />
              </button>

              {profileOpen && (
                <div className="lc-header-dropdown">
                  <div className="lc-header-dropdown-greeting">
                    <span className="lc-header-dropdown-name">
                      Hi, {user.name ? user.name.split(" ")[0] : user.email}
                    </span>
                    <span className="lc-header-dropdown-email">
                      {user.email}
                    </span>
                  </div>
                  <div className="lc-header-dropdown-divider" />
                  <button
                    className="lc-header-dropdown-item"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate("dashboard");
                    }}
                  >
                    <img
                      src="/images/pass-menu-icon.png"
                      alt=""
                      className="lc-header-drop-icon"
                    />
                    <span>{nav.dashboard}</span>
                  </button>
                  <button
                    className="lc-header-dropdown-item"
                    onClick={handleLogout}
                    disabled={isLoggingOut}
                  >
                    <img
                      src="/images/logout-icon.png"
                      alt=""
                      className="lc-header-drop-icon"
                    />
                    <span>{isLoggingOut ? nav.loggingOut : nav.logout}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              className="lc-header-signup-btn"
              onClick={() => openAuthModal("login")}
            >
              {t("nav.signup_label", "Sign In")}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
