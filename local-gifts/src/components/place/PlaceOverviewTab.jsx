'use client';

/**
 * Store Page - Overview tab. ONE MASTER 13 Nov 2026 §08: the Gift carousel + "Geef een lokaal cadeau" banner now live below the tabs
 * (PlaceGiftCarousel, rendered by the page), and this tab holds the four independently expandable information sections
 * (PlaceInfoPanels), all closed by default. The page owns which panels are open so the quick-info tiles can open them.
 *
 * `preview` = the business's own read-only Store Page preview (StorePreview.jsx): its own Gift list slot, a "missing fields" slot, and
 * every panel open so the owner sees all of their published information at once.
 */
import { useState } from 'react';
import { motion } from 'motion/react';
import { PlaceInfoPanels, PLACE_PANELS } from './PlaceInfoPanels';

// `readOnly` (Kids world): no external route / copy links and the plain map, panels still open on tap.
export function PlaceOverviewTab({ place, mapLat, mapLng, mapsHref, openPanels, onTogglePanel, preview, readOnly = false }) {
  const [localOpen, setLocalOpen] = useState(() => new Set(preview ? PLACE_PANELS : []));
  const open = openPanels ?? localOpen;
  const toggle = onTogglePanel ?? ((id) => setLocalOpen((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; }));

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: 'easeOut' }} className="space-y-5 lg:space-y-6">
      {preview?.gifts}
      <PlaceInfoPanels place={place} mapLat={mapLat} mapLng={mapLng} mapsHref={mapsHref} open={open} onToggle={toggle} readOnly={!!preview || readOnly} />
      {preview?.missing}
    </motion.div>
  );
}
