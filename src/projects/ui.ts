import { homeDir } from "@tauri-apps/api/path";
import { useEffect, useState } from "react";

export const ROSE = "#E8A3B8";
export const ICON_BUTTON =
  "flex size-7 items-center justify-center rounded-md text-q-text-2 hover:bg-q-surface-2 hover:text-q-text";

let cachedHome: string | null = null;

/** Dossier personnel, pour raccourcir les chemins affichés en `~`. */
export function useHome(): string | null {
  const [home, setHome] = useState(cachedHome);
  useEffect(() => {
    if (cachedHome) return;
    void homeDir()
      .then((h) => setHome((cachedHome = h)))
      .catch(() => {});
  }, []);
  return home;
}
