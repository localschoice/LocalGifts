"use client";

import { useState } from "react";
import { Plus, Loader2 } from "lucide-react";
import {
  useTeam,
  useInviteTeamMember,
  useResendTeamInvite,
  useUpdateTeamMember,
  useRemoveTeamMember,
} from "@/hooks/useBusiness";
import TeamTable from "@/components/business/TeamTable";
import InviteMemberDialog from "@/components/business/InviteMemberDialog";
import PermissionTemplatesPanel from "@/components/business/PermissionTemplatesPanel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

export default function BusinessTeamPage() {
  const { data: members = [], isLoading } = useTeam();

  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [formError, setFormError] = useState("");
  const [removeTarget, setRemoveTarget] = useState(null);

  const inviteMember = useInviteTeamMember();
  const resendInvite = useResendTeamInvite();
  const updateMember = useUpdateTeamMember();
  const removeMember = useRemoveTeamMember();

  const openInvite = () => {
    setEditingMember(null);
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = (member) => {
    setEditingMember(member);
    setFormError("");
    setFormOpen(true);
  };

  const handleSubmit = async (values) => {
    setFormError("");
    try {
      if (editingMember) {
        await updateMember.mutateAsync({
          memberId: editingMember.id,
          data: { base_role: values.base_role, permission_templates: values.permission_templates },
        });
      } else {
        await inviteMember.mutateAsync(values);
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err.message ?? "Something went wrong. Please try again.");
    }
  };

  const handleRemoveConfirm = async () => {
    if (!removeTarget) return;
    await removeMember.mutateAsync(removeTarget.id);
    setRemoveTarget(null);
  };

  return (
    <div className="p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-charcoal">Team & Access</h1>
          <p className="text-sm text-muted-fg">One role model with granular permissions</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={openInvite}>
              <Plus size={14} /> Invite member
            </Button>
          </div>

          <TeamTable
            members={members}
            isLoading={isLoading}
            onChangeRole={openEdit}
            onResendInvite={(member) => resendInvite.mutate(member.id)}
            onRemove={setRemoveTarget}
          />
        </div>

        <PermissionTemplatesPanel />
      </div>

      <InviteMemberDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        member={editingMember}
        onSubmit={handleSubmit}
        isSubmitting={inviteMember.isPending || updateMember.isPending}
        error={formError}
      />

      <Dialog open={!!removeTarget} onOpenChange={(v) => { if (!removeMember.isPending) setRemoveTarget(v ? removeTarget : null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogTitle>Remove {removeTarget?.name}?</DialogTitle>
          <DialogDescription>
            They&apos;ll immediately lose access to Business OS. You can re-invite the same email later.
          </DialogDescription>
          <DialogFooter>
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setRemoveTarget(null)} disabled={removeMember.isPending}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="cursor-pointer"
              onClick={handleRemoveConfirm}
              disabled={removeMember.isPending}
            >
              {removeMember.isPending ? <><Loader2 size={13} className="animate-spin" /> Removing…</> : "Remove"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
