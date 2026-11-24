"use client";

/**
 * Store Page Google rating: Admin links the business to its own Google listing (search by name + town, pick it). The Store Page then shows
 * the Google stars and review count with a link to Google Maps. Unlinked = the Store Page keeps the LocalGifts reviews only.
 */
import { useEffect, useRef, useState } from "react";
import { Search, Loader2, Star, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { giveBusinessService } from "@/services/giveBusinessService";
import { useUpdateGiveBusinessGooglePlace } from "@/hooks/useGiveBusiness";

const ERRORS = {
  invalid_place_id: "That is not a valid Google listing.",
  google_not_configured: "Google is not configured on the server.",
  place_not_found: "Google could not find that listing.",
};
const newSession = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

export default function GiveGooglePlaceEditor({ businessId, setting, businessName }) {
  const update = useUpdateGiveBusinessGooglePlace(businessId);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const debounceRef = useRef(null);
  const sessionRef = useRef(null);
  useEffect(() => () => clearTimeout(debounceRef.current), []);
  if (!setting) return null;

  function onQuery(next) {
    setQuery(next); setError(""); setSaved(false);
    clearTimeout(debounceRef.current);
    if (next.trim().length < 3) { setResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      try {
        if (!sessionRef.current) sessionRef.current = newSession();
        const res = await giveBusinessService.searchAddress(next.trim(), sessionRef.current);
        setResults((res ?? []).filter((r) => r.place_id));
      } catch { setResults([]); }
    }, 400);
  }

  async function link(placeId) {
    setResults([]); setError("");
    sessionRef.current = null;
    try {
      await update.mutateAsync(placeId);
      setQuery(""); setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(ERRORS[e?.data?.error] ?? e?.data?.error ?? e?.message ?? "Could not save");
    }
  }

  const r = setting.rating;
  return (
    <div className="space-y-3 lg:col-span-2" data-testid="google-place-editor">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Store Page: Google rating</h2>
        <p className="text-xs text-muted-fg">Link this business to its Google listing. The Store Page then shows its Google stars and review count, with a link to Google Maps.</p>
      </div>
      {!setting.available ? (
        <p className="rounded-md border border-border bg-surface p-3 text-xs text-muted-fg">Available once database migration 226 is applied.</p>
      ) : !setting.configured ? (
        <p className="rounded-md border border-border bg-surface p-3 text-xs text-muted-fg">Google is not configured on the server (GOOGLE_MAPS_API_KEY).</p>
      ) : (
        <>
          {setting.place_id ? (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface px-3 py-2 text-sm" data-testid="google-place-linked">
              {r ? (
                <span className="flex items-center gap-1.5">
                  <Star size={14} className="fill-gold text-gold" aria-hidden="true" />
                  <strong>{r.rating.toFixed(1)}</strong>
                  <span className="text-muted-fg">({r.count} Google reviews){r.name ? ` · ${r.name}` : ""}</span>
                </span>
              ) : (
                <span className="text-muted-fg">Linked. This listing has no Google reviews yet, so no stars are shown.</span>
              )}
              {r?.url && <a href={r.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-gold hover:underline">Google Maps <ExternalLink size={12} /></a>}
              <Button size="sm" variant="outline" className="ml-auto cursor-pointer" onClick={() => link(null)} disabled={update.isPending} data-testid="google-place-unlink">Unlink</Button>
            </div>
          ) : (
            <p className="text-xs text-muted-fg">Not linked: the Store Page shows LocalGifts reviews only.</p>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 z-1 size-4 -translate-y-1/2 text-muted-fg" aria-hidden="true" />
            <Input
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={`Search Google, e.g. "${businessName ?? "Business name"} Haarlem"`}
              className="pl-9"
              aria-label="Search the Google listing"
              data-testid="google-place-search"
            />
            {update.isPending && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-fg" aria-hidden="true" />}
            {results.length > 0 && (
              <div className="absolute z-1000 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-border bg-surface shadow-md">
                {results.map((x) => (
                  <button key={x.place_id} type="button" onClick={() => link(x.place_id)} className="block w-full cursor-pointer truncate px-3 py-2 text-left text-sm hover:bg-surface-muted" data-testid="google-place-result">
                    {x.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {saved && <p className="text-xs text-success">Saved.</p>}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </>
      )}
    </div>
  );
}
