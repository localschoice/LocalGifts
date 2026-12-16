"use client";

/**
 * Selected Partners (client brief 15 Dec 2026, V3 pages 7-8): payment reminder settings, the follow-up queue (paid but not
 * live after 48 hours, live without a sale after 30 days) and the conversion & financial report by assigned offer,
 * approval cohort and region (default Haarlem e.o.). Read-only except the reminder settings.
 */
import { useMemo, useState } from "react";
import NextLink from "next/link";
import { Loader2, Download } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { useFollowUpQueue, useReminderSettings, useSaveReminderSettings, useSelectedPartnersReport } from "@/hooks/useSelectedPartners";
import { eur, offerLabel } from "@/components/admin/PartnerOfferPicker";

const OFFER_FILTERS = [["all", "All offers"], ["0", "Standard"], ["3", "3 months free"], ["6", "6 months free"], ["9", "9 months free"]];
const REASON = { paid_not_live: "Paid, not live after 48 hours", live_no_sale: "Live, no sale after 30 days" };
const date = (iso) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

function Rate({ m }) {
  if (!m) return <span className="text-muted-fg">—</span>;
  return (
    <span className="tabular-nums">
      {m.rate == null ? "n/a" : `${m.rate}%`} <span className="text-muted-fg">({m.count}/{m.of})</span>
    </span>
  );
}

function ReminderSettings() {
  const { data, isLoading, isError } = useReminderSettings();
  if (isError) return <p className="text-sm text-destructive">Could not load the reminder settings.</p>;
  if (isLoading || !data?.reminders) return <div className="text-sm text-muted-fg">Loading settings…</div>;
  return <ReminderSettingsForm key={JSON.stringify(data.reminders)} saved={data.reminders} />;
}

function ReminderSettingsForm({ saved }) {
  const save = useSaveReminderSettings();
  const [form, setForm] = useState(saved);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4" data-testid="sp-reminders">
      <div>
        <h2 className="font-semibold text-charcoal">Payment reminders</h2>
        <p className="text-sm text-muted-fg">Sent to Selected Partners only, while their approved offer is unpaid. No expiry and no loss of the offer is implied.</p>
      </div>
      <label className="flex items-center gap-2 text-sm text-charcoal">
        <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} data-testid="sp-reminders-enabled" />
        Send reminders
      </label>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">First after
          <input type="number" min={1} max={1440} value={form.first_after_hours} onChange={(e) => setForm({ ...form, first_after_hours: Number(e.target.value) })} disabled={!form.enabled} className="w-20 rounded-md border border-border bg-surface px-2 py-1" data-testid="sp-first-hours" /> hours
        </label>
        <label className="flex items-center gap-2">Second after
          <input type="number" min={2} max={1440} value={form.second_after_hours} onChange={(e) => setForm({ ...form, second_after_hours: Number(e.target.value) })} disabled={!form.enabled} className="w-20 rounded-md border border-border bg-surface px-2 py-1" data-testid="sp-second-hours" /> hours
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" disabled={!dirty || save.isPending} onClick={() => save.mutate(form)} data-testid="sp-reminders-save" className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer">
          {save.isPending ? "Saving…" : "Save"}
        </button>
        {save.isSuccess && !dirty && <span className="text-xs text-success">Saved</span>}
        {save.isError && <span className="text-xs text-destructive">Could not save.</span>}
      </div>
    </section>
  );
}

function FollowUp() {
  const { data, isLoading, isError } = useFollowUpQueue();
  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4" data-testid="sp-follow-up">
      <div>
        <h2 className="font-semibold text-charcoal">Follow-up</h2>
        <p className="text-sm text-muted-fg">For a personal check-in. Nothing here is sent automatically.</p>
      </div>
      {isLoading && <Loader2 className="size-4 animate-spin" />}
      {isError && <p className="text-sm text-destructive">Could not load the follow-up list.</p>}
      {data && data.items.length === 0 && <p className="text-sm text-muted-fg" data-testid="sp-follow-up-empty">Nobody needs a follow-up right now.</p>}
      {data?.items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-muted-fg">
              <tr><th className="py-1.5">Business</th><th>Owner</th><th>Offer</th><th>Status</th><th>Why</th><th>Since</th><th /></tr>
            </thead>
            <tbody>
              {data.items.map((it) => (
                <tr key={`${it.partner_id}-${it.reason}`} className="border-t border-border">
                  <td className="py-1.5 font-medium text-charcoal">{it.business_name ?? "—"}</td>
                  <td>{it.owner ?? "—"}</td>
                  <td>{it.offer ? offerLabel(it.offer.free_months) : "—"}</td>
                  <td>{it.onboarding_status}</td>
                  <td>{REASON[it.reason] ?? it.reason}</td>
                  <td>{date(it.since)}</td>
                  <td><NextLink href={`/lg-admin/onboarding/${it.partner_id}`} className="text-primary hover:underline">Open</NextLink></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function toCsv(rows) {
  const cell = (v) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n;]/.test(safe) || safe !== s ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = ["business", "region", "free_months", "annual_fee_eur", "approved_at", "paid_at", "live_at", "status", "qualifying_sales"];
  return [header.join(","), ...rows.map((r) => [r.business_name, r.region, r.free_months, (r.annual_fee_cents / 100).toFixed(2), r.approved_at, r.paid_at, r.live_at, r.onboarding_status, r.qualifying_sales].map(cell).join(","))].join("\n");
}

function GroupTable({ title, groups, keyLabel }) {
  return (
    <div className="overflow-x-auto">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-fg">{title}</p>
      <table className="w-full min-w-[860px] text-sm">
        <thead className="text-left text-xs text-muted-fg">
          <tr>
            <th className="py-1.5">{keyLabel}</th><th>Approved</th><th>Approval → payment</th><th>Payment → Go Live</th><th>Avg days to live</th>
            <th>Live → first sale (30 d)</th><th>Active (30 d)</th><th>Renewal</th><th>Subscription (net)</th><th>Fee revenue (net)</th><th>Gift GMV</th><th>Refunds</th><th>Costs</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={String(g.key)} className="border-t border-border">
              <td className="py-1.5 font-medium text-charcoal">{keyLabel === "Offer" ? offerLabel(g.key) : g.key}</td>
              <td>{g.approved}</td>
              <td><Rate m={g.approval_to_payment} /></td>
              <td><Rate m={g.payment_to_live} /></td>
              <td>{g.payment_to_live.avg_days_to_live ?? "n/a"}</td>
              <td><Rate m={g.live_to_first_sale} /></td>
              <td><Rate m={g.active_last_30_days} /></td>
              <td><Rate m={g.renewal} /></td>
              <td className="tabular-nums">{eur(g.financial.subscription_revenue_net_cents)}</td>
              <td className="tabular-nums">{eur(g.financial.fee_revenue_net_cents)}</td>
              <td className="tabular-nums">{eur(g.financial.gift_gmv_cents)}</td>
              <td className="tabular-nums">{eur(g.financial.refunds_cents)}</td>
              <td className="text-muted-fg">unavailable</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Report() {
  const [filters, setFilters] = useState({ from: "", to: "", offer: "all", region: "" });
  const params = useMemo(() => ({ ...filters, region: filters.region || undefined }), [filters]);
  const { data, isLoading, isError } = useSelectedPartnersReport(params);
  const region = data?.filters.region ?? "";

  const download = () => {
    const blob = new Blob([toCsv(data?.rows ?? [])], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "selected-partners.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="space-y-4 rounded-xl border border-border bg-surface p-4" data-testid="sp-report">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold text-charcoal">Conversion & financial report</h2>
          <p className="text-sm text-muted-fg">By assigned offer, approval month and region. Compare cohorts cautiously: selected businesses differ from standard ones.</p>
        </div>
        <button type="button" onClick={download} disabled={!data?.rows?.length} data-testid="sp-export" className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-charcoal hover:bg-surface-muted disabled:opacity-50 cursor-pointer">
          <Download className="size-4" /> Export CSV
        </button>
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <label className="flex items-center gap-2">From <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className="rounded-md border border-border bg-surface px-2 py-1" data-testid="sp-from" /></label>
        <label className="flex items-center gap-2">To <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className="rounded-md border border-border bg-surface px-2 py-1" data-testid="sp-to" /></label>
        <label className="flex items-center gap-2">Offer
          <select value={filters.offer} onChange={(e) => setFilters({ ...filters, offer: e.target.value })} className="rounded-md border border-border bg-surface px-2 py-1" data-testid="sp-offer">
            {OFFER_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">Region
          <select value={filters.region || region} onChange={(e) => setFilters({ ...filters, region: e.target.value })} className="rounded-md border border-border bg-surface px-2 py-1" data-testid="sp-region">
            <option value="all">All regions</option>
            {(data?.regions ?? []).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
      </div>
      {isLoading && <Loader2 className="size-4 animate-spin" />}
      {isError && <p className="text-sm text-destructive">Could not load the report.</p>}
      {data && (
        <>
          {data.total.approved === 0 ? (
            <p className="text-sm text-muted-fg" data-testid="sp-report-empty">No approved businesses match these filters yet.</p>
          ) : (
            <>
              <GroupTable title="By offer" groups={data.by_offer} keyLabel="Offer" />
              <GroupTable title="By approval month" groups={data.by_cohort} keyLabel="Cohort" />
              <GroupTable title="Total" groups={[{ key: "All", ...data.total }]} keyLabel="Group" />
              <p className="text-sm text-charcoal">Annual fee given up vs. Standard (paid businesses): <strong>{eur(data.total.financial.annual_fee_reduction_cents)}</strong></p>
            </>
          )}
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-fg">
            <li>{data.notes.vat}</li>
            <li>{data.notes.costs}</li>
            <li>{data.notes.test_mode}</li>
            <li>n/a = no businesses in the denominator yet, or the 30-day window has not passed.</li>
          </ul>
        </>
      )}
    </section>
  );
}

export default function SelectedPartnersPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Selected Partners" description="Private annual offers assigned during the business review. The public Business page and the €99 price are unchanged." />
      <FollowUp />
      <ReminderSettings />
      <Report />
    </div>
  );
}
