"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useBenefits, useSetBenefitStatus } from "@/hooks/useBusiness";
import { MANAGEMENT_STATUS_LABELS } from "@/lib/validations/business-benefit";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import BenefitsTable from "@/components/business/BenefitsTable";

// Only concurrent ACTIVE benefits are capped — matches
// business.deals.service.js's MAX_ACTIVE_BENEFITS. Total rows (including
// paused/ended/archived/draft) are uncapped, so pausing one always frees
// room to create or activate another without losing history.
const MAX_ACTIVE_BENEFITS = 3;

// Tabs shown to the partner — "draft" rows (not yet published) surface
// under "Planned" so the tab bar matches the 5-stage view in the mock
// while the DB keeps its own draft/planned distinction underneath.
const TABS = [
  { key: "active", label: "Active", statuses: ["active"] },
  { key: "planned", label: "Planned", statuses: ["draft", "planned"] },
  { key: "paused", label: "Paused", statuses: ["paused"] },
  { key: "ended", label: "Ended", statuses: ["ended"] },
  { key: "archived", label: "Archived", statuses: ["archived"] },
];

export default function BusinessBenefitsPage() {
  const router = useRouter();
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data, isLoading } = useBenefits(selectedLocationId);
  const benefits = useMemo(() => data?.deals ?? [], [data]);

  const setStatus = useSetBenefitStatus();

  const [activeTab, setActiveTab] = useState("active");
  const [statusError, setStatusError] = useState("");

  const grouped = useMemo(() => {
    const byTab = Object.fromEntries(TABS.map((t) => [t.key, []]));
    for (const deal of benefits) {
      const tab = TABS.find((t) => t.statuses.includes(deal.management_status ?? "draft"));
      if (tab) byTab[tab.key].push(deal);
    }
    return byTab;
  }, [benefits]);

  const activeCount = grouped.active.length;
  const atActiveCap = activeCount >= MAX_ACTIVE_BENEFITS;

  const handleStatusChange = (deal, status) => {
    setStatusError("");
    setStatus.mutate(
      { locationId: selectedLocationId, dealId: deal.id, status },
      { onError: (err) => setStatusError(err.data?.error ?? err.message ?? "Failed to update benefit status.") }
    );
  };

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Benefits" description="Unified physical + order Benefits" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to manage its benefits.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Benefits"
        description="Unified physical + order Benefits"
        actions={
          <Button
            className="cursor-pointer bg-gold text-black hover:bg-gold-hover disabled:cursor-not-allowed disabled:opacity-50"
            disabled={atActiveCap}
            title={atActiveCap ? "3 benefits are already active — pause or end one first." : undefined}
            onClick={() => router.push("/business/benefits/new")}
          >
            <Plus size={15} /> Create Benefit
          </Button>
        }
      />

      <div className="space-y-4 p-6">
        <p className="text-sm text-muted-fg">One Benefit model across physical use and LC Order.</p>

        {statusError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{statusError}</p>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            {TABS.map((t) => (
              <TabsTrigger key={t.key} value={t.key} className="cursor-pointer">
                {t.label}
                {grouped[t.key]?.length ? ` · ${grouped[t.key].length}` : ""}
              </TabsTrigger>
            ))}
          </TabsList>

          {TABS.map((t) => (
            <TabsContent key={t.key} value={t.key} className="mt-4">
              <BenefitsTable
                benefits={grouped[t.key]}
                isLoading={isLoading}
                onEdit={(deal) => router.push(`/business/benefits/${deal.id}`)}
                onStatusChange={handleStatusChange}
                isChangingStatus={setStatus.isPending}
                atActiveCap={atActiveCap}
              />
            </TabsContent>
          ))}
        </Tabs>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-surface-muted p-4 text-xs text-muted-fg">
            <span className="font-semibold text-gold">Management status:</span>{" "}
            {["draft", "planned", "active", "paused", "ended", "archived"]
              .map((s) => MANAGEMENT_STATUS_LABELS[s])
              .join(" → ")}
            .
          </div>
          <div className="rounded-lg border border-border bg-surface-muted p-4 text-xs text-muted-fg">
            <span className="font-semibold text-gold">Order application status:</span> Available → Selected → Applied → Released.
            Applied only after the Location accepts the order.
          </div>
        </div>
      </div>
    </>
  );
}
