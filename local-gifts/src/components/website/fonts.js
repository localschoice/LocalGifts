import { Caveat, Playfair_Display } from 'next/font/google';

// The public website's display face (same one the Business Sales Page and Coming Soon already used) and the chalkboard hand.
export const serif = Playfair_Display({ subsets: ['latin'], weight: ['600', '700'], display: 'swap' });
export const hand = Caveat({ subsets: ['latin'], weight: ['600'], display: 'swap' });
