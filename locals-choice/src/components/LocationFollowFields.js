import React, { useMemo, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { useLocations } from "../hooks/useLocations";
import { useLikedIds, useToggleLike } from "../hooks/useLikes";
import { useLocale } from "../context/LocaleContext";
import "../styles/LocationFollowFields.css";

const FALLBACK_IMG = "/images/10.png";

// Follow/unfollow picker — reuses the app's existing Likes feature (a followed
// location IS a liked location, entityType "location"), so toggling here is a
// real, immediately-persisted action, not onboarding-local state.
const LocationFollowFields = ({ cityNames = [], categorySlugs = [] }) => {
  const { locale } = useLocale();
  const { data: locations = [], isLoading } = useLocations({ locale });
  const { locationIds: likedIds } = useLikedIds();
  const { mutate: toggleLike } = useToggleLike();
  const [search, setSearch] = useState("");

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) return locations.filter((l) => l.name?.toLowerCase().includes(q));

    const hasPrefs = cityNames.length > 0 || categorySlugs.length > 0;
    if (!hasPrefs) return locations;

    return locations
      .filter(
        (l) => cityNames.includes(l.city) || categorySlugs.includes(l.category_group),
      )
      .sort((a, b) => {
        const aMatch = cityNames.includes(a.city) ? 0 : 1;
        const bMatch = cityNames.includes(b.city) ? 0 : 1;
        return aMatch - bMatch;
      });
  }, [locations, search, cityNames, categorySlugs]);

  return (
    <div className="lff">
      <div className="lff-search">
        <Search size={16} strokeWidth={2} className="lff-search-ico" />
        <input
          type="text"
          placeholder="Search for a location"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <span className="lff-label">
        {search.trim() ? "Search results" : "Suggestions for you based on your selections"}
      </span>

      <div className="lff-list">
        {isLoading && <div className="lff-loading">Loading locations…</div>}
        {!isLoading && suggestions.length === 0 && (
          <div className="lff-loading">No locations found</div>
        )}
        {suggestions.map((loc) => {
          const followed = likedIds.has(loc.id);
          const img = loc.images?.[0] || FALLBACK_IMG;
          return (
            <div className="lff-row" key={loc.id}>
              <img src={img} alt="" className="lff-row-img" />
              <span className="lff-row-body">
                <span className="lff-row-name">{loc.name}</span>
                <span className="lff-row-city">{loc.city}</span>
              </span>
              <button
                type="button"
                className={`lff-toggle${followed ? " lff-toggle--on" : ""}`}
                aria-label={followed ? `Unfollow ${loc.name}` : `Follow ${loc.name}`}
                onClick={() =>
                  toggleLike({ entityType: "location", entityId: loc.id, liked: followed })
                }
              >
                {followed ? <Check size={15} strokeWidth={3} /> : <Plus size={15} strokeWidth={2.5} />}
              </button>
            </div>
          );
        })}
      </div>

      <p className="lff-hint">
        You can follow or unfollow locations anytime from the location page.
      </p>
    </div>
  );
};

export default LocationFollowFields;
