"use client";

/**
 * Google listings (client answer 4, 30 Nov 2026, migration 253): every Google listing link per status. "To check" holds the uncertain
 * matches (only the name or only the address matched) that are not shown on the Store Page until Admin approves them.
 */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import GoogleLinkCard, { LINK_STATUS_LABEL } from "@/components/admin/GoogleLinkCard";
import { useGoogleLinks, useDecideGoogleLink } from "@/hooks/useGoogleLinks";
import { cn } from "@/lib/utils";

const TABS = ["pending", "auto", "approved", "rejected", "unlinked"];
const TAB_LABEL = { ...LINK_STATUS_LABEL, auto: "Automatic" };

export default function GoogleLinksPage() {
  const [status, setStatus] = useState("pending");
  const { data, isLoading, error } = useGoogleLinks(status);
  const decide = useDecideGoogleLink();
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");

  async function onDecide(linkId, decision) {
    setActionError(""); setBusyId(linkId);
    try {
      await decide.mutateAsync({ linkId, decision });
    } catch (e) {
      setActionError(e?.data?.message ?? e?.message ?? "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeader title="Google listings" description="Store Page links to Google listings: automatic only when the name and the address clearly match. Check the uncertain ones; a rejected listing is never linked automatically again." />
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Status">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={status === t}
              onClick={() => setStatus(t)}
              className={cn("cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors", status === t ? "border-charcoal bg-charcoal text-white" : "border-border bg-surface text-charcoal hover:bg-surface-muted")}
              data-testid={`google-links-tab-${t}`}
            >
              <span>{TAB_LABEL[t]}</span>
              {data?.counts?.[t] != null && <span className="ml-1.5 opacity-70">{data.counts[t]}</span>}
            </button>
          ))}
        </div>

        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error.message || "Could not load the Google listings."}</p>}
        {actionError && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{actionError}</p>}
        {isLoading && <div className="flex items-center gap-2 text-sm text-muted-fg"><Loader2 className="size-4 animate-spin" /> Loading…</div>}
        {data && data.available === false && <p className="text-sm text-muted-fg" data-testid="google-links-unavailable">Google listing links are available once database migration 253 is applied.</p>}
        {data?.available && data.configured === false && <p className="text-sm text-muted-fg">Google is not configured on the server (GOOGLE_MAPS_API_KEY).</p>}
        {data?.available && data.auto_link === false && <p className="text-xs text-muted-fg">Automatic linking is switched off on the server (GOOGLE_PLACES_AUTO_LINK).</p>}
        {data?.available && data.items.length === 0 && <p className="text-sm text-muted-fg" data-testid="google-links-empty">Nothing here.</p>}

        <ul className="space-y-3" data-testid="google-links-queue">
          {(data?.items ?? []).map((item) => (
            <li key={item.id} data-testid="google-links-item">
              <GoogleLinkCard
                link={item}
                ours={item.ours}
                busy={busyId === item.id}
                onDecide={(d) => onDecide(item.id, d)}
                businessHref={`/lg-admin/locations/${item.location_id}?product=lg#google`}
              />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
