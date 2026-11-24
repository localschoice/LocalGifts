import React from "react";
import "../styles/Community.css";
import { useCmsPage } from "../hooks/useCms";
import { Check, MapPin } from "lucide-react";
import PlaceTipModal from "../components/PlaceTipModal";
import InitiativeTipModal from "../components/InitiativeTipModal";

const BEHIND_AREAS_FALLBACK = [
  "Rotterdam Area",
  "The Hague & Coast",
  "Leiden & Dunes",
  "Groningen Area",
  "Maastricht Hills",
  "Brabant Area",
  "Eindhoven Area",
  "Twente Area",
  "Amsterdam Area",
  "Utrecht Area",
  "Alkmaar & North Coast",
  "& more",
];

const CmBadge = ({ text }) => (
  <div className="cm-badge">
    <div className="cm-badge-icon">
      <img src="/logo-without-text-white-stripe.png" alt="LC" />
    </div>
    <div className="cm-badge-pill">
      <span>{text}</span>
    </div>
  </div>
);

const Community = ({ onNavigate }) => {
  const tHome = useCmsPage("homepage");

  const BEHIND_AREAS = BEHIND_AREAS_FALLBACK.map((area, i) =>
    tHome(`areas.behind_area_${i + 1}`, area)
  );

  return (
    <main className="cm-page">

      <button className="cm-mob-back" onClick={() => onNavigate("home")} aria-label="Go back">
        <img src="/images/Member Benefit icons/backicon.png" alt="" aria-hidden="true" />
      </button>

      <section className="cm-mob-page">

        {/* ── Hero ── */}
        <CmBadge text={tHome("community.badge", "Growing Together")} />
        <h1 className="cm-mob-title">
          {tHome("community.title", "New Areas. Local initiatives. One growing network.")}
        </h1>
        <p className="cm-mob-subtitle">
          {tHome(
            "community.sub",
            "See where LocalsChoice.nl is expanding next and the local initiatives we're proud to support.",
          )}
        </p>
        <button className="cm-btn-gold" onClick={() => onNavigate("locations")}>
          {tHome("areas.cta_locations", "View active locations")}
        </button>

        {/* ── Regional growth ── */}
        <div className="cm-mob-card">
          <span className="cm-tag">{tHome("areas.title", "Where LocalsChoice.nl grows")}</span>
          <h2 className="cm-mob-card-title">
            {tHome("areas.headline", "Live in Haarlem & Coast. LC is growing behind the scenes.")}
          </h2>
          <p className="cm-mob-card-copy">
            {tHome("areas.copy", "We select, visit and prepare local places in new Areas before they become visible. Once the first selection is ready, we reveal step by step where LocalsChoice.nl goes live next.")}
          </p>

          <div className="cm-areas-panel">
            <div className="cm-areas-live">
              <p className="cm-areas-live-label">
                <span className="cm-areas-live-dot" />
                {tHome("areas.live_label", "Now live")}
              </p>
              <span className="cm-areas-live-tag">
                <MapPin size={14} strokeWidth={2} color="var(--lc-gold-bright)" />
                {tHome("areas.haarlem_coast_label", "Haarlem & Coast")}
              </span>
              <p className="cm-areas-live-note">
                {tHome("areas.live_note", "Full member access is open here today.")}
              </p>
            </div>

            <div className="cm-areas-divider" />

            <div className="cm-areas-behind">
              <p className="cm-areas-behind-label">
                {tHome("areas.behind_label", "Behind the scenes")}
                <span className="cm-areas-behind-count">{BEHIND_AREAS.length}</span>
              </p>
              <div className="cm-areas-behind-list">
                {BEHIND_AREAS.map((area) => (
                  <span key={area} className="cm-areas-behind-tag">
                    <span className="cm-areas-behind-tag-dot" />
                    {area}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="cm-mob-cta-row">
            <button className="cm-btn-gold" onClick={() => onNavigate("locations")}>
              {tHome("areas.cta_locations", "View active locations")}
            </button>
            <PlaceTipModal triggerClassName="cm-btn-ghost" triggerLabel={tHome("areas.cta_tip", "Tip a place")} />
          </div>
        </div>

        {/* ── Local initiatives ── */}
        <div className="cm-mob-card">
          <span className="cm-tag">{tHome("initiatives.badge", "Local Initiatives")}</span>
          <h2 className="cm-mob-card-title">
            {tHome("initiatives.title", "Local value goes beyond selected places.")}
          </h2>
          <p className="cm-mob-card-copy" style={{ whiteSpace: 'pre-line' }}>
            {tHome(
              "initiatives.copy",
              "LocalsChoice.nl is built around strong local businesses, but a region is also shaped by good causes, foundations, sports clubs, neighbourhood projects, makers and social initiatives.\n\nThat is why we want to review local initiatives and give them attention inside the LC network where it fits.",
            )}
          </p>

          <p className="cm-subgroup-label">{tHome("initiatives.card_label", "What this means")}</p>
          <ul className="cm-mob-check-list">
            <li>
              <span className="cm-mob-check-icon"><Check size={12} strokeWidth={3} /></span>
              {tHome("initiatives.point_1", "Not a donation platform")}
            </li>
            <li>
              <span className="cm-mob-check-icon"><Check size={12} strokeWidth={3} /></span>
              {tHome("initiatives.point_2", "No automatic selection")}
            </li>
            <li>
              <span className="cm-mob-check-icon"><Check size={12} strokeWidth={3} /></span>
              {tHome("initiatives.point_3", "More space for initiatives that make an Area stronger")}
            </li>
          </ul>

          <InitiativeTipModal triggerClassName="cm-btn-gold cm-mob-card-cta" triggerLabel={tHome("initiatives.cta_label", "Tip an initiative")} />
        </div>

      </section>
    </main>
  );
};

export default Community;
