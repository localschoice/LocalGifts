"use client";

/**
 * Admin Gift Journey - the panels behind the Gift detail tabs
 * (Overview / Timeline / Delivery / Redemptions / Logs). They read the same
 * columns and ledgers the customer, sender and Business views read, so all
 * sides agree on what happened and when.
 */
import { Check, Circle, X } from "lucide-react";
import { ADMIN_TIME_ZONE } from "@/utils";

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

export const formatDateTime = (iso) =>
  iso
    ? new Date(iso).toLocaleString("en-NL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: ADMIN_TIME_ZONE })
    : "—";

/** Events in the order they happened, each done / pending / bad. */
export function buildAdminJourney(i) {
  const events = [];
  const add = (key, label, at, state = "done", detail = "") => events.push({ key, label, at, state, detail });
  const cancelled = i.status === "scheduled" && !!i.schedule_cancelled_at;

  add("purchased", "Purchased", i.created_at, "done", `${euros(i.price_paid_cents)} · by ${i.buyer_name || i.buyer_email || "buyer"}`);
  if (i.payment?.paid_at) add("paid", "Payment received", i.payment.paid_at, "done", i.payment.mollie_payment_id ?? "");

  if (i.is_gift) {
    if (i.delivery_mode === "scheduled" && i.scheduled_at) {
      if (cancelled) add("scheduled", "Scheduled delivery cancelled", i.schedule_cancelled_at, "bad");
      else if (i.status === "scheduled") add("scheduled", "Scheduled to be sent", i.scheduled_at, "pending");
      else add("scheduled", "Scheduled for", i.scheduled_at, "done");
    }
    for (const a of [...(i.delivery_attempts_log ?? [])].reverse()) {
      add(
        `attempt-${a.id}`,
        a.status === "sent" ? "Delivery email sent" : "Delivery failed",
        a.created_at,
        a.status === "sent" ? "done" : "bad",
        [a.recipient_email, a.previous_email ? `(corrected from ${a.previous_email})` : "", a.error_message].filter(Boolean).join(" ")
      );
    }
    if (!(i.delivery_attempts_log ?? []).length && i.delivered_at) add("sent", "Sent", i.delivered_at, "done");
    if (i.delivered_at && i.status !== "scheduled") {
      add("opened", i.revealed_at ? "Opened by recipient" : "Not opened yet", i.revealed_at ?? null, i.revealed_at ? "done" : "pending");
    }
  }

  for (const r of [...(i.redemptions ?? [])].reverse()) {
    if (r.result === "success") {
      add(`red-${r.id}`, i.type === "value" && r.balance_after_cents > 0 ? "Partially redeemed" : "Redeemed", r.redeemed_at, "done",
        i.type === "value" ? `${euros(r.amount_cents)} used · ${euros(r.balance_after_cents)} remaining` : "");
    } else {
      add(`red-${r.id}`, "Redemption rejected", r.redeemed_at, "bad", r.reject_reason ?? "");
    }
  }

  if (i.reaction_emoji || i.reaction_message) add("reaction", "Recipient reacted", i.reacted_at, "done", [i.reaction_emoji, i.reaction_message].filter(Boolean).join(" "));
  if (i.review?.invite_sent_at) add("review-invite", "Review invite sent", i.review.invite_sent_at, "done");
  if (i.review?.submitted_at) add("review", "Review submitted", i.review.submitted_at, "done", i.review.overall_rating != null ? `${i.review.overall_rating}/5` : "");
  if (i.status === "refunded") add("refunded", "Refunded", i.refunded_at ?? i.updated_at, "bad", euros(i.refunded_amount_cents));
  if (i.status === "expired") add("expired", "Expired", i.expires_at ?? i.updated_at, "bad");
  if (i.status === "cancelled") add("cancelled", "Cancelled", i.updated_at, "bad");

  // Real timestamps first (oldest to newest); events that have not happened yet go last.
  return events.sort((a, b) => {
    if (!a.at && !b.at) return 0;
    if (!a.at) return 1;
    if (!b.at) return -1;
    if (a.state === "pending" && b.state !== "pending") return 1;
    if (b.state === "pending" && a.state !== "pending") return -1;
    return new Date(a.at) - new Date(b.at);
  });
}

const DOT = {
  done: { icon: Check, cls: "bg-success text-white" },
  pending: { icon: Circle, cls: "bg-muted text-muted-fg" },
  bad: { icon: X, cls: "bg-destructive text-white" },
};

export function TimelinePanel({ instance }) {
  const events = buildAdminJourney(instance);
  return (
    <ol data-testid="admin-timeline" className="mt-1">
      {events.map((e, idx) => {
        const { icon: Icon, cls } = DOT[e.state];
        const last = idx === events.length - 1;
        return (
          <li key={e.key} className="relative flex gap-3 pb-4 last:pb-0">
            {!last && <span aria-hidden className="absolute left-3 top-6 h-[calc(100%-1rem)] w-0.5 -translate-x-1/2 bg-border" />}
            <span className={`z-10 flex size-6 shrink-0 items-center justify-center rounded-full ${cls}`}><Icon size={13} /></span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${e.state === "pending" ? "text-muted-fg" : "font-medium text-charcoal"}`}>{e.label}</p>
              {e.at && <p className="text-xs text-muted-fg">{formatDateTime(e.at)}</p>}
              {e.detail && <p className="mt-0.5 break-words text-xs text-charcoal">{e.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function DeliveryAttemptsList({ attempts }) {
  if (!attempts?.length) return <p className="text-xs text-muted-fg">No send attempts recorded yet.</p>;
  return (
    <div data-testid="delivery-attempts">
      {attempts.map((a) => (
        <div key={a.id} className="flex items-start justify-between gap-4 border-b border-border py-2 text-xs last:border-0">
          <div className="min-w-0">
            <span className={a.status === "sent" ? "font-medium text-success" : "font-medium text-destructive"}>{a.status === "sent" ? "Sent" : "Failed"}</span>
            <p className="break-all text-muted-fg">{a.recipient_email}{a.previous_email ? ` (was ${a.previous_email})` : ""}</p>
            {a.error_message && <p className="text-destructive">{a.error_message}</p>}
          </div>
          <span className="shrink-0 text-muted-fg">{formatDateTime(a.created_at)}</span>
        </div>
      ))}
    </div>
  );
}

/** The delivery statuses of LocalGifts 1.0 section 8, as admin reads them. */
export const DELIVERY_STATUS_LABEL = {
  ready_to_share: "Ready to share", scheduled: "Scheduled", sending: "Sending", accepted_by_email_provider: "Accepted by email provider",
  delivery_failed: "Delivery failed", cancelled: "Cancelled", gift_opened: "Gift opened", sent: "Sent (no provider confirmation)",
};
export const DELIVERY_STATUS_STYLE = {
  ready_to_share: "bg-success/10 text-success border-success/20", scheduled: "bg-gold/10 text-gold border-gold/30", sending: "bg-muted text-muted-fg border-border",
  accepted_by_email_provider: "bg-success/10 text-success border-success/20", delivery_failed: "bg-destructive/10 text-destructive border-destructive/20",
  cancelled: "bg-muted text-muted-fg border-border", gift_opened: "bg-success/10 text-success border-success/20", sent: "bg-muted text-muted-fg border-border",
};

/** Every modified or cancelled delivery: what happened, from -> to, who did it, when (LocalGifts 1.0 section 14: audit modified or cancelled deliveries). */
export function ScheduleHistoryList({ history }) {
  if (!history?.length) return <p className="text-xs text-muted-fg" data-testid="schedule-history">No changes to the schedule.</p>;
  return (
    <div data-testid="schedule-history">
      {history.map((h) => (
        <div key={h.id} className="flex items-start justify-between gap-4 border-b border-border py-2 text-xs last:border-0">
          <div className="min-w-0">
            <span className="font-medium text-charcoal">{h.event === "cancelled" ? "Cancelled" : "Rescheduled"}</span>
            <span className="text-muted-fg"> by {h.actor_type === "admin" ? "admin" : h.actor_type === "system" ? "the system" : "the sender"}</span>
            <p className="text-muted-fg">
              {h.previous_scheduled_at ? formatDateTime(h.previous_scheduled_at) : "—"}
              {h.event === "cancelled" ? " (delivery cancelled)" : ` → ${h.new_scheduled_at ? formatDateTime(h.new_scheduled_at) : "—"}`}
            </p>
          </div>
          <span className="shrink-0 text-muted-fg">{formatDateTime(h.created_at)}</span>
        </div>
      ))}
    </div>
  );
}

export function LogsPanel({ instance }) {
  const logs = instance.audit_log ?? [];
  if (!logs.length) return <p data-testid="admin-logs" className="text-xs text-muted-fg">No audit events for this Gift yet.</p>;
  return (
    <div data-testid="admin-logs">
      {logs.map((l) => (
        <div key={l.id} className="border-b border-border py-2.5 text-xs last:border-0">
          <div className="flex items-start justify-between gap-4">
            <span className="font-medium text-charcoal">{String(l.action).replaceAll("_", " ")}</span>
            <span className="shrink-0 text-muted-fg">{formatDateTime(l.created_at)}</span>
          </div>
          <p className="text-muted-fg">by {l.actor_type}{l.actor_id ? ` · ${String(l.actor_id).slice(0, 8)}` : ""}</p>
          {l.reason && <p className="text-charcoal">{l.reason}</p>}
          {l.metadata && Object.keys(l.metadata).length > 0 && (
            <pre className="mt-1 overflow-x-auto rounded bg-surface-muted p-2 text-[11px] text-muted-fg">{JSON.stringify(l.metadata, null, 1)}</pre>
          )}
        </div>
      ))}
    </div>
  );
}

// A3 + A4 (18 Nov 2026): Home Delivery order attempts of one Gift, read-only, with their committed events. Delivery is not redemption.
const ORDER_STATUS_LABEL = {
  requested: "Awaiting acceptance", confirmed: "Accepted", preparing: "Preparing", on_the_way: "On the way", delivered: "Delivered",
  declined: "Order declined", expired: "Not accepted in time", cancelled: "Order canceled", delivery_issue: "Delivery issue", completed: "Delivery completed",
};

export function DeliveryOrdersPanel({ orders }) {
  if (!orders?.length) return null;
  return (
    <div className="space-y-3" data-testid="admin-delivery-orders">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-fg">Home delivery orders</p>
      {orders.map((o) => (
        <div key={o.id} className="space-y-1.5 rounded-lg border border-border p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-charcoal">{o.reference ?? o.id.slice(0, 8)}</span>
            <span className="text-xs font-medium">{ORDER_STATUS_LABEL[o.status] ?? o.status}</span>
          </div>
          <p className="text-xs text-muted-fg">
            {o.preferred_date} {o.window_start}–{o.window_end}
            {o.agreed_date ? ` · agreed ${o.agreed_date} ${o.agreed_window_start}–${o.agreed_window_end}` : ""}
            {o.full_postcode ? ` · ${[o.street, o.house_number].filter(Boolean).join(" ")}, ${o.full_postcode} ${o.city ?? ""}` : ""}
          </p>
          <ol className="space-y-0.5">
            {(o.events ?? []).map((e) => (
              <li key={`${e.status}-${e.at}`} className="flex justify-between gap-2 text-xs">
                <span>{e.status === "requested" ? "Order placed" : ORDER_STATUS_LABEL[e.status] ?? e.status} <span className="text-muted-fg">({e.actor})</span>{e.note ? ` — ${e.note}` : ""}</span>
                <span className="text-muted-fg">{formatDateTime(e.at)}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
