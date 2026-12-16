import { create } from "zustand";
import { useNotes } from "../notes/notes-store";
import { useWorkspace } from "../projects/workspace/workspace-store";
import * as api from "./api";
import { isNewer } from "./version";

export type UpdatePhase = "idle" | "confirm" | "downloading" | "installing" | "error";

interface UpdateState {
  current: string | null;
  kind: api.InstallKind | null;
  /** Version plus récente trouvée, sans `v`. */
  available: string | null;
  /** Bandeau fermé par « Plus tard » (jusqu'au prochain lancement). */
  dismissed: boolean;
  phase: UpdatePhase;
  /** Pourcentage téléchargé ; null si la taille est inconnue. */
  progress: number | null;
  error: string | null;
  /** Résultat de la dernière vérification demandée depuis les Paramètres. */
  manual: "checking" | "uptodate" | "failed" | null;
  check(manual: boolean): Promise<void>;
  install(force?: boolean): Promise<void>;
  cancel(): void;
  dismiss(): void;
}

// Mise à jour trouvée par le plugin (Windows, AppImage), gardée pour `install`.
let pending: api.Update | null = null;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useUpdate = create<UpdateState>((set, get) => ({
  current: null,
  kind: null,
  available: null,
  dismissed: false,
  phase: "idle",
  progress: null,
  error: null,
  manual: null,

  async check(manual) {
    if (manual) set({ manual: "checking" });
    try {
      if (!get().kind) {
        const info = await api.getUpdateInfo();
        set({ current: info.version, kind: info.kind });
      }
      const { kind, current } = get();
      if (kind === "dev" || !current) {
        if (manual) set({ manual: "uptodate" });
        return;
      }
      let latest: string | null;
      if (kind === "package") {
        latest = await api.getLatestVersion();
      } else {
        const update = await api.checkUpdate();
        latest = update?.version ?? null;
        if (update && latest && isNewer(latest, current)) pending = update;
      }
      const found = latest && isNewer(latest, current) ? latest.replace(/^v/, "") : null;
      if (found) set({ available: found });
      if (manual) set({ manual: found ? null : "uptodate", dismissed: found ? false : get().dismissed });
    } catch (e) {
      // Vérification automatique : silencieuse, nouvel essai au prochain tour.
      if (manual) set({ manual: "failed" });
      else console.warn("Vérification des mises à jour impossible :", e);
    }
  },

  async install(force = false) {
    if (!pending || get().phase === "downloading" || get().phase === "installing") return;
    await useNotes.getState().flush();
    const workspace = useWorkspace.getState();
    workspace.persistNow();
    if (workspace.hasDrafts() && !force) {
      set({ phase: "confirm" });
      return;
    }
    set({ phase: "downloading", progress: null, error: null });
    let total = 0;
    let received = 0;
    try {
      await pending.downloadAndInstall((e) => {
        if (e.event === "Started") total = e.data.contentLength ?? 0;
        else if (e.event === "Progress") {
          received += e.data.chunkLength;
          if (total > 0) set({ progress: Math.min(100, Math.round((received / total) * 100)) });
        } else if (e.event === "Finished") set({ phase: "installing" });
      });
      set({ phase: "installing" });
      await api.relaunch();
    } catch (e) {
      set({ phase: "error", error: message(e) });
    }
  },

  cancel: () => set({ phase: "idle" }),

  dismiss: () => set({ dismissed: true }),
}));
