"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocations, useCreateLocation, useToggleLocation } from "@/hooks/useLocations";
import PageHeader from "@/components/admin/PageHeader";
import LocationForm from "@/components/forms/LocationForm";
import FormDialog from "@/components/ui/form-dialog";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import GiveBusinessesList from "@/components/admin/GiveBusinessesList";

// Direct user request — this page used to be built entirely for
// LocalChoice (deals, a plain active toggle, no search/pagination), even
// though the SAME `/admin/locations` nav item is also where a LocalGifts
// business's location lives (there is no `locations`-level product
// column — both products share this table, see
// adminGive.business.service.js:getLgLocationIds's own doc comment for the
// real signal used instead). This toggle switches the whole page between
// the original, unchanged LocalChoice view and a real LocalGifts view
// (`GiveBusinessesList`, the same component/data Give Admin's own
// Businesses directory already uses — not a second implementation).
const PRODUCT_TABS = [
  { value: "lc", label: "Locals Choice" },
  { value: "lg", label: "LocalGifts" },
];

// Direct user report (2026-10-05) — classic /admin now defaults to
// LC-only with no toggle, same reasoning as payouts/page.jsx's own
// comment — /lg-admin's wrapper still overrides this with
// `lockProduct="lg"`.
export default function LocationsPage({ lockProduct = "lc", basePath = "/admin/locations" } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const product = lockProduct ?? (searchParams.get("product") === "lg" ? "lg" : "lc");

  function setProduct(next) {
    const qs = next === "lg" ? "?product=lg" : "";
    router.replace(`${basePath}${qs}`);
  }

  const [statusFilter, setStatusFilter] = useState("all");
  const [dialogOpen, setDialogOpen]     = useState(false);
  const [createError, setCreateError]   = useState("");

  const params = {
    ...(statusFilter !== "all" && { status: statusFilter }),
  };

  const { data: locations, isLoading } = useLocations(params, { enabled: product === "lc" });
  const createLocation = useCreateLocation();
  const toggleLocation = useToggleLocation();

  const list = Array.isArray(locations) ? locations : [];

  const handleCreate = async (values) => {
    setCreateError("");
    try {
      const newLocation = await createLocation.mutateAsync(values);
      setDialogOpen(false);
      router.push(`${basePath}/${newLocation.id}`);
    } catch (err) {
      setCreateError(err.data?.error ?? err.message ?? "Failed to create location.");
    }
  };

  const productToggle = lockProduct ? null : (
    <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
      {PRODUCT_TABS.map((tab) => (
        <button
          key={tab.value}
          type="button"
          onClick={() => setProduct(tab.value)}
          className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            product === tab.value ? "bg-gold text-black" : "text-muted-fg hover:text-charcoal"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );

  if (product === "lg") {
    return (
      <>
        <PageHeader
          title="Locations"
          description="LocalGifts businesses — venues that sell or run Gifts."
          actions={productToggle}
        />
        <div className="p-6">
          <GiveBusinessesList rowHref={(id) => `${basePath}/${id}?product=lg`} />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Locations"
        description="Manage venues, their deals, and images."
        actions={
          <div className="flex items-center gap-2">
            {productToggle}
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-32 cursor-pointer"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
            <Button size="sm" className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
              onClick={() => { setCreateError(""); setDialogOpen(true); }}>
              <Plus size={15} /> Add location
            </Button>
          </div>
        }
      />

      <div className="p-6">
        <div className="rounded-lg border border-border bg-surface">
          <div className="grid grid-cols-[1fr_auto_auto_auto_auto] items-center gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-fg">
            <span>Location</span>
            <span className="hidden sm:block">Category</span>
            <span className="hidden sm:block">Deals</span>
            <span className="hidden sm:block"></span>
            <span>Active</span>
          </div>

          <div className="divide-y divide-border">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto_auto_auto] items-center gap-4 px-5 py-4">
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-36 animate-pulse rounded bg-surface-muted" />
                    <div className="h-3 w-24 animate-pulse rounded bg-surface-muted" />
                  </div>
                  <div className="hidden h-3.5 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-7 w-20 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="hidden h-3.5 w-10 animate-pulse rounded bg-surface-muted sm:block" />
                  <div className="h-5 w-9 animate-pulse rounded-full bg-surface-muted" />
                </div>
              ))
            ) : list.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted-fg">No locations found.</p>
            ) : (
              list.map((loc) => (
                <div key={loc.id} className="grid grid-cols-[1fr_auto_auto_auto_auto] items-center gap-4 px-5 py-4">
                  <button
                    onClick={() => router.push(`${basePath}/${loc.id}`)}
                    className="min-w-0 text-left cursor-pointer"
                  >
                    <p className="truncate text-sm font-medium text-charcoal hover:text-gold transition-colors">{loc.name}</p>
                    <p className="truncate text-xs text-muted-fg">{loc.address}, {loc.city}</p>
                  </button>

                  <span className="hidden text-xs text-muted-fg sm:block">{loc.category}</span>

                  <Button
                    size="sm"
                    variant="outline"
                    className="hidden sm:flex cursor-pointer text-xs"
                    onClick={() => router.push(`${basePath}/${loc.id}?tab=deals`)}
                  >
                    <Plus size={13} /> Add Deal
                  </Button>

                  <Switch
                    checked={loc.active}
                    onCheckedChange={() => toggleLocation.mutate(loc.id)}
                    disabled={toggleLocation.isPending && toggleLocation.variables === loc.id}
                    size="sm"
                    className="cursor-pointer"
                  />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Add location"
        formId="create-location-form"
        isSubmitting={createLocation.isPending}
        submitLabel="Create location"
      >
        <LocationForm
          id="create-location-form"
          onSubmit={handleCreate}
          error={createError}
        />
      </FormDialog>
    </>
  );
}
