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
import { Globe, Rocket, Store, Undo2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { comingSoonBusinessButtonService, websitePhaseService } from "@/services/websitePhaseService";
import { SiteContactCard } from "@/components/admin/siteContent/SiteContactCard";

const QUERY_KEY = ["website-phase"];
const BUTTON_KEY = ["coming-soon-business-button"];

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

        <ComingSoonBusinessButtonCard />

        <SiteContactCard />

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

/**
 * Client, 28 Dec 2026: "Show the business button" on the Coming Soon page. One switch for the Dutch "Voor ondernemers" and the English
 * "For businesses" button, off by default. Off hides the button and closes its gap; the Business page itself stays reachable at /business.
 */
function ComingSoonBusinessButtonCard() {
  const qc = useQueryClient();
  const { data, isLoading, isError } = useQuery({ queryKey: BUTTON_KEY, queryFn: comingSoonBusinessButtonService.get });
  const [saved, setSaved] = useState(false);
  const change = useMutation({
    mutationFn: (show) => comingSoonBusinessButtonService.set(show),
    onSuccess: (result) => { qc.setQueryData(BUTTON_KEY, result); setSaved(true); },
  });
  const show = data?.show === true;

  return (
    <section className="rounded-lg border border-border bg-surface p-5" data-testid="cs-business-button-card">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
          <Store className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="cs-business-button" className="text-base font-semibold text-charcoal">Show the business button</Label>
            <Switch
              id="cs-business-button"
              checked={show}
              disabled={isLoading || isError || change.isPending}
              onCheckedChange={(v) => { setSaved(false); change.mutate(v === true); }}
              data-testid="cs-business-button-switch"
            />
          </div>
          <p className="mt-1 text-sm text-muted-fg">
            Coming Soon page, Dutch and English: the &ldquo;Voor ondernemers&rdquo; / &ldquo;For businesses&rdquo; button below the sign-up
            button. Off by default. The Business page stays reachable at business.localgifts.nl/business either way.
          </p>
          <p className="mt-2 text-sm text-charcoal" data-testid="cs-business-button-state">{show ? "Shown on the Coming Soon page." : "Hidden on the Coming Soon page."}</p>
          {data?.updated_at && <p className="mt-1 text-xs text-muted-fg">Last changed {fmt(data.updated_at)}{data.updated_by ? ` by ${data.updated_by}` : ""}</p>}
          {isError && <p role="alert" className="mt-2 text-sm text-red-600">The setting could not be loaded, so the switch is unavailable.</p>}
          {change.isError && <p role="alert" className="mt-2 text-sm text-red-600">The setting could not be saved. Nothing was changed.</p>}
          {saved && !change.isPending && <p role="status" className="mt-2 text-sm text-charcoal" data-testid="cs-business-button-saved">Saved. Visitors see it within a minute.</p>}
        </div>
      </div>
    </section>
  );
}
