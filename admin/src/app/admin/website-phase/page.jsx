"use client";

/**
 * W04 launch addendum: the Admin switch for the public website's phase.
 *
 * PRE_LAUNCH: "/" is the Business Sales Page and Coming Soon is public. LIVE: "/" is the consumer platform, the Business Sales Page
 * stays at /business and /coming-soon redirects. The client must explicitly approve the official switch to LIVE, so that direction
 * needs a separate approval tick here (and the API refuses it without one).
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Rocket, Undo2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { websitePhaseService } from "@/services/websitePhaseService";

const QUERY_KEY = ["website-phase"];

const PHASES = {
  PRE_LAUNCH: {
    label: "Pre-launch",
    summary: "The homepage shows the Business Sales Page. Coming Soon is public and linked.",
  },
  LIVE: {
    label: "Live",
    summary: "The homepage shows the consumer platform. The Business Sales Page stays at /business. Coming Soon is hidden and redirects to the homepage.",
  },
};

const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-NL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null);

export default function WebsitePhasePage() {
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery({ queryKey: QUERY_KEY, queryFn: websitePhaseService.get });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [ownerApproved, setOwnerApproved] = useState(false);
  const [justChanged, setJustChanged] = useState(false);

  const phase = data?.phase;
  const target = phase === "LIVE" ? "PRE_LAUNCH" : "LIVE";
  const goingLive = target === "LIVE";

  const change = useMutation({
    mutationFn: () => websitePhaseService.set(target, goingLive ? ownerApproved : undefined),
    onSuccess: (result) => {
      qc.setQueryData(QUERY_KEY, result);
      setDialogOpen(false);
      setJustChanged(true);
    },
  });

  const openDialog = () => {
    setOwnerApproved(false);
    setJustChanged(false);
    change.reset();
    setDialogOpen(true);
  };

  return (
    <>
      <PageHeader title="Website phase" description="Controls what the public website shows at localgifts.nl." />

      <div className="max-w-2xl space-y-4 p-4 sm:p-6">
        {isLoading && <p className="text-sm text-muted-fg">Loading…</p>}
        {isError && <p role="alert" className="text-sm text-red-600">The current phase could not be loaded, so the switch is unavailable.</p>}

        {phase && (
          <section className="rounded-lg border border-border bg-surface p-5" data-testid="website-phase-card">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
                <Globe className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-fg">Current phase</p>
                <p className="text-lg font-semibold text-charcoal" data-testid="website-phase-current">{PHASES[phase].label}</p>
                <p className="mt-1 text-sm text-muted-fg">{PHASES[phase].summary}</p>
                {data.updated_at && (
                  <p className="mt-2 text-xs text-muted-fg">
                    Last changed {fmt(data.updated_at)}{data.updated_by ? ` by ${data.updated_by}` : ""}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-5 border-t border-border pt-4">
              <Button onClick={openDialog} variant={goingLive ? "default" : "outline"} data-testid="website-phase-switch">
                {goingLive ? <Rocket className="size-4" aria-hidden="true" /> : <Undo2 className="size-4" aria-hidden="true" />}
                {goingLive ? "Switch to Live" : "Switch back to Pre-launch"}
              </Button>
            </div>
          </section>
        )}

        {justChanged && <p role="status" data-testid="website-phase-changed" className="text-sm text-charcoal">Phase changed. Visitors see it within a minute.</p>}

        <p className="text-sm text-muted-fg">
          Switching only changes what the public website shows. It does not publish any business or Gift: those still go through their
          own review, and Gift links, accounts, purchases, redemptions and onboarding keep working in both phases.
        </p>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{goingLive ? "Switch the website to Live?" : "Switch the website back to Pre-launch?"}</DialogTitle>
            <DialogDescription>{PHASES[target].summary}</DialogDescription>
          </DialogHeader>

          {goingLive && (
            <div className="flex items-start gap-2.5">
              <Checkbox id="owner-approved" checked={ownerApproved} onCheckedChange={(v) => setOwnerApproved(v === true)} data-testid="website-phase-approval" />
              <Label htmlFor="owner-approved" className="text-sm font-normal leading-snug">
                The LocalGifts owner has explicitly approved going live.
              </Label>
            </div>
          )}

          {change.isError && <p role="alert" className="text-sm text-red-600">The phase could not be changed. Nothing was switched.</p>}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={change.isPending}>Cancel</Button>
            <Button onClick={() => change.mutate()} disabled={change.isPending || (goingLive && !ownerApproved)} data-testid="website-phase-confirm">
              {change.isPending ? "Switching…" : goingLive ? "Yes, go live" : "Yes, switch back"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
