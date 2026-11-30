"use client";

/**
 * One Google listing link (client answer 4, 30 Nov 2026): our name / address next to Google's, why it was (not) linked, and the Admin
 * actions that fit its status. Used by the business page (GiveGooglePlaceEditor) and the Google listings queue.
 */
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const LINK_STATUS_LABEL = {
  auto: "Linked automatically",
  approved: "Approved",
  pending: "To check",
  rejected: "Rejected",
  unlinked: "Unlinked",
};
const STATUS_CLASS = {
  auto: "border-success/30 bg-success/10 text-success",
  approved: "border-success/30 bg-success/10 text-success",
  pending: "border-gold/50 bg-gold/10 text-charcoal",
  rejected: "border-destructive/30 bg-destructive/10 text-destructive",
  unlinked: "border-border bg-surface-muted text-muted-fg",
};
const REASON_LABEL = {
  name_and_address: "Name and address match",
  name_and_distance: "Name matches, within 100 m",
  name_only: "Only the name matches",
  address_differs: "Name matches, but the address differs",
  address_only: "Only the address matches (another business at this address?)",
  too_far: "Name matches, but more than 500 m away",
  name_differs: "Name and address do not match",
};
const SOURCE_LABEL = { auto: "Found automatically", business: "Picked by the business", admin: "Picked by Admin" };

const mapsUrl = (placeId, name) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name || "Google")}&query_place_id=${encodeURIComponent(placeId)}`;

/**
 * @param {{ link: object, ours?: object, busy?: boolean, onDecide?: (decision) => void, showBusiness?: boolean, businessHref?: string }} props
 */
export default function GoogleLinkCard({ link, ours, busy = false, onDecide, businessHref }) {
  const s = link.status;
  const actions = {
    approve: s === "auto" || s === "pending" || s === "rejected" || s === "unlinked",
    reject: s !== "rejected",
    unlink: s === "auto" || s === "approved",
  };
  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface p-3" data-testid="google-link-card" data-status={s}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium", STATUS_CLASS[s])} data-testid="google-link-status">{LINK_STATUS_LABEL[s] ?? s}</span>
        {link.match_reason && <span className="text-xs text-muted-fg">{REASON_LABEL[link.match_reason] ?? link.match_reason}</span>}
        {link.distance_m != null && <span className="text-xs text-muted-fg">{`${link.distance_m} m away`}</span>}
        {link.source && <span className="text-xs text-muted-fg">{SOURCE_LABEL[link.source] ?? link.source}</span>}
        {businessHref && <a href={businessHref} className="ml-auto text-xs font-medium text-charcoal underline-offset-2 hover:underline">Open business</a>}
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="min-w-0 rounded-md bg-surface-muted px-3 py-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-fg">LocalGifts</p>
          <p className="truncate text-sm font-semibold text-charcoal" data-no-translate>{ours?.name ?? "—"}</p>
          <p className="text-xs text-muted-fg" data-no-translate>{[ours?.address, ours?.postcode && !String(ours?.address ?? "").includes(ours.postcode) ? ours.postcode : null].filter(Boolean).join(", ") || "—"}</p>
        </div>
        <div className="min-w-0 rounded-md bg-surface-muted px-3 py-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-fg">Google</p>
          <p className="truncate text-sm font-semibold text-charcoal" data-no-translate data-testid="google-link-google-name">{link.google_name ?? link.place_id}</p>
          <p className="text-xs text-muted-fg" data-no-translate>{link.google_address ?? "—"}</p>
          <a href={mapsUrl(link.place_id, link.google_name)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-gold hover:underline">Google Maps <ExternalLink size={11} aria-hidden="true" /></a>
        </div>
      </div>
      {link.decision_note && link.decision_note !== "replaced" && <p className="text-xs text-muted-fg" data-no-translate>{link.decision_note}</p>}
      {link.decision_note === "replaced" && <p className="text-xs text-muted-fg">Replaced by another listing.</p>}
      {onDecide && (
        <div className="flex flex-wrap items-center gap-2">
          {actions.approve && (
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" disabled={busy} onClick={() => onDecide("approve")} data-testid="google-link-approve">
              {s === "rejected" || s === "unlinked" ? "Link again" : "Approve"}
            </Button>
          )}
          {actions.reject && (
            <Button size="sm" variant="outline" className="cursor-pointer" disabled={busy} onClick={() => onDecide("reject")} data-testid="google-link-reject">Reject</Button>
          )}
          {actions.unlink && (
            <Button size="sm" variant="outline" className="cursor-pointer" disabled={busy} onClick={() => onDecide("unlink")} data-testid="google-link-unlink">Unlink</Button>
          )}
          {busy && <Loader2 size={14} className="animate-spin text-muted-fg" aria-hidden="true" />}
        </div>
      )}
    </div>
  );
}
