import React, { useEffect, useMemo, useState } from "react";
import { Search, SlidersHorizontal, Gift as GiftIcon, X } from "lucide-react";
import "../styles/Gifts.css";
import GiftHeader from "../components/gifts/GiftHeader";
import GiftCard from "../components/gifts/GiftCard";
import GiftCardSkeleton from "../components/gifts/GiftCardSkeleton";
import { useGifts } from "../hooks/useGifts";
import { LG_CATEGORIES } from "../constants/giftCategories";
import { useCmsPage } from "../hooks/useCms";

export default function Gifts() {
  const t = useCmsPage("lg_discover");

  const [category, setCategory] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [type, setType] = useState(""); // "" | "value" | "offer"
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const params = useMemo(
    () => ({ category: category || undefined, search: search || undefined, page, limit: 20 }),
    [category, search, page]
  );
  const { data, isLoading, isFetching, isError } = useGifts(params);

  // The API paginates — accumulate pages client-side so "Load more" appends
  // rather than replacing the grid with just the newest page.
  const [accumulated, setAccumulated] = useState([]);
  useEffect(() => {
    if (!data) return;
    setAccumulated((prev) => (page === 1 ? data.gifts : [...prev, ...data.gifts]));
  }, [data, page]);
  useEffect(() => {
    setPage(1);
    setAccumulated([]);
  }, [category, search]);

  let gifts = accumulated;
  if (type) gifts = gifts.filter((g) => g.type === type);

  const total = data?.total ?? 0;
  const hasMore = data ? page * (data.limit ?? 20) < total : false;

  function submitSearch(e) {
    e.preventDefault();
    setSearch(searchInput.trim());
  }

  return (
    <div className="lg-page">
      <div className="lg-wrap">
        <GiftHeader
          right={
            <button type="button" className="lg-header-btn" aria-label="Filters" onClick={() => setFiltersOpen(true)}>
              <SlidersHorizontal size={18} />
            </button>
          }
        />

        <main className="lg-main">
          <section className="lg-hero">
            <h1>{t("hero_title", "Give something that stays with you.")}</h1>
            <p>{t("hero_sub", "Local gifts you give right around the corner.")}</p>
          </section>

          <form onSubmit={submitSearch} className="lg-search">
            <Search size={16} />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("search_placeholder", "Search a gift or a place…")}
            />
          </form>

          <div className="lg-chips">
            <button
              type="button"
              className={`lg-chip${category === "" ? " lg-chip--active" : ""}`}
              onClick={() => setCategory("")}
            >
              {t("chip_all", "All")}
            </button>
            {LG_CATEGORIES.map((c) => {
              const Icon = c.icon;
              const active = category === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  className={`lg-chip${active ? " lg-chip--active" : ""}`}
                  onClick={() => setCategory(active ? "" : c.value)}
                >
                  <Icon size={14} />
                  {c.label}
                </button>
              );
            })}
          </div>

          {isLoading ? (
            <div className="lg-grid">
              {Array.from({ length: 6 }).map((_, i) => (
                <GiftCardSkeleton key={i} />
              ))}
            </div>
          ) : isError ? (
            <div className="lg-empty">
              <span className="lg-empty-icon">
                <GiftIcon size={24} strokeWidth={1.25} />
              </span>
              <h2>{t("error_title", "Couldn't load gifts")}</h2>
              <p>{t("error_sub", "Please try again in a moment.")}</p>
            </div>
          ) : gifts.length === 0 ? (
            <div className="lg-empty">
              <span className="lg-empty-icon">
                <GiftIcon size={24} strokeWidth={1.25} />
              </span>
              <h2>{t("empty_title", "No gifts found")}</h2>
              <p>{t("empty_sub", "Try a different search or filter.")}</p>
            </div>
          ) : (
            <>
              <div className="lg-grid">
                {gifts.map((gift) => (
                  <GiftCard key={gift.id} gift={gift} />
                ))}
              </div>
              {hasMore && (
                <button
                  type="button"
                  className="lg-btn lg-btn--outline"
                  style={{ alignSelf: "center" }}
                  disabled={isFetching}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {isFetching ? t("loading_more", "Loading…") : t("load_more", "Load more")}
                </button>
              )}
            </>
          )}
        </main>

        {filtersOpen && (
          <FiltersSheet
            t={t}
            type={type}
            setType={setType}
            total={total}
            onClose={() => setFiltersOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

function FiltersSheet({ t, type, setType, total, onClose }) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 30,
        background: "rgba(0,0,0,0.6)",
        display: "flex",
        alignItems: "flex-end",
      }}
      onClick={onClose}
    >
      <div
        className="lg-panel"
        style={{ width: "100%", maxWidth: 520, margin: "0 auto", borderRadius: "20px 20px 0 0", borderBottom: "none" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>{t("filters_title", "Filters")}</h2>
          <button type="button" className="lg-header-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="lg-field" style={{ marginBottom: 20 }}>
          <span className="lg-label">{t("filters_type", "Gift type")}</span>
          <div className="lg-toggle-row">
            {[
              { value: "", label: t("filters_type_all", "All") },
              { value: "value", label: t("filters_type_value", "Value") },
              { value: "offer", label: t("filters_type_offer", "Offer") },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`lg-toggle-btn${type === opt.value ? " lg-toggle-btn--active" : ""}`}
                onClick={() => setType(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="lg-btn lg-btn--primary lg-btn--lg" onClick={onClose}>
          {t("filters_cta", "Show")} {total} {t("filters_results", "results")}
        </button>
      </div>
    </div>
  );
}
