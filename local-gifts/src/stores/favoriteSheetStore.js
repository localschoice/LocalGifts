import { create } from 'zustand';

/**
 * Review #10 - which Gift the "Save to favorites" sheet is open for.
 * `mode: 'create'` is the first heart tap (choose how to save); `mode: 'edit'`
 * changes the person / occasion link of a favorite that is already saved.
 * Not persisted: it only drives one sheet, mounted once for the whole app.
 */
export const useFavoriteSheetStore = create((set) => ({
  target: null, // { type: 'gift', id, mode: 'create'|'edit', person_name?, occasion_key? }
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}));
