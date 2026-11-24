'use client';

/**
 * Socials — client PDF page 4, mockup screen 4 "Socials page". ONE page,
 * two tabs (Post 1:1 / Story 9:16) — a local `format` toggle, not two
 * routes (matches the brief's own "use one Socials page with 2 tabs").
 * Same PromoteTemplate as the print card, just a different `format`.
 */
import { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Download, Share2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { useCurrentLocation } from '@/hooks/useLocations';
import { usePromote } from '@/hooks/usePromote';
import { PromoteTemplate } from '@/components/business/promote/PromoteTemplate';
import { ExportableTemplate } from '@/components/business/promote/ExportableTemplate';
import { exportSocialPng, shareTemplatePng } from '@/lib/promoteExport';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

export default function SocialsPage() {
  const { t } = useBusinessLocalization();
  const TABS = [
    { key: 'post', label: t('promote.socials.tab.post', 'Post (1:1)') },
    { key: 'story', label: t('promote.socials.tab.story', 'Story (9:16)') },
  ];
  const { locationId } = useCurrentLocation();
  const { data: promote, isLoading } = usePromote(locationId);
  const [format, setFormat] = useState('post');
  const exportRef = useRef(null);
  const [busy, setBusy] = useState(false);

  async function handleDownload() {
    if (!exportRef.current) return;
    setBusy(true);
    try {
      await exportSocialPng(exportRef.current, { filename: `localgifts-${format}.png` });
    } finally {
      setBusy(false);
    }
  }

  async function handleShare() {
    if (!exportRef.current) return;
    setBusy(true);
    try {
      await shareTemplatePng(exportRef.current, {
        filename: `localgifts-${format}.png`,
        title: promote?.businessName,
        text: t('promote.socials.share_text', 'Give as a gift — scan and discover our Gifts'),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('promote.socials.title', 'Socials')} backHref="/business/more/promote" />

      <div className="flex-1 space-y-4 p-4">
        <p className="text-sm text-muted-foreground">{t('promote.socials.subtitle', 'Download and share these ready-made visuals.')}</p>

        <div className="flex gap-1.5 rounded-2xl bg-muted p-1.5 text-sm font-semibold">
          {TABS.map(({ key, label }) => (
            <motion.button
              key={key}
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setFormat(key)}
              aria-current={format === key ? 'true' : undefined}
              className={`relative flex-1 rounded-xl py-2.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
                format === key ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {format === key && (
                <motion.span
                  layoutId="socials-format-pill"
                  transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                  className="absolute inset-0 rounded-xl bg-background shadow-sm"
                />
              )}
              <span className="relative z-10">{label}</span>
            </motion.button>
          ))}
        </div>

        {isLoading || !promote ? (
          <div className="mx-auto w-full max-w-xs animate-pulse rounded-2xl bg-muted" style={{ aspectRatio: format === 'post' ? '1 / 1' : '9 / 16' }} />
        ) : (
          <>
            <AnimatePresence mode="wait">
              <motion.div
                key={format}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="mx-auto w-full max-w-xs overflow-hidden rounded-2xl shadow-sm ring-1 ring-black/5"
              >
                <PromoteTemplate format={format} businessName={promote.businessName} qrCodeDataUrl={promote.qrCodeDataUrl} />
              </motion.div>
            </AnimatePresence>
            <ExportableTemplate ref={exportRef} format={format} businessName={promote.businessName} qrCodeDataUrl={promote.qrCodeDataUrl} />

            <div className="grid grid-cols-2 gap-2">
              <Button size="lg" className="gap-2" onClick={handleDownload} disabled={busy}>
                <Download className="size-4" /> {t('promote.socials.download', 'Download')}
              </Button>
              <Button size="lg" variant="outline" className="gap-2" onClick={handleShare} disabled={busy}>
                <Share2 className="size-4" /> {t('promote.socials.share', 'Share')}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
