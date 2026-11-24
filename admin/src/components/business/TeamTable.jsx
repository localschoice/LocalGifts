"use client";

import { Users, MoreVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const STATUS_STYLE = {
  active: "bg-success/10 text-success border-success/30",
  invited: "bg-gold/10 text-gold border-gold/30",
  removed: "bg-surface-muted text-muted-fg border-border",
};

const ROLE_LABEL = {
  owner: "Owner",
  manager: "Manager",
  staff: "Staff",
};

function StatusBadge({ status }) {
  const style = STATUS_STYLE[status] ?? "bg-surface-muted text-muted-fg border-border";
  return (
    <span className={`inline-flex w-fit items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${style}`}>
      {status}
    </span>
  );
}

const GRID_COLS = "grid-cols-[minmax(0,1fr)_120px_minmax(0,1.4fr)_100px_40px]";

export default function TeamTable({ members, isLoading, onChangeRole, onResendInvite, onRemove }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <div className={`grid ${GRID_COLS} min-w-190 items-center gap-3 border-b border-border px-5 py-3 text-xs font-medium tracking-wider text-muted-fg uppercase`}>
        <span>Member</span>
        <span>Base role</span>
        <span>Permission templates</span>
        <span>Status</span>
        <span />
      </div>

      <div className="min-w-190 divide-y divide-border">
        {isLoading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className={`grid ${GRID_COLS} items-center gap-3 px-5 py-3.5`}>
              {Array.from({ length: 5 }).map((__, j) => (
                <div key={j} className="h-3.5 w-full animate-pulse rounded bg-surface-muted" />
              ))}
            </div>
          ))
        ) : members.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-5 py-16 text-center text-sm text-muted-fg">
            <Users size={32} className="opacity-30" />
            <p>No team members yet.</p>
          </div>
        ) : (
          members.map((member) => (
            <div key={member.id} className={`grid ${GRID_COLS} items-center gap-3 px-5 py-3.5`}>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-charcoal">{member.name}</p>
                <p className="truncate text-xs text-muted-fg">{member.email}</p>
              </div>
              <span className="text-sm text-charcoal">{ROLE_LABEL[member.base_role] ?? member.base_role}</span>
              <span className="truncate text-sm text-muted-fg">{member.permission_summary}</span>
              <StatusBadge status={member.status} />
              <div className="flex justify-end">
                {member.editable && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" className="cursor-pointer">
                        <MoreVertical size={15} />
                        <span className="sr-only">Actions</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      <DropdownMenuItem onSelect={() => onChangeRole(member)}>
                        Change role
                      </DropdownMenuItem>
                      {member.status === "invited" && (
                        <DropdownMenuItem onSelect={() => onResendInvite(member)}>
                          Resend invite
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem variant="destructive" onSelect={() => onRemove(member)}>
                        Remove
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
