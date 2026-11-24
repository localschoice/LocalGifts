"use client";

import { useMemo, useState } from "react";
import { Plus, Pencil, Trash2, Loader2, Search, Settings2 } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import {
  useOffers,
  useOfferCategories,
  useOfferMainCategories,
  useCreateOffer,
  useUpdateOffer,
  useToggleOfferActive,
  useToggleOfferAvailability,
  useDeleteOffer,
} from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import FormDialog from "@/components/ui/form-dialog";
import OfferForm from "@/components/business/OfferForm";
import OfferCategoriesDialog from "@/components/business/OfferCategoriesDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const FILTERS = [
  { value: "all", label: "All Offers" },
  { value: "orderable", label: "Orderable" },
  { value: "public", label: "Public only" },
  { value: "unavailable", label: "Unavailable" },
  { value: "archived", label: "Archived" },
];

function profileStatus(offer) {
  if (!offer.active) return { label: "ARCHIVED", className: "border-border bg-surface-muted text-muted-fg" };
  if (offer.orderable) return { label: "ACTIVE", className: "border-green-200 bg-green-50 text-green-600" };
  return { label: "PUBLIC ONLY", className: "border-border bg-surface-muted text-charcoal" };
}

function orderChannelsLabel(offer) {
  if (!offer.orderable) return "Not orderable";
  const channels = [];
  if (offer.pickup_available) channels.push("Pickup");
  if (offer.delivery_available) channels.push("Delivery");
  if (offer.dine_in_available) channels.push("Dine-in");
  return channels.length ? channels.join(" + ") : "No channel set";
}

function subtitle(offer) {
  const parts = [offer.main_category?.name ?? "Uncategorized"];
  if (offer.duration_minutes) parts.push(`${offer.duration_minutes} min`);
  else if (offer.option_groups?.length) parts.push("Options");
  return parts.join(" · ");
}

function formatPrice(price) {
  return `€ ${Number(price ?? 0).toFixed(2).replace(".", ",")}`;
}

export default function BusinessMenuServicesPage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);

  const { data: offers = [], isLoading } = useOffers(selectedLocationId);
  const { data: categories = [] } = useOfferCategories(selectedLocationId);
  const { data: mainCategories = [] } = useOfferMainCategories();

  const createOffer = useCreateOffer();
  const updateOffer = useUpdateOffer();
  const toggleActive = useToggleOfferActive();
  const toggleAvailability = useToggleOfferAvailability();
  const deleteOffer = useDeleteOffer();

  const [locale, setLocale] = useState("en");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [formDialog, setFormDialog] = useState(null); // null | "create" | { offer }
  const [formError, setFormError] = useState("");
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);

  const filteredOffers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return offers.filter((o) => {
      if (filter === "all" && !o.active) return false;
      if (filter === "orderable" && !(o.active && o.orderable)) return false;
      if (filter === "public" && !(o.active && !o.orderable)) return false;
      if (filter === "unavailable" && !(o.active && !o.is_available)) return false;
      if (filter === "archived" && o.active) return false;
      if (q && !`${o.name_en} ${o.name_nl}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [offers, filter, search]);

  const handleCreate = async (values) => {
    setFormError("");
    try {
      const created = await createOffer.mutateAsync({ locationId: selectedLocationId, data: values });
      // Stay open in edit mode on the new offer — its id is required before a
      // photo can be uploaded (see OfferForm's Media tab), so this lets the
      // partner add one right away instead of having to reopen the dialog.
      setFormDialog({ offer: created });
    } catch (err) {
      setFormError(err.data?.errors ? Object.values(err.data.errors).join(" ") : err.message ?? "Failed to create offer.");
    }
  };

  const handleUpdate = async (values) => {
    setFormError("");
    try {
      await updateOffer.mutateAsync({ locationId: selectedLocationId, offerId: formDialog.offer.id, data: values });
      setFormDialog(null);
    } catch (err) {
      setFormError(err.data?.errors ? Object.values(err.data.errors).join(" ") : err.message ?? "Failed to update offer.");
    }
  };

  const handleDelete = async (offerId) => {
    await deleteOffer.mutateAsync({ locationId: selectedLocationId, offerId });
    setDeleteConfirmId(null);
  };

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Menu & Services" description="Shared Offer catalogue" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to manage its offers.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Menu & Services"
        description="Shared Offer catalogue"
        actions={
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={() => setLocale((l) => (l === "en" ? "nl" : "en"))}
          >
            {locale.toUpperCase()} / {locale === "en" ? "NL" : "EN"}
          </Button>
        }
      />

      <div className="p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-charcoal">Offers</h2>
            <p className="mt-0.5 text-sm text-muted-fg">
              One shared model for menu items, retail, services, treatments and experiences.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="outline" size="sm" className="cursor-pointer" onClick={() => setCategoriesOpen(true)}>
              <Settings2 size={14} /> Manage categories
            </Button>
            <Button
              size="sm"
              className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
              onClick={() => { setFormError(""); setFormDialog("create"); }}
            >
              <Plus size={14} /> Add Offer
            </Button>
          </div>
        </div>

        <Tabs value={filter} onValueChange={setFilter}>
          <TabsList variant="line">
            {FILTERS.map((f) => (
              <TabsTrigger key={f.value} value={f.value} className="cursor-pointer">
                {f.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="mt-4 mb-3 flex items-center gap-3">
          <div className="relative max-w-xs flex-1">
            <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-fg" />
            <Input
              placeholder="Search offers…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center p-16">
            <Loader2 className="animate-spin text-muted-fg" size={24} />
          </div>
        ) : filteredOffers.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-12 text-center">
            <p className="text-sm text-muted-fg">No offers match this view.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted text-xs text-muted-fg">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Offer</th>
                  <th className="px-4 py-2.5 font-medium">Price</th>
                  <th className="px-4 py-2.5 font-medium">Profile status</th>
                  <th className="px-4 py-2.5 font-medium">Order channels</th>
                  <th className="px-4 py-2.5 font-medium">Live availability</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredOffers.map((offer) => {
                  const status = profileStatus(offer);
                  return (
                    <tr key={offer.id} className="hover:bg-surface-muted/50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-charcoal">{locale === "en" ? offer.name_en : offer.name_nl}</p>
                        <p className="text-xs text-muted-fg">{subtitle(offer)}</p>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-charcoal">{formatPrice(offer.price)}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${status.className}`}>
                          {status.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-charcoal">{orderChannelsLabel(offer)}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={toggleAvailability.isPending}
                          onClick={() => toggleAvailability.mutate({ locationId: selectedLocationId, offerId: offer.id })}
                          className={`cursor-pointer rounded-full border px-2 py-0.5 text-xs font-medium transition-colors ${
                            offer.is_available
                              ? "border-green-200 bg-green-50 text-green-600 hover:bg-green-100"
                              : "border-red-200 bg-red-50 text-red-600 hover:bg-red-100"
                          }`}
                        >
                          {offer.is_available ? "AVAILABLE" : "UNAVAILABLE"}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => { setFormError(""); setFormDialog({ offer }); }}
                            className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-surface-muted hover:text-charcoal"
                          >
                            <Pencil size={14} />
                          </button>
                          {deleteConfirmId === offer.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDelete(offer.id)}
                                className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-destructive hover:bg-destructive/10"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(null)}
                                className="cursor-pointer rounded-md px-2 py-1 text-xs text-muted-fg hover:bg-surface-muted"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(offer.id)}
                              className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 rounded-lg border border-gold/30 bg-gold/5 p-4">
          <p className="text-xs text-muted-fg">
            <span className="font-semibold text-charcoal">Shared-data rule: </span>
            Price, name, options and allergens have one source. Order settings add channel, preparation and live
            availability fields; they do not create a second Menu.
          </p>
        </div>
      </div>

      <FormDialog
        open={!!formDialog}
        onOpenChange={(v) => !v && setFormDialog(null)}
        title={formDialog === "create" ? "Add Offer" : "Edit Offer"}
        formId="offer-form"
        size="lg"
        isSubmitting={createOffer.isPending || updateOffer.isPending}
        submitLabel={formDialog === "create" ? "Add Offer" : "Save Offer"}
      >
        {formDialog && (
          <OfferForm
            id="offer-form"
            locationId={selectedLocationId}
            defaultValues={formDialog === "create" ? undefined : formDialog.offer}
            categories={categories}
            mainCategories={mainCategories}
            onSubmit={formDialog === "create" ? handleCreate : handleUpdate}
            error={formError}
          />
        )}
      </FormDialog>

      <OfferCategoriesDialog open={categoriesOpen} onOpenChange={setCategoriesOpen} locationId={selectedLocationId} />
    </>
  );
}
