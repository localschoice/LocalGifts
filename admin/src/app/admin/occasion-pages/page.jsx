"use client";

/**
 * Give Home V15 — occasion pages (migration 229). One Admin screen, existing components and interaction language (list + dialog, like
 * Gift Calendar / Taxonomy): list with NL/EN titles, the immutable key, status, order, tile image, linked Gift count; create / edit
 * (key fixed after create), activate, reorder, tile + banner upload through the existing image storage; per occasion the linked
 * Gifts: search + link, unlink, manual order, and the reason a linked Gift is hidden publicly. Success only after the server confirms.
 * The public hero shows the first three active occasions; "Alle momenten" shows all of them.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CheckCircle2, ImageUp, Link2, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { occasionPagesService } from "@/services/occasionPagesService";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const LG_SITE = (process.env.NEXT_PUBLIC_LG_APP_URL || "https://local-gifts.vercel.app").replace(/\/$/, ""); // site images (/give-home/...) live on the customer app
const imgSrc = (u) => (!u ? null : u.startsWith("/") ? `${LG_SITE}${u}` : u);

const FIELD_ERRORS = {
  required: "Required",
  invalid_key: "Use 2-49 lowercase letters, digits or dashes (e.g. moederdag).",
  key_immutable: "The key cannot change after creation.",
  duplicate_key: "This key is already used.",
  invalid_media: "Use an uploaded image (https) or a site image path.",
  invalid_rule: "Use annual:MM-DD, e.g. annual:12-25.",
  invalid_order: "Use a whole number.",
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
const EMPTY = { key: "", title_nl: "", title_en: "", tile_label_nl: "", tile_label_en: "", banner_title_nl: "", banner_title_en: "", banner_text_nl: "", banner_text_en: "", countdown_rule: "", tile_image_url: "", banner_image_url: "", active: false };

function ImageField({ label, value, onChange, testId, required }) {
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
      const res = await occasionPagesService.uploadImage(file);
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
      <Label>{label}{required ? " *" : ""}</Label>
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of an uploaded or site image */}
          {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <ImageUp className="size-5 text-muted-fg" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder="https://… or /give-home/…" data-testid={`${testId}-url`} />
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

function OccasionForm({ initial, onSaved, onCancel }) {
  const isNew = !initial?.id;
  const qc = useQueryClient();
  const [v, setV] = useState(() => ({ ...EMPTY, ...Object.fromEntries(Object.entries(initial ?? {}).map(([k, x]) => [k, x ?? (typeof EMPTY[k] === "boolean" ? false : "")])) }));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const save = useMutation({
    mutationFn: () => {
      const body = { ...v };
      for (const k of ["banner_title_nl", "banner_title_en", "banner_text_nl", "banner_text_en", "countdown_rule", "banner_image_url"]) body[k] = body[k]?.trim() ? body[k].trim() : null;
      delete body.id; delete body.created_at; delete body.updated_at; delete body.gifts; delete body.linked_gift_count; delete body.countdown_days; delete body.display_order;
      if (!isNew) delete body.key;
      return isNew ? occasionPagesService.create(body) : occasionPagesService.update(initial.id, body);
    },
    onSuccess: (row) => { qc.invalidateQueries({ queryKey: ["occasion-pages"] }); onSaved(row); },
    onError: (err) => { setErrors(err.data?.fields ?? {}); setFormError(err.data?.message ?? err.message ?? "Could not save"); },
  });
  function submit(e) {
    e.preventDefault();
    const local = {};
    if (isNew && !/^[a-z0-9][a-z0-9-]{1,48}$/.test(v.key.trim())) local.key = "invalid_key";
    for (const f of ["title_nl", "title_en", "tile_label_nl", "tile_label_en", "tile_image_url"]) if (!String(v[f] ?? "").trim()) local[f] = "required";
    if (v.countdown_rule && !/^annual:(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(v.countdown_rule.trim())) local.countdown_rule = "invalid_rule";
    setErrors(local); setFormError("");
    if (Object.keys(local).length) { setFormError("Fix the highlighted fields."); return; }
    save.mutate();
  }
  const err = (f) => errors[f] && <p className="text-xs text-destructive" data-testid={`occasion-error-${f}`}>{FIELD_ERRORS[errors[f]] ?? errors[f]}</p>;
  const field = (f, label, props = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`occ-${f}`}>{label}</Label>
      <Input id={`occ-${f}`} value={v[f] ?? ""} onChange={set(f)} aria-invalid={!!errors[f]} data-testid={`occasion-field-${f}`} {...props} />
      {err(f)}
    </div>
  );
  return (
    <form onSubmit={submit} className="space-y-4" data-testid="occasion-form">
      <div className="space-y-1.5">
        <Label htmlFor="occ-key">Key (URL, never changes) *</Label>
        <Input id="occ-key" value={v.key} onChange={set("key")} disabled={!isNew} placeholder="moederdag" data-testid="occasion-field-key" aria-invalid={!!errors.key} />
        {err("key")}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("title_nl", "Page title (NL) *", { placeholder: "Verjaardagscadeaus" })}
        {field("title_en", "Page title (EN) *", { placeholder: "Birthday gifts" })}
        {field("tile_label_nl", "Tile label (NL) *", { placeholder: "Verjaardag" })}
        {field("tile_label_en", "Tile label (EN) *", { placeholder: "Birthday" })}
        {field("banner_title_nl", "Banner title (NL)")}
        {field("banner_title_en", "Banner title (EN)")}
        {field("banner_text_nl", "Banner text (NL)")}
        {field("banner_text_en", "Banner text (EN)")}
      </div>
      {field("countdown_rule", "Countdown (optional)", { placeholder: "annual:12-25" })}
      <p className="-mt-2 text-xs text-muted-fg">Only for a fixed yearly date, e.g. Christmas = annual:12-25. Leave empty for no countdown.</p>
      <ImageField label="Tile image" required value={v.tile_image_url} onChange={(u) => setV((x) => ({ ...x, tile_image_url: u }))} testId="occasion-tile" />
      {err("tile_image_url")}
      <ImageField label="Page banner (optional, image only — no text in the image)" value={v.banner_image_url} onChange={(u) => setV((x) => ({ ...x, banner_image_url: u }))} testId="occasion-banner" />
      {err("banner_image_url")}
      <div className="flex items-center gap-2">
        <Switch id="occ-active" checked={!!v.active} onCheckedChange={(c) => setV((x) => ({ ...x, active: c }))} data-testid="occasion-field-active" />
        <Label htmlFor="occ-active">Active (shown publicly)</Label>
      </div>
      {formError && <p className="text-sm text-destructive" data-testid="occasion-form-error">{formError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={save.isPending} className="bg-gold text-black hover:bg-gold-hover" data-testid="occasion-save">
          {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Save
        </Button>
      </div>
    </form>
  );
}

function GiftLinks({ occasion }) {
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["occasion-page", occasion.id], queryFn: () => occasionPagesService.get(occasion.id) });
  const [draft, setDraft] = useState(null); // ordered [{ gift_id, title, ... }] while editing
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState(false);
  const search = useQuery({ queryKey: ["occasion-gift-search", q], queryFn: () => occasionPagesService.searchGifts(q), enabled: q.trim().length >= 2 });
  const list = draft ?? detail.data?.gifts ?? [];
  const save = useMutation({
    mutationFn: () => occasionPagesService.setGifts(occasion.id, list.map((g) => g.gift_id)),
    onSuccess: (data) => {
      qc.setQueryData(["occasion-page", occasion.id], data);
      qc.invalidateQueries({ queryKey: ["occasion-pages"] });
      setDraft(null); setSaved(true); setTimeout(() => setSaved(false), 2000);
    },
  });
  const edit = (next) => { setDraft(next); setSaved(false); };
  const move = (i, d) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; edit(n); };
  if (detail.isLoading) return <div className="h-24 animate-pulse rounded-md bg-surface-muted" />;
  if (detail.isError) return <p className="text-sm text-destructive">{detail.error?.message ?? "Could not load"}</p>;
  const linked = new Set(list.map((g) => g.gift_id));
  return (
    <div className="space-y-3" data-testid="occasion-gifts">
      <ol className="space-y-1.5">
        {list.map((g, i) => (
          <li key={g.gift_id} className="flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm" data-testid="occasion-gift-row">
            <span className="w-5 text-xs font-semibold text-muted-fg">{i + 1}.</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-charcoal">{g.title_nl || g.title_en || g.gift_id}</span>
              <span className="block truncate text-xs text-muted-fg">{g.business_name}{g.type ? ` · ${g.type === "offer" ? "Offer" : "Value"}` : ""}</span>
              {g.hidden_reason && <span className="mt-0.5 inline-block rounded bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium text-destructive" data-testid="occasion-gift-hidden">Hidden publicly: {HIDDEN_REASON[g.hidden_reason] ?? g.hidden_reason}</span>}
              {g.hidden_reason === undefined && draft && <span className="mt-0.5 inline-block text-[11px] text-muted-fg">Not saved yet</span>}
            </span>
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30"><ArrowUp size={14} /></button>
            <button type="button" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30"><ArrowDown size={14} /></button>
            <button type="button" aria-label="Unlink" onClick={() => edit(list.filter((x) => x.gift_id !== g.gift_id))} className="cursor-pointer rounded p-1 text-destructive hover:bg-destructive/10" data-testid="occasion-gift-unlink"><Trash2 size={14} /></button>
          </li>
        ))}
        {list.length === 0 && <li className="text-xs text-muted-fg">No Gifts linked: the public page shows its empty state.</li>}
      </ol>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-fg" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Gift or business to link…" className="pl-9" data-testid="occasion-gift-search" />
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
                data-testid="occasion-gift-result"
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
        <Button size="sm" onClick={() => save.mutate()} disabled={draft === null || save.isPending} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="occasion-gifts-save">
          {save.isPending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}Save Gifts
        </Button>
        {draft !== null && <Button size="sm" variant="outline" onClick={() => setDraft(null)}>Discard changes</Button>}
        {saved && <span className="inline-flex items-center gap-1 text-xs text-success" data-testid="occasion-gifts-saved"><CheckCircle2 className="size-3.5" aria-hidden="true" />Saved</span>}
        {save.isError && <span className="text-xs text-destructive">{save.error?.message ?? "Could not save"}</span>}
      </div>
    </div>
  );
}

export default function OccasionPagesAdminPage() {
  const qc = useQueryClient();
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["occasion-pages"], queryFn: () => occasionPagesService.list() });
  const [editing, setEditing] = useState(null); // {} = new
  const [openId, setOpenId] = useState(null);
  const [rowError, setRowError] = useState("");
  const occasions = data?.occasions ?? [];
  const patch = useMutation({
    mutationFn: ({ id, body }) => occasionPagesService.update(id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["occasion-pages"] }),
    onError: (err) => setRowError(err.message ?? "Could not save"),
  });
  async function move(i, d) {
    const a = occasions[i]; const b = occasions[i + d];
    if (!a || !b) return;
    setRowError("");
    const ao = a.display_order === b.display_order ? b.display_order + d : b.display_order;
    try {
      await occasionPagesService.update(a.id, { display_order: Math.max(0, ao) });
      await occasionPagesService.update(b.id, { display_order: a.display_order });
    } catch (err) {
      setRowError(err.message ?? "Could not reorder");
    }
    qc.invalidateQueries({ queryKey: ["occasion-pages"] });
  }

  return (
    <>
      <PageHeader
        title="Occasion pages"
        description="Give Home occasions (Kerst, Verjaardag, Bedankje…): the hero shows the first three active ones; All moments shows every active one."
        actions={<Button size="sm" onClick={() => setEditing({})} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="occasion-new"><Plus className="size-4" aria-hidden="true" />New occasion</Button>}
      />
      <div className="space-y-4 p-4 sm:p-6">
      {isLoading && <div className="h-40 animate-pulse rounded-lg bg-surface-muted" />}
      {isError && <p className="text-sm text-destructive">{error?.message ?? "Could not load"}</p>}
      {data && !data.available && <p className="rounded-md border border-border bg-surface p-3 text-sm text-muted-fg" data-testid="occasion-unavailable">Available once database migration 229 is applied.</p>}
      {rowError && <p className="text-sm text-destructive">{rowError}</p>}
      {data?.available && (
        <ul className="space-y-3" data-testid="occasion-list">
          {occasions.map((o, i) => (
            <li key={o.id} className={cn("rounded-lg border border-border bg-surface p-3", !o.active && "opacity-70")} data-testid={`occasion-row-${o.key}`}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="h-14 w-16 shrink-0 overflow-hidden rounded-md bg-surface-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnail */}
                  {imgSrc(o.tile_image_url) && <img src={imgSrc(o.tile_image_url)} alt="" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-charcoal">{o.title_nl} <span className="font-normal text-muted-fg">/ {o.title_en}</span></p>
                  <p className="text-xs text-muted-fg">
                    <code className="rounded bg-surface-muted px-1">{o.key}</code> · order {o.display_order} · {o.linked_gift_count} linked Gifts
                    {o.countdown_rule ? ` · countdown ${o.countdown_rule} (${o.countdown_days} days)` : ""}
                    {!o.banner_image_url ? " · no banner (neutral header)" : ""}
                  </p>
                </div>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", o.active ? "bg-success/10 text-success" : "bg-muted text-muted-fg")} data-testid="occasion-status">{o.active ? "Active" : "Inactive"}</span>
                <Switch checked={o.active} onCheckedChange={(c) => { setRowError(""); patch.mutate({ id: o.id, body: { active: c } }); }} aria-label="Active" data-testid="occasion-toggle" />
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30" data-testid="occasion-up"><ArrowUp size={15} /></button>
                <button type="button" aria-label="Move down" disabled={i === occasions.length - 1} onClick={() => move(i, 1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30" data-testid="occasion-down"><ArrowDown size={15} /></button>
                <Button size="sm" variant="outline" onClick={() => setEditing(o)} className="cursor-pointer" data-testid="occasion-edit"><Pencil className="size-3.5" aria-hidden="true" />Edit</Button>
                <Button size="sm" variant="outline" onClick={() => setOpenId(openId === o.id ? null : o.id)} className="cursor-pointer" data-testid="occasion-gifts-toggle"><Link2 className="size-3.5" aria-hidden="true" />Gifts</Button>
              </div>
              {openId === o.id && <div className="mt-3 border-t border-border pt-3"><GiftLinks occasion={o} /></div>}
            </li>
          ))}
        </ul>
      )}
      </div>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit occasion" : "New occasion"}</DialogTitle></DialogHeader>
          {editing !== null && <OccasionForm initial={editing} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
