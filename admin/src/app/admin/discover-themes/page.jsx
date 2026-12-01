"use client";

/**
 * Discover theme circles (client brief 04, migration 251): every theme per region. Create, edit, publish / unpublish, order and
 * delete themes here; the posts of a theme are built on its own page ("Posts"). A theme shows on Discover in its region only while it
 * is published AND has at least one available post (a post whose Gift is LIVE). Success only after the server confirms.
 */
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Images, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { discoverThemesService } from "@/services/discoverThemesService";
import { ThemeForm, imgSrc, ringColor } from "@/components/admin/DiscoverThemeParts";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export default function DiscoverThemesAdminPage() {
  const qc = useQueryClient();
  const pathname = usePathname();
  const base = pathname?.startsWith("/lg-admin") ? "/lg-admin/discover-themes" : "/admin/discover-themes";
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["discover-themes"], queryFn: () => discoverThemesService.list() });
  const [editing, setEditing] = useState(null); // {} = new
  const [deleting, setDeleting] = useState(null);
  const [region, setRegion] = useState("");
  const [rowError, setRowError] = useState("");
  const areas = data?.areas ?? [];
  const all = data?.themes ?? [];
  const themes = region ? all.filter((t) => t.area_id === region) : all;
  const patch = useMutation({
    mutationFn: ({ id, body }) => discoverThemesService.update(id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["discover-themes"] }),
    onError: (err) => setRowError(err.message ?? "Could not save"),
  });
  const remove = useMutation({
    mutationFn: (id) => discoverThemesService.remove(id),
    onSuccess: () => { setDeleting(null); qc.invalidateQueries({ queryKey: ["discover-themes"] }); },
    onError: (err) => setRowError(err.message ?? "Could not delete"),
  });
  async function move(i, d) {
    const a = themes[i]; const b = themes[i + d];
    if (!a || !b) return;
    setRowError("");
    const ao = a.sort_order === b.sort_order ? b.sort_order + d : b.sort_order;
    try {
      await discoverThemesService.update(a.id, { sort_order: Math.max(0, ao) });
      await discoverThemesService.update(b.id, { sort_order: a.sort_order });
    } catch (err) {
      setRowError(err.message ?? "Could not reorder");
    }
    qc.invalidateQueries({ queryKey: ["discover-themes"] });
  }

  return (
    <>
      <PageHeader
        title="Stories & collections"
        description="The story circles at the top of Discover, per region, and their collection pages. Each slide is a photo or video of a LIVE Gift; a story shows only while it is active and has at least one available slide."
        actions={<Button size="sm" disabled={!data?.available} onClick={() => setEditing({})} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="theme-new"><Plus className="size-4" aria-hidden="true" />New story</Button>}
      />
      <div className="space-y-4 p-4 sm:p-6">
        {isLoading && <div className="h-40 animate-pulse rounded-lg bg-surface-muted" />}
        {isError && <p className="text-sm text-destructive">{error?.message ?? "Could not load"}</p>}
        {data && !data.available && <p className="rounded-md border border-border bg-surface p-3 text-sm text-muted-fg" data-testid="theme-unavailable">Available once database migration 251 is applied.</p>}
        {rowError && <p className="text-sm text-destructive">{rowError}</p>}
        {data?.available && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="theme-region-filter" className="text-sm font-medium text-charcoal">Region</label>
              <select id="theme-region-filter" value={region} onChange={(e) => setRegion(e.target.value)} className="h-9 rounded-md border border-border bg-surface px-3 text-sm" data-testid="theme-region-filter">
                <option value="">All regions</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <ul className="space-y-3" data-testid="theme-list">
              {themes.map((t, i) => (
                <li key={t.id} className={cn("rounded-lg border border-border bg-surface p-3", !t.published && "opacity-80")} data-testid="theme-row" data-theme-id={t.id}>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="size-14 shrink-0 rounded-full border-[2.5px] bg-surface p-0.5" style={{ borderColor: ringColor(t.effective_category) }}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnail */}
                      {imgSrc(t.preview_thumbnail_url) && <img src={imgSrc(t.preview_thumbnail_url)} alt="" className="size-full rounded-full object-cover" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-charcoal" data-no-translate>{t.name_nl} <span className="font-normal text-muted-fg">/ {t.name_en}</span></p>
                      <p className="text-xs text-muted-fg">
                        <span data-no-translate>{t.area_name}</span> · <span>{`${t.post_count} slides · ${t.available_post_count} available`}</span>
                      </p>
                    </div>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", t.is_visible ? "bg-success/10 text-success" : "bg-muted text-muted-fg")} data-testid="theme-visibility">
                      {t.is_visible ? "On Discover" : t.published ? "Hidden: no available slide" : "Inactive"}
                    </span>
                    <Switch checked={t.published} onCheckedChange={(on) => { setRowError(""); patch.mutate({ id: t.id, body: { published: on } }); }} aria-label="Active" data-testid="theme-publish" />
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30"><ArrowUp size={15} /></button>
                    <button type="button" aria-label="Move down" disabled={i === themes.length - 1} onClick={() => move(i, 1)} className="cursor-pointer rounded p-1 hover:bg-border/40 disabled:opacity-30"><ArrowDown size={15} /></button>
                    <Button size="sm" variant="outline" asChild className="cursor-pointer">
                      <Link href={`${base}/${t.id}`} data-testid="theme-posts-link"><Images className="size-3.5" aria-hidden="true" />Slides & Gifts</Link>
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditing(t)} className="cursor-pointer" data-testid="theme-edit"><Pencil className="size-3.5" aria-hidden="true" />Edit</Button>
                    <Button size="sm" variant="outline" onClick={() => setDeleting(t)} className="cursor-pointer text-destructive" data-testid="theme-delete"><Trash2 className="size-3.5" aria-hidden="true" />Delete</Button>
                  </div>
                </li>
              ))}
              {themes.length === 0 && <li className="text-xs text-muted-fg">No stories yet: create one with the button above.</li>}
            </ul>
          </>
        )}
      </div>
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit story" : "New story"}</DialogTitle></DialogHeader>
          {editing !== null && <ThemeForm initial={editing} areas={areas} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete story?</DialogTitle>
            <DialogDescription>The story, its slides and its collection page are removed. The Gifts and their photos stay as they are.</DialogDescription>
          </DialogHeader>
          <p className="text-sm font-medium text-charcoal" data-no-translate>{deleting?.name_nl} / {deleting?.name_en}</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate(deleting?.id)} data-testid="theme-delete-confirm">
              {remove.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
