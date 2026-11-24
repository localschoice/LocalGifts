"use client";

import { Loader2, Pencil, Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GIFT_TYPE_LABELS, GIFT_CATEGORY_LABELS } from "@/lib/validations/lgGift";

const STATUS_BADGE_CLASS = {
  draft: "border-border bg-surface-muted text-muted-fg",
  published: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  paused: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
};

// draft → published ⇄ paused — mirrors business.lg.service.js's
// ALLOWED_STATUS_TRANSITIONS on the backend.
const NEXT_ACTIONS = {
  draft: [{ status: "published", label: "Publish" }],
  published: [{ status: "paused", label: "Pause" }],
  paused: [{ status: "published", label: "Resume" }],
};

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");

export default function LgGiftsTable({ gifts, isLoading, onEdit, onStatusChange, onDuplicate, isChangingStatus }) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-16">
        <Loader2 className="animate-spin text-muted-fg" size={24} />
      </div>
    );
  }

  if (!gifts.length) {
    return (
      <div className="rounded-lg border border-dashed border-border p-10 text-center">
        <p className="text-sm text-muted-fg">No gifts in this tab yet.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-muted text-xs font-medium uppercase tracking-wide text-muted-fg">
            <th className="px-4 py-3">Gift</th>
            <th className="px-4 py-3">Type</th>
            <th className="px-4 py-3">Category</th>
            <th className="px-4 py-3">Price</th>
            <th className="px-4 py-3">Sold</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {gifts.map((gift) => {
            const actions = NEXT_ACTIONS[gift.status] ?? [];
            return (
              <tr key={gift.id} className="border-b border-border last:border-0 hover:bg-surface-muted/60">
                <td className="px-4 py-3 font-medium text-charcoal">{gift.title_en || gift.title_nl}</td>
                <td className="px-4 py-3">
                  <Badge variant="outline">{GIFT_TYPE_LABELS[gift.type] ?? gift.type}</Badge>
                </td>
                <td className="px-4 py-3 text-muted-fg">{GIFT_CATEGORY_LABELS[gift.category] ?? gift.category}</td>
                <td className="px-4 py-3 text-muted-fg">
                  {euros(gift.price_cents)}
                  {gift.type === "value" && <span className="text-xs"> → {euros(gift.value_cents)} value</span>}
                </td>
                <td className="px-4 py-3 text-muted-fg">{gift.quantity_sold}{gift.quantity_limit ? ` / ${gift.quantity_limit}` : ""}</td>
                <td className="px-4 py-3">
                  <Badge variant="outline" className={STATUS_BADGE_CLASS[gift.status] ?? ""}>
                    {gift.status.toUpperCase()}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1.5">
                    <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => onEdit(gift)}>
                      <Pencil size={13} /> Edit
                    </Button>
                    <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => onDuplicate(gift)}>
                      <Copy size={13} /> Duplicate
                    </Button>
                    {actions.map((a) => (
                      <Button
                        key={a.status}
                        size="sm"
                        variant="outline"
                        disabled={isChangingStatus}
                        className="cursor-pointer"
                        onClick={() => onStatusChange(gift, a.status)}
                      >
                        {a.label}
                      </Button>
                    ))}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
