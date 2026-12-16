import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useMachineSettings } from "../settings/machine-store";
import * as api from "./api";
import type { NoteContent, VaultEntry } from "./api";

export type VaultStatus = "unset" | "loading" | "missing" | "ready";

export interface OpenNote {
  path: string;
  text: string;
  /** Dernier texte écrit sur le disque (ou lu). */
  savedText: string;
  hash: string;
  crlf: boolean;
  bom: boolean;
  /** Fichier non UTF-8 : jamais réécrit. */
  readOnly: boolean;
  /** Modifié ailleurs pendant qu'on avait des changements. */
  conflict: boolean;
  /** Supprimé ailleurs. */
  deleted: boolean;
  saving: boolean;
  /** Dernière erreur d'enregistrement. */
  error: string | null;
}

interface NotesState {
  status: VaultStatus;
  entries: VaultEntry[];
  note: OpenNote | null;
  /** Dernière note ouverte sur cette machine (seul champ persisté). */
  lastPath: string | null;
  /** Champ de création en place affiché dans l'arborescence. */
  creating: { parent: string; kind: "note" | "dir" } | null;
  refresh(): Promise<void>;
  open(path: string): Promise<void>;
  edit(text: string): void;
  flush(): Promise<void>;
  diskChanged(paths: string[]): Promise<void>;
  keepDisk(): Promise<void>;
  keepMine(): Promise<void>;
  recreate(): Promise<void>;
  close(): void;
  createNote(path: string): Promise<void>;
  createDir(path: string): Promise<void>;
  trash(path: string): Promise<void>;
  startCreate(parent: string, kind: "note" | "dir"): void;
  cancelCreate(): void;
}

export const SAVE_DELAY = 500;

export const isDirty = (n: OpenNote) => n.text !== n.savedText;

let saveTimer: ReturnType<typeof setTimeout> | undefined;

function cancelSave() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
}

function fromContent(path: string, c: NoteContent): OpenNote {
  return {
    path,
    text: c.text,
    savedText: c.text,
    hash: c.hash,
    crlf: c.crlf,
    bom: c.bom,
    readOnly: false,
    conflict: false,
    deleted: false,
    saving: false,
    error: null,
  };
}

export const useNotes = create<NotesState>()(
  persist(
    (set, get) => {
      /** Met à jour la note ouverte si c'est toujours `path`. */
      const patch = (path: string, p: Partial<OpenNote>) =>
        set(({ note }) => (note && note.path === path ? { note: { ...note, ...p } } : {}));

      const schedule = () => {
        cancelSave();
        saveTimer = setTimeout(() => {
          saveTimer = undefined;
          void get().flush();
        }, SAVE_DELAY);
      };

      const canSave = (n: OpenNote | null): n is OpenNote =>
        n !== null && !n.readOnly && !n.conflict && !n.deleted;

      return {
        status: "loading",
        entries: [],
        note: null,
        lastPath: null,
        creating: null,

        async refresh() {
          const settings = useMachineSettings.getState().settings;
          if (!settings) return;
          if (!settings.vaultPath) {
            set({ status: "unset", entries: [] });
            return;
          }
          try {
            set({ status: "ready", entries: await api.listVault() });
          } catch (e) {
            if (api.vaultErrorCode(e) !== "vault-missing") console.error(e);
            set({ status: "missing", entries: [] });
          }
        },

        async open(path) {
          await get().flush();
          cancelSave();
          try {
            const content = await api.readNote(path);
            set({ note: fromContent(path, content), lastPath: path });
          } catch (e) {
            const code = api.vaultErrorCode(e);
            if (code === "not-utf8") {
              set({
                note: { ...fromContent(path, { text: "", hash: "", crlf: false, bom: false }), readOnly: true, error: api.vaultErrorMessage(e) },
                lastPath: path,
              });
            } else {
              if (code !== "not-found") console.error(e);
              set({ note: null, lastPath: null });
            }
          }
        },

        edit(text) {
          const { note } = get();
          if (!note || note.readOnly) return;
          set({ note: { ...note, text } });
          if (canSave(note)) schedule();
        },

        async flush() {
          cancelSave();
          const note = get().note;
          if (!canSave(note) || note.saving || !isDirty(note)) return;
          const { path, text } = note;
          patch(path, { saving: true });
          try {
            const hash = await api.writeNote(path, text, note.hash, note.crlf, note.bom);
            patch(path, { saving: false, savedText: text, hash, error: null });
          } catch (e) {
            const code = api.vaultErrorCode(e);
            if (code === "conflict") patch(path, { saving: false, conflict: true });
            else if (code === "not-found") patch(path, { saving: false, deleted: true });
            else patch(path, { saving: false, error: api.vaultErrorMessage(e) });
            return;
          }
          // Frappe pendant l'envoi : un nouvel enregistrement part après.
          const after = get().note;
          if (after?.path === path && canSave(after) && isDirty(after) && !saveTimer) schedule();
        },

        async diskChanged(paths) {
          await get().refresh();
          const note = get().note;
          if (!note || (paths.length > 0 && !paths.includes(note.path))) return;
          let content: NoteContent;
          try {
            content = await api.readNote(note.path);
          } catch (e) {
            if (api.vaultErrorCode(e) === "not-found") patch(note.path, { deleted: true });
            return;
          }
          const current = get().note;
          // Pendant notre propre enregistrement, c'est sa réponse qui fait foi ; un vrai
          // changement extérieur ressortira en conflit au prochain enregistrement.
          if (!current || current.path !== note.path || current.readOnly || current.saving) return;
          if (content.hash === current.hash) {
            if (current.deleted) patch(current.path, { deleted: false });
            return;
          }
          if (!isDirty(current)) {
            cancelSave();
            set({ note: fromContent(current.path, content) });
          } else {
            cancelSave();
            patch(current.path, { conflict: true, deleted: false });
          }
        },

        async keepDisk() {
          const note = get().note;
          if (!note) return;
          cancelSave();
          const content = await api.readNote(note.path);
          set({ note: fromContent(note.path, content) });
        },

        async keepMine() {
          const note = get().note;
          if (!note) return;
          cancelSave();
          const disk = await api.readNote(note.path);
          const { text } = note;
          try {
            const hash = await api.writeNote(note.path, text, disk.hash, disk.crlf, disk.bom);
            patch(note.path, { conflict: false, savedText: text, hash, crlf: disk.crlf, bom: disk.bom, error: null });
          } catch (e) {
            patch(note.path, { error: api.vaultErrorMessage(e) });
          }
        },

        async recreate() {
          const note = get().note;
          if (!note) return;
          const { text } = note;
          try {
            const content = await api.createNote(note.path, text);
            patch(note.path, { deleted: false, conflict: false, savedText: text, hash: content.hash, error: null });
            await get().refresh();
          } catch (e) {
            patch(note.path, { error: api.vaultErrorMessage(e) });
          }
        },

        close() {
          cancelSave();
          set({ note: null, lastPath: null });
        },

        async createNote(path) {
          await get().flush();
          const content = await api.createNote(path, "");
          cancelSave();
          set({ creating: null, note: fromContent(path, content), lastPath: path });
          await get().refresh();
        },

        async createDir(path) {
          await api.createDir(path);
          set({ creating: null });
          await get().refresh();
        },

        async trash(path) {
          await api.trashPath(path);
          const note = get().note;
          if (note && (note.path === path || note.path.startsWith(`${path}/`))) get().close();
          await get().refresh();
        },

        startCreate: (parent, kind) => set({ creating: { parent, kind } }),
        cancelCreate: () => set({ creating: null }),
      };
    },
    {
      name: "quartz.notes",
      partialize: (s) => ({ lastPath: s.lastPath }),
    },
  ),
);
