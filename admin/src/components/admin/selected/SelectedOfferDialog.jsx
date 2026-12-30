"use client";

/**
 * Selected · Haarlem 30: the personal platform offer for one business (client update, 28 Dec 2026; migration 278).
 * Four internal levels (months free in year one). The offer stays hidden until staff (1) record the completed conversation and then
 * (2) show it on the business's current personal link. Changing the level, hiding, or replacing / revoking the link hides it again.
 * No email is sent and nothing is billed: "Ik heb interesse" only arrives as a reply.
 */
import { useState } from "react";
import { Eye, EyeOff, MessageSquareText, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useChangeSelectedOffer, useSelectedOfferHistory } from "@/hooks/useSelectedHaarlem";

export const OFFER_LEVELS = [
  { months: 12, label: "Founding Partner" },
  { months: 9, label: "Premium Selected" },
  { months: 6, label: "Plus Selected" },
  { months: 3, label: "Selected" },
];
export const euro = (cents) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100);
const firstYear = (months) => (12 - months) * 825;
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

const ERRORS = {
  offer_changed: "Someone else changed this offer. The latest version is shown; check it and try again.",
  conversation_required: "Record the conversation first.",
  active_link_required: "Create an active personal link for this business first.",
  already_talked: "The conversation was already recorded.",
  already_visible: "The offer is already visible.",
  already_hidden: "The offer is already hidden.",
};
const OPS = { edit: "Saved", talk: "Conversation recorded", publish: "Shown", hide: "Hidden", revoke: "Hidden (link replaced or revoked)" };

/** Short status used in the table and the dialog. */
export function offerStatus(offer) {
  if (!offer) return { key: "none", label: "–" };
  if (offer.visible && offer.requested_at) return { key: "interest", label: "Interest received" };
  if (offer.visible) return { key: "visible", label: "Offer visible" };
  if (offer.talked_at) return { key: "talked", label: "Conversation recorded" };
  return { key: "hidden", label: "Offer hidden" };
}

export function OfferDialog({ row, onClose, onPreview }) {
  const offer = row.offer;
  const change = useChangeSelectedOffer();
  const history = useSelectedOfferHistory(row.slug);
  const [months, setMonths] = useState(offer.months);
  const [seenVersion, setSeenVersion] = useState(offer.version);
  const [confirmTalk, setConfirmTalk] = useState(false);
  // A newer version (saved here, by a colleague, or hidden by a link change) resets the level picker to what is stored.
  if (seenVersion !== offer.version) { setSeenVersion(offer.version); setMonths(offer.months); }
  const dirty = months !== offer.months;
  const linkActive = row.link?.state === "active";
  const status = offerStatus(offer);
  const errorCode = change.error?.data?.error;

  const run = (op) => change.mutate({ slug: row.slug, op, version: offer.version, months: op === "edit" ? months : undefined }, {
    onSuccess: () => { setConfirmTalk(false); history.refetch(); },
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg" data-testid="selected-offer-dialog">
        <DialogHeader>
          <DialogTitle>Offer for {row.name}</DialogTitle>
          <DialogDescription>
            Internal only until you show it. The business sees just its own terms, never the level name.
          </DialogDescription>
        </DialogHeader>

        <p className="flex items-center gap-2 text-sm font-medium text-charcoal" data-testid="selected-offer-status">
          <span className={`size-2 rounded-full ${offer.visible ? "bg-success" : "bg-muted-fg"}`} aria-hidden="true" />
          {status.label}
          {offer.visible && offer.requested_at && <span className="font-normal text-muted-fg">· {fmt(offer.requested_at)}</span>}
        </p>

        <fieldset className="space-y-2" disabled={change.isPending}>
          <legend className="mb-1 text-sm font-medium text-charcoal">Internal level</legend>
          {OFFER_LEVELS.map((l) => (
            <label
              key={l.months}
              className={`flex cursor-pointer items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm ${months === l.months ? "border-primary bg-primary/5" : "border-border"}`}
              data-testid={`selected-offer-level-${l.months}`}
            >
              <span className="flex items-center gap-2.5">
                <input type="radio" name="offer-level" value={l.months} checked={months === l.months} onChange={() => setMonths(l.months)} className="accent-primary" />
                <span><span className="font-medium text-charcoal">{l.label}</span> · <span>{l.months} months free</span></span>
              </span>
              <span className="tabular-nums text-charcoal">{euro(firstYear(l.months))}</span>
            </label>
          ))}
        </fieldset>

        <div className="rounded-md border border-border bg-muted/40 p-3 text-sm text-charcoal" data-testid="selected-offer-summary">
          <p><span className="font-medium">{months} months free</span> · <span className="font-medium" data-testid="selected-offer-total">{euro(firstYear(months))}</span> <span>first year</span></p>
          <p className="text-xs text-muted-fg">Regular {euro(offer.annual_cents)} per year on renewal. All amounts excl. VAT. No automatic renewal.</p>
        </div>

        {dirty && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => run("edit")} disabled={change.isPending} data-testid="selected-offer-save">Save offer</Button>
            <Button size="sm" variant="ghost" onClick={() => setMonths(offer.months)} disabled={change.isPending}>Undo</Button>
            {offer.visible && <p className="text-xs text-amber-700">Saving hides the visible offer. Show it again afterwards.</p>}
          </div>
        )}

        <section className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-medium text-charcoal">1. Conversation</h3>
          {offer.talked_at ? (
            <p className="text-sm text-charcoal" data-testid="selected-offer-talked">
              <span>Conversation recorded on</span> {fmt(offer.talked_at)}{offer.talked_by ? <> · {offer.talked_by}</> : null}
            </p>
          ) : confirmTalk ? (
            <div className="space-y-2">
              <p className="text-sm text-charcoal">Did you really speak with the owner? This is recorded with your name and cannot be undone. The offer stays hidden.</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => run("talk")} disabled={change.isPending} data-testid="selected-offer-talk-confirm">Yes, we spoke</Button>
                <Button size="sm" variant="outline" onClick={() => setConfirmTalk(false)} disabled={change.isPending}>Cancel</Button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-fg">Spoke with the owner? Record it here. The offer stays hidden. A reply, a callback request or a reply status does not count as a conversation.</p>
              <Button size="sm" variant="outline" onClick={() => setConfirmTalk(true)} disabled={change.isPending || dirty} data-testid="selected-offer-talk">
                <MessageSquareText className="size-4" aria-hidden="true" /> Record conversation
              </Button>
            </>
          )}
        </section>

        <section className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-medium text-charcoal">2. Show the offer</h3>
          {offer.visible ? (
            <>
              <p className="text-sm text-charcoal">The business sees this offer when it opens its personal link with #aanbod at the end. No email was sent.</p>
              <p className="text-xs text-muted-fg">
                Send the personal link you already shared with #aanbod added at the end (LocalGifts stores no copy of it). Without #aanbod the link opens the invitation. Replacing the link hides the offer.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => onPreview(row.slug, { offer: true })} data-testid="selected-offer-view">
                  <Eye className="size-4" aria-hidden="true" /> View offer
                </Button>
                <Button size="sm" variant="ghost" onClick={() => run("hide")} disabled={change.isPending} data-testid="selected-offer-hide">
                  <EyeOff className="size-4" aria-hidden="true" /> Hide offer
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-fg">
                After the conversation, the offer appears on the business&rsquo;s personal invitation page. No email is sent.
              </p>
              {!linkActive && <p className="text-xs text-amber-700" data-testid="selected-offer-needs-link">Create an active personal link first (or replace an expired one), then show the offer.</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => run("publish")} disabled={change.isPending || dirty || !offer.talked_at || !linkActive} data-testid="selected-offer-publish">
                  <Send className="size-4" aria-hidden="true" /> Show offer
                </Button>
                <Button size="sm" variant="outline" onClick={() => onPreview(row.slug, { offer: true })} data-testid="selected-offer-preview">
                  <Eye className="size-4" aria-hidden="true" /> Preview offer
                </Button>
              </div>
            </>
          )}
        </section>

        {change.isError && (
          <p role="alert" className="text-sm text-red-600" data-testid="selected-offer-error">{ERRORS[errorCode] ?? "Could not save. Nothing was changed."}</p>
        )}

        {history.data?.history?.length > 0 && (
          <details className="border-t border-border pt-3 text-xs text-muted-fg">
            <summary className="cursor-pointer text-sm text-charcoal">History</summary>
            <ul className="mt-2 space-y-1" data-testid="selected-offer-history">
              {history.data.history.map((h) => (
                <li key={h.version}>{fmt(h.at)} · <span>{OPS[h.operation] ?? h.operation}</span> · {h.months} <span>months</span> · {h.actor === "system" ? <span>system</span> : h.actor}</li>
              ))}
            </ul>
          </details>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} data-testid="selected-offer-close">Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
