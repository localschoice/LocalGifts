"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, AlertTriangle } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useLgGifts, usePublishLgGift, usePauseLgGift, useDuplicateLgGift, useLgDashboard } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import LgGiftsTable from "@/components/business/LgGiftsTable";

const TABS = [
  { key: "all", label: "All", statuses: null },
  { key: "published", label: "Published", statuses: ["published"] },
  { key: "draft", label: "Draft", statuses: ["draft"] },
  { key: "paused", label: "Paused", statuses: ["paused"] },
];

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

function DashboardCard({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="text-xs uppercase tracking-wide text-muted-fg">{label}</p>
      <p className="mt-1 text-xl font-semibold text-charcoal">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-fg">{sub}</p>}
    </div>
  );
}

export default function BusinessLocalgiftsPage() {
  const router = useRouter();
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data, isLoading } = useLgGifts(selectedLocationId);
  const { data: dashboard } = useLgDashboard(selectedLocationId);
  const gifts = useMemo(() => data?.gifts ?? [], [data]);

  const publish = usePublishLgGift();
  const pause = usePauseLgGift();
  const duplicate = useDuplicateLgGift();

  const [activeTab, setActiveTab] = useState("all");
  const [statusError, setStatusError] = useState("");

  const grouped = useMemo(() => {
    const byTab = Object.fromEntries(TABS.map((t) => [t.key, []]));
    for (const gift of gifts) {
      for (const t of TABS) {
        if (!t.statuses || t.statuses.includes(gift.status)) byTab[t.key].push(gift);
      }
    }
    return byTab;
  }, [gifts]);

  const isChangingStatus = publish.isPending || pause.isPending;

  const handleStatusChange = (gift, status) => {
    setStatusError("");
    const mutation = status === "published" ? publish : pause;
    mutation.mutate(
      { locationId: selectedLocationId, giftId: gift.id },
      { onError: (err) => setStatusError(err.data?.error ?? err.message ?? "Failed to update gift status.") }
    );
  };

  const handleDuplicate = (gift) => {
    setStatusError("");
    duplicate.mutate(
      { locationId: selectedLocationId, giftId: gift.id },
      { onError: (err) => setStatusError(err.data?.error ?? err.message ?? "Failed to duplicate gift.") }
    );
  };

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Localgifts" description="Create → Publish → Manage" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to manage its Localgifts.</p>
      </>
    );
  }

  const attention = dashboard?.attention_required;
  const attentionCount = (attention?.delivery_failed_count ?? 0) + (attention?.rejected_redemptions_count ?? 0);

  return (
    <>
      <PageHeader
        title="Localgifts"
        description="Create → Publish → Manage"
        actions={
          <Button
            className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
            onClick={() => router.push("/business/lg/new")}
          >
            <Plus size={15} /> Create Gift
          </Button>
        }
      />

      <div className="space-y-4 p-6">
        {dashboard && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <DashboardCard
                label="Payments received"
                value={euros(dashboard.payments_received_cents)}
                sub={dashboard.refunded_cents > 0 ? `− ${euros(dashboard.refunded_cents)} refunded` : "Gross received"}
              />
              <DashboardCard
                label="Value redeemed"
                value={euros(dashboard.value_redeemed_cents)}
                sub="Consumed at venue"
              />
              <DashboardCard
                label="Currently payable"
                value={euros(dashboard.payable_cents)}
                sub="Redeemed, not yet paid out"
              />
              <DashboardCard
                label="Payouts completed"
                value={euros(dashboard.payouts_completed_cents)}
                sub="Transferred to bank"
              />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <DashboardCard label="Gifts sold" value={dashboard.total_gifts_sold} sub={`${dashboard.active_gifts_count ?? 0} published catalog`} />
              <DashboardCard label="Unredeemed balance" value={euros(dashboard.outstanding_balance_cents)} sub="Active customer vouchers" />
              <DashboardCard
                label="Attention required"
                value={
                  attentionCount > 0
                    ? <span className="flex items-center gap-1 text-destructive"><AlertTriangle size={16} /> {attentionCount}</span>
                    : "0"
                }
                sub={attentionCount > 0 ? "Delivery or scan issues" : "Everything healthy"}
              />
            </div>
          </div>
        )}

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
              <LgGiftsTable
                gifts={grouped[t.key]}
                isLoading={isLoading}
                onEdit={(gift) => router.push(`/business/lg/${gift.id}`)}
                onStatusChange={handleStatusChange}
                onDuplicate={handleDuplicate}
                isChangingStatus={isChangingStatus}
              />
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </>
  );
}
