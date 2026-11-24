"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { AlertCircle, Camera, CheckCircle2, XCircle, History } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useLgScanCheck, useRedeemLgScanGift, useLgScanRecent } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

// Ported from local-choice/src/pages/GiftRedeem.js (the public, unauthenticated
// scan_token page — unchanged, still lives at /gifts/redeem/:scan_token) — same
// Scan (camera + manual entry) → Check → amount entry → Redeem → Done state
// machine and over-balance guard, restyled to Business OS's light/shadcn look
// and pointed at the authenticated /api/business/locations/:locationId/lg/scan/*
// endpoints. Camera lifecycle (start/stop, generation guard against
// stop/start races) mirrors that page's use of html5-qrcode as well.

const REJECT_REASON_LABEL = {
  expired: "This gift has expired.",
  already_redeemed: "This gift has already been fully redeemed.",
  wrong_location: "This gift belongs to a different location.",
  over_balance: "The amount entered is more than the remaining balance.",
  invalid_status: "This gift can't be redeemed right now.",
};

const euros = (cents) => (cents != null ? `€${(cents / 100).toFixed(2)}` : "—");
const dateTime = (iso) => (iso ? new Date(iso).toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short" }) : "—");

// The recipient's QR encodes a full ".../redeem/<gift_id_public>" URL, not
// the bare id (BACKEND/lib/qr.js generateLgGiftQRBuffer) — accept either a
// pasted URL or the bare code itself, same parsing as the public page.
function extractGiftIdPublic(input) {
  const text = input.trim();
  if (!text) return null;
  const match = text.match(/\/redeem\/([^/?#]+)/);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]+$/.test(text) ? text : null;
}

function giftTitle(gift) {
  return gift?.title_nl ?? gift?.title_en ?? "Localgift";
}

export default function BusinessLgRedeemPage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);

  const [screen, setScreen] = useState("scan"); // "scan" | "check" | "done"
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
  // Direct handle on the live camera stream, captured independently of
  // html5-qrcode's own bookkeeping — on unmount React removes the reader's
  // DOM node synchronously while our stop is still async, and if
  // Html5Qrcode.stop() throws partway through touching that now-gone node,
  // it can bail before it ever calls track.stop(), leaving the camera light
  // on. Stopping the tracks ourselves here is a guaranteed fallback.
  const streamRef = useRef(null);

  const { data: checkData, isLoading: checking, isError: checkError } = useLgScanCheck(
    selectedLocationId,
    giftIdPublic,
    { enabled: screen === "check" }
  );
  const redeem = useRedeemLgScanGift();
  const recent = useLgScanRecent(selectedLocationId, { limit: 10 });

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

    // Release the camera immediately, synchronously — don't wait on
    // html5-qrcode's own async stop() for this part, since that can still
    // be mid-flight (or fail outright) by the time the tab-close/unmount
    // actually happens.
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
    }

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
    const scanner = new Html5Qrcode("lg-redeem-qr-reader");
    scannerRef.current = scanner;

    const sp = scanner.start(
      { facingMode: "environment" },
      // aspectRatio: 1 matches the square preview box below — without it
      // the video keeps its native (usually 4:3/16:9) aspect ratio and gets
      // letterboxed, showing the container's black background as a bar.
      { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1 },
      async (decodedText) => {
        if (processingRef.current) return;
        // The reveal page's qr_code_base64 encodes a full redeem URL
        // (BACKEND/lib/qr.js generateLgGiftQRBuffer) — extract the trailing
        // gift_id_public segment rather than trusting the whole scanned
        // string, same as the public page's handling.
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
      if (gen !== generationRef.current) return; // stopped/superseded while starting
      const videoEl = document.getElementById("lg-redeem-qr-reader")?.querySelector("video");
      streamRef.current = videoEl?.srcObject ?? null;
    } catch (err) {
      if (gen !== generationRef.current) return;
      const msg = !window.isSecureContext
        ? "Camera requires a secure connection (HTTPS)."
        : err?.message?.toLowerCase().includes("permission")
          ? "Camera access was denied. Allow camera access and try again."
          : "Couldn't start the camera. You can still enter the code manually below.";
      setCameraError(msg);
    }
  }, [goToCheck, stopScanner]);

  useEffect(() => {
    if (screen !== "scan") return;
    setCameraError(null);
    startScanner();
    return () => {
      generationRef.current++;
      stopScanner();
    };
  }, [screen]); // eslint-disable-line react-hooks/exhaustive-deps

  function reset() {
    setScreen("scan");
    setGiftIdInput("");
    setGiftIdPublic("");
    setAmountInput("");
    setRedeemResult(null);
    setCameraError(null);
  }

  function submitCode(e) {
    e.preventDefault();
    const code = extractGiftIdPublic(giftIdInput);
    if (!code) return;
    goToCheck(code);
  }

  async function confirmRedeem() {
    const isValue = checkData?.type === "value";
    const amount_cents = isValue ? Math.round(Number(amountInput) * 100) : undefined;
    // Same client-side guard as the public page — an over-balance/non-positive
    // amount is always rejected server-side too, but catching it here avoids
    // a wasted gift_redemptions audit-log entry for something preventable.
    if (isValue && (!amount_cents || amount_cents <= 0 || amount_cents > checkData.balance_cents)) return;

    try {
      const res = await redeem.mutateAsync({
        locationId: selectedLocationId,
        data: { gift_id_public: giftIdPublic, ...(isValue ? { amount_cents } : {}) },
      });
      setRedeemResult({ ok: true, status: res.status, balance_cents: res.balance_cents });
    } catch (err) {
      setRedeemResult({ ok: false, reason: err?.data?.reason, message: err?.data?.error || err.message });
    } finally {
      setScreen("done");
      recent.refetch();
    }
  }

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Scan & Redeem" description="Check → Redeem → Done" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to redeem its Localgifts.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Scan & Redeem" description="Check → Redeem → Done" />

      <div className="mx-auto max-w-lg space-y-4 p-6">
        {screen === "scan" && (
          <div className="space-y-4">
            {!cameraError ? (
              <div className="flex flex-col items-center gap-2">
                <div className="relative aspect-square w-full max-w-70 overflow-hidden rounded-lg bg-black">
                  <div id="lg-redeem-qr-reader" className="h-full w-full" />
                </div>
                <p className="text-center text-xs text-muted-fg">Point the camera at the customer's QR code.</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface p-6 text-center">
                <Camera size={26} strokeWidth={1.5} className="text-muted-fg" />
                <p className="text-sm text-muted-fg">{cameraError}</p>
              </div>
            )}

            <form onSubmit={submitCode} className="space-y-3 rounded-lg border border-border bg-surface p-4">
              <div className="space-y-1.5">
                <Label htmlFor="giftCode">Or enter the code manually</Label>
                <Input
                  id="giftCode"
                  value={giftIdInput}
                  onChange={(e) => setGiftIdInput(e.target.value)}
                  placeholder="e.g. Y2PWJg9hwidq or a redeem link"
                />
                <p className="text-xs text-muted-fg">Enter the code shown to the customer, or paste their redeem link.</p>
              </div>
              <Button type="submit" variant="outline" className="cursor-pointer" disabled={!giftIdInput.trim()}>
                Check
              </Button>
            </form>
          </div>
        )}

        {screen === "check" && (
          <div className="space-y-4">
            {checking ? (
              <p className="text-sm text-muted-fg">Checking…</p>
            ) : checkError || !checkData ? (
              <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface p-6 text-center">
                <AlertCircle size={28} className="text-destructive" />
                <p className="text-sm text-muted-fg">Invalid code or gift not found.</p>
                <Button variant="outline" className="cursor-pointer" onClick={reset}>Try again</Button>
              </div>
            ) : (
              <>
                <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-charcoal">{checkData.gift_title}</p>
                      <p className="text-xs text-muted-fg">
                        {checkData.type === "offer" ? "Surprise" : "Choice"} · {checkData.gift_id_public}
                      </p>
                    </div>
                    <Badge variant={checkData.redeemable_here && checkData.live_eligibility === "redeemable" ? "default" : "secondary"}>
                      {checkData.redeemable_here && checkData.live_eligibility === "redeemable" ? "Redeemable" : "Not redeemable"}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {checkData.buyer_name && (
                      <div>
                        <p className="text-xs uppercase tracking-wide text-muted-fg">Buyer</p>
                        <p className="text-charcoal">{checkData.buyer_name}</p>
                      </div>
                    )}
                    {checkData.recipient_name && (
                      <div>
                        <p className="text-xs uppercase tracking-wide text-muted-fg">Recipient</p>
                        <p className="text-charcoal">{checkData.recipient_name}</p>
                      </div>
                    )}
                    {checkData.type === "value" && (
                      <div>
                        <p className="text-xs uppercase tracking-wide text-muted-fg">Remaining balance</p>
                        <p className="font-semibold text-gold">{euros(checkData.balance_cents)}</p>
                      </div>
                    )}
                    {checkData.expires_at && (
                      <div>
                        <p className="text-xs uppercase tracking-wide text-muted-fg">Valid until</p>
                        <p className="text-charcoal">{dateTime(checkData.expires_at)}</p>
                      </div>
                    )}
                  </div>
                </div>

                {!checkData.redeemable_here && (
                  <p className="flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    <AlertCircle size={15} /> This gift belongs to a different location.
                  </p>
                )}
                {checkData.live_eligibility === "expired" && (
                  <p className="flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    <AlertCircle size={15} /> This gift has expired.
                  </p>
                )}
                {checkData.live_eligibility === "terminal" && (
                  <p className="flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    <AlertCircle size={15} /> This gift has already been (fully) redeemed or voided.
                  </p>
                )}

                {checkData.type === "value" &&
                  checkData.redeemable_here &&
                  checkData.live_eligibility === "redeemable" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="amount">Amount to redeem</Label>
                      <Input
                        id="amount"
                        type="number"
                        min="0.01"
                        step="0.01"
                        max={(checkData.balance_cents / 100).toFixed(2)}
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        placeholder={(checkData.balance_cents / 100).toFixed(2)}
                      />
                      <button
                        type="button"
                        className="cursor-pointer text-xs text-gold hover:underline"
                        onClick={() => setAmountInput((checkData.balance_cents / 100).toFixed(2))}
                      >
                        Use full amount ({euros(checkData.balance_cents)})
                      </button>
                      {Math.round(Number(amountInput) * 100) > checkData.balance_cents && (
                        <p className="flex items-center gap-1 text-xs text-destructive">
                          <AlertCircle size={13} /> That's more than the remaining balance.
                        </p>
                      )}
                    </div>
                  )}

                <div className="flex flex-col gap-2">
                  <Button
                    className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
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
                    {redeem.isPending ? "Redeeming…" : "Redeem gift"}
                  </Button>
                  <Button variant="ghost" className="cursor-pointer" onClick={reset}>Cancel</Button>
                </div>
              </>
            )}
          </div>
        )}

        {screen === "done" && redeemResult && (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface p-6 text-center">
            {redeemResult.ok ? (
              <>
                <CheckCircle2 size={36} className="text-gold" />
                <h2 className="text-base font-semibold text-charcoal">Redeemed!</h2>
                <p className="text-sm text-muted-fg">
                  {redeemResult.status === "redeemed"
                    ? "This gift has now been fully used."
                    : `Remaining balance: ${euros(redeemResult.balance_cents)}`}
                </p>
                {redeemResult.status === "redeemed" && (
                  // A full redemption always fires the review-invite email
                  // server-side (API_DOCS.md §38) — same as the public flow.
                  <p className="text-xs text-muted-fg">A review invite has been emailed to the customer.</p>
                )}
              </>
            ) : (
              <>
                <XCircle size={36} className="text-destructive" />
                <h2 className="text-base font-semibold text-charcoal">Rejected</h2>
                <p className="text-sm text-muted-fg">
                  {REJECT_REASON_LABEL[redeemResult.reason] || redeemResult.message || "Redemption failed."}
                </p>
              </>
            )}
            <Button className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={reset}>Next gift</Button>
          </div>
        )}

        <div className="space-y-2 border-t border-border pt-4">
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-fg">
            <History size={13} /> Recent redemptions
          </p>
          {recent.isLoading ? (
            <p className="text-sm text-muted-fg">Loading…</p>
          ) : !recent.data?.redemptions?.length ? (
            <p className="py-3 text-center text-sm text-muted-fg">No redemptions yet.</p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border bg-surface">
              {recent.data.redemptions.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-charcoal">{giftTitle(r.gift_instance?.gift)}</p>
                    <p className="text-xs text-muted-fg">{dateTime(r.redeemed_at)}</p>
                  </div>
                  {r.result === "success" ? (
                    <span className="shrink-0 text-sm font-medium text-gold">{euros(r.amount_cents)}</span>
                  ) : (
                    <span className="shrink-0 text-xs text-destructive">{REJECT_REASON_LABEL[r.reject_reason] || "Rejected"}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
