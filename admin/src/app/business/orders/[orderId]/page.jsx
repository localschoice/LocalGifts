"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Phone, Mail, MapPin, StickyNote } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useFulfilment, useOrder, useUpdateOrderStatus } from "@/hooks/useBusiness";
import { useOrderRealtime } from "@/hooks/useOrdersRealtime";
import PageHeader from "@/components/admin/PageHeader";
import LiveBadge from "@/components/business/LiveBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const STATUS_META = {
  awaiting_payment: { label: "Awaiting payment", tone: "neutral" },
  placed: { label: "New — awaiting decision", tone: "amber" },
  payment_failed: { label: "Payment failed", tone: "red" },
  accepted: { label: "Accepted", tone: "green" },
  preparing: { label: "Preparing", tone: "gold" },
  ready_for_pickup: { label: "Ready for pickup", tone: "green" },
  out_for_delivery: { label: "Out for delivery", tone: "blue" },
  ready_for_dine_in: { label: "Ready to serve", tone: "green" },
  completed: { label: "Completed", tone: "neutral" },
  declined: { label: "Declined & refunded", tone: "red" },
};

const FULFILMENT_LABELS = { delivery: "Delivery", dine_in: "Dine-in", pickup: "Pickup" };
const PREPARING_NEXT_STATUS = { delivery: "out_for_delivery", dine_in: "ready_for_dine_in", pickup: "ready_for_pickup" };
const PREPARING_NEXT_LABEL = { delivery: "Send out for delivery", dine_in: "Mark ready to serve", pickup: "Mark ready for pickup" };
const READY_COMPLETE_LABEL = { ready_for_pickup: "Complete pickup", out_for_delivery: "Mark delivered", ready_for_dine_in: "Mark served" };

const TONE_CLASSES = {
  neutral: "border-border bg-surface-muted text-muted-fg",
  amber: "border-amber-200 bg-amber-50 text-amber-600",
  green: "border-green-200 bg-green-50 text-green-600",
  gold: "border-gold/30 bg-gold/10 text-gold",
  blue: "border-blue-200 bg-blue-50 text-blue-600",
  red: "border-destructive/30 bg-destructive/10 text-destructive",
};

function StatusPill({ status }) {
  const meta = STATUS_META[status] ?? { label: status, tone: "neutral" };
  return (
    <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${TONE_CLASSES[meta.tone]}`}>
      {meta.label}
    </span>
  );
}

function money(value) {
  return value != null ? `€ ${Number(value).toFixed(2)}` : "—";
}

export default function BusinessOrderDetailPage() {
  const { orderId } = useParams();
  const router = useRouter();

  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data: order, isLoading } = useOrder(orderId);
  const { data: locationFulfilment } = useFulfilment(selectedLocationId);
  const { isLive } = useOrderRealtime(orderId);
  const updateStatus = useUpdateOrderStatus();

  const [confirmingDecline, setConfirmingDecline] = useState(false);
  const [tableNumber, setTableNumber] = useState(order?.table_number ?? "");
  const [error, setError] = useState("");

  const run = async (status, extra) => {
    setError("");
    try {
      await updateStatus.mutateAsync({ orderId, status, ...extra });
      setConfirmingDecline(false);
    } catch (err) {
      setError(err.message ?? "Failed to update order.");
    }
  };

  if (isLoading || !order) {
    return (
      <>
        <PageHeader title="Order" />
        <div className="flex items-center justify-center p-16">
          <Loader2 className="animate-spin text-muted-fg" size={24} />
        </div>
      </>
    );
  }

  const { items, totals, fulfilment, contact, note, status, created_at } = order;
  const isPending = updateStatus.isPending;

  return (
    <>
      <PageHeader
        title={`Order #${order.id.slice(0, 8).toUpperCase()}`}
        description={
          <span className="mt-1 inline-flex items-center gap-2">
            <StatusPill status={status} />
            <span className="text-xs text-muted-fg">
              Placed {created_at ? new Date(created_at).toLocaleString() : "—"}
            </span>
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            <LiveBadge isLive={isLive} />
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => router.push("/business/orders")}>
              <ArrowLeft size={14} />
              <span className="hidden sm:inline">Back</span>
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 p-6 lg:grid-cols-3">
        {/* Left: order contents */}
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-lg border border-border bg-surface p-5">
            <h2 className="text-base font-semibold text-charcoal">Order contents</h2>
            <div className="mt-3 divide-y divide-border">
              {(items ?? []).map((item) => (
                <div key={item.id} className="flex items-start justify-between py-2.5">
                  <div>
                    <p className="text-sm font-medium text-charcoal">
                      {item.quantity}× {item.name}
                    </p>
                    {item.selected_options?.length > 0 && (
                      <p className="text-xs text-muted-fg">
                        {item.selected_options.map((o) => o.option_names?.join(", ")).filter(Boolean).join(" · ")}
                      </p>
                    )}
                    {item.note && <p className="text-xs text-muted-fg">Note: {item.note}</p>}
                  </div>
                  <p className="shrink-0 pl-3 text-sm text-charcoal">{money(item.line_total)}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm">
              <div className="flex justify-between text-muted-fg">
                <span>Subtotal</span>
                <span>{money(totals?.subtotal)}</span>
              </div>
              {!!totals?.packaging_fee && (
                <div className="flex justify-between text-muted-fg">
                  <span>Packaging fee</span>
                  <span>{money(totals.packaging_fee)}</span>
                </div>
              )}
              {!!totals?.benefit_discount && (
                <div className="flex justify-between text-muted-fg">
                  <span>Benefit discount</span>
                  <span>{money(totals.benefit_discount)}</span>
                </div>
              )}
              {!!totals?.delivery_fee && (
                <div className="flex justify-between text-muted-fg">
                  <span>Delivery fee</span>
                  <span>{money(totals.delivery_fee)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-1.5 text-sm font-semibold text-charcoal">
                <span>Customer paid</span>
                <span>{money(totals?.total)}</span>
              </div>
            </div>
          </div>

          {note && (
            <div className="rounded-lg border border-gold/30 bg-gold/5 p-4">
              <div className="flex items-center gap-2">
                <StickyNote size={14} className="text-gold" />
                <p className="text-sm font-medium text-charcoal">Customer instructions</p>
              </div>
              <p className="mt-1.5 text-sm text-muted-fg">{note}</p>
            </div>
          )}
        </div>

        {/* Right: customer & decision */}
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-surface p-5">
            <h2 className="text-base font-semibold text-charcoal">Customer &amp; fulfilment</h2>
            <div className="mt-3 space-y-2 text-sm">
              <p className="font-medium text-charcoal">{contact?.name ?? "Guest"}</p>
              {contact?.phone && (
                <p className="flex items-center gap-1.5 text-muted-fg">
                  <Phone size={13} /> {contact.phone}
                </p>
              )}
              {contact?.email && (
                <p className="flex items-center gap-1.5 text-muted-fg">
                  <Mail size={13} /> {contact.email}
                </p>
              )}
            </div>

            <div className="mt-3 border-t border-border pt-3 text-sm">
              <p className="font-medium text-charcoal">
                {FULFILMENT_LABELS[fulfilment?.method] ?? "Pickup"}
              </p>
              {fulfilment?.method === "delivery" && fulfilment?.address && (
                <p className="mt-1 flex items-start gap-1.5 text-muted-fg">
                  <MapPin size={13} className="mt-0.5 shrink-0" /> {fulfilment.address}
                </p>
              )}
              {fulfilment?.method === "dine_in" && fulfilment?.party_size != null && (
                <p className="mt-1 text-muted-fg">
                  Party of {fulfilment.party_size}
                </p>
              )}
              {order.table_number && <p className="mt-1 text-muted-fg">Table {order.table_number}</p>}
              {(fulfilment?.slot_date || fulfilment?.slot_time) && (
                <p className="mt-1 text-muted-fg">
                  Slot: {fulfilment.slot_date} {fulfilment.slot_time?.slice(0, 5)}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface p-5">
            <h2 className="text-base font-semibold text-charcoal">Next action</h2>

            {error && <p className="mt-2 text-xs text-destructive">{error}</p>}

            <div className="mt-3 space-y-2">
              {status === "placed" && !confirmingDecline && fulfilment?.method === "dine_in" && !!locationFulfilment?.dine_in_table_numbers_enabled && (
                <Input
                  placeholder="Table number (optional)"
                  value={tableNumber}
                  onChange={(e) => setTableNumber(e.target.value)}
                />
              )}

              {status === "placed" && !confirmingDecline && (
                <>
                  <Button
                    disabled={isPending}
                    onClick={() => run("accepted", { table_number: tableNumber })}
                    className="w-full cursor-pointer bg-gold text-black hover:bg-gold-hover"
                  >
                    Accept order
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={isPending}
                    onClick={() => setConfirmingDecline(true)}
                    className="w-full cursor-pointer"
                  >
                    Decline order
                  </Button>
                </>
              )}

              {status === "placed" && confirmingDecline && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
                  <p className="text-sm text-charcoal">Decline &amp; fully refund this order?</p>
                  <p className="mt-1 text-xs text-muted-fg">
                    The customer will be refunded {money(totals?.total)} via Mollie automatically.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button
                      variant="destructive"
                      disabled={isPending}
                      onClick={() => run("declined")}
                      className="flex-1 cursor-pointer"
                    >
                      {isPending ? <Loader2 size={13} className="animate-spin" /> : "Confirm decline & refund"}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={isPending}
                      onClick={() => setConfirmingDecline(false)}
                      className="cursor-pointer"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {status === "accepted" && (
                <Button
                  disabled={isPending}
                  onClick={() => run("preparing")}
                  className="w-full cursor-pointer bg-gold text-black hover:bg-gold-hover"
                >
                  {isPending ? <Loader2 size={13} className="animate-spin" /> : "Start preparing"}
                </Button>
              )}

              {status === "preparing" && (
                <Button
                  disabled={isPending}
                  onClick={() => run(PREPARING_NEXT_STATUS[fulfilment?.method] ?? "ready_for_pickup")}
                  className="w-full cursor-pointer bg-gold text-black hover:bg-gold-hover"
                >
                  {isPending ? <Loader2 size={13} className="animate-spin" /> : PREPARING_NEXT_LABEL[fulfilment?.method] ?? "Mark ready for pickup"}
                </Button>
              )}

              {(status === "ready_for_pickup" || status === "out_for_delivery" || status === "ready_for_dine_in") && (
                <Button
                  disabled={isPending}
                  onClick={() => run("completed")}
                  className="w-full cursor-pointer bg-gold text-black hover:bg-gold-hover"
                >
                  {isPending ? <Loader2 size={13} className="animate-spin" /> : READY_COMPLETE_LABEL[status] ?? "Complete pickup"}
                </Button>
              )}

              {["completed", "declined", "payment_failed", "awaiting_payment"].includes(status) && (
                <p className="text-sm text-muted-fg">No further action needed.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
