"use client";

import { useEffect, useState } from "react";

const RIBBON_LABEL = {
  "Direct Benefit": "Direct",
  "Loyalty Reward": "Loyalty",
  "Spend & Unlock": "Unlock",
  // legacy values
  "Instant Reward":    "Instant",
  "Loyalty Privilege": "Loyalty",
  "Unlock Reward":     "Unlock",
  "INSTANT":           "Instant",
  "LOYALTY":           "Loyalty",
  "UNLOCK":            "Unlock",
};

function formatTierBig(tier) {
  if (!tier) return "";
  if (tier.benefit_value != null && tier.benefit_value !== "") {
    return tier.benefit_type === "percent"
      ? `${tier.benefit_value}%`
      : `€${tier.benefit_value}`;
  }
  return tier.label || "";
}

function formatTierCond(tier) {
  if (!tier) return "";
  const amount = tier.amount != null && tier.amount !== "" ? `Spend €${tier.amount}` : null;
  const label = tier.label && tier.benefit_value != null && tier.benefit_value !== "" ? tier.label : null;
  return [amount, label].filter(Boolean).join(" · ");
}

export default function DealPreviewCard({ dealType, big, sub, cond, validTime, access, tiers }) {
  const ribbon = RIBBON_LABEL[dealType] ?? dealType ?? null;

  const validTiers = Array.isArray(tiers)
    ? tiers.filter((t) => t.amount !== "" || t.benefit_value !== "" || t.label)
    : [];

  const showSlideshow = validTiers.length > 0;

  const [activeIdx, setActiveIdx] = useState(0);
  const [visible, setVisible] = useState(true);

  // Reset index when tiers change length
  useEffect(() => {
    setActiveIdx(0);
    setVisible(true);
  }, [validTiers.length]);

  // Auto-advance slideshow
  useEffect(() => {
    if (!showSlideshow || validTiers.length <= 1) return;

    const interval = setInterval(() => {
      setVisible(false);
      setTimeout(() => {
        setActiveIdx((prev) => (prev + 1) % validTiers.length);
        setVisible(true);
      }, 300);
    }, 2200);

    return () => clearInterval(interval);
  }, [showSlideshow, validTiers.length]);

  const activeTier = validTiers[activeIdx];
  const displayBig = showSlideshow ? formatTierBig(activeTier) : big;
  const displayCond = showSlideshow
    ? [formatTierCond(activeTier), cond].filter(Boolean).join(" · ")
    : cond;

  return (
    <article style={{
      position: "relative",
      overflow: "hidden",
      background: "#f4ede4",
      borderRadius: "28px",
      padding: "38px 30px 26px",
      border: "1px solid rgba(255,255,255,.55)",
      boxShadow: "0 1px 2px rgba(33,29,24,.04), 0 18px 40px -22px rgba(33,29,24,.30)",
      textAlign: "center",
      display: "flex",
      flexDirection: "column",
      fontFamily: 'var(--font-sans)',
    }}>
      {ribbon && (
        <span style={{
          position: "absolute",
          top: 20,
          left: -38,
          width: 150,
          transform: "rotate(-45deg)",
          background: "#f6e4d2",
          color: "#c0794a",
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: ".12em",
          textTransform: "uppercase",
          textAlign: "center",
          padding: "6px 0",
        }}>
          {ribbon}
        </span>
      )}

      {/* Tier dots */}
      {showSlideshow && validTiers.length > 1 && (
        <div style={{
          position: "absolute",
          top: 14,
          right: 16,
          display: "flex",
          gap: 5,
        }}>
          {validTiers.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => { setVisible(false); setTimeout(() => { setActiveIdx(i); setVisible(true); }, 300); }}
              style={{
                width: i === activeIdx ? 16 : 6,
                height: 6,
                borderRadius: 3,
                border: "none",
                cursor: "pointer",
                padding: 0,
                background: i === activeIdx ? "#c0794a" : "rgba(192,121,74,.3)",
                transition: "width 0.3s ease, background 0.3s ease",
              }}
            />
          ))}
        </div>
      )}

      <div style={{
        fontWeight: 800,
        letterSpacing: "-.03em",
        fontSize: "clamp(48px, 6vw, 66px)",
        lineHeight: 1,
        background: "linear-gradient(150deg, #211d18, #948a7d)",
        WebkitBackgroundClip: "text",
        backgroundClip: "text",
        color: "transparent",
        marginTop: 6,
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(-6px)",
        transition: "opacity 0.3s ease, transform 0.3s ease",
      }}>
        {displayBig || <span style={{ color: "#948a7d", opacity: 0.4 }}>—</span>}
      </div>

      {showSlideshow && validTiers.length > 1 && (
        <div style={{
          fontSize: 11,
          fontWeight: 600,
          color: "#c0794a",
          letterSpacing: ".08em",
          textTransform: "uppercase",
          marginTop: 4,
          opacity: visible ? 1 : 0,
          transition: "opacity 0.3s ease",
        }}>
          Tier {activeIdx + 1} of {validTiers.length}
        </div>
      )}

      <div style={{
        fontWeight: 700,
        fontSize: 17,
        color: "#3a342c",
        marginTop: 6,
      }}>
        {sub || <span style={{ opacity: 0.3 }}>Deal title</span>}
      </div>

      {displayCond && (
        <p style={{
          color: "#948a7d",
          fontSize: 14,
          marginTop: 16,
          lineHeight: 1.55,
          opacity: visible ? 1 : 0,
          transition: "opacity 0.3s ease",
        }}>
          {displayCond}
        </p>
      )}

      {validTime && (
        <p style={{
          color: "#c0794a",
          fontSize: 13,
          fontWeight: 600,
          marginTop: displayCond ? 6 : 16,
          lineHeight: 1.4,
        }}>
          Valid {validTime}
        </p>
      )}

      <hr style={{
        border: 0,
        borderTop: "2px dashed rgba(33,29,24,.14)",
        margin: "24px -6px 0",
      }} />

      <span style={{
        marginTop: 20,
        color: "#c0794a",
        fontWeight: 700,
        fontSize: 15,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
      }}>
        {access || <span style={{ opacity: 0.25, fontWeight: 400, fontSize: 13 }}>—</span>}
      </span>
    </article>
  );
}
