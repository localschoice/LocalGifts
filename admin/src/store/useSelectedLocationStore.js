import { create } from "zustand";
import { persist } from "zustand/middleware";

// Which of the partner's (possibly several) locations Business OS pages are
// currently scoped to. Global so every page under /business reads the same
// value without prop drilling; persisted so a refresh keeps the choice.
export const useSelectedLocationStore = create(
  persist(
    (set) => ({
      selectedLocationId: null,
      setSelectedLocationId: (id) => set({ selectedLocationId: id }),
    }),
    { name: "business-selected-location" }
  )
);
