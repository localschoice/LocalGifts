"use client";

/**
 * Store Page Google listing (rating, reviews, opening hours). Client answer 4 (30 Nov 2026, migration 253): a listing is linked automatically
 * only when the name AND the address clearly match; an uncertain match waits here for Admin. Admin approves, rejects or unlinks, or picks
 * the listing by hand (search, or a pasted Place ID). A rejected or unlinked listing is never linked automatically again.
 * Before migration 253 only the hand-picked link (locations.google_place_id) is available.
 */
import { useEffect, useRef, useState } from "react";
import { Search, Loader2, Star, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { giveBusinessService } from "@/services/giveBusinessService";
import { useUpdateGiveBusinessGooglePlace } from "@/hooks/useGiveBusiness";
import { useDecideGoogleLink } from "@/hooks/useGoogleLinks";
import GoogleLinkCard from "@/components/admin/GoogleLinkCard";

const ERRORS = {
  invalid_place_id: "That is not a valid Google listing.",
  google_not_configured: "Google is not configured on the server.",
  place_not_found: "Google could not find that listing.",
  links_unavailable: "Available once database migration 253 is applied.",
};
const newSession = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

export default function GiveGooglePlaceEditor({ businessId, setting, businessName }) {
  const update = useUpdateGiveBusinessGooglePlace(businessId);
  const decideLink = useDecideGoogleLink();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [deciding, setDeciding] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const debounceRef = useRef(null);
  const sessionRef = useRef(null);
  useEffect(() => () => clearTimeout(debounceRef.current), []);
  if (!setting) return null;

  const links = setting.links?.available ? setting.links : null;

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

  function flashSaved() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function link(placeId) {
    setResults([]); setError("");
    sessionRef.current = null;
    try {
      await update.mutateAsync(placeId);
      setQuery(""); setPasted("");
      flashSaved();
    } catch (e) {
      setError(ERRORS[e?.data?.error] ?? e?.data?.error ?? e?.message ?? "Could not save");
    }
  }

  async function decide(linkId, decision) {
    setError(""); setDeciding(linkId);
    try {
      await decideLink.mutateAsync({ linkId, decision });
      flashSaved();
    } catch (e) {
      setError(ERRORS[e?.data?.error] ?? e?.data?.message ?? e?.message ?? "Could not save");
    } finally {
      setDeciding(null);
    }
  }

  const r = setting.rating;
  const live = links?.live ?? null;
  const pending = links?.pending ?? [];
  const history = links?.history ?? [];
  const ours = links?.ours ?? { name: businessName };

  return (
    <div className="space-y-3 lg:col-span-2" id="google" data-testid="google-place-editor">
      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Store Page: Google listing</h2>
        <p className="text-xs text-muted-fg">The linked Google listing gives the Store Page its Google stars, reviews and opening hours. A listing is linked automatically only when the name and the address clearly match; an uncertain match waits for your decision. A rejected listing is never linked automatically again.</p>
      </div>
      {!setting.available ? (
        <p className="rounded-md border border-border bg-surface p-3 text-xs text-muted-fg">Available once database migration 226 is applied.</p>
      ) : !setting.configured ? (
        <p className="rounded-md border border-border bg-surface p-3 text-xs text-muted-fg">Google is not configured on the server (GOOGLE_MAPS_API_KEY).</p>
      ) : (
        <>
          {!links && <p className="rounded-md border border-border bg-surface p-3 text-xs text-muted-fg" data-testid="google-links-unavailable">Approve and reject are available once database migration 253 is applied. Until then only a listing you pick here is linked.</p>}

          {(live || (!links && setting.place_id)) ? (
            <div className="space-y-2" data-testid="google-place-linked">
              {r ? (
                <p className="flex flex-wrap items-center gap-1.5 text-sm">
                  <Star size={14} className="fill-gold text-gold" aria-hidden="true" />
                  <strong>{r.rating.toFixed(1)}</strong>
                  <span className="text-muted-fg">{`(${r.count} Google reviews)`}</span>
                  {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-gold hover:underline">Google Maps <ExternalLink size={12} /></a>}
                </p>
              ) : (
                <p className="text-xs text-muted-fg">Linked. This listing has no Google reviews yet, so no stars are shown.</p>
              )}
              {live ? (
                <GoogleLinkCard link={live} ours={ours} busy={deciding === live.id} onDecide={(d) => decide(live.id, d)} />
              ) : (
                <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => link(null)} disabled={update.isPending} data-testid="google-place-unlink">Unlink</Button>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-fg" data-testid="google-place-not-linked">Not linked: the Store Page shows LocalGifts reviews and opening hours only.</p>
          )}

          {pending.length > 0 && (
            <div className="space-y-2" data-testid="google-place-pending">
              <p className="text-xs font-semibold text-charcoal">Uncertain match: not shown until you decide</p>
              {pending.map((p) => <GoogleLinkCard key={p.id} link={p} ours={ours} busy={deciding === p.id} onDecide={(d) => decide(p.id, d)} />)}
            </div>
          )}

          {links && !live && !pending.length && links.saved_place_id && !history.some((h) => h.place_id === links.saved_place_id) && (
            <p className="text-xs text-muted-fg">A listing picked by the business is saved; it is checked the next time the Store Page is opened.</p>
          )}
          {links && !links.auto_link && <p className="text-xs text-muted-fg">Automatic linking is switched off on the server (GOOGLE_PLACES_AUTO_LINK).</p>}

          <div className="space-y-2">
            <p className="text-xs font-semibold text-charcoal">Pick the listing yourself</p>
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
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); if (pasted.trim()) link(pasted.trim()); }}>
              <Input value={pasted} onChange={(e) => { setPasted(e.target.value); setError(""); }} placeholder="Or paste a Google Place ID (ChIJ…)" aria-label="Google Place ID" className="font-mono text-xs" data-testid="google-place-id-input" />
              <Button type="submit" size="sm" variant="outline" className="cursor-pointer" disabled={!pasted.trim() || update.isPending} data-testid="google-place-id-link">Link this listing</Button>
            </form>
          </div>

          {history.length > 0 && (
            <div className="space-y-2">
              <button type="button" className="cursor-pointer text-xs font-medium text-charcoal underline-offset-2 hover:underline" onClick={() => setShowHistory((v) => !v)} data-testid="google-place-history-toggle">
                {showHistory ? "Hide rejected and unlinked listings" : `Rejected and unlinked listings (${history.length})`}
              </button>
              {showHistory && history.map((h) => <GoogleLinkCard key={h.id} link={h} ours={ours} busy={deciding === h.id} onDecide={(d) => decide(h.id, d)} />)}
            </div>
          )}

          {saved && <p className="text-xs text-success">Saved.</p>}
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </>
      )}
    </div>
  );
}
