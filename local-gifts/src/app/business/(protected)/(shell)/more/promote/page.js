'use client';

/**
 * Business Promote & Sales Pack — main Promote page (client PDF, page 4,
 * mockup screen 2 "Promote page (main)"). Shows the business's one
 * permanent link + one permanent QR (both real, from GET .../promote —
 * see usePromote.js), then two Marketing materials rows into the
 * template sub-screens. No "Business photos" / gift-specific content
 * anywhere here, per the brief's own "keep the design universal" rule.
 */
import { useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'motion/react';
import { ExternalLink, Copy, Check, Share2, Download, FileText, Image as ImageIcon, ChevronRight } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useCurrentLocation } from '@/hooks/useLocations';
import { usePromote } from '@/hooks/usePromote';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';

// motion.dev, direct user request (2026-09-22) — shared entrance variants,
// same shape used across the rest of this app.
const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};
const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07 } },
};

export default function PromotePage() {
  const { t } = useBusinessLocalization();
  const { locationId } = useCurrentLocation();
  const { data: promote, isLoading } = usePromote(locationId);
  const [copied, setCopied] = useState(false);

  async function handleCopyLink() {
    if (!promote?.url) return;
    await navigator.clipboard.writeText(promote.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleShareLink() {
    if (!promote?.url) return;
    if (navigator.share) {
      await navigator.share({ url: promote.url, title: promote.businessName }).catch(() => {});
    } else {
      handleCopyLink();
    }
  }

  function handleDownloadQr() {
    if (!promote?.qrCodeDataUrl) return;
    const link = document.createElement('a');
    link.href = promote.qrCodeDataUrl;
    link.download = 'localgifts-qr-code.png';
    link.click();
  }

  return (
    <div className="flex min-h-full flex-col bg-background">
      <PageHeader title={t('promote.page.title', 'Promote')} backHref="/business/more" />

      <div className="flex-1 space-y-6 p-4">
        <p className="text-sm text-muted-foreground">{t('promote.page.subtitle', 'Get more customers with your LocalGifts page.')}</p>

        {isLoading ? (
          <div className="h-64 animate-pulse rounded-2xl bg-muted" />
        ) : !promote ? null : (
          <motion.div variants={staggerContainer} initial="hidden" animate="visible" className="space-y-6">
            <motion.section variants={fadeUp} className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('promote.page.link.section_title', 'Your LocalGifts page')}</p>
              <p className="truncate rounded-xl bg-muted px-3 py-2 text-sm text-foreground">{promote.url}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Link
                  href={promote.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(buttonVariants({ size: 'default' }), 'gap-2')}
                >
                  <ExternalLink className="size-4" /> {t('promote.page.link.open', 'Open page')}
                </Link>
                <Button variant="outline" className="gap-2" onClick={handleCopyLink}>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={copied ? 'copied' : 'copy'}
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.15 }}
                      className="flex items-center gap-2"
                    >
                      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                      {copied ? t('promote.page.link.copied', 'Copied') : t('promote.page.link.copy', 'Copy link')}
                    </motion.span>
                  </AnimatePresence>
                </Button>
                <Button variant="outline" className="gap-2" onClick={handleShareLink}>
                  <Share2 className="size-4" /> {t('promote.page.link.share', 'Share')}
                </Button>
              </div>
            </motion.section>

            <motion.section variants={fadeUp} className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('promote.page.qr.section_title', 'Your QR code')}</p>
              <div className="flex items-center gap-4">
                <div className="flex size-28 shrink-0 items-center justify-center rounded-xl border border-border bg-white p-2">
                  <img src={promote.qrCodeDataUrl} alt={t('promote.page.qr.alt', 'Your LocalGifts QR code')} className="size-full object-contain" />
                </div>
                <Button variant="outline" className="gap-2" onClick={handleDownloadQr}>
                  <Download className="size-4" /> {t('promote.page.qr.download', 'Download QR')}
                </Button>
              </div>
            </motion.section>

            <motion.section variants={fadeUp} className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{t('promote.page.materials.section_title', 'Marketing materials')}</p>
              <ul className="flex flex-col gap-3">
                <li>
                  <Link href="/business/more/promote/print-card" className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm transition-all hover:shadow-md">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted/50 border border-border/50">
                      <FileText className="size-4.5 text-muted-foreground" />
                    </div>
                    <span className="flex-1 text-sm font-semibold text-navy">{t('promote.page.materials.print_card', 'Print card (A5)')}</span>
                    <ChevronRight className="size-5 text-muted-foreground/30" />
                  </Link>
                </li>
                <li>
                  <Link href="/business/more/promote/socials" className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm transition-all hover:shadow-md">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted/50 border border-border/50">
                      <ImageIcon className="size-4.5 text-muted-foreground" />
                    </div>
                    <span className="flex-1 text-sm font-semibold text-navy">{t('promote.page.materials.socials', 'Socials')}</span>
                    <ChevronRight className="size-5 text-muted-foreground/30" />
                  </Link>
                </li>
              </ul>
            </motion.section>
          </motion.div>
        )}
      </div>
    </div>
  );
}
