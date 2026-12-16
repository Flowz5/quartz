import { onOverlayShown, quitApp } from "../app/overlay";
import { useShell } from "../app/shell-store";
import { useMachineSettings } from "../settings/machine-store";
import { onQuitRequested, onVaultChanged } from "./api";
import { useNotes } from "./notes-store";

/** Branche les notes sur le reste de l'application. À appeler une fois au démarrage ;
 *  renvoie la fonction qui défait tout (tests). */
export function initNotes(): () => void {
  const cleanups: (() => void)[] = [];
  const later = (p: Promise<() => void>) => {
    let disposed = false;
    p.then((fn) => (disposed ? fn() : cleanups.push(fn)));
    cleanups.push(() => (disposed = true));
  };
  const notes = () => useNotes.getState();

  // Vault relue quand les réglages arrivent ou que son chemin change.
  cleanups.push(
    useMachineSettings.subscribe((s, prev) => {
      if (s.settings && (!prev.settings || s.settings.vaultPath !== prev.settings.vaultPath)) void notes().refresh();
    }),
  );
  if (useMachineSettings.getState().settings) void notes().refresh();

  later(onVaultChanged((paths) => void notes().diskChanged(paths)));
  later(
    onOverlayShown(() => {
      if (notes().status === "missing") void notes().refresh();
    }),
  );
  later(
    onQuitRequested(() => {
      void notes()
        .flush()
        .finally(() => void quitApp());
    }),
  );

  const onBlur = () => void notes().flush();
  window.addEventListener("blur", onBlur);
  cleanups.push(() => window.removeEventListener("blur", onBlur));

  cleanups.push(
    useShell.subscribe((s, prev) => {
      if (prev.section === "notes" && s.section !== "notes") void notes().flush();
    }),
  );

  // Première fois que la vault est prête : rouvre la dernière note si elle existe encore.
  let reopened = false;
  cleanups.push(
    useNotes.subscribe((s) => {
      if (reopened || s.status !== "ready") return;
      reopened = true;
      if (s.lastPath && !s.note && s.entries.some((e) => !e.dir && e.path === s.lastPath)) void s.open(s.lastPath);
    }),
  );

  return () => {
    for (const c of cleanups.splice(0)) c();
  };
}
