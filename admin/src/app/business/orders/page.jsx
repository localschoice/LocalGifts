"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Inbox, CheckCircle2, ChefHat, PackageCheck, Loader2 } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useFulfilment, useOrders, useUpdateOrderStatus } from "@/hooks/useBusiness";
import { useOrdersBoardRealtime } from "@/hooks/useOrdersRealtime";
import PageHeader from "@/components/admin/PageHeader";
import StatCard from "@/components/admin/StatCard";
import LiveBadge from "@/components/business/LiveBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const COLUMNS = [
  { key: "placed", title: "New" },
  { key: "accepted", title: "Accepted" },
  { key: "preparing", title: "Preparing" },
  { key: "ready_for_pickup", title: "Ready for pickup" },
  { key: "out_for_delivery", title: "Out for delivery" },
  { key: "ready_for_dine_in", title: "Ready to serve" },
];

// Local calendar-day key (YYYY-MM-DD) — used to bucket orders by the day
// they were placed, in the viewer's own timezone.
function dayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function orderDayKey(order) {
  const iso = order.paid_at ?? order.created_at;
  return iso ? dayKey(new Date(iso)) : null;
}

function secondsAgo(isoDate) {
  if (!isoDate) return null;
  return Math.max(0, Math.round((Date.now() - new Date(isoDate).getTime()) / 1000));
}

// Compact relative time — steps through s → min → hr → days as the value
// grows, instead of always showing minutes (which reads oddly for "3620m ago").
function formatAgo(seconds) {
  if (seconds < 60) return `${seconds}s ago`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

const FULFILMENT_LABELS = { delivery: "Delivery", dine_in: "Dine-in", pickup: "Pickup" };

// "preparing" → the channel-specific "ready" status, and the button label
// for that transition — pickup/delivery/dine_in each land in their own lane.
const PREPARING_NEXT_STATUS = { delivery: "out_for_delivery", dine_in: "ready_for_dine_in", pickup: "ready_for_pickup" };
const PREPARING_NEXT_LABEL = { delivery: "Send out for delivery", dine_in: "Mark ready to serve", pickup: "Mark ready for pickup" };
const READY_COMPLETE_LABEL = { ready_for_pickup: "Complete pickup", out_for_delivery: "Mark delivered", ready_for_dine_in: "Mark served" };

function FulfilmentBadge({ method }) {
  return (
    <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-xs font-medium text-muted-fg">
      {FULFILMENT_LABELS[method] ?? "Pickup"}
    </span>
  );
}

function TimeBadge({ order }) {
  // Ticks every second so the badge counts up live instead of freezing
  // between data refreshes (React Query refetch / Realtime event).
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const seconds = secondsAgo(order.paid_at ?? order.created_at);
  if (seconds == null) return null;
  const urgent = seconds >= 10 * 60 && ["placed", "accepted"].includes(order.status);
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
        urgent ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-border bg-surface-muted text-muted-fg"
      }`}
    >
      {formatAgo(seconds)}
    </span>
  );
}

function OrderCard({ order, onUpdateStatus, isUpdating, dineInTableNumbersEnabled }) {
  const router = useRouter();
  const [confirmingDecline, setConfirmingDecline] = useState(false);
  const [tableNumber, setTableNumber] = useState(order.table_number ?? "");
  const [error, setError] = useState("");

  const showTableNumberInput =
    order.status === "placed" && order.fulfilment_method === "dine_in" && dineInTableNumbersEnabled;

  const run = async (status, extra) => {
    setError("");
    try {
      await onUpdateStatus(order.id, status, extra);
      setConfirmingDecline(false);
    } catch (err) {
      setError(err.message ?? "Failed to update order.");
    }
  };

  const goToDetail = () => router.push(`/business/orders/${order.id}`);
  // Action buttons live inside this card but must never trigger the card's
  // own navigation — stop the click here before it bubbles up to goToDetail.
  const stop = (e) => e.stopPropagation();

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={goToDetail}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") goToDetail(); }}
      className="cursor-pointer rounded-lg border border-border bg-surface p-4 transition-colors hover:border-gold/40 hover:bg-surface-muted"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-charcoal">{order.customer_name ?? "Guest"}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <FulfilmentBadge method={order.fulfilment_method} />
            <span className="text-xs whitespace-nowrap text-muted-fg">
              {order.item_count} item{order.item_count === 1 ? "" : "s"}
            </span>
          </div>
        </div>
        <p className="shrink-0 text-sm font-semibold whitespace-nowrap text-charcoal">
          {order.total != null ? `€ ${Number(order.total).toFixed(2)}` : "—"}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <TimeBadge order={order} />
        {order.fulfilment_method === "dine_in" && order.party_size != null && (
          <span className="text-xs whitespace-nowrap text-muted-fg">{order.party_size} guest{order.party_size === 1 ? "" : "s"}</span>
        )}
        {order.table_number && <span className="text-xs whitespace-nowrap text-muted-fg">Table {order.table_number}</span>}
        {order.slot_time && <span className="text-xs whitespace-nowrap text-muted-fg">Slot {order.slot_time.slice(0, 5)}</span>}
      </div>

      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}

      <div className="mt-3" onClick={stop}>
        {showTableNumberInput && (
          <Input
            placeholder="Table number (optional)"
            value={tableNumber}
            onChange={(e) => setTableNumber(e.target.value)}
            className="mb-2"
          />
        )}

        {order.status === "placed" && !confirmingDecline && (
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={isUpdating}
              onClick={() => run("accepted", { table_number: tableNumber })}
              className="flex-1 cursor-pointer bg-gold text-black hover:bg-gold-hover"
            >
              Accept
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={isUpdating}
              onClick={() => setConfirmingDecline(true)}
              className="cursor-pointer"
            >
              Decline
            </Button>
          </div>
        )}

        {order.status === "placed" && confirmingDecline && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2">
            <p className="text-xs text-charcoal">Decline &amp; fully refund this order?</p>
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                disabled={isUpdating}
                onClick={() => run("declined")}
                className="flex-1 cursor-pointer"
              >
                {isUpdating ? <Loader2 size={13} className="animate-spin" /> : "Confirm decline"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isUpdating}
                onClick={() => setConfirmingDecline(false)}
                className="cursor-pointer"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {order.status === "accepted" && (
          <Button
            size="sm"
            disabled={isUpdating}
            onClick={() => run("preparing")}
            className="w-full cursor-pointer bg-gold text-black hover:bg-gold-hover"
          >
            {isUpdating ? <Loader2 size={13} className="animate-spin" /> : "Start preparing"}
          </Button>
        )}

        {order.status === "preparing" && (
          <Button
            size="sm"
            disabled={isUpdating}
            onClick={() => run(PREPARING_NEXT_STATUS[order.fulfilment_method] ?? "ready_for_pickup")}
            className="w-full cursor-pointer bg-gold text-black hover:bg-gold-hover"
          >
            {isUpdating ? <Loader2 size={13} className="animate-spin" /> : PREPARING_NEXT_LABEL[order.fulfilment_method] ?? "Mark ready for pickup"}
          </Button>
        )}

        {(order.status === "ready_for_pickup" || order.status === "out_for_delivery" || order.status === "ready_for_dine_in") && (
          <Button
            size="sm"
            disabled={isUpdating}
            onClick={() => run("completed")}
            className="w-full cursor-pointer bg-gold text-black hover:bg-gold-hover"
          >
            {isUpdating ? <Loader2 size={13} className="animate-spin" /> : READY_COMPLETE_LABEL[order.status] ?? "Complete pickup"}
          </Button>
        )}
      </div>
    </div>
  );
}

export default function BusinessOrdersPage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data: orders, isLoading } = useOrders(selectedLocationId);
  const { data: fulfilment } = useFulfilment(selectedLocationId);
  const { isLive } = useOrdersBoardRealtime(selectedLocationId);
  const updateStatus = useUpdateOrderStatus();
  const [updatingId, setUpdatingId] = useState(null);

  const todayKey = dayKey(new Date());
  const [selectedDate, setSelectedDate] = useState(todayKey);

  // The board is scoped to one calendar day at a time so it doesn't fill up
  // with everything ever placed — but an order stuck in a non-final status
  // from a previous day still needs action, so it's never hidden by the date
  // filter; it surfaces in the "Needs attention" strip instead, regardless
  // of which day is selected.
  const dayOrders = useMemo(
    () => (orders ?? []).filter((o) => orderDayKey(o) === selectedDate),
    [orders, selectedDate]
  );
  const staleOrders = useMemo(
    () =>
      (orders ?? [])
        .filter((o) => {
          const key = orderDayKey(o);
          return key && key < todayKey;
        })
        .sort((a, b) => new Date(a.paid_at ?? a.created_at) - new Date(b.paid_at ?? b.created_at)),
    [orders, todayKey]
  );

  const grouped = useMemo(() => {
    const byStatus = Object.fromEntries(COLUMNS.map((c) => [c.key, []]));
    for (const order of dayOrders) {
      if (byStatus[order.status]) byStatus[order.status].push(order);
    }
    return byStatus;
  }, [dayOrders]);

  // Stat cards summarize the whole active board (every day), not just the
  // selected date — so they stay a true "what needs doing right now" count.
  const totalsByStatus = useMemo(() => {
    const byStatus = Object.fromEntries(COLUMNS.map((c) => [c.key, 0]));
    for (const order of orders ?? []) {
      if (byStatus[order.status] != null) byStatus[order.status] += 1;
    }
    return byStatus;
  }, [orders]);

  const handleUpdateStatus = async (orderId, status, extra) => {
    setUpdatingId(orderId);
    try {
      await updateStatus.mutateAsync({ orderId, status, ...extra });
    } finally {
      setUpdatingId(null);
    }
  };

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Orders" description="Live order board" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to view its orders.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Orders"
        description="Live order board — updates automatically"
        actions={
          <>
            <input
              type="date"
              max={todayKey}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value || todayKey)}
              className="h-9 cursor-pointer rounded-md border border-border bg-surface px-2 text-sm text-charcoal"
            />
            {selectedDate !== todayKey && (
              <Button size="sm" variant="outline" onClick={() => setSelectedDate(todayKey)} className="cursor-pointer">
                Today
              </Button>
            )}
            <LiveBadge isLive={isLive} />
          </>
        }
      />

      <div className="space-y-4 p-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard label="New" value={totalsByStatus.placed} icon={Inbox} loading={isLoading} accent={totalsByStatus.placed ? "green" : undefined} />
          <StatCard label="Accepted" value={totalsByStatus.accepted} icon={CheckCircle2} loading={isLoading} />
          <StatCard label="Preparing" value={totalsByStatus.preparing} icon={ChefHat} loading={isLoading} />
          <StatCard
            label="Ready / out"
            value={totalsByStatus.ready_for_pickup + totalsByStatus.out_for_delivery + totalsByStatus.ready_for_dine_in}
            icon={PackageCheck}
            loading={isLoading}
          />
        </div>

        {!isLoading && staleOrders.length > 0 && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
            <h2 className="text-xs font-semibold tracking-wide text-destructive uppercase">
              Needs attention · {staleOrders.length} order{staleOrders.length === 1 ? "" : "s"} from before today
            </h2>
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {staleOrders.map((order) => (
                <div key={order.id} className="w-[280px] shrink-0">
                  <OrderCard
                    order={order}
                    onUpdateStatus={handleUpdateStatus}
                    isUpdating={updatingId === order.id}
                    dineInTableNumbersEnabled={!!fulfilment?.dine_in_table_numbers_enabled}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center p-16">
            <Loader2 className="animate-spin text-muted-fg" size={24} />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:flex lg:items-start lg:gap-4 lg:overflow-x-auto lg:pb-2">
            {COLUMNS.map((col) => (
              <div key={col.key} className="lg:w-[260px] lg:flex-1 lg:min-w-[260px]">
                <h2 className="mb-2 truncate text-xs font-semibold tracking-wide text-muted-fg uppercase">
                  {col.title} · {grouped[col.key].length}
                </h2>
                <div className="space-y-3">
                  {grouped[col.key].length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-fg">
                      No orders
                    </p>
                  ) : (
                    grouped[col.key].map((order) => (
                      <OrderCard
                        key={order.id}
                        order={order}
                        onUpdateStatus={handleUpdateStatus}
                        isUpdating={updatingId === order.id}
                        dineInTableNumbersEnabled={!!fulfilment?.dine_in_table_numbers_enabled}
                      />
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
