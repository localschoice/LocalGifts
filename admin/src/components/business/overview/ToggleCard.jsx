"use client";

import { cn } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";

// The 4 switch cards in the Overview toolbar (Orders open, Pickup, Delivery,
// Busy mode). `highlight` gives the primary "Orders open" card the stronger
// gold treatment the design uses to set it apart from the plain channel toggles.
export function ToggleCard({ label, description, checked, onCheckedChange, disabled, highlight }) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-lg border p-4",
        highlight && checked ? "border-gold/40 bg-gold/10" : "border-border bg-surface"
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-charcoal">{label}</p>
        <p className="truncate text-xs text-muted-fg">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} className="cursor-pointer shrink-0" />
    </div>
  );
}

// The read-only "Prep time" toolbar card — no switch, just the current
// effective estimate (bumped while Busy mode is active).
export function PrepTimeCard({ minutes, busyModeActive }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <p className="text-sm font-semibold text-charcoal">Prep time</p>
      <p className="mt-1.5 text-xl font-semibold text-charcoal">{minutes != null ? `${minutes} min` : "—"}</p>
      <p className="text-xs text-muted-fg">{busyModeActive ? "Extended — Busy mode active" : "Current estimate"}</p>
    </div>
  );
}
