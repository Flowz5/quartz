import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { SectionId } from "./sections";

/** Masque la fenêtre overlay (commande Rust `hide_overlay`). */
export function hideOverlay(): Promise<void> {
  return invoke("hide_overlay");
}

/** Quitte Quartz (commande Rust `quit_app`). */
export function quitApp(): Promise<void> {
  return invoke("quit_app");
}

/** Appelle `cb` à chaque affichage de l'overlay ; renvoie la fonction de désabonnement. */
export function onOverlayShown(cb: () => void): Promise<() => void> {
  return listen("overlay-shown", () => cb());
}

/** Appelle `cb` quand Rust demande d'ouvrir une section (menu de l'icône système). */
export function onOpenSection(cb: (id: SectionId) => void): Promise<() => void> {
  return listen<SectionId>("open-section", (e) => cb(e.payload));
}
