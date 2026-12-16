import { create } from "zustand";
import { isDirty, useNotes } from "../notes/notes-store";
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
  /** Raison de la confirmation : note non enregistrable, ou onglets de projet modifiés. */
  confirm: "note" | "drafts" | null;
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
let installing = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Enregistre la note ouverte (en attendant un enregistrement déjà en cours, 5 s au plus) et
 *  l'état local des projets. Renvoie ce qui serait perdu ou à retrouver après la relance. */
async function saveWork(): Promise<"note" | "drafts" | null> {
  const notes = useNotes.getState();
  await notes.flush();
  for (let i = 0; i < 100 && useNotes.getState().note?.saving; i++) await sleep(50);
  const note = useNotes.getState().note;
  const workspace = useWorkspace.getState();
  workspace.persistNow();
  if (note && (note.saving || note.conflict || note.error || isDirty(note))) return "note";
  return workspace.hasDrafts() ? "drafts" : null;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useUpdate = create<UpdateState>((set, get) => ({
  current: null,
  kind: null,
  available: null,
  dismissed: false,
  phase: "idle",
  confirm: null,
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
    // Verrou synchrone : un double clic ne lance pas deux installations.
    if (!pending || installing) return;
    installing = true;
    try {
      // Avant le téléchargement : ce qui ne pourra pas être retrouvé après la relance.
      const blocker = await saveWork();
      if (blocker && !force) {
        set({ phase: "confirm", confirm: blocker });
        return;
      }
      set({ phase: "downloading", confirm: null, progress: null, error: null });
      let total = 0;
      let received = 0;
      await pending.download((e) => {
        if (e.event === "Started") total = e.data.contentLength ?? 0;
        else if (e.event === "Progress") {
          received += e.data.chunkLength;
          if (total > 0) set({ progress: Math.min(100, Math.round((received / total) * 100)) });
        }
      });
      // L'overlay est resté utilisable pendant le téléchargement : on réenregistre juste avant
      // l'installation, qui quitte le processus (Windows) ou précède la relance (AppImage).
      set({ phase: "installing" });
      await saveWork();
      await pending.install();
      await api.relaunch();
    } catch (e) {
      set({ phase: "error", error: message(e) });
    } finally {
      installing = false;
    }
  },

  cancel: () => set({ phase: "idle", confirm: null }),

  dismiss: () => set({ dismissed: true }),
}));
