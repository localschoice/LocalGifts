"use client";

/**
 * LocalGifts 1.0 LG Admin "Audit logs and recovery actions": the whole audit trail in one place, newest first, read-only. Filter by business (name
 * or id), action, who did it, source and date; open a row for the before / after values. Mounted in both portals (/admin and /lg-admin).
 */
import { useState } from "react";
import { ScrollText, Search } from "lucide-react";
import { useAuditLog, useAuditLogOptions } from "@/hooks/useAuditLog";
import PageHeader from "@/components/admin/PageHeader";
import AuditLogDetailSheet from "@/components/admin/AuditLogDetailSheet";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDate } from "@/utils";

const PAGE_SIZE = 25;
const ALL = "all";
const humanize = (s) => (s ? s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "");
const SOURCE_LABEL = { all: "All sources", business: "Business actions", platform: "Platform-wide" };
const COLS = "grid-cols-[170px_1.3fr_1fr_1.2fr_110px]";

export default function AuditLogPage() {
  const [q, setQ] = useState("");
  const [submittedQ, setSubmittedQ] = useState("");
  const [source, setSource] = useState(ALL);
  const [action, setAction] = useState(ALL);
  const [actorType, setActorType] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const { data: options } = useAuditLogOptions();
  const params = {
    page, limit: PAGE_SIZE, q: submittedQ,
    source: source === ALL ? "" : source,
    action: action === ALL ? "" : action,
    actor_type: actorType === ALL ? "" : actorType,
    from: from ? new Date(`${from}T00:00:00`).toISOString() : "",
    to: to ? new Date(`${to}T23:59:59.999`).toISOString() : "",
  };
  const { data, isLoading, isError } = useAuditLog(params);
  const rows = data?.events ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = !!(submittedQ || source !== ALL || action !== ALL || actorType !== ALL || from || to);

  const change = (setter) => (value) => { setter(value); setPage(1); };
  const reset = () => { setQ(""); setSubmittedQ(""); setSource(ALL); setAction(ALL); setActorType(ALL); setFrom(""); setTo(""); setPage(1); };

  return (
    <>
      <PageHeader title="Audit log" description={`${total} record${total !== 1 ? "s" : ""}${filtered ? " match these filters" : " in total"}. Read-only and permanent.`} />

      <div className="space-y-4 p-6">
        <form
          onSubmit={(e) => { e.preventDefault(); setSubmittedQ(q.trim()); setPage(1); }}
          className="flex flex-wrap items-end gap-3"
          data-testid="audit-filters"
        >
          <div className="relative min-w-[220px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-fg" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Business name, or an id" aria-label="Search by business name or id" className="pl-9" data-testid="audit-search" />
          </div>
          <Select value={source} onValueChange={change(setSource)}>
            <SelectTrigger className="w-44 cursor-pointer" aria-label="Source" data-testid="audit-source"><SelectValue>{SOURCE_LABEL[source]}</SelectValue></SelectTrigger>
            <SelectContent>{Object.entries(SOURCE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={action} onValueChange={change(setAction)}>
            <SelectTrigger className="w-56 cursor-pointer" aria-label="Action" data-testid="audit-action"><SelectValue>{action === ALL ? "All actions" : humanize(action)}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All actions</SelectItem>
              {(options?.actions ?? []).map((a) => <SelectItem key={a} value={a}>{humanize(a)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={actorType} onValueChange={change(setActorType)}>
            <SelectTrigger className="w-44 cursor-pointer" aria-label="Who did it" data-testid="audit-actor"><SelectValue>{actorType === ALL ? "Anyone" : humanize(actorType)}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Anyone</SelectItem>
              {(options?.actor_types ?? []).map((a) => <SelectItem key={a} value={a}>{humanize(a)}</SelectItem>)}
            </SelectContent>
          </Select>
          <label className="text-xs text-muted-fg">From<Input type="date" value={from} onChange={(e) => change(setFrom)(e.target.value)} className="mt-1 w-40" data-testid="audit-from" /></label>
          <label className="text-xs text-muted-fg">To<Input type="date" value={to} onChange={(e) => change(setTo)(e.target.value)} className="mt-1 w-40" data-testid="audit-to" /></label>
          <Button type="submit" className="cursor-pointer" data-testid="audit-apply">Search</Button>
          {filtered && <Button type="button" variant="outline" onClick={reset} className="cursor-pointer" data-testid="audit-reset">Reset</Button>}
        </form>

        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <div className={`grid ${COLS} min-w-[860px] items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg`}>
            <span>When</span><span>Action</span><span>Business</span><span>Actor</span><span>Target</span>
          </div>
          <div className="min-w-[860px] divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className={`grid ${COLS} items-center gap-3 px-5 py-3.5`}>
                  {Array.from({ length: 5 }).map((__, j) => <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />)}
                </div>
              ))
            ) : isError ? (
              <p className="px-5 py-12 text-center text-sm text-destructive" role="alert">The audit log could not be loaded.</p>
            ) : rows.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg" data-testid="audit-empty">
                <ScrollText size={32} className="opacity-30" />
                <p>No records{filtered ? " match these filters." : " yet."}</p>
              </div>
            ) : (
              rows.map((e) => (
                <button
                  key={`${e.source}-${e.id}`}
                  type="button"
                  onClick={() => setSelected(e)}
                  data-testid="audit-row"
                  className={`grid w-full ${COLS} cursor-pointer items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-surface-muted`}
                >
                  <span className="whitespace-nowrap text-xs tabular-nums text-muted-fg">{formatDate(e.created_at)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-charcoal">{humanize(e.action)}</span>
                    {e.reason && <span className="block truncate text-xs text-muted-fg">{e.reason}</span>}
                  </span>
                  <span className="truncate text-sm text-charcoal">{e.partner_name ?? <span className="text-muted-fg">Platform-wide</span>}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-charcoal">{e.actor_label ?? "Unknown"}</span>
                    <span className="block truncate font-mono text-[10px] text-muted-fg">{e.actor_type}</span>
                  </span>
                  <span className="truncate font-mono text-[11px] text-muted-fg">{e.entity_type}</span>
                </button>
              ))
            )}
          </div>
        </div>

        {!isLoading && total > PAGE_SIZE && (
          <div className="flex items-center justify-between text-sm text-muted-fg">
            <span data-testid="audit-page">Page {page} of {totalPages}</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="cursor-pointer">Prev</Button>
              <Button variant="outline" size="sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="cursor-pointer" data-testid="audit-next">Next</Button>
            </div>
          </div>
        )}
      </div>

      <AuditLogDetailSheet event={selected} onOpenChange={(open) => { if (!open) setSelected(null); }} />
    </>
  );
}
