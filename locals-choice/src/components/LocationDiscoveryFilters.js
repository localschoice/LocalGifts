import React, { useState } from "react";
import "../styles/LocationDiscoveryFilters.css";
import { useLocationContext } from "../context/LocationContext";
import { useCmsPage } from "../hooks/useCms";
import { Search, SlidersHorizontal, ChevronRight } from "lucide-react";

// Module A (docs/PLAN_client_5_priorities.md) — the Area/Place/Nearby/Delivery
// picker itself now lives once, persistently, in Header.js, reading/writing
// LocationContext. This component (still used on Home.js and Dashboard.js's
// Home tab, via LocalDiscoverySection) is left with just the free-text search
// field and the Filters/Discover shortcut row — both read the *current*
// shared selection from context rather than owning their own copy of it, so
// what the customer already picked in the header carries straight through.
const LocationDiscoveryFilters = ({ onNavigate }) => {
  const tHome = useCmsPage("homepage");
  const loc = useLocationContext();
  const { activeCity, useNearest, userCoords, delivery } = loc;

  const [searchText, setSearchText] = useState("");

  // Search input is address/postcode/place text, same as Locations.js's own free-text
  // search box — routes straight there with `q` prefilled rather than resolving the
  // text to a real location (no geocoding backend for this yet).
  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchText.trim()) return;
    onNavigate("locations");
    window.history.replaceState(null, "", `/locations?q=${encodeURIComponent(searchText.trim())}`);
  };

  // Shared params for both header-bar actions below — current location context,
  // no category (category selection happens further down the page, not here).
  const buildLocationParams = () => {
    const params = new URLSearchParams();
    if (activeCity?.name) params.set("cities", activeCity.name);
    if (useNearest && userCoords) params.set("sort", "nearest");
    if (delivery.deliveryOn) params.set("delivery", "1");
    return params;
  };

  // Sliders icon — opens the full Filters sheet on Discover/results directly,
  // per brief §1 ("sliders open Filters"). Home has no FiltersModal instance
  // of its own, so this hands off via a one-shot query flag that
  // Locations.js reads on mount.
  const handleOpenFilters = () => {
    onNavigate("locations");
    const params = buildLocationParams();
    params.set("openFilters", "1");
    window.history.replaceState(null, "", `/locations?${params.toString()}`);
  };

  // Discover button — goes straight to results with the current location
  // context, independent of the category cards further down the page.
  const handleDiscoverClick = () => {
    onNavigate("locations");
    const params = buildLocationParams();
    window.history.replaceState(null, "", `/locations?${params.toString()}`);
  };

  return (
    <section className="lc-home-search-section">
      <div className="lc-home-search-container">
        <div className="lc-ctx-header-row">
          <button type="button" className="lc-ctx-filter-btn" aria-label={tHome("search.filters_label", "Filters")} onClick={handleOpenFilters}>
            <SlidersHorizontal size={18} strokeWidth={1.75} />
          </button>
          <button type="button" className="lc-ctx-discover-btn" onClick={handleDiscoverClick}>
            <span>{tHome("search.discover_label", "Discover")}</span>
            <ChevronRight size={16} strokeWidth={2.5} />
          </button>
        </div>

        {/* Free-text search — not wired to geocoding, hands off to Locations.js's own
            free-text search (name/city/address). */}
        <form className="lc-disc1-search-bar" onSubmit={handleSearchSubmit}>
          <div className="lc-disc1-search-field">
            <Search size={18} strokeWidth={1.75} className="lc-disc1-search-icon" />
            <input
              type="text"
              className="lc-disc1-search-input"
              placeholder={tHome("search.placeholder", "Enter address, postcode or place")}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
        </form>
      </div>
    </section>
  );
};

export default LocationDiscoveryFilters;
