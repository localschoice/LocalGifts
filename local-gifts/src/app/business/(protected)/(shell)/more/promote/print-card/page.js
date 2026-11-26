'use client';

/**
 * Print card (A5) — client PDF page 4, mockup screen 3 "Print card view".
 * Preview + one action: download the SAME reusable PromoteTemplate,
 * rendered at format="a5", as a print-ready A5 PDF (real page size,
 * 148×210mm — see lib/promoteExport.js:exportA5Pdf), drawn by the same
 * renderer as the preview (lib/promoteRender.js).
 */
import { useState } from 'react';
import { toast } from 'sonner';
import { motion } from 'motion/react';
import { Download } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { useCurrentLocation } from '@/hooks/useLocations';
import { usePromote } from '@/hooks/usePromote';
import { PromoteTemplate, usePromoteParams } from '@/components/business/promote/PromoteTemplate';
import { exportA5Pdf } from '@/lib/promoteExport';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

export default function PrintCardPage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: promote, isLoading } = usePromote(locationId);
  const params = usePromoteParams('a5', promote);
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    if (!promote) return;
    setDownloading(true);
    try {
      await exportA5Pdf(params);
    } catch {
      toast.error(t('promote.export.error', 'The file could not be created. Check your connection and try again.'));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('promote.print_card.title', 'Print card (A5)')} backHref="/business/more/promote" />

      <div className="flex-1 space-y-4 p-4">
        <p className="text-sm text-muted-foreground">{t('promote.print_card.subtitle', 'Download and print this card for your counter or table.')}</p>

        {isLoading || !promote ? (
          <div className="mx-auto aspect-[148/210] w-full max-w-xs animate-pulse rounded-2xl bg-muted" />
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="space-y-4"
          >
            <div className="mx-auto w-full max-w-xs overflow-hidden rounded-2xl shadow-sm ring-1 ring-black/5">
              <PromoteTemplate params={params} />
            </div>

            <Button size="lg" className="w-full gap-2" onClick={handleDownload} disabled={downloading}>
              <Download className="size-4" /> {downloading ? t('promote.print_card.preparing', 'Preparing…') : t('promote.print_card.download', 'Download A5 (PDF)')}
            </Button>
          </motion.div>
        )}
      </div>
    </div>
  );
}
