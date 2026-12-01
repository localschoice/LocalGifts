"use client";

/**
 * Discover theme circles (migration 251): the parts shared by the theme list and the theme editor. ThemeForm = name NL/EN, region,
 * ring colour, thumbnail (existing Admin image upload), published. PostPreview = the customer post slide in miniature (progress
 * segments, theme thumbnail + name, storefront icon + business and region, headline + short text at the chosen position, the Gift
 * button); it re-renders on every keystroke, so it is the live preview of the post editor.
 */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, ImageUp, Loader2, Pause, X } from "lucide-react";
import { discoverThemesService } from "@/services/discoverThemesService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

const LG_SITE = (process.env.NEXT_PUBLIC_LG_APP_URL || "https://local-gifts.vercel.app").replace(/\/$/, "");
export const imgSrc = (u) => (!u ? null : u.startsWith("/") ? `${LG_SITE}${u}` : u);

// Story ring colours (client brief 1 Dec 2026 #6), the same as the customer Ontdek circles. Purple = mixed story, not a main category.
export const THEME_RING = { shops: "#FF1744", eat_drink: "#57CE00", experiences: "#FF7800", services_care: "#00A8EF", mixed: "#A855F7" };
export const ringColor = (category) => THEME_RING[category] ?? "#FF1744";
export const CATEGORY_OPTIONS = [
  { value: "", label: "Automatic (from the Gifts)" },
  { value: "shops", label: "Shops (red)" },
  { value: "eat_drink", label: "Eat & Drink (green)" },
  { value: "experiences", label: "Experiences (orange)" },
  { value: "services_care", label: "Services & Care (blue)" },
  { value: "mixed", label: "Mixed categories (purple)" },
];
export const HIDDEN_REASON = {
  draft: "Gift is a draft",
  paused: "Gift is paused",
  not_published: "Gift not published",
  not_live: "Gift or business not LIVE",
  photo_removed: "Photo no longer on the Gift",
  video_removed: "Video no longer on the Gift",
  other_region: "Business not in this region",
  deleted: "Gift deleted",
};
const FIELD_ERRORS = {
  required: "Required",
  too_long: "Too long",
  invalid_area: "Choose a region.",
  invalid_media: "Use an uploaded image (https) or a site image path.",
  invalid_category: "Choose a colour.",
  invalid_cover: "Choose a photo slide of this story.",
};

function ThumbnailField({ value, onChange }) {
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
      const res = await discoverThemesService.uploadImage(file);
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
      <Label>Uploaded cover image (optional: without one, the chosen or first photo slide is used)</Label>
      <div className="flex items-center gap-3">
        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of an uploaded image */}
          {src ? <img src={src} alt="" className="size-full object-cover" /> : <ImageUp className="size-5 text-muted-fg" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder="https://…" data-testid="theme-field-thumbnail" />
          <div className="flex items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-gold hover:underline">
              {uploading ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <ImageUp className="size-3.5" aria-hidden="true" />}
              Upload image
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onFile} disabled={uploading} data-testid="theme-thumbnail-file" />
            </label>
            {value && <button type="button" onClick={() => onChange("")} className="cursor-pointer text-xs text-muted-fg hover:underline">Remove</button>}
          </div>
        </div>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function ThemeForm({ initial, areas, onSaved, onCancel }) {
  const isNew = !initial?.id;
  const qc = useQueryClient();
  const [v, setV] = useState(() => ({
    name_nl: initial?.name_nl ?? "",
    name_en: initial?.name_en ?? "",
    area_id: initial?.area_id ?? areas.find((a) => a.slug === "haarlem-coast")?.id ?? areas[0]?.id ?? "",
    category: initial?.category ?? "",
    thumbnail_url: initial?.thumbnail_url ?? "",
    description_nl: initial?.description_nl ?? "",
    description_en: initial?.description_en ?? "",
    published: initial?.published ?? false,
  }));
  const v2 = initial?.stories_v2 !== false;
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const save = useMutation({
    mutationFn: () => {
      const body = { ...v, name_nl: v.name_nl.trim(), name_en: v.name_en.trim(), category: v.category || null, thumbnail_url: v.thumbnail_url.trim() || null };
      // Only a changed image is sent: an uploaded image replaces a chosen cover slide (and the other way round), so an unchanged one must not.
      if (!isNew && body.thumbnail_url === (initial?.thumbnail_url ?? null)) delete body.thumbnail_url;
      if (v2) { body.description_nl = v.description_nl.trim() || null; body.description_en = v.description_en.trim() || null; }
      else { delete body.description_nl; delete body.description_en; }
      return isNew ? discoverThemesService.create(body) : discoverThemesService.update(initial.id, body);
    },
    onSuccess: (row) => {
      qc.invalidateQueries({ queryKey: ["discover-themes"] });
      qc.invalidateQueries({ queryKey: ["discover-theme", row.id] });
      onSaved(row);
    },
    onError: (err) => { setErrors(err.data?.fields ?? {}); setFormError(err.data?.message ?? err.message ?? "Could not save"); },
  });
  function submit(e) {
    e.preventDefault();
    const local = {};
    for (const f of ["name_nl", "name_en"]) {
      const x = v[f].trim();
      if (!x) local[f] = "required"; else if (x.length > 40) local[f] = "too_long";
    }
    if (!v.area_id) local.area_id = "invalid_area";
    setErrors(local); setFormError("");
    if (Object.keys(local).length) { setFormError("Fix the highlighted fields."); return; }
    save.mutate();
  }
  const err = (f) => errors[f] && <p className="text-xs text-destructive" data-testid={`theme-error-${f}`}>{FIELD_ERRORS[errors[f]] ?? errors[f]}</p>;
  return (
    <form onSubmit={submit} className="space-y-4" data-testid="theme-form">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="theme-name-nl">Name (NL) *</Label>
          <Input id="theme-name-nl" value={v.name_nl} onChange={set("name_nl")} maxLength={40} placeholder="Ontbijt op bed" aria-invalid={!!errors.name_nl} data-testid="theme-field-name_nl" />
          {err("name_nl")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="theme-name-en">Name (EN) *</Label>
          <Input id="theme-name-en" value={v.name_en} onChange={set("name_en")} maxLength={40} placeholder="Breakfast in bed" aria-invalid={!!errors.name_en} data-testid="theme-field-name_en" />
          {err("name_en")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="theme-area">Region *</Label>
          <select id="theme-area" value={v.area_id} onChange={set("area_id")} className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm" data-testid="theme-field-area">
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {err("area_id")}
          {!isNew && initial?.post_count > 0 && v.area_id !== initial.area_id && (
            <p className="text-xs text-muted-fg">Posts of businesses outside the new region are hidden until you replace them.</p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="theme-category">Circle colour</Label>
          <select id="theme-category" value={v.category} onChange={set("category")} className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm" data-testid="theme-field-category">
            {CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {err("category")}
        </div>
      </div>
      {v2 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="theme-desc-nl">Short description (NL)</Label>
            <Textarea id="theme-desc-nl" rows={2} maxLength={200} value={v.description_nl} onChange={set("description_nl")} placeholder="Verras iemand met een heerlijk ontbijt." data-testid="theme-field-description_nl" />
            {err("description_nl")}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="theme-desc-en">Short description (EN)</Label>
            <Textarea id="theme-desc-en" rows={2} maxLength={200} value={v.description_en} onChange={set("description_en")} placeholder="Surprise someone with a lovely breakfast." data-testid="theme-field-description_en" />
            {err("description_en")}
          </div>
          <p className="-mt-1 text-xs text-muted-fg sm:col-span-2">Shown on the collection page and in link previews.</p>
        </div>
      )}
      <ThumbnailField value={v.thumbnail_url} onChange={(u) => setV((x) => ({ ...x, thumbnail_url: u }))} />
      {err("thumbnail_url")}
      <div className="flex items-center gap-2">
        <Switch id="theme-published" checked={!!v.published} onCheckedChange={(c) => setV((x) => ({ ...x, published: c }))} data-testid="theme-field-published" />
        <Label htmlFor="theme-published">Active</Label>
      </div>
      <p className="-mt-2 text-xs text-muted-fg">An active story shows on Discover in its region while it has at least one available slide; its collection page is public only while active.</p>
      {formError && <p className="text-sm text-destructive" data-testid="theme-form-error">{formError}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={save.isPending} className="bg-gold text-black hover:bg-gold-hover" data-testid="theme-save">
          {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Save
        </Button>
      </div>
    </form>
  );
}

/** The customer story slide in miniature (brief 1 Dec 2026 #6 / #10). `lang` = 'nl' | 'en'; empty short text takes no space. */
export function PostPreview({ theme, post, lang = "nl", index = 0, total = 1, className = "" }) {
  const headline = (lang === "nl" ? post.headline_nl : post.headline_en) || (lang === "nl" ? post.gift_title_nl || post.gift_title_en : post.gift_title_en || post.gift_title_nl) || "";
  const description = ((lang === "nl" ? post.description_nl : post.description_en) ?? "").trim();
  const top = post.text_position === "top_right" || post.text_position === "top_left";
  const themeName = lang === "nl" ? theme.name_nl : theme.name_en;
  const isVideo = post.media_type === "video";
  const media = imgSrc(post.preview_url ?? post.photo_url);
  const initials = String(post.business_name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "·";
  return (
    <div className={`relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-black text-white ${className}`} data-no-translate data-testid="post-preview" data-position={top ? "top_right" : "bottom_left"}>
      {isVideo
        ? <video src={media ?? undefined} muted playsInline autoPlay loop className="absolute inset-0 size-full object-cover" />
        // eslint-disable-next-line @next/next/no-img-element -- the Gift photo
        : <img src={media} alt="" className="absolute inset-0 size-full object-cover" />}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-black/60 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 to-transparent" />
      {top && <div className="pointer-events-none absolute inset-x-0 top-0 h-[45%] bg-gradient-to-b from-black/55 to-transparent" />}
      <div className="absolute inset-x-0 top-0 px-2 pt-2">
        <div className="flex gap-0.5">
          {Array.from({ length: Math.max(total, 1) }).map((_, i) => <span key={i} className={`h-[2px] flex-1 rounded-full ${i < index ? "bg-white" : "bg-white/35"}`} />)}
        </div>
        <div className="mt-2 flex items-center gap-1.5">
          <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-[8px] font-bold text-[#101622]">
            {/* eslint-disable-next-line @next/next/no-img-element -- approved business logo */}
            {post.business_logo_url ? <img src={post.business_logo_url} alt="" className="size-full object-contain" /> : initials}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[10px] font-bold">{post.business_name}</p>
            <p className="flex items-center truncate text-[8px] text-white/90 underline underline-offset-1">{themeName}<ChevronRight className="size-2.5 shrink-0" aria-hidden="true" /></p>
          </div>
          <Pause className="size-3 shrink-0 fill-current" aria-hidden="true" />
          <X className="size-3.5 shrink-0" aria-hidden="true" />
        </div>
      </div>
      <div className={`absolute inset-x-0 px-3 [text-shadow:0_1px_2px_rgba(0,0,0,.45)] ${top ? "top-[54px] flex flex-col items-end text-right" : "bottom-[58px]"}`} data-testid="post-preview-text">
        <p className="text-[18px] font-extrabold leading-[1.05]" data-testid="post-preview-headline">{headline}</p>
        {description && <p className="mt-1 text-[9px] leading-snug" data-testid="post-preview-description">{description}</p>}
      </div>
      <div className="absolute bottom-3 left-3 flex flex-col items-start gap-1">
        <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-2.5 py-1 text-[9px] font-bold text-[#101622]">
          {lang === "nl" ? "Bekijk cadeau" : "View gift"}<ChevronRight className="size-2.5" aria-hidden="true" />
        </span>
        <span className="px-0.5 text-[8px] font-semibold underline">{lang === "nl" ? "Bekijk alle cadeaus" : "View all gifts"}</span>
      </div>
    </div>
  );
}
