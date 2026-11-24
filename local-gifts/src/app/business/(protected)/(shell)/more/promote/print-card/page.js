'use client';

/**
 * Print card (A5) — client PDF page 4, mockup screen 3 "Print card view".
 * Preview + one action: download the SAME reusable PromoteTemplate,
 * rendered at format="a5", as a print-ready A5 PDF (real page size,
 * 148×210mm — see lib/promoteExport.js:exportA5Pdf).
 */
import { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Download } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { useCurrentLocation } from '@/hooks/useLocations';
import { usePromote } from '@/hooks/usePromote';
import { PromoteTemplate } from '@/components/business/promote/PromoteTemplate';
import { ExportableTemplate } from '@/components/business/promote/ExportableTemplate';
import { exportA5Pdf } from '@/lib/promoteExport';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

export default function PrintCardPage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: promote, isLoading } = usePromote(locationId);
  const exportRef = useRef(null);
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    if (!exportRef.current) return;
    setDownloading(true);
    try {
      await exportA5Pdf(exportRef.current);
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
          <div className="mx-auto aspect-[1055/1491] w-full max-w-xs animate-pulse rounded-2xl bg-muted" />
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="space-y-4"
          >
            <div className="mx-auto w-full max-w-xs overflow-hidden rounded-2xl shadow-sm ring-1 ring-black/5">
              <PromoteTemplate format="a5" businessName={promote.businessName} qrCodeDataUrl={promote.qrCodeDataUrl} />
            </div>
            <ExportableTemplate ref={exportRef} format="a5" businessName={promote.businessName} qrCodeDataUrl={promote.qrCodeDataUrl} />

            <Button size="lg" className="w-full gap-2" onClick={handleDownload} disabled={downloading}>
              <Download className="size-4" /> {downloading ? t('promote.print_card.preparing', 'Preparing…') : t('promote.print_card.download', 'Download A5 (PDF)')}
            </Button>
          </motion.div>
        )}
      </div>
    </div>
  );
}
