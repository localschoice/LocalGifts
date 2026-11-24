import React, { useMemo } from "react";
import { MapPin, Globe, Store } from "lucide-react";
import "../styles/Gifts.css";
import GiftHeader from "../components/gifts/GiftHeader";
import GiftCard from "../components/gifts/GiftCard";
import GiftCardSkeleton from "../components/gifts/GiftCardSkeleton";
import Skeleton from "../components/Skeleton";
import { useGiftLocation } from "../hooks/useGifts";
import { lgDescription } from "../lib/giftFormat";
import { useCmsPage } from "../hooks/useCms";

function getLocationIdFromPath() {
  const parts = window.location.pathname.split("/");
  return parts[3] || null; // /gifts/location/:id
}

export default function GiftLocation() {
  const t = useCmsPage("lg_business");
  const id = useMemo(() => getLocationIdFromPath(), []);
  const { data: location, isLoading, isError } = useGiftLocation(id);

  if (isLoading) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <GiftHeader back="/gifts" />
          <main className="lg-main" style={{ paddingTop: 0 }}>
            <div
              className="lg-detail-img lc-skeleton"
              style={{ aspectRatio: "16/9", margin: "0 -16px", width: "calc(100% + 32px)" }}
            />
            <div>
              <Skeleton h={22} w="65%" r={6} style={{ marginBottom: 10 }} />
              <Skeleton h={14} w="45%" r={6} />
            </div>
            <Skeleton h={14} w="100%" r={6} />
            <div style={{ borderTop: "1px solid var(--lg-border)", paddingTop: 20 }}>
              <Skeleton h={14} w="35%" r={6} style={{ marginBottom: 12 }} />
              <div className="lg-grid">
                {Array.from({ length: 4 }).map((_, i) => (
                  <GiftCardSkeleton key={i} />
                ))}
              </div>
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (isError || !location) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <GiftHeader back="/gifts" />
          <div className="lg-empty">
            <span className="lg-empty-icon">
              <Store size={24} strokeWidth={1.25} />
            </span>
            <h2>{t("unavailable_title", "This place isn't available")}</h2>
            <a href="/gifts" className="lg-btn lg-btn--outline">
              {t("back_cta", "Back to Discover")}
            </a>
          </div>
        </div>
      </div>
    );
  }

  const image = location.images?.[0] || null;

  return (
    <div className="lg-page">
      <div className="lg-wrap">
        <GiftHeader back="/gifts" title={location.name} />

        <main className="lg-main" style={{ paddingTop: 0 }}>
          <div className="lg-detail-img" style={{ aspectRatio: "16/9", margin: "0 -16px", width: "calc(100% + 32px)" }}>
            {image ? (
              <img src={image} alt={location.name} />
            ) : (
              <div className="lg-detail-img-fallback">
                <Store size={32} strokeWidth={1.25} />
              </div>
            )}
          </div>

          <div>
            <h1 className="lg-detail-title">{location.name}</h1>
            {location.address && (
              <p className="lg-detail-loc" style={{ marginTop: 6 }}>
                <MapPin size={13} />
                {location.address}
              </p>
            )}
            {location.website && (
              <a
                href={location.website}
                target="_blank"
                rel="noreferrer"
                className="lg-detail-loc"
                style={{ color: "var(--lg-gold)" }}
              >
                <Globe size={13} />
                {location.website.replace(/^https?:\/\//, "")}
              </a>
            )}
          </div>

          {lgDescription(location) && <p className="lg-detail-desc">{lgDescription(location)}</p>}

          <div style={{ borderTop: "1px solid var(--lg-border)", paddingTop: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <h2 style={{ fontSize: 14, fontWeight: 600 }}>
              {t("gifts_at", "Gifts at")} {location.name}
            </h2>
            {!location.gifts || location.gifts.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--lg-text-muted)", textAlign: "center", padding: "24px 0" }}>
                {t("no_gifts", "This place has no active gifts right now.")}
              </p>
            ) : (
              <div className="lg-grid">
                {location.gifts.map((gift) => (
                  <GiftCard key={gift.id} gift={gift} />
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
