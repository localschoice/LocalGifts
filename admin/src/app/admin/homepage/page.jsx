"use client";

import { useState } from "react";
import { MapPin, Star, StarOff, Check, Loader2, Search } from "lucide-react";
import { useLocations } from "@/hooks/useLocations";
import { useFeaturedLocation, useSetFeaturedLocation, useClearFeaturedLocation } from "@/hooks/useFeaturedLocation";
import PageHeader from "@/components/admin/PageHeader";
import FeaturedBenefitSection from "@/components/admin/FeaturedBenefitSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// ─── CurrentBanner ────────────────────────────────────────────────────────────

function CurrentBanner({ location, updatedAt, onClear, isClearing }) {
  if (!location) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-surface px-6 py-8 text-center">
        <Star size={28} className="mx-auto mb-3 text-muted-fg opacity-40" />
        <p className="text-sm font-medium text-charcoal">No featured location set</p>
        <p className="mt-1 text-xs text-muted-fg">
          Select a location below to feature it on the homepage hero.
        </p>
      </div>
    );
  }

  const thumb = location.images?.[0];
  const since = updatedAt
    ? new Date(updatedAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="rounded-lg border border-gold/40 bg-gold/5 p-4 flex items-center gap-4">
      {thumb ? (
        <img
          src={thumb}
          alt={location.name}
          className="h-16 w-24 rounded-md object-cover shrink-0"
        />
      ) : (
        <div className="h-16 w-24 rounded-md bg-muted flex items-center justify-center shrink-0">
          <MapPin size={20} className="text-muted-fg" />
        </div>
      )}

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <Star size={13} className="text-gold fill-gold shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-wide text-gold">
            Currently Featured
          </span>
        </div>
        <p className="text-sm font-semibold text-charcoal truncate">{location.name}</p>
        <p className="text-xs text-muted-fg truncate">
          {location.category} · {location.city}
        </p>
        {since && (
          <p className="text-[10px] text-muted-fg mt-0.5">Set on {since}</p>
        )}
      </div>

      <Button
        size="sm"
        variant="outline"
        onClick={onClear}
        disabled={isClearing}
        className="shrink-0 cursor-pointer text-xs h-8 text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
      >
        {isClearing ? (
          <Loader2 size={12} className="animate-spin" />
        ) : (
          <StarOff size={12} />
        )}
        Remove Featured
      </Button>
    </div>
  );
}

// ─── LocationCard ─────────────────────────────────────────────────────────────

function LocationCard({ location, isFeatured, onSelect, isSelecting }) {
  const thumb = location.images?.[0];

  return (
    <div
      className={cn(
        "relative rounded-lg border bg-surface overflow-hidden transition-all",
        isFeatured
          ? "border-gold ring-1 ring-gold/30"
          : "border-border hover:border-border/80"
      )}
    >
      {/* Thumbnail */}
      <div className="relative h-36 bg-muted">
        {thumb ? (
          <img src={thumb} alt={location.name} className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full flex items-center justify-center">
            <MapPin size={24} className="text-muted-fg opacity-40" />
          </div>
        )}

        {isFeatured && (
          <div className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-gold px-2 py-0.5 text-[10px] font-semibold text-black shadow">
            <Star size={9} className="fill-black" />
            Featured
          </div>
        )}

        {!location.active && (
          <div className="absolute top-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white">
            Inactive
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-3">
        <p className="text-sm font-semibold text-charcoal truncate">{location.name}</p>
        <p className="text-xs text-muted-fg truncate mt-0.5">
          {location.category} · {location.city}
        </p>
        <p className="text-[11px] text-muted-fg truncate mt-0.5">{location.address}</p>
      </div>

      {/* Action */}
      <div className="px-3 pb-3">
        {isFeatured ? (
          <div className="flex items-center gap-1.5 text-xs font-medium text-gold">
            <Check size={13} />
            Selected
          </div>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => onSelect(location.id)}
            disabled={isSelecting || !location.active}
            className="w-full cursor-pointer text-xs h-7"
          >
            {isSelecting ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Star size={12} />
            )}
            Set as Featured
          </Button>
        )}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function HomepagePage() {
  const [search, setSearch] = useState("");
  const [selectingId, setSelectingId] = useState(null);

  const { data: locations = [], isLoading: locationsLoading } = useLocations();
  const { data: featured, isLoading: featuredLoading } = useFeaturedLocation();
  const setFeatured = useSetFeaturedLocation();
  const clearFeatured = useClearFeaturedLocation();

  const featuredId = featured?.location_id ?? null;

  const filtered = locations.filter((loc) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      loc.name?.toLowerCase().includes(q) ||
      loc.city?.toLowerCase().includes(q) ||
      loc.category?.toLowerCase().includes(q)
    );
  });

  const handleSelect = async (locationId) => {
    setSelectingId(locationId);
    try {
      await setFeatured.mutateAsync(locationId);
    } finally {
      setSelectingId(null);
    }
  };

  const handleClear = () => clearFeatured.mutate();

  const isLoading = locationsLoading || featuredLoading;

  return (
    <>
      <PageHeader
        title="Homepage"
        description="Control what's shown on the public homepage hero."
      />

      <div className="space-y-6 p-6">
        {/* Current featured */}
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-fg mb-3">
            Featured Location
          </h2>
          {featuredLoading ? (
            <div className="h-24 animate-pulse rounded-lg bg-surface border border-border" />
          ) : (
            <CurrentBanner
              location={featured?.location ?? null}
              updatedAt={featured?.updated_at}
              onClear={handleClear}
              isClearing={clearFeatured.isPending}
            />
          )}
        </section>

        {/* Location picker */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-fg">
              All Locations
            </h2>
            {!isLoading && (
              <span className="text-xs text-muted-fg">{locations.length} total</span>
            )}
          </div>

          <div className="relative mb-4 max-w-sm">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-fg" />
            <Input
              placeholder="Search by name, city or category…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-sm"
            />
          </div>

          {isLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-56 animate-pulse rounded-lg bg-surface border border-border" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface px-5 py-10 text-center text-sm text-muted-fg">
              {search ? `No locations match "${search}".` : "No locations found."}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {filtered.map((loc) => (
                <LocationCard
                  key={loc.id}
                  location={loc}
                  isFeatured={loc.id === featuredId}
                  onSelect={handleSelect}
                  isSelecting={selectingId === loc.id}
                />
              ))}
            </div>
          )}
        </section>

        {/* Featured Benefit */}
        <FeaturedBenefitSection />
      </div>
    </>
  );
}
