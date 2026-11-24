"use client";

import { Badge } from "@/components/ui/badge";

// Live preview of how the location's public listing reads as the partner
// edits it. Only shows fields that are actually true/settable in this
// scope — no fabricated "Premium coffee"/"Local"/"Open now" chips, since
// nothing in this feature computes or lets a partner set those.
export default function LocationPreviewCard({ image, name, category, city, description, active }) {
  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <p className="text-sm font-semibold text-charcoal">Public profile preview</p>

      <div className="aspect-video overflow-hidden rounded-md border border-border bg-surface-muted">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted-fg">No image yet</div>
        )}
      </div>

      <div>
        <p className="text-base font-semibold text-charcoal">{name || "Location name"}</p>
        {(category || city) && (
          <p className="text-xs text-muted-fg">{[category, city].filter(Boolean).join(" · ")}</p>
        )}
      </div>

      {description && <p className="text-sm text-muted-fg">{description}</p>}

      <div className="flex items-center justify-between border-t border-border pt-3">
        <span className="text-xs font-medium text-muted-fg">Status</span>
        <Badge
          variant="outline"
          className={active ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-border bg-surface-muted text-muted-fg"}
        >
          {active ? "ACTIVE" : "HIDDEN"}
        </Badge>
      </div>
    </div>
  );
}
