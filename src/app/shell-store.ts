import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SectionId } from "./sections";

interface ShellState {
  section: SectionId;
  query: string;
  setSection(id: SectionId): void;
  setQuery(q: string): void;
}

export const useShell = create<ShellState>()(
  persist(
    (set) => ({
      section: "home",
      query: "",
      setSection: (section) => set({ section }),
      setQuery: (query) => set({ query }),
    }),
    {
      name: "quartz.shell",
      // La saisie de la palette repart de zéro à chaque lancement.
      partialize: (state) => ({ section: state.section }),
    },
  ),
);
