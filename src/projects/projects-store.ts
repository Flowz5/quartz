import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import * as settingsApi from "../settings/api";
import { useMachineSettings } from "../settings/machine-store";
import * as fs from "./firestore";
import { fetchRepos } from "./github";
import { githubLost, githubToken } from "./github-store";
import { assignMissing, clonesByRepo, repoFromRemote, type Project, type Repo, type ScannedRepo } from "./model";
import { useGit } from "./git-store";
import { useWorkspace } from "./workspace/workspace-store";
import { useCreate } from "./create/create-store";

export type ProjectsView = { kind: "list" } | { kind: "add" } | { kind: "create" } | { kind: "project"; id: string };

export interface ProjectDraft {
  path: string;
  repo: string | null;
  name: string;
  notesDir: string;
}

export interface ProjectsState {
  uid: string | null;
  projects: Project[];
  /** Premier instantané Firestore reçu. */
  loaded: boolean;
  /** Chemins locaux vérifiés comme existants sur cette machine. */
  existing: Set<string>;
  view: ProjectsView;
  repos: Repo[] | null;
  /** « reconnect » si GitHub refuse le jeton ou n'est pas connecté ; sinon message. */
  reposError: string | null;
  clones: Map<string, string[]> | null;
  /** Date du dernier parcours du dossier de projets. */
  scannedAt: number | null;
  /** Clonages en cours (clé : id de projet ou `fullName`). */
  busy: Record<string, "clone">;
  error: string | null;
  resetFor(uid: string | null): void;
  resolve(): Promise<void>;
  openAdd(): Promise<void>;
  /** Écran « Créer un projet » (6d). */
  openCreate(): void;
  /** Enregistre un projet (liste + chemin local) sans changer de vue ; renvoie son id. */
  register(draft: ProjectDraft): Promise<string>;
  back(): void;
  open(id: string): void;
  confirmAdd(draft: ProjectDraft): Promise<void>;
  cloneAndAdd(repo: Repo, name: string, notesDir: string): Promise<void>;
  addFromFolder(): Promise<{ path: string; repo: string | null; name: string } | null>;
  cloneProject(id: string): Promise<void>;
  choosePath(id: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  clearError(): void;
}

const messageOf = (e: unknown): string => {
  if (typeof e === "string") return e;
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" && m ? m : String(e);
};

const baseName = (path: string) => path.replace(/[/\\]+$/, "").split(/[/\\]/).pop() ?? path;

function join(dir: string, name: string): string {
  const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
  return `${dir.replace(/[/\\]+$/, "")}${sep}${name}`;
}

async function machine(): Promise<settingsApi.MachineSettings> {
  const s = useMachineSettings.getState();
  if (!s.settings) await s.load();
  return useMachineSettings.getState().settings!;
}

async function savePath(id: string, path: string | null): Promise<void> {
  useMachineSettings.getState().set(await settingsApi.setProjectPath(id, path));
}

const scan = (dir: string) => invoke<ScannedRepo[]>("projects_scan", { dir });

/** Dossier de projets ; s'il n'est pas réglé, le demande et l'enregistre. Null si annulé. */
async function projectsDir(): Promise<string | null> {
  const s = await machine();
  if (s.projectsDir) return s.projectsDir;
  const picked = await settingsApi.pickFolder();
  if (!picked) return null;
  useMachineSettings.getState().set(await settingsApi.setPaths({ vaultPath: s.vaultPath, projectsDir: picked }));
  return picked;
}

/** Un projet non cloné sur la machine ne relance le parcours qu'au plus toutes les 5 minutes. */
const RESCAN_MS = 5 * 60_000;

let unsubscribe: (() => void) | null = null;

export const useProjects = create<ProjectsState>((set, get) => {
  /** Clone `url` dans le dossier de projets ; renvoie la destination, ou null (annulé, échec). */
  async function cloneTo(key: string, url: string, name: string): Promise<string | null> {
    const dir = await projectsDir();
    if (!dir) return null;
    const dest = join(dir, name);
    set((s) => ({ busy: { ...s.busy, [key]: "clone" }, error: null }));
    try {
      await invoke("projects_clone", { url, dest });
      return dest;
    } catch (e) {
      set({ error: messageOf(e) });
      return null;
    } finally {
      set((s) => {
        const { [key]: _, ...busy } = s.busy;
        return { busy };
      });
    }
  }

  /** Vérifie les chemins connus et attribue les clones retrouvés dans le dossier de projets. */
  async function resolvePaths(): Promise<void> {
    const { projects } = get();
    if (projects.length === 0) return;
    const s = await machine();
    const known = projects.flatMap((p) => (s.projectPaths[p.id] ? [s.projectPaths[p.id]] : []));
    const checks = known.length ? await invoke<boolean[]>("projects_check", { paths: known }) : [];
    const existing = new Set(known.filter((_, i) => checks[i]));
    set({ existing });
    const missing = projects.some((p) => p.repo && !existing.has(s.projectPaths[p.id] ?? ""));
    if (!missing || !s.projectsDir) return;
    const { clones: cached, scannedAt } = get();
    const fresh = cached && scannedAt !== null && Date.now() - scannedAt < RESCAN_MS;
    const clones = fresh ? cached : clonesByRepo(await scan(s.projectsDir));
    if (!fresh) set({ clones, scannedAt: Date.now() });
    const assigned = assignMissing(projects, s.projectPaths, existing, clones);
    for (const [id, path] of Object.entries(assigned)) {
      await savePath(id, path);
      existing.add(path);
    }
    set({ existing: new Set(existing) });
  }

  return {
    uid: null,
    projects: [],
    loaded: false,
    existing: new Set(),
    view: { kind: "list" },
    repos: null,
    reposError: null,
    clones: null,
    scannedAt: null,
    busy: {},
    error: null,

    resetFor(uid) {
      unsubscribe?.();
      unsubscribe = null;
      set({ uid, projects: [], loaded: false, view: { kind: "list" }, repos: null, clones: null, scannedAt: null, error: null });
      if (!uid) return;
      unsubscribe = fs.subscribeProjects(uid, (projects) => {
        set({ projects, loaded: true });
        void get().resolve();
      });
    },

    async resolve() {
      try {
        await resolvePaths();
      } catch (e) {
        console.error("Chemins des projets non vérifiés :", e);
      }
    },



    async openAdd() {
      // Une création en cours ou terminée non fermée reste à l'écran.
      if (useCreate.getState().form) {
        set({ view: { kind: "create" }, error: null });
        return;
      }
      set({ view: { kind: "add" }, reposError: null, error: null });
      const repos = (async () => {
        try {
          set({ repos: await fetchRepos(await githubToken()), reposError: null });
        } catch (e) {
          const code = (e as { code?: unknown } | null)?.code;
          if (code === "reconnect") githubLost();
          set({ reposError: code === "reconnect" ? "reconnect" : messageOf(e) });
        }
      })();
      const clones = (async () => {
        const dir = (await machine()).projectsDir;
        if (!dir) return;
        try {
          set({ clones: clonesByRepo(await scan(dir)), scannedAt: Date.now() });
        } catch (e) {
          console.error("Parcours du dossier de projets impossible :", e);
        }
      })();
      await Promise.all([repos, clones]);
    },

    openCreate: () => set({ view: { kind: "create" }, error: null }),
    back: () => set({ view: { kind: "list" }, error: null }),
    open: (id) => set({ view: { kind: "project", id }, error: null }),

    async register(draft) {
      const { uid } = get();
      if (!uid) throw new Error("Connectez-vous à Quartz pour ajouter un projet");
      const id = await fs.createProject(uid, { name: draft.name.trim(), repo: draft.repo, notesDir: draft.notesDir.trim() });
      await savePath(id, draft.path);
      set((s) => ({ existing: new Set([...s.existing, draft.path]) }));
      return id;
    },

    async confirmAdd(draft) {
      try {
        if (!get().uid) return;
        await get().register(draft);
        set({ view: { kind: "list" }, error: null });
      } catch (e) {
        set({ error: messageOf(e) });
      }
    },

    async cloneAndAdd(repo, name, notesDir) {
      const dest = await cloneTo(repo.fullName, repo.cloneUrl, repo.name);
      if (dest) await get().confirmAdd({ path: dest, repo: repo.fullName, name, notesDir });
    },

    async addFromFolder() {
      const path = await settingsApi.pickFolder();
      if (!path) return null;
      try {
        const repo = repoFromRemote(await invoke<string | null>("projects_remote", { path }));
        const paths = (await machine()).projectPaths;
        if (get().projects.some((p) => (repo && p.repo === repo) || paths[p.id] === path)) {
          set({ error: "Ce projet est déjà dans la liste" });
          return null;
        }
        set({ error: null });
        return { path, repo, name: baseName(path) };
      } catch (e) {
        set({ error: messageOf(e) });
        return null;
      }
    },

    async cloneProject(id) {
      const project = get().projects.find((p) => p.id === id);
      if (!project?.repo) return;
      const dest = await cloneTo(id, `https://github.com/${project.repo}.git`, project.repo.split("/")[1]);
      if (!dest) return;
      await savePath(id, dest);
      set((s) => ({ existing: new Set([...s.existing, dest]) }));
    },

    async choosePath(id) {
      const path = await settingsApi.pickFolder();
      if (!path) return;
      await savePath(id, path);
      set((s) => ({ existing: new Set([...s.existing, path]) }));
    },

    async rename(id, name) {
      const { uid } = get();
      if (!uid || !name.trim()) return;
      await fs.renameProject(uid, id, name.trim()).catch((e) => set({ error: messageOf(e) }));
    },

    /** Retire le projet de la liste. Aucun fichier n'est touché (ni dossier local, ni notes). */
    async remove(id) {
      const { uid } = get();
      if (!uid) return;
      try {
        await fs.deleteProject(uid, id);
        await savePath(id, null);
        useWorkspace.getState().forget(id);
        if (useGit.getState().projectId === id) useGit.getState().reset();
        set((s) => ({ view: s.view.kind === "project" && s.view.id === id ? { kind: "list" } : s.view }));
      } catch (e) {
        set({ error: messageOf(e) });
      }
    },

    clearError: () => set({ error: null }),
  };
});
