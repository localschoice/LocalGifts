import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, AlertCircle, CheckCircle2, XCircle, History } from "lucide-react";
import "../styles/Gifts.css";
import GiftHeader from "../components/gifts/GiftHeader";
import Skeleton from "../components/Skeleton";
import { useGiftScan, useRedeemGift, useRecentRedemptions } from "../hooks/useGifts";
import { formatCents, formatDateTime, lgTitle } from "../lib/giftFormat";
import { useCmsPage } from "../hooks/useCms";

function getScanTokenFromPath() {
  const parts = window.location.pathname.split("/");
  return parts[3] || null; // /gifts/redeem/:scanToken
}

// The recipient's QR (qr_code_base64 on GET /api/lg/reveal/:token) encodes
// a full "…/redeem/<gift_id_public>" URL, not the bare id — pull the last
// path segment whether it's a URL (…/gifts/redeem/xyz or the older
// …/lg/redeem/xyz) or, for manual/legacy input, just the raw code itself.
function extractGiftIdPublic(scanned) {
  const text = scanned.trim();
  if (!text) return null;
  const match = text.match(/\/redeem\/([^/?#]+)/);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]+$/.test(text) ? text : null;
}

const REJECT_REASON_LABEL = {
  expired: "This gift has expired.",
  already_redeemed: "This gift has already been fully redeemed.",
  wrong_location: "This gift belongs to a different location.",
  over_balance: "The amount entered is more than the remaining balance.",
  invalid_status: "This gift can't be redeemed right now.",
};

// SCREEN: "scan" (camera + manual entry) → "check" (confirm) → "done" (result)
export default function GiftRedeem() {
  const t = useCmsPage("lg_redeem");
  const scanToken = useMemo(() => getScanTokenFromPath(), []);

  const [screen, setScreen] = useState("scan");
  const [giftIdInput, setGiftIdInput] = useState("");
  const [giftIdPublic, setGiftIdPublic] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [redeemResult, setRedeemResult] = useState(null);
  const [cameraError, setCameraError] = useState(null);

  const scannerRef = useRef(null);
  const startPromiseRef = useRef(null);
  const processingRef = useRef(false);
  const generationRef = useRef(0);
  const pendingStopRef = useRef(Promise.resolve());

  const { data: checkData, isLoading: checking, isError: checkError } = useGiftScan(
    scanToken,
    giftIdPublic,
    { enabled: screen === "check" }
  );
  const redeem = useRedeemGift();
  const recent = useRecentRedemptions(scanToken, { limit: 10 });

  const goToCheck = useCallback((code) => {
    if (!code) return;
    setGiftIdPublic(code);
    setScreen("check");
  }, []);

  const stopScanner = useCallback(() => {
    const s = scannerRef.current;
    const sp = startPromiseRef.current;
    scannerRef.current = null;
    startPromiseRef.current = null;
    if (!s) return;
    pendingStopRef.current = (async () => {
      if (sp) try { await sp; } catch (_) {}
      try { await s.stop(); } catch (_) {}
      try { s.clear(); } catch (_) {}
    })();
  }, []);

  const startScanner = useCallback(async () => {
    const gen = ++generationRef.current;
    await pendingStopRef.current;
    if (gen !== generationRef.current) return;

    processingRef.current = false;
    const scanner = new Html5Qrcode("lg-qr-reader");
    scannerRef.current = scanner;

    const sp = scanner.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 240, height: 240 } },
      async (decodedText) => {
        if (processingRef.current) return;
        // The reveal page's qr_code_base64 encodes a full redeem URL
        // (BACKEND/lib/qr.js generateLgGiftQRBuffer), same pattern as the
        // pass QR ScanPage.js reads — extract the trailing gift_id_public
        // segment rather than trusting the whole scanned string, so this
        // still works however the QR happens to be shaped.
        const code = extractGiftIdPublic(decodedText);
        if (!code) return;
        processingRef.current = true;
        await stopScanner();
        goToCheck(code);
      },
      () => {} // silent per-frame errors — normal when no QR in frame
    );
    startPromiseRef.current = sp;
    try {
      await sp;
    } catch (err) {
      if (gen !== generationRef.current) return;
      const msg = !window.isSecureContext
        ? t("err_https", "Camera requires a secure connection (HTTPS).")
        : err?.message?.toLowerCase().includes("permission")
          ? t("err_permission", "Camera access was denied. Allow camera access and try again.")
          : t("err_camera_generic", "Couldn't start the camera. You can still enter the code manually below.");
      setCameraError(msg);
    }
  }, [goToCheck, stopScanner, t]);

  useEffect(() => {
    if (screen !== "scan") return;
    startScanner();
    return () => {
      generationRef.current++;
      stopScanner();
    };
  }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps

  function submitManualCode(e) {
    e.preventDefault();
    // Accepts either the bare code or a pasted full redeem URL (e.g. copied
    // straight from a QR-reader app), same parsing as the camera path above.
    const code = extractGiftIdPublic(giftIdInput);
    if (!code) return;
    goToCheck(code);
  }

  function reset() {
    setScreen("scan");
    setGiftIdInput("");
    setGiftIdPublic("");
    setAmountInput("");
    setRedeemResult(null);
    setCameraError(null);
  }

  async function confirmRedeem() {
    const isValue = checkData?.type === "value";
    const amount_cents = isValue ? Math.round(Number(amountInput) * 100) : undefined;
    // Catch invalid amounts here, client-side — an over-balance/non-positive
    // amount is always rejected server-side too, but that round-trip both
    // wastes a permanent gift_redemptions audit-log entry (every Redeem call
    // is logged, success or rejected) and dumps staff onto the terminal
    // "Rejected" screen for something preventable before it's ever sent.
    if (isValue && (!amount_cents || amount_cents <= 0 || amount_cents > checkData.balance_cents)) return;

    try {
      const res = await redeem.mutateAsync({
        scan_token: scanToken,
        gift_id_public: giftIdPublic,
        ...(isValue ? { amount_cents } : {}),
      });
      setRedeemResult({ ok: true, status: res.status, balance_cents: res.balance_cents });
    } catch (err) {
      setRedeemResult({ ok: false, reason: err?.data?.reason, message: err?.data?.error || err.message });
    } finally {
      setScreen("done");
      recent.refetch();
    }
  }

  return (
    <div className="lg-page">
      <div className="lg-wrap">
        <GiftHeader back={screen === "scan" ? undefined : reset} title={t("title", "Scan & Redeem")} />

        <main className="lg-main">
          {screen === "scan" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {!cameraError ? (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      maxWidth: 280,
                      aspectRatio: "1",
                      borderRadius: 16,
                      overflow: "hidden",
                      background: "#0a0a0a",
                      margin: "0 auto",
                    }}
                  >
                    <div id="lg-qr-reader" style={{ width: "100%", height: "100%" }} />
                  </div>
                  <p style={{ fontSize: 13, color: "var(--lg-text-muted)", textAlign: "center" }}>
                    {t("hint_scanning", "Point the camera at the customer's QR code.")}
                  </p>
                </div>
              ) : (
                <div className="lg-scan-prompt">
                  <span className="lg-scan-prompt-icon">
                    <Camera size={26} strokeWidth={1.5} />
                  </span>
                  <p>{cameraError}</p>
                </div>
              )}

              <form onSubmit={submitManualCode} className="lg-field">
                <label className="lg-label" htmlFor="giftCode">
                  {t("manual_label", "Or enter the code manually")}
                </label>
                <input
                  id="giftCode"
                  className="lg-input lg-code-input"
                  value={giftIdInput}
                  onChange={(e) => setGiftIdInput(e.target.value)}
                  placeholder="e.g. Y2PWJg9hwidq"
                />
                <button type="submit" className="lg-btn lg-btn--outline" disabled={!giftIdInput.trim()}>
                  {t("check_cta", "Check")}
                </button>
              </form>
            </div>
          )}

          {screen === "check" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {checking ? (
                <div className="lg-check-card">
                  <div className="lg-check-top">
                    <div style={{ flex: 1 }}>
                      <Skeleton h={14} w="60%" r={4} style={{ marginBottom: 8 }} />
                      <Skeleton h={11} w="40%" r={4} />
                    </div>
                    <Skeleton h={22} w={90} r={999} />
                  </div>
                  <Skeleton h={60} r={10} />
                </div>
              ) : checkError || !checkData ? (
                <div className="lg-result-block">
                  <AlertCircle size={32} strokeWidth={1.25} style={{ color: "var(--lg-destructive)" }} />
                  <p>{t("invalid_code", "Invalid code or gift not found.")}</p>
                  <button type="button" className="lg-btn lg-btn--outline" onClick={reset}>
                    {t("retry", "Try again")}
                  </button>
                </div>
              ) : (
                <>
                  <div className="lg-check-card">
                    <div className="lg-check-top">
                      <div>
                        <p className="lg-check-title">{checkData.gift_title}</p>
                        <p className="lg-check-sub">
                          {checkData.type === "offer" ? "Offer" : "Value"} · {checkData.gift_id_public}
                        </p>
                      </div>
                      <EligibilityBadge checkData={checkData} />
                    </div>

                    <div className="lg-check-grid">
                      {checkData.buyer_name && (
                        <div>
                          <p className="lg-check-grid-label">{t("buyer_label", "Buyer")}</p>
                          <p>{checkData.buyer_name}</p>
                        </div>
                      )}
                      {checkData.recipient_name && (
                        <div>
                          <p className="lg-check-grid-label">{t("recipient_label", "Recipient")}</p>
                          <p>{checkData.recipient_name}</p>
                        </div>
                      )}
                      {checkData.type === "value" && (
                        <div>
                          <p className="lg-check-grid-label">{t("balance_label", "Remaining balance")}</p>
                          <p style={{ fontWeight: 600, color: "var(--lg-gold)" }}>{formatCents(checkData.balance_cents)}</p>
                        </div>
                      )}
                      {checkData.expires_at && (
                        <div>
                          <p className="lg-check-grid-label">{t("expires_label", "Valid until")}</p>
                          <p>{formatDateTime(checkData.expires_at)}</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {!checkData.redeemable_here && (
                    <p className="lg-alert">
                      <AlertCircle size={15} /> {t("wrong_location", "This gift belongs to a different location.")}
                    </p>
                  )}
                  {checkData.live_eligibility === "expired" && (
                    <p className="lg-alert">
                      <AlertCircle size={15} /> {t("expired_alert", "This gift has expired.")}
                    </p>
                  )}
                  {checkData.live_eligibility === "terminal" && (
                    <p className="lg-alert">
                      <AlertCircle size={15} /> {t("terminal_alert", "This gift has already been (fully) redeemed or voided.")}
                    </p>
                  )}

                  {checkData.type === "value" &&
                    checkData.redeemable_here &&
                    checkData.live_eligibility === "redeemable" && (
                      <div className="lg-field">
                        <label className="lg-label" htmlFor="amount">
                          {t("amount_label", "Amount to redeem")}
                        </label>
                        <input
                          id="amount"
                          type="number"
                          min="0.01"
                          step="0.01"
                          max={(checkData.balance_cents / 100).toFixed(2)}
                          className="lg-input"
                          value={amountInput}
                          onChange={(e) => setAmountInput(e.target.value)}
                          placeholder={(checkData.balance_cents / 100).toFixed(2)}
                        />
                        <button
                          type="button"
                          style={{ background: "none", border: "none", color: "var(--lg-gold)", fontSize: 12, textAlign: "left", padding: 0 }}
                          onClick={() => setAmountInput((checkData.balance_cents / 100).toFixed(2))}
                        >
                          {t("use_full_amount", "Use full amount")} ({formatCents(checkData.balance_cents)})
                        </button>
                        {Math.round(Number(amountInput) * 100) > checkData.balance_cents && (
                          <p className="lg-error">
                            <AlertCircle size={14} />{" "}
                            {t("amount_over_balance", "That's more than the remaining balance.")}
                          </p>
                        )}
                      </div>
                    )}

                  <button
                    type="button"
                    className="lg-btn lg-btn--primary lg-btn--lg"
                    disabled={
                      !checkData.redeemable_here ||
                      checkData.live_eligibility !== "redeemable" ||
                      (checkData.type === "value" &&
                        !(
                          Number(amountInput) > 0 &&
                          Math.round(Number(amountInput) * 100) <= checkData.balance_cents
                        )) ||
                      redeem.isPending
                    }
                    onClick={confirmRedeem}
                  >
                    {redeem.isPending ? t("redeeming", "Redeeming…") : t("redeem_cta", "Redeem gift")}
                  </button>
                  <button type="button" className="lg-btn lg-btn--ghost" onClick={reset}>
                    {t("cancel", "Cancel")}
                  </button>
                </>
              )}
            </div>
          )}

          {screen === "done" && redeemResult && (
            <div className="lg-result-block">
              {redeemResult.ok ? (
                <>
                  <CheckCircle2 size={40} strokeWidth={1.25} style={{ color: "var(--lg-gold)" }} />
                  <h2>{t("redeemed_title", "Redeemed!")}</h2>
                  <p>
                    {redeemResult.status === "redeemed"
                      ? t("fully_used", "This gift has now been fully used.")
                      : `${t("remaining_balance", "Remaining balance")}: ${formatCents(redeemResult.balance_cents)}`}
                  </p>
                  {redeemResult.status === "redeemed" && (
                    // A full redemption always fires the review-invite email
                    // server-side (API_DOCS.md §38) — no separate signal
                    // needed from the API to know this happened.
                    <p style={{ fontSize: 13, color: "var(--lg-text-muted)" }}>
                      {t("review_invite_sent", "A review invite has been emailed to the customer.")}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <XCircle size={40} strokeWidth={1.25} style={{ color: "var(--lg-destructive)" }} />
                  <h2>{t("rejected_title", "Rejected")}</h2>
                  <p>{REJECT_REASON_LABEL[redeemResult.reason] || redeemResult.message || t("rejected_generic", "Redemption failed.")}</p>
                </>
              )}
              <button type="button" className="lg-btn lg-btn--primary" onClick={reset}>
                {t("next_gift", "Next gift")}
              </button>
            </div>
          )}

          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 10, borderTop: "1px solid var(--lg-border)", paddingTop: 20 }}>
            <p className="lg-section-label">
              <History size={13} /> {t("recent_label", "Recent redemptions")}
            </p>
            {recent.isLoading ? (
              <div className="lg-recent-list">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="lg-recent-item">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Skeleton h={13} w="70%" r={4} style={{ marginBottom: 6 }} />
                      <Skeleton h={10} w="40%" r={4} />
                    </div>
                    <Skeleton h={14} w={50} r={4} />
                  </div>
                ))}
              </div>
            ) : !recent.data?.redemptions?.length ? (
              <p style={{ fontSize: 12, color: "var(--lg-text-muted)", textAlign: "center", padding: "12px 0" }}>
                {t("recent_empty", "No redemptions yet.")}
              </p>
            ) : (
              <div className="lg-recent-list">
                {recent.data.redemptions.map((r) => (
                  <div key={r.id} className="lg-recent-item">
                    <div style={{ minWidth: 0 }}>
                      <p className="lg-recent-item-title">{lgTitle(r.gift_instance?.gift)}</p>
                      <p className="lg-recent-item-when">{formatDateTime(r.redeemed_at)}</p>
                    </div>
                    {r.result === "success" ? (
                      <span className="lg-recent-item-amount">{formatCents(r.amount_cents)}</span>
                    ) : (
                      <span className="lg-recent-item-reject">{REJECT_REASON_LABEL[r.reject_reason] || "Rejected"}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function EligibilityBadge({ checkData }) {
  const ok = checkData.redeemable_here && checkData.live_eligibility === "redeemable";
  return <span className={`lg-eligibility-badge lg-eligibility-badge--${ok ? "ok" : "no"}`}>{ok ? "Redeemable" : "Not redeemable"}</span>;
}
