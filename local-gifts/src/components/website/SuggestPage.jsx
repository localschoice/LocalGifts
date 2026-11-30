'use client';

/**
 * /suggest-a-local-favourite: the redesigned "Suggest a Local Favourite" page (client brief 06, 30 Nov 2026). A page of its own, like
 * the mock-up: logo + close, the form, then the confirmation. Phone = full screen; wider screens = the same column as a card on a soft
 * backdrop. Follows the consumer Light/Dark theme. The Coming Soon page opens the same form in its dialog (LocalTipDialog).
 */
import { useRouter } from 'next/navigation';
import { SuggestFavourite } from '@/components/suggest/SuggestFavourite';

export function SuggestPage() {
  const router = useRouter();
  // Close returns to where the visitor came from (menu, footer, website); opened directly it goes to the start page.
  const close = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push('/');
  };
  return (
    <main className="min-h-dvh bg-card sm:bg-muted sm:px-4 sm:py-10 sm:dark:bg-background" data-testid="suggest-page">
      <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-card sm:min-h-[calc(100dvh-5rem)] sm:overflow-hidden sm:rounded-[28px] sm:shadow-xl sm:ring-1 sm:ring-border">
        <SuggestFavourite onClose={close} onExplore={() => router.push('/discover')} />
      </div>
    </main>
  );
}
