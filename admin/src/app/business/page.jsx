"use client";

import { useMemo, useState } from "react";
import { ShoppingBag, Euro, Receipt, CheckSquare } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import {
  useFulfilment,
  useUpdateFulfilment,
  useSetBusyMode,
  useOrders,
  useClaims,
  useFinance,
  useBusinessSession,
  usePayoutDetails,
} from "@/hooks/useBusiness";
import { useOrdersBoardRealtime } from "@/hooks/useOrdersRealtime";
import PageHeader from "@/components/admin/PageHeader";
import StatCard from "@/components/admin/StatCard";
import LiveBadge from "@/components/business/LiveBadge";
import { ToggleCard, PrepTimeCard } from "@/components/business/overview/ToggleCard";
import OverviewActiveOrders from "@/components/business/overview/OverviewActiveOrders";
import OverviewNeedsAttention from "@/components/business/overview/OverviewNeedsAttention";
import OverviewFinanceSnapshot from "@/components/business/overview/OverviewFinanceSnapshot";
import PayoutContractBanner from "@/components/business/overview/PayoutContractBanner";
import { formatCurrency } from "@/utils";

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function startOfWeek(d) {
  const day = d.getDay(); // 0 Sun .. 6 Sat
  const diffToMonday = day === 0 ? 6 : day - 1;
  return startOfDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() - diffToMonday));
}

export default function BusinessOverviewPage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);

  // Frozen at mount so the date-range query keys below stay stable — a
  // fresh `new Date()` every render would otherwise refetch Finance on
  // every keystroke/re-render elsewhere on the page.
  const [now] = useState(() => new Date());
  const nowISO = useMemo(() => now.toISOString(), [now]);
  const startOfTodayISO = useMemo(() => startOfDay(now).toISOString(), [now]);
  const startOfWeekISO = useMemo(() => startOfWeek(now).toISOString(), [now]);

  const { data: fulfilment, isLoading: fulfilmentLoading } = useFulfilment(selectedLocationId);
  const updateFulfilment = useUpdateFulfilment();
  const setBusyMode = useSetBusyMode();

  const { data: orders, isLoading: ordersLoading } = useOrders(selectedLocationId);
  const { isLive } = useOrdersBoardRealtime(selectedLocationId);

  const { data: claims, isLoading: claimsLoading } = useClaims(selectedLocationId);

  const { data: session } = useBusinessSession();
  const { data: payoutData } = usePayoutDetails();

  const { data: todayFinance, isLoading: todayFinanceLoading } = useFinance(selectedLocationId, {
    from: startOfTodayISO,
    to: nowISO,
  });
  const { data: weekFinance, isLoading: weekFinanceLoading } = useFinance(selectedLocationId, {
    from: startOfWeekISO,
    to: nowISO,
  });

  const orderTransactionsToday = (todayFinance?.transactions ?? []).filter((t) => t.type === "order");
  const ordersToday = orderTransactionsToday.length;
  const revenueTodayCents = orderTransactionsToday.reduce((sum, t) => sum + t.gross_cents, 0);
  const averageOrderCents = ordersToday > 0 ? Math.round(revenueTodayCents / ordersToday) : 0;

  const pendingClaims = useMemo(
    () => (claims ?? []).filter((c) => c.status === "pending").sort((a, b) => new Date(a.created_at) - new Date(b.created_at)),
    [claims],
  );
  const ordersNeedingDecision = useMemo(
    () => (orders ?? []).filter((o) => o.status === "placed").sort((a, b) => new Date(a.created_at) - new Date(b.created_at)),
    [orders],
  );

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Overview" description="Today" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to view its overview.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Overview" description="Today" actions={<LiveBadge isLive={isLive} />} />

      <div className="space-y-4 p-6">
        <PayoutContractBanner
          verificationStatus={payoutData?.verification_status}
          isOwner={session?.role === "owner"}
        />

        {/* Toolbar */}
        {fulfilmentLoading || !fulfilment ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-lg border border-border bg-surface-muted" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
            <ToggleCard
              label="Orders open"
              description="Accepting new orders"
              checked={fulfilment.accepting_orders}
              onCheckedChange={(v) => updateFulfilment.mutate({ locationId: selectedLocationId, data: { accepting_orders: v } })}
              disabled={updateFulfilment.isPending}
              highlight
            />
            <PrepTimeCard minutes={fulfilment.stats.effective_prep_minutes} busyModeActive={fulfilment.stats.busy_mode_active} />
            <ToggleCard
              label="Pickup"
              description="Available"
              checked={fulfilment.pickup_available}
              onCheckedChange={(v) => updateFulfilment.mutate({ locationId: selectedLocationId, data: { pickup_available: v } })}
              disabled={updateFulfilment.isPending}
            />
            <ToggleCard
              label="Delivery"
              description="Available"
              checked={fulfilment.delivery_available}
              onCheckedChange={(v) => updateFulfilment.mutate({ locationId: selectedLocationId, data: { delivery_available: v } })}
              disabled={updateFulfilment.isPending}
            />
            <ToggleCard
              label="Dine-in"
              description="Available"
              checked={fulfilment.dine_in_available}
              onCheckedChange={(v) => updateFulfilment.mutate({ locationId: selectedLocationId, data: { dine_in_available: v } })}
              disabled={updateFulfilment.isPending}
            />
            <ToggleCard
              label="Busy mode"
              description="Temporarily extend times"
              checked={fulfilment.stats.busy_mode_active}
              onCheckedChange={(v) => setBusyMode.mutate({ locationId: selectedLocationId, enabled: v })}
              disabled={setBusyMode.isPending}
            />
          </div>
        )}

        {/* KPI tiles */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Orders today" value={ordersToday} icon={ShoppingBag} loading={todayFinanceLoading} />
          <StatCard label="Revenue today" value={formatCurrency(revenueTodayCents)} icon={Euro} loading={todayFinanceLoading} />
          <StatCard label="Average order" value={formatCurrency(averageOrderCents)} icon={Receipt} loading={todayFinanceLoading} />
          <StatCard
            label="Open Claims"
            value={pendingClaims.length}
            icon={CheckSquare}
            loading={claimsLoading}
            href="/business/claims"
          />
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <OverviewActiveOrders orders={orders} isLoading={ordersLoading} />
          <OverviewNeedsAttention
            ordersNeedingDecision={ordersNeedingDecision}
            claimsNeedingReview={pendingClaims}
            isLoading={ordersLoading || claimsLoading}
          />
          <OverviewFinanceSnapshot netSalesWeekCents={weekFinance?.summary?.net_payable_cents} isLoading={weekFinanceLoading} />
        </div>
      </div>
    </>
  );
}
