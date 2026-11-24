import React from "react";
import { ArrowLeft, Gift } from "lucide-react";

/**
 * Shared top bar for every Localgifts public page. `back` is either a href
 * string (full navigation) or an onClick handler (in-page step back);
 * omit it on the Discover home to show the wordmark instead.
 */
export default function GiftHeader({ back, title, right = null }) {
  return (
    <header className="lg-header">
      {back ? (
        typeof back === "string" ? (
          <a href={back} className="lg-header-btn" aria-label="Back">
            <ArrowLeft size={18} />
          </a>
        ) : (
          <button type="button" onClick={back} className="lg-header-btn" aria-label="Back">
            <ArrowLeft size={18} />
          </button>
        )
      ) : (
        <a href="/gifts" className="lg-header-brand">
          <span className="lg-header-brand-mark">
            <Gift size={15} />
          </span>
          <span className="lg-header-brand-name">Localgifts</span>
        </a>
      )}

      <span className="lg-header-title">{title}</span>

      <div className="lg-header-right">{right}</div>
    </header>
  );
}
