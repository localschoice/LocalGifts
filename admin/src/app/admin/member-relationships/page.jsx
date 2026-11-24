"use client";

import { useState } from "react";
import { Search, ChevronLeft, ChevronRight, Award } from "lucide-react";
import { useMemberRelationships } from "@/hooks/useMemberRelationships";
import { useLocations } from "@/hooks/useLocations";
import PageHeader from "@/components/admin/PageHeader";
import MemberRelationshipDetailSheet from "@/components/admin/MemberRelationshipDetailSheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDate } from "@/utils";

// Module D — Member x Location Rank + Engagement engine (API_DOCS.md §37).
// Admin-only surface — this list, its detail sheet, and the manual rank
// correction inside it are the only place these values are ever shown.
const PAGE_SIZE = 20;

const RANK_LABEL = {
  new: "New",
  visited: "Visited",
  returned: "Returned",
  regular: "Regular",
  top_local: "Top Local",
};
const RANK_STYLE = {
  new: "bg-muted text-muted-fg border-border",
  visited: "bg-blue-50 text-blue-600 border-blue-200",
  returned: "bg-purple-50 text-purple-600 border-purple-200",
  regular: "bg-gold/10 text-gold border-gold/20",
  top_local: "bg-success/10 text-success border-success/20",
};

const ENGAGEMENT_LABEL = { low: "Low", mid: "Mid", high: "High" };
const ENGAGEMENT_STYLE = {
  low: "bg-muted text-muted-fg border-border",
  mid: "bg-gold/10 text-gold border-gold/20",
  high: "bg-success/10 text-success border-success/20",
};

function Badge({ value, labelMap, styleMap }) {
  return (
    <span className={`w-fit inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${styleMap[value] ?? "bg-muted text-muted-fg border-border"}`}>
      {labelMap[value] ?? value}
    </span>
  );
}

export default function MemberRelationshipsPage() {
  const [search, setSearch] = useState("");
  const [locationId, setLocationId] = useState("");
  const [rank, setRank] = useState("");
  const [engagement, setEngagement] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const { data: locations } = useLocations();
  const locationList = Array.isArray(locations) ? locations : [];

  const params = {
    limit: PAGE_SIZE,
    page,
    ...(search && { search }),
    ...(locationId && { location_id: locationId }),
    ...(rank && { rank }),
    ...(engagement && { engagement }),
  };

  const { data, isLoading } = useMemberRelationships(params);
  const relationships = data?.data ?? [];
  const total = data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const openDetail = (id) => {
    setSelectedId(id);
    setSheetOpen(true);
  };

  const handleSearchChange = (e) => { setSearch(e.target.value); setPage(1); };
  const handleLocationChange = (val) => { setLocationId(val === "all" ? "" : val); setPage(1); };
  const handleRankChange = (val) => { setRank(val === "all" ? "" : val); setPage(1); };
  const handleEngagementChange = (val) => { setEngagement(val === "all" ? "" : val); setPage(1); };
  const clearFilters = () => { setSearch(""); setLocationId(""); setRank(""); setEngagement(""); setPage(1); };
  const hasFilters = search || locationId || rank || engagement;

  return (
    <>
      <PageHeader
        title="Member Relationships"
        description={`${total} member × location relationship${total !== 1 ? "s" : ""} — Rank + Engagement (admin-only)`}
      />

      <div className="space-y-4 p-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-sm sm:w-auto">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-fg" />
            <Input
              placeholder="Search by member name, email or ID…"
              value={search}
              onChange={handleSearchChange}
              className="pl-8 sm:w-64"
            />
          </div>

          <Select value={locationId || "all"} onValueChange={handleLocationChange}>
            <SelectTrigger className="w-44 cursor-pointer">
              <SelectValue placeholder="All locations" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All locations</SelectItem>
              {locationList.map((l) => (
                <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={rank || "all"} onValueChange={handleRankChange}>
            <SelectTrigger className="w-36 cursor-pointer">
              <SelectValue placeholder="All ranks" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All ranks</SelectItem>
              {Object.entries(RANK_LABEL).map(([k, label]) => (
                <SelectItem key={k} value={k}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={engagement || "all"} onValueChange={handleEngagementChange}>
            <SelectTrigger className="w-36 cursor-pointer">
              <SelectValue placeholder="All engagement" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All engagement</SelectItem>
              {Object.entries(ENGAGEMENT_LABEL).map(([k, label]) => (
                <SelectItem key={k} value={k}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="cursor-pointer text-muted-fg">
              Clear filters
            </Button>
          )}
        </div>

        {/* Table */}
        <div className="rounded-lg border border-border bg-surface overflow-x-auto">
          <div className="grid grid-cols-[1fr_1fr_100px_110px_140px_90px] min-w-[820px] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Member</span>
            <span>Location</span>
            <span>Rank</span>
            <span>Engagement</span>
            <span>Last Activity</span>
            <span>Activity Count</span>
          </div>

          <div className="divide-y divide-border min-w-[820px]">
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_100px_110px_140px_90px] items-center gap-4 px-5 py-4">
                  {Array.from({ length: 6 }).map((__, j) => (
                    <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
                  ))}
                </div>
              ))
            ) : relationships.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
                <Award size={32} className="opacity-30" />
                <p>No member × location relationships yet.</p>
                {hasFilters && (
                  <Button variant="ghost" size="sm" onClick={clearFilters} className="cursor-pointer">
                    Clear filters
                  </Button>
                )}
              </div>
            ) : (
              relationships.map((rel) => (
                <button
                  key={rel.id}
                  onClick={() => openDetail(rel.id)}
                  className="grid w-full grid-cols-[1fr_1fr_100px_110px_140px_90px] items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-muted cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-charcoal">{rel.member?.name ?? "—"}</p>
                    <p className="truncate text-xs text-muted-fg">{rel.member?.email}</p>
                  </div>
                  <span className="truncate text-sm text-charcoal">{rel.location?.name ?? "—"}</span>
                  <Badge value={rel.rank} labelMap={RANK_LABEL} styleMap={RANK_STYLE} />
                  <Badge value={rel.engagement} labelMap={ENGAGEMENT_LABEL} styleMap={ENGAGEMENT_STYLE} />
                  <span className="text-xs text-muted-fg whitespace-nowrap">
                    {rel.last_valid_activity_at ? formatDate(rel.last_valid_activity_at) : "—"}
                  </span>
                  <span className="text-sm text-charcoal">{rel.valid_activity_count ?? 0}</span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Pagination */}
        {!isLoading && total > PAGE_SIZE && (
          <div className="flex items-center justify-between text-sm text-muted-fg">
            <span>Page {page} of {lastPage}</span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="cursor-pointer"
              >
                <ChevronLeft size={15} /> Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                disabled={page === lastPage}
                className="cursor-pointer"
              >
                Next <ChevronRight size={15} />
              </Button>
            </div>
          </div>
        )}
      </div>

      <MemberRelationshipDetailSheet
        relationshipId={selectedId}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
      />
    </>
  );
}
