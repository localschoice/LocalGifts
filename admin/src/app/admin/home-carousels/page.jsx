"use client";

/**
 * #37 Homepage carousels (migration 238). Same screen language as Occasion pages (list + dialog): the customer Home shows exactly
 * two horizontal Gift rows, the seasonal one running today (a fixed MM-DD window, or since migration 272 a window around a Gift Calendar
 * holiday whose date moves every year) and the single evergreen one. Per
 * carousel: NL/EN title + subtitle, "See all" link, schedule (seasonal only), background image (behind the live heading text, no
 * text in the image), active flag, and the linked Gifts (search + link, unlink, manual order, the reason a Gift is hidden).
 * A row without an eligible LIVE Gift is hidden on Home. Success only after the server confirms.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CheckCircle2, ImageUp, Link2, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { homeCarouselsService } from "@/services/homeCarouselsService";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useAdminLocale } from "@/lib/adminI18n/AdminLocaleProvider";

const LG_SITE = (process.env.NEXT_PUBLIC_LG_APP_URL || "https://local-gifts.vercel.app").replace(/\/$/, ""); // site images (/home/...) live on the customer app
const imgSrc = (u) => (!u ? null : u.startsWith("/") ? `${LG_SITE}${u}` : u);
const MD_RE = /^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/;
const validMd = (v) => MD_RE.test(v) && Number(v.slice(3)) <= new Date(Date.UTC(2024, Number(v.slice(0, 2)), 0)).getUTCDate();

const FIELD_ERRORS = {
  required: "Required",
  invalid_key: "Use 2-49 lowercase letters, digits or dashes (e.g. pasen).",
  key_immutable: "The key cannot change after creation.",
  kind_immutable: "The type cannot change after creation.",
  invalid_kind: "Choose seasonal or evergreen.",
  duplicate_key: "This key is already used.",
  evergreen_exists: "There is already an evergreen carousel; edit that one.",
  invalid_media: "Use an uploaded image (https) or a site image path.",
  invalid_date: "Use MM-DD, e.g. 11-15.",
  not_for_evergreen: "The evergreen carousel has no schedule.",
  invalid_href: "Use a path on the site starting with /, e.g. /discover.",
  invalid_order: "Use a whole number.",
  invalid_holiday: "Choose a holiday from the list.",
  unknown_holiday: "This holiday is not in the Gift Calendar.",
  migration_272: "Holiday-based carousels need database migration 272.",
  invalid_days: "Use a whole number in range.",
};
const HIDDEN_REASON = {
  draft: "Draft — not published",
  paused: "Paused",
  not_published: "Not published",
  ended: "End date passed",
  sold_out: "Sold out",
  business_inactive: "Business not active",
  not_live: "Gift or business not LIVE",
  no_amounts: "No sellable amounts",
  not_classified: "Not classified (no category) — hidden from Discover",
  deleted: "Gift deleted",
};
const EMPTY = { kind: "seasonal", key: "", title_nl: "", title_en: "", subtitle_nl: "", subtitle_en: "", see_all_href: "/discover", background_image_url: "", starts_md: "", ends_md: "", holiday_key: "", lead_days: 21, trail_days: 0, active: false };
const READ_ONLY = ["id", "created_at", "updated_at", "gifts", "linked_gift_count", "is_current", "is_running", "schedule", "display_order", "mode"];

/** "9 May 2027" / "9 mei 2027" for an ISO day. */
const fmtDay = (iso, nl = false) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(nl ? "nl-NL" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");

/** One line saying when a seasonal row runs (fixed window, or the holiday's next window computed by the server). Dynamic, so built per language here. */
function scheduleText(c, nl = false) {
  const sch = c.schedule;
  if (!sch || sch.type === "fixed") return nl ? `${c.starts_md} t/m ${c.ends_md} elk jaar` : `${c.starts_md} to ${c.ends_md} every year`;
  const name = (nl ? sch.holiday_name?.nl : sch.holiday_name?.en) ?? sch.holiday_key;
  if (sch.holiday_missing) return nl ? `${name} (feestdag staat niet meer in de Giftkalender)` : `${name} (holiday no longer in the Gift Calendar)`;
  if (!sch.window) return nl ? `${name} (volgende datum nog niet bekend: voeg die toe in de Giftkalender)` : `${name} (next date not known yet: add it in the Gift Calendar)`;
  const d = (x) => fmtDay(x, nl);
  return nl ? `${name} ${d(sch.window.holiday_date)} · getoond ${d(sch.window.start)} t/m ${d(sch.window.end)}` : `${name} ${d(sch.window.holiday_date)} · shown ${d(sch.window.start)} to ${d(sch.window.end)}`;
}

/** Admin language in the LocalGifts portal (null outside it = English). */
const useNl = () => useAdminLocale()?.locale === "nl";
const isNewRow = (initial) => !initial?.id;
const KIND_LABEL = { seasonal: "Seasonal", evergreen: "Evergreen" };

function ImageField({ label, value, onChange, testId }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Use a JPG, PNG or WebP image."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("Image exceeds 5MB."); return; }
    setUploading(true); setError("");
    try {
      const res = await homeCarouselsService.uploadImage(file);
      onChange(res.url);
    } catch (err) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  }
  const src = imgSrc(value);
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of an uploaded or site image */}
          {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <ImageUp className="size-5 text-muted-fg" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder="https://… or /home/…" data-testid={`${testId}-url`} />
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-gold hover:underline">
            {uploading ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <ImageUp className="size-3.5" aria-hidden="true" />}
            Upload image
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onFile} disabled={uploading} data-testid={`${testId}-file`} />
          </label>
        </div>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function CarouselForm({ initial, hasEvergreen, holidayOptions = [], holidaysSupported = false, onSaved, onCancel }) {
  const isNew = !initial?.id;
  const qc = useQueryClient();
  const nl = useNl();
  const [v, setV] = useState(() => {
    const start = { ...EMPTY, ...Object.fromEntries(Object.entries(initial ?? {}).map(([k, x]) => [k, x ?? (typeof EMPTY[k] === "boolean" ? false : EMPTY[k] ?? "")])) };
    // Schedule mode: a moving holiday (Gift Calendar date rules) or fixed dates. New rows start on holiday when the database supports it.
    start.mode = start.holiday_key ? "holiday" : isNewRow(initial) && holidaysSupported ? "holiday" : "fixed";
    return start;
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const seasonal = v.kind === "seasonal";
  const save = useMutation({
    mutationFn: () => {
      const body = { ...v };
      for (const k of ["subtitle_nl", "subtitle_en", "background_image_url"]) body[k] = body[k]?.trim() ? body[k].trim() : null;
      if (seasonal && v.mode === "holiday") {
        body.lead_days = Number(body.lead_days); body.trail_days = Number(body.trail_days);
        delete body.starts_md; delete body.ends_md;
      } else if (seasonal) {
        body.starts_md = body.starts_md.trim(); body.ends_md = body.ends_md.trim();
        if (holidaysSupported) body.holiday_key = null; else delete body.holiday_key;
        delete body.lead_days; delete body.trail_days;
      } else {
        for (const k of ["starts_md", "ends_md", "holiday_key", "lead_days", "trail_days"]) delete body[k];
      }
      for (const k of READ_ONLY) delete body[k];
      if (!isNew) { delete body.key; delete body.kind; }
      return isNew ? homeCarouselsService.create(body) : homeCarouselsService.update(initial.id, body);
    },
    onSuccess: (row) => { qc.invalidateQueries({ queryKey: ["home-carousels"] }); onSaved(row); },
    onError: (err) => { setErrors(err.data?.fields ?? {}); setFormError(err.data?.message ?? err.message ?? "Could not save"); },
  });
  function submit(e) {
    e.preventDefault();
    const local = {};
    if (isNew && !/^[a-z0-9][a-z0-9-]{1,48}$/.test(v.key.trim())) local.key = "invalid_key";
    if (isNew && v.kind === "evergreen" && hasEvergreen) local.kind = "evergreen_exists";
    for (const f of ["title_nl", "title_en"]) if (!String(v[f] ?? "").trim()) local[f] = "required";
    if (!/^\/(?!\/)\S*$/.test(String(v.see_all_href ?? "").trim())) local.see_all_href = "invalid_href";
    if (seasonal && v.mode === "holiday") {
      if (!v.holiday_key) local.holiday_key = "invalid_holiday";
      for (const [f, max] of [["lead_days", 120], ["trail_days", 30]]) { const n = Number(v[f]); if (String(v[f]).trim() === "" || !Number.isInteger(n) || n < 0 || n > max) local[f] = "invalid_days"; }
    } else if (seasonal) for (const f of ["starts_md", "ends_md"]) { const x = String(v[f] ?? "").trim(); if (!x) local[f] = "required"; else if (!validMd(x)) local[f] = "invalid_date"; }
    setErrors(local); setFormError("");
    if (Object.keys(local).length) { setFormError("Fix the highlighted fields."); return; }
    save.mutate();
  }
  const err = (f) => errors[f] && <p className="text-xs text-destructive" data-testid={`carousel-error-${f}`}>{FIELD_ERRORS[errors[f]] ?? errors[f]}</p>;
  const field = (f, label, props = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`car-${f}`}>{label}</Label>
      <Input id={`car-${f}`} value={v[f] ?? ""} onChange={set(f)} aria-invalid={!!errors[f]} data-testid={`carousel-field-${f}`} {...props} />
      {err(f)}
    </div>
  );
  return (
    <form onSubmit={submit} className="space-y-4" data-testid="carousel-form">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="car-kind">Type *</Label>
          <select
            id="car-kind"
            value={v.kind}
            onChange={set("kind")}
            disabled={!isNew}
            className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm disabled:opacity-60"
            data-testid="carousel-field-kind"
          >
            <option value="seasonal">{nl ? "Seizoen (getoond in de ingestelde periode)" : "Seasonal (shown during its dates)"}</option>
            <option value="evergreen" disabled={isNew && hasEvergreen}>{nl ? "Vast (altijd getoond)" : "Evergreen (always shown)"}{isNew && hasEvergreen ? (nl ? " — bestaat al" : " — already exists") : ""}</option>
          </select>
          {err("kind")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="car-key">Key (never changes) *</Label>
          <Input id="car-key" value={v.key} onChange={set("key")} disabled={!isNew} placeholder="pasen" data-testid="carousel-field-key" aria-invalid={!!errors.key} />
          {err("key")}
        </div>
        {field("title_nl", "Heading (NL) *", { placeholder: "Verras iemand met kerst" })}
        {field("title_en", "Heading (EN) *", { placeholder: "Surprise someone this Christmas" })}
        {field("subtitle_nl", "Subtitle (NL)", { placeholder: "Bijzondere cadeaus voor dit moment, gewoon uit de buurt." })}
        {field("subtitle_en", "Subtitle (EN)", { placeholder: "Special gifts for this moment, right from your neighbourhood." })}
      </div>
      {field("see_all_href", "“See all” link *", { placeholder: "/discover" })}
      <p className="-mt-2 text-xs text-muted-fg">A page on the site, e.g. /discover or /give/occasions/kerst.</p>
      {seasonal && (
        <>
          {holidaysSupported && (
            <div className="space-y-1.5">
              <Label htmlFor="car-mode">When is it shown? *</Label>
              <select id="car-mode" value={v.mode} onChange={set("mode")} className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm" data-testid="carousel-field-mode">
                <option value="holiday">{nl ? "Rond een feestdag (datum beweegt mee met de kalender, bijv. Pasen, Moederdag)" : "Around a holiday (date moves with the calendar, e.g. Easter, Mother's Day)"}</option>
                <option value="fixed">{nl ? "Elk jaar vaste data" : "Fixed dates every year"}</option>
              </select>
            </div>
          )}
          {v.mode === "holiday" && holidaysSupported ? (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-3">
                  <Label htmlFor="car-holiday_key">Holiday *</Label>
                  <select id="car-holiday_key" value={v.holiday_key ?? ""} onChange={set("holiday_key")} aria-invalid={!!errors.holiday_key} className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm" data-testid="carousel-field-holiday_key">
                    <option value="">{nl ? "Kies een feestdag…" : "Choose a holiday…"}</option>
                    {holidayOptions.map((h) => (
                      <option key={h.key} value={h.key}>{nl ? `${h.name.nl} / ${h.name.en}` : `${h.name.en} / ${h.name.nl}`}{h.next_date ? (nl ? ` (volgende: ${fmtDay(h.next_date, true)})` : ` (next: ${fmtDay(h.next_date)})`) : nl ? " (volgende datum nog niet bekend)" : " (next date not known yet)"}</option>
                    ))}
                  </select>
                  {err("holiday_key")}
                </div>
                {field("lead_days", "Days before (0-120) *", { inputMode: "numeric" })}
                {field("trail_days", "Days after (0-30) *", { inputMode: "numeric" })}
              </div>
              <p className="-mt-2 text-xs text-muted-fg">Shown from this many days before the holiday until this many days after it, every year, Amsterdam time. The holiday&apos;s date comes from the Gift Calendar, so Easter, Mother&apos;s Day or Eid never need a manual update. If windows overlap, the one higher in the list with linked Gifts wins.</p>
            </>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {field("starts_md", "Shown from (MM-DD) *", { placeholder: "11-15" })}
                {field("ends_md", "Shown until (MM-DD, inclusive) *", { placeholder: "12-26" })}
              </div>
              <p className="-mt-2 text-xs text-muted-fg">Every year, Amsterdam time. A window may run over New Year (e.g. 12-27 to 01-02). If windows overlap, the one higher in the list with linked Gifts wins.</p>
            </>
          )}
          <ImageField label="Background image (optional, image only — the heading stays live text)" value={v.background_image_url} onChange={(u) => setV((x) => ({ ...x, background_image_url: u }))} testId="carousel-background" />
          {err("background_image_url")}
        </>
      )}
      <div className="flex items-center gap-2">
        <Switch id="car-active" checked={!!v.active} onCheckedChange={(c) => setV((x) => ({ ...x, active: c }))} data-testid="carousel-field-active" />
        <Label htmlFor="car-active">Active</Label>
      </div>
      {formError && <p className="text-sm text-destructive" data-testid="carousel-form-error">{formError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={save.isPending} className="bg-gold text-black hover:bg-gold-hover" data-testid="carousel-save">
          {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Save
        </Button>
      </div>
    </form>
  );
}

function GiftLinks({ carousel }) {
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["home-carousel", carousel.id], queryFn: () => homeCarouselsService.get(carousel.id) });
  const [draft, setDraft] = useState(null); // ordered [{ gift_id, title, ... }] while editing
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState(false);
  const search = useQuery({ queryKey: ["home-carousel-gift-search", q], queryFn: () => homeCarouselsService.searchGifts(q), enabled: q.trim().length >= 2 });
  const list = draft ?? detail.data?.gifts ?? [];
  const save = useMutation({
    mutationFn: () => homeCarouselsService.setGifts(carousel.id, list.map((g) => g.gift_id)),
    onSuccess: (data) => {
      qc.setQueryData(["home-carousel", carousel.id], data);
      qc.invalidateQueries({ queryKey: ["home-carousels"] });
      setDraft(null); setSaved(true); setTimeout(() => setSaved(false), 2000);
    },
  });
  const edit = (next) => { setDraft(next); setSaved(false); };
  const move = (i, d) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; edit(n); };
  if (detail.isLoading) return <div className="h-24 animate-pulse rounded-md bg-surface-muted" />;
  if (detail.isError) return <p className="text-sm text-destructive">{detail.error?.message ?? "Could not load"}</p>;
  const linked = new Set(list.map((g) => g.gift_id));
  return (
    <div className="space-y-3" data-testid="carousel-gifts">
      <ol className="space-y-1.5">
        {list.map((g, i) => (
          <li key={g.gift_id} className="flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm" data-testid="carousel-gift-row">
            <span className="w-5 text-xs font-semibold text-muted-fg">{i + 1}.</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-charcoal">{g.title_nl || g.title_en || g.gift_id}</span>
              <span className="block truncate text-xs text-muted-fg">{g.business_name}{g.type ? ` · ${g.type === "offer" ? "Offer" : "Value"}` : ""}</span>
              {g.hidden_reason && <span className="mt-0.5 inline-block rounded bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium text-destructive" data-testid="carousel-gift-hidden">Hidden on Home: {HIDDEN_REASON[g.hidden_reason] ?? g.hidden_reason}</span>}
              {g.hidden_reason === undefined && draft && <span className="mt-0.5 inline-block text-[11px] text-muted-fg">Not saved yet</span>}
            </span>
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30"><ArrowUp size={14} /></button>
            <button type="button" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30"><ArrowDown size={14} /></button>
            <button type="button" aria-label="Unlink" onClick={() => edit(list.filter((x) => x.gift_id !== g.gift_id))} className="cursor-pointer rounded p-1 text-destructive hover:bg-destructive/10" data-testid="carousel-gift-unlink"><Trash2 size={14} /></button>
          </li>
        ))}
        {list.length === 0 && <li className="text-xs text-muted-fg">No Gifts linked: this row is hidden on Home.</li>}
      </ol>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-fg" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Gift or business to link…" className="pl-9" data-testid="carousel-gift-search" />
      </div>
      {q.trim().length >= 2 && (
        <ul className="max-h-60 space-y-1 overflow-auto rounded-md border border-border bg-surface p-1">
          {search.isLoading && <li className="px-2 py-1.5 text-xs text-muted-fg">Searching…</li>}
          {(search.data?.gifts ?? []).map((g) => (
            <li key={g.id}>
              <button
                type="button"
                disabled={linked.has(g.id)}
                onClick={() => edit([...list, { gift_id: g.id, title_nl: g.title_nl, title_en: g.title_en, business_name: g.business_name, type: g.type, hidden_reason: undefined }])}
                className="flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-muted disabled:cursor-default disabled:opacity-50"
                data-testid="carousel-gift-result"
              >
                <Link2 className="size-3.5 shrink-0 text-gold" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{g.title_nl || g.title_en} <span className="text-muted-fg">· {g.business_name} · {g.status}</span></span>
                {linked.has(g.id) && <span className="text-xs text-muted-fg">Linked</span>}
              </button>
            </li>
          ))}
          {search.data && (search.data.gifts ?? []).length === 0 && <li className="px-2 py-1.5 text-xs text-muted-fg">No Gifts found.</li>}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => save.mutate()} disabled={draft === null || save.isPending} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="carousel-gifts-save">
          {save.isPending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}Save Gifts
        </Button>
        {draft !== null && <Button size="sm" variant="outline" onClick={() => setDraft(null)}>Discard changes</Button>}
        {saved && <span className="inline-flex items-center gap-1 text-xs text-success" data-testid="carousel-gifts-saved"><CheckCircle2 className="size-3.5" aria-hidden="true" />Saved</span>}
        {save.isError && <span className="text-xs text-destructive">{save.error?.message ?? "Could not save"}</span>}
      </div>
    </div>
  );
}

export default function HomeCarouselsAdminPage() {
  const qc = useQueryClient();
  const nl = useNl();
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["home-carousels"], queryFn: () => homeCarouselsService.list() });
  const [editing, setEditing] = useState(null); // {} = new
  const [openId, setOpenId] = useState(null);
  const [rowError, setRowError] = useState("");
  const carousels = data?.carousels ?? [];
  const seasonalRows = carousels.filter((c) => c.kind === "seasonal");
  const hasEvergreen = carousels.some((c) => c.kind === "evergreen");
  const patch = useMutation({
    mutationFn: ({ id, body }) => homeCarouselsService.update(id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["home-carousels"] }),
    onError: (err) => setRowError(err.message ?? "Could not save"),
  });
  // Reorder within the seasonal rows only (the order decides which season wins when windows overlap).
  async function move(i, d) {
    const a = seasonalRows[i]; const b = seasonalRows[i + d];
    if (!a || !b) return;
    setRowError("");
    const ao = a.display_order === b.display_order ? b.display_order + d : b.display_order;
    try {
      await homeCarouselsService.update(a.id, { display_order: Math.max(0, ao) });
      await homeCarouselsService.update(b.id, { display_order: a.display_order });
    } catch (err) {
      setRowError(err.message ?? "Could not reorder");
    }
    qc.invalidateQueries({ queryKey: ["home-carousels"] });
  }

  const row = (c, i) => (
    <li key={c.id} className={cn("rounded-lg border border-border bg-surface p-3", !c.active && "opacity-70")} data-testid={`carousel-row-${c.key}`}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="h-14 w-20 shrink-0 overflow-hidden rounded-md bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnail */}
          {imgSrc(c.background_image_url) && <img src={imgSrc(c.background_image_url)} alt="" className="h-full w-full object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-charcoal">{c.title_nl} <span className="font-normal text-muted-fg">/ {c.title_en}</span></p>
          <p className="text-xs text-muted-fg">
            <code className="rounded bg-surface-muted px-1">{c.key}</code> · {KIND_LABEL[c.kind]}
            {c.kind === "seasonal" ? ` · ${scheduleText(c, nl)}` : ""} · {c.linked_gift_count} linked Gifts · See all → {c.see_all_href}
          </p>
          {c.kind === "seasonal" && c.is_running && !c.is_current && c.active && (
            <p className="text-xs text-muted-fg" data-testid="carousel-running-note">{c.linked_gift_count === 0 ? "Running now, but hidden on Home until Gifts are linked." : "Running now; another row higher in the list is shown."}</p>
          )}
        </div>
        {c.is_current && <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs font-medium text-charcoal" data-testid="carousel-current">On Home today</span>}
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", c.active ? "bg-success/10 text-success" : "bg-muted text-muted-fg")} data-testid="carousel-status">{c.active ? "Active" : "Inactive"}</span>
        <Switch checked={c.active} onCheckedChange={(on) => { setRowError(""); patch.mutate({ id: c.id, body: { active: on } }); }} aria-label="Active" data-testid="carousel-toggle" />
        {c.kind === "seasonal" && (
          <>
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30" data-testid="carousel-up"><ArrowUp size={15} /></button>
            <button type="button" aria-label="Move down" disabled={i === seasonalRows.length - 1} onClick={() => move(i, 1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30" data-testid="carousel-down"><ArrowDown size={15} /></button>
          </>
        )}
        <Button size="sm" variant="outline" onClick={() => setEditing(c)} className="cursor-pointer" data-testid="carousel-edit"><Pencil className="size-3.5" aria-hidden="true" />Edit</Button>
        <Button size="sm" variant="outline" onClick={() => setOpenId(openId === c.id ? null : c.id)} className="cursor-pointer" data-testid="carousel-gifts-toggle"><Link2 className="size-3.5" aria-hidden="true" />Gifts</Button>
      </div>
      {openId === c.id && <div className="mt-3 border-t border-border pt-3"><GiftLinks carousel={c} /></div>}
    </li>
  );

  return (
    <>
      <PageHeader
        title="Home carousels"
        description="The two Gift rows on Home: the seasonal row running today (fixed dates or around a holiday), and the evergreen row. A row without an eligible LIVE Gift is hidden; the next running seasonal row then takes its place."
        actions={<Button size="sm" onClick={() => setEditing({})} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="carousel-new"><Plus className="size-4" aria-hidden="true" />New seasonal carousel</Button>}
      />
      <div className="space-y-5 p-4 sm:p-6">
        {isLoading && <div className="h-40 animate-pulse rounded-lg bg-surface-muted" />}
        {isError && <p className="text-sm text-destructive">{error?.message ?? "Could not load"}</p>}
        {data && !data.available && <p className="rounded-md border border-border bg-surface p-3 text-sm text-muted-fg" data-testid="carousel-unavailable">Available once database migration 238 is applied.</p>}
        {rowError && <p className="text-sm text-destructive">{rowError}</p>}
        {data?.available && (
          <>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-charcoal">Seasonal</h2>
              <ul className="space-y-3" data-testid="carousel-list-seasonal">
                {seasonalRows.map(row)}
                {seasonalRows.length === 0 && <li className="text-xs text-muted-fg">No seasonal carousels yet.</li>}
              </ul>
            </section>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold text-charcoal">Evergreen</h2>
              <ul className="space-y-3" data-testid="carousel-list-evergreen">
                {carousels.filter((c) => c.kind === "evergreen").map(row)}
                {!hasEvergreen && <li className="text-xs text-muted-fg">No evergreen carousel yet: create one with the button above.</li>}
              </ul>
            </section>
          </>
        )}
      </div>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit carousel" : "New carousel"}</DialogTitle></DialogHeader>
          {editing !== null && <CarouselForm initial={editing} hasEvergreen={hasEvergreen} holidayOptions={data?.holiday_options ?? []} holidaysSupported={!!data?.holidays_supported} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
