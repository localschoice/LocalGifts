"use client";

/**
 * Taxonomy (client review 2023-10-26, Admin 1.0 T1): ONE place to manage what customers choose from in
 * Give and Discover - Categories, Preferences (the subcategories of a category) and Occasions.
 *
 * It reuses the existing, already-audited endpoints (main categories, category labels, Give taxonomy
 * items) - no second implementation. What it adds on top: one three-tab view with search, ordering,
 * activate/deactivate, and a "+ New" / edit wizard: Details -> Preview & impact -> Saved.
 *
 * Rules (from the pack): keys are stable and never reused (renaming keeps the key); a used item is
 * deactivated, never deleted (there is no delete here); a preference belongs to exactly one existing
 * category (fixed at creation); both NL and EN labels are required.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronDown, ChevronUp, Loader2, Pencil, Plus, Power, Search, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useUrlParam } from "@/hooks/useUrlParam";
import { useMainCategories, useCreateMainCategory, useUpdateMainCategory, useToggleMainCategory, useReorderMainCategories } from "@/hooks/useMainCategories";
import { useCategoryLabels, useCreateCategoryLabel, useUpdateCategoryLabel, useToggleCategoryLabel, useReorderCategoryLabels } from "@/hooks/useCategoryLabels";
import { useGiveTaxonomy, useCreateGiveTaxonomyItem, useUpdateGiveTaxonomyItem, useToggleGiveTaxonomyItem, useReorderGiveTaxonomyItems } from "@/hooks/useGiveTaxonomy";
import { GIVE_ICON_KEYS } from "@/lib/giveIconKeys";
import { GiveIcon } from "@/components/admin/GiveIcon";
import { useOccasionReveal } from "@/hooks/useOccasionReveal";
import OccasionRevealEditor, { UNIVERSAL_REVEAL_KEY } from "@/components/admin/OccasionRevealEditor";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatDate } from "@/utils";

const TABS = [
  { value: "categories", label: "Categories", kind: "category", noun: "category" },
  { value: "preferences", label: "Preferences", kind: "preference", noun: "preference" },
  { value: "occasions", label: "Occasions", kind: "occasion", noun: "occasion" },
];

function useImpact(kind, id, enabled) {
  return useQuery({
    queryKey: ["taxonomy-impact", kind, id],
    queryFn: () => apiFetch(`/api/admin/taxonomy/impact?kind=${kind}&id=${id}`),
    enabled: !!(enabled && kind && id),
  });
}

function ImpactSummary({ impact, loading }) {
  if (loading) return <p className="flex items-center gap-2 text-xs text-muted-fg"><Loader2 size={13} className="animate-spin" /> Checking what uses this…</p>;
  if (!impact) return null;
  const parts = [];
  if (impact.subcategories_total != null) parts.push(`${impact.subcategories_active} of ${impact.subcategories_total} subcategories active`);
  parts.push(`${impact.gifts_live} live Gift${impact.gifts_live === 1 ? "" : "s"} (${impact.gifts_total} in total)`);
  if (impact.businesses != null) parts.push(`${impact.businesses} business${impact.businesses === 1 ? "" : "es"}`);
  return (
    <p className="rounded-md bg-muted/50 p-2.5 text-xs text-charcoal" data-testid="taxonomy-impact">
      Currently used by: {parts.join(" · ")}.
    </p>
  );
}

// ─────────────────────────────── wizard (create / edit) ───────────────────────────────

function ItemWizard({ tab, item, categories, onClose, mutations }) {
  const editing = !!item;
  const [step, setStep] = useState(0);
  const [nameEn, setNameEn] = useState(item?.name_en ?? "");
  const [nameNl, setNameNl] = useState(item?.name_nl ?? "");
  const [categoryId, setCategoryId] = useState(item?.parent_id ?? "");
  const [iconKey, setIconKey] = useState(item?.icon_key ?? "");
  const [imageUrl, setImageUrl] = useState(item?.image_url ?? "");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(null);
  const [saving, setSaving] = useState(false);
  const impact = useImpact(tab.kind, item?.id, editing && step === 1);

  const parent = categories.find((c) => c.id === categoryId);

  function validate() {
    if (!nameEn.trim() || !nameNl.trim()) return "Both the English and the Dutch label are required.";
    if (tab.kind === "preference" && !categoryId) return "Choose the one category this preference belongs to.";
    if (tab.kind === "occasion" && !iconKey) return "Choose an icon.";
    return "";
  }

  async function save() {
    setError("");
    setSaving(true);
    try {
      let result;
      if (tab.kind === "category") {
        const body = { name: nameEn.trim(), name_nl: nameNl.trim(), image_url: imageUrl.trim() || null };
        result = editing ? await mutations.updateCategory.mutateAsync({ id: item.id, data: body }) : await mutations.createCategory.mutateAsync(body);
      } else if (tab.kind === "preference") {
        const body = { name: nameEn.trim(), name_nl: nameNl.trim(), main_category_id: categoryId, image_url: imageUrl.trim() || null };
        result = editing ? await mutations.updateLabel.mutateAsync({ id: item.id, data: body }) : await mutations.createLabel.mutateAsync(body);
      } else {
        const body = { label_en: nameEn.trim(), label_nl: nameNl.trim(), icon_key: iconKey };
        result = editing
          ? await mutations.updateOccasion.mutateAsync({ id: item.id, data: { ...body, expected_updated_at: item.updated_at } })
          : await mutations.createOccasion.mutateAsync({ group: "occasion", ...body });
      }
      let version = null;
      try { version = (await apiFetch("/api/lg/give/taxonomy"))?.taxonomyVersion ?? null; } catch { /* informational only */ }
      setSaved({ key: result?.slug ?? result?.system_key ?? item?.key ?? null, version });
      setStep(2);
    } catch (err) {
      setError(err.data?.error ?? err.message ?? "Could not save.");
      setStep(0);
    } finally {
      setSaving(false);
    }
  }

  const stepTitle = ["Details", "Preview & impact", "Saved"][step];

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-md" data-testid="taxonomy-wizard">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${tab.noun}` : `New ${tab.noun}`} <span className="text-sm font-normal text-muted-fg">· step {step + 1} of 3 · {stepTitle}</span></DialogTitle>
        </DialogHeader>

        {step === 0 && (
          <div className="space-y-3">
            <div className="space-y-1.5"><Label>English label *</Label><Input value={nameEn} onChange={(e) => setNameEn(e.target.value)} data-testid="tax-name-en" /></div>
            <div className="space-y-1.5"><Label>Dutch label *</Label><Input value={nameNl} onChange={(e) => setNameNl(e.target.value)} data-testid="tax-name-nl" /></div>
            {tab.kind === "preference" && (
              <div className="space-y-1.5">
                <Label>Belongs to category *</Label>
                <Select value={categoryId} onValueChange={setCategoryId} disabled={editing}>
                  <SelectTrigger className="cursor-pointer" data-testid="tax-category"><SelectValue placeholder="Select a category…" /></SelectTrigger>
                  <SelectContent>
                    {categories.filter((c) => c.active || c.id === categoryId).map((c) => <SelectItem key={c.id} value={c.id}>{c.name_en} <span className="text-muted-fg">/ {c.name_nl}</span></SelectItem>)}
                  </SelectContent>
                </Select>
                {editing && <p className="text-[11px] text-muted-fg">A preference stays in its category. If it is in the wrong one, deactivate it and create a new one.</p>}
              </div>
            )}
            {tab.kind === "occasion" ? (
              <div className="space-y-1.5">
                <Label>Icon *</Label>
                <Select value={iconKey} onValueChange={setIconKey}>
                  <SelectTrigger className="cursor-pointer" data-testid="tax-icon"><SelectValue placeholder="Select an icon…" /></SelectTrigger>
                  <SelectContent>
                    {GIVE_ICON_KEYS.map((k) => <SelectItem key={k} value={k}><span className="flex items-center gap-2"><GiveIcon iconKey={k} /> {k}</span></SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Image URL (optional)</Label>
                <Input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" />
              </div>
            )}
            {editing && item.key && <p className="text-[11px] text-muted-fg">Key: <span className="font-mono">{item.key}</span> (stays the same when you rename)</p>}
            {error && <p className="text-sm text-destructive" data-testid="tax-error">{error}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" size="sm" className="cursor-pointer" onClick={onClose}>Cancel</Button>
              <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="tax-next"
                onClick={() => { const v = validate(); if (v) { setError(v); return; } setError(""); setStep(1); }}>
                Next →
              </Button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <div className="rounded-lg border border-border p-3 text-sm">
              <p className="font-medium text-charcoal">{nameEn.trim()} <span className="font-normal text-muted-fg">/ {nameNl.trim()}</span></p>
              {parent && <p className="text-xs text-muted-fg">Category: {parent.name_en}</p>}
              {tab.kind === "occasion" && <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-fg"><GiveIcon iconKey={iconKey} /> {iconKey}</p>}
            </div>
            {editing ? (
              <ImpactSummary impact={impact.data} loading={impact.isLoading} />
            ) : (
              <p className="rounded-md bg-muted/50 p-2.5 text-xs text-charcoal">New {tab.noun}: no Gifts use it yet. It gets a stable key of its own and shows in the customer app straight after saving, with no app update needed.</p>
            )}
            <div className="flex justify-between gap-2 pt-1">
              <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setStep(0)} disabled={saving}>← Back</Button>
              <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={save} disabled={saving} data-testid="tax-save">
                {saving && <Loader2 size={13} className="animate-spin" />} {editing ? "Save changes" : `Create ${tab.noun}`}
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3" data-testid="tax-saved">
            <p className="flex items-center gap-2 text-sm font-medium text-success"><CheckCircle2 size={16} /> {editing ? "Changes saved" : `${tab.noun[0].toUpperCase()}${tab.noun.slice(1)} created`}</p>
            <p className="text-xs text-muted-fg">
              {saved?.key && <>Key: <span className="font-mono">{saved.key}</span>. </>}
              The customer app picks this up on its next load.
              {saved?.version ? ` Taxonomy version: ${formatDate(saved.version)}.` : ""}
            </p>
            <div className="flex justify-end"><Button size="sm" className="cursor-pointer" onClick={onClose}>Done</Button></div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────── page ───────────────────────────────

export default function TaxonomyPage() {
  const [tabValue] = useUrlParam("tab", "categories");
  const [query, setQuery] = useUrlParam("q", "");
  const [categoryFilter, setCategoryFilter] = useUrlParam("category", "");
  const [statusFilter, setStatusFilter] = useUrlParam("status", "");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Switching tab changes several URL params at once, so it must be ONE update (separate setters would overwrite each other).
  function selectTab(value) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", value);
    params.delete("category");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }
  const tab = TABS.find((t) => t.value === tabValue) ?? TABS[0];

  const catsQ = useMainCategories();
  const labelsQ = useCategoryLabels();
  const giveQ = useGiveTaxonomy();
  // Gift Reveal V10: page-1 copy per occasion, edited from this same list.
  const revealQ = useOccasionReveal();
  const revealByItem = useMemo(() => new Map((revealQ.data?.items ?? []).map((i) => [i.item_id, i])), [revealQ.data]);
  const [revealEditing, setRevealEditing] = useState(null); // item_id

  const createCategory = useCreateMainCategory();
  const updateCategory = useUpdateMainCategory();
  const toggleCategory = useToggleMainCategory();
  const reorderCategories = useReorderMainCategories();
  const createLabel = useCreateCategoryLabel();
  const updateLabel = useUpdateCategoryLabel();
  const toggleLabel = useToggleCategoryLabel();
  const reorderLabels = useReorderCategoryLabels();
  const createOccasion = useCreateGiveTaxonomyItem();
  const updateOccasion = useUpdateGiveTaxonomyItem();
  const toggleOccasion = useToggleGiveTaxonomyItem();
  const reorderOccasions = useReorderGiveTaxonomyItems();

  const [wizard, setWizard] = useState(null); // { item|null }
  const [confirmToggle, setConfirmToggle] = useState(null);
  const [actionError, setActionError] = useState("");

  const categories = useMemo(
    () => (catsQ.data ?? []).map((c) => ({ id: c.id, kind: "category", name_en: c.name, name_nl: c.name_nl ?? c.name, key: c.slug, active: c.is_active, order: c.sort_order, image_url: c.image_url })),
    [catsQ.data]
  );
  const categoryName = (id) => categories.find((c) => c.id === id)?.name_en ?? "—";
  const preferences = useMemo(
    () => (labelsQ.data ?? []).map((l) => ({ id: l.id, kind: "preference", name_en: l.name, name_nl: l.name_nl ?? l.name, key: l.slug ?? null, active: l.is_active, order: l.sort_order, image_url: l.image_url, parent_id: l.main_category_id })),
    [labelsQ.data]
  );
  const occasions = useMemo(
    () => (giveQ.data ?? []).filter((i) => i.group === "occasion").map((o) => ({ id: o.id, kind: "occasion", name_en: o.label_en, name_nl: o.label_nl, key: o.system_key, active: o.active, order: o.display_order, icon_key: o.icon_key, updated_at: o.updated_at, refs: o.reference_count })),
    [giveQ.data]
  );

  const all = { categories, preferences, occasions }[tab.value];
  const loading = catsQ.isLoading || labelsQ.isLoading || giveQ.isLoading;
  const needle = query.trim().toLowerCase();
  const rows = all
    .filter((r) => (statusFilter === "active" ? r.active : statusFilter === "inactive" ? !r.active : true))
    .filter((r) => (tab.kind === "preference" && categoryFilter ? r.parent_id === categoryFilter : true))
    .filter((r) => !needle || `${r.name_en} ${r.name_nl} ${r.key ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const counts = { categories: categories.length, preferences: preferences.length, occasions: occasions.length };
  const canReorder = !needle && !statusFilter && (tab.kind !== "preference" || !!categoryFilter);

  function move(row, dir) {
    const list = rows;
    const i = list.findIndex((r) => r.id === row.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const swapped = [...list];
    [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
    if (tab.kind === "category") reorderCategories.mutate(swapped.map((r) => r.id));
    else if (tab.kind === "occasion") reorderOccasions.mutate({ group: "occasion", ids: swapped.map((r) => r.id) });
    else {
      // Labels are reordered as one flat list: keep every other category's order, re-slot this category's.
      const ids = [...preferences].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((r) => r.id);
      const slots = ids.map((id, idx) => (list.some((r) => r.id === id) ? idx : -1)).filter((idx) => idx >= 0);
      const next = [...ids];
      swapped.forEach((r, k) => { next[slots[k]] = r.id; });
      reorderLabels.mutate(next);
    }
  }

  async function applyToggle(row) {
    setActionError("");
    try {
      if (row.kind === "category") await toggleCategory.mutateAsync(row.id);
      else if (row.kind === "preference") await toggleLabel.mutateAsync(row.id);
      else await toggleOccasion.mutateAsync(row.id);
      setConfirmToggle(null);
    } catch (err) {
      setActionError(err.data?.error ?? err.message ?? "Could not change the status.");
    }
  }

  const toggleImpact = useImpact(confirmToggle?.kind, confirmToggle?.id, !!confirmToggle && confirmToggle.active);

  return (
    <>
      <PageHeader
        title="Taxonomy"
        description="What customers choose from in Give and Discover: categories, preferences and occasions."
        actions={
          <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={() => setWizard({ item: null })} data-testid="tax-new">
            <Plus size={14} /> New {tab.noun}
          </Button>
        }
      />

      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap gap-2" role="tablist">
          {TABS.map((t) => (
            <button key={t.value} role="tab" aria-selected={tab.value === t.value} data-testid={`tax-tab-${t.value}`}
              onClick={() => selectTab(t.value)}
              className={cn("cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors", tab.value === t.value ? "border-gold bg-gold/15 text-charcoal" : "border-border text-muted-fg hover:text-charcoal")}>
              {t.label} · {counts[t.value]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-72">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-fg" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${tab.label.toLowerCase()}…`} className="pl-8" data-testid="tax-search" />
          </div>
          {tab.kind === "preference" && (
            <Select value={categoryFilter || "all"} onValueChange={(v) => setCategoryFilter(v === "all" ? "" : v)}>
              <SelectTrigger className="w-52 cursor-pointer" data-testid="tax-category-filter"><SelectValue placeholder="All categories" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name_en}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Select value={statusFilter || "all"} onValueChange={(v) => setStatusFilter(v === "all" ? "" : v)}>
            <SelectTrigger className="w-40 cursor-pointer" data-testid="tax-status-filter"><SelectValue placeholder="All" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {actionError && <p className="text-sm text-destructive">{actionError}</p>}
        {tab.kind === "occasion" && revealQ.data?.migration_pending && (
          <p className="rounded-md border border-border bg-muted/50 p-2.5 text-xs text-charcoal" data-testid="reveal-migration-pending">
            Reveal copy per occasion needs database migration 219. Until it is applied every Gift shows the universal Reveal copy, and Reveal copy cannot be saved.
          </p>
        )}

        {loading ? (
          <div className="flex justify-center p-16"><Loader2 className="animate-spin text-muted-fg" size={22} /></div>
        ) : rows.length === 0 ? (
          <p className="rounded-lg border border-border bg-surface p-10 text-center text-sm text-muted-fg">No {tab.label.toLowerCase()} match.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface" data-testid="tax-list">
            {rows.map((r, idx) => (
              <li key={r.id} data-testid="tax-row" className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {r.kind === "occasion" && <GiveIcon iconKey={r.icon_key} size={16} className="shrink-0 text-muted-fg" />}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-charcoal">{r.name_en} <span className="font-normal text-muted-fg">/ {r.name_nl}</span></p>
                    <p className="truncate text-xs text-muted-fg">
                      {r.key ? <span className="font-mono">{r.key}</span> : null}
                      {r.kind === "preference" ? `${r.key ? " · " : ""}in ${categoryName(r.parent_id)}` : ""}
                      {r.kind === "occasion" ? ` · ${r.refs} Gift${r.refs === 1 ? "" : "s"}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {r.kind === "occasion" && revealQ.data && !revealQ.data.migration_pending && (() => {
                    const rv = revealByItem.get(r.id)?.reveal;
                    if (rv?.reveal_key === UNIVERSAL_REVEAL_KEY) return <span className="rounded-full border border-gold/40 bg-gold/15 px-2 py-0.5 text-xs font-medium text-charcoal" data-testid="reveal-universal">Universal default</span>;
                    if (!rv) return <span className="rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive" data-testid="reveal-missing">No reveal copy yet</span>;
                    return rv.shortcut_rank ? <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-fg">Shortcut #{rv.shortcut_rank}</span> : null;
                  })()}
                  <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium", r.active ? "border-success/25 bg-success/10 text-success" : "border-border bg-muted text-muted-fg")} data-testid="tax-status">
                    {r.active ? "Active" : "Inactive"}
                  </span>
                  {canReorder && (
                    <span className="inline-flex">
                      <Button variant="ghost" size="icon" className="size-8 cursor-pointer" aria-label="Move up" disabled={idx === 0} onClick={() => move(r, -1)}><ChevronUp size={15} /></Button>
                      <Button variant="ghost" size="icon" className="size-8 cursor-pointer" aria-label="Move down" disabled={idx === rows.length - 1} onClick={() => move(r, 1)}><ChevronDown size={15} /></Button>
                    </span>
                  )}
                  <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setWizard({ item: r })} data-testid="tax-edit"><Pencil size={13} /> Edit</Button>
                  {r.kind === "occasion" && (
                    <Button variant="outline" size="sm" className="cursor-pointer" data-testid="tax-reveal-edit"
                      disabled={!revealByItem.has(r.id)} onClick={() => setRevealEditing(r.id)}>
                      <Sparkles size={13} /> Reveal copy
                    </Button>
                  )}
                  <Button variant="outline" size="sm" className="cursor-pointer" data-testid="tax-toggle"
                    onClick={() => { setActionError(""); if (r.active) setConfirmToggle(r); else applyToggle(r); }}>
                    <Power size={13} /> {r.active ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {!canReorder && rows.length > 1 && (
          <p className="text-xs text-muted-fg">Clear the search and filters{tab.kind === "preference" ? " and pick one category" : ""} to change the order.</p>
        )}
      </div>

      {wizard && (
        <ItemWizard
          key={wizard.item?.id ?? "new"}
          tab={tab}
          item={wizard.item}
          categories={categories}
          onClose={() => setWizard(null)}
          mutations={{ createCategory, updateCategory, createLabel, updateLabel, createOccasion, updateOccasion }}
        />
      )}

      {revealEditing && revealByItem.get(revealEditing) && (
        <OccasionRevealEditor
          key={revealEditing}
          occasion={revealByItem.get(revealEditing)}
          categories={revealQ.data?.categories ?? []}
          icons={revealQ.data?.icons ?? []}
          onClose={() => setRevealEditing(null)}
        />
      )}

      <Dialog open={!!confirmToggle} onOpenChange={(open) => { if (!open) setConfirmToggle(null); }}>
        <DialogContent className="sm:max-w-sm" data-testid="tax-deactivate">
          <DialogHeader><DialogTitle>Deactivate “{confirmToggle?.name_en}”?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            It disappears from what customers can choose. Nothing is deleted: Gifts that already use it keep it, and you can activate it again at any time.
          </p>
          <ImpactSummary impact={toggleImpact.data} loading={toggleImpact.isLoading} />
          {actionError && <p className="text-sm text-destructive">{actionError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setConfirmToggle(null)}>Cancel</Button>
            <Button size="sm" className="cursor-pointer" onClick={() => applyToggle(confirmToggle)} data-testid="tax-deactivate-confirm">Deactivate</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
