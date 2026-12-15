import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import * as notesApi from "../../notes/api";
import { useMachineSettings } from "../../settings/machine-store";
import { createRepo, getRepo, type CreatedRepo } from "../github";
import { githubLost, githubToken, useGithub } from "../github-store";
import { useProjects } from "../projects-store";
import { STEPS, gitignoreFor, nameError, readmeFor, type StepId, type Template } from "./model";

export interface CreateForm {
  name: string;
  description: string;
  private: boolean;
  template: Template;
  notesDir: string;
}

export type StepState = "pending" | "running" | "done" | "failed" | "skipped";

export interface CreateState {
  /** Formulaire de la création affichée ; null : aucune. */
  form: CreateForm | null;
  steps: Record<StepId, StepState>;
  /** Message de l'étape échouée. */
  error: string | null;
  /** Refus avant de commencer. */
  formError: string | null;
  checking: boolean;
  path: string | null;
  repo: CreatedRepo | null;
  projectId: string | null;
  start(form: CreateForm): Promise<void>;
  retry(): Promise<void>;
  close(): void;
}

const PENDING: Record<StepId, StepState> = { dir: "pending", git: "pending", github: "pending", push: "pending", notes: "pending", list: "pending" };

const EMPTY = { form: null, steps: PENDING, error: null, formError: null, checking: false, path: null, repo: null, projectId: null };

const messageOf = (e: unknown): string => {
  if (typeof e === "string") return e;
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" && m ? m : String(e);
};
const codeOf = (e: unknown) => (e as { code?: unknown } | null)?.code;

function joinPath(dir: string, name: string): string {
  const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
  return `${dir.replace(/[\\/]+$/, "")}${sep}${name}`;
}

export const useCreate = create<CreateState>((set, get) => {
  /** Exécute une étape ; renvoie faux si elle a échoué (la suite s'arrête). */
  async function step(id: StepId, run: () => Promise<StepState | void>): Promise<boolean> {
    set((s) => ({ steps: { ...s.steps, [id]: "running" } }));
    try {
      const state = (await run()) ?? "done";
      set((s) => ({ steps: { ...s.steps, [id]: state } }));
      return true;
    } catch (e) {
      if (codeOf(e) === "reconnect") githubLost();
      set((s) => ({ steps: { ...s.steps, [id]: "failed" }, error: messageOf(e) }));
      return false;
    }
  }

  const RUN: Record<StepId, () => Promise<StepState | void>> = {
    dir: async () => {
      await invoke("create_dir", { path: get().path });
    },
    git: async () => {
      const f = get().form!;
      await invoke("create_init", { path: get().path, readme: readmeFor(f.name, f.description), gitignore: gitignoreFor(f.template) });
    },
    github: async () => {
      const f = get().form!;
      const token = await githubToken();
      // Reprise : le dépôt a pu être créé avant l'échec (vérifié absent au départ).
      const repo =
        (await getRepo(token, `${useGithub.getState().login}/${f.name}`)) ??
        (await createRepo(token, { name: f.name, description: f.description.trim(), private: f.private }));
      set({ repo });
      await invoke("create_origin", { path: get().path, url: repo.cloneUrl });
    },
    push: async () => {
      await invoke("create_push", { path: get().path });
    },
    notes: async () => {
      if (!useMachineSettings.getState().settings?.vaultPath) return "skipped";
      try {
        await notesApi.createDir(get().form!.notesDir.trim());
      } catch (e) {
        if (codeOf(e) !== "already-exists") throw e;
      }
    },
    list: async () => {
      const { form, path, repo } = get();
      const id = await useProjects.getState().register({
        path: path!,
        repo: repo!.fullName.toLowerCase(),
        name: form!.name,
        notesDir: form!.notesDir.trim(),
      });
      set({ projectId: id });
    },
  };

  /** Lance les étapes à partir de la première non faite. */
  async function runFrom() {
    set({ error: null });
    for (const { id } of STEPS) {
      const state = get().steps[id];
      if (state === "done" || state === "skipped") continue;
      if (!(await step(id, RUN[id]))) return;
    }
  }

  async function check(form: CreateForm): Promise<string | null> {
    const invalid = nameError(form.name);
    if (invalid) return invalid;
    const { connected, login } = useGithub.getState();
    if (!connected || !login) return "Connecter GitHub";
    const dir = useMachineSettings.getState().settings?.projectsDir;
    if (!dir) return "Choisir le dossier de projets";
    const path = joinPath(dir, form.name);
    const [exists] = await invoke<boolean[]>("projects_check", { paths: [path] });
    if (exists) return "Ce dossier existe déjà";
    const fullName = `${login}/${form.name}`;
    if (await getRepo(await githubToken(), fullName)) return "Ce dépôt existe déjà sur GitHub";
    if (useProjects.getState().projects.some((p) => p.repo === fullName.toLowerCase())) return "Ce projet est déjà dans la liste";
    set({ path });
    return null;
  }

  return {
    ...EMPTY,

    async start(form) {
      if (get().checking || Object.values(get().steps).includes("running")) return;
      set({ ...EMPTY, checking: true });
      let refused: string | null;
      try {
        refused = await check(form);
      } catch (e) {
        if (codeOf(e) === "reconnect") githubLost();
        refused = messageOf(e);
      }
      if (refused) {
        set({ checking: false, formError: refused, path: null });
        return;
      }
      set({ checking: false, form });
      await runFrom();
    },

    async retry() {
      if (!get().form || Object.values(get().steps).includes("running")) return;
      await runFrom();
    },

    close() {
      if (Object.values(get().steps).includes("running")) return;
      set(EMPTY);
    },
  };
});
