"use client";

import { useState } from "react";
import { History, ChevronDown } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useSaveWrappedContent, useWrappedTransition } from "@/hooks/useWrappedStories";
import SlidePreview from "./SlidePreview";
import { StatusBadge, TEXT_FIELDS, REQUIRED_FIELDS } from "./storyUi";
import { formatDate } from "@/utils";

const EMPTY = { hook: "", story: "", twist: "", reveal_lead: "", together_text: "" };

const ACTIONS = {
  approve: {
    title: "Approve this text?",
    confirm: "Approve",
    body: (l) => `Marks the ${l} text as approved. It is not live yet: it still has to be activated.`,
  },
  activate: {
    title: "Activate this story?",
    confirm: "Activate",
    body: (l) => `The ${l} story becomes available to customers for its Wishes and vibe. Gifts already bought are not affected: they keep the text they were sold with.`,
  },
  deactivate: {
    title: "Deactivate this story?",
    confirm: "Deactivate",
    body: (l) => `The ${l} story is no longer offered to new customers. Gifts that were already bought keep the exact story they were sold with. The text stays approved.`,
  },
  revert: {
    title: "Send back to draft?",
    confirm: "Back to draft",
    body: (l) => `The ${l} text returns to draft and has to be approved again.`,
  },
};

export default function LocalePanel({ story, locale, content, versions, info, setInfo }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, content?.[k] ?? ""])) }));
  const [pending, setPending] = useState(null);
  const [error, setError] = useState("");
  const save = useSaveWrappedContent();
  const transition = useWrappedTransition();

  const status = content?.status ?? "draft";
  const dirty = Object.keys(EMPTY).some((k) => (form[k] ?? "").trim() !== (content?.[k] ?? "").trim());
  const missing = REQUIRED_FIELDS.filter((k) => !(form[k] ?? "").trim());
  const complete = missing.length === 0;
  const tooLong = TEXT_FIELDS.filter((f) => (form[f.key] ?? "").length > f.max);
  const nothingYet = !story.is_test && Object.values(form).every((v) => !v.trim());
  const L = locale.toUpperCase();

  const onSave = async () => {
    setError(""); setInfo("");
    try {
      await save.mutateAsync({ id: story.id, locale, data: form });
      setInfo(status === "draft" ? "Draft saved." : "Saved. The text went back to Draft and needs approval again.");
    } catch (err) {
      setError(err.data?.message ?? err.message ?? "Could not save.");
    }
  };

  const runAction = async () => {
    const action = pending;
    setPending(null);
    setError(""); setInfo("");
    try {
      await transition.mutateAsync({ id: story.id, locale, action });
      setInfo(`Done: ${action}.`);
    } catch (err) {
      setError(err.data?.message ?? err.message ?? "Action failed.");
    }
  };

  // which action buttons are available, and why one might be blocked
  const blockReason = (action) => {
    if (dirty) return "Save your changes first.";
    if ((action === "approve" || action === "activate") && !complete) return "Hook, story, twist and reveal lead must all be filled in first.";
    return null;
  };

  const myVersions = (versions ?? []).filter((v) => v.locale === locale);

  const available =
    status === "draft" ? ["approve"] : status === "approved" ? ["activate", "revert"] : ["deactivate"];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]" data-testid={`panel-${locale}`}>
      <div className="space-y-4">
        {nothingYet && (
          <p className="rounded-md border border-dashed border-border bg-surface-muted px-3 py-2 text-sm text-muted-fg" data-testid="no-text-yet">
            No text yet. Write the {L} story below, or use Bulk import.
          </p>
        )}
        {TEXT_FIELDS.map((f) => {
          const len = (form[f.key] ?? "").length;
          const over = len > f.max;
          return (
            <div key={f.key} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor={`${locale}-${f.key}`} className="text-sm font-medium text-charcoal">{f.label}</label>
                <span className={`text-xs ${over ? "font-semibold text-destructive" : "text-muted-fg"}`} data-testid={`count-${locale}-${f.key}`}>{len} / {f.max}</span>
              </div>
              <Textarea
                id={`${locale}-${f.key}`}
                rows={f.rows}
                value={form[f.key]}
                onChange={(e) => { setForm((p) => ({ ...p, [f.key]: e.target.value })); setInfo(""); }}
                className="text-sm"
                data-testid={`field-${locale}-${f.key}`}
              />
              <p className="text-xs text-muted-fg">{f.help}</p>
            </div>
          );
        })}

        <section className="space-y-3 rounded-lg border border-border bg-surface p-4" aria-label={`${L} status`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-charcoal">{L} status</span>
            <StatusBadge status={status} />
            <span className="text-xs text-muted-fg">version {content?.content_version ?? 1}</span>
            {dirty && <span className="text-xs font-medium text-amber-700">unsaved changes</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={onSave} disabled={!dirty || save.isPending || tooLong.length > 0} className="bg-gold text-black hover:bg-gold-hover" data-testid={`save-${locale}`}>
              {save.isPending ? "Saving..." : "Save draft"}
            </Button>
            {available.map((a) => (
              <Button
                key={a}
                type="button"
                size="sm"
                variant={a === "deactivate" ? "destructive" : "outline"}
                disabled={transition.isPending}
                onClick={() => {
                  const reason = blockReason(a);
                  if (reason) { setError(reason); return; }
                  setError(""); setPending(a);
                }}
                data-testid={`action-${locale}-${a}`}
              >
                {a === "revert" ? "Back to draft" : a[0].toUpperCase() + a.slice(1)}
              </Button>
            ))}
          </div>
          {tooLong.length > 0 && <p className="text-sm text-destructive">Too long: {tooLong.map((f) => f.label.replace(" (optional)", "")).join(", ")}.</p>}
          {status === "draft" && !complete && <p className="text-xs text-muted-fg">Cannot be approved yet: {missing.join(", ")} still empty.</p>}
          <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-fg">
            <li>Editing approved or active text sends it back to Draft and it needs approval again.</li>
            <li>{locale === "en" ? "English copy must be reviewed before activation." : "Dutch and English are approved and activated independently."}</li>
            <li>Deactivating does not touch Gifts already bought.</li>
          </ul>
          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert" data-testid={`error-${locale}`}>{error}</p>}
          {info && <p className="text-sm text-success" role="status" data-testid={`info-${locale}`}>{info}</p>}
        </section>

        <section className="rounded-lg border border-border bg-surface" aria-label={`${L} history`}>
          <div className="flex items-center gap-2 border-b border-border px-4 py-2.5 text-sm font-medium text-charcoal">
            <History size={14} /> Version history ({L}) <span className="text-xs font-normal text-muted-fg">read-only</span>
          </div>
          <ul className="divide-y divide-border" data-testid={`history-${locale}`}>
            {myVersions.length === 0 && <li className="px-4 py-3 text-sm text-muted-fg">No history yet.</li>}
            {myVersions.map((v) => (
              <HistoryRow key={v.id} v={v} />
            ))}
          </ul>
        </section>
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <h3 className="mb-2 text-center text-sm font-medium text-charcoal">Slide preview ({L})</h3>
        <SlidePreview vibeKey={story.vibe_key} text={form} />
      </aside>

      <Dialog open={!!pending} onOpenChange={(v) => { if (!v) setPending(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>{pending ? ACTIONS[pending].title : ""}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">{pending ? ACTIONS[pending].body(L) : ""}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPending(null)}>Cancel</Button>
            <Button type="button" size="sm" variant={pending === "deactivate" ? "destructive" : "default"} onClick={runAction} data-testid="confirm-action">
              {pending ? ACTIONS[pending].confirm : ""}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function HistoryRow({ v }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="px-4 py-2.5 text-sm" data-testid="history-row">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full cursor-pointer items-center justify-between gap-2 text-left" aria-expanded={open}>
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-charcoal">v{v.content_version}</span>
          <span className="text-muted-fg">{v.event}</span>
          <StatusBadge status={v.status} />
        </span>
        <span className="flex items-center gap-1 text-xs text-muted-fg">
          {v.created_at ? formatDate(v.created_at) : ""}
          <ChevronDown size={14} className={open ? "rotate-180" : ""} />
        </span>
      </button>
      {open && (
        <div className="mt-2 space-y-1.5 rounded-md bg-surface-muted p-3 text-xs">
          <p className="text-muted-fg">By admin {v.changed_by ? v.changed_by.slice(0, 8) : "unknown"}{v.note ? ` - ${v.note}` : ""}</p>
          {TEXT_FIELDS.map((f) => (
            <p key={f.key}><span className="font-semibold">{f.label.replace(" (optional)", "")}:</span> <span className="whitespace-pre-line">{v[f.key] || "-"}</span></p>
          ))}
        </div>
      )}
    </li>
  );
}
