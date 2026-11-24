import React, { useEffect, useMemo, useState } from "react";
import { Loader2, CheckCircle2, XCircle, RefreshCw } from "lucide-react";
import "../styles/Gifts.css";
import GiftHeader from "../components/gifts/GiftHeader";
import { useGiftCheckoutStatus } from "../hooks/useGifts";
import { useCmsPage } from "../hooks/useCms";

// Mollie webhooks are typically near-instant but not guaranteed — cap how
// long we poll and offer a manual refresh instead of polling forever
// (API_DOCS.md buyer flow, step 5).
const MAX_POLLS = 30;

function getPaymentIdFromQuery() {
  return new URLSearchParams(window.location.search).get("payment_id");
}

export default function GiftThankYou() {
  const t = useCmsPage("lg_thank_you");
  const paymentId = useMemo(() => getPaymentIdFromQuery(), []);
  const [pollCount, setPollCount] = useState(0);
  const [redirected, setRedirected] = useState(false);

  const { data, isError, refetch, isFetching } = useGiftCheckoutStatus(paymentId, {
    enabled: !!paymentId && pollCount < MAX_POLLS,
  });

  useEffect(() => {
    if (data?.status === "pending") {
      const timer = setTimeout(() => setPollCount((c) => c + 1), 2000);
      return () => clearTimeout(timer);
    }
  }, [data, pollCount]);

  useEffect(() => {
    if (data?.status === "paid" && data.secure_token && !redirected) {
      setRedirected(true);
      window.location.href = `/gifts/reveal/${data.secure_token}`;
    }
  }, [data, redirected]);

  if (!paymentId) {
    return (
      <div className="lg-page">
        <div className="lg-wrap">
          <GiftHeader />
          <div className="lg-empty">
            <XCircle size={40} strokeWidth={1.25} style={{ color: "var(--lg-destructive)" }} />
            <h2>{t("no_payment_title", "No payment found")}</h2>
            <p>{t("no_payment_sub", "This link is missing its payment reference. Go back to Discover to order again.")}</p>
            <a href="/gifts" className="lg-btn lg-btn--outline">
              {t("back_cta", "Back to Discover")}
            </a>
          </div>
        </div>
      </div>
    );
  }

  const status = data?.status;
  const failed = ["failed", "canceled", "expired"].includes(status);
  const stalledPending = status === "pending" && pollCount >= MAX_POLLS;

  return (
    <div className="lg-page">
      <div className="lg-wrap">
        <GiftHeader />

        {status === "paid" ? (
          <div className="lg-empty">
            <CheckCircle2 size={40} strokeWidth={1.25} style={{ color: "var(--lg-gold)" }} />
            <h2>{t("paid_title", "Payment successful!")}</h2>
            <p>{t("paid_sub", "Redirecting you to your gift…")}</p>
          </div>
        ) : failed || isError || stalledPending ? (
          <div className="lg-empty">
            <XCircle size={40} strokeWidth={1.25} style={{ color: "var(--lg-destructive)" }} />
            <h2>{failed ? t("failed_title", "Payment didn't go through") : t("stalled_title", "Still waiting on your payment")}</h2>
            <p>
              {failed
                ? t("failed_sub", "Nothing was charged. Feel free to try again.")
                : t("stalled_sub", "This is taking longer than expected. Refresh the status or try again later.")}
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              {stalledPending && (
                <button type="button" className="lg-btn lg-btn--outline" onClick={() => refetch()} disabled={isFetching}>
                  <RefreshCw size={15} className={isFetching ? "lg-spin" : ""} /> {t("refresh_cta", "Refresh")}
                </button>
              )}
              <a href="/gifts" className="lg-btn lg-btn--primary">
                {t("back_cta", "Back to Discover")}
              </a>
            </div>
          </div>
        ) : (
          <div className="lg-empty">
            <Loader2 size={32} className="lg-spin" style={{ color: "var(--lg-gold)" }} />
            <h2>{t("processing_title", "Processing payment…")}</h2>
            <p>{t("processing_sub", "One moment, this usually only takes a few seconds.")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
