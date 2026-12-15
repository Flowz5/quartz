import { invoke } from "@tauri-apps/api/core";
import type { NoteContent } from "../notes/api";

/** Entrée d'un dossier de projet ; `path` est relatif à la racine du projet. */
export interface DirEntry {
  name: string;
  path: string;
  dir: boolean;
}

export type FileContent = NoteContent;

export const listDir = (id: string, dir: string) => invoke<DirEntry[]>("project_list_dir", { id, dir });
export const listFiles = (id: string) => invoke<{ files: string[]; truncated: boolean }>("project_files", { id });
export const readFile = (id: string, path: string) => invoke<FileContent>("project_read", { id, path });
/** `expectedHash` null : création (le fichier ne doit pas exister). */
export const writeFile = (id: string, path: string, text: string, expectedHash: string | null, crlf: boolean, bom: boolean) =>
  invoke<string>("project_write", { id, path, text, expectedHash, crlf, bom });
/** Empreinte de chaque fichier, ou null s'il n'existe plus. */
export const statFiles = (id: string, paths: string[]) => invoke<(string | null)[]>("project_stat", { id, paths });
export const openExternally = (id: string, path: string) => invoke<void>("project_open_file", { id, path });
