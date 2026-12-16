import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Zone de la page, en pixels logiques de la fenêtre. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Page intégrée disponible (Linux) ; sinon, le navigateur système. */
export const supported = () => invoke<boolean>("browser_supported");
export const show = (url: string | null, r: Rect) => invoke<void>("browser_show", { url, ...r });
export const hide = () => invoke<void>("browser_hide");
export const navigate = (url: string) => invoke<void>("browser_navigate", { url });
export const reload = () => invoke<void>("browser_reload");
export const focusPage = () => invoke<void>("browser_focus");
/** Précédent/suivant dans l'historique de la page. */
export const back = () => invoke<void>("browser_back");
export const forward = () => invoke<void>("browser_forward");

export type BrowserEventName = "loading" | "history" | "key" | "download" | "media-off" | "crashed";

export function onBrowserEvent<T>(name: BrowserEventName, cb: (payload: T) => void): Promise<() => void> {
  return listen<T>(`browser://${name}`, (e) => cb(e.payload));
}
