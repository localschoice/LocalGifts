import React from "react";
import { ArrowLeft, Receipt } from "lucide-react";
import "../styles/Payments.css";
import { useCmsPage } from "../hooks/useCms";
import { useInvoices } from "../hooks/usePayments";
import Skeleton from "../components/Skeleton";

const PaymentRowSkeleton = () => (
  <div className="pay-row">
    <Skeleton h={38} w={38} r={999} />
    <div className="pay-row-body" style={{ minWidth: 0, flex: 1 }}>
      <Skeleton h={14} w="55%" r={6} style={{ marginBottom: 8 }} />
      <Skeleton h={12} w="75%" r={6} style={{ marginBottom: 8 }} />
      <Skeleton h={12} w={60} r={6} />
    </div>
    <Skeleton h={16} w={64} r={6} />
  </div>
);

const STATUS_TONE = {
  paid: "green",
  failed: "red",
  canceled: "red",
  expired: "neutral",
};

const STATUS_LABEL = {
  paid: "Paid",
  failed: "Failed",
  canceled: "Canceled",
  expired: "Expired",
};

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function formatAmount(cents, currency) {
  const symbol = currency === "EUR" ? "€" : `${currency} `;
  return `${symbol}${(cents / 100).toFixed(2)}`;
}

const Payments = ({ onNavigate }) => {
  const t = useCmsPage("payments");
  const { data, isLoading, error } = useInvoices();
  const invoices = data?.invoices ?? [];

  return (
    <main className="pay-page">
      <div className="pay-wrap">

        {/* ── PAGE HEADER ───────────────────────────────────── */}
        <div className="pay-head">
          <button
            type="button"
            className="pay-back"
            aria-label="Back"
            onClick={() => onNavigate && onNavigate("settings")}
          >
            <ArrowLeft size={22} strokeWidth={2} />
          </button>
          <h1 className="pay-title">{t("page_title", "Payments")}</h1>
        </div>

        {/* ── INVOICE LIST ──────────────────────────────────── */}
        {error && (
          <p className="pay-empty">{t("error", "Couldn't load your payment history. Please try again.")}</p>
        )}

        {!error && !isLoading && invoices.length === 0 && (
          <p className="pay-empty">{t("empty", "No payments yet.")}</p>
        )}

        {isLoading && invoices.length === 0 && (
          <div className="pay-list">
            <PaymentRowSkeleton />
            <PaymentRowSkeleton />
            <PaymentRowSkeleton />
          </div>
        )}

        {invoices.length > 0 && (
          <div className="pay-list">
            {invoices.map((inv) => (
              <div className="pay-row" key={inv.id}>
                <span className="pay-row-ico">
                  <Receipt size={19} strokeWidth={2} />
                </span>
                <div className="pay-row-body">
                  <span className="pay-row-title">{inv.pass_name}</span>
                  <span className="pay-row-sub">
                    {inv.invoice_number || t("no_invoice", "No invoice issued")} · {formatDate(inv.created_at)}
                  </span>
                  <span className={`pay-row-status pay-row-status--${STATUS_TONE[inv.status] || "neutral"}`}>
                    {STATUS_LABEL[inv.status] || inv.status}
                  </span>
                </div>
                <span className="pay-row-amount">{formatAmount(inv.amount_cents, inv.currency)}</span>
              </div>
            ))}
          </div>
        )}

      </div>
    </main>
  );
};

export default Payments;
