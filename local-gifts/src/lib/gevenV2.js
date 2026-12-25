/**
 * Geven page V2 (brief "Geven | UI & Stories Update V2", Dec 2026) stays in preview until the client approves it (clarifications
 * 24 Dec 2026). Switched on with NEXT_PUBLIC_GEVEN_V2=1 (set at build time); unset = the previous Give page (GiveEntryScreenV1).
 */
export const GEVEN_V2 = process.env.NEXT_PUBLIC_GEVEN_V2 === '1';
