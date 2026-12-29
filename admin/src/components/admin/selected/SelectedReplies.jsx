"use client";

/**
 * Selected · Haarlem 30: replies from the personal invitation links. A reply is a request to talk, never an approval, listing,
 * order or payment. Staff mark it contacted / closed and keep a short internal note. An "interest" reply comes from a released
 * personal offer and keeps the price the business saw at that moment.
 */
import { useState } from "react";
import { Phone, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useUpdateSelectedReply } from "@/hooks/useSelectedHaarlem";
import { CHANNELS, OUTCOMES } from "@/components/admin/selected/SelectedContactDialog";

const STATUS = { new: "New", contacted: "Contacted", closed: "Closed" };
const STATUS_STYLE = {
  new: "border-primary/30 bg-primary/10 text-primary",
  contacted: "border-amber-300 bg-amber-50 text-amber-800",
  closed: "border-border bg-muted text-muted-fg",
};
const fmt = (iso) => new Date(iso).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const euro = (cents) => (cents == null ? "Price open" : new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(cents / 100));
const levelOf = (m) => ({ 12: "Founding Partner", 9: "Premium Selected", 6: "Plus Selected", 3: "Selected" })[m] ?? "";
const slotText = (s) => `${s.days.join(", ") || "Any day"}${s.from ? ` ${s.from}–${s.to}` : ""}`;

function Idea({ idea, proposal }) {
  return (
    <li className="rounded-md border border-border p-3" data-testid="selected-reply-idea">
      <p className="text-xs uppercase tracking-wide text-muted-fg">{proposal?.tag ?? idea.key}</p>
      <p className="text-sm font-medium text-charcoal">{proposal?.title ?? idea.key}</p>
      {idea.discuss || !idea.gift ? (
        <p className="mt-1 text-sm text-charcoal">Wants to come up with the Gift together.</p>
      ) : (
        <div className="mt-1 space-y-0.5 text-sm text-charcoal">
          <p><span className="font-medium">{idea.gift.name}</span> · {euro(idea.gift.priceCents)}</p>
          <p className="text-muted-fg">{idea.gift.text}</p>
          {idea.gift.slots.length > 0 && <p><span>Times</span>: {idea.gift.slots.map(slotText).join(" · ")}</p>}
          {idea.gift.note && <p><span>Wishes</span>: {idea.gift.note}</p>}
        </div>
      )}
    </li>
  );
}

function Reply({ reply, highlight }) {
  const update = useUpdateSelectedReply();
  const [note, setNote] = useState(reply.staff_note ?? "");
  const p = reply.payload;
  const callbackOnly = p.kind === "callback";
  const interest = p.kind === "interest";
  const ideas = p.ideas ?? [];

  return (
    <article
      id={`reply-${reply.id}`}
      className={`rounded-lg border bg-surface p-4 ${highlight ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
      data-testid="selected-reply"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-charcoal">
            {reply.name}
            {reply.is_test && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Test</span>}
          </p>
          <p className="text-xs text-muted-fg">
            {fmt(reply.created_at)} · {interest ? <span>Interest in the personal offer</span> : callbackOnly ? <span>Callback request</span> : <><span>Ideas to discuss</span>: {ideas.length}</>}
            {!reply.current_revision && <> · <span>sent for an earlier version of the invitation</span></>}
          </p>
        </div>
        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[reply.status]}`} data-testid="selected-reply-status">{STATUS[reply.status]}</span>
      </header>

      <div className="mt-3 grid gap-1 text-sm text-charcoal">
        {reply.erased_at && <p className="text-xs text-muted-fg" data-testid="selected-reply-erased">Contact details deleted (90 days without contact, or on request).</p>}
        {p.name && <p><span>Name</span>: {p.name}</p>}
        {p.email && <p className="flex items-center gap-1.5"><Mail className="size-4 text-muted-fg" aria-hidden="true" /><a className="underline" href={`mailto:${p.email}`}>{p.email}</a></p>}
        {p.callback && p.phone && (
          <p className="flex items-center gap-1.5"><Phone className="size-4 text-muted-fg" aria-hidden="true" /><a className="underline" href={`tel:${p.phone}`}>{p.phone}</a> <span className="text-muted-fg">(<span>Call back</span>{p.time ? `: ${p.time}` : ""})</span></p>
        )}
        {p.comment && <p><span>Wishes</span>: {p.comment}</p>}
        {p.later && <p>Also wants to hear more about selling Gifts through LocalGifts.</p>}
      </div>

      {interest && p.offer && (
        <div className="mt-3 rounded-md border border-border p-3 text-sm text-charcoal" data-testid="selected-reply-offer">
          <p><span>Offer shown</span>: <span className="font-medium">{levelOf(p.offer.months)}</span> · {p.offer.months} <span>months free</span> · {euro(p.offer.firstYearCents)} <span>first year</span></p>
          <p className="text-xs text-muted-fg">
            Regular {euro(p.offer.annualCents)} per year on renewal, excl. VAT. Non-binding: no subscription or payment has started. Contact the owner through the details from your conversation.
          </p>
        </div>
      )}

      {ideas.length > 0 && (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {ideas.map((idea) => <Idea key={idea.key} idea={idea} proposal={reply.proposals[idea.key]} />)}
        </ul>
      )}

      <div className="mt-3 space-y-2 border-t border-border pt-3">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} rows={2} placeholder="Internal note (not shown to the business)" data-testid="selected-reply-note" />
        <div className="flex flex-wrap gap-2">
          {Object.entries(STATUS).map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={reply.status === key ? "default" : "outline"}
              disabled={update.isPending}
              onClick={() => update.mutate({ id: reply.id, status: key, staff_note: note })}
              data-testid={`selected-reply-set-${key}`}
            >
              {label}
            </Button>
          ))}
          <Button size="sm" variant="ghost" disabled={update.isPending || note === (reply.staff_note ?? "")} onClick={() => update.mutate({ id: reply.id, staff_note: note })} data-testid="selected-reply-save-note">
            Save note
          </Button>
        </div>
        {update.isError && <p role="alert" className="text-sm text-red-600">Could not save. Try again.</p>}
        {reply.updated_by && <p className="text-xs text-muted-fg"><span>Last updated by</span> {reply.updated_by}</p>}
      </div>
    </article>
  );
}

// A reply staff recorded themselves (phone call, email, visit).
function StaffContact({ contact: c }) {
  return (
    <article className="rounded-lg border border-border bg-surface p-4" data-testid="selected-contact">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-charcoal">
            {c.name}
            {c.is_test && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Test</span>}
          </p>
          <p className="text-xs text-muted-fg">{fmt(c.occurred_at)} · <span>{CHANNELS[c.channel]}</span> · <span>recorded by</span> {c.recorded_by}</p>
        </div>
        <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-charcoal" data-testid="selected-contact-outcome-badge">{OUTCOMES[c.outcome]}</span>
      </header>
      <div className="mt-3 grid gap-1 text-sm text-charcoal">
        {c.erased_at && <p className="text-xs text-muted-fg">Contact details deleted (90 days without contact, or on request).</p>}
        {c.contact_name && <p><span>Name</span>: {c.contact_name}</p>}
        {c.contact_phone && <p className="flex items-center gap-1.5"><Phone className="size-4 text-muted-fg" aria-hidden="true" /><a className="underline" href={`tel:${c.contact_phone}`}>{c.contact_phone}</a></p>}
        {c.contact_email && <p className="flex items-center gap-1.5"><Mail className="size-4 text-muted-fg" aria-hidden="true" /><a className="underline" href={`mailto:${c.contact_email}`}>{c.contact_email}</a></p>}
        {c.note && <p className="whitespace-pre-line">{c.note}</p>}
      </div>
    </article>
  );
}

export function SelectedReplies({ replies, contacts = [], highlightId }) {
  if (!replies.length && !contacts.length) return <p className="text-sm text-muted-fg" data-testid="selected-replies-empty">No replies yet.</p>;
  const items = [
    ...replies.map((r) => ({ at: r.created_at, key: `r:${r.id}:${r.updated_at ?? ""}`, node: <Reply reply={r} highlight={r.id === highlightId} /> })),
    ...contacts.map((c) => ({ at: c.occurred_at, key: `c:${c.id}`, node: <StaffContact contact={c} /> })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  return (
    <div className="space-y-3">
      {items.map((it) => <div key={it.key}>{it.node}</div>)}
    </div>
  );
}
