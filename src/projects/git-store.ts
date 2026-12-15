import { create } from "zustand";
import { gitFetch, gitInfo, type GitInfo } from "./git-api";
import { githubLost, githubToken, useGithub } from "./github-store";
import { fetchPulls, type Pull } from "./pulls";

/** Écart minimal entre deux `fetch` automatiques d'un même projet. */
const FETCH_EVERY = 300_000;

export interface GitState {
  projectId: string | null;
  repo: string | null;
  /** undefined : pas encore lu ; null : pas un dépôt Git. */
  info: GitInfo | null | undefined;
  error: string | null;
  fetching: boolean;
  /** Dernier `fetch` réussi (ms). */
  fetchedAt: number | null;
  fetchError: string | null;
  pulls: Pull[] | null;
  pullsError: string | null;
  load(id: string, repo: string | null): Promise<void>;
  refresh(): Promise<void>;
  fetchRemote(force: boolean): Promise<void>;
  loadPulls(): Promise<void>;
  reset(): void;
}

const EMPTY = {
  projectId: null,
  repo: null,
  info: undefined,
  error: null,
  fetching: false,
  fetchedAt: null,
  fetchError: null,
  pulls: null,
  pullsError: null,
};

/** Par projet : dernier essai et dernier succès de `fetch` (gardés en changeant de projet). */
const tried = new Map<string, number>();
const fetched = new Map<string, number>();

const messageOf = (e: unknown): string => {
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" && m ? m : String(e);
};

export const useGit = create<GitState>((set, get) => ({
  ...EMPTY,

  async load(id, repo) {
    if (get().projectId !== id) set({ ...EMPTY, projectId: id, repo, fetchedAt: fetched.get(id) ?? null });
    else set({ repo });
    await Promise.all([
      (async () => {
        await get().refresh();
        await get().fetchRemote(false);
      })(),
      get().loadPulls(),
    ]);
  },

  async refresh() {
    const id = get().projectId;
    if (!id) return;
    try {
      const info = await gitInfo(id);
      if (get().projectId === id) set({ info, error: null });
    } catch (e) {
      if (get().projectId === id) set({ error: messageOf(e) });
    }
  },

  async fetchRemote(force) {
    const { projectId: id, info, fetching } = get();
    if (!id || !info || fetching) return;
    const last = tried.get(id);
    if (!force && last !== undefined && Date.now() - last < FETCH_EVERY) return;
    tried.set(id, Date.now());
    set({ fetching: true });
    try {
      await gitFetch(id);
      fetched.set(id, Date.now());
      if (get().projectId !== id) return;
      set({ fetchedAt: fetched.get(id)!, fetchError: null });
      await get().refresh();
    } catch (e) {
      if (get().projectId === id) set({ fetchError: messageOf(e) });
    } finally {
      if (get().projectId === id) set({ fetching: false });
    }
  },

  async loadPulls() {
    const { projectId: id, repo } = get();
    if (!id || !repo || !useGithub.getState().connected) {
      set({ pulls: null, pullsError: null });
      return;
    }
    try {
      const pulls = await fetchPulls(await githubToken(), repo);
      if (get().projectId === id) set({ pulls, pullsError: null });
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === "reconnect") githubLost();
      if (get().projectId === id) set({ pulls: null, pullsError: messageOf(e) });
    }
  },

  reset: () => set(EMPTY),
}));
