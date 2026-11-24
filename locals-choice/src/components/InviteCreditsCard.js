import React, { useState } from "react";
import "../styles/InviteCreditsCard.css";
import { useCmsPage } from "../hooks/useCms";

const IconUsers = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20a6 6 0 0 1 12 0" />
    <path d="M16 5.5a3 3 0 0 1 0 5.6M18 20a6 6 0 0 0-3-5.2" />
  </svg>
);
const IconCopy = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
    <rect x="9" y="9" width="12" height="12" rx="2.5" />
    <path d="M6 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V6" />
  </svg>
);
const IconCoin = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 15.5c0 1.1 1 2 2.5 2s2.5-.7 2.5-1.7c0-2.6-5-1.2-5-3.8 0-1 1-1.7 2.5-1.7s2.5.9 2.5 2" strokeLinecap="round" />
    <path d="M12 7.3v1.2M12 15.5v1.2" strokeLinecap="round" />
  </svg>
);

/**
 * Dark/gold "Geef korting. Verdien credits." card — invite code, invites/credits
 * stats, and a primary + optional secondary CTA. Shared between MyPass and
 * MyReferral so both pages render an identical invite card.
 */
const InviteCreditsCard = ({
  inviteCode,
  invitesUsed = 0,
  creditsEarned = "0.00",
  primaryLabel,
  onPrimaryClick,
  secondaryLabel,
  onSecondaryClick,
}) => {
  const t = useCmsPage("invite_credits");
  const [copied, setCopied] = useState(false);
  const resolvedPrimaryLabel = primaryLabel || t("primary_default", "Share invite");

  const handleCopy = () => {
    if (!inviteCode) return;
    navigator.clipboard.writeText(inviteCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrimary = () => {
    if (onPrimaryClick) return onPrimaryClick();
    if (navigator.share) {
      navigator.share({ text: inviteCode }).catch(() => {});
    } else {
      handleCopy();
    }
  };

  return (
    <div className="icc-card">
      <div className="icc-top">
        <span className="icc-ico"><IconUsers /></span>
        <div>
          <p className="icc-line">{t("line_1", "Give a discount. Earn credits.")}</p>
          <p className="icc-line">{t("line_2", "Help local value keep growing.")}</p>
        </div>
      </div>

      <p className="icc-label">{t("code_label", "Your invite code")}</p>
      <div className="icc-code">
        <span className="icc-code-text">{inviteCode || "—"}</span>
        <button
          type="button"
          className="icc-copy"
          onClick={handleCopy}
          aria-label="Copy invite code"
        >
          {copied ? "✓" : <IconCopy />}
        </button>
      </div>

      <div className="icc-stats">
        <span className="icc-stat">
          <IconCoin /> {invitesUsed} {t("invites_suffix", "invites used")}
        </span>
        <span className="icc-stat">
          <span className="icc-euro">€</span> {creditsEarned} {t("credits_suffix", "credits earned")}
        </span>
      </div>

      <button
        type="button"
        className="icc-btn icc-btn--primary"
        onClick={handlePrimary}
      >
        {resolvedPrimaryLabel}
      </button>
      {secondaryLabel && (
        <button
          type="button"
          className="icc-btn icc-btn--ghost"
          onClick={onSecondaryClick}
        >
          {secondaryLabel}
        </button>
      )}
    </div>
  );
};

export default InviteCreditsCard;
