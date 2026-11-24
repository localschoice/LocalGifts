import React from "react";
import { ArrowLeft } from "lucide-react";
import { useLocale } from "../../context/LocaleContext";
import "../../styles/Onboarding.css";

const OnboardingLayout = ({
  step,
  totalSteps,
  title,
  subtitle,
  onBack,
  onSkip,
  ctaLabel = "Continue",
  onCta,
  ctaDisabled = false,
  ctaLoading = false,
  onSkipLink,
  skipLinkLabel = "Set up later",
  children,
}) => {
  const { locale, setLocale } = useLocale();

  return (
    <main className="ob-page">
      <header className="ob-sticky-head">
        <div className="ob-topbar">
          <div className="ob-brand">
            {onBack && (
              <button
                type="button"
                className="ob-back-btn"
                aria-label="Back"
                onClick={onBack}
              >
                <ArrowLeft size={20} strokeWidth={2} />
              </button>
            )}
            <img src="/logo-without-text-white-stripe.png" alt="LC" className="ob-brand-logo" />
            <div className="ob-brand-text">
              <span>LOCALS</span>
              <span>CHOICE</span>
            </div>
          </div>

          <div className="ob-topbar-actions">
            <div className="lc-lang-toggle ob-lang-toggle">
              <div
                className={locale === "en" ? "lc-lang-active" : "lc-lang-inactive"}
                onClick={() => setLocale("en")}
              >
                EN
              </div>
              <span
                className={locale === "nl" ? "lc-lang-active" : "lc-lang-inactive"}
                onClick={() => setLocale("nl")}
              >
                NL
              </span>
            </div>

            {onSkip && (
              <button type="button" className="ob-skip-btn" onClick={onSkip}>
                Skip
              </button>
            )}
          </div>
        </div>

        <div className="ob-progress">
          <div className="ob-progress-track">
            {Array.from({ length: totalSteps }, (_, i) => (
              <span
                key={i}
                className={`ob-progress-seg${i < step ? " ob-progress-seg--done" : ""}`}
              />
            ))}
          </div>
          <span className="ob-progress-label">
            Step {step} of {totalSteps}
          </span>
        </div>
      </header>

      <div className="ob-content">
        {title && <h1 className="ob-title">{title}</h1>}
        {subtitle && <p className="ob-subtitle">{subtitle}</p>}
        {children}
      </div>

      {onCta && (
        <footer className="ob-sticky-cta">
          <button
            type="button"
            className="ob-cta-btn"
            onClick={onCta}
            disabled={ctaDisabled || ctaLoading}
          >
            {ctaLoading ? "Saving…" : ctaLabel}
          </button>
          {onSkipLink && (
            <button type="button" className="ob-skip-link" onClick={onSkipLink}>
              {skipLinkLabel}
            </button>
          )}
        </footer>
      )}
    </main>
  );
};

export default OnboardingLayout;
