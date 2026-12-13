import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Masque la fenêtre overlay (commande Rust `hide_overlay`). */
export function hideOverlay(): Promise<void> {
  return invoke("hide_overlay");
}

/** Appelle `cb` à chaque affichage de l'overlay ; renvoie la fonction de désabonnement. */
export function onOverlayShown(cb: () => void): Promise<() => void> {
  return listen("overlay-shown", () => cb());
}
