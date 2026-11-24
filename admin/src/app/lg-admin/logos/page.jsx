"use client";

/** #3 (24 Nov 2026): logos waiting for review, oldest first; approve / reject inline, open the business for an override. */
import { useEffect, useState } from "react";
import NextLink from "next/link";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import LocationLogoPanel from "@/components/admin/LocationLogoPanel";
import { logoService } from "@/services/logoService";

export default function LogoReviewsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [reload, setReload] = useState(0);
  const load = () => setReload((n) => n + 1);
  useEffect(() => {
    let alive = true;
    logoService.pending().then((d) => { if (alive) { setData(d); setError(null); } }).catch((e) => { if (alive) setError(e.message || "Could not load the logos."); });
    return () => { alive = false; };
  }, [reload]);

  return (
    <div className="space-y-6">
      <PageHeader title="Logo reviews" description="Business logos waiting for approval before they appear on the Store Page." />
      {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{error}</p>}
      {!data && !error && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</div>}
      {data && data.available === false && <p className="text-sm text-muted-foreground">Logos are available once database migration 239 is applied.</p>}
      {data?.available && data.items.length === 0 && <p className="text-sm text-muted-foreground" data-testid="admin-logo-queue-empty">No logos waiting for review.</p>}
      <ul className="space-y-4" data-testid="admin-logo-queue">
        {(data?.items ?? []).map((item) => (
          <li key={item.location_id} className="space-y-3 rounded-xl border p-4" data-testid="admin-logo-queue-item">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold">{item.name}{item.city ? <span className="font-normal text-muted-foreground"> · {item.city}</span> : null}</p>
              <NextLink href={`/lg-admin/locations/${item.location_id}?product=lg#logo`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">Open business</NextLink>
            </div>
            <LocationLogoPanel locationId={item.location_id} compact onChanged={() => load()} />
          </li>
        ))}
      </ul>
    </div>
  );
}
