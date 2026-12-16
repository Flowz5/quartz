import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Entrée de la vault (chemin relatif avec `/`). */
export interface VaultEntry {
  path: string;
  dir: boolean;
}

/** Note lue : texte en `\n` sans BOM, empreinte des octets, et de quoi réécrire à l'identique. */
export interface NoteContent {
  text: string;
  hash: string;
  crlf: boolean;
  bom: boolean;
}

export type VaultErrorCode =
  | "vault-missing"
  | "invalid-path"
  | "not-found"
  | "already-exists"
  | "conflict"
  | "not-utf8"
  | "trash"
  | "io";

export interface VaultError {
  code: VaultErrorCode;
  message: string;
}

export function vaultErrorCode(e: unknown): VaultErrorCode | null {
  return typeof e === "object" && e !== null && typeof (e as { code?: unknown }).code === "string"
    ? ((e as VaultError).code)
    : null;
}

export function vaultErrorMessage(e: unknown): string {
  if (typeof e === "object" && e !== null && typeof (e as { message?: unknown }).message === "string") {
    return (e as VaultError).message;
  }
  return String(e);
}

export const listVault = () => invoke<VaultEntry[]>("vault_list");
export const readNote = (path: string) => invoke<NoteContent>("vault_read", { path });
export const writeNote = (path: string, text: string, expectedHash: string, crlf: boolean, bom: boolean) =>
  invoke<string>("vault_write", { path, text, expectedHash, crlf, bom });
export const createNote = (path: string, text: string) => invoke<NoteContent>("vault_create_note", { path, text });
export const createDir = (path: string) => invoke<void>("vault_create_dir", { path });
export const trashPath = (path: string) => invoke<void>("vault_trash", { path });
export const appendInbox = (line: string) => invoke<void>("vault_append_inbox", { line });
export const openAttachment = (path: string) => invoke<void>("vault_open", { path });

/** Changements dans la vault (chemins relatifs ; liste vide : tout relire). */
export function onVaultChanged(cb: (paths: string[]) => void): Promise<() => void> {
  return listen<{ paths: string[] }>("vault-changed", (e) => cb(e.payload.paths));
}

/** « Quitter » depuis l'icône système : enregistrer, puis quitter. */
export function onQuitRequested(cb: () => void): Promise<() => void> {
  return listen("quit-requested", () => cb());
}
