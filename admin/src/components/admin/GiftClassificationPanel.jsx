"use client";

/**
 * Gift classification (client brief "Simplified gift mapping", 27 Oct 2026). The ONE place Admin classifies a Gift:
 *   - Category:   exactly ONE of the four main categories (Give 1.0 brief section 08, client decision 11 Nov) - required before approval
 *   - Cuisines:   the Admin-managed cuisines, optional, only for an Eat & Drink Gift (client decision 11 Nov)
 *   - Moments:    the nine Moments, optional (several allowed)
 *   - Interests:  the nine Interests, optional (several allowed); an Interest belongs to one category and can be picked
 *                 once that category is on the Gift
 * Businesses provide none of this. Used on the Gift page, in the combined Business + first Gift review and in Gift-only review.
 */
import { useMemo, useState } from "react";
import { CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import SelectAllToggle from "@/components/admin/SelectAllToggle";
import { useClassificationOptions, useGiftClassification, useSetGiftClassification } from "@/hooks/useClassification";

const ERRORS = {
  interest_category_mismatch: "An interest needs its category on the Gift.",
  invalid_category: "That category is not valid.",
  category_inactive: "That category is switched off.",
  moment_inactive: "That moment is switched off.",
  interest_inactive: "That interest is switched off.",
  one_category_only: "A Gift has exactly one category.",
  cuisine_inactive: "That cuisine is switched off.",
  cuisine_needs_food_category: "Cuisines are only for Eat & Drink Gifts.",
  option_inactive: "That option is switched off.",
  diet_needs_food_category: "Diet options are only for Eat & Drink Gifts.",
};
const FOOD_SLUG = "eat-drink";
const KEYS = ["category_ids", "moment_ids", "interest_ids", "cuisine_ids", "option_ids"];
// Give Step 2 "Specifieke voorkeuren" (migration 218): what Admin confirms this Gift really offers. Unknown = not ticked = never matched.
const STEP2_SECTIONS = [
  { kind: "who", title: "Met wie? / Who with" },
  { kind: "offer", title: "Aanbod / Offering (A-D)" },
  { kind: "diet", title: "Dieet / Diet", foodOnly: true, hint: "only what is verified for this Gift" },
  { kind: "environment", title: "Omgeving / Environment" },
  { kind: "accessibility", title: "Toegankelijkheid / Accessibility", hint: "verified only - customers filter on every one they pick" },
  { kind: "facility", title: "Voorzieningen / Facilities" },
  { kind: "service", title: "Uitvoering / Service" },
];
const same = (a, b) => KEYS.every((k) => JSON.stringify([...(a[k] ?? [])].sort()) === JSON.stringify([...(b[k] ?? [])].sort()));

function Chip({ selected, disabled, onClick, children, title }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-pressed={selected}
      className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${selected ? "border-gold bg-gold/10 text-charcoal" : "border-border text-muted-fg hover:bg-muted"}`}
    >
      {selected && "✓ "}{children}
    </button>
  );
}

// Use `key={giftId}` where the Gift can change under the same mount, so the unsaved draft never carries over.
export default function GiftClassificationPanel({ giftId, onSaved, compact = false }) {
  const { data: options } = useClassificationOptions();
  const { data: saved, isLoading } = useGiftClassification(giftId);
  const save = useSetGiftClassification(giftId);
  const [draft, setDraft] = useState(null); // { category_ids, moment_ids, interest_ids } while edited
  const [error, setError] = useState("");

  const current = draft ?? saved ?? { category_ids: [], moment_ids: [], interest_ids: [], cuisine_ids: [], option_ids: [] };
  const dirty = !!draft && !!saved && !same(draft, saved);

  const interestsByCategory = useMemo(() => {
    const map = new Map();
    for (const i of options?.interests ?? []) {
      if (!map.has(i.category_id)) map.set(i.category_id, []);
      map.get(i.category_id).push(i);
    }
    return map;
  }, [options]);

  if (!options || isLoading || !saved) {
    return <div className="rounded-lg border p-4 text-sm text-muted-fg"><Loader2 className="mr-2 inline size-4 animate-spin" />Loading classification…</div>;
  }

  const isFoodCategory = (ids) => options.categories.some((c) => ids.includes(c.id) && c.slug === FOOD_SLUG);
  // A changed category drops the interests of the old one, and the cuisines when it is no longer Eat & Drink (no hidden filters).
  const prune = (next) => {
    const keep = new Set((options.interests ?? []).filter((i) => next.category_ids.includes(i.category_id)).map((i) => i.id));
    next.interest_ids = next.interest_ids.filter((x) => keep.has(x));
    if (!isFoodCategory(next.category_ids)) {
      next.cuisine_ids = [];
      const dietIds = new Set((options.step2_options ?? []).filter((o) => o.kind === "diet").map((o) => o.id));
      next.option_ids = (next.option_ids ?? []).filter((id) => !dietIds.has(id));
    }
    return next;
  };
  const toggle = (key, id) => {
    setError("");
    const base = draft ?? { ...saved, cuisine_ids: saved.cuisine_ids ?? [], option_ids: saved.option_ids ?? [] };
    const has = base[key].includes(id);
    // Category is single-choice: picking one replaces the other, picking the chosen one clears it.
    const list = key === "category_ids" ? (has ? [] : [id]) : has ? base[key].filter((x) => x !== id) : [...base[key], id];
    setDraft(prune({ ...base, [key]: list }));
  };

  // Select all / clear a whole chip group at once (only switched-on options get selected).
  const setMany = (key, ids, on) => {
    setError("");
    const base = draft ?? { ...saved, cuisine_ids: saved.cuisine_ids ?? [], option_ids: saved.option_ids ?? [] };
    const set = new Set(base[key]);
    ids.forEach((id) => (on ? set.add(id) : set.delete(id)));
    setDraft(prune({ ...base, [key]: [...set] }));
  };
  const allOn = (key, ids) => ids.length > 0 && ids.every((id) => current[key].includes(id));

  const hasActiveCategory = options.categories.some((c) => c.is_active && current.category_ids.includes(c.id));
  const visibleCategories = options.categories.filter((c) => c.is_active || current.category_ids.includes(c.id));
  const visibleMoments = options.moments.filter((m) => m.active || current.moment_ids.includes(m.id));
  const showCuisines = isFoodCategory(current.category_ids);
  const visibleCuisines = (options.cuisines ?? []).filter((c) => c.active || (current.cuisine_ids ?? []).includes(c.id));
  const activeCuisineIds = (options.cuisines ?? []).filter((c) => c.active).map((c) => c.id);
  const activeMomentIds = options.moments.filter((m) => m.active).map((m) => m.id);

  async function handleSave() {
    setError("");
    try {
      await save.mutateAsync({ category_ids: current.category_ids, moment_ids: current.moment_ids, interest_ids: current.interest_ids, cuisine_ids: current.cuisine_ids ?? [], option_ids: current.option_ids ?? [] });
      setDraft(null);
      onSaved?.();
    } catch (err) {
      setError(ERRORS[err?.data?.error] ?? err?.data?.error ?? err?.message ?? "Could not save the classification.");
    }
  }

  return (
    <div className={`space-y-4 rounded-lg border border-border bg-surface ${compact ? "p-3" : "p-4"}`} data-testid="gift-classification">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-semibold text-charcoal">Category <span className="text-destructive">*</span>
            <span className="text-xs font-normal text-muted-fg">choose one</span>
          </p>
          {hasActiveCategory
            ? <span className="flex items-center gap-1 text-xs text-success"><CheckCircle2 size={13} /> Ready to approve</span>
            : <span className="flex items-center gap-1 text-xs text-destructive"><AlertTriangle size={13} /> Choose one to approve</span>}
        </div>
        {current.category_ids.length > 1 && (
          <p role="alert" className="text-xs text-destructive">This Gift still has {current.category_ids.length} categories from before. Keep one: click the category to keep.</p>
        )}
        <div className="flex flex-wrap gap-1.5">
          {visibleCategories.map((c) => (
            <Chip key={c.id} selected={current.category_ids.includes(c.id)} onClick={() => toggle("category_ids", c.id)} title={c.name_nl}>
              {c.name}{!c.is_active && " (off)"}
            </Chip>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <p className="text-sm font-semibold text-charcoal">Moments <span className="text-xs font-normal text-muted-fg">optional</span></p>
          <SelectAllToggle allSelected={allOn("moment_ids", activeMomentIds)} onChange={(on) => setMany("moment_ids", activeMomentIds, on)} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {visibleMoments.map((m) => (
            <Chip key={m.id} selected={current.moment_ids.includes(m.id)} onClick={() => toggle("moment_ids", m.id)} title={m.label_nl}>
              {m.label_en}{!m.active && " (off)"}
            </Chip>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className="text-sm font-semibold text-charcoal">Interests <span className="text-xs font-normal text-muted-fg">optional - from the chosen categories</span></p>
        {current.category_ids.length === 0 ? (
          <p className="text-xs text-muted-fg">Choose a category first.</p>
        ) : (
          options.categories.filter((c) => current.category_ids.includes(c.id)).map((c) => {
            const list = (interestsByCategory.get(c.id) ?? []).filter((i) => i.active || current.interest_ids.includes(i.id));
            if (list.length === 0) return <p key={c.id} className="text-xs text-muted-fg">{c.name}: no interests yet.</p>;
            const groupIds = list.filter((i) => i.active).map((i) => i.id);
            return (
              <div key={c.id} className="space-y-1">
                <div className="flex items-center gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-fg">{c.name}</p>
                  {groupIds.length > 0 && <SelectAllToggle allSelected={allOn("interest_ids", groupIds)} onChange={(on) => setMany("interest_ids", groupIds, on)} />}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((i) => (
                    <Chip key={i.id} selected={current.interest_ids.includes(i.id)} onClick={() => toggle("interest_ids", i.id)} title={i.label_nl}>
                      {i.label_en}{!i.active && " (off)"}
                    </Chip>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      {showCuisines && (
        <div className="space-y-1.5" data-testid="classification-cuisines">
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-charcoal">Cuisines <span className="text-xs font-normal text-muted-fg">optional - what this Gift really offers</span></p>
            {activeCuisineIds.length > 0 && <SelectAllToggle allSelected={allOn("cuisine_ids", activeCuisineIds)} onChange={(on) => setMany("cuisine_ids", activeCuisineIds, on)} />}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {visibleCuisines.map((c) => (
              <Chip key={c.id} selected={(current.cuisine_ids ?? []).includes(c.id)} onClick={() => toggle("cuisine_ids", c.id)} title={c.label_nl}>
                {c.label_en}{!c.active && " (off)"}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {(options.step2_options?.length ?? 0) > 0 && (
        <div className="space-y-3 border-t border-border pt-3" data-testid="classification-step2">
          <p className="text-sm font-semibold text-charcoal">Give - specific preferences <span className="text-xs font-normal text-muted-fg">optional - only what is confirmed for this Gift</span></p>
          {STEP2_SECTIONS.filter((sec) => !sec.foodOnly || showCuisines).map((sec) => {
            const list = (options.step2_options ?? []).filter((o) => o.kind === sec.kind && (o.active || (current.option_ids ?? []).includes(o.id)));
            if (!list.length) return null;
            const groups = sec.kind === "offer" ? (options.offer_groups ?? []) : [null];
            return (
              <div key={sec.kind} className="space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-fg">{sec.title}{sec.hint && <span className="ml-1 font-normal normal-case">- {sec.hint}</span>}</p>
                {groups.map((g) => {
                  const items = g ? list.filter((o) => o.parent_id === g.id) : list;
                  if (!items.length) return null;
                  return (
                    <div key={g?.id ?? sec.kind} className="flex flex-wrap items-center gap-1.5">
                      {g && <span className="w-full text-[11px] text-muted-fg">{g.key} - {g.label_en}</span>}
                      {items.map((o) => (
                        <Chip key={o.id} selected={(current.option_ids ?? []).includes(o.id)} onClick={() => toggle("option_ids", o.id)} title={o.label_nl}>
                          {o.label_en}{!o.active && " (off)"}
                        </Chip>
                      ))}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
        {dirty && <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={() => { setDraft(null); setError(""); }}>Discard</Button>}
        <Button type="button" size="sm" disabled={!dirty || save.isPending} onClick={handleSave} className="cursor-pointer bg-gold text-black hover:bg-gold-hover" data-testid="save-classification">
          {save.isPending && <Loader2 size={13} className="animate-spin" />}Save classification
        </Button>
      </div>
    </div>
  );
}
