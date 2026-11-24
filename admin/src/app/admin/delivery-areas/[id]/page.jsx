"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Pencil, Trash2, ChevronUp, ChevronDown, ListOrdered } from "lucide-react";
import {
  useDeliveryArea,
  useUpdateDeliveryArea,
  useToggleDeliveryArea,
  useDeleteDeliveryArea,
  useEligibleLocations,
  useAssignedLocations,
  useAssignLocations,
  useUpdateAssignment,
  useRemoveAssignment,
  useBulkRemoveAssignments,
  useLocationDeliveryAreas,
  useReorderLocationPriority,
} from "@/hooks/useDeliveryAreas";
import PageHeader from "@/components/admin/PageHeader";
import DeliveryAreaForm from "@/components/admin/DeliveryAreaForm";
import FormDialog from "@/components/ui/form-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";

const DeliveryAreaLocationsMap = dynamic(() => import("@/components/admin/DeliveryAreaLocationsMap"), {
  ssr: false,
  loading: () => <div className="h-80 animate-pulse rounded-md border border-border bg-surface-muted" />,
});

function matchSummary(area) {
  if (!area) return "—";
  if (area.match_type === "postcode") return `${(area.postcodes ?? []).length} postcodes`;
  return `${area.radius_min_km}–${area.radius_max_km ?? "∞"} km`;
}

// Inline-editable fee / minimum order / ETA + enabled for one assigned
// location — saves each field on blur/toggle, same "no separate save step"
// pattern the old vendor zone table used for status. Priority (this
// location's overall order across ALL its assigned areas, not just this
// one) is edited via a separate per-location dialog — see
// LocationPriorityDialog below.
function AssignmentRow({ row, onUpdate, onRemove, onOpenPriority, selected, onToggleSelect }) {
  const [draft, setDraft] = useState({
    delivery_fee: row.delivery_fee,
    minimum_order_amount: row.minimum_order_amount,
    estimated_delivery_minutes: row.estimated_delivery_minutes ?? "",
    estimated_delivery_max_minutes: row.estimated_delivery_max_minutes ?? "",
  });

  const nullableFields = ["estimated_delivery_minutes", "estimated_delivery_max_minutes"];

  const commit = (field) => {
    const value = draft[field];
    const current = nullableFields.includes(field) ? (row[field] ?? "") : row[field];
    if (String(value) === String(current)) return;
    onUpdate({ [field]: value === "" ? null : value });
  };

  return (
    <tr className="hover:bg-surface-muted/50">
      <td className="px-3 py-2.5">
        <input type="checkbox" checked={selected} onChange={onToggleSelect} className="cursor-pointer" />
      </td>
      <td className="px-3 py-2.5 font-medium text-charcoal">
        {row.location?.name ?? "—"}
        {!row.location?.active && <span className="ml-1.5 text-xs text-muted-fg">(inactive)</span>}
      </td>
      <td className="px-3 py-2.5">
        <Input
          type="number" step="0.01" min="0" className="w-24"
          value={draft.delivery_fee}
          onChange={(e) => setDraft((d) => ({ ...d, delivery_fee: e.target.value }))}
          onBlur={() => commit("delivery_fee")}
        />
      </td>
      <td className="px-3 py-2.5">
        <Input
          type="number" step="0.01" min="0" className="w-24"
          value={draft.minimum_order_amount}
          onChange={(e) => setDraft((d) => ({ ...d, minimum_order_amount: e.target.value }))}
          onBlur={() => commit("minimum_order_amount")}
        />
      </td>
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-1">
          <Input
            type="number" min="0" className="w-16" placeholder="—"
            value={draft.estimated_delivery_minutes}
            onChange={(e) => setDraft((d) => ({ ...d, estimated_delivery_minutes: e.target.value }))}
            onBlur={() => commit("estimated_delivery_minutes")}
          />
          <span className="text-muted-fg">–</span>
          <Input
            type="number" min="0" className="w-16" placeholder="—"
            value={draft.estimated_delivery_max_minutes}
            onChange={(e) => setDraft((d) => ({ ...d, estimated_delivery_max_minutes: e.target.value }))}
            onBlur={() => commit("estimated_delivery_max_minutes")}
          />
        </div>
      </td>
      <td className="px-3 py-2.5">
        <Switch checked={row.is_enabled} onCheckedChange={(v) => onUpdate({ is_enabled: v })} className="cursor-pointer" />
      </td>
      <td className="px-3 py-2.5">
        <button
          type="button"
          onClick={onOpenPriority}
          className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-fg hover:bg-surface-muted hover:text-charcoal"
          title="Order this location's overlapping delivery areas"
        >
          <ListOrdered size={12} /> #{row.priority}
        </button>
      </td>
      <td className="px-3 py-2.5 text-right">
        <button
          type="button"
          onClick={onRemove}
          className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-destructive/10 hover:text-destructive"
          title="Remove from this area"
        >
          <Trash2 size={14} />
        </button>
      </td>
    </tr>
  );
}

// A location can be assigned to several delivery areas that overlap for a
// given address — this dialog lets Admin reorder that ONE location's
// assigned areas (lowest number wins at checkout), independent of which
// area's detail page it was opened from.
function LocationPriorityDialog({ locationId, onClose }) {
  const { data: rows = [], isLoading } = useLocationDeliveryAreas(locationId);
  const reorder = useReorderLocationPriority();

  const move = (index, direction) => {
    const swapWith = index + direction;
    if (swapWith < 0 || swapWith >= rows.length) return;
    const orderedIds = rows.map((r) => r.delivery_area_id);
    [orderedIds[index], orderedIds[swapWith]] = [orderedIds[swapWith], orderedIds[index]];
    reorder.mutate({ locationId, orderedAreaIds: orderedIds });
  };

  return (
    <Dialog open={!!locationId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Delivery area priority</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-fg">
          When more than one of this location&apos;s assigned areas matches a customer&apos;s address, the one nearer
          the top wins.
        </p>
        {isLoading ? (
          <div className="flex justify-center py-6"><Loader2 size={18} className="animate-spin text-muted-fg" /></div>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {rows.map((row, index) => (
              <li key={row.delivery_area_id} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="text-sm text-charcoal">{row.delivery_area?.name ?? "—"}</span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={index === 0 || reorder.isPending}
                    onClick={() => move(index, -1)}
                    className="cursor-pointer rounded p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronUp size={14} />
                  </button>
                  <button
                    type="button"
                    disabled={index === rows.length - 1 || reorder.isPending}
                    onClick={() => move(index, 1)}
                    className="cursor-pointer rounded p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronDown size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end">
          <Button size="sm" variant="outline" className="cursor-pointer" onClick={onClose}>Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function DeliveryAreaDetailPage() {
  const { id } = useParams();
  const router = useRouter();

  const { data: area, isLoading: areaLoading } = useDeliveryArea(id);
  const updateArea = useUpdateDeliveryArea();
  const toggleArea = useToggleDeliveryArea();
  const deleteArea = useDeleteDeliveryArea();

  const { data: eligible = [], isLoading: eligibleLoading } = useEligibleLocations(id);
  const { data: assigned = [], isLoading: assignedLoading } = useAssignedLocations(id);

  const assignLocations = useAssignLocations();
  const updateAssignment = useUpdateAssignment();
  const removeAssignment = useRemoveAssignment();
  const bulkRemoveAssignments = useBulkRemoveAssignments();

  const [editOpen, setEditOpen] = useState(false);
  const [editError, setEditError] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const [selectedEligible, setSelectedEligible] = useState(new Set());
  const [selectedAssigned, setSelectedAssigned] = useState(new Set());
  const [priorityLocationId, setPriorityLocationId] = useState(null);

  const unassignedEligible = useMemo(() => eligible.filter((l) => !l.already_assigned), [eligible]);

  if (areaLoading || !area) {
    return (
      <>
        <PageHeader title="Delivery area" description="Loading…" />
        <div className="flex items-center justify-center p-16">
          <Loader2 className="animate-spin text-muted-fg" size={24} />
        </div>
      </>
    );
  }

  const handleUpdate = async (values) => {
    setEditError("");
    try {
      await updateArea.mutateAsync({ id, data: values });
      setEditOpen(false);
    } catch (err) {
      setEditError(err.data?.error ?? err.message ?? "Failed to update delivery area.");
    }
  };

  const handleDelete = async (force) => {
    setDeleteError("");
    try {
      await deleteArea.mutateAsync({ id, force });
      router.push("/admin/delivery-areas");
    } catch (err) {
      setDeleteError(err.data?.error ?? err.message ?? "Failed to delete delivery area.");
    }
  };

  const toggleEligible = (locId) => {
    setSelectedEligible((prev) => {
      const next = new Set(prev);
      next.has(locId) ? next.delete(locId) : next.add(locId);
      return next;
    });
  };

  const toggleAllEligible = () => {
    setSelectedEligible((prev) =>
      prev.size === unassignedEligible.length ? new Set() : new Set(unassignedEligible.map((l) => l.id)),
    );
  };

  const handleAssignSelected = async () => {
    if (selectedEligible.size === 0) return;
    await assignLocations.mutateAsync({ areaId: id, locationIds: [...selectedEligible] });
    setSelectedEligible(new Set());
  };

  const toggleAssigned = (locId) => {
    setSelectedAssigned((prev) => {
      const next = new Set(prev);
      next.has(locId) ? next.delete(locId) : next.add(locId);
      return next;
    });
  };

  const handleBulkRemove = async () => {
    if (selectedAssigned.size === 0) return;
    await bulkRemoveAssignments.mutateAsync({ areaId: id, locationIds: [...selectedAssigned] });
    setSelectedAssigned(new Set());
  };

  return (
    <>
      <PageHeader
        title={
          <div className="flex items-center gap-2">
            <button
              onClick={() => router.push("/admin/delivery-areas")}
              className="cursor-pointer rounded-md p-1 text-muted-fg hover:bg-surface-muted hover:text-charcoal"
            >
              <ArrowLeft size={16} />
            </button>
            {area.name}
          </div>
        }
        description="Definition, assigned locations, and per-location delivery settings."
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="cursor-pointer" onClick={() => { setEditError(""); setEditOpen(true); }}>
              <Pencil size={14} /> Edit
            </Button>
            <Button size="sm" variant="outline" className="cursor-pointer text-destructive hover:text-destructive" onClick={() => { setDeleteError(""); setDeleteOpen(true); }}>
              <Trash2 size={14} /> Delete
            </Button>
          </div>
        }
      />

      <div className="space-y-6 p-6">
        {/* Definition summary */}
        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <div>
              <span className="text-muted-fg">Center: </span>
              <span className="font-medium text-charcoal">{area.center_name}</span>
              <span className="ml-1 text-xs text-muted-fg capitalize">({area.center_source})</span>
            </div>
            <div>
              <span className="text-muted-fg">Match rule: </span>
              <Badge variant="outline" className="capitalize">{area.match_type}</Badge>
              <span className="ml-1.5 tabular-nums text-charcoal">{matchSummary(area)}</span>
            </div>
            {area.match_type === "postcode" && (area.postcodes?.length ?? 0) > 0 && (
              <div className="basis-full text-xs text-muted-fg">{area.postcodes.join(", ")}</div>
            )}
            <div className="ml-auto flex items-center gap-2">
              <span className="text-muted-fg">Active</span>
              <Switch checked={area.is_active} onCheckedChange={() => toggleArea.mutate(id)} className="cursor-pointer" />
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-fg">
            Editing this definition applies automatically to every location it&apos;s assigned to — fee, minimum order,
            and estimated delivery time stay per-location below.
          </p>

          <div className="mt-4">
            <DeliveryAreaLocationsMap area={area} assigned={assigned} eligible={eligible} />
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-fg">
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full bg-charcoal" /> Center</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full bg-gold" /> Assigned</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-blue-500" /> Eligible, not assigned</span>
          </p>
        </div>

        {/* Assigned locations */}
        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-charcoal">Assigned locations ({assigned.length})</h2>
            {selectedAssigned.size > 0 && (
              <Button size="sm" variant="outline" className="cursor-pointer text-destructive hover:text-destructive" onClick={handleBulkRemove} disabled={bulkRemoveAssignments.isPending}>
                <Trash2 size={14} /> Remove {selectedAssigned.size} selected
              </Button>
            )}
          </div>

          {assignedLoading ? (
            <div className="flex justify-center py-8"><Loader2 size={18} className="animate-spin text-muted-fg" /></div>
          ) : assigned.length === 0 ? (
            <p className="mt-3 text-sm text-muted-fg">No locations assigned yet — pick from the eligible list below.</p>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-md border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-muted text-xs text-muted-fg">
                  <tr>
                    <th className="px-3 py-2 font-medium w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={selectedAssigned.size === assigned.length}
                        onChange={() => setSelectedAssigned((prev) => (prev.size === assigned.length ? new Set() : new Set(assigned.map((r) => r.location.id))))}
                        className="cursor-pointer"
                      />
                    </th>
                    <th className="px-3 py-2 font-medium">Location</th>
                    <th className="px-3 py-2 font-medium">Fee (€)</th>
                    <th className="px-3 py-2 font-medium">Min. order (€)</th>
                    <th className="px-3 py-2 font-medium">ETA (min–max)</th>
                    <th className="px-3 py-2 font-medium">Enabled</th>
                    <th className="px-3 py-2 font-medium">Priority</th>
                    <th className="px-3 py-2 font-medium text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {assigned.map((row) => (
                    <AssignmentRow
                      key={row.id}
                      row={row}
                      selected={selectedAssigned.has(row.location.id)}
                      onToggleSelect={() => toggleAssigned(row.location.id)}
                      onOpenPriority={() => setPriorityLocationId(row.location.id)}
                      onUpdate={(data) => updateAssignment.mutate({ areaId: id, locationId: row.location.id, data })}
                      onRemove={() => removeAssignment.mutate({ areaId: id, locationId: row.location.id })}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-fg">
            When more than one assigned area matches a customer&apos;s address, the one nearer the top (lower priority
            number) wins.
          </p>
        </div>

        {/* Eligible locations */}
        <div className="rounded-lg border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-charcoal">Eligible locations</h2>
            {selectedEligible.size > 0 && (
              <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover" onClick={handleAssignSelected} disabled={assignLocations.isPending}>
                {assignLocations.isPending && <Loader2 size={13} className="animate-spin" />}
                Assign {selectedEligible.size} selected
              </Button>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-fg">
            Only locations whose own coordinates/postcode fall inside this area&apos;s definition are listed.
          </p>

          {eligibleLoading ? (
            <div className="flex justify-center py-8"><Loader2 size={18} className="animate-spin text-muted-fg" /></div>
          ) : unassignedEligible.length === 0 ? (
            <p className="mt-3 text-sm text-muted-fg">No unassigned eligible locations right now.</p>
          ) : (
            <div className="mt-3 overflow-hidden rounded-md border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-surface-muted text-xs text-muted-fg">
                  <tr>
                    <th className="px-3 py-2 font-medium w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={selectedEligible.size === unassignedEligible.length}
                        onChange={toggleAllEligible}
                        className="cursor-pointer"
                      />
                    </th>
                    <th className="px-3 py-2 font-medium">Location</th>
                    <th className="px-3 py-2 font-medium">Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {unassignedEligible.map((loc) => (
                    <tr key={loc.id} className="hover:bg-surface-muted/50">
                      <td className="px-3 py-2.5">
                        <input type="checkbox" checked={selectedEligible.has(loc.id)} onChange={() => toggleEligible(loc.id)} className="cursor-pointer" />
                      </td>
                      <td className="px-3 py-2.5 font-medium text-charcoal">{loc.name}</td>
                      <td className="px-3 py-2.5 text-muted-fg">{loc.address ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <FormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit delivery area"
        formId="delivery-area-edit-form"
        isSubmitting={updateArea.isPending}
        submitLabel="Save changes"
      >
        <DeliveryAreaForm id="delivery-area-edit-form" defaultValues={area} onSubmit={handleUpdate} error={editError} />
      </FormDialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete delivery area</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            Delete <span className="font-medium text-charcoal">&quot;{area.name}&quot;</span>?
            {assigned.length > 0 && ` It is currently assigned to ${assigned.length} location(s).`}
          </p>
          {deleteError && <p className="text-sm text-destructive">{deleteError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button
              size="sm"
              variant="destructive"
              className="cursor-pointer"
              disabled={deleteArea.isPending}
              onClick={() => handleDelete(assigned.length > 0)}
            >
              {deleteArea.isPending && <Loader2 size={13} className="animate-spin" />}
              {assigned.length > 0 ? "Delete anyway" : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {priorityLocationId && (
        <LocationPriorityDialog locationId={priorityLocationId} onClose={() => setPriorityLocationId(null)} />
      )}
    </>
  );
}
