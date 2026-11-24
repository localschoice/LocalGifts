"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Activity, Clock, Gauge, MapPinned, Loader2 } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useFulfilment, useUpdateFulfilment, useUpdateZoneMinimumOrder, useUpdateZoneFreeDelivery } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import StatCard from "@/components/admin/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const DeliveryZonesMap = dynamic(() => import("@/components/business/DeliveryZonesMap"), {
  ssr: false,
  loading: () => <div className="h-72 animate-pulse rounded-md border border-border bg-surface-muted" />,
});

const HORIZON_OPTIONS = [
  { value: 1, label: "Today only" },
  { value: 3, label: "Up to 3 days" },
  { value: 7, label: "Up to 7 days" },
  { value: 14, label: "Up to 14 days" },
];

// Local edit buffer for the numeric/select settings, initialized once from
// server data at mount (lazy useState, no effect needed) and reset by
// remounting via `key={locationId}` in the parent when the location changes.
// Minimum order is no longer set here — it's per assigned delivery area,
// see the zones table below.
function CapacityPanel({ data, onSave, isSaving }) {
  const [draft, setDraft] = useState(() => ({
    fulfilment_capacity_per_slot: data.fulfilment_capacity_per_slot,
    fulfilment_schedule_horizon_days: data.fulfilment_schedule_horizon_days,
  }));

  const dirty =
    Number(draft.fulfilment_capacity_per_slot) !== Number(data.fulfilment_capacity_per_slot) ||
    Number(draft.fulfilment_schedule_horizon_days) !== Number(data.fulfilment_schedule_horizon_days);

  const togglePickup = (checked) => onSave({ pickup_available: checked });
  const toggleDelivery = (checked) => onSave({ delivery_available: checked });

  const saveDraft = () => {
    onSave({
      fulfilment_capacity_per_slot: Number(draft.fulfilment_capacity_per_slot),
      fulfilment_schedule_horizon_days: Number(draft.fulfilment_schedule_horizon_days),
    });
  };

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <h2 className="text-base font-semibold text-charcoal">Pickup and capacity</h2>

      <div className="mt-4 flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-charcoal">Pickup</p>
          <p className="text-xs text-muted-fg">Accept new Pickup orders</p>
        </div>
        <Switch checked={data.pickup_available} onCheckedChange={togglePickup} disabled={isSaving} />
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
        <div>
          <p className="text-sm font-medium text-charcoal">Delivery</p>
          <p className="text-xs text-muted-fg">Delivered by the Location</p>
        </div>
        <Switch checked={data.delivery_available} onCheckedChange={toggleDelivery} disabled={isSaving} />
      </div>

      <div className="mt-5 space-y-1.5 border-t border-border pt-4">
        <Label>Orders per {data.fulfilment_slot_interval_minutes} min</Label>
        <Input
          type="number"
          min="1"
          value={draft.fulfilment_capacity_per_slot}
          onChange={(e) => setDraft((d) => ({ ...d, fulfilment_capacity_per_slot: e.target.value }))}
        />
      </div>

      <div className="mt-4 space-y-1.5">
        <Label>Scheduled ordering horizon</Label>
        <Select
          value={String(draft.fulfilment_schedule_horizon_days)}
          onValueChange={(v) => setDraft((d) => ({ ...d, fulfilment_schedule_horizon_days: v }))}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {HORIZON_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={String(o.value)}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <p className="mt-2 text-xs text-muted-fg">
        Enforced live: a slot stops accepting new orders once this many customers have it selected in their cart —
        combined across Pickup and Delivery.
      </p>

      <div className="mt-4 flex justify-end">
        <Button
          size="sm"
          disabled={!dirty || isSaving}
          onClick={saveDraft}
          className="cursor-pointer bg-gold text-black hover:bg-gold-hover disabled:opacity-50"
        >
          {isSaving ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : "Save changes"}
        </Button>
      </div>
    </div>
  );
}

// Dine-in ("On Location") settings — slots are generated from the
// location's existing opening hours (same mechanism as CapacityPanel's
// pickup/delivery slots), so there's no separate day/time editor here,
// just the cadence/prep/capacity config layered on top. Which menu items
// are dine-in eligible is set per-offer in Menu & Services (OfferForm's
// "Order channels" panel) — this only shows a read-only count/link.
function DineInPanel({ data, onSave, isSaving }) {
  const [draft, setDraft] = useState(() => ({
    dine_in_slot_interval_minutes: data.dine_in_slot_interval_minutes,
    dine_in_max_guests_per_slot: data.dine_in_max_guests_per_slot ?? "",
    dine_in_prep_minutes: data.dine_in_prep_minutes,
  }));

  // "" (blank) and 0 both mean "no limit set" here — a literal 0 would
  // otherwise block every dine-in slot outright, which is never what a
  // partner actually wants (that's what the Dine-in switch itself is for).
  const draftMaxGuests =
    draft.dine_in_max_guests_per_slot === "" || Number(draft.dine_in_max_guests_per_slot) <= 0
      ? null
      : Number(draft.dine_in_max_guests_per_slot);
  const dirty =
    Number(draft.dine_in_slot_interval_minutes) !== Number(data.dine_in_slot_interval_minutes) ||
    draftMaxGuests !== (data.dine_in_max_guests_per_slot ?? null) ||
    Number(draft.dine_in_prep_minutes) !== Number(data.dine_in_prep_minutes);

  const toggleDineIn = (checked) => onSave({ dine_in_available: checked });
  const toggleAutoAccept = (checked) => onSave({ dine_in_auto_accept_enabled: checked });
  const toggleTableNumbers = (checked) => onSave({ dine_in_table_numbers_enabled: checked });

  const saveDraft = () => {
    onSave({
      dine_in_slot_interval_minutes: Number(draft.dine_in_slot_interval_minutes),
      dine_in_max_guests_per_slot: draftMaxGuests,
      dine_in_prep_minutes: Number(draft.dine_in_prep_minutes),
    });
  };

  const dineInOfferCount = data.stats.dine_in_offer_count ?? 0;

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <h2 className="text-base font-semibold text-charcoal">Dine-in (On Location)</h2>

      <div className="mt-4 flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-charcoal">Dine-in</p>
          <p className="text-xs text-muted-fg">Accept new On Location orders</p>
        </div>
        <Switch checked={data.dine_in_available} onCheckedChange={toggleDineIn} disabled={isSaving} />
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
        <div>
          <p className="text-sm font-medium text-charcoal">Auto-accept</p>
          <p className="text-xs text-muted-fg">Skip manual confirmation for dine-in orders</p>
        </div>
        <Switch checked={data.dine_in_auto_accept_enabled} onCheckedChange={toggleAutoAccept} disabled={isSaving} />
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
        <div>
          <p className="text-sm font-medium text-charcoal">Table numbers</p>
          <p className="text-xs text-muted-fg">Let staff note a table when accepting an order</p>
        </div>
        <Switch checked={data.dine_in_table_numbers_enabled} onCheckedChange={toggleTableNumbers} disabled={isSaving} />
      </div>

      <div className="mt-5 space-y-1.5 border-t border-border pt-4">
        <Label>Slot interval (min)</Label>
        <Input
          type="number"
          min="5"
          step="5"
          value={draft.dine_in_slot_interval_minutes}
          onChange={(e) => setDraft((d) => ({ ...d, dine_in_slot_interval_minutes: e.target.value }))}
        />
      </div>

      <div className="mt-4 space-y-1.5">
        <Label>Max guests per slot</Label>
        <Input
          type="number"
          min="1"
          placeholder="Unlimited"
          value={draft.dine_in_max_guests_per_slot}
          onChange={(e) => setDraft((d) => ({ ...d, dine_in_max_guests_per_slot: e.target.value }))}
        />
        <p className="text-xs text-muted-fg">Leave blank for unlimited seating — 0 blocks every dine-in slot.</p>
      </div>

      <div className="mt-4 space-y-1.5">
        <Label>Preparation time (min)</Label>
        <Input
          type="number"
          min="0"
          value={draft.dine_in_prep_minutes}
          onChange={(e) => setDraft((d) => ({ ...d, dine_in_prep_minutes: e.target.value }))}
        />
      </div>

      <p className="mt-3 text-xs text-muted-fg">
        {dineInOfferCount} item{dineInOfferCount === 1 ? "" : "s"} available for dine-in —{" "}
        <Link href="/business/menu-services" className="text-gold underline underline-offset-2">
          manage in Menu &amp; Services
        </Link>
        .
      </p>

      <div className="mt-4 flex justify-end">
        <Button
          size="sm"
          disabled={!dirty || isSaving}
          onClick={saveDraft}
          className="cursor-pointer bg-gold text-black hover:bg-gold-hover disabled:opacity-50"
        >
          {isSaving ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : "Save changes"}
        </Button>
      </div>
    </div>
  );
}

function StatusPill({ status }) {
  const isActive = status === "active";
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
        isActive ? "border-green-200 bg-green-50 text-green-600" : "border-border bg-surface-muted text-muted-fg"
      }`}
    >
      {isActive ? "ACTIVE" : "PAUSED"}
    </span>
  );
}

// Minimum order is the one field a partner can still tune per assigned
// zone — everything else (name/radius-or-postcodes/fee/ETA/enabled) is
// Admin-owned, see Admin → Delivery Areas.
function MinimumOrderCell({ zone, locationId, onSave, isSaving }) {
  const [value, setValue] = useState(zone.minimum_order_amount);

  const commit = () => {
    if (Number(value) === Number(zone.minimum_order_amount)) return;
    onSave({ locationId, zoneId: zone.delivery_area_id, minimumOrderAmount: Number(value) });
  };

  return (
    <Input
      type="number"
      step="0.01"
      min="0"
      className="w-24"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      disabled={isSaving}
    />
  );
}

// Free delivery — a partner-set €-threshold above which delivery_fee drops
// to €0 for this zone. `enabled` and the threshold value are independent
// (same shape as MinimumOrderCell's commit-on-blur for the number, plus a
// Switch) — the backend rejects turning it on without a threshold set, so
// the Switch stays disabled here until one exists locally or on the server.
function FreeDeliveryCell({ zone, locationId, onSave, isSaving }) {
  const [threshold, setThreshold] = useState(zone.free_delivery_threshold ?? "");

  const commitThreshold = () => {
    if (threshold === "" || Number(threshold) === Number(zone.free_delivery_threshold ?? NaN)) return;
    onSave({ locationId, zoneId: zone.delivery_area_id, enabled: zone.free_delivery_enabled, threshold: Number(threshold) });
  };

  const toggleEnabled = (checked) => {
    onSave({
      locationId,
      zoneId: zone.delivery_area_id,
      enabled: checked,
      threshold: threshold !== "" ? Number(threshold) : zone.free_delivery_threshold,
    });
  };

  return (
    <div className="flex items-center gap-2">
      <Switch
        checked={zone.free_delivery_enabled}
        onCheckedChange={toggleEnabled}
        disabled={isSaving || (threshold === "" && zone.free_delivery_threshold == null)}
      />
      <Input
        type="number"
        step="0.01"
        min="0"
        placeholder="€ threshold"
        className="w-28"
        value={threshold}
        onChange={(e) => setThreshold(e.target.value)}
        onBlur={commitThreshold}
        disabled={isSaving}
      />
    </div>
  );
}

export default function BusinessAvailabilityPage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data, isLoading } = useFulfilment(selectedLocationId);

  const updateFulfilment = useUpdateFulfilment();
  const updateZoneMinimumOrder = useUpdateZoneMinimumOrder();
  const updateZoneFreeDelivery = useUpdateZoneFreeDelivery();

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Availability & Fulfilment" description="Capacity, Pickup, Delivery and time slots" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to manage its availability.</p>
      </>
    );
  }

  if (isLoading || !data) {
    return (
      <>
        <PageHeader title="Availability & Fulfilment" description="Capacity, Pickup, Delivery and time slots" />
        <div className="flex items-center justify-center p-16">
          <Loader2 className="animate-spin text-muted-fg" size={24} />
        </div>
      </>
    );
  }

  const hasCoordinates = !!(data.coordinates?.lat && data.coordinates?.lng);

  const CHANNEL_LABELS = { pickup: "Pickup", delivery: "Delivery", dine_in: "Dine-in" };
  const channelsLabel = data.stats.channels.length
    ? data.stats.channels.map((c) => CHANNEL_LABELS[c] ?? c).join(" + ")
    : "No channel enabled";

  return (
    <>
      <PageHeader title="Availability & Fulfilment" description="Capacity, Pickup, Delivery and time slots" />

      <div className="space-y-4 p-6">
        {/* Stat tiles */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Order status"
            value={data.stats.order_status === "open" ? "Open" : "Closed"}
            icon={Activity}
            accent={data.stats.order_status === "open" ? "green" : undefined}
            sub={channelsLabel}
          />
          <StatCard
            label="Current capacity"
            value={data.stats.capacity.percent != null ? `${data.stats.capacity.percent}%` : "—"}
            icon={Gauge}
            accent={data.stats.capacity.percent != null && data.stats.capacity.percent < 100 ? "green" : undefined}
            sub={`${data.stats.capacity.current}/${data.stats.capacity.limit} this slot`}
          />
          <StatCard
            label="ASAP estimate"
            value={data.stats.asap_estimate_minutes != null ? `${data.stats.asap_estimate_minutes} min` : "Fully booked"}
            icon={Clock}
            sub="Customer-facing"
          />
          <StatCard
            label="Delivery zones"
            value={data.stats.zone_count}
            icon={MapPinned}
            sub={`${data.stats.active_zone_count} active`}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <CapacityPanel
            key={selectedLocationId}
            data={data}
            isSaving={updateFulfilment.isPending}
            onSave={(fields) => updateFulfilment.mutate({ locationId: selectedLocationId, data: fields })}
          />

          {/* Delivery zones — read-only, assigned by Admin under Delivery Areas */}
          <div className="rounded-lg border border-border bg-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-charcoal">Delivery zones</h2>
              <span className="text-xs text-muted-fg">Managed by Admin</span>
            </div>

            {data.zones.length === 0 ? (
              <p className="mt-3 text-sm text-muted-fg">
                No delivery areas assigned to this location yet — ask Admin to assign one under Delivery Areas.
              </p>
            ) : (
              <>
                {hasCoordinates && (
                  <div className="mt-3">
                    <DeliveryZonesMap locationCenter={data.coordinates} zones={data.zones} />
                  </div>
                )}

                <div className="mt-3 overflow-x-auto rounded-md border border-border">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-surface-muted text-xs text-muted-fg">
                      <tr>
                        <th className="px-3 py-2 font-medium">Zone</th>
                        <th className="px-3 py-2 font-medium">Coverage</th>
                        <th className="px-3 py-2 font-medium">Fee</th>
                        <th className="px-3 py-2 font-medium">Min. order (€)</th>
                        <th className="px-3 py-2 font-medium">Free delivery</th>
                        <th className="px-3 py-2 font-medium">ETA</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.zones.map((zone) => (
                        <tr key={zone.id} className="hover:bg-surface-muted/50">
                          <td className="px-3 py-2.5 font-medium text-charcoal">{zone.name}</td>
                          <td className="px-3 py-2.5 tabular-nums text-charcoal">
                            {zone.match_type === "postcode"
                              ? `${(zone.postcodes ?? []).length} postcodes`
                              : `${zone.radius_min_km}–${zone.radius_max_km ?? "∞"} km`}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums text-charcoal">€ {Number(zone.fee).toFixed(2)}</td>
                          <td className="px-3 py-2.5">
                            <MinimumOrderCell
                              zone={zone}
                              locationId={selectedLocationId}
                              onSave={(vars) => updateZoneMinimumOrder.mutate(vars)}
                              isSaving={updateZoneMinimumOrder.isPending}
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <FreeDeliveryCell
                              zone={zone}
                              locationId={selectedLocationId}
                              onSave={(vars) => updateZoneFreeDelivery.mutate(vars)}
                              isSaving={updateZoneFreeDelivery.isPending}
                            />
                          </td>
                          <td className="px-3 py-2.5 tabular-nums text-charcoal">
                            {zone.estimated_delivery_minutes == null
                              ? "—"
                              : zone.estimated_delivery_max_minutes != null
                                ? `${zone.estimated_delivery_minutes}–${zone.estimated_delivery_max_minutes} min`
                                : `${zone.estimated_delivery_minutes} min`}
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusPill status={zone.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <DineInPanel
            key={selectedLocationId}
            data={data}
            isSaving={updateFulfilment.isPending}
            onSave={(fields) => updateFulfilment.mutate({ locationId: selectedLocationId, data: fields })}
          />
        </div>

        <div className="rounded-lg border border-gold/30 bg-gold/5 p-4">
          <p className="text-xs text-muted-fg">
            <span className="font-semibold text-charcoal">No surge pricing: </span>
            Delivery fees are fixed per zone and visible before payment. Capacity can close time slots but must never
            silently change prices.
          </p>
        </div>
        <div className="rounded-lg border border-gold/30 bg-gold/5 p-4">
          <p className="text-xs text-muted-fg">
            <span className="font-semibold text-charcoal">Delivery V1: </span>
            The Location fulfils delivery itself. There is no external courier, dispatch or live GPS layer. Delivery
            areas are managed centrally by Admin and assigned to one or more locations.
          </p>
        </div>
      </div>
    </>
  );
}
