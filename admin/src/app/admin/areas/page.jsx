"use client";

import { searchAddresses, resolveAddress } from "@/lib/googleAddressSearch";
import { useEffect, useMemo, useRef, useState } from "react";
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

const PLACE_LIMIT = 200;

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

// Migration 252 (nationwide regions): a region has an NL name ("Regio Haarlem") and an EN name ("Haarlem Area"). Before 252 is applied
// the rows have no name_nl and only the single name is sent.
function AreaForm({ initial, migrated, onSave, onCancel, saving, error }) {
  const [nameNl, setNameNl] = useState(initial?.name_nl ?? initial?.name ?? "");
  const [nameEn, setNameEn] = useState(initial?.name_en ?? "");
  const [coordinates, setCoordinates] = useState(initial?.coordinates ?? null);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!nameNl.trim()) return;
    onSave(migrated
      ? { name: nameNl.trim(), name_nl: nameNl.trim(), name_en: nameEn.trim() || nameNl.trim(), coordinates }
      : { name: nameNl.trim(), coordinates });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>{migrated ? "Region name (NL)" : "Area name"}</Label>
        <Input
          placeholder="Regio Haarlem"
          value={nameNl}
          onChange={(e) => setNameNl(e.target.value)}
          autoFocus
        />
      </div>
      {migrated && (
        <div className="space-y-1.5">
          <Label>Region name (EN)</Label>
          <Input placeholder="Haarlem Area" value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
        </div>
      )}

      <CoordinatesField coordinates={coordinates} onChange={setCoordinates} />

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} className="cursor-pointer">
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={!nameNl.trim() || saving}
          className="cursor-pointer bg-gold text-black hover:bg-gold-hover"
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          {initial ? "Save changes" : "Create area"}
        </Button>
      </div>
    </form>
  );
}

function CityForm({ initial, areas, defaultAreaId, migrated, onSave, onCancel, saving, error }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [municipality, setMunicipality] = useState(initial?.municipality ?? "");
  const [areaId, setAreaId] = useState(initial?.area_id ?? defaultAreaId ?? "");
  const [coordinates, setCoordinates] = useState(initial?.coordinates ?? null);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || !areaId) return;
    onSave({ name: name.trim(), area_id: areaId, coordinates, ...(migrated ? { municipality: municipality.trim() } : {}) });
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
      {migrated && (
        <div className="space-y-1.5">
          <Label>Municipality <span className="text-muted-fg font-normal">(optional)</span></Label>
          <Input placeholder="Bloemendaal" value={municipality} onChange={(e) => setMunicipality(e.target.value)} />
        </div>
      )}
      <div className="space-y-1.5">
        <Label>Area</Label>
        <Select value={areaId} onValueChange={setAreaId}>
          <SelectTrigger className="cursor-pointer">
            <SelectValue placeholder="Select an area…" />
          </SelectTrigger>
          <SelectContent>
            {areas.map((a) => (
              <SelectItem key={a.id} value={a.id}>{a.name_nl ?? a.name}</SelectItem>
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

  const areaName = (id) => { const a = areas.find((x) => x.id === id); return a?.name_nl ?? a?.name ?? "—"; };
  // Migration 252 applied = the rows carry name_nl (the NL/EN region names and municipalities can then be edited).
  const migrated = areas.some((a) => a.name_nl != null);
  const placeCount = useMemo(() => {
    const m = new Map();
    for (const c of cities) m.set(c.area_id, (m.get(c.area_id) ?? 0) + 1);
    return m;
  }, [cities]);

  // ~1600 places nationwide: shown per region, searchable, at most PLACE_LIMIT rows at once.
  const [placeArea, setPlaceArea] = useState("");
  const [placeQuery, setPlaceQuery] = useState("");
  const shownAreaId = placeArea || areas.find((a) => a.slug === "haarlem-coast")?.id || areas[0]?.id || "";
  const filteredPlaces = useMemo(() => {
    const q = placeQuery.trim().toLowerCase();
    return cities.filter((c) => (q ? true : c.area_id === shownAreaId) && (!q || c.name.toLowerCase().includes(q) || (c.municipality ?? "").toLowerCase().includes(q)));
  }, [cities, placeQuery, shownAreaId]);
  const visiblePlaces = filteredPlaces.slice(0, PLACE_LIMIT);

  return (
    <>
      <PageHeader
        title="Areas & Cities"
        description="Manage areas and the cities linked to them."
      />
      <p className="mx-6 mt-4 rounded-md border border-border bg-surface-muted px-4 py-3 text-sm text-muted-fg" data-testid="regions-help">
        Regions are used by LocalGifts and Locals Choice. Switch a region on to make it and all its places selectable for customers; an inactive region stays visible but cannot be chosen.
      </p>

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
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1" data-testid="admin-region-row" data-region={area.name_nl ?? area.name}>
                      <span className="text-sm font-medium text-charcoal">{area.name_nl ?? area.name}</span>
                      {area.name_en && area.name_en !== (area.name_nl ?? area.name) && <span className="text-xs text-muted-fg">{area.name_en}</span>}
                      <span className="text-xs text-muted-fg">{placeCount.get(area.id) ?? 0} places</span>
                      {area.is_active ? (
                        <span className="rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] text-success">Active</span>
                      ) : (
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
                        aria-label={area.is_active ? "Switch region off" : "Switch region on"}
                        data-testid="admin-region-toggle"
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

          <div className="flex flex-wrap gap-2">
            <div className="w-full sm:w-64">
              <Select value={shownAreaId} onValueChange={setPlaceArea}>
                <SelectTrigger className="cursor-pointer" aria-label="Region"><SelectValue placeholder="Select an area…" /></SelectTrigger>
                <SelectContent>
                  {areas.map((a) => <SelectItem key={a.id} value={a.id}>{a.name_nl ?? a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Input
              className="w-full sm:w-72"
              placeholder="Search a place or municipality…"
              value={placeQuery}
              onChange={(e) => setPlaceQuery(e.target.value)}
              data-testid="admin-place-search"
            />
          </div>
          {filteredPlaces.length > PLACE_LIMIT && (
            <p className="text-xs text-muted-fg">Showing {PLACE_LIMIT} of {filteredPlaces.length} places. Search to narrow the list.</p>
          )}

          <div className="rounded-lg border border-border bg-surface overflow-hidden">
            {citiesLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 size={20} className="animate-spin text-muted-fg" />
              </div>
            ) : visiblePlaces.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-fg">No cities yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {visiblePlaces.map((city) => (
                  <li key={city.id} className="flex items-center justify-between gap-4 px-4 py-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1" data-testid="admin-place-row">
                      <span className="text-sm font-medium text-charcoal">{city.name}</span>
                      {city.municipality && city.municipality !== city.name && <span className="text-xs text-muted-fg">{city.municipality}</span>}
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
            migrated={migrated}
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
              migrated={migrated}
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
            Delete <span className="font-medium text-charcoal">&ldquo;{deleteAreaTarget?.name_nl ?? deleteAreaTarget?.name}&rdquo;</span>?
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
            defaultAreaId={shownAreaId}
            migrated={migrated}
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
              migrated={migrated}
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
            Delete <span className="font-medium text-charcoal">&ldquo;{deleteCityTarget?.name}&rdquo;</span>? Locations using this city will lose it.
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
