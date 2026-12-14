import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SectionId } from "./sections";

export type SettingsGroupId = "general" | "chemins" | "comptes" | "apparence";

interface ShellState {
  section: SectionId;
  query: string;
  /** Groupe des Paramètres vers lequel défiler (posé par la palette). */
  settingsTarget: SettingsGroupId | null;
  setSection(id: SectionId): void;
  setQuery(q: string): void;
  openSettings(group: SettingsGroupId): void;
  clearSettingsTarget(): void;
}

export const useShell = create<ShellState>()(
  persist(
    (set) => ({
      section: "home",
      query: "",
      settingsTarget: null,
      setSection: (section) => set({ section }),
      setQuery: (query) => set({ query }),
      openSettings: (group) => set({ section: "settings", settingsTarget: group }),
      clearSettingsTarget: () => set({ settingsTarget: null }),
    }),
    {
      name: "quartz.shell",
      // La saisie de la palette repart de zéro à chaque lancement.
      partialize: (state) => ({ section: state.section }),
    },
  ),
);
