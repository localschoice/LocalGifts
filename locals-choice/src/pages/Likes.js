import React, { useState } from "react";
import { ArrowLeft } from "lucide-react";
import "../styles/Activity.css";
import "../styles/Locations.css";
import "../styles/Home.css";
import { useCmsPage } from "../hooks/useCms";
import { useLikes } from "../hooks/useLikes";
import { DiscoverCard, BenefitCard, SkeletonCard } from "./Locations";

const Likes = ({ onNavigate }) => {
  const t = useCmsPage("likes");
  const [tab, setTab] = useState("locations");
  const { data, isLoading, isError } = useLikes();

  const items = data?.items ?? [];
  const locationLikes = items.filter((i) => i.entity_type === "location");
  const dealLikes = items.filter((i) => i.entity_type === "deal");

  const TABS = [
    { key: "locations", label: t("tab_locations", "Places"), count: locationLikes.length },
    { key: "deals", label: t("tab_deals", "Benefits"), count: dealLikes.length },
  ];

  const visible = tab === "locations" ? locationLikes : dealLikes;

  return (
    <main className="act-page">
      <div className="act-wrap">

        {/* ── PAGE HEADER ───────────────────────────────────── */}
        <div className="act-head">
          <button
            type="button"
            className="act-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate("settings")}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="act-title">{t("page_title", "Likes")}</h1>
        </div>

        {/* ── TABS ──────────────────────────────────────────── */}
        <div className="act-filters">
          {TABS.map((tb) => (
            <button
              type="button"
              key={tb.key}
              className={`act-filter${tab === tb.key ? " act-filter--active" : ""}`}
              onClick={() => setTab(tb.key)}
            >
              {tb.label} ({tb.count})
            </button>
          ))}
        </div>

        {/* ── LIST ──────────────────────────────────────────── */}
        {isLoading ? (
          <div className="lc-disc-cards-list" style={{ marginTop: 16 }}>
            {Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : isError ? (
          <p className="act-empty">{t("load_error", "Could not load your likes. Please try again later.")}</p>
        ) : visible.length === 0 ? (
          <p className="act-empty">
            {tab === "locations"
              ? t("empty_locations", "You haven't liked any places yet.")
              : t("empty_deals", "You haven't liked any Benefits yet.")}
          </p>
        ) : (
          <div className="lc-disc-cards-list" style={{ marginTop: 16 }}>
            {tab === "locations"
              ? locationLikes.map((item) => (
                  <DiscoverCard key={item.entity_id} location={item.location} onNavigate={onNavigate} />
                ))
              : dealLikes.map((item) => (
                  <BenefitCard
                    key={item.entity_id}
                    location={item.location}
                    deal={item.deal}
                    onNavigate={onNavigate}
                  />
                ))}
          </div>
        )}

      </div>
    </main>
  );
};

export default Likes;
