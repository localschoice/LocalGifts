'use client';

/** Hands the server-read website phase to the public pages, and the link targets that change with it. */
import { createContext, useContext } from 'react';
import { WEBSITE_PHASE } from '@/lib/websitePhase';

const WebsitePhaseContext = createContext(WEBSITE_PHASE.PRE_LAUNCH);

export function WebsitePhaseProvider({ phase, children }) {
  return <WebsitePhaseContext.Provider value={phase}>{children}</WebsitePhaseContext.Provider>;
}

/** Where "see the Gifts" goes: Coming Soon before launch, Discover once LIVE (Coming Soon then leaves the navigation). */
export function useGiftsLink() {
  const live = useContext(WebsitePhaseContext) === WEBSITE_PHASE.LIVE;
  return { live, href: live ? '/discover' : '/coming-soon' };
}
