import React, { useMemo, useState } from "react";
import { Gift as GiftIcon, MapPin, Share2, Check, Sparkles } from "lucide-react";
import "../styles/Gifts.css";
import GiftHeader from "../components/gifts/GiftHeader";
import Skeleton from "../components/Skeleton";
import { useGiftReveal } from "../hooks/useGifts";
import { formatCents, formatDate, lgTitle, lgDescription, lgConditions } from "../lib/giftFormat";
import { useCmsPage } from "../hooks/useCms";

function getTokenFromPath() {
  const parts = window.location.pathname.split("/");
  return parts[3] || null; // /gifts/reveal/:token
}

const STATUS_COPY = {
  redeemed: { key: "used", tone: "muted" },
  expired: { key: "expired", tone: "destructive" },
  refunded: { key: "no_longer_valid", tone: "destructive" },
};

export default function GiftReveal() {
  const t = useCmsPage("lg_reveal");
  const token = useMemo(() => getTokenFromPath(), []);
  const { data: reveal, isLoading, isError } = useGiftReveal(token);
  const [opened, setOpened] = useState(false);

  if (isLoading) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <div className="lg-reveal-teaser">
            <Skeleton h={80} w={80} r={999} />
            <div style={{ width: "100%", maxWidth: 260 }}>
              <Skeleton h={20} w="90%" r={6} style={{ margin: "0 auto 10px" }} />
              <Skeleton h={14} w="70%" r={6} style={{ margin: "0 auto" }} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isError || !reveal) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <div className="lg-empty">
            <span className="lg-empty-icon">
              <GiftIcon size={24} strokeWidth={1.25} />
            </span>
            <h2>{t("unavailable_title", "This gift isn't available")}</h2>
            <p>{t("unavailable_sub", "The link is unknown, or the gift hasn't been delivered yet, has expired, or was revoked.")}</p>
          </div>
        </div>
      </div>
    );
  }

  // Deliberate reveal moment (brief §5): don't dump the contents instantly.
  if (!opened) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <div className="lg-reveal-teaser">
            <span className="lg-reveal-teaser-icon">
              <GiftIcon size={36} strokeWidth={1.25} />
            </span>
            <div>
              <h1>{t("teaser_title", "A gift is waiting for you")}</h1>
              <p>
                {t("teaser_sub_prefix", "A surprise from")} {reveal.sender_name || t("teaser_someone", "someone")}{" "}
                {t("teaser_sub_suffix", "who was thinking of you.")}
              </p>
            </div>
            <button
              type="button"
              className="lg-btn lg-btn--primary lg-btn--lg"
              style={{ maxWidth: 280 }}
              onClick={() => setOpened(true)}
            >
              <Sparkles size={16} /> {t("open_cta", "Open your gift")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const badge = STATUS_COPY[reveal.status];
  const isValue = reveal.type === "value";

  return (
    <div className="lg-page">
      <div className="lg-wrap">
        <GiftHeader title={reveal.location?.name} />

        <main className="lg-main">
          {reveal.recipient_name && (
            <p className="lg-reveal-recipient">
              {t("for_label", "For")} <strong>{reveal.recipient_name}</strong>
            </p>
          )}

          <div className="lg-reveal-card">
            <div className="lg-detail-img" style={{ aspectRatio: "16/9" }}>
              {reveal.location?.images?.[0] ? (
                <img src={reveal.location.images[0]} alt="" />
              ) : (
                <div className="lg-detail-img-fallback">
                  <GiftIcon size={32} strokeWidth={1.25} />
                </div>
              )}
              {badge && (
                <span className={`lg-reveal-status-badge lg-reveal-status-badge--${badge.tone}`}>
                  {t(`status_${badge.key}`, badge.key.replace(/_/g, " "))}
                </span>
              )}
            </div>

            <div className="lg-reveal-card-body">
              <div>
                <h1 style={{ fontSize: 17, fontWeight: 600 }}>{lgTitle(reveal.gift)}</h1>
                {reveal.location && (
                  <a href={`/gifts/location/${reveal.location.id}`} className="lg-detail-loc" style={{ marginTop: 4 }}>
                    <MapPin size={12} />
                    {reveal.location.name}
                    {reveal.location.city?.name ? `, ${reveal.location.city.name}` : ""}
                  </a>
                )}
              </div>

              {reveal.personal_message && (
                <blockquote className="lg-reveal-message">“{reveal.personal_message}”</blockquote>
              )}

              <div className="lg-balance-block">
                {isValue ? (
                  <>
                    <p className="lg-balance-label">{t("balance_label", "Available balance")}</p>
                    <p className="lg-balance-value">{formatCents(reveal.balance_cents)}</p>
                    {reveal.balance_cents !== reveal.value_cents && (
                      <p className="lg-balance-sub">
                        {t("of_label", "of")} {formatCents(reveal.value_cents)}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="lg-balance-label">{t("offer_label", "Offer")}</p>
                    <p className="lg-balance-value" style={{ fontSize: 18 }}>
                      {lgTitle(reveal.gift)}
                    </p>
                  </>
                )}
              </div>

              {lgDescription(reveal.gift) && <p className="lg-detail-desc">{lgDescription(reveal.gift)}</p>}
              {lgConditions(reveal.gift) && (
                <p style={{ fontSize: 12, color: "var(--lg-text-muted)" }}>{lgConditions(reveal.gift)}</p>
              )}

              {reveal.status === "delivery_failed" ? null : reveal.status === "redeemed" ? (
                <p className="lg-used-banner">
                  <Check size={14} /> {t("fully_used", "This gift has been fully used")}
                </p>
              ) : (
                <>
                  <p className="lg-qr-hint">{t("qr_hint", "Show this QR code at the register to use it")}</p>
                  <div className="lg-qr-block">
                    <img src={reveal.qr_code_base64} alt="QR code for this gift" />
                  </div>
                </>
              )}

              {reveal.expires_at && (
                <p style={{ textAlign: "center", fontSize: 12, color: "var(--lg-text-muted)" }}>
                  {t("valid_until", "Valid until")} {formatDate(reveal.expires_at)}
                </p>
              )}
            </div>
          </div>

          {typeof navigator !== "undefined" && (
            <button
              type="button"
              className="lg-btn lg-btn--outline"
              onClick={async () => {
                const shareData = { title: "Localgifts", text: "Check out my gift", url: window.location.href };
                if (navigator.share) {
                  try {
                    await navigator.share(shareData);
                  } catch {
                    /* user cancelled — ignore */
                  }
                } else {
                  await navigator.clipboard?.writeText(window.location.href);
                }
              }}
            >
              <Share2 size={15} /> {t("share_cta", "Share gift")}
            </button>
          )}
        </main>
      </div>
    </div>
  );
}
