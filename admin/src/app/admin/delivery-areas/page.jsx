"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2, MapPinned } from "lucide-react";
import { useDeliveryAreas, useCreateDeliveryArea, useToggleDeliveryArea } from "@/hooks/useDeliveryAreas";
import PageHeader from "@/components/admin/PageHeader";
import DeliveryAreaForm from "@/components/admin/DeliveryAreaForm";
import FormDialog from "@/components/ui/form-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";

function matchSummary(area) {
  if (area.match_type === "postcode") {
    const count = area.postcodes?.length ?? 0;
    return `${count} postcode${count === 1 ? "" : "s"}`;
  }
  return `${area.radius_min_km}–${area.radius_max_km ?? "∞"} km`;
}

export default function DeliveryAreasPage() {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [createError, setCreateError] = useState("");

  const { data: areas = [], isLoading } = useDeliveryAreas();
  const createArea = useCreateDeliveryArea();
  const toggleArea = useToggleDeliveryArea();

  const handleCreate = async (values) => {
    setCreateError("");
    try {
      const newArea = await createArea.mutateAsync(values);
      setDialogOpen(false);
      router.push(`/admin/delivery-areas/${newArea.id}`);
    } catch (err) {
      setCreateError(err.data?.error ?? err.message ?? "Failed to create delivery area.");
    }
  };

  return (
    <>
      <PageHeader
        title="Delivery Areas"
        description="Define delivery areas once, then assign them to one or more locations."
        actions={
          <Button
            size="sm"
            className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
            onClick={() => { setCreateError(""); setDialogOpen(true); }}
          >
            <Plus size={15} />
            Add delivery area
          </Button>
        }
      />

      <div className="p-6">
        <div className="rounded-lg border border-border bg-surface overflow-hidden">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 size={20} className="animate-spin text-muted-fg" />
            </div>
          ) : areas.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-16 text-center">
              <MapPinned size={28} className="text-muted-fg" />
              <p className="text-sm text-muted-fg">No delivery areas yet — create one to start assigning it to locations.</p>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted text-xs text-muted-fg">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Center</th>
                  <th className="px-4 py-2.5 font-medium">Match rule</th>
                  <th className="px-4 py-2.5 font-medium">Locations</th>
                  <th className="px-4 py-2.5 font-medium">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {areas.map((area) => (
                  <tr
                    key={area.id}
                    className="cursor-pointer hover:bg-surface-muted/50"
                    onClick={() => router.push(`/admin/delivery-areas/${area.id}`)}
                  >
                    <td className="px-4 py-3 font-medium text-charcoal">{area.name}</td>
                    <td className="px-4 py-3 text-charcoal">
                      {area.center_name ?? "—"}
                      <span className="ml-1.5 text-xs text-muted-fg capitalize">({area.center_source})</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="capitalize">{area.match_type}</Badge>
                      <span className="ml-2 text-charcoal tabular-nums">{matchSummary(area)}</span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-charcoal">{area.assigned_location_count}</td>
                    <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                      <Switch
                        checked={area.is_active}
                        onCheckedChange={() => toggleArea.mutate(area.id)}
                        className="cursor-pointer"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Add delivery area"
        formId="delivery-area-form"
        isSubmitting={createArea.isPending}
        submitLabel="Create area"
      >
        <DeliveryAreaForm id="delivery-area-form" onSubmit={handleCreate} error={createError} />
      </FormDialog>
    </>
  );
}
