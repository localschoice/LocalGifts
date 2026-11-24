"use client";

import Link from "next/link";
import { ArrowRight, Inbox } from "lucide-react";

const STATUS_STYLE = {
  placed: "bg-destructive/10 text-destructive border-destructive/30",
  accepted: "bg-gold/10 text-gold border-gold/30",
  preparing: "bg-gold/10 text-gold border-gold/30",
  ready_for_pickup: "bg-success/10 text-success border-success/30",
  out_for_delivery: "bg-success/10 text-success border-success/30",
};

const STATUS_LABEL = {
  placed: "New",
  accepted: "Accepted",
  preparing: "Preparing",
  ready_for_pickup: "Ready",
  out_for_delivery: "Out for delivery",
};

const MAX_ROWS = 5;

function orderReference(id) {
  return `#LC-${id.slice(0, 8).toUpperCase()}`;
}

export default function OverviewActiveOrders({ orders, isLoading }) {
  const rows = (orders ?? []).slice(0, MAX_ROWS);

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-charcoal">Active orders</h2>
        <Link href="/business/orders" className="flex items-center gap-1 text-xs font-medium text-gold hover:text-gold-hover">
          Open orderboard <ArrowRight size={12} />
        </Link>
      </div>

      {isLoading ? (
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-8 w-full animate-pulse rounded bg-surface-muted" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-sm text-muted-fg">
          <Inbox size={28} className="opacity-30" />
          <p>No active orders right now.</p>
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-fg">
              <tr>
                <th className="py-2 pr-3 font-medium">Order</th>
                <th className="py-2 pr-3 font-medium">Type</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Time</th>
                <th className="py-2 font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((order) => (
                <tr key={order.id}>
                  <td className="py-2 pr-3 font-medium text-charcoal">{orderReference(order.id)}</td>
                  <td className="py-2 pr-3 text-charcoal">{order.fulfilment_method === "delivery" ? "Delivery" : "Pickup"}</td>
                  <td className="py-2 pr-3">
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${STATUS_STYLE[order.status] ?? "bg-surface-muted text-muted-fg border-border"}`}>
                      {STATUS_LABEL[order.status] ?? order.status}
                    </span>
                  </td>
                  <td className="py-2 pr-3 tabular-nums text-muted-fg">{order.slot_time?.slice(0, 5) ?? "—"}</td>
                  <td className="py-2 tabular-nums text-charcoal">{order.total != null ? `€ ${Number(order.total).toFixed(2)}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
