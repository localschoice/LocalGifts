"use client";

/**
 * LocalGifts for Kids, phase 0 (client handoff V2.0; client answers 10 Dec 2026). Three blocks:
 *  1. the global switch + region threshold (default 15 approved Gifts from 5 businesses), plus who may see Kids while it is not public
 *     (client 28 Dec 2026: Kids stays publicly off; the preview list = signed-in customer emails that can open it);
 *  2. regions: live state with counts and the Admin override (auto / always on / off);
 *  3. the Kids Gift review: Gifts the shared tags suggest, and every reviewed Gift. A Gift is in Kids only when approved here.
 * Everything is enforced by the backend (services/kids.service.js); this page only edits.
 */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { useKidsReviews, useKidsSettings, useSaveKidsReview, useSaveKidsSettings, useSetKidsRegionMode } from "@/hooks/useKids";

const MODES = [["auto", "Automatic (threshold)"], ["on", "Always on"], ["off", "Off"]];
const STATUSES = [["suggested", "Suggested by tags"], ["uncertain", "Uncertain"], ["approved", "Approved"], ["rejected", "Rejected"]];
const AGE_BANDS = ["0-3", "4-6", "7-9", "10-12", "13-17"];
const SUPERVISION = [["", "Not set"], ["none", "Not needed"], ["recommended", "Recommended"], ["required", "Required"]];
const ACTIVITIES = ["adventure", "create", "party", "animals", "treats", "play", "learn", "together"];
const errText = (e) => e?.data?.error ?? e?.message ?? "Something went wrong";

function Switch() {
  const { data, isLoading, isError } = useKidsSettings();
  if (isError) return <p className="text-sm text-destructive">Could not load the Kids settings.</p>;
  if (isLoading || !data) return <p className="text-sm text-muted-fg"><Loader2 className="mr-2 inline size-4 animate-spin" />Loading…</p>;
  return <SwitchForm key={JSON.stringify(data.settings)} saved={data.settings} migrationMissing={data.migration_missing} />;
}

function SwitchForm({ saved, migrationMissing }) {
  const save = useSaveKidsSettings();
  const [form, setForm] = useState({ min_gifts: saved.min_gifts, min_businesses: saved.min_businesses });
  const [confirmOn, setConfirmOn] = useState(false);
  const [error, setError] = useState("");
  const run = async (body) => {
    setError("");
    try { await save.mutateAsync(body); setConfirmOn(false); } catch (e) { setError(errText(e)); }
  };
  const dirty = form.min_gifts !== saved.min_gifts || form.min_businesses !== saved.min_businesses;
  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4" data-testid="kids-switch">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-charcoal">Kids world</h2>
          <p className="text-sm text-muted-fg">
            {!saved.enabled ? "Off: no Kids link, no Kids catalogue anywhere. The regular app is unchanged."
              : saved.public ? "Public: live regions show the Kids world and the “for kids.” link to everyone."
                : "Preview only: hidden from the public; only the preview accounts below see Kids (signed in)."}
          </p>
        </div>
        <span data-testid="kids-state" className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${saved.enabled && saved.public ? "border-success/30 bg-success/10 text-success" : saved.enabled ? "border-warning/30 bg-warning/10 text-warning" : "border-border bg-surface-muted text-muted-fg"}`}>
          {!saved.enabled ? "Off" : saved.public ? "Public" : "Preview only"}
        </span>
      </div>
      {migrationMissing && <p className="text-sm text-destructive">Database update 270 is not applied yet.</p>}
      {saved.enabled ? (
        <button type="button" data-testid="kids-turn-off" onClick={() => run({ enabled: false })} disabled={save.isPending} className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">Turn Kids off</button>
      ) : confirmOn ? (
        <div className="space-y-2 rounded-lg border border-border bg-surface-muted p-3 text-sm">
          <p className="text-charcoal">Turn the Kids world on? It stays hidden from the public: only the preview accounts below can open it, in regions that meet the threshold or are set to “Always on”.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirmOn(false)} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm cursor-pointer">Cancel</button>
            <button type="button" data-testid="kids-confirm-on" onClick={() => run({ enabled: true, confirm: true })} disabled={save.isPending} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer">Yes, turn Kids on</button>
          </div>
        </div>
      ) : (
        <button type="button" data-testid="kids-turn-on" onClick={() => setConfirmOn(true)} disabled={migrationMissing} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer">Turn Kids on…</button>
      )}
      {saved.enabled && <PublicAndPreview saved={saved} run={run} pending={save.isPending} />}
      <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3 text-sm">
        <p className="w-full text-muted-fg">A region in “Automatic” opens when it has at least this many approved Kids Gifts from this many different businesses.</p>
        <label className="flex items-center gap-2">Approved Gifts
          <input type="number" min={0} max={1000} value={form.min_gifts} data-testid="kids-min-gifts" onChange={(e) => setForm({ ...form, min_gifts: Number(e.target.value) })} className="w-20 rounded-md border border-border bg-surface px-2 py-1" />
        </label>
        <label className="flex items-center gap-2">Businesses
          <input type="number" min={0} max={1000} value={form.min_businesses} data-testid="kids-min-businesses" onChange={(e) => setForm({ ...form, min_businesses: Number(e.target.value) })} className="w-20 rounded-md border border-border bg-surface px-2 py-1" />
        </label>
        <button type="button" data-testid="kids-save-threshold" onClick={() => run(form)} disabled={!dirty || save.isPending} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer">Save</button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

/** Public switch (with confirmation) and the preview list: signed-in customer emails that see Kids while it is not public. */
function PublicAndPreview({ saved, run, pending }) {
  const [emails, setEmails] = useState((saved.preview_emails ?? []).join("\n"));
  const [confirmPublic, setConfirmPublic] = useState(false);
  const list = emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);
  const dirty = list.join("\n").toLowerCase() !== (saved.preview_emails ?? []).join("\n");
  return (
    <div className="space-y-3 border-t border-border pt-3 text-sm" data-testid="kids-preview">
      <div className="flex flex-wrap items-center gap-2">
        {saved.public ? (
          <button type="button" data-testid="kids-make-private" onClick={() => run({ public: false })} disabled={pending} className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">Hide from the public (preview only)</button>
        ) : confirmPublic ? (
          <div className="w-full space-y-2 rounded-lg border border-border bg-surface-muted p-3">
            <p className="text-charcoal">Make Kids public? Everyone in a live region then sees the Kids world and the “for kids.” link.</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmPublic(false)} className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm cursor-pointer">Cancel</button>
              <button type="button" data-testid="kids-confirm-public" onClick={async () => { await run({ public: true, confirm: true }); setConfirmPublic(false); }} disabled={pending} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer">Yes, make Kids public</button>
            </div>
          </div>
        ) : (
          <button type="button" data-testid="kids-make-public" onClick={() => setConfirmPublic(true)} className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted cursor-pointer">Make Kids public…</button>
        )}
      </div>
      <label className="block space-y-1">
        <span className="font-medium text-charcoal">Preview accounts</span>
        <span className="block text-muted-fg">Customer account emails (one per line, max 50) that see Kids while it is not public. They must be signed in.</span>
        <textarea rows={3} value={emails} onChange={(e) => setEmails(e.target.value)} data-testid="kids-preview-emails" className="w-full max-w-md rounded-md border border-border bg-surface px-2 py-1 font-mono text-xs" placeholder="name@example.nl" />
      </label>
      <button type="button" data-testid="kids-save-preview" onClick={() => run({ preview_emails: list })} disabled={!dirty || pending} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer">Save preview accounts</button>
    </div>
  );
}

function Regions() {
  const { data, isLoading } = useKidsSettings();
  const setMode = useSetKidsRegionMode();
  const [error, setError] = useState("");
  if (isLoading || !data) return null;
  const regions = [...(data.regions ?? [])].filter((r) => r.is_active || r.kids_mode !== "auto" || r.approved_gifts > 0);
  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4" data-testid="kids-regions">
      <div>
        <h2 className="text-base font-semibold text-charcoal">Regions</h2>
        <p className="text-sm text-muted-fg">Active regions and any region with Kids Gifts. Threshold: {data.settings.min_gifts} Gifts from {data.settings.min_businesses} businesses.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-left text-xs text-muted-fg"><tr><th className="py-1.5">Region</th><th>Approved Gifts</th><th>Businesses</th><th>Threshold</th><th>Kids</th><th>Mode</th></tr></thead>
          <tbody>
            {regions.map((r) => (
              <tr key={r.id} className="border-t border-border" data-testid={`kids-region-${r.slug ?? r.id}`}>
                <td className="py-1.5 font-medium text-charcoal">{r.name}{!r.is_active && <span className="ml-1 text-xs text-muted-fg">(region off)</span>}</td>
                <td className="tabular-nums">{r.approved_gifts}</td>
                <td className="tabular-nums">{r.businesses}</td>
                <td>{r.threshold_met ? "Met" : "Not met"}</td>
                <td><span className={r.live ? "font-medium text-success" : "text-muted-fg"}>{r.live ? "Live" : "Not live"}</span></td>
                <td>
                  <select value={r.kids_mode} aria-label={`Kids mode for ${r.name}`} disabled={setMode.isPending}
                    onChange={async (e) => { setError(""); try { await setMode.mutateAsync({ areaId: r.id, mode: e.target.value }); } catch (err) { setError(errText(err)); } }}
                    className="rounded-md border border-border bg-surface px-2 py-1">
                    {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}

function emptyForm(review) {
  return {
    review_status: review?.review_status ?? "uncertain",
    child_use_suitable: review?.child_use_suitable ?? false,
    display_safe: review?.display_safe ?? false,
    min_age: review?.min_age ?? "",
    max_age: review?.max_age ?? "",
    age_bands: review?.age_bands ?? [],
    supervision: review?.supervision ?? "",
    indoor_outdoor: review?.indoor_outdoor ?? [],
    activities: review?.activities ?? [],
    note: review?.note ?? "",
  };
}

function Chips({ options, value, onChange, label }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}
            className={`rounded-full border px-2.5 py-0.5 text-xs cursor-pointer ${on ? "border-primary bg-primary/10 text-primary" : "border-border text-charcoal"}`}>{o}</button>
        );
      })}
    </div>
  );
}

function ReviewForm({ item, onDone }) {
  const save = useSaveKidsReview();
  const [f, setF] = useState(() => emptyForm(item.review));
  const [error, setError] = useState("");
  const submit = async (status) => {
    setError("");
    const body = { ...f, review_status: status, min_age: f.min_age === "" ? null : Number(f.min_age), max_age: f.max_age === "" ? null : Number(f.max_age), supervision: f.supervision || null };
    try { await save.mutateAsync({ giftId: item.gift.id, body }); onDone(); } catch (e) { setError(errText(e)); }
  };
  const canApprove = f.child_use_suitable || f.display_safe;
  return (
    <div className="space-y-3 border-t border-border pt-3 text-sm" data-testid="kids-review-form">
      <div className="space-y-1.5">
        <label className="flex items-start gap-2"><input type="checkbox" checked={f.child_use_suitable} onChange={(e) => setF({ ...f, child_use_suitable: e.target.checked })} data-testid="kids-child-use" />
          <span><strong>For a child’s own use</strong> <span className="text-muted-fg">(shown in Kids Home, Discover and Stories)</span></span></label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={f.display_safe} onChange={(e) => setF({ ...f, display_safe: e.target.checked })} data-testid="kids-display-safe" />
          <span><strong>Safe to show to a child as a Gift for an adult</strong> <span className="text-muted-fg">(Kids Give, e.g. flowers for grandma)</span></span></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><p className="text-xs font-medium text-muted-fg">Age bands</p><Chips label="Age bands" options={AGE_BANDS} value={f.age_bands} onChange={(v) => setF({ ...f, age_bands: v })} /></div>
        <div className="flex items-end gap-2">
          <label className="text-xs text-muted-fg">Exact min age (business rule)<input type="number" min={0} max={17} value={f.min_age} onChange={(e) => setF({ ...f, min_age: e.target.value })} className="mt-1 block w-20 rounded-md border border-border bg-surface px-2 py-1 text-sm text-charcoal" /></label>
          <label className="text-xs text-muted-fg">Max age<input type="number" min={0} max={17} value={f.max_age} onChange={(e) => setF({ ...f, max_age: e.target.value })} className="mt-1 block w-20 rounded-md border border-border bg-surface px-2 py-1 text-sm text-charcoal" /></label>
        </div>
        <label className="text-xs text-muted-fg">Adult supervision
          <select value={f.supervision} onChange={(e) => setF({ ...f, supervision: e.target.value })} className="mt-1 block rounded-md border border-border bg-surface px-2 py-1 text-sm text-charcoal">
            {SUPERVISION.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <div className="space-y-1"><p className="text-xs font-medium text-muted-fg">Indoor / outdoor</p><Chips label="Indoor or outdoor" options={["indoor", "outdoor"]} value={f.indoor_outdoor} onChange={(v) => setF({ ...f, indoor_outdoor: v })} /></div>
        <div className="space-y-1 sm:col-span-2"><p className="text-xs font-medium text-muted-fg">Activity</p><Chips label="Activity" options={ACTIVITIES} value={f.activities} onChange={(v) => setF({ ...f, activities: v })} /></div>
      </div>
      <label className="block text-xs text-muted-fg">Internal note
        <textarea rows={2} maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className="mt-1 w-full rounded-md border border-border bg-surface px-2 py-1 text-sm text-charcoal" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="kids-approve" onClick={() => submit("approved")} disabled={!canApprove || save.isPending} title={canApprove ? "" : "Tick at least one use"} className="rounded-lg bg-success px-3 py-1.5 font-medium text-white disabled:opacity-50 cursor-pointer">Approve for Kids</button>
        <button type="button" data-testid="kids-uncertain" onClick={() => submit("uncertain")} disabled={save.isPending} className="rounded-lg border border-border px-3 py-1.5 font-medium text-charcoal cursor-pointer">Keep uncertain</button>
        <button type="button" data-testid="kids-reject" onClick={() => submit("rejected")} disabled={save.isPending} className="rounded-lg border border-destructive/40 px-3 py-1.5 font-medium text-destructive cursor-pointer">Not for Kids</button>
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}

function ReviewItem({ item }) {
  const [open, setOpen] = useState(false);
  const g = item.gift;
  const img = g.image_url || g.location?.images?.[0];
  const r = item.review;
  return (
    <li className="rounded-lg border border-border p-3" data-testid="kids-review-item">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- remote Gift photos, same as the other Admin review lists */}
        {img ? <img src={img} alt="" className="size-12 shrink-0 rounded-md object-cover" /> : <div className="size-12 shrink-0 rounded-md bg-surface-muted" />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-charcoal">{g.title_nl || g.title_en}</p>
          <p className="truncate text-xs text-muted-fg">{g.location?.name}{g.location?.city?.name ? ` · ${g.location.city.name}` : ""}{g.status !== "published" ? ` · ${g.status}` : ""}</p>
          {r && <p className="text-xs text-muted-fg">{[r.child_use_suitable && "child use", r.display_safe && "display safe", r.age_bands?.length && r.age_bands.join(", "), r.supervision && `supervision ${r.supervision}`].filter(Boolean).join(" · ") || "—"}</p>}
        </div>
        <button type="button" data-testid="kids-review-open" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="rounded-lg border border-border px-3 py-1.5 text-sm text-charcoal cursor-pointer">{open ? "Close" : "Review"}</button>
      </div>
      {open && <ReviewForm item={item} onDone={() => setOpen(false)} />}
    </li>
  );
}

function ReviewQueue() {
  const [status, setStatus] = useState("suggested");
  const { data, isLoading, isError } = useKidsReviews(status);
  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4" data-testid="kids-review">
      <div>
        <h2 className="text-base font-semibold text-charcoal">Kids Gift review</h2>
        <p className="text-sm text-muted-fg">Only approved Gifts appear in Kids. Tags only suggest; check the Gift, its business and its conditions before approving.</p>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {STATUSES.map(([v, l]) => (
          <button key={v} role="tab" aria-selected={status === v} type="button" onClick={() => setStatus(v)} data-testid={`kids-tab-${v}`}
            className={`rounded-full border px-3 py-1 text-sm cursor-pointer ${status === v ? "border-primary bg-primary/10 text-primary" : "border-border text-charcoal"}`}>
            {l}{data?.counts && status === v ? ` (${data.items.length})` : data?.counts?.[v] != null ? ` (${data.counts[v]})` : ""}
          </button>
        ))}
      </div>
      {isError && <p className="text-sm text-destructive">Could not load the review list.</p>}
      {isLoading && <p className="text-sm text-muted-fg"><Loader2 className="mr-2 inline size-4 animate-spin" />Loading…</p>}
      {data && data.items.length === 0 && <p className="text-sm text-muted-fg" data-testid="kids-review-empty">Nothing here.</p>}
      {data && data.items.length > 0 && <ul className="space-y-2">{data.items.map((it) => <ReviewItem key={it.gift.id} item={it} />)}</ul>}
    </section>
  );
}

export default function KidsAdminPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="LG for Kids" description="Switch the Kids world on or off, open regions and decide which Gifts may appear in Kids." />
      <Switch />
      <Regions />
      <ReviewQueue />
    </div>
  );
}
