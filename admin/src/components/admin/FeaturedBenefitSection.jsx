"use client";

import { useState } from "react";
import { Gift, Star, StarOff, Check, Loader2, Search } from "lucide-react";
import { useBenefits } from "@/hooks/useBenefits";
import { useFeaturedBenefit, useSetFeaturedBenefit, useClearFeaturedBenefit } from "@/hooks/useFeaturedBenefit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// ─── CurrentBanner ────────────────────────────────────────────────────────────

function CurrentBanner({ benefit, updatedAt, onClear, isClearing }) {
  if (!benefit) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-surface px-6 py-8 text-center">
        <Star size={28} className="mx-auto mb-3 text-muted-fg opacity-40" />
        <p className="text-sm font-medium text-charcoal">No featured benefit set</p>
        <p className="mt-1 text-xs text-muted-fg">
          Select a benefit below to feature it on the homepage.
        </p>
      </div>
    );
  }

  const since = updatedAt
    ? new Date(updatedAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="rounded-lg border border-gold/40 bg-gold/5 p-4 flex items-center gap-4">
      {benefit.image_url ? (
        <img
          src={benefit.image_url}
          alt={benefit.title}
          className="h-16 w-24 rounded-md object-cover shrink-0"
        />
      ) : (
        <div className="h-16 w-24 rounded-md bg-muted flex items-center justify-center shrink-0">
          <Gift size={20} className="text-muted-fg" />
        </div>
      )}

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <Star size={13} className="text-gold fill-gold shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-wide text-gold">
            Currently Featured
          </span>
        </div>
        <p className="text-sm font-semibold text-charcoal truncate">{benefit.title}</p>
        <p className="text-xs text-muted-fg truncate">
          {benefit.location?.name} · {benefit.location?.city}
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

// ─── BenefitCard ──────────────────────────────────────────────────────────────

function BenefitCard({ benefit, isFeatured, onSelect, isSelecting }) {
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
        {benefit.image_url ? (
          <img src={benefit.image_url} alt={benefit.title} className="h-full w-full object-cover" />
        ) : (
          <div className="h-full w-full flex items-center justify-center">
            <Gift size={24} className="text-muted-fg opacity-40" />
          </div>
        )}

        {isFeatured && (
          <div className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-gold px-2 py-0.5 text-[10px] font-semibold text-black shadow">
            <Star size={9} className="fill-black" />
            Featured
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-3">
        <p className="text-sm font-semibold text-charcoal truncate">{benefit.title}</p>
        <p className="text-xs text-muted-fg truncate mt-0.5">
          {benefit.location?.name} · {benefit.location?.city}
        </p>
        <p className="text-[11px] text-muted-fg truncate mt-0.5">
          {benefit.action_type} · {benefit.visibility}
        </p>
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
            onClick={() => onSelect(benefit.id)}
            disabled={isSelecting}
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

// ─── Section ──────────────────────────────────────────────────────────────────

export default function FeaturedBenefitSection() {
  const [search, setSearch] = useState("");
  const [selectingId, setSelectingId] = useState(null);

  const { data: benefits = [], isLoading: benefitsLoading, isError, error } = useBenefits();
  const { data: featured, isLoading: featuredLoading } = useFeaturedBenefit();
  const setFeatured = useSetFeaturedBenefit();
  const clearFeatured = useClearFeaturedBenefit();

  const featuredId = featured?.benefit_id ?? null;

  const filtered = benefits.filter((b) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      b.title?.toLowerCase().includes(q) ||
      b.location?.name?.toLowerCase().includes(q) ||
      b.location?.city?.toLowerCase().includes(q) ||
      b.location?.category?.toLowerCase().includes(q)
    );
  });

  const handleSelect = async (benefitId) => {
    setSelectingId(benefitId);
    try {
      await setFeatured.mutateAsync(benefitId);
    } finally {
      setSelectingId(null);
    }
  };

  const handleClear = () => clearFeatured.mutate();

  const isLoading = benefitsLoading || featuredLoading;

  return (
    <section>
      {/* Current featured */}
      <div className="mb-6">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-fg mb-3">
          Featured Benefit
        </h2>
        {featuredLoading ? (
          <div className="h-24 animate-pulse rounded-lg bg-surface border border-border" />
        ) : (
          <CurrentBanner
            benefit={featured?.benefit ?? null}
            updatedAt={featured?.updated_at}
            onClear={handleClear}
            isClearing={clearFeatured.isPending}
          />
        )}
      </div>

      {/* Benefit picker */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-fg">
          All Benefits
        </h2>
        {!benefitsLoading && !isError && (
          <span className="text-xs text-muted-fg">{benefits.length} total</span>
        )}
      </div>

      <div className="relative mb-4 max-w-sm">
        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-fg" />
        <Input
          placeholder="Search by title, location, city or category…"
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
      ) : isError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-6 py-8 text-center text-sm text-destructive">
          Failed to load benefits{error?.message ? `: ${error.message}` : "."}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface px-5 py-10 text-center text-sm text-muted-fg">
          {search
            ? `No benefits match "${search}".`
            : "No benefits yet — add a deal to a location under Locations first."}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {filtered.map((benefit) => (
            <BenefitCard
              key={benefit.id}
              benefit={benefit}
              isFeatured={benefit.id === featuredId}
              onSelect={handleSelect}
              isSelecting={selectingId === benefit.id}
            />
          ))}
        </div>
      )}
    </section>
  );
}
