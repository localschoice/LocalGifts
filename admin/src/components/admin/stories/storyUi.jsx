"use client";

import { Check, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export const TEXT_FIELDS = [
  { key: "hook", label: "Hook", max: 200, rows: 3, help: "Slide 1. A short line that makes the recipient curious." },
  { key: "story", label: "Story", max: 1200, rows: 9, help: "Slide 2. The body of the story." },
  { key: "twist", label: "Twist", max: 600, rows: 5, help: "Slide 3. The turn that leads to the Gift." },
  { key: "reveal_lead", label: "Reveal lead", max: 200, rows: 3, help: "Slide 4. The line shown just above the Gift." },
  { key: "together_text", label: "Together text (optional)", max: 600, rows: 4, help: "Extra slide, only shown when the Gift is verified for Together and the sender opts in." },
];

export const REQUIRED_FIELDS = ["hook", "story", "twist", "reveal_lead"];
export const LOCALES = [
  { key: "nl", label: "Nederlands (NL)" },
  { key: "en", label: "English (EN)" },
];

const STATUS_STYLE = {
  draft: "bg-amber-50 text-amber-700 border-amber-200",
  approved: "bg-blue-50 text-blue-700 border-blue-200",
  active: "bg-success/10 text-success border-success/20",
};
const STATUS_LABEL = { draft: "Draft", approved: "Approved", active: "Active" };

export function StatusBadge({ status, className }) {
  if (!status) return <span className="text-xs text-muted-fg">-</span>;
  return (
    <span
      data-testid={`status-${status}`}
      className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium", STATUS_STYLE[status] ?? "", className)}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function TestBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-purple-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
      Test
    </span>
  );
}

export function CompleteMark({ complete, empty }) {
  if (complete) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs text-success" title="All required fields filled">
        <Check size={12} /> complete
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-xs text-muted-fg" title="Required fields are missing">
      <AlertCircle size={12} /> {empty ? "no text yet" : "incomplete"}
    </span>
  );
}

export function LocaleCell({ code, info }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid={`locale-cell-${code}`}>
      <span className="w-5 text-[11px] font-semibold uppercase text-muted-fg">{code}</span>
      <StatusBadge status={info?.status} />
      {info && <span className="text-xs text-muted-fg">v{info.content_version}</span>}
      {info && <CompleteMark complete={info.complete} />}
    </div>
  );
}

// [accent, soft background] per vibe, a static approximation of the real player
export const VIBE_THEME = {
  dry: ["#334155", "#e2e8f0"],
  cheeky: ["#c2410c", "#ffedd5"],
  funny: ["#a16207", "#fef9c3"],
  sweet: ["#be185d", "#fce7f3"],
  romantic: ["#9f1239", "#ffe4e6"],
  mysterious: ["#4c1d95", "#ede9fe"],
  celebratory: ["#b45309", "#fef3c7"],
  stylish: ["#171717", "#e5e5e5"],
  encouraging: ["#047857", "#d1fae5"],
};

export function wishLabel(w) {
  return w.label_en || w.label_nl || w.system_key;
}

export const selectClass =
  "h-9 rounded-lg border border-border bg-surface px-2.5 text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-ring/40";
