"use client";

import { useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { Wallet, TrendingDown, CreditCard, Landmark, Loader2, Download, FileText, Banknote } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useFinance, useBusinessLocations, usePayoutSummary, usePayoutBatches } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import StatCard from "@/components/admin/StatCard";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDate } from "@/utils";

const BATCH_STATUS_STYLES = {
  pending: "border-warning/30 bg-warning/10 text-warning",
  paid: "border-success/30 bg-success/10 text-success",
  cancelled: "border-border bg-surface-muted text-muted-fg",
};

const STATUS_STYLES = {
  placed: "border-success/30 bg-success/10 text-success",
  accepted: "border-success/30 bg-success/10 text-success",
  preparing: "border-success/30 bg-success/10 text-success",
  ready_for_pickup: "border-success/30 bg-success/10 text-success",
  out_for_delivery: "border-success/30 bg-success/10 text-success",
  completed: "border-success/30 bg-success/10 text-success",
  declined: "border-destructive/30 bg-destructive/10 text-destructive",
};

function StatusBadge({ status, type }) {
  const label = type === "refund" ? "Refunded" : status.replaceAll("_", " ");
  const style = type === "refund" ? STATUS_STYLES.declined : (STATUS_STYLES[status] ?? "border-border bg-surface-muted text-muted-fg");
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${style}`}>
      {label}
    </span>
  );
}

function toCsv(transactions) {
  const header = ["Date", "Reference", "Type", "Status", "Gross", "Costs", "Net"];
  const rows = transactions.map((t) => [
    formatDate(t.date),
    t.reference,
    t.type,
    t.type === "refund" ? "refunded" : t.status,
    (t.gross_cents / 100).toFixed(2),
    (t.cost_cents / 100).toFixed(2),
    (t.net_cents / 100).toFixed(2),
  ]);
  return [header, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
}

function downloadCsv(csv, filename) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// jsPDF's built-in standard fonts (Helvetica/Times/Courier) only cover
// WinAnsi — the "−" (U+2212 minus sign) formatCurrency's Intl output can
// carry, and the non-breaking/narrow-no-break spaces some locales insert
// around the amount, don't reliably map onto that encoding and render as
// stray glyphs or oddly-spaced characters. PDF text is built from this
// plain-ASCII formatter instead of `formatCurrency` for that reason —
// ordinary space, comma decimal, plain hyphen for negatives.
function pdfMoney(cents) {
  const value = (Math.abs(cents) / 100).toFixed(2).replace(".", ",");
  return `${cents < 0 ? "-" : ""}€ ${value}`;
}

// Builds the "Download statement" PDF: a header with the location + period,
// the same summary figures as the stat cards, then the full transactions
// table — everything the CSV export has, laid out to be handed to an
// accountant rather than parsed by a spreadsheet.
function buildStatementPdf({ locationName, summary, transactions }) {
  const doc = new jsPDF({ unit: "pt" });
  const generatedOn = formatDate(new Date().toISOString());

  doc.setFontSize(16);
  doc.setFont(undefined, "bold");
  doc.text("Locals Choice - Finance Statement", 40, 48);

  doc.setFontSize(10);
  doc.setFont(undefined, "normal");
  doc.text(locationName ?? "Business", 40, 66);
  doc.text(`Generated ${generatedOn}`, 40, 80);

  autoTable(doc, {
    startY: 100,
    theme: "plain",
    styles: { fontSize: 10, cellPadding: 4 },
    body: [
      ["Gross order value", pdfMoney(summary.gross_cents)],
      ["Refunds", pdfMoney(-summary.refunded_cents)],
      ["Payment processing costs", pdfMoney(-summary.processing_fee_cents)],
      ["Net payable", pdfMoney(summary.net_payable_cents)],
    ],
    columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
    margin: { left: 40, right: 40 },
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 24,
    head: [["Date", "Reference", "Type", "Status", "Gross", "Costs", "Net"]],
    body: transactions.map((t) => [
      formatDate(t.date),
      t.reference,
      t.type,
      t.type === "refund" ? "refunded" : t.status.replaceAll("_", " "),
      pdfMoney(t.gross_cents),
      pdfMoney(-t.cost_cents),
      pdfMoney(t.net_cents),
    ]),
    styles: { fontSize: 9, cellPadding: 5 },
    headStyles: { fillColor: [30, 30, 30] },
    columnStyles: {
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
    },
    margin: { left: 40, right: 40 },
  });

  return doc;
}

export default function BusinessFinancePage() {
  const [tab, setTab] = useState("overview"); // 'overview' | 'payouts'
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data, isLoading } = useFinance(selectedLocationId);
  const { data: locations } = useBusinessLocations();
  const { data: payoutSummary, isLoading: payoutSummaryLoading } = usePayoutSummary();
  const { data: payoutBatches, isLoading: payoutBatchesLoading } = usePayoutBatches();

  const summary = data?.summary;
  const transactions = useMemo(() => data?.transactions ?? [], [data]);
  const refunds = useMemo(() => data?.refunds ?? [], [data]);
  const costStructure = data?.cost_structure;
  const locationName = useMemo(
    () => (Array.isArray(locations) ? locations.find((l) => l.id === selectedLocationId)?.name : undefined),
    [locations, selectedLocationId]
  );

  const handleExportCsv = () => {
    if (!transactions.length) return;
    downloadCsv(toCsv(transactions), `finance-transactions-${selectedLocationId}.csv`);
  };

  const handleDownloadStatement = () => {
    if (!transactions.length || !summary) return;
    const doc = buildStatementPdf({ locationName, summary, transactions });
    doc.save(`finance-statement-${selectedLocationId}.pdf`);
  };

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Finance & Payouts" description="Orders, transactions and refunds" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to view its finances.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Finance & Payouts"
        description="Orders, transactions and refunds"
        actions={
          tab === "overview" ? (
            <>
              <Button variant="outline" size="sm" className="cursor-pointer" onClick={handleExportCsv} disabled={!transactions.length}>
                <Download size={14} /> Export CSV
              </Button>
              <Button variant="outline" size="sm" className="cursor-pointer" onClick={handleDownloadStatement} disabled={!transactions.length}>
                <FileText size={14} /> Download statement
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="flex gap-2 border-b border-border px-6">
        {[
          { key: "overview", label: "Overview" },
          { key: "payouts", label: "Payouts" },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`cursor-pointer border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
              tab === t.key ? "border-gold text-charcoal" : "border-transparent text-muted-fg hover:text-charcoal"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
      <div className="space-y-6 p-6">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard label="Gross order value" value={summary ? formatCurrency(summary.gross_cents) : undefined} icon={Wallet} loading={isLoading} />
          <StatCard
            label="Refunds"
            value={summary ? `− ${formatCurrency(summary.refunded_cents)}` : undefined}
            icon={TrendingDown}
            loading={isLoading}
          />
          <StatCard
            label="Payment processing costs"
            value={summary ? `− ${formatCurrency(summary.processing_fee_cents)}` : undefined}
            icon={CreditCard}
            loading={isLoading}
          />
          <StatCard
            label="Net payable"
            value={summary ? formatCurrency(summary.net_payable_cents) : undefined}
            icon={Landmark}
            loading={isLoading}
            accent="green"
          />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-lg border border-border bg-surface lg:col-span-2">
            <div className="border-b border-border p-4">
              <h2 className="text-sm font-semibold text-charcoal">Transactions</h2>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center p-16">
                <Loader2 className="animate-spin text-muted-fg" size={24} />
              </div>
            ) : transactions.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-fg">No transactions yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-fg uppercase">
                      <th className="px-4 py-2 font-medium">Date</th>
                      <th className="px-4 py-2 font-medium">Reference</th>
                      <th className="px-4 py-2 font-medium">Type</th>
                      <th className="px-4 py-2 font-medium">Status</th>
                      <th className="px-4 py-2 text-right font-medium">Gross</th>
                      <th className="px-4 py-2 text-right font-medium">Costs</th>
                      <th className="px-4 py-2 text-right font-medium">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((t) => (
                      <tr key={t.id} className="border-b border-border last:border-0">
                        <td className="px-4 py-3 whitespace-nowrap text-charcoal">{formatDate(t.date)}</td>
                        <td className="px-4 py-3 whitespace-nowrap font-medium text-charcoal">{t.reference}</td>
                        <td className="px-4 py-3 capitalize text-muted-fg">{t.type}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={t.status} type={t.type} />
                        </td>
                        <td className={`px-4 py-3 text-right whitespace-nowrap ${t.gross_cents < 0 ? "text-destructive" : "text-charcoal"}`}>
                          {t.gross_cents < 0 ? "− " : ""}
                          {formatCurrency(Math.abs(t.gross_cents))}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap text-muted-fg">
                          {t.cost_cents > 0 ? `− ${formatCurrency(t.cost_cents)}` : formatCurrency(0)}
                        </td>
                        <td className={`px-4 py-3 text-right whitespace-nowrap font-medium ${t.net_cents < 0 ? "text-destructive" : "text-success"}`}>
                          {t.net_cents < 0 ? "− " : ""}
                          {formatCurrency(Math.abs(t.net_cents))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div className="rounded-lg border border-border bg-surface">
              <div className="border-b border-border p-4">
                <h2 className="text-sm font-semibold text-charcoal">Refunds</h2>
              </div>
              {isLoading ? (
                <div className="flex items-center justify-center p-8">
                  <Loader2 className="animate-spin text-muted-fg" size={20} />
                </div>
              ) : refunds.length === 0 ? (
                <p className="p-4 text-sm text-muted-fg">No refunds yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {refunds.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 p-4">
                      <div>
                        <p className="text-sm font-medium text-charcoal">
                          {r.reference} · {formatCurrency(Math.abs(r.gross_cents))}
                        </p>
                        <p className="text-xs text-muted-fg">Returned to original payment method</p>
                      </div>
                      <StatusBadge status={r.status} type="refund" />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-border bg-surface">
              <div className="border-b border-border p-4">
                <h2 className="text-sm font-semibold text-charcoal">Cost structure</h2>
              </div>
              <div className="divide-y divide-border">
                <div className="flex items-center justify-between p-4">
                  <div>
                    <p className="text-sm font-medium text-charcoal">LC commission</p>
                    <p className="text-xs text-muted-fg">No commission on orders</p>
                  </div>
                  <p className="text-sm font-semibold text-success">{formatCurrency(costStructure?.commission_cents ?? 0)}</p>
                </div>
                <div className="flex items-center justify-between p-4">
                  <div>
                    <p className="text-sm font-medium text-charcoal">Payment processing</p>
                    <p className="text-xs text-muted-fg">Charged to the Location</p>
                  </div>
                  <p className="text-sm font-semibold text-charcoal">{formatCurrency(costStructure?.processing_fee_cents ?? 0)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      )}

      {tab === "payouts" && (
        <div className="space-y-6 p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard
              label="Upcoming payable"
              value={payoutSummary ? formatCurrency(payoutSummary.payable_cents) : undefined}
              icon={Banknote}
              loading={payoutSummaryLoading}
              accent="green"
            />
            <div className="flex items-center rounded-lg border border-border bg-surface p-4">
              <p className="text-sm text-muted-fg">
                {payoutSummary?.payout_day
                  ? `LC Admin pays out every ${payoutSummary.payout_day}, for completed, non-refunded orders since your last payout.`
                  : "Loading payout schedule…"}
              </p>
            </div>
          </div>

          {payoutSummary?.clawbacks?.length > 0 && (
            <div className="rounded-lg border border-warning/30 bg-warning/5">
              <div className="border-b border-warning/20 p-4">
                <h2 className="text-sm font-semibold text-warning">Adjustments</h2>
                <p className="text-xs text-muted-fg">Refunds on orders already paid out — deducted from your upcoming payable amount</p>
              </div>
              <ul className="divide-y divide-border">
                {payoutSummary.clawbacks.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 p-4">
                    <p className="text-sm text-charcoal">{c.reason}</p>
                    <p className="shrink-0 text-sm font-medium text-destructive">− {formatCurrency(c.amount_cents)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-lg border border-border bg-surface">
            <div className="border-b border-border p-4">
              <h2 className="text-sm font-semibold text-charcoal">Payout history</h2>
            </div>
            {payoutBatchesLoading ? (
              <div className="flex items-center justify-center p-16">
                <Loader2 className="animate-spin text-muted-fg" size={24} />
              </div>
            ) : !payoutBatches?.length ? (
              <p className="p-6 text-center text-sm text-muted-fg">No payouts yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-fg uppercase">
                      <th className="px-4 py-2 font-medium">Period</th>
                      <th className="px-4 py-2 font-medium">Reference</th>
                      <th className="px-4 py-2 font-medium">Status</th>
                      <th className="px-4 py-2 text-right font-medium">Amount</th>
                      <th className="px-4 py-2 font-medium">Paid on</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payoutBatches.map((b) => (
                      <tr key={b.id} className="border-b border-border last:border-0">
                        <td className="px-4 py-3 whitespace-nowrap text-charcoal">
                          {formatDate(b.period_from)} – {formatDate(b.period_to)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-muted-fg">{b.reference ?? "—"}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${BATCH_STATUS_STYLES[b.status] ?? BATCH_STATUS_STYLES.pending}`}>
                            {b.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap font-medium text-charcoal">{formatCurrency(b.payable_cents)}</td>
                        <td className="px-4 py-3 whitespace-nowrap text-muted-fg">{b.paid_at ? formatDate(b.paid_at) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
