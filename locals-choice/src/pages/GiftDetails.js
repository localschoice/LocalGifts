import React, { useMemo } from "react";
import { MapPin, Gift as GiftIcon, CalendarClock, Info } from "lucide-react";
import "../styles/Gifts.css";
import GiftHeader from "../components/gifts/GiftHeader";
import Skeleton from "../components/Skeleton";
import { useGift } from "../hooks/useGifts";
import { lgCategoryLabel } from "../constants/giftCategories";
import { formatCents, lgTitle, lgDescription, lgConditions, formatDate } from "../lib/giftFormat";
import { useCmsPage } from "../hooks/useCms";

function getGiftIdFromPath() {
  const parts = window.location.pathname.split("/");
  return parts[2] || null; // /gifts/:id
}

export default function GiftDetails() {
  const t = useCmsPage("lg_gift_detail");
  const id = useMemo(() => getGiftIdFromPath(), []);
  const { data: gift, isLoading, isError } = useGift(id);

  if (isLoading) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <GiftHeader back="/gifts" />
          <main style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div className="lg-detail-img lc-skeleton" />
            <div className="lg-detail-body">
              <div>
                <Skeleton h={20} w={110} r={999} style={{ marginBottom: 10 }} />
                <Skeleton h={22} w="70%" r={6} style={{ marginBottom: 8 }} />
                <Skeleton h={14} w="45%" r={6} />
              </div>
              <Skeleton h={64} r={14} />
              <Skeleton h={14} w="100%" r={6} />
              <Skeleton h={14} w="85%" r={6} />
              <Skeleton h={110} r={14} />
            </div>
          </main>
          <div className="lg-sticky-cta">
            <div className="lg-sticky-cta-inner">
              <Skeleton h={48} r={999} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isError || !gift) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <GiftHeader back="/gifts" />
          <div className="lg-empty">
            <span className="lg-empty-icon">
              <GiftIcon size={24} strokeWidth={1.25} />
            </span>
            <h2>{t("unavailable_title", "This gift is no longer available")}</h2>
            <p>{t("unavailable_sub", "It may be sold out, expired, or unpublished.")}</p>
            <a href="/gifts" className="lg-btn lg-btn--outline">
              {t("back_cta", "Back to Discover")}
            </a>
          </div>
        </div>
      </div>
    );
  }

  const image = gift.image_url || gift.location?.images?.[0] || null;
  const soldOut = gift.quantity_limit != null && gift.quantity_sold >= gift.quantity_limit;

  return (
    <div className="lg-page">
      <div className="lg-wrap">
        <GiftHeader back="/gifts" title={gift.location?.name} />

        <main style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div className="lg-detail-img">
            {image ? (
              <img src={image} alt={lgTitle(gift)} />
            ) : (
              <div className="lg-detail-img-fallback">
                <GiftIcon size={40} strokeWidth={1.25} />
              </div>
            )}
          </div>

          <div className="lg-detail-body">
            <div>
              <span className="lg-detail-badge">
                {gift.type === "offer" ? t("badge_offer", "Offer") : t("badge_value", "Value")} · {lgCategoryLabel(gift.category)}
              </span>
              <h1 className="lg-detail-title" style={{ marginTop: 8 }}>
                {lgTitle(gift)}
              </h1>
              {gift.location && (
                <a href={`/gifts/location/${gift.location.id}`} className="lg-detail-loc">
                  <MapPin size={13} />
                  {gift.location.name}
                  {gift.location.city?.name ? `, ${gift.location.city.name}` : ""}
                </a>
              )}
            </div>

            <div className="lg-price-block lg-panel">
              <span className="lg-price-main">{formatCents(gift.price_cents)}</span>
              {gift.type === "value" && gift.value_cents && (
                <span className="lg-price-sub">
                  {t("value_worth", "worth")} {formatCents(gift.value_cents)}
                </span>
              )}
            </div>

            {lgDescription(gift) && <p className="lg-detail-desc">{lgDescription(gift)}</p>}

            <div className="lg-panel">
              {gift.validity_days && (
                <div className="lg-info-row">
                  <CalendarClock size={16} />
                  <span>
                    {t("valid_for", "Valid for")} {gift.validity_days} {t("valid_days", "days after receipt")}
                  </span>
                </div>
              )}
              {gift.end_date && (
                <div className="lg-info-row">
                  <CalendarClock size={16} />
                  <span>
                    {t("on_sale_until", "On sale until")} {formatDate(gift.end_date)}
                  </span>
                </div>
              )}
              {lgConditions(gift) && (
                <div className="lg-info-row">
                  <Info size={16} />
                  <span>{lgConditions(gift)}</span>
                </div>
              )}
            </div>
          </div>
        </main>

        <div className="lg-sticky-cta">
          <div className="lg-sticky-cta-inner">
            <a
              href={soldOut ? undefined : `/gifts/checkout/${gift.id}`}
              className="lg-btn lg-btn--primary lg-btn--lg"
              aria-disabled={soldOut}
              onClick={(e) => soldOut && e.preventDefault()}
              style={soldOut ? { opacity: 0.5, pointerEvents: "none" } : undefined}
            >
              {soldOut ? t("sold_out", "Sold out") : `${t("give_cta", "Give this Gift")} · ${formatCents(gift.price_cents)}`}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
