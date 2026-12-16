import { useUpdate } from "./update-store";

/** Toutes les 6 h. */
export const CHECK_INTERVAL = 6 * 60 * 60 * 1000;

/** Vérifie au démarrage puis toutes les 6 h (rien pour un binaire de développement). */
export function initUpdates(): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  let disposed = false;
  void useUpdate
    .getState()
    .check(false)
    .then(() => {
      if (disposed || useUpdate.getState().kind === "dev") return;
      timer = setInterval(() => void useUpdate.getState().check(false), CHECK_INTERVAL);
    });
  return () => {
    disposed = true;
    if (timer) clearInterval(timer);
  };
}
