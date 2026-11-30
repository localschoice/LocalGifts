'use client';

/**
 * Review #30 - "Suggest a local favourite" on the Coming Soon page, as a dialog. Since the 30 Nov 2026 redesign (client brief 06) it shows
 * the same form and confirmation as /suggest-a-local-favourite (components/suggest/SuggestFavourite.jsx): one form, not a second one.
 * Stored for the admin team only - a tip never creates a business or anything LIVE. "Keep Exploring" closes the dialog (the visitor is
 * already exploring the page behind it).
 */
import { useEffect } from 'react';
import { motion } from 'motion/react';
import { SuggestFavourite } from '@/components/suggest/SuggestFavourite';
import { useLocalization } from '@/providers/LocalizationProvider';

export function LocalTipDialog({ open, onClose }) {
  const { t } = useLocalization();

  // Escape closes; the page behind does not scroll while the sheet is open.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-60 flex items-end justify-center bg-neutral-950/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={t('sg.title')}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: 'easeOut' }}
        className="flex max-h-[94dvh] w-full max-w-[480px] flex-col overflow-y-auto overscroll-contain rounded-t-3xl bg-card text-foreground shadow-2xl ring-1 ring-black/5 sm:max-h-[90dvh] sm:rounded-3xl"
      >
        <SuggestFavourite onClose={onClose} onExplore={onClose} headingLevel="h2" />
      </motion.div>
    </div>
  );
}
