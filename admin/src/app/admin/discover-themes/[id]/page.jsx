"use client";

/**
 * One Discover theme (client brief 04 p2/p3, migration 251): build the post sequence.
 *   1 Choose a Gift   LIVE Gifts of the theme's region only, every photo of the chosen Gift as a selectable thumbnail.
 *   2 Photos -> posts select one or more photos (marked, count on the button "Add 3"); each photo becomes its own post of that Gift.
 *   3 Compose         repeat for other Gifts / businesses; drag (or the arrows) to reorder posts freely; "Save order".
 *   4 Edit a post     "Edit post": headline (starts as the Gift name), optional short text, text position bottom left (default) or
 *                     top left, with a live preview that updates on every change; "Save post" changes only that post.
 * Success only after the server confirms; the list and the preview always show the server's saved state.
 */
import { useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, Check, CheckCircle2, Copy, Film, GripVertical, Loader2, Pencil, Play, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { discoverThemesService } from "@/services/discoverThemesService";
import { HIDDEN_REASON, PostPreview, ThemeForm, imgSrc, ringColor } from "@/components/admin/DiscoverThemeParts";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const POSITION_LABEL = { bottom_left: "Bottom left", top_right: "Top right", top_left: "Top right" };

function PositionIcon({ top }) {
  return (
    <span className={cn("flex h-8 w-5 shrink-0 flex-col justify-between rounded-[4px] border border-current p-[3px]", top ? "items-end" : "items-start")} aria-hidden="true">
      <span className={cn("h-[2px] w-2.5 rounded bg-current", !top && "opacity-0")} />
      <span className={cn("h-[2px] w-2.5 rounded bg-current", top && "opacity-0")} />
    </span>
  );
}

function PostEditor({ theme, post, index, total, onClose }) {
  const qc = useQueryClient();
  const [lang, setLang] = useState("nl");
  const [v, setV] = useState({
    headline_nl: post.headline_nl ?? "",
    headline_en: post.headline_en ?? "",
    description_nl: post.description_nl ?? "",
    description_en: post.description_en ?? "",
    text_position: post.text_position === "bottom_left" || !post.text_position ? "bottom_left" : "top_right",
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => discoverThemesService.updatePost(theme.id, post.id, {
      headline_nl: v.headline_nl.trim(), headline_en: v.headline_en.trim(), description_nl: v.description_nl.trim(), description_en: v.description_en.trim(), text_position: v.text_position,
    }),
    onSuccess: (data) => { qc.setQueryData(["discover-theme", theme.id], data); qc.invalidateQueries({ queryKey: ["discover-themes"] }); onClose(); },
    onError: (err) => setError(err.data?.message ?? err.message ?? "Could not save"),
  });
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const giftName = lang === "nl" ? post.gift_title_nl || post.gift_title_en : post.gift_title_en || post.gift_title_nl;
  const hk = `headline_${lang}`; const dk = `description_${lang}`;
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_220px]" data-testid="post-editor">
      <form onSubmit={(e) => { e.preventDefault(); setError(""); save.mutate(); }} className="space-y-4">
        <p className="-mt-2 text-sm text-muted-fg" data-no-translate>{post.gift_title_nl || post.gift_title_en} / {post.business_name}</p>
        <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="Language">
          {["nl", "en"].map((l) => (
            <button key={l} type="button" onClick={() => setLang(l)} aria-pressed={lang === l} className={cn("cursor-pointer rounded px-3 py-1 text-xs font-semibold", lang === l ? "bg-charcoal text-white" : "text-muted-fg")} data-testid={`post-lang-${l}`} data-no-translate>{l.toUpperCase()}</button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="post-headline">Headline</Label>
          <Input id="post-headline" value={v[hk]} onChange={set(hk)} maxLength={80} placeholder={giftName ?? ""} data-testid="post-field-headline" />
          <p className="text-xs text-muted-fg">Empty = the Gift name.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="post-description">Short text (optional)</Label>
          <Textarea id="post-description" value={v[dk]} onChange={set(dk)} maxLength={160} rows={2} data-testid="post-field-description" />
          <p className="text-right text-xs text-muted-fg" data-no-translate>{v[dk].length}/160</p>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">Text position</legend>
          <div className="grid grid-cols-2 gap-2">
            {["bottom_left", "top_right"].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setV((x) => ({ ...x, text_position: p }))}
                aria-pressed={v.text_position === p}
                data-testid={`post-position-${p}`}
                className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm", v.text_position === p ? "border-[#EC0005] bg-[#EC0005]/5 font-semibold text-charcoal" : "border-border bg-surface text-charcoal")}
              >
                <PositionIcon top={p === "top_right"} />{POSITION_LABEL[p]}
              </button>
            ))}
          </div>
        </fieldset>
        {error && <p className="text-sm text-destructive" data-testid="post-error">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={save.isPending} className="cursor-pointer bg-charcoal text-white hover:bg-charcoal/90" data-testid="post-save">
            {save.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Save post
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        </div>
      </form>
      <div>
        <p className="mb-2 text-sm font-semibold text-charcoal">Live preview</p>
        <PostPreview theme={theme} post={{ ...post, ...v }} lang={lang} index={index} total={total} regionName={theme.area_name} />
      </div>
    </div>
  );
}

function PostsList({ theme }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState(null);
  const [dragId, setDragId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [saved, setSaved] = useState(false);
  const list = draft ?? theme.posts;
  const saveOrder = useMutation({
    mutationFn: () => discoverThemesService.orderPosts(theme.id, list.map((p) => p.id)),
    onSuccess: (data) => { qc.setQueryData(["discover-theme", theme.id], data); setDraft(null); setSaved(true); setTimeout(() => setSaved(false), 2000); },
  });
  const removePost = useMutation({
    mutationFn: (postId) => discoverThemesService.removePost(theme.id, postId),
    onSuccess: (data) => { qc.setQueryData(["discover-theme", theme.id], data); qc.invalidateQueries({ queryKey: ["discover-themes"] }); setDraft(null); },
  });
  const edit = (next) => { setDraft(next); setSaved(false); };
  const move = (from, to) => {
    if (to < 0 || to >= list.length || from === to) return;
    const n = [...list]; const [it] = n.splice(from, 1); n.splice(to, 0, it); edit(n);
  };
  const editingIndex = editing ? theme.posts.findIndex((p) => p.id === editing.id) : -1;
  return (
    <section className="space-y-3" data-testid="theme-posts">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-charcoal">{`Posts (${list.length})`}</h2>
        <div className="flex items-center gap-2">
          {draft !== null && <Button size="sm" variant="outline" onClick={() => setDraft(null)}>Discard changes</Button>}
          <Button size="sm" onClick={() => saveOrder.mutate()} disabled={draft === null || saveOrder.isPending} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="posts-save-order">
            {saveOrder.isPending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}Save order
          </Button>
          {saved && <span className="inline-flex items-center gap-1 text-xs text-success" data-testid="posts-order-saved"><CheckCircle2 className="size-3.5" aria-hidden="true" />Saved</span>}
        </div>
      </div>
      {saveOrder.isError && <p className="text-xs text-destructive">{saveOrder.error?.message ?? "Could not save"}</p>}
      <p className="text-xs text-muted-fg">Drag a post (or use the arrows) to change the order on Discover. Posts of different Gifts and businesses can be mixed freely.</p>
      <ol className="space-y-1.5" data-testid="post-list">
        {list.map((p, i) => (
          <li
            key={p.id}
            draggable
            onDragStart={(e) => { setDragId(p.id); e.dataTransfer.effectAllowed = "move"; }}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }}
            onDrop={(e) => { e.preventDefault(); const from = list.findIndex((x) => x.id === dragId); move(from, i); setDragId(null); }}
            onDragEnd={() => setDragId(null)}
            className={cn("flex items-center gap-2 rounded-md border border-border bg-surface px-2 py-2 text-sm", dragId === p.id && "opacity-50")}
            data-testid="post-row"
            data-post-id={p.id}
          >
            <GripVertical className="size-4 shrink-0 cursor-grab text-muted-fg" aria-hidden="true" />
            <span className="w-5 text-xs font-semibold text-muted-fg">{i + 1}.</span>
            {p.media_type === "video"
              ? <span className="relative h-14 w-10 shrink-0 overflow-hidden rounded bg-black" data-testid="post-row-video"><video src={p.preview_url ?? undefined} muted playsInline preload="metadata" className="size-full object-cover" /><Film className="absolute bottom-0.5 right-0.5 size-3.5 text-white" aria-hidden="true" /></span>
              // eslint-disable-next-line @next/next/no-img-element -- the Gift photo
              : <img src={imgSrc(p.photo_url)} alt="" className="h-14 w-10 shrink-0 rounded object-cover" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-charcoal" data-no-translate data-testid="post-row-headline">{p.headline_nl || p.gift_title_nl || p.gift_title_en}</span>
              <span className="block truncate text-xs text-muted-fg"><span data-no-translate>{p.gift_title_nl || p.gift_title_en} · {p.business_name}</span> · <span>{POSITION_LABEL[p.text_position] ?? p.text_position}</span></span>
              {p.hidden_reason && <span className="mt-0.5 inline-block rounded bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium text-destructive" data-testid="post-hidden">{`Hidden on Discover: ${HIDDEN_REASON[p.hidden_reason] ?? p.hidden_reason}`}</span>}
            </span>
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30" data-testid="post-up"><ArrowUp size={14} /></button>
            <button type="button" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, i + 1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30" data-testid="post-down"><ArrowDown size={14} /></button>
            <button type="button" aria-label="Edit post" disabled={draft !== null} onClick={() => setEditing(p)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30" data-testid="post-edit"><Pencil size={14} /></button>
            <button type="button" aria-label="Delete post" disabled={draft !== null || removePost.isPending} onClick={() => removePost.mutate(p.id)} className="cursor-pointer rounded p-1 text-destructive hover:bg-destructive/10 disabled:opacity-30" data-testid="post-delete"><Trash2 size={14} /></button>
          </li>
        ))}
        {list.length === 0 && <li className="text-xs text-muted-fg">No posts yet: choose a Gift below and add its photos.</li>}
      </ol>
      {draft !== null && <p className="text-xs text-muted-fg">Save the order before editing or deleting a post.</p>}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>Edit post</DialogTitle></DialogHeader>
          {editing && <PostEditor key={editing.id} theme={theme} post={editing} index={Math.max(0, editingIndex)} total={theme.posts.length} onClose={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function AddPosts({ theme }) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [giftId, setGiftId] = useState(null);
  const [selected, setSelected] = useState([]);
  const [withVideo, setWithVideo] = useState(false);
  const search = useQuery({ queryKey: ["discover-theme-gifts", theme.id, q.trim()], queryFn: () => discoverThemesService.searchGifts(theme.id, q.trim()) });
  const gifts = search.data?.gifts ?? [];
  const gift = gifts.find((g) => g.id === giftId) ?? null;
  const add = useMutation({
    mutationFn: () => discoverThemesService.addPosts(theme.id, giftId, selected, withVideo ? gift?.video?.url : null),
    onSuccess: (data) => {
      qc.setQueryData(["discover-theme", theme.id], data);
      qc.invalidateQueries({ queryKey: ["discover-themes"] });
      qc.invalidateQueries({ queryKey: ["discover-theme-gifts", theme.id] });
      setSelected([]); setWithVideo(false);
    },
  });
  const count = selected.length + (withVideo ? 1 : 0);
  const toggle = (url) => setSelected((s) => (s.includes(url) ? s.filter((x) => x !== url) : [...s, url]));
  return (
    <section className="space-y-3 rounded-lg border border-border bg-surface p-3" data-testid="theme-add-posts">
      <h2 className="text-sm font-semibold text-charcoal">Add slides</h2>
      <p className="text-xs text-muted-fg">Choose a LIVE Gift from this region, then select one or more of its photos (or its video): each becomes its own slide.</p>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-fg" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Gift or business…" className="pl-9" data-testid="theme-gift-search" />
      </div>
      <ul className="max-h-64 space-y-1 overflow-auto rounded-md border border-border p-1" data-testid="theme-gift-results">
        {search.isLoading && <li className="px-2 py-1.5 text-xs text-muted-fg">Searching…</li>}
        {search.isError && <li className="px-2 py-1.5 text-xs text-destructive">{search.error?.message ?? "Could not load"}</li>}
        {gifts.map((g) => (
          <li key={g.id}>
            <button
              type="button"
              onClick={() => { setGiftId(g.id); setSelected([]); setWithVideo(false); add.reset(); }}
              aria-pressed={giftId === g.id}
              className={cn("flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-muted", giftId === g.id && "bg-gold/15")}
              data-testid="theme-gift-result"
              data-gift-id={g.id}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- Gift photo */}
              <img src={imgSrc(g.photos[0]?.url)} alt="" className="size-8 shrink-0 rounded object-cover" />
              <span className="min-w-0 flex-1 truncate"><span data-no-translate>{g.title_nl || g.title_en}</span> <span className="text-muted-fg">· <span data-no-translate>{g.business_name}</span> · <span>{`${g.photos.length} photos`}</span>{g.video ? <> · <span>Video</span></> : null}</span></span>
            </button>
          </li>
        ))}
        {search.data && gifts.length === 0 && <li className="px-2 py-1.5 text-xs text-muted-fg">No LIVE Gifts found in this region.</li>}
      </ul>
      {gift && (
        <div className="space-y-2" data-testid="theme-photo-picker">
          <p className="text-sm font-medium text-charcoal"><span data-no-translate>{gift.title_nl || gift.title_en} / {gift.business_name}</span></p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {gift.photos.map((p) => {
              const on = selected.includes(p.url);
              return (
                <button
                  key={p.url}
                  type="button"
                  disabled={p.added}
                  onClick={() => toggle(p.url)}
                  aria-pressed={on}
                  aria-label={p.added ? "Already in this story" : on ? "Selected photo" : "Select photo"}
                  className={cn("relative aspect-[3/4] cursor-pointer overflow-hidden rounded-lg border-2 disabled:cursor-default", on ? "border-[#EC0005]" : "border-transparent", p.added && "opacity-50")}
                  data-testid="theme-photo"
                  data-selected={on ? "1" : "0"}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- Gift photo */}
                  <img src={imgSrc(p.url)} alt="" className="size-full object-cover" />
                  {on && <span className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-[#EC0005] text-white"><Check className="size-4" aria-hidden="true" /></span>}
                  {p.added && <span className="absolute inset-x-1 bottom-1 rounded bg-black/70 px-1 py-0.5 text-[10px] font-medium text-white">Added</span>}
                </button>
              );
            })}
            {gift.video && (
              <button
                type="button"
                disabled={gift.video.added}
                onClick={() => setWithVideo((v) => !v)}
                aria-pressed={withVideo}
                aria-label={gift.video.added ? "Already in this story" : withVideo ? "Selected video" : "Select video"}
                className={cn("relative aspect-[3/4] cursor-pointer overflow-hidden rounded-lg border-2 bg-black disabled:cursor-default", withVideo ? "border-[#EC0005]" : "border-transparent", gift.video.added && "opacity-50")}
                data-testid="theme-video"
                data-selected={withVideo ? "1" : "0"}
              >
                <video src={gift.video.preview_url ?? undefined} muted playsInline preload="metadata" className="size-full object-cover" />
                <span className="absolute inset-0 flex items-center justify-center"><span className="flex size-8 items-center justify-center rounded-full bg-black/55 text-white"><Play className="ml-0.5 size-4 fill-current" aria-hidden="true" /></span></span>
                {gift.video.duration_seconds ? <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[10px] font-medium text-white" data-no-translate>{`${Math.round(gift.video.duration_seconds)} s`}</span> : null}
                {withVideo && <span className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-[#EC0005] text-white"><Check className="size-4" aria-hidden="true" /></span>}
                {gift.video.added && <span className="absolute inset-x-1 bottom-1 rounded bg-black/70 px-1 py-0.5 text-[10px] font-medium text-white">Added</span>}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" disabled={!count || add.isPending} onClick={() => add.mutate()} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="theme-add-button">
              {add.isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Plus className="size-3.5" aria-hidden="true" />}
              {count ? `Add ${count}` : "Add"}
            </Button>
            {add.isError && <span className="text-xs text-destructive">{add.error?.data?.message ?? add.error?.message ?? "Could not add"}</span>}
          </div>
        </div>
      )}
    </section>
  );
}

const LG_SITE = (process.env.NEXT_PUBLIC_LG_APP_URL || "https://local-gifts.vercel.app").replace(/\/$/, "");
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null);
const RESET_TYPE = { manual: "Manual", content_update: "Content update" };

/** Circle / collection cover: the first photo slide by default; Admin picks another photo slide (circular crop preview), order unchanged. */
function CoverPicker({ theme }) {
  const qc = useQueryClient();
  const photos = theme.posts.filter((p) => p.media_type !== "video" && !p.hidden_reason);
  const save = useMutation({
    mutationFn: (postId) => discoverThemesService.update(theme.id, { cover_post_id: postId }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["discover-theme", theme.id] }); qc.invalidateQueries({ queryKey: ["discover-themes"] }); },
  });
  const current = theme.cover_post_id ?? (theme.thumbnail_url ? null : photos[0]?.id ?? null);
  return (
    <section className="space-y-2 rounded-lg border border-border bg-surface p-3" data-testid="theme-cover">
      <h2 className="text-sm font-semibold text-charcoal">Cover</h2>
      <p className="text-xs text-muted-fg">The circle on Discover and the collection banner. Default: the first photo slide. Choosing another photo does not change the slide order.</p>
      <div className="flex items-center gap-4">
        <span className="size-20 shrink-0 rounded-full p-[3px]" style={{ background: ringColor(theme.effective_category) }} data-testid="theme-cover-preview">
          <span className="flex size-full items-center justify-center rounded-full bg-white p-[2px]">
            {/* eslint-disable-next-line @next/next/no-img-element -- circular crop preview of the cover */}
            {imgSrc(theme.cover_url) && <img src={imgSrc(theme.cover_url)} alt="" className="size-full rounded-full object-cover" />}
          </span>
        </span>
        <p className="text-xs text-muted-fg">{theme.thumbnail_url && !theme.cover_post_id ? "Uploaded cover image in use (Edit story to remove it)." : "Circular crop as shown on Discover."}</p>
      </div>
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-2" data-testid="theme-cover-options">
          {photos.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => save.mutate(p.id)}
                disabled={save.isPending || current === p.id}
                aria-pressed={current === p.id}
                aria-label="Use this photo as cover"
                className={cn("relative size-14 cursor-pointer overflow-hidden rounded-full border-2 disabled:cursor-default", current === p.id ? "border-[#EC0005]" : "border-transparent")}
                data-testid="theme-cover-option"
                data-post-id={p.id}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- slide photo */}
                <img src={imgSrc(p.photo_url)} alt="" className="size-full object-cover" />
                {current === p.id && <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-white"><Check className="size-5" aria-hidden="true" /></span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {save.isError && <p className="text-xs text-destructive">{save.error?.data?.message ?? save.error?.message ?? "Could not save"}</p>}
    </section>
  );
}

/** The collection page's Gifts: seeded with the slides' Gifts; Admin adds LIVE Gifts of the region, removes and orders them. */
function CollectionGifts({ theme }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState(null);
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState(false);
  const list = draft ?? theme.collection_gifts ?? [];
  const search = useQuery({ queryKey: ["discover-theme-gifts", theme.id, `c:${q.trim()}`], queryFn: () => discoverThemesService.searchGifts(theme.id, q.trim()), enabled: q.trim().length >= 2 });
  const save = useMutation({
    mutationFn: () => discoverThemesService.setGifts(theme.id, list.map((g) => g.gift_id)),
    onSuccess: (data) => { qc.setQueryData(["discover-theme", theme.id], data); qc.invalidateQueries({ queryKey: ["discover-themes"] }); setDraft(null); setSaved(true); setTimeout(() => setSaved(false), 2000); },
  });
  const edit = (next) => { setDraft(next); setSaved(false); };
  const move = (i, d) => { const n = [...list]; [n[i], n[i + d]] = [n[i + d], n[i]]; edit(n); };
  const inList = new Set(list.map((g) => g.gift_id));
  return (
    <section className="space-y-3 rounded-lg border border-border bg-surface p-3" data-testid="theme-collection">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-charcoal">{`Collection Gifts (${list.length})`}</h2>
        <div className="flex items-center gap-2">
          {draft !== null && <Button size="sm" variant="outline" onClick={() => setDraft(null)}>Discard changes</Button>}
          <Button size="sm" onClick={() => save.mutate()} disabled={draft === null || save.isPending} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="collection-save">
            {save.isPending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}Save Gifts
          </Button>
          {saved && <span className="inline-flex items-center gap-1 text-xs text-success" data-testid="collection-saved"><CheckCircle2 className="size-3.5" aria-hidden="true" />Saved</span>}
        </div>
      </div>
      <p className="text-xs text-muted-fg">The Gifts on the collection page, in this order (visitors can still sort by distance or price). A Gift added as a slide joins automatically. Only LIVE Gifts are shown.</p>
      {save.isError && <p className="text-xs text-destructive">{save.error?.data?.message ?? save.error?.message ?? "Could not save"}</p>}
      <ol className="space-y-1.5" data-testid="collection-list">
        {list.map((g, i) => (
          <li key={g.gift_id} className="flex items-center gap-2 rounded-md border border-border bg-surface px-2 py-2 text-sm" data-testid="collection-row" data-gift-id={g.gift_id}>
            <span className="w-5 text-xs font-semibold text-muted-fg">{i + 1}.</span>
            {/* eslint-disable-next-line @next/next/no-img-element -- Gift photo */}
            {imgSrc(g.image_url) ? <img src={imgSrc(g.image_url)} alt="" className="size-9 shrink-0 rounded object-cover" /> : <span className="size-9 shrink-0 rounded bg-surface-muted" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-charcoal" data-no-translate>{g.title_nl || g.title_en}</span>
              <span className="block truncate text-xs text-muted-fg" data-no-translate>{g.business_name}</span>
              {g.hidden_reason && <span className="mt-0.5 inline-block rounded bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium text-destructive">{`Hidden on the collection page: ${HIDDEN_REASON[g.hidden_reason] ?? g.hidden_reason}`}</span>}
            </span>
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30" data-testid="collection-up"><ArrowUp size={14} /></button>
            <button type="button" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30" data-testid="collection-down"><ArrowDown size={14} /></button>
            <button type="button" aria-label="Remove from collection" onClick={() => edit(list.filter((x) => x.gift_id !== g.gift_id))} className="cursor-pointer rounded p-1 text-destructive hover:bg-destructive/10" data-testid="collection-remove"><Trash2 size={14} /></button>
          </li>
        ))}
        {list.length === 0 && <li className="text-xs text-muted-fg">No Gifts yet: add slides or search below.</li>}
      </ol>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-fg" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a LIVE Gift to add…" className="pl-9" data-testid="collection-search" />
      </div>
      {q.trim().length >= 2 && (
        <ul className="max-h-56 space-y-1 overflow-auto rounded-md border border-border p-1">
          {search.isLoading && <li className="px-2 py-1.5 text-xs text-muted-fg">Searching…</li>}
          {(search.data?.gifts ?? []).map((g) => (
            <li key={g.id}>
              <button
                type="button"
                disabled={inList.has(g.id)}
                onClick={() => edit([...list, { gift_id: g.id, title_nl: g.title_nl, title_en: g.title_en, business_name: g.business_name, image_url: g.photos?.[0]?.url ?? null, hidden_reason: null }])}
                className="flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-surface-muted disabled:cursor-default disabled:opacity-50"
                data-testid="collection-result"
                data-gift-id={g.id}
              >
                <Plus className="size-3.5 shrink-0 text-gold" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate"><span data-no-translate>{g.title_nl || g.title_en}</span> <span className="text-muted-fg">· <span data-no-translate>{g.business_name}</span></span></span>
                {inList.has(g.id) && <span className="text-xs text-muted-fg">In collection</span>}
              </button>
            </li>
          ))}
          {search.data && (search.data.gifts ?? []).length === 0 && <li className="px-2 py-1.5 text-xs text-muted-fg">No LIVE Gifts found in this region.</li>}
        </ul>
      )}
    </section>
  );
}

/** Public collection URL (copy) and the manual "Reset now" with the last global reset. */
function StoryMeta({ theme }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = theme.public_path ? `${LG_SITE}${theme.public_path}` : null;
  const reset = useMutation({
    mutationFn: () => discoverThemesService.reset(theme.id),
    onSuccess: () => { setConfirm(false); qc.invalidateQueries({ queryKey: ["discover-theme", theme.id] }); qc.invalidateQueries({ queryKey: ["discover-themes"] }); },
  });
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-3 sm:grid-cols-2" data-testid="theme-meta">
      <div className="min-w-0 space-y-1">
        <h2 className="text-sm font-semibold text-charcoal">Collection page</h2>
        {url ? (
          <>
            <p className="truncate text-xs" data-no-translate><a href={url} target="_blank" rel="noreferrer" className="text-gold hover:underline" data-testid="theme-public-url">{url}</a></p>
            <Button size="sm" variant="outline" className="cursor-pointer" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ } }} data-testid="theme-copy-url">
              {copied ? <CheckCircle2 className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}{copied ? "Copied" : "Copy link"}
            </Button>
            <p className="text-xs text-muted-fg">{theme.published ? "Public while the story is active (campaigns, social media, QR codes)." : "Not public: the story is inactive."}</p>
          </>
        ) : <p className="text-xs text-muted-fg">Available once database migration 259 is applied.</p>}
      </div>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-charcoal">Viewing status</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          <dt className="text-muted-fg">Last reset</dt><dd className="text-charcoal" data-testid="theme-last-reset">{fmtDate(theme.last_reset_at) ?? "Never"}</dd>
          <dt className="text-muted-fg">Reset type</dt><dd className="text-charcoal" data-testid="theme-reset-type">{RESET_TYPE[theme.last_reset_type] ?? "None"}</dd>
        </dl>
        <Button size="sm" variant="outline" className="cursor-pointer" disabled={!theme.stories_v2} onClick={() => setConfirm(true)} data-testid="theme-reset"><RotateCcw className="size-3.5" aria-hidden="true" />Reset now</Button>
        <p className="text-xs text-muted-fg">Shows the story as new to every visitor again (coloured ring), content unchanged. Adding or replacing a slide does this automatically.</p>
      </div>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset viewing status?</DialogTitle>
            <DialogDescription>Every visitor, including returning visitors, sees this story as unviewed again. The slides stay as they are.</DialogDescription>
          </DialogHeader>
          {reset.isError && <p className="text-xs text-destructive">{reset.error?.data?.message ?? reset.error?.message ?? "Could not reset"}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button disabled={reset.isPending} onClick={() => reset.mutate()} className="bg-gold text-black hover:bg-gold-hover" data-testid="theme-reset-confirm">
              {reset.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Reset now
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export default function DiscoverThemeEditorPage() {
  const { id } = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const back = pathname?.startsWith("/lg-admin") ? "/lg-admin/discover-themes" : "/admin/discover-themes";
  const { data: theme, isLoading, isError, error } = useQuery({ queryKey: ["discover-theme", id], queryFn: () => discoverThemesService.get(id) });
  const areasQuery = useQuery({ queryKey: ["discover-themes"], queryFn: () => discoverThemesService.list() });
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const publish = useMutation({
    mutationFn: (on) => discoverThemesService.update(id, { published: on }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["discover-theme", id] }); qc.invalidateQueries({ queryKey: ["discover-themes"] }); },
  });
  const remove = useMutation({
    mutationFn: () => discoverThemesService.remove(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["discover-themes"] }); router.push(back); },
  });
  const available = theme?.posts?.filter((p) => !p.hidden_reason).length ?? 0;
  return (
    <>
      <PageHeader
        title={theme ? `${theme.name_nl} / ${theme.name_en}` : "Story"}
        description="Choose LIVE Gifts, turn their photos and videos into slides, put the slides in order and manage the collection page."
        actions={<Button size="sm" variant="outline" asChild><Link href={back}><ArrowLeft className="size-4" aria-hidden="true" />All stories</Link></Button>}
      />
      <div className="space-y-5 p-4 sm:p-6">
        {isLoading && <div className="h-40 animate-pulse rounded-lg bg-surface-muted" />}
        {isError && <p className="text-sm text-destructive">{error?.message ?? "Could not load"}</p>}
        {theme && (
          <>
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-3" data-testid="theme-summary">
              <span className="size-12 shrink-0 rounded-full border-[2.5px] p-0.5" style={{ borderColor: ringColor(theme.effective_category) }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- theme thumbnail */}
                {imgSrc(theme.cover_url) && <img src={imgSrc(theme.cover_url)} alt="" className="size-full rounded-full object-cover" />}
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <p className="text-muted-fg"><span data-no-translate>{theme.area_name}</span> · <span>{`${theme.posts.length} slides · ${available} available`}</span></p>
                <p className={cn("text-xs font-medium", theme.published && available ? "text-success" : "text-muted-fg")} data-testid="theme-summary-status">
                  {theme.published ? (available ? "On Discover" : "Hidden: no available slide") : "Inactive"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="theme-pub" checked={theme.published} onCheckedChange={(on) => publish.mutate(on)} data-testid="theme-detail-publish" />
                <Label htmlFor="theme-pub">Active</Label>
              </div>
              <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={!areasQuery.data} className="cursor-pointer" data-testid="theme-detail-edit"><Pencil className="size-3.5" aria-hidden="true" />Edit story</Button>
              <Button size="sm" variant="outline" onClick={() => setDeleting(true)} className="cursor-pointer text-destructive" data-testid="theme-detail-delete"><Trash2 className="size-3.5" aria-hidden="true" />Delete</Button>
            </div>
            <StoryMeta theme={theme} />
            <div className="grid gap-5 lg:grid-cols-2">
              <PostsList theme={theme} />
              <div className="space-y-5">
                <AddPosts theme={theme} />
                <CoverPicker theme={theme} />
              </div>
            </div>
            {theme.stories_v2 && <CollectionGifts theme={theme} />}
          </>
        )}
      </div>
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>Edit story</DialogTitle></DialogHeader>
          {editing && theme && <ThemeForm initial={{ ...theme, post_count: theme.posts.length }} areas={areasQuery.data?.areas ?? []} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete story?</DialogTitle>
            <DialogDescription>The story, its slides and its collection page are removed. The Gifts and their photos stay as they are.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(false)}>Cancel</Button>
            <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()} data-testid="theme-detail-delete-confirm">
              {remove.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
