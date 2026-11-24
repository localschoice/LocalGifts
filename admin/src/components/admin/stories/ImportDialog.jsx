"use client";

import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useImportWrappedStories } from "@/hooks/useWrappedStories";

const COLUMNS = ["story_number", "locale", "hook", "story", "twist", "reveal_lead", "together_text", "vibe", "wishes", "internal_title", "is_test"];

/** Minimal RFC-4180 style CSV parser (quotes, doubled quotes, newlines in quotes; comma or semicolon or tab delimiter). */
export function parseCsv(text) {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/)[0] ?? "";
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

export function parseImportText(text) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Paste CSV or JSON, or upload a file first.");
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let data;
    try { data = JSON.parse(trimmed); } catch { throw new Error("That does not look like valid JSON."); }
    const rows = Array.isArray(data) ? data : data.rows;
    if (!Array.isArray(rows)) throw new Error("JSON must be an array of rows (or { rows: [...] }).");
    return rows;
  }
  return parseCsv(trimmed);
}

const ACTION_STYLE = {
  create: "bg-blue-50 text-blue-700 border-blue-200",
  created: "bg-blue-50 text-blue-700 border-blue-200",
  update: "bg-amber-50 text-amber-700 border-amber-200",
  updated: "bg-amber-50 text-amber-700 border-amber-200",
  unchanged: "bg-surface-muted text-muted-fg border-border",
};

const TEMPLATE_CSV = [
  COLUMNS.join(","),
  '1,nl,"Hook (max 200 tekens)","Verhaal (max 1200 tekens)","Twist (max 600 tekens)","Aanloop naar de onthulling (max 200)","Optionele Samen-tekst (max 600)",,,,',
  '1,en,"Hook (max 200 characters)","Story (max 1200 characters)","Twist (max 600 characters)","Lead-in to the reveal (max 200)","Optional Together text (max 600)",,,,',
].join("\r\n");

function downloadTemplate() {
  const blob = new Blob(["﻿" + TEMPLATE_CSV], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "wrapped-stories-template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export default function ImportDialog({ open, onOpenChange }) {
  const imp = useImportWrappedStories();
  const [text, setText] = useState("");
  const [rows, setRows] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const fileRef = useRef(null);

  const reset = () => { setRows(null); setReport(null); setError(""); };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setText(await file.text());
    reset();
    e.target.value = "";
  };

  const validate = async () => {
    setError("");
    setReport(null);
    try {
      const parsed = parseImportText(text);
      if (!parsed.length) throw new Error("No data rows found.");
      setRows(parsed);
      const res = await imp.mutateAsync({ rows: parsed, apply: false });
      setReport(res);
    } catch (err) {
      setError(err.data?.message ?? err.message ?? "Validation failed.");
    }
  };

  const apply = async () => {
    setError("");
    try {
      const res = await imp.mutateAsync({ rows, apply: true });
      setReport(res);
    } catch (err) {
      setError(err.data?.message ?? err.message ?? "Import failed.");
    }
  };

  const applied = report?.applied === true;
  const canApply = report && !applied && report.ok_count > 0;

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) { setText(""); reset(); } }}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl" data-testid="import-dialog">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-4 pr-14">
          <DialogTitle>Bulk import</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-4">
          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Imports only create or update <strong>draft</strong> text. Nothing is ever approved or activated by an import, and approved or active text that changes goes back to draft.
          </div>
          <div className="text-xs text-muted-fg">
            Columns: <code className="break-words">{COLUMNS.join(", ")}</code>. <code>locale</code> is <code>nl</code> or <code>en</code>. New stories also need <code>vibe</code> and <code>wishes</code> (system keys or Dutch labels separated by <code>;</code>); <code>internal_title</code> and <code>is_test</code> are optional. One row per language.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept=".csv,.json,text/csv,application/json" onChange={onFile} className="hidden" data-testid="import-file" />
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>Choose file</Button>
            <Button type="button" variant="outline" size="sm" onClick={downloadTemplate} data-testid="import-template">Download template</Button>
          </div>
          <Textarea
            value={text}
            onChange={(e) => { setText(e.target.value); reset(); }}
            rows={7}
            placeholder={"story_number,locale,hook,story,twist,reveal_lead,together_text\n900013,nl,\"Hook...\",\"Story...\",\"Twist...\",\"Lead...\","}
            className="font-mono text-xs"
            data-testid="import-text"
          />
          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert" data-testid="import-error">{error}</p>}

          {report && (
            <div className="space-y-2" data-testid="import-report">
              <p className="text-sm font-medium text-charcoal">
                {applied ? "Import applied" : "Dry run (nothing saved yet)"}: {report.ok_count} ok, {report.error_count} with errors.
              </p>
              <div className="max-h-64 overflow-auto rounded-md border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-surface-muted text-muted-fg">
                    <tr><th className="px-2 py-1.5">Row</th><th className="px-2 py-1.5">Story</th><th className="px-2 py-1.5">Lang</th><th className="px-2 py-1.5">Result</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {report.results.map((r) => (
                      <tr key={r.row} data-testid="import-row" data-ok={r.ok}>
                        <td className="px-2 py-1.5">{r.row}</td>
                        <td className="px-2 py-1.5">{r.story_number ? `#${String(r.story_number).padStart(3, "0")}` : "-"}</td>
                        <td className="px-2 py-1.5 uppercase">{rows?.[r.row - 1]?.locale ?? ""}</td>
                        <td className="px-2 py-1.5">
                          {r.ok ? (
                            <span className={`rounded-full border px-2 py-0.5 ${ACTION_STYLE[r.action] ?? ""}`}>{applied ? r.action : `will ${r.action}`}</span>
                          ) : (
                            <span className="text-destructive">{r.error}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border bg-popover px-6 py-3">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>{applied ? "Close" : "Cancel"}</Button>
            {!applied && (
              <Button type="button" variant="outline" size="sm" onClick={validate} disabled={imp.isPending || !text.trim()} data-testid="import-validate">
                {imp.isPending && !report ? "Checking..." : "Validate (dry run)"}
              </Button>
            )}
            {canApply && (
              <Button type="button" size="sm" onClick={apply} disabled={imp.isPending} className="bg-gold text-black hover:bg-gold-hover" data-testid="import-apply">
                {imp.isPending ? "Importing..." : `Apply import (${report.ok_count} rows, as draft)`}
              </Button>
            )}
          </div>
      </DialogContent>
    </Dialog>
  );
}
