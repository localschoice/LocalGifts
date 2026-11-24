"use client";

import { useState, useMemo } from "react";
import { Save, ChevronDown, ChevronRight, Loader2, Search, ChevronsUpDown } from "lucide-react";
import { useCmsList, useBulkUpdateCms } from "@/hooks/useCms";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// ─── Config ──────────────────────────────────────────────────────────────────

const PREFIX_LABELS = {
  global:       "Global",
  about:        "About",
  homepage:     "Homepage",
  how_it_works: "How It Works",
  benefits:     "Benefits",
  faq:          "FAQ",
  pass:         "Pass",
  passes:       "Passes Page",
  checkout:     "Checkout",
  locations:    "Locations",
  location:     "Location (Detail)",
  deal:         "Deal",
  mypass:       "My Pass",
  for_business: "For Business",
  contact:      "Contact",
  legal:        "Legal",
  email:        "Email",
};

// Determines display order of top-level namespace groups
const GROUP_ORDER = [
  "global",
  "about",
  "homepage",
  "how_it_works",
  "benefits",
  "faq",
  "pass",
  "passes",
  "checkout",
  "locations",
  "location",
  "deal",
  "mypass",
  "for_business",
  "contact",
  "legal",
  "email",
];

// Keys the app no longer reads — hidden from the editor so they don't show as fields
const HIDDEN_KEYS = new Set([
  // homepage.proof — Proof row
  "homepage.proof.col_1_title",
  "homepage.proof.col_1_1",
  "homepage.proof.col_1_2",
  "homepage.proof.col_1_3",
  "homepage.proof.col_2_title",
  "homepage.proof.col_2_2",
  "homepage.proof.col_2_3",
  "homepage.proof.col_3_title",
  "homepage.proof.col_3_1",
  "homepage.proof.col_3_2",
  "homepage.proof.col_3_3",
  // why_locals_choice — old copy + quality structure
  "why_locals_choice.copy.lead",
  "why_locals_choice.copy.lead_sub",
  "why_locals_choice.copy.problem_intro",
  "why_locals_choice.copy.problem_biz",
  "why_locals_choice.copy.problem_user_intro",
  "why_locals_choice.copy.problem_question",
  "why_locals_choice.copy.answer",
  "why_locals_choice.copy.no_1",
  "why_locals_choice.copy.no_2",
  "why_locals_choice.copy.no_3",
  "why_locals_choice.copy.mission",
  "why_locals_choice.quality.title",
  "why_locals_choice.quality.point_1",
  "why_locals_choice.quality.point_2",
  "why_locals_choice.quality.point_3",
  "why_locals_choice.quality.point_4",
  // why_locals_choice — retired page (replaced by "about")
  "why_locals_choice.badge",
  "why_locals_choice.hero.title",
  "why_locals_choice.hero.intro",
  "why_locals_choice.section_1.title",
  "why_locals_choice.section_1.copy",
  "why_locals_choice.section_2.title",
  "why_locals_choice.section_2.copy",
  "why_locals_choice.section_3.title",
  "why_locals_choice.section_3.copy",
  "why_locals_choice.credits.title",
  "why_locals_choice.credits.copy",
  "why_locals_choice.section_4.title",
  "why_locals_choice.section_4.copy",
  "why_locals_choice.final.card_1_title",
  "why_locals_choice.final.card_1_copy",
  "why_locals_choice.final.card_2_title",
  "why_locals_choice.final.card_2_copy",
  "why_locals_choice.final.card_3_title",
  "why_locals_choice.final.card_3_copy",
  "why_locals_choice.final.cta_label",
  "why_locals_choice.brand_line",
  // how_it_works — retired card/step structure (replaced by discover/pass/use flow)
  "how_it_works.card_1.title",
  "how_it_works.card_1.body",
  "how_it_works.card_2.title",
  "how_it_works.card_2.body",
  "how_it_works.card_3.title",
  "how_it_works.card_3.body",
  "how_it_works.step_1.title",
  "how_it_works.step_1.body",
  "how_it_works.step_2.title",
  "how_it_works.step_2.body",
  "how_it_works.step_3.title",
  "how_it_works.step_3.body",
  "how_it_works.step_4.title",
  "how_it_works.step_4.body",
]);

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getPrefix(key) {
  return key.split(".")[0];
}

function getSubGroup(key) {
  const parts = key.split(".");
  return parts.length >= 3 ? parts[1] : "__root__";
}

function formatSubGroupLabel(seg) {
  if (seg === "__root__") return "General";
  return seg.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ─── FieldRow ─────────────────────────────────────────────────────────────────

function FieldRow({ entry, editedValues, onChange }) {
  const currentValue = editedValues[entry.key] ?? entry.value ?? "";
  const isDirty =
    editedValues[entry.key] !== undefined &&
    editedValues[entry.key] !== entry.value;
  const isLong =
    entry.content_type === "richtext" ||
    (entry.max_length === null && currentValue?.length > 80);
  // Show everything after the first two segments: "homepage.hero.title" → "title"
  const parts = entry.key.split(".");
  const shortKey = parts.slice(2).join(".") || parts.slice(1).join(".");

  return (
    <div className="grid grid-cols-[200px_1fr] items-start gap-4 py-3 border-b border-border last:border-0">
      <div className="min-w-0 pt-1">
        <p className="text-xs font-medium text-charcoal break-all">{shortKey}</p>
        <p className="text-[10px] text-muted-fg uppercase">{entry.content_type}</p>
        {entry.max_length && (
          <p className="text-[10px] text-muted-fg">
            {currentValue.length}/{entry.max_length}
          </p>
        )}
      </div>
      <div className="relative">
        {isLong ? (
          <textarea
            value={currentValue}
            onChange={(e) => onChange(entry.key, e.target.value)}
            rows={3}
            maxLength={entry.max_length ?? undefined}
            className={cn(
              "w-full resize-y rounded-md border bg-surface px-3 py-2 text-sm text-charcoal outline-none transition-colors focus:ring-2 focus:ring-ring/30",
              isDirty ? "border-gold" : "border-border"
            )}
          />
        ) : (
          <Input
            value={currentValue}
            onChange={(e) => onChange(entry.key, e.target.value)}
            maxLength={entry.max_length ?? undefined}
            className={cn(isDirty ? "border-gold focus-visible:ring-gold/30" : "")}
          />
        )}
        {isDirty && (
          <span className="absolute -top-1.5 -right-1.5 h-2.5 w-2.5 rounded-full bg-gold border-2 border-background" />
        )}
      </div>
    </div>
  );
}

// ─── SubGroup ─────────────────────────────────────────────────────────────────

function SubGroup({ label, entries, editedValues, onChange, forceOpen }) {
  const [open, setOpen] = useState(false);
  const isOpen = forceOpen || open;
  const dirtyCount = entries.filter(
    (e) =>
      editedValues[e.key] !== undefined && editedValues[e.key] !== e.value
  ).length;

  return (
    <div className="border-b border-border last:border-0">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-2.5 hover:bg-muted/30 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-muted-fg uppercase tracking-wide">
            {label}
          </span>
          <span className="text-[10px] text-muted-fg">({entries.length})</span>
          {dirtyCount > 0 && (
            <span className="rounded-full bg-gold/10 px-1.5 py-0.5 text-[10px] font-medium text-gold">
              {dirtyCount} edited
            </span>
          )}
        </div>
        {isOpen ? (
          <ChevronDown size={13} className="text-muted-fg" />
        ) : (
          <ChevronRight size={13} className="text-muted-fg" />
        )}
      </button>

      {isOpen && (
        <div className="px-4 pb-1">
          {entries.map((entry) => (
            <FieldRow
              key={entry.key}
              entry={entry}
              editedValues={editedValues}
              onChange={onChange}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── PrefixGroup ──────────────────────────────────────────────────────────────

function PrefixGroup({ prefix, entries, editedValues, onChange, forceOpen }) {
  const [open, setOpen] = useState(false);
  const isOpen = forceOpen || open;

  const dirtyCount = entries.filter(
    (e) =>
      editedValues[e.key] !== undefined && editedValues[e.key] !== e.value
  ).length;

  // Sub-group by second key segment
  const subGroups = useMemo(() => {
    const map = {};
    for (const entry of entries) {
      const sg = getSubGroup(entry.key);
      if (!map[sg]) map[sg] = [];
      map[sg].push(entry);
    }
    return map;
  }, [entries]);

  const subGroupKeys = Object.keys(subGroups).sort((a, b) => {
    if (a === "__root__") return -1;
    if (b === "__root__") return 1;
    return a.localeCompare(b);
  });

  const hasSubs = subGroupKeys.length > 1 || subGroupKeys[0] !== "__root__";

  return (
    <div className="rounded-lg border border-border bg-surface">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-3.5 cursor-pointer hover:bg-muted/20 transition-colors rounded-t-lg"
      >
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-charcoal">
            {PREFIX_LABELS[prefix] ?? prefix}
          </span>
          <span className="text-xs text-muted-fg">({entries.length} fields)</span>
          {dirtyCount > 0 && (
            <span className="rounded-full bg-gold/10 px-2 py-0.5 text-xs font-medium text-gold">
              {dirtyCount} edited
            </span>
          )}
        </div>
        {isOpen ? (
          <ChevronDown size={15} className="text-muted-fg" />
        ) : (
          <ChevronRight size={15} className="text-muted-fg" />
        )}
      </button>

      {isOpen && (
        <div className="border-t border-border">
          {hasSubs ? (
            subGroupKeys.map((sg) => (
              <SubGroup
                key={sg}
                label={formatSubGroupLabel(sg)}
                entries={subGroups[sg]}
                editedValues={editedValues}
                onChange={onChange}
                forceOpen={forceOpen}
              />
            ))
          ) : (
            <div className="px-5 pb-1">
              {entries.map((entry) => (
                <FieldRow
                  key={entry.key}
                  entry={entry}
                  editedValues={editedValues}
                  onChange={onChange}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function CmsPage() {
  const [locale, setLocale] = useState("nl");
  const [search, setSearch] = useState("");
  const [allExpanded, setAllExpanded] = useState(false);
  const [editedValues, setEditedValues] = useState({});
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);

  const { data: entries, isLoading } = useCmsList({ locale });
  const bulkUpdate = useBulkUpdateCms();

  // Filter by search term, then group by prefix in defined order
  const groups = useMemo(() => {
    if (!Array.isArray(entries)) return [];

    const visible = entries.filter((e) => !HIDDEN_KEYS.has(e.key));

    const q = search.trim().toLowerCase();
    const filtered = q
      ? visible.filter(
          (e) =>
            e.key.toLowerCase().includes(q) ||
            (e.value ?? "").toLowerCase().includes(q)
        )
      : visible;

    const map = {};
    for (const entry of filtered) {
      const prefix = getPrefix(entry.key);
      if (!map[prefix]) map[prefix] = [];
      map[prefix].push(entry);
    }

    // Sort prefixes by GROUP_ORDER, then alphabetically for unknown ones
    return Object.entries(map).sort(([a], [b]) => {
      const ia = GROUP_ORDER.indexOf(a);
      const ib = GROUP_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  }, [entries, search]);

  const totalDirty = useMemo(
    () =>
      Object.entries(editedValues).filter(([key, value]) => {
        const original = entries?.find((e) => e.key === key)?.value ?? "";
        return value !== original;
      }).length,
    [editedValues, entries]
  );

  const handleChange = (key, value) => {
    setEditedValues((prev) => ({ ...prev, [key]: value }));
    setSaveSuccess(false);
  };

  const handleLocaleChange = (newLocale) => {
    setLocale(newLocale);
    setEditedValues({});
    setSaveError("");
    setSaveSuccess(false);
  };

  const handleSave = async () => {
    setSaveError("");
    setSaveSuccess(false);

    const updates = Object.entries(editedValues)
      .filter(([key, value]) => {
        const original = entries?.find((e) => e.key === key)?.value ?? "";
        return value !== original;
      })
      .map(([key, value]) => ({ key, locale, value }));

    if (updates.length === 0) return;

    try {
      await bulkUpdate.mutateAsync(updates);
      setEditedValues({});
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      const errors = err.data?.errors;
      if (errors?.length) {
        setSaveError(
          errors.map((e) => `${e.key}: ${e.errors.join(", ")}`).join(" · ")
        );
      } else {
        setSaveError(
          err.data?.error ?? err.message ?? "Failed to save changes."
        );
      }
    }
  };

  return (
    <>
      <PageHeader
        title="CMS"
        description="Edit site copy in Dutch and English."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex rounded-md border border-border overflow-hidden text-sm">
              {["nl", "en"].map((l) => (
                <button
                  key={l}
                  onClick={() => handleLocaleChange(l)}
                  className={cn(
                    "px-3 py-1.5 font-medium transition-colors cursor-pointer uppercase text-xs",
                    locale === l
                      ? "bg-gold text-black"
                      : "bg-surface text-muted-fg hover:text-charcoal"
                  )}
                >
                  {l}
                </button>
              ))}
            </div>

            <Button
              size="sm"
              onClick={handleSave}
              disabled={totalDirty === 0 || bulkUpdate.isPending}
              className="cursor-pointer bg-gold text-black hover:bg-gold-hover disabled:opacity-50"
            >
              {bulkUpdate.isPending ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Saving…
                </>
              ) : (
                <>
                  <Save size={14} /> Save{totalDirty > 0 ? ` (${totalDirty})` : ""}
                </>
              )}
            </Button>
          </div>
        }
      />

      <div className="space-y-4 p-6">
        {/* Feedback */}
        {saveError && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">
            {saveError}
          </div>
        )}
        {saveSuccess && (
          <div className="rounded-md border border-success/30 bg-success/5 px-4 py-2.5 text-sm text-success">
            Changes saved successfully.
          </div>
        )}

        {/* Search + controls bar */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-fg"
            />
            <Input
              placeholder="Search keys or values…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-sm"
            />
          </div>
          <button
            onClick={() => setAllExpanded((v) => !v)}
            className="flex items-center gap-1.5 text-xs text-muted-fg hover:text-charcoal transition-colors cursor-pointer"
          >
            <ChevronsUpDown size={13} />
            {allExpanded ? "Collapse all" : "Expand all"}
          </button>
          {!isLoading && (
            <span className="text-xs text-muted-fg ml-auto">
              {groups.reduce((s, [, e]) => s + e.length, 0)} fields across{" "}
              {groups.length} sections
            </span>
          )}
        </div>

        {/* Groups */}
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-14 animate-pulse rounded-lg bg-surface border border-border"
              />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <div className="rounded-lg border border-border bg-surface px-5 py-10 text-center text-sm text-muted-fg">
            No fields match &ldquo;{search}&rdquo;.
          </div>
        ) : (
          <div className="space-y-3">
            {groups.map(([prefix, prefixEntries]) => (
              <PrefixGroup
                key={`${prefix}-${locale}`}
                prefix={prefix}
                entries={prefixEntries}
                editedValues={editedValues}
                onChange={handleChange}
                forceOpen={allExpanded || search.trim().length > 0}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
