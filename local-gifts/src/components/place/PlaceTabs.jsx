'use client';

import { motion } from 'motion/react';
import { Home, Gift, Star, ClipboardList } from 'lucide-react';
import { useLocalization } from '@/providers/LocalizationProvider';
import { PLACE_TABS as ALL_TABS } from './placeConstants';

const ICONS = { Home, Gift, Star, ClipboardList };

// Four equal-width tabs (icon above label, as in the Store Page mockups).
// The active indicator slides between tabs via a shared `layoutId`.
// `preview` (A3 Store Page preview only): its own tab labels and arrow-key/Home/End tab navigation. Without it nothing here changes.
// `tabs` (Kids world): the tabs to show, default the four regular ones.
export function PlaceTabs({ active, onChange, preview, tabs: tabsProp }) {
  const { t } = useLocalization();
  const PLACE_TABS = tabsProp ?? ALL_TABS;

  function moveWithKeys(event) {
    const index = PLACE_TABS.findIndex((tab) => tab.value === active);
    const last = PLACE_TABS.length - 1;
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(PLACE_TABS[next].value);
    document.getElementById(`place-tab-${PLACE_TABS[next].value}`)?.focus();
  }

  return (
    <div role="tablist" aria-label={preview?.ariaLabel} onKeyDown={preview ? moveWithKeys : undefined} className={`sticky top-0 z-10 grid ${PLACE_TABS.length === 2 ? 'grid-cols-2' : 'grid-cols-4'} border-b border-border bg-background lg:top-14`}>
      {PLACE_TABS.map((tab) => {
        const Icon = ICONS[tab.icon];
        const isActive = active === tab.value;
        return (
          <button
            key={tab.value}
            id={`place-tab-${tab.value}`}
            role="tab"
            aria-selected={isActive}
            aria-controls="place-tabpanel"
            tabIndex={preview && !isActive ? -1 : undefined}
            type="button"
            onClick={() => onChange(tab.value)}
            className={`relative flex min-w-0 flex-col items-center gap-1 px-1 py-2.5 text-[12px] font-semibold transition-colors lg:flex-row lg:justify-center lg:gap-2 lg:py-3 lg:text-sm ${
              isActive ? 'text-primary' : 'text-neutral-600 hover:text-navy'
            }`}
          >
            <Icon className="size-5" aria-hidden="true" />
            <span className="max-w-full truncate">{preview?.labels?.[tab.value] ?? t(tab.labelKey, tab.label)}</span>
            {isActive && (
              <motion.div
                layoutId="placeActiveTab"
                className="absolute inset-x-2 -bottom-px h-0.5 bg-primary"
                transition={{ type: 'spring', stiffness: 450, damping: 35 }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
