'use client';

/**
 * Invite V1 page 8 "Locatie toevoegen": optional location name, the address via the existing Google address search + map
 * (components/shared/AddressMapPicker, the same one business registration uses), optional note (max. 100) and a live
 * "Weergave op uitnodiging" preview with "Route bekijken".
 */
import { useState } from 'react';
import { MapPin, Route } from 'lucide-react';
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AddressMapPicker } from '@/components/shared/AddressMapPicker';
import { mapsRouteUrl } from '@/lib/invite/model';

export function InviteLocationSheet({ open, draft, t, onSave, onClose }) {
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      {open && <Inner draft={draft} t={t} onSave={onSave} onClose={onClose} />}
    </Sheet>
  );
}

function Inner({ draft, t, onSave, onClose }) {
  const [v, setV] = useState({ place_name: draft.place_name ?? '', address: draft.address ?? '', lat: draft.lat ?? null, lng: draft.lng ?? null, location_note: draft.location_note ?? '' });
  const route = mapsRouteUrl(v);
  const has = v.place_name.trim() || v.address.trim();
  return (
    <SheetContent data-testid="invite-location-sheet">
      <SheetHeader>
        <SheetTitle className="text-lg font-bold">{t('inv.loc.title', 'Add location')}</SheetTitle>
      </SheetHeader>
      <SheetBody className="space-y-4 px-5 pb-4">
        <label className="block text-sm font-semibold">
          {t('inv.loc.name', 'Location name (optional)')}
          <Input className="mt-1 h-11" maxLength={100} value={v.place_name} placeholder={t('inv.loc.name_ph', 'e.g. Van der Valk Hotel Haarlem')} onChange={(e) => setV((x) => ({ ...x, place_name: e.target.value }))} data-testid="invite-loc-name" />
        </label>
        <div className="text-sm font-semibold">
          <p className="mb-1">{t('inv.loc.address', 'Address via Google Maps')}</p>
          <AddressMapPicker
            value={{ address: v.address, lat: v.lat, lng: v.lng }}
            onChange={(next) => setV((x) => ({ ...x, address: next.address ?? '', lat: next.lat ?? null, lng: next.lng ?? null }))}
            labels={{ searchPlaceholder: t('inv.loc.address_ph', 'Search for an address'), searchAria: t('inv.loc.address_aria', 'Search for the address'), mapAria: t('inv.loc.heading', 'Location'), hint: t('inv.loc.map_hint', 'Search above, or tap the map to set the exact spot.') }}
          />
        </div>
        <label className="block text-sm font-semibold">
          {t('inv.loc.note', 'Note (optional)')}
          <Input className="mt-1 h-11" maxLength={100} value={v.location_note} placeholder={t('inv.loc.note_ph', 'e.g. Room: De IJsseltoren, 3rd floor')} onChange={(e) => setV((x) => ({ ...x, location_note: e.target.value }))} data-testid="invite-loc-note" />
          <span className="mt-0.5 block text-right text-xs font-normal text-muted-foreground">{v.location_note.length} / 100</span>
        </label>
        {has && (
          <div className="rounded-2xl bg-accent p-3 text-sm" data-testid="invite-loc-display">
            <p className="text-xs font-bold">{t('inv.loc.display', 'Shown on the invitation')}</p>
            <div className="mt-2 flex gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                {v.place_name.trim() && <p className="font-bold">{v.place_name.trim()}</p>}
                {v.address.trim() && <p>{v.address.trim()}</p>}
                {v.location_note.trim() && <p className="text-muted-foreground">{v.location_note.trim()}</p>}
                {route && <p className="mt-1 inline-flex items-center gap-1 font-bold text-primary underline underline-offset-2"><Route className="size-3.5" aria-hidden="true" />{t('inv.route', 'View route')}</p>}
              </div>
            </div>
          </div>
        )}
      </SheetBody>
      <SheetFooter className="flex gap-2">
        {(draft.address || draft.place_name) && (
          <Button variant="outline" className="h-12 rounded-xl" onClick={() => onSave({ place_name: '', address: '', lat: null, lng: null, location_note: '' })} data-testid="invite-loc-clear">{t('inv.loc.clear', 'Remove location')}</Button>
        )}
        <Button className="h-12 flex-1 rounded-xl text-base font-semibold" onClick={() => onSave({ ...v, place_name: v.place_name.trim(), address: v.address.trim(), location_note: v.location_note.trim() })} data-testid="invite-loc-save">{t('inv.loc.save', 'Save')}</Button>
      </SheetFooter>
    </SheetContent>
  );
}
