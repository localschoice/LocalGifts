"use client";

/**
 * Gift options (client brief "Simplified gift mapping", 27 Oct 2026): the ONE place for the launch classification options -
 * 4 categories, 9 moments, 9 interests (22 in total). Admin can add, edit (NL/EN labels, icon), switch on/off and reorder them.
 * IDs are permanent and nothing is deleted: a switched-off option disappears for customers and from new assignments, while Gifts
 * that already carry it keep it. The customer app picks up every change by itself - no deployment.
 * (Categories keep their picture and Home description on the Categories page; they are listed here so all 22 are in one place.)
 */
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2, Pencil, Plus } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getAdminBasePath } from "@/lib/adminPortal";
import { GIVE_ICON_KEYS } from "@/lib/giveIconKeys";
import { useClassificationOptions, useClassificationOptionMutations } from "@/hooks/useClassification";
import { useToggleMainCategory, useReorderMainCategories } from "@/hooks/useMainCategories";

const TABS = [
  { key: "category", label: "Categories", help: "The four categories. Every Gift belongs to exactly one. Name, picture and the Home description are edited on the Categories page." },
  { key: "moment", label: "Moments", help: "What the Gift is for (Birthday, Thank you, ...). Optional on a Gift, several allowed." },
  { key: "interest", label: "Interests", help: "What the receiver enjoys. Optional on a Gift, several allowed. Each interest belongs to one category." },
  { key: "cuisine", label: "Cuisines", help: "What an Eat & Drink Gift really serves (Italian, Thai, ...). Optional on a Gift, several allowed. Customers choose cuisines in Give." },
  // Give Step 2 "Specifieke voorkeuren" (migration 218): customers filter on these in Give; each shows a live count there.
  { key: "who", label: "Who with", help: "Met wie? (For two, With children, ...). Customers can pick several: any one matches." },
  { key: "offer", label: "Offerings A-D", help: "Aanbod: the offerings inside the four groups A-D (Dinner, Massage, Workshops, ...). Each belongs to one group." },
  { key: "diet", label: "Diet", help: "Diet options for Eat & Drink Gifts. Strict: a Gift must have every diet a customer picks." },
  { key: "environment", label: "Environment", help: "Locatie: By the beach, In nature, Indoors, ..." },
  { key: "accessibility", label: "Accessibility", help: "Strict: a Gift must have every accessibility feature a customer picks. Tick only what is verified." },
  { key: "facility", label: "Facilities", help: "Terrace, Parking, Child-friendly, ..." },
  { key: "service", label: "Service", help: "Pickup, Delivery, At home." },
];

const ERROR_TEXT = { label_required: "Enter a name.", category_required: "Choose the category this interest belongs to.", group_required: "Choose the group A-D this offering belongs to.", duplicate: "An option with that name already exists." };

function OptionDialog({ kind, item, categories, groups = [], open, onClose, mutations }) {
  const [form, setForm] = useState(() => ({
    label_en: item?.label_en ?? "", label_nl: item?.label_nl ?? "", icon_key: item?.icon_key ?? "", category_id: item?.category_id ?? "", group_key: "",
  }));
  const [error, setError] = useState("");
  const busy = mutations.create.isPending || mutations.update.isPending;

  async function submit(e) {
    e.preventDefault();
    setError("");
    const data = { label_en: form.label_en, label_nl: form.label_nl, icon_key: form.icon_key || null, ...(kind === "interest" ? { category_id: form.category_id } : {}), ...(kind === "offer" && !item ? { group_key: form.group_key } : {}) };
    try {
      if (item) await mutations.update.mutateAsync({ kind, id: item.id, data });
      else await mutations.create.mutateAsync({ kind, data });
      onClose();
    } catch (err) {
      setError(ERROR_TEXT[err?.data?.error] ?? err?.message ?? "Could not save.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{item ? "Edit" : "Add"} {kind}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="opt-en">Name (English)</Label><Input id="opt-en" value={form.label_en} maxLength={80} onChange={(e) => setForm({ ...form, label_en: e.target.value })} autoFocus /></div>
          <div className="space-y-1.5"><Label htmlFor="opt-nl">Name (Dutch)</Label><Input id="opt-nl" value={form.label_nl} maxLength={80} onChange={(e) => setForm({ ...form, label_nl: e.target.value })} /></div>
          {kind === "interest" && (
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={form.category_id || undefined} onValueChange={(v) => setForm({ ...form, category_id: v })}>
                <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Choose a category" /></SelectTrigger>
                <SelectContent>{categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {kind === "offer" && !item && (
            <div className="space-y-1.5">
              <Label>Group</Label>
              <Select value={form.group_key || undefined} onValueChange={(v) => setForm({ ...form, group_key: v })}>
                <SelectTrigger className="cursor-pointer"><SelectValue placeholder="Choose a group A-D" /></SelectTrigger>
                <SelectContent>{groups.map((g) => <SelectItem key={g.id} value={g.key}>{g.key} - {g.label_en}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Icon</Label>
            <Select value={form.icon_key || "none"} onValueChange={(v) => setForm({ ...form, icon_key: v === "none" ? "" : v })}>
              <SelectTrigger className="cursor-pointer"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Default for this option</SelectItem>
                {GIVE_ICON_KEYS.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={busy} className="cursor-pointer">Cancel</Button>
            <Button type="submit" size="sm" disabled={busy || !form.label_en.trim()} className="cursor-pointer bg-gold text-black hover:bg-gold-hover">
              {busy && <Loader2 size={13} className="animate-spin" />}Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function GiftOptionsPage() {
  const pathname = usePathname();
  const base = getAdminBasePath(pathname);
  const { data, isLoading } = useClassificationOptions();
  const mutations = useClassificationOptionMutations();
  const toggleCategory = useToggleMainCategory();
  const reorderCategories = useReorderMainCategories();
  const [tab, setTab] = useState("category");
  const [dialog, setDialog] = useState(null); // { kind, item } | null

  const step2Of = (kind) => (data?.step2_options ?? []).filter((o) => o.kind === kind);
  const lists = {
    category: data?.categories ?? [], moment: data?.moments ?? [], interest: data?.interests ?? [], cuisine: data?.cuisines ?? [],
    who: step2Of("who"), offer: step2Of("offer"), diet: step2Of("diet"), environment: step2Of("environment"),
    accessibility: step2Of("accessibility"), facility: step2Of("facility"), service: step2Of("service"),
  };
  const usage = data?.usage ?? {};
  const usageOf = { category: usage.categories, moment: usage.moments, interest: usage.interests, cuisine: usage.cuisines };
  for (const k of ["who", "offer", "diet", "environment", "accessibility", "facility", "service"]) usageOf[k] = usage.options;
  const items = lists[tab];
  const activeTab = TABS.find((t) => t.key === tab);
  const categoryName = (id) => data?.categories?.find((c) => c.id === id)?.name ?? "-";

  function move(index, delta) {
    const ids = items.map((i) => i.id);
    const j = index + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    if (tab === "category") reorderCategories.mutate(ids);
    else mutations.reorder.mutate({ kind: tab, ids });
  }

  return (
    <>
      <PageHeader title="Gift options" description="The options Admin uses to classify Gifts: categories, moments, interests and cuisines." />
      <div className="space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-2" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} data-testid={`options-tab-${t.key}`} onClick={() => setTab(t.key)}
              className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium ${tab === t.key ? "border-gold bg-gold/10 text-charcoal" : "border-border text-muted-fg hover:bg-muted"}`}>
              {t.label} <span className="text-xs text-muted-fg">({lists[t.key].length})</span>
            </button>
          ))}
        </div>
        <p className="text-sm text-muted-fg">{activeTab.help}</p>

        {isLoading ? (
          <div className="flex justify-center p-10"><Loader2 className="animate-spin text-muted-fg" /></div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-surface">
            <ul className="divide-y divide-border" data-testid="options-list">
              {items.map((item, i) => {
                const name = item.label_en ?? item.name;
                const nl = item.label_nl ?? item.name_nl;
                const active = item.active ?? item.is_active;
                return (
                  <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid="option-row">
                    <div className="flex flex-col">
                      <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="cursor-pointer text-muted-fg hover:text-charcoal disabled:opacity-25"><ArrowUp size={14} /></button>
                      <button type="button" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)} className="cursor-pointer text-muted-fg hover:text-charcoal disabled:opacity-25"><ArrowDown size={14} /></button>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-semibold ${active ? "text-charcoal" : "text-muted-fg line-through"}`}>{name}</p>
                      <p className="text-xs text-muted-fg">
                        {nl}{tab === "interest" && <> &middot; {categoryName(item.category_id)}</>}{tab === "offer" && <> &middot; group {(data?.offer_groups ?? []).find((g) => g.id === item.parent_id)?.key ?? "-"}</>}{item.icon_key && <> &middot; icon: {item.icon_key}</>}
                      </p>
                    </div>
                    <span className="text-xs text-muted-fg" title="Gifts that carry this option">{usageOf[tab]?.[item.id] ?? 0} Gifts</span>
                    {tab === "category" ? (
                      <Link href={`${base}/categories`} className="flex items-center gap-1 text-xs font-medium text-muted-fg hover:text-charcoal"><Pencil size={12} /> Edit</Link>
                    ) : (
                      <button type="button" onClick={() => setDialog({ kind: tab, item })} className="flex cursor-pointer items-center gap-1 text-xs font-medium text-muted-fg hover:text-charcoal"><Pencil size={12} /> Edit</button>
                    )}
                    <Switch
                      checked={!!active}
                      aria-label={`${name} active`}
                      disabled={mutations.toggle.isPending || toggleCategory.isPending}
                      onCheckedChange={() => (tab === "category" ? toggleCategory.mutate(item.id) : mutations.toggle.mutate({ kind: tab, id: item.id }))}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {tab !== "category" && (
          <Button size="sm" onClick={() => setDialog({ kind: tab, item: null })} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="add-option">
            <Plus size={14} /> Add {tab}
          </Button>
        )}
        <p className="text-xs text-muted-fg">Switching an option off hides it from customers and from new assignments; Gifts that already carry it keep it. Nothing is deleted. Occasions (Christmas, Mother&apos;s Day, ...) are managed on the <Link href={`${base}/taxonomy`} className="underline">Taxonomy</Link> page.</p>
      </div>

      {dialog && (
        <OptionDialog key={dialog.item?.id ?? "new"} kind={dialog.kind} item={dialog.item} categories={data?.categories ?? []} groups={data?.offer_groups ?? []} open onClose={() => setDialog(null)} mutations={mutations} />
      )}
    </>
  );
}
