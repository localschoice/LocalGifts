"use client";

/**
 * Selected · Haarlem 30 (client, 29 Dec 2026): staff access per business. Managers ('all' access) choose, per Admin account,
 * whether it sees all 30 businesses or only the ones assigned to it. Restricted staff never see this screen.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSelectedTeam, useSetSelectedTeamMember } from "@/hooks/useSelectedHaarlem";

const ERRORS = {
  cannot_restrict_self: "You cannot restrict your own account.",
  migration_279_missing: "Staff access is not available yet: the database update has not been applied.",
};

function Member({ member, businesses }) {
  const save = useSetSelectedTeamMember();
  const [access, setAccess] = useState(member.access);
  const [slugs, setSlugs] = useState(new Set(member.slugs));
  const dirty = access !== member.access || slugs.size !== member.slugs.length || member.slugs.some((s) => !slugs.has(s));
  const toggle = (slug) => setSlugs((prev) => { const next = new Set(prev); if (next.has(slug)) next.delete(slug); else next.add(slug); return next; });
  const code = save.error?.data?.error;

  return (
    <li className="rounded-lg border border-border p-3" data-testid={`selected-team-${member.email}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-charcoal">{member.email}</p>
        <div className="flex gap-1.5" role="radiogroup" aria-label={`Access for ${member.email}`}>
          <Button size="sm" variant={access === "all" ? "default" : "outline"} onClick={() => setAccess("all")} role="radio" aria-checked={access === "all"} data-testid="selected-team-all">
            All businesses
          </Button>
          <Button size="sm" variant={access === "assigned" ? "default" : "outline"} onClick={() => setAccess("assigned")} role="radio" aria-checked={access === "assigned"} data-testid="selected-team-assigned">
            Assigned only
          </Button>
        </div>
      </div>
      {access === "assigned" && (
        <>
          <p className="mt-2 text-xs text-muted-fg"><span>Assigned</span>: {slugs.size} / {businesses.length}</p>
          <div className="mt-1 grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2">
            {businesses.map((b) => (
              <label key={b.slug} className="flex items-center gap-2 text-sm text-charcoal">
                <input type="checkbox" checked={slugs.has(b.slug)} onChange={() => toggle(b.slug)} data-testid={`selected-team-pick-${b.slug}`} />
                <span>{b.candidate_id}. {b.name}</span>
              </label>
            ))}
          </div>
        </>
      )}
      <div className="mt-2 flex items-center gap-2">
        <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate({ adminId: member.id, access, slugs: access === "assigned" ? [...slugs] : [] })} data-testid="selected-team-save">
          {save.isPending ? "Saving…" : "Save"}
        </Button>
        {save.isSuccess && !dirty && <span role="status" className="text-xs text-success">Saved</span>}
        {save.isError && <span role="alert" className="text-xs text-red-600">{ERRORS[code] ?? "Could not save. Nothing was changed."}</span>}
      </div>
    </li>
  );
}

export function TeamDialog({ businesses, onClose }) {
  const team = useSelectedTeam(true);
  const code = team.error?.data?.error;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="selected-team-dialog">
        <DialogHeader>
          <DialogTitle>Staff access</DialogTitle>
          <DialogDescription>
            Choose which businesses each team member can see and manage. Staff with assigned access only see their own businesses, links, offers and replies.
          </DialogDescription>
        </DialogHeader>
        {team.isLoading && <p className="text-sm text-muted-fg">Loading…</p>}
        {team.isError && <p role="alert" className="text-sm text-red-600">{ERRORS[code] ?? "The team could not be loaded."}</p>}
        {team.data && (
          <ul className="space-y-2">
            {team.data.team.map((m) => <Member key={m.id} member={m} businesses={businesses} />)}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
