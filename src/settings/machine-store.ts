import { create } from "zustand";
import { getMachineSettings, type MachineSettings } from "./api";

interface MachineSettingsState {
  /** Dernière valeur connue des réglages de cette machine (null avant le premier chargement). */
  settings: MachineSettings | null;
  load(): Promise<void>;
  set(settings: MachineSettings): void;
}

/** Réglages machine partagés hors de l'onglet Paramètres (palette). */
export const useMachineSettings = create<MachineSettingsState>((set) => ({
  settings: null,
  load: async () => set({ settings: await getMachineSettings() }),
  set: (settings) => set({ settings }),
}));
