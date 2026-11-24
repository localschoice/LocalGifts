import React from "react";
import "../styles/MobileNavSheet.css";
import { X } from "lucide-react";
import { useLocale } from "../context/LocaleContext";
import { useAuthModal } from "../context/AuthContext";
import { useMe, useLogout } from "../hooks/useAuth";
import { useCmsPage } from "../hooks/useCms";
import { NAV } from "../constants/nav";
import { PROTECTED_PAGES } from "../constants/protectedPages";

// Shared full-menu sheet, opened from BottomNav's "More" tab on every mobile
// page — the single site-wide entry point to links that don't fit the tab bar.
const MobileNavSheet = ({ currentPage, onNavigate, onClose }) => {
  const { locale, setLocale } = useLocale();
  const { open: openAuthModal } = useAuthModal();
  const { data: user } = useMe();
  const { mutate: logout, isPending: isLoggingOut } = useLogout();
  const t = useCmsPage("global");
  const nav = NAV[locale] ?? NAV.en;

  const go = (page) => {
    onClose();
    onNavigate(page);
  };

  const handleLogout = () => {
    logout(undefined, {
      onSettled: () => {
        if (PROTECTED_PAGES.includes(currentPage)) onNavigate("home");
      },
    });
    onClose();
  };

  return (
    <div className="lc-mob-nav-sheet-overlay" onClick={onClose}>
      <div className="lc-mob-nav-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="lc-mob-nav-sheet-handle" />
        <button className="lc-mob-nav-sheet-close" aria-label="Close menu" onClick={onClose}>
          <X size={20} strokeWidth={2} />
        </button>

        <nav className="lc-mob-nav-sheet-links">
          <button onClick={() => go("how-it-works")}>{nav.howItWorks}</button>
          {!user && <button onClick={() => go("passes")}>{nav.membership}</button>}
          <button onClick={() => go("for-business")}>{nav.forPartners}</button>
          {/* Localgifts (/gifts) lives outside the SPA's page router (its own
              standalone dark brand) — a real full-navigation link, not go(). */}
          <button onClick={() => { onClose(); window.location.href = "/gifts"; }}>{nav.gifts}</button>
          <button onClick={() => go("about")}>{nav.about}</button>
          <button onClick={() => go("faq")}>{nav.helpSupport}</button>
        </nav>

        <div className="lc-mob-nav-sheet-divider" />

        <div className="lc-mob-nav-sheet-actions">
          <div className="lc-mob-nav-sheet-lang lc-lang-toggle">
            <span
              className={locale === "en" ? "lc-lang-active" : "lc-lang-inactive"}
              onClick={() => setLocale("en")}
            >
              EN
            </span>
            <span
              className={locale === "nl" ? "lc-lang-active" : "lc-lang-inactive"}
              onClick={() => setLocale("nl")}
            >
              NL
            </span>
          </div>

          <button className="lc-mob-nav-sheet-cta" onClick={() => go("passes")}>
            {t("nav.cta_label", "Get Your Pass")}
          </button>

          {user ? (
            <>
              <button className="lc-mob-nav-sheet-links-item" onClick={() => go("dashboard")}>
                {nav.dashboard}
              </button>
              <button
                className="lc-mob-nav-sheet-links-item"
                onClick={handleLogout}
                disabled={isLoggingOut}
              >
                {isLoggingOut ? nav.loggingOut : nav.logout}
              </button>
            </>
          ) : (
            <button
              className="lc-mob-nav-sheet-links-item"
              onClick={() => { onClose(); openAuthModal("login"); }}
            >
              {nav.login}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default MobileNavSheet;
