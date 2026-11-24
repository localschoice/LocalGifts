'use client';

/**
 * A3.09: the entry to the private Store Page preview: real status, then a secondary outlined button. It renders nothing until the server
 * says a first Gift is saved (`store_preview_available`), and nothing at LIVE. Opening it changes no state on the server.
 *
 * `overlay` opens the preview on top of the current page instead of navigating. The payout step needs that: its form holds unsaved
 * bank details in component state, and leaving the page would lose them. Everywhere else the preview is a real route, so refresh and
 * browser back/forward work.
 */
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { Store } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBusinessSession } from '@/hooks/useBusinessSession';
import { useBusinessLocalization } from '@/providers/BusinessLocalizationProvider';
import { RETURN_FOCUS_KEY, storePreviewHref } from '@/lib/storePreview';
import { StorePreviewStatus } from './StorePreviewStatus';

const StorePreview = dynamic(() => import('./StorePreview').then((m) => m.StorePreview), { ssr: false });

const BUTTON_CLASS = 'h-11 w-full gap-2 rounded-md border-primary/40 font-bold text-primary hover:bg-primary/5 hover:text-primary';

function OverlayEntry({ label }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('overview');
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger render={<Button variant="outline" className={BUTTON_CLASS} data-testid="store-preview-cta" />}>
        <Store className="size-4" aria-hidden="true" /> {label}
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup className="fixed inset-0 z-50 overflow-y-auto bg-background focus-visible:outline-none">
          <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
          <StorePreview activeTab={tab} onTabChange={setTab} onExit={() => setOpen(false)} />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function StorePreviewCta({ overlay = false, className = '' }) {
  const { t } = useBusinessLocalization();
  const { data: session } = useBusinessSession();
  const pathname = usePathname();
  const linkRef = useRef(null);
  const available = !!session?.store_preview_available;

  // Focus lands back on the button that opened the preview.
  useEffect(() => {
    if (!available) return;
    try {
      if (sessionStorage.getItem(RETURN_FOCUS_KEY)) {
        sessionStorage.removeItem(RETURN_FOCUS_KEY);
        linkRef.current?.focus();
      }
    } catch { /* sessionStorage unavailable: focus just stays where the browser puts it */ }
  }, [available]);

  if (!available) return null;

  const label = t('a3.preview.cta', 'Preview your Store Page');
  return (
    <div className={`flex w-full flex-col items-start gap-2 ${className}`}>
      <StorePreviewStatus status={session.onboarding_status} />
      {overlay ? (
        <OverlayEntry label={label} />
      ) : (
        <Button variant="outline" className={BUTTON_CLASS} nativeButton={false} data-testid="store-preview-cta" render={<Link ref={linkRef} href={storePreviewHref(pathname)} />}>
          <Store className="size-4" aria-hidden="true" /> {label}
        </Button>
      )}
    </div>
  );
}
