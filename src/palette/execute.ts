import { useShell } from "../app/shell-store";
import { usePaletteHistory } from "./history";
import { usePalette } from "./palette-store";
import type { PaletteAction, PaletteItem } from "./types";

/** Lance une action d'un résultat : historique, exécution, puis saisie vidée ou indication. */
export async function executeItem(item: PaletteItem, action: PaletteAction): Promise<void> {
  const palette = usePalette.getState();
  palette.closeSecondary();
  if (!item.volatile) usePaletteHistory.getState().record(item.id);
  try {
    await action.run();
  } catch (e) {
    console.error(e);
    palette.showFlash("Échec de l'action");
    return;
  }
  if (action.keepQuery) palette.showFlash(action.feedback ?? "Fait");
  else useShell.getState().setQuery("");
}
