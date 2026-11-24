"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useClaims } from "@/hooks/useBusiness";
import { useClaimsBoardRealtime } from "@/hooks/useClaimsRealtime";
import PageHeader from "@/components/admin/PageHeader";
import LiveBadge from "@/components/business/LiveBadge";
import ClaimsTable from "@/components/business/ClaimsTable";
import ClaimDetailSheet from "@/components/business/ClaimDetailSheet";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TABS = [
  { key: "pending", label: "Pending", statuses: ["pending"] },
  { key: "accepted", label: "Accepted", statuses: ["accepted"] },
  { key: "declined", label: "Declined", statuses: ["rejected"] },
  { key: "expired", label: "Expired", statuses: ["expired"] },
];

export default function BusinessClaimsPage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data: claims, isLoading } = useClaims(selectedLocationId);
  const { isLive } = useClaimsBoardRealtime(selectedLocationId);

  const [activeTab, setActiveTab] = useState("pending");
  const [search, setSearch] = useState("");
  const [selectedClaimId, setSelectedClaimId] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const grouped = useMemo(() => {
    const byTab = Object.fromEntries(TABS.map((t) => [t.key, []]));
    for (const claim of claims ?? []) {
      const tab = TABS.find((t) => t.statuses.includes(claim.status));
      if (tab) byTab[tab.key].push(claim);
    }
    return byTab;
  }, [claims]);

  const visibleRows = useMemo(() => {
    const rows = grouped[activeTab] ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (c) => c.customer_name?.toLowerCase().includes(q) || c.deal_title?.toLowerCase().includes(q)
    );
  }, [grouped, activeTab, search]);

  const openClaim = (claimId) => {
    setSelectedClaimId(claimId);
    setSheetOpen(true);
  };

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Claims" description="Physical Benefit verification" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to view its claims.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Claims"
        description="Physical Benefit verification"
        actions={<LiveBadge isLive={isLive} />}
      />

      <div className="space-y-4 p-6">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              {TABS.map((t) => (
                <TabsTrigger key={t.key} value={t.key} className="cursor-pointer">
                  {t.label}
                  {grouped[t.key]?.length ? ` ${grouped[t.key].length}` : ""}
                </TabsTrigger>
              ))}
            </TabsList>

            <div className="relative w-full sm:w-64">
              <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-fg" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member or Benefit…"
                className="pl-8"
              />
            </div>
          </div>

          {TABS.map((t) => (
            <TabsContent key={t.key} value={t.key} className="mt-4">
              <ClaimsTable claims={visibleRows} isLoading={isLoading} onOpen={openClaim} />
            </TabsContent>
          ))}
        </Tabs>

        <div className="rounded-lg border border-gold/30 bg-gold/5 p-4 text-xs text-muted-fg">
          <span className="font-semibold text-gold">Boundary:</span> This page contains physical QR Claims. Order
          Benefit selection is processed inside the Order flow and does not create a second Claim or Visit.
        </div>

        <div className="rounded-lg border border-border bg-surface-muted p-4 text-xs text-muted-fg">
          <span className="font-semibold text-charcoal">Expiry rule:</span> A pending physical QR Claim expires
          automatically 60 minutes after creation.
        </div>
      </div>

      <ClaimDetailSheet
        claimId={selectedClaimId}
        claims={claims ?? []}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
      />
    </>
  );
}
