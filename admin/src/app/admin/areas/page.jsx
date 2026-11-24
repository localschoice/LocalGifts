"use client";

import { searchAddresses, resolveAddress } from "@/lib/googleAddressSearch";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Plus, Pencil, Trash2, Loader2, Info } from "lucide-react";
import {
  useAreas,
  useCreateArea,
  useUpdateArea,
  useToggleArea,
  useDeleteArea,
} from "@/hooks/useAreas";
import {
  useCities,
  useCreateCity,
  useUpdateCity,
  useToggleCity,
  useDeleteCity,
} from "@/hooks/useCities";
import PageHeader from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const LocationMapPicker = dynamic(() => import("@/components/forms/LocationMapPicker"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-md border border-border bg-surface-muted" />,
});

// Parse "lat, lng" or "lat lng" pasted from Google Maps.
function parseCoords(raw) {
  const parts = raw.trim().split(/[\s,]+/);
  if (parts.length < 2) return null;
  const lat = parseFloat(parts[0]);
  const lng = parseFloat(parts[1]);
  if (isNaN(lat) || isNaN(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function coordsToText(coords) {
  if (!coords?.lat) return "";
  return `${coords.lat}, ${coords.lng}`;
}

// Shared search-address + manual-coords + draggable-map picker, used by both
// AreaForm and CityForm. Owns its own coordinates state and reports changes
// via onChange so each form's submit handler can read the latest value.
function CoordinatesField({ coordinates, onChange }) {
  const [coordsText, setCoordsText] = useState(() => coordsToText(coordinates));
  const [coordsError, setCoordsError] = useState("");

  const [addressQuery, setAddressQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionOpen, setSuggestionOpen] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const suggestionsRef = useRef(null);

  useEffect(() => {
    if (!addressQuery.trim()) { setSuggestions([]); return; }
    const timer = setTimeout(async () => {
      setGeocoding(true);
      try {
        // Google Places via the backend (19 Nov 2026), same suggestion shape as before.
        const data = await searchAddresses(addressQuery);
        setSuggestions(data);
        setSuggestionOpen(true);
      } catch {
        setSuggestions([]);
      } finally {
        setGeocoding(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [addressQuery]);

  useEffect(() => {
    const handler = (e) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(e.target)) {
        setSuggestionOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSuggestionSelect = async (picked) => {
    const item = await resolveAddress(picked); // a Google suggestion gets its coordinates now
    if (!item) return;
    const coords = { lat: parseFloat(item.lat), lng: parseFloat(item.lon) };
    onChange(coords);
    setCoordsText(coordsToText(coords));
    setCoordsError("");
    setAddressQuery(item.display_name);
    setSuggestionOpen(false);
  };

  const handleCoordsChange = (e) => {
    const raw = e.target.value;
    setCoordsText(raw);
    setCoordsError("");
    setAddressQuery("");
    setSuggestions([]);
    setSuggestionOpen(false);
    if (!raw.trim()) {
      onChange(null);
      return;
    }
    const parsed = parseCoords(raw);
    if (parsed) {
      onChange(parsed);
    } else {
      setCoordsError("Paste coordinates in the format: 52.3676, 4.9041");
    }
  };

  const handleMapChange = (coords) => {
    onChange(coords);
    setCoordsText(coordsToText(coords));
  };

  return (
    <>
      <div className="space-y-1.5" ref={suggestionsRef}>
        <Label>Search location <span className="text-muted-fg font-normal">(optional)</span></Label>
        <div className="relative">
          <Input
            placeholder="Start typing a place or address…"
            value={addressQuery}
            onChange={(e) => { setAddressQuery(e.target.value); setSuggestionOpen(true); }}
            onFocus={() => suggestions.length > 0 && setSuggestionOpen(true)}
            autoComplete="off"
          />
          {geocoding && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-fg">Searching…</span>
          )}
          {suggestionOpen && suggestions.length > 0 && (
            <ul className="absolute z-50 mt-1 w-full rounded-md border border-border bg-surface shadow-md">
              {suggestions.map((item) => (
                <li key={item.place_id}>
                  <button
                    type="button"
                    className="w-full cursor-pointer px-3 py-2 text-left text-sm text-charcoal hover:bg-surface-muted"
                    onClick={() => handleSuggestionSelect(item)}
                  >
                    {item.display_name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <Label>Coordinates <span className="text-muted-fg font-normal">(optional)</span></Label>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Info size={13} className="text-muted-fg cursor-default shrink-0" />
              </TooltipTrigger>
              <TooltipContent side="right" className="max-w-56 leading-relaxed">
                Open Google Maps, find the location, right-click on the exact spot, then click the coordinates at the top of the menu — they copy automatically.
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
        <Input
          placeholder="52.3676, 4.9041"
          value={coordsText}
          onChange={handleCoordsChange}
          className={coordsError ? "border-destructive font-mono text-xs" : "font-mono text-xs"}
        />
        {coordsError && <p className="text-xs text-destructive">{coordsError}</p>}
      </div>

      {coordinates?.lat != null && (
        <div className="space-y-1.5">
          <Label>Map preview <span className="text-muted-fg font-normal">(drag the pin to fine-tune)</span></Label>
          <LocationMapPicker value={coordinates} onChange={handleMapChange} />
        </div>
      )}
    </>
  );
}

function AreaForm({ initial, onSave, onCancel, saving, error }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [coordinates, setCoordinates] = useState(initial?.coordinates ?? null);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({ name: name.trim(), coordinates });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>Area name</Label>
        <Input
          placeholder="Amsterdam Region"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </div>

      <CoordinatesField coordinates={coordinates} onChange={setCoordinates} />

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} className="cursor-pointer">
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!name.trim() || saving}
          className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {initial ? "Save changes" : "Create area"}
        </Button>
      </div>
    </form>
  );
}

function CityForm({ initial, areas, onSave, onCancel, saving, error }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [areaId, setAreaId] = useState(initial?.area_id ?? "");
  const [coordinates, setCoordinates] = useState(initial?.coordinates ?? null);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || !areaId) return;
    onSave({ name: name.trim(), area_id: areaId, coordinates });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>City name</Label>
        <Input
          placeholder="Amsterdam"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
      </div>
      <div className="space-y-1.5">
        <Label>Area</Label>
        <Select value={areaId} onValueChange={setAreaId}>
          <SelectTrigger className="cursor-pointer">
            <SelectValue placeholder="Select an area…" />
          </SelectTrigger>
          <SelectContent>
            {areas.map((a) => (
              <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <CoordinatesField coordinates={coordinates} onChange={setCoordinates} />

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} className="cursor-pointer">
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!name.trim() || !areaId || saving}
          className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {initial ? "Save changes" : "Create city"}
        </Button>
      </div>
    </form>
  );
}

export default function AreasPage() {
  const [createAreaOpen, setCreateAreaOpen] = useState(false);
  const [editAreaTarget, setEditAreaTarget] = useState(null);
  const [deleteAreaTarget, setDeleteAreaTarget] = useState(null);
  const [areaFormError, setAreaFormError] = useState("");
  const [areaDeleteError, setAreaDeleteError] = useState("");

  const [createCityOpen, setCreateCityOpen] = useState(false);
  const [editCityTarget, setEditCityTarget] = useState(null);
  const [deleteCityTarget, setDeleteCityTarget] = useState(null);
  const [cityFormError, setCityFormError] = useState("");

  const { data: areas = [], isLoading: areasLoading } = useAreas();
  const createArea = useCreateArea();
  const updateArea = useUpdateArea();
  const toggleArea = useToggleArea();
  const deleteArea = useDeleteArea();

  const { data: cities = [], isLoading: citiesLoading } = useCities();
  const createCity = useCreateCity();
  const updateCity = useUpdateCity();
  const toggleCity = useToggleCity();
  const deleteCity = useDeleteCity();

  const handleCreateArea = async (values) => {
    setAreaFormError("");
    try {
      await createArea.mutateAsync(values);
      setCreateAreaOpen(false);
    } catch (err) {
      setAreaFormError(err.data?.error ?? err.message ?? "Failed to create area.");
    }
  };

  const handleUpdateArea = async (values) => {
    setAreaFormError("");
    try {
      await updateArea.mutateAsync({ id: editAreaTarget.id, data: values });
      setEditAreaTarget(null);
    } catch (err) {
      setAreaFormError(err.data?.error ?? err.message ?? "Failed to update area.");
    }
  };

  const handleDeleteArea = async () => {
    setAreaDeleteError("");
    try {
      await deleteArea.mutateAsync(deleteAreaTarget.id);
      setDeleteAreaTarget(null);
    } catch (err) {
      setAreaDeleteError(err.data?.error ?? err.message ?? "Failed to delete area.");
    }
  };

  const handleCreateCity = async (values) => {
    setCityFormError("");
    try {
      await createCity.mutateAsync(values);
      setCreateCityOpen(false);
    } catch (err) {
      setCityFormError(err.data?.error ?? err.message ?? "Failed to create city.");
    }
  };

  const handleUpdateCity = async (values) => {
    setCityFormError("");
    try {
      await updateCity.mutateAsync({ id: editCityTarget.id, data: values });
      setEditCityTarget(null);
    } catch (err) {
      setCityFormError(err.data?.error ?? err.message ?? "Failed to update city.");
    }
  };

  const handleDeleteCity = async () => {
    try {
      await deleteCity.mutateAsync(deleteCityTarget.id);
      setDeleteCityTarget(null);
    } catch {
      // ignore — city may be in use; could show toast
    }
  };

  const areaName = (id) => areas.find((a) => a.id === id)?.name ?? "—";

  return (
    <>
      <PageHeader
        title="Areas & Cities"
        description="Manage areas and the cities linked to them."
      />

      <div className="p-6 space-y-8">
        {/* Areas */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Areas</h2>
            <Button
              size="sm"
              className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
              onClick={() => { setAreaFormError(""); setCreateAreaOpen(true); }}
            >
              <Plus size={15} />
              Add area
            </Button>
          </div>

          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            {areasLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 size={20} className="animate-spin text-muted-fg" />
              </div>
            ) : areas.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-fg">No areas yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {areas.map((area) => (
                  <li key={area.id} className="flex items-center justify-between gap-4 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-medium text-charcoal">{area.name}</span>
                      {!area.is_active && (
                        <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] text-muted-fg">
                          Inactive
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Switch
                        checked={area.is_active}
                        onCheckedChange={() => toggleArea.mutate(area.id)}
                        className="cursor-pointer"
                      />
                      <button
                        onClick={() => { setAreaFormError(""); setEditAreaTarget(area); }}
                        className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors"
                        title="Edit"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => { setAreaDeleteError(""); setDeleteAreaTarget(area); }}
                        className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-destructive/10 hover:text-destructive transition-colors"
                        title="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Cities */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-charcoal">Cities</h2>
            <Button
              size="sm"
              className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
              onClick={() => { setCityFormError(""); setCreateCityOpen(true); }}
              disabled={areas.length === 0}
            >
              <Plus size={15} />
              Add city
            </Button>
          </div>

          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            {citiesLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 size={20} className="animate-spin text-muted-fg" />
              </div>
            ) : cities.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-fg">No cities yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {cities.map((city) => (
                  <li key={city.id} className="flex items-center justify-between gap-4 px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-medium text-charcoal">{city.name}</span>
                      <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] text-muted-fg">
                        {areaName(city.area_id)}
                      </span>
                      {!city.is_active && (
                        <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] text-muted-fg">
                          Inactive
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Switch
                        checked={city.is_active}
                        onCheckedChange={() => toggleCity.mutate(city.id)}
                        className="cursor-pointer"
                      />
                      <button
                        onClick={() => { setCityFormError(""); setEditCityTarget(city); }}
                        className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-surface-muted hover:text-charcoal transition-colors"
                        title="Edit"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => setDeleteCityTarget(city)}
                        className="cursor-pointer rounded-md p-1.5 text-muted-fg hover:bg-destructive/10 hover:text-destructive transition-colors"
                        title="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Area dialogs */}
      <Dialog open={createAreaOpen} onOpenChange={setCreateAreaOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Add area</DialogTitle></DialogHeader>
          <AreaForm
            onSave={handleCreateArea}
            onCancel={() => setCreateAreaOpen(false)}
            saving={createArea.isPending}
            error={areaFormError}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!editAreaTarget} onOpenChange={(open) => { if (!open) setEditAreaTarget(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit area</DialogTitle></DialogHeader>
          {editAreaTarget && (
            <AreaForm
              initial={editAreaTarget}
              onSave={handleUpdateArea}
              onCancel={() => setEditAreaTarget(null)}
              saving={updateArea.isPending}
              error={areaFormError}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteAreaTarget} onOpenChange={(open) => { if (!open) setDeleteAreaTarget(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete area</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            Delete <span className="font-medium text-charcoal">"{deleteAreaTarget?.name}"</span>?
            This fails if any cities are still linked to it.
          </p>
          {areaDeleteError && <p className="text-sm text-destructive">{areaDeleteError}</p>}
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteAreaTarget(null)} className="cursor-pointer">
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleDeleteArea}
              disabled={deleteArea.isPending}
              className="cursor-pointer"
            >
              {deleteArea.isPending && <Loader2 size={13} className="animate-spin" />}
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* City dialogs */}
      <Dialog open={createCityOpen} onOpenChange={setCreateCityOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Add city</DialogTitle></DialogHeader>
          <CityForm
            areas={areas}
            onSave={handleCreateCity}
            onCancel={() => setCreateCityOpen(false)}
            saving={createCity.isPending}
            error={cityFormError}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={!!editCityTarget} onOpenChange={(open) => { if (!open) setEditCityTarget(null); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit city</DialogTitle></DialogHeader>
          {editCityTarget && (
            <CityForm
              initial={editCityTarget}
              areas={areas}
              onSave={handleUpdateCity}
              onCancel={() => setEditCityTarget(null)}
              saving={updateCity.isPending}
              error={cityFormError}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteCityTarget} onOpenChange={(open) => { if (!open) setDeleteCityTarget(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete city</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-fg">
            Delete <span className="font-medium text-charcoal">"{deleteCityTarget?.name}"</span>? Locations using this city will lose it.
          </p>
          <div className="flex justify-end gap-2 mt-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteCityTarget(null)} className="cursor-pointer">
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleDeleteCity}
              disabled={deleteCity.isPending}
              className="cursor-pointer"
            >
              {deleteCity.isPending && <Loader2 size={13} className="animate-spin" />}
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
