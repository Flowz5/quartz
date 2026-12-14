import { create } from "zustand";

const FLASH_MS = 1500;
let flashTimer: ReturnType<typeof setTimeout> | undefined;

interface PaletteState {
  /** Ligne sélectionnée (suit l'id, pas l'index, pour ne pas sauter quand des résultats arrivent). */
  selectedId: string | null;
  /** Index dans les actions secondaires ouvertes ; null = fermées. */
  secondary: number | null;
  /** Indication brève (« Copié »). */
  flash: string | null;
  select(id: string | null): void;
  openSecondary(): void;
  moveSecondary(delta: 1 | -1, count: number): void;
  closeSecondary(): void;
  showFlash(text: string): void;
}

export const usePalette = create<PaletteState>((set) => ({
  selectedId: null,
  secondary: null,
  flash: null,
  select: (selectedId) => set({ selectedId }),
  openSecondary: () => set({ secondary: 0 }),
  moveSecondary: (delta, count) =>
    set(({ secondary }) => ({ secondary: secondary === null ? null : (secondary + delta + count) % count })),
  closeSecondary: () => set({ secondary: null }),
  showFlash: (flash) => {
    clearTimeout(flashTimer);
    set({ flash });
    flashTimer = setTimeout(() => set({ flash: null }), FLASH_MS);
  },
}));
