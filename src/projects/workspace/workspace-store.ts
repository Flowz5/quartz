import { create } from "zustand";
import * as api from "../files-api";
import { useGit } from "../git-store";
import type { DirEntry } from "../files-api";
import { isBinaryError, parseStoredWorkspace, pushRecent, type StoredWorkspace } from "./model";

/** Version du fichier sur laquelle repose l'onglet (et son brouillon). */
export interface FileState {
  text: string;
  hash: string;
  crlf: boolean;
  bom: boolean;
}

export type TabState = "loading" | "ready" | "binary" | "conflict" | "deleted" | "error";

export interface Tab {
  path: string;
  file: FileState | null;
  /** Texte modifié non enregistré ; null si identique au fichier. */
  draft: string | null;
  state: TabState;
  message: string | null;
  /** Enregistré depuis la dernière modification. */
  saved: boolean;
}

export type FixedTab = "overview" | "notes";

export interface WorkspaceState {
  projectId: string | null;
  tabs: Tab[];
  /** Onglet de fichier actif ; null = un onglet fixe (`fixed`). */
  active: string | null;
  /** Onglet fixe montré quand aucun fichier n'est actif. */
  fixed: FixedTab;
  expanded: string[];
  /** Contenu des dossiers listés (`""` = racine). */
  dirs: Record<string, DirEntry[] | "error">;
  index: { files: string[]; truncated: boolean } | null;
  indexing: boolean;
  recent: string[];
  /** Onglet modifié dont la fermeture attend une confirmation. */
  closing: string | null;
  load(projectId: string): Promise<void>;
  toggleDir(dir: string): Promise<void>;
  refreshDirs(): Promise<void>;
  openFile(path: string): Promise<void>;
  activate(path: string | null): Promise<void>;
  showNotes(): void;
  edit(path: string, text: string): void;
  save(path: string): Promise<void>;
  requestClose(path: string): void;
  close(path: string): void;
  cancelClose(): void;
  recheck(paths?: string[]): Promise<void>;
  keepDisk(path: string): Promise<void>;
  keepMine(path: string): Promise<void>;
  indexFiles(): Promise<void>;
  forget(projectId: string): void;
  /** Un onglet a des modifications non enregistrées. */
  hasDrafts(): boolean;
  /** Écrit tout de suite l'état local en attente (avant une mise à jour). */
  persistNow(): void;
}

/** Brouillon au-delà duquel il n'est gardé qu'en mémoire. */
const DRAFT_MAX = 1_048_576;
const PERSIST_DELAY = 500;

const storageKey = (id: string) => `quartz.project.${id}`;
const codeOf = (e: unknown) => (e as { code?: unknown } | null)?.code;
const messageOf = (e: unknown): string => {
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" && m ? m : String(e);
};

const EMPTY = {
  projectId: null,
  tabs: [] as Tab[],
  active: null,
  fixed: "overview" as FixedTab,
  expanded: [] as string[],
  dirs: {} as Record<string, DirEntry[] | "error">,
  index: null,
  indexing: false,
  recent: [] as string[],
  closing: null,
};

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export const useWorkspace = create<WorkspaceState>((set, get) => {
  const patchTab = (path: string, patch: Partial<Tab>) =>
    set((s) => ({ tabs: s.tabs.map((t) => (t.path === path ? { ...t, ...patch } : t)) }));
  const tabOf = (path: string) => get().tabs.find((t) => t.path === path);

  function stored(): StoredWorkspace {
    const s = get();
    return {
      tabs: s.tabs.map((t) =>
        t.draft !== null && t.file && t.draft.length <= DRAFT_MAX
          ? { path: t.path, draft: { text: t.draft, baseHash: t.file.hash, crlf: t.file.crlf, bom: t.file.bom } }
          : { path: t.path },
      ),
      active: s.active,
      expanded: s.expanded,
      recent: s.recent,
    };
  }

  let pendingFor: string | null = null;

  /** Écrit tout de suite l'état local en attente (changement de projet). */
  function flush() {
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = null;
    if (pendingFor && get().projectId === pendingFor) localStorage.setItem(storageKey(pendingFor), JSON.stringify(stored()));
    pendingFor = null;
  }

  /** Écriture différée de l'état local (onglets, brouillons, dossiers dépliés). */
  function persist() {
    const id = get().projectId;
    if (!id) return;
    if (persistTimer) clearTimeout(persistTimer);
    pendingFor = id;
    persistTimer = setTimeout(flush, PERSIST_DELAY);
  }

  async function listInto(dir: string) {
    const id = get().projectId;
    if (!id) return;
    let entries: DirEntry[] | "error";
    try {
      entries = await api.listDir(id, dir);
    } catch {
      entries = "error";
    }
    if (get().projectId === id) set((s) => ({ dirs: { ...s.dirs, [dir]: entries } }));
  }

  /** Lit le fichier d'un onglet ; garde le brouillon s'il y en a un. */
  async function readTab(path: string) {
    const id = get().projectId;
    if (!id) return;
    try {
      const file = await api.readFile(id, path);
      if (get().projectId !== id) return;
      patchTab(path, { file, state: "ready", message: null });
    } catch (e) {
      if (get().projectId !== id) return;
      if (isBinaryError(e)) patchTab(path, { state: "binary", message: messageOf(e) });
      else if (codeOf(e) === "not-found") patchTab(path, { state: "deleted", message: null });
      else patchTab(path, { state: "error", message: messageOf(e) });
    }
  }

  async function write(path: string, text: string, expected: string | null, file: FileState) {
    const id = get().projectId!;
    try {
      const hash = await api.writeFile(id, path, text, expected, file.crlf, file.bom);
      // Une frappe pendant l'enregistrement reste un brouillon.
      const draft = tabOf(path)?.draft;
      patchTab(path, {
        file: { ...file, text, hash },
        draft: draft === text ? null : (draft ?? null),
        state: "ready",
        message: null,
        saved: draft === text,
      });
      if (useGit.getState().projectId === id) void useGit.getState().refresh();
    } catch (e) {
      const code = codeOf(e);
      if (code === "conflict") patchTab(path, { state: "conflict", message: null });
      else if (code === "not-found") patchTab(path, { state: "deleted", message: null });
      else patchTab(path, { message: messageOf(e) });
    }
    persist();
  }

  return {
    ...EMPTY,

    async load(projectId) {
      flush();
      const saved = parseStoredWorkspace(localStorage.getItem(storageKey(projectId)));
      set({
        ...EMPTY,
        projectId,
        expanded: saved.expanded,
        recent: saved.recent,
        active: saved.tabs.some((t) => t.path === saved.active) ? saved.active : null,
        tabs: saved.tabs.map((t) => ({ path: t.path, file: null, draft: t.draft?.text ?? null, state: "loading", message: null, saved: false })),
      });
      await Promise.all([
        ...["", ...saved.expanded].map(listInto),
        ...saved.tabs.map(async (t) => {
          await readTab(t.path);
          const d = t.draft;
          const tab = tabOf(t.path);
          if (!d || !tab) return;
          // Supprimé depuis : la base du brouillon permet de le recréer tel quel.
          if (tab.state === "deleted" && !tab.file) {
            patchTab(t.path, { file: { text: "", hash: d.baseHash, crlf: d.crlf, bom: d.bom } });
            return;
          }
          // Brouillon posé sur une version qui a changé depuis : conflit, rien n'est écrasé.
          if (tab.state === "ready" && tab.file && tab.file.hash !== d.baseHash) {
            patchTab(t.path, { state: "conflict", file: { ...tab.file, hash: d.baseHash, crlf: d.crlf, bom: d.bom } });
          }
        }),
      ]);
    },

    async toggleDir(dir) {
      if (get().expanded.includes(dir)) {
        set((s) => ({ expanded: s.expanded.filter((d) => d !== dir) }));
        persist();
        return;
      }
      set((s) => ({ expanded: [...s.expanded, dir] }));
      persist();
      await listInto(dir);
    },

    async refreshDirs() {
      await Promise.all(["", ...get().expanded].map(listInto));
    },

    async openFile(path) {
      set((s) => ({ recent: pushRecent(s.recent, path) }));
      if (tabOf(path)) {
        await get().activate(path);
        return;
      }
      set((s) => ({
        tabs: [...s.tabs, { path, file: null, draft: null, state: "loading", message: null, saved: false }],
        active: path,
      }));
      persist();
      await readTab(path);
    },

    async activate(path) {
      set(path === null ? { active: null, fixed: "overview" } : { active: path });
      persist();
      if (path) await get().recheck([path]);
    },

    showNotes() {
      set({ active: null, fixed: "notes" });
      persist();
    },

    edit(path, text) {
      const tab = tabOf(path);
      if (!tab?.file) return;
      patchTab(path, { draft: text === tab.file.text ? null : text, saved: false });
      persist();
    },

    async save(path) {
      const tab = tabOf(path);
      if (!tab?.file || tab.draft === null || tab.state !== "ready") return;
      await write(path, tab.draft, tab.file.hash, tab.file);
    },

    requestClose(path) {
      if (tabOf(path)?.draft != null) set({ closing: path });
      else get().close(path);
    },

    close(path) {
      set((s) => {
        const i = s.tabs.findIndex((t) => t.path === path);
        const tabs = s.tabs.filter((t) => t.path !== path);
        const active = s.active === path ? (tabs[Math.max(0, i - 1)]?.path ?? null) : s.active;
        return { tabs, active, closing: null };
      });
      persist();
    },

    cancelClose: () => set({ closing: null }),

    async recheck(paths) {
      const id = get().projectId;
      if (!id) return;
      const targets = get().tabs.filter(
        (t) => t.file && ["ready", "conflict", "deleted"].includes(t.state) && (!paths || paths.includes(t.path)),
      );
      if (targets.length === 0) return;
      let hashes: (string | null)[];
      try {
        hashes = await api.statFiles(id, targets.map((t) => t.path));
      } catch {
        return;
      }
      if (get().projectId !== id) return;
      await Promise.all(
        targets.map(async (t, i) => {
          const current = tabOf(t.path);
          if (!current?.file) return;
          const disk = hashes[i];
          if (disk === null) patchTab(t.path, { state: "deleted" });
          else if (disk === current.file.hash) patchTab(t.path, { state: "ready" });
          else if (current.draft === null) await readTab(t.path);
          else patchTab(t.path, { state: "conflict" });
        }),
      );
    },

    async keepDisk(path) {
      patchTab(path, { draft: null });
      await readTab(path);
      persist();
    },

    async keepMine(path) {
      const id = get().projectId;
      const tab = tabOf(path);
      if (!id || !tab?.file || tab.draft === null) return;
      let disk: string | null;
      try {
        [disk] = await api.statFiles(id, [path]);
      } catch (e) {
        patchTab(path, { message: messageOf(e) });
        return;
      }
      await write(path, tab.draft, disk, tab.file);
    },

    async indexFiles() {
      const id = get().projectId;
      if (!id) return;
      set({ indexing: true });
      try {
        const index = await api.listFiles(id);
        if (get().projectId === id) set({ index });
      } catch (e) {
        console.error("Liste des fichiers du projet impossible :", e);
      } finally {
        if (get().projectId === id) set({ indexing: false });
      }
    },

    hasDrafts: () => get().tabs.some((t) => t.draft !== null),

    persistNow: () => flush(),

    forget(projectId) {
      localStorage.removeItem(storageKey(projectId));
      if (get().projectId === projectId) {
        if (persistTimer) clearTimeout(persistTimer);
        persistTimer = null;
        pendingFor = null;
        set(EMPTY);
      }
    },
  };
});
