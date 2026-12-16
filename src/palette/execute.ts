import { useShell } from "../app/shell-store";
import { usePaletteHistory } from "./history";
import { usePalette } from "./palette-store";
import type { PaletteAction, PaletteItem } from "./types";

/** Échec d'une action avec un message pour l'utilisateur (« Non créé : … ») ; la saisie est gardée. */
export class PaletteError extends Error {}

/** Lance une action d'un résultat : historique, exécution, puis saisie vidée ou indication. */
export async function executeItem(item: PaletteItem, action: PaletteAction): Promise<void> {
  const palette = usePalette.getState();
  palette.closeSecondary();
  if (!item.volatile) usePaletteHistory.getState().record(item.id);
  try {
    await action.run();
  } catch (e) {
    console.error(e);
    palette.showFlash(e instanceof PaletteError ? e.message : "Échec de l'action");
    return;
  }
  if (action.keepQuery) palette.showFlash(action.feedback ?? "Fait");
  else useShell.getState().setQuery("");
}
