"use client";

/**
 * Selected · Haarlem 30 · businesses (client, 1 Jan 2027): add, edit and replace businesses, remove and restore them. The client's
 * 30 stay the starting point; changes are saved per business. Managers only.
 */
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Pencil, Plus, RefreshCcw, RotateCcw, Trash2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BusinessDialog } from "@/components/admin/selected/businesses/BusinessDialog";
import { businessError } from "@/components/admin/selected/businesses/businessSchema";
import { useChangeSelectedBusiness, useSelectedBusinesses } from "@/hooks/useSelectedHaarlem";

export default function SelectedBusinessesPage() {
  const q = useSelectedBusinesses();
  const change = useChangeSelectedBusiness();
  const [dialog, setDialog] = useState(null);
  const [removing, setRemoving] = useState(null);
  const d = q.data;

  return (
    <>
      <PageHeader title="Businesses" description="Add, edit and replace the Haarlem 30 businesses." />
      <div className="space-y-4 p-4 sm:p-6">
        <Link href="/lg-admin/selected" className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-charcoal">
          <ArrowLeft className="size-4" aria-hidden="true" /> Haarlem 30 invitations
        </Link>
        {q.isLoading && <p className="text-sm text-muted-fg">Loading…</p>}
        {q.isError && <p role="alert" className="text-sm text-red-600">{businessError(q.error)}</p>}
        {d && !d.ready && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="businesses-not-ready">Managing businesses is not available yet: the database update has not been applied.</p>}
        {d && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm text-muted-fg"><span>{d.businesses.length}</span> <span>businesses</span></p>
              <Button size="sm" className="ml-auto" onClick={() => setDialog({ mode: "add" })} disabled={!d.ready} data-testid="business-add">
                <Plus className="size-4" aria-hidden="true" /> Add business
              </Button>
            </div>
            {change.isError && <p role="alert" className="text-sm text-red-600" data-testid="businesses-error">{businessError(change.error)}</p>}
            <div className="overflow-x-auto rounded-lg border border-border bg-surface">
              <table className="w-full text-sm" data-testid="businesses-table">
                <thead className="border-b border-border text-left text-xs text-muted-fg">
                  <tr><th className="px-3 py-2">No.</th><th className="px-3 py-2">Business</th><th className="px-3 py-2">Area</th><th className="px-3 py-2">Category</th><th className="px-3 py-2">Campaign</th><th className="px-3 py-2" /></tr>
                </thead>
                <tbody>
                  {d.businesses.map((b) => (
                    <tr key={b.slug} className="border-b border-border last:border-0" data-testid={`business-row-${b.slug}`}>
                      <td className="px-3 py-2 text-muted-fg">{b.candidate_id}</td>
                      <td className="px-3 py-2">
                        <span className="font-medium text-charcoal">{b.name}</span>
                        <span className="ml-2 text-xs text-muted-fg">{b.single ? "jij" : "jullie"}</span>
                        {!b.original && <span className="ml-2 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-xs text-success">Added</span>}
                        {b.original && b.changed && <span className="ml-2 rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-charcoal">Edited</span>}
                      </td>
                      <td className="px-3 py-2 text-charcoal">{b.area}</td>
                      <td className="px-3 py-2 text-charcoal">{b.category}</td>
                      <td className="px-3 py-2 text-charcoal">{b.campaign}</td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setDialog({ mode: "edit", business: b })} disabled={!d.ready} data-testid="business-edit" aria-label={`Edit ${b.name}`}><Pencil className="size-4" aria-hidden="true" /></Button>
                          <Button size="sm" variant="ghost" onClick={() => setDialog({ mode: "replace", business: b })} disabled={!d.ready} data-testid="business-replace" aria-label={`Replace ${b.name}`}><RefreshCcw className="size-4" aria-hidden="true" /></Button>
                          <Button size="sm" variant="ghost" onClick={() => setRemoving(b)} disabled={!d.ready} data-testid="business-remove" aria-label={`Remove ${b.name}`}><Trash2 className="size-4" aria-hidden="true" /></Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {d.removed.length > 0 && (
              <div className="rounded-lg border border-border bg-surface" data-testid="businesses-removed">
                <h2 className="border-b border-border px-3 py-2 text-sm font-semibold text-charcoal">Removed businesses</h2>
                <ul>
                  {d.removed.map((b) => (
                    <li key={b.slug} className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 text-sm last:border-0" data-testid={`business-removed-${b.slug}`}>
                      <span className="text-muted-fg">{b.candidate_id}</span> <span className="text-charcoal">{b.name}</span>
                      {b.replaced_by_name && <span className="text-xs text-muted-fg"><span>replaced by</span> {b.replaced_by_name}</span>}
                      <Button size="sm" variant="outline" className="ml-auto" onClick={() => change.mutate({ op: "restore", slug: b.slug, version: b.version })} disabled={change.isPending} data-testid="business-restore">
                        <RotateCcw className="size-4" aria-hidden="true" /> Restore
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      {dialog && d && <BusinessDialog key={`${dialog.mode}-${dialog.business?.slug ?? "new"}`} mode={dialog.mode} business={dialog.business} data={d} onClose={() => setDialog(null)} />}
      {removing && (
        <Dialog open onOpenChange={(o) => !o && !change.isPending && setRemoving(null)}>
          <DialogContent data-testid="business-remove-dialog">
            <DialogHeader>
              <DialogTitle>Remove business?</DialogTitle>
              <DialogDescription><span>{removing.name}</span> <span>is hidden from every Haarlem 30 screen and its personal link stops. Replies and history are kept; you can restore it later.</span></DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRemoving(null)} disabled={change.isPending}>Cancel</Button>
              <Button variant="destructive" onClick={() => change.mutate({ op: "remove", slug: removing.slug, version: removing.version }, { onSuccess: () => setRemoving(null) })} disabled={change.isPending} data-testid="business-remove-confirm">
                Remove
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
