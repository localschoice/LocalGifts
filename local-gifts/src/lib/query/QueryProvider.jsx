'use client';

import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

export function QueryProvider({ children }) {
  // One QueryClient per browser session, created lazily inside useState so
  // it survives re-renders but isn't shared across server requests (this
  // app is entirely client-rendered post-auth, but this is still the
  // correct pattern per TanStack Query's own Next.js App Router guidance).
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      })
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
