import React from "react";
import "../styles/MobileNavSheet.css";
import { X } from "lucide-react";
import { useLocale } from "../context/LocaleContext";
import { useAuthModal } from "../context/AuthContext";
import { useCmsPage } from "../hooks/useCms";

const scrollToId = (id) => {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
};

// Dedicated menu for the standalone Coming Soon page — a short, page-scoped
// list (Early Access / First Selection / For Businesses / Haarlem & Coast /
// What We Stand For / Log In), not the full site nav used elsewhere.
const ComingSoonMenuSheet = ({ onNavigate, onClose }) => {
  const { locale, setLocale } = useLocale();
  const { open: openAuthModal } = useAuthModal();
  const t = useCmsPage("coming_soon");

  const goToSection = (id) => {
    onClose();
    scrollToId(id);
  };

  const goToPage = (page) => {
    onClose();
    onNavigate(page);
  };

  return (
    <div className="lc-mob-nav-sheet-overlay" onClick={onClose}>
      <div className="lc-mob-nav-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="lc-mob-nav-sheet-handle" />
        <button className="lc-mob-nav-sheet-close" aria-label="Close menu" onClick={onClose}>
          <X size={20} strokeWidth={2} />
        </button>

        <nav className="lc-mob-nav-sheet-links">
          <button onClick={() => goToSection("cs-early-access")}>
            {t("menu.early_access", "Early Access")}
          </button>
          <button onClick={() => goToSection("cs-first-selection")}>
            {t("menu.first_selection", "First Selection")}
          </button>
          <button onClick={() => goToSection("cs-business")}>
            {t("menu.for_businesses", "For Businesses")}
          </button>
          <button onClick={() => goToPage("area-haarlem-coast")}>
            {t("menu.haarlem_coast", "Haarlem & Coast")}
          </button>
          <button onClick={() => goToSection("cs-stand-for")}>
            {t("menu.what_we_stand_for", "What We Stand For")}
          </button>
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

          <button
            className="lc-mob-nav-sheet-links-item"
            onClick={() => { onClose(); openAuthModal("login"); }}
          >
            {t("menu.login", "Log In")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ComingSoonMenuSheet;
