import React, { useMemo, useState, useEffect } from "react";
import { ScanLine, Check } from "lucide-react";
import PassResultCard from "../components/PassResultCard";
import { scanService } from "../services/scanService";

function getScanTokenFromPath() {
  const segments = window.location.pathname.split("/");
  return segments[2] || null;
}

function navigateToScanner() {
  const token = getScanTokenFromPath();
  window.history.pushState(null, "", `/scan/${token}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function ScanResultPage() {
  const scanToken = getScanTokenFromPath();

  const result = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem("lc_scan_result") || "null");
    } catch {
      return null;
    }
  }, []);

  const deals = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem("lc_scan_deals") || "[]");
    } catch {
      return [];
    }
  }, []);

  const isValid = result?.valid === true;
  const hasDeals = isValid && deals.length > 0;

  // 'result' → 'choosing' → 'submitting' → 'done'
  const [uiPhase, setUiPhase] = useState("result");
  const [submittingId, setSubmittingId] = useState(null);
  const [recordedDeal, setRecordedDeal] = useState(null);
  const [benefitError, setBenefitError] = useState(false);

  // Auto-navigate back to scanner after done
  useEffect(() => {
    if (uiPhase !== "done") return;
    const t = setTimeout(navigateToScanner, 2000);
    return () => clearTimeout(t);
  }, [uiPhase]);

  async function handleSelectDeal(deal) {
    setBenefitError(false);
    setSubmittingId(deal.id);
    setUiPhase("submitting");
    try {
      await scanService.recordBenefitUsage({
        scan_token: scanToken,
        deal_id: deal.id,
        pass_id: result.pass_id,
      });
      setRecordedDeal(deal);
      setUiPhase("done");
    } catch {
      setBenefitError(true);
      setSubmittingId(null);
      setUiPhase("choosing");
    }
  }

  // ── Build action slot ───────────────────────────────────────────────────────

  let action = null;

  // Invalid / error result — just a "scan next" button
  if (!isValid) {
    action = (
      <button className="lc-val-action-btn" onClick={navigateToScanner}>
        <ScanLine size={16} />
        Scan next pass
      </button>
    );
  }

  // Valid, no deals — same simple button
  else if (!hasDeals) {
    action = (
      <button className="lc-val-action-btn" onClick={navigateToScanner}>
        <ScanLine size={16} />
        Scan next pass
      </button>
    );
  }

  // Valid, has deals, waiting for vendor to open benefit picker
  else if (uiPhase === "result") {
    action = (
      <div style={S.stack}>
        <button
          className="lc-val-action-btn"
          onClick={() => setUiPhase("choosing")}
        >
          Choose benefit used
        </button>
        <button style={S.skip} onClick={navigateToScanner}>
          Skip — no benefit used
        </button>
      </div>
    );
  }

  // Benefit picker open (choosing / submitting)
  else if (uiPhase === "choosing" || uiPhase === "submitting") {
    action = (
      <div style={S.choosingWrap}>
        <p style={S.choosingLabel}>Which benefit did the customer use?</p>

        {benefitError && (
          <p style={S.errorNote}>Something went wrong. Please try again.</p>
        )}

        {deals.map((deal) => {
          const isBusy = uiPhase === "submitting" && submittingId === deal.id;
          const isDimmed = uiPhase === "submitting" && submittingId !== deal.id;
          return (
            <button
              key={deal.id}
              style={{ ...S.dealCard, opacity: isDimmed ? 0.35 : 1 }}
              onClick={() => uiPhase === "choosing" && handleSelectDeal(deal)}
              disabled={uiPhase === "submitting"}
            >
              <span style={S.dealTitle}>{deal.title}</span>
              {isBusy ? (
                <span style={S.spinner} />
              ) : (
                <span style={S.chevron}>›</span>
              )}
            </button>
          );
        })}

        {uiPhase === "choosing" && (
          <button style={S.skip} onClick={navigateToScanner}>
            Skip — no benefit used
          </button>
        )}
      </div>
    );
  }

  // Done — benefit recorded
  else if (uiPhase === "done") {
    action = (
      <div style={S.doneWrap}>
        <div style={S.doneIcon}>
          <Check size={22} color="#fff" strokeWidth={3} />
        </div>
        <p style={S.doneTitle}>
          <strong>{recordedDeal?.title}</strong> recorded
        </p>
        <p style={S.doneHint}>Returning to scanner…</p>
      </div>
    );
  }

  return <PassResultCard result={result} action={action} />;
}

// ── Styles ────────────────────────────────────────────────────────────────────

const S = {
  stack: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 12,
  },
  skip: {
    background: "none",
    border: "none",
    color: "rgba(10,10,10,0.4)",
    fontSize: 13,
    cursor: "pointer",
    padding: "2px 0",
    fontFamily: "inherit",
    textDecoration: "underline",
    textUnderlineOffset: 3,
  },
  choosingWrap: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  choosingLabel: {
    fontSize: 12,
    fontWeight: 700,
    color: "rgba(10,10,10,0.45)",
    textTransform: "uppercase",
    letterSpacing: "0.07em",
    textAlign: "center",
    marginBottom: 2,
  },
  errorNote: {
    fontSize: 13,
    color: "#dc2626",
    textAlign: "center",
    margin: "0 0 4px",
  },
  dealCard: {
    width: "100%",
    background: "#fff",
    border: "1px solid rgba(0,0,0,0.09)",
    borderRadius: 14,
    padding: "17px 20px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    cursor: "pointer",
    fontFamily: "inherit",
    boxShadow: "0 1px 4px rgba(0,0,0,0.07)",
    transition: "opacity 0.15s",
    textAlign: "left",
  },
  dealTitle: {
    fontSize: 16,
    fontWeight: 600,
    color: "#0A0A0A",
  },
  chevron: {
    fontSize: 22,
    color: "#bbb",
    lineHeight: 1,
    flexShrink: 0,
  },
  spinner: {
    display: "inline-block",
    width: 18,
    height: 18,
    borderRadius: "50%",
    border: "2.5px solid #e5e7eb",
    borderTopColor: "#0A0A0A",
    animation: "lc-spin 0.7s linear infinite",
    flexShrink: 0,
  },
  doneWrap: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 10,
  },
  doneIcon: {
    width: 52,
    height: 52,
    borderRadius: "50%",
    background: "#16a34a",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  doneTitle: {
    fontSize: 16,
    color: "#0A0A0A",
    fontFamily: "inherit",
    textAlign: "center",
  },
  doneHint: {
    fontSize: 13,
    color: "rgba(10,10,10,0.4)",
  },
};
