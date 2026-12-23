'use client';

/**
 * LocalGifts for Kids, Home: "Waar heb jij zin in?" (brief P01, copy home.intent.*). The same six choices as one compact sheet ("Help mij
 * kiezen") and as the tile row on Kids Home. A choice opens an existing screen (lib/kids/intents.js): Kids Discover with its category
 * filter, Kids Give, or Kids Discover with no filter. Discover's other filters are cleared first, so a choice always shows what it says
 * (the chosen location stays). The sheet renders in a portal outside the Kids shell, so it carries `theme-kids` itself.
 */
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/providers/LocalizationProvider';
import { useDiscoverStore } from '@/stores/discoverStore';
import { useWorld } from '@/hooks/useWorld';
import { KIDS_INTENTS, intentPath } from '@/lib/kids/intents';

export function useOpenIntent() {
  const router = useRouter();
  const { href } = useWorld();
  return (intent) => {
    if (!intent.href) useDiscoverStore.getState().reset();
    router.push(href(intentPath(intent)));
  };
}

export function IntentTiles({ onPick, testId = 'kids-intents', compact = false }) {
  const { t } = useLocalization();
  return (
    <ul className={compact ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-3 gap-2.5 sm:grid-cols-6'} data-testid={testId}>
      {KIDS_INTENTS.map((intent) => (
        <li key={intent.key}>
          <button
            type="button"
            onClick={() => onPick(intent)}
            data-testid={`kids-intent-${intent.key}`}
            className="flex h-full min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-2 py-3 text-center transition-colors hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="flex size-11 items-center justify-center rounded-full bg-accent text-2xl" aria-hidden="true">{intent.emoji}</span>
            <span className="text-[13px] font-bold leading-tight text-foreground">{t(intent.labelKey, intent.fallback)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function KidsIntentSheet({ open, onOpenChange }) {
  const { t } = useLocalization();
  const openIntent = useOpenIntent();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="theme-kids" data-testid="kids-intent-sheet">
        <SheetHeader>
          <SheetTitle className="text-lg font-extrabold text-foreground">{t('kids.home.intent.title', 'What sounds fun to you?')}</SheetTitle>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t('kids.common.close', 'Close')}
            className="flex size-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </SheetHeader>
        <SheetBody className="px-5 pb-6">
          <IntentTiles compact testId="kids-intent-sheet-options" onPick={(intent) => { onOpenChange(false); openIntent(intent); }} />
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
