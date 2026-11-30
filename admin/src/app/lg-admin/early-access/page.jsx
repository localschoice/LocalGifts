"use client";

/**
 * Review #30 - LocalGifts Coming Soon, admin side: who joined the Early Access list (view + CSV export) and the
 * "Recommend a Local Favorite" tips. LG portal only. Nothing here creates a business - a tip is only a lead for staff.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Mail, Store } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { comingSoonService } from "@/services/comingSoonService";
import { formatDate } from "@/utils";

function EarlyAccessTab() {
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["lg-early-access", search],
    queryFn: () => comingSoonService.listEarlyAccess(search ? { search } : {}),
  });
  const rows = data?.rows ?? [];

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await comingSoonService.exportEarlyAccess();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `early-access-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-fg">
          <span className="font-semibold text-charcoal">{data?.active ?? 0}</span> subscribed · {data?.total ?? 0} total
        </p>
        <div className="flex items-center gap-2">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by email or name…" className="w-64" />
          <Button variant="outline" onClick={exportCsv} disabled={exporting} className="cursor-pointer">
            <Download size={14} className="mr-1.5" /> {exporting ? "Exporting…" : "Export CSV"}
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <div className="grid min-w-[640px] grid-cols-[1.6fr_1fr_80px_1fr_120px] gap-3 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
          <span>Email</span><span>First name</span><span>Language</span><span>Signed up</span><span>Status</span>
        </div>
        <div className="min-w-[640px] divide-y divide-border">
          {isLoading ? (
            <p className="px-5 py-10 text-center text-sm text-muted-fg">Loading…</p>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-14 text-sm text-muted-fg"><Mail size={28} className="opacity-30" /><p>No sign-ups yet.</p></div>
          ) : rows.map((r) => (
            <div key={r.id} className="grid grid-cols-[1.6fr_1fr_80px_1fr_120px] items-center gap-3 px-5 py-3 text-sm">
              <span className="truncate font-medium text-charcoal">{r.email}</span>
              <span className="truncate text-muted-fg">{r.first_name ?? "—"}</span>
              <span className="uppercase text-muted-fg">{r.locale}</span>
              <span className="text-xs tabular-nums text-muted-fg">{formatDate(r.created_at)}</span>
              <span className={`w-fit rounded-full border px-2 py-0.5 text-xs font-medium ${r.unsubscribed_at ? "border-border bg-muted text-muted-fg" : "border-success/20 bg-success/10 text-success"}`}>
                {r.unsubscribed_at ? "Unsubscribed" : "Subscribed"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const TIP_STATUS = { new: "New", reviewed: "Reviewed", archived: "Archived" };

function TipsTab() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["lg-local-tips"], queryFn: comingSoonService.listTips });
  const setStatus = useMutation({
    mutationFn: ({ id, status }) => comingSoonService.setTipStatus(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["lg-local-tips"] }),
  });
  const rows = data?.rows ?? [];

  return (
    <div className="space-y-3">
      {isLoading ? (
        <p className="py-10 text-center text-sm text-muted-fg">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface px-5 py-14 text-sm text-muted-fg"><Store size={28} className="opacity-30" /><p>No recommendations yet.</p></div>
      ) : rows.map((r) => (
        <div key={r.id} className="rounded-lg border border-border bg-surface p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-charcoal">{r.business_name} <span className="font-normal text-muted-fg">· {r.city}</span></p>
              <p className="mt-0.5 text-xs text-muted-fg">
                {r.category ? `${r.category} · ` : ""}{formatDate(r.created_at)}
                {r.submissions_count > 1 ? ` · recommended ${r.submissions_count} times` : ""}
                {r.tipper_email ? ` · ${r.tipper_email}` : ""}
              </p>
            </div>
            <select
              value={r.status}
              onChange={(e) => setStatus.mutate({ id: r.id, status: e.target.value })}
              className="h-8 cursor-pointer rounded-md border border-border bg-background px-2 text-xs"
              aria-label="Status"
            >
              {Object.entries(TIP_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          {r.address && <p className="mt-1 text-xs text-muted-fg">{r.address}</p>}
          {r.google_place_id && (
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.business_name)}&query_place_id=${encodeURIComponent(r.google_place_id)}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs font-medium text-primary hover:underline">Picked from Google · open in Google Maps</a>
          )}
          {r.reason && <p className="mt-2 text-sm text-charcoal">{r.reason}</p>}
          {r.website_or_social && <p className="mt-1 break-all text-xs text-muted-fg">{r.website_or_social}</p>}
        </div>
      ))}
    </div>
  );
}

export default function EarlyAccessPage() {
  return (
    <>
      <PageHeader title="Early access" description="Coming Soon sign-ups and local-favorite recommendations" />
      <div className="p-6">
        <Tabs defaultValue="signups">
          <TabsList>
            <TabsTrigger value="signups">Sign-ups</TabsTrigger>
            <TabsTrigger value="tips">Recommendations</TabsTrigger>
          </TabsList>
          <TabsContent value="signups" className="mt-4"><EarlyAccessTab /></TabsContent>
          <TabsContent value="tips" className="mt-4"><TipsTab /></TabsContent>
        </Tabs>
      </div>
    </>
  );
}
